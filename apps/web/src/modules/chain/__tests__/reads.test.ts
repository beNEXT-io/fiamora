import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ASSET_A,
  TENANT_A,
  cleanup,
  deleteChain,
  ownerPool,
  seedIssuance,
  seedTwoTenants,
} from "@/db/__tests__/helpers";
import { SUPPLY_CEILING } from "../ceiling";
import { isFault } from "../errors";
import { ChainSeam } from "../seam";
import { MockSidecar } from "../testing/mock-sidecar";

/**
 * SPEC-0004 — the seam's reads, "synchronous, from Postgres only".
 *
 * Plus the one exception, `serviceHealth`, which is the seam's only outbound
 * call and the only place a `Fault` reaches a caller.
 */
describe("SPEC-0004: the seam's reads", () => {
  let owner: Pool;
  let seam: ChainSeam;
  let sidecar: MockSidecar;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    sidecar = new MockSidecar();
    seam = new ChainSeam(sidecar);
  });

  afterEach(async () => {
    await deleteChain(owner);
    sidecar.recover();
    sidecar.setHealth({ degraded: null });
  });

  afterAll(async () => {
    await owner.query(`delete from participations where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from invitations where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from users where email like 'chain-reads-%@example.invalid'`);
    await cleanup(owner);
    await owner.end();
  });

  /**
   * A real participation, because `chain_investor_accounts` has a composite
   * same-tenant FK to one (ADR-0015) — so the projection cannot be exercised
   * against an invented uuid. Seeded through the full chain the FK requires:
   * user → invitation → participation.
   */
  async function seedParticipation(tag: string): Promise<string> {
    const { rows: user } = await owner.query(
      `insert into users (email) values ($1) returning id`,
      [`chain-reads-${tag}@example.invalid`],
    );
    const { rows: marketplace } = await owner.query(
      `select id from marketplaces where tenant_id = $1 limit 1`,
      [TENANT_A],
    );
    const { rows: invitation } = await owner.query(
      `insert into invitations (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1, $2, $3, $4, now() + interval '1 day', $5) returning id`,
      [TENANT_A, marketplace[0].id, `chain-reads-${tag}@example.invalid`, `chain-reads-${tag}`, user[0].id],
    );
    const { rows: participation } = await owner.query(
      `insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
       values ($1, $2, $3, $4) returning id`,
      [TENANT_A, marketplace[0].id, user[0].id, invitation[0].id],
    );
    return participation[0].id as string;
  }

  it("chainAssetFor returns null before tokenization, and the row after", async () => {
    expect(await seam.chainAssetFor({ tenantId: TENANT_A, assetId: ASSET_A })).toBeNull();

    await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZZZREAD01', 250, 'complete', 42)`,
      [TENANT_A, ASSET_A],
    );

    const view = await seam.chainAssetFor({ tenantId: TENANT_A, assetId: ASSET_A });
    expect(view).toMatchObject({
      code: "ZZZZREAD01",
      onChainAssetId: 42,
      supply: 250n,
      decimals: 0,
      burstState: "complete",
    });
    // C26: a token count comes back as `bigint`, not `number`. Asserted on the
    // TYPE rather than the value, because 250 compares equal either way and the
    // difference only shows up past 2^53 — in production, silently.
    expect(typeof view?.supply, "supply must cross as bigint").toBe("bigint");
  });

  it("holdingsFor derives from the projection and never from a stored balance (C19)", async () => {
    const key = Buffer.alloc(32, 7);
    const participationId = await seedParticipation("holdings");

    const { rows: asset } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, 'ZZZZREAD02', 1000, 'complete') returning id`,
      [TENANT_A, ASSET_A],
    );
    const chainAssetId = asset[0].id as string;

    await owner.query(
      `insert into chain_investor_accounts
         (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
       values ($1, $2, $3, $4, 'investor/test')`,
      [TENANT_A, participationId, key, Buffer.alloc(32, 8)],
    );

    // Three events that sum to 70: a credit, a debit, and another credit. The
    // sum is the answer; no row anywhere holds it.
    for (const delta of [100n, -50n, 20n]) {
      await owner.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, block_number, observed_at)
         values ($1, $2, $3, $4, 1, now())`,
        [TENANT_A, chainAssetId, key, delta],
      );
    }

    const holdings = await seam.holdingsFor({ tenantId: TENANT_A, participationId });
    expect(holdings.positions).toHaveLength(1);
    expect(holdings.positions[0]).toMatchObject({
      chainAssetId,
      code: "ZZZZREAD02",
      tokens: 70n,
      eventCount: 3,
    });
    expect(typeof holdings.positions[0]?.tokens).toBe("bigint");
  });

  it("holdingsFor tells a zero balance apart from no holdings at all", async () => {
    // The distinction a `sum` alone loses. An account that received and returned
    // everything has `tokens: 0n` and `eventCount: 2`; one that never held
    // anything does not appear. Rendering them the same would tell an operator
    // an investor never participated when in fact they closed out.
    const key = Buffer.alloc(32, 9);
    const participationId = await seedParticipation("closed");

    const { rows: asset } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, 'ZZZZREAD03', 1000, 'complete') returning id`,
      [TENANT_A, ASSET_A],
    );
    await owner.query(
      `insert into chain_investor_accounts
         (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
       values ($1, $2, $3, $4, 'investor/test-2')`,
      [TENANT_A, participationId, key, Buffer.alloc(32, 10)],
    );
    for (const delta of [40n, -40n]) {
      await owner.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, block_number, observed_at)
         values ($1, $2, $3, $4, 1, now())`,
        [TENANT_A, asset[0].id, key, delta],
      );
    }

    const closed = await seam.holdingsFor({ tenantId: TENANT_A, participationId });
    expect(closed.positions).toEqual([
      expect.objectContaining({ tokens: 0n, eventCount: 2 }),
    ]);

    const never = await seam.holdingsFor({
      tenantId: TENANT_A,
      participationId: "0d000000-0000-4000-8000-0000000000cc",
    });
    expect(never.positions, "a participation that never held anything").toEqual([]);
  });

  it("settlementFor returns null for an order with no settlement", async () => {
    expect(
      await seam.settlementFor({
        tenantId: TENANT_A,
        orderId: "0d000000-0000-4000-8000-0000000000dd",
      }),
    ).toBeNull();
  });

  describe("serviceHealth — the one place a fault reaches a caller (C27)", () => {
    it("reports the queue from Postgres and the versions from the sidecar", async () => {
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 10n);

      const health = await seam.serviceHealth(TENANT_A);
      expect(health.queued).toBe(1);
      expect(health.failed).toBe(0);
      expect(health.dartRev).toMatch(/^[0-9a-f]{40}$/);
      expect(health.fault, "a healthy sidecar reports no fault").toBeNull();
      expect(health.oldestQueuedAgeSeconds).toBeGreaterThanOrEqual(0);
    });

    it("reports a FAULT when the sidecar is unreachable — and keeps the queue numbers", async () => {
      // BOTH HALVES. "40 queued and the sidecar is down" is the sentence an
      // operator needs; either half alone sends them somewhere useless. A design
      // that threw on the sidecar failure would have lost the queue numbers.
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 10n);
      sidecar.failWith("SidecarUnavailable", "connection refused");

      const health = await seam.serviceHealth(TENANT_A);
      expect(health.fault).not.toBeNull();
      expect(health.fault && isFault(health.fault)).toBe(true);
      expect(health.fault?.code).toBe("SidecarUnavailable");
      expect(health.fault?.sentinel, "the fault carries the sentinel").toBeDefined();
      expect(health.queued, "the queue is still reported").toBe(1);
      expect(health.dartRev, "sidecar facts are absent, not invented").toBeNull();
    });

    it("reports a fault when the sidecar answers but knows it is degraded", async () => {
      // A reachable sidecar can still be unable to serve. `ReplicaStale` reports
      // itself rather than waiting to fail at submission (C31/C44), which is the
      // difference between a system that says so and one that discovers it.
      sidecar.setHealth({ degraded: "ReplicaStale" });
      const health = await seam.serviceHealth(TENANT_A);
      expect(health.fault?.code).toBe("ReplicaStale");
      expect(health.dartRev, "a degraded sidecar still reports its version").not.toBeNull();
    });
  });

  it("keeps the ceiling constant and the live database CHECK in agreement", async () => {
    // TWO COPIES OF ONE NUMBER, kept honest rather than merely tolerated. The
    // constant is read by the refusal message; the CHECK is what the database
    // actually enforces. Read from `pg_constraint` — the live catalogue, not a
    // migration file, because the question is what the database is doing.
    const { rows } = await owner.query(
      `select pg_get_constraintdef(oid) as def from pg_constraint
        where conname = 'chain_assets_supply_within_ceiling'`,
    );
    expect(rows, "the ceiling CHECK must exist").toHaveLength(1);
    expect(
      rows[0].def,
      "the database CHECK must hold the same ceiling as SUPPLY_CEILING",
    ).toContain(SUPPLY_CEILING.toString());
  });
});
