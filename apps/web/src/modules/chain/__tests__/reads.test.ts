import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ASSET_A,
  ASSET_B,
  ENTITY_A,
  TENANT_A,
  TENANT_B,
  ON_CHAIN_SPANS,
  cleanup,
  deleteChain,
  ownerPool,
  plantChainHalf,
  plantDefaultPolicies,
  seedIssuance,
  seedTwoTenants,
} from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { SUPPLY_CEILING } from "../ceiling";
import { CHAIN_JOB_KINDS, CHAIN_SEQUENCE, ChainSeam } from "../seam";

/**
 * SPEC-0004 — the seam's reads, "synchronous, from Postgres only".
 *
 * Plus the one exception, `serviceHealth`, which is the seam's only outbound
 * call and the only place a `Fault` reaches a caller.
 */
describe("SPEC-0004: the seam's reads", () => {
  let owner: Pool;
  let seam: ChainSeam;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    seam = new ChainSeam();
  });

  afterEach(async () => {
    await deleteChain(owner);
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
    // EACH EVENT GETS ITS OWN COORDINATES. `(block_number, event_index,
    // account_public_key)` is unique from migration 0038 — the projection's
    // idempotency under replay depends on it — so three deltas for one account
    // in one block are three distinct event positions, exactly as they would be
    // on chain.
    for (const [index, delta] of [100n, -50n, 20n].entries()) {
      await owner.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, block_number,
            event_index, observed_at, block_time)
         values ($1, $2, $3, $4, 1, $5, now(), now())`,
        [TENANT_A, chainAssetId, key, delta, index],
      );
    }

    const holdings = await seam.holdingsFor({ tenantId: TENANT_A, participationId });
    expect(holdings.positions).toHaveLength(1);
    expect(holdings.positions[0]).toMatchObject({
      chainAssetId,
      // THE DOMAIN ASSET'S ID (PR 11, item 3): the opaque key `platform`
      // resolves a name by — the seam never reads `assets` (module rule 2).
      assetId: ASSET_A,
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
    for (const [index, delta] of [40n, -40n].entries()) {
      await owner.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, block_number,
            event_index, observed_at, block_time)
         values ($1, $2, $3, $4, 1, $5, now(), now())`,
        [TENANT_A, asset[0].id, key, delta, index],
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

  describe("serviceHealth — the queue, and an honest silence", () => {
    it("reports the queue from Postgres", async () => {
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 10n, ENTITY_A);

      const health = await seam.serviceHealth(TENANT_A);
      expect(health.queued).toBe(1);
      expect(health.failed).toBe(0);
      expect(health.oldestQueuedAgeSeconds).toBeGreaterThanOrEqual(0);
    });

    it("counts as failing a failed job with a retry scheduled, and NOT one that yielded to a person's hand — failed with none (chain chore 4's review)", async () => {
      // THE PAIR THAT DIVERGES (rule 20): both rows read `failed`; only the retry tells them apart. The gateway's
      // `failed` always schedules one; its `yielded` ends the job with none, and `requeue_due` never brings it back.
      await owner.query(
        `insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, last_error, next_attempt_at)
         values ($1, 'provision_investor_account', 'cc4-failing', 'failed', 1, 'the node answered 1010', now() + interval '30 seconds'),
                ($1, 'provision_investor_account', 'cc4-yielded', 'failed', 1, 'mediate job yields — a person''s hand', null)`,
        [TENANT_A],
      );
      const health = await seam.serviceHealth(TENANT_A);
      expect(health.failed, "one failing, one ended").toBe(1);
    });

    it("reports NULL when no worker has ever written a report (#108)", async () => {
      // NOT RECORDED and STOPPED are different facts. This is the first: no row
      // at all, which the panel renders as "no worker has ever reported".
      //
      // The row is CONTROLLED HERE rather than assumed absent — a `serve`
      // running on the developer's machine writes a heartbeat every five
      // seconds, and it repopulates the table straight after `db:replay`. A test
      // that assumed an empty table would pass or fail depending on whether
      // somebody had a terminal open, which is not a property of the code.
      await owner.query(`delete from chain_service_status`);
      const health = await seam.serviceHealth(TENANT_A);
      expect(health.observed, "no report at all must read as null").toBeNull();
    });

    it("reads the CONTINUOUS worker, not whichever row the planner reached first", async () => {
      // AUDIT RIDER ON #116. This table had exactly one row until PR 6a gave
      // `drain-once` its own instance name, and the read was
      // `.from(chain_service_status).limit(1)` — no filter, no ORDER BY. Right
      // by luck at one row; wrong the moment there are two, and which one the
      // panel rendered was the planner's choice.
      //
      // Both directions are wrong and both are silent: a stale `-once` row
      // beside a live `serve` shows a dead worker, and a fresh `-once` row masks
      // a `serve` that has actually stopped. The panel says "worker heartbeat"
      // either way, so nothing on screen gives it away.
      //
      // The same latent idiom as #111's unfiltered issuer-account read, found in
      // the audit of the PR that created the second row.
      //
      // PLANTED SO THE BROKEN READ FAILS. The one-shot row is inserted FIRST and
      // carries the FRESHER heartbeat, so it wins both a bare `limit(1)` and a
      // naive `order by heartbeat_at desc` — the fix has to be the instance
      // filter, not the ordering alone.
      await owner.query(`delete from chain_service_status`);
      await owner.query(
        `insert into chain_service_status
           (instance, runtime_spec_version, dart_rev, last_synced_block,
            root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at)
         values ('gateway-once', 9999999, 'ONESHOT0', 1, false, 1, 1, now()),
                ('gateway', 8001000, 'bbfb31e3', 25581035, true, 190, 214, now() - interval '3 seconds')`,
      );

      const health = await seam.serviceHealth(TENANT_A);
      expect(
        health.observed?.dartRev,
        "the panel must report the continuous worker; a one-shot drain that has " +
          "finished is not the worker whose pulse staleness is measured from",
      ).toBe("bbfb31e3");
      expect(health.observed?.runtimeSpecVersion).toBe(8001000);

      await owner.query(`delete from chain_service_status`);
    });

    it("reports what the service wrote, once it has written it (#108)", async () => {
      // The other half, and the one that would otherwise be assumed: the fields
      // populate from the row, with no shape change from the null case.
      await owner.query(
        `insert into chain_service_status
           (instance, runtime_spec_version, dart_rev, last_synced_block,
            root_matches, account_root_age_seconds, asset_root_age_seconds, heartbeat_at)
         values ('test', 8001000, 'bbfb31e3', 25581035, true, 190, 214, now())
         on conflict (instance) do update set heartbeat_at = now()`,
      );

      const health = await seam.serviceHealth(TENANT_A);
      expect(health.observed?.runtimeSpecVersion).toBe(8001000);
      expect(health.observed?.dartRev).toBe("bbfb31e3");
      expect(health.observed?.rootMatches).toBe(true);
      expect(health.observed?.accountRootAgeSeconds).toBe(190);
      // The heartbeat is what staleness is measured from, so it must be a real
      // Date rather than a string the panel would have to parse.
      expect(health.observed?.heartbeatAt).toBeInstanceOf(Date);

      await owner.query(`delete from chain_service_status`);
    });

    it("shows the version pair a hand command wrote, with no worker pulse (PR 9b)", async () => {
      // THE PAIR UNDER A HAND DRIVE (the architect's §3). Every node-dialling
      // command writes the pair onto the continuous row at boot — the node's
      // spec, the vendored spec, the dart rev, its own name and the pair's own
      // clock — with the heartbeat left at the epoch on insert: a pair is not
      // a pulse. Planted as that write leaves the row, the panel's read must
      // carry all of it and report no live worker.
      await owner.query(`delete from chain_service_status`);
      await owner.query(
        `insert into chain_service_status
           (instance, runtime_spec_version, dart_rev, heartbeat_at, updated_at,
            vendored_spec_version, version_pair_at, version_pair_by)
         values ('gateway', 8001010, 'bbfb31e3b1edacb860ba87d5862437b67aac391a', to_timestamp(0), now(),
                 8001000, '2026-09-11T19:20:00Z', 'emit-signer-json')`,
      );

      const health = await seam.serviceHealth(TENANT_A);
      expect(health.observed?.runtimeSpecVersion, "a pair written at boot is still a pair").toBe(8001010);
      expect(health.observed?.vendoredSpecVersion).toBe(8001000);
      expect(health.observed?.versionPairBy).toBe("emit-signer-json");
      expect(health.observed?.versionPairAt?.toISOString()).toBe("2026-09-11T19:20:00.000Z");
      expect(health.observed?.rootMatches).toBeNull();
      // The pulse is the epoch, which the panel renders STALE: no worker was faked.
      expect(health.observed?.heartbeatAt.getTime()).toBe(0);

      await owner.query(`delete from chain_service_status`);
    });

    it("carries the watcher's halt, all three of it, and nulls where none is set (chain chore 3, the order §0.5)", async () => {
      // THE HALT BESIDE THE HEARTBEAT (migration 0062), planted as `serve`
      // writes it at the halt: the clock, the block the cursor rests on, the
      // sentence. The block is a bigint, as the cursor's is.
      await owner.query(`delete from chain_service_status`);
      await owner.query(
        `insert into chain_service_status
           (instance, heartbeat_at, updated_at, watch_halted_at, watch_halt_block, watch_halt_text)
         values ('gateway', now(), now(), '2026-10-30T08:57:48Z', 26495435, 'HALTED: block 26495436 executed under runtime 8001030')`,
      );
      const halted = await seam.serviceHealth(TENANT_A);
      expect(halted.observed?.watchHaltedAt?.toISOString()).toBe("2026-10-30T08:57:48.000Z");
      expect(halted.observed?.watchHaltBlock).toBe(26_495_435n);
      expect(halted.observed?.watchHaltText).toBe("HALTED: block 26495436 executed under runtime 8001030");
      // THE AUDIT'S ONE READ (addendum 1, H): the same observation, one query.
      expect(await seam.serviceObservation()).toEqual(halted.observed);

      await owner.query(`update chain_service_status set watch_halted_at = null, watch_halt_block = null, watch_halt_text = null`);
      const clear = await seam.serviceHealth(TENANT_A);
      expect([clear.observed?.watchHaltedAt, clear.observed?.watchHaltBlock, clear.observed?.watchHaltText]).toEqual([null, null, null]);

      await owner.query(`delete from chain_service_status`);
    });

    it("reports an empty queue as empty, not as missing", async () => {
      // The distinction an operator needs: no queued jobs is a fact, and it is
      // different from not knowing. `oldestQueuedAgeSeconds` is null here
      // because there is no oldest job — the counts are still real.
      const health = await seam.serviceHealth(TENANT_A);
      expect(health.queued).toBe(0);
      expect(health.oldestQueuedAgeSeconds).toBeNull();
    });
  });

  it("keeps the ceiling constant and the live database CHECK in agreement", async () => {
    // TWO COPIES OF ONE NUMBER, kept honest rather than merely tolerated. The
    // constant is read by the refusal message; the CHECK is what the database
    // actually enforces. Read from `pg_constraint` — the live catalogue, not a
    // migration file, because the question is what the database is doing.
    //
    // TWO CONSTRAINTS NOW, not one (ruling 21). The chain mints exactly what the
    // domain declares, so `assets.total_supply` obeys the same bound as
    // `chain_assets.supply` — three homes for one number, and this is what stops
    // them drifting. Asserted TOGETHER: checking only one would let the other be
    // changed in silence, which is the drift the whole arrangement exists to
    // prevent.
    for (const conname of [
      "chain_assets_supply_within_ceiling",
      "assets_supply_within_ceiling",
    ]) {
      const { rows } = await owner.query(
        `select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1`,
        [conname],
      );
      expect(rows, `${conname} must exist`).toHaveLength(1);
      expect(
        rows[0].def,
        `${conname} must hold the same ceiling as SUPPLY_CEILING`,
      ).toContain(SUPPLY_CEILING.toString());
    }
  });

  it("refuses an on-chain asset id that does not fit the u32 it mirrors", async () => {
    // THE IDENTITY, NOT A QUANTITY. `on_chain_asset_id` is the chain's `u32` for
    // this asset, and it lived in an unbounded `bigint`: the column could hold a
    // value the type it mirrors cannot. The sidecar narrowed it with `as u32`,
    // which TRUNCATES — 2^32 + 1 becomes 1, a valid id for a DIFFERENT asset,
    // with no error and nothing to grep for. `widths::asset_id` refuses at the
    // boundary; this is the belt, and this test is what says the belt is on.
    //
    // ROLLED BACK, rule 10: the assertion here IS the refusal, so the attempt has
    // to be made — and if the CHECK regresses the attempt SUCCEEDS and leaves an
    // out-of-range row behind, which then blocks the constraint from being
    // restored. That has cost a hunt twice (ADR-0015's FK, ADR-0016's status).
    // BOTH ENDS, EACH ON ITS OWN SAVEPOINT. A rejected statement poisons the
    // whole transaction — "current transaction is aborted" — so without the
    // savepoint the second attempt fails for a reason that has nothing to do
    // with the constraint, and would keep "passing" if the CHECK were removed.
    const client = await owner.connect();
    try {
      await client.query("begin");
      for (const [code, value] of [
        ["ZZZZU32OVR", 2 ** 32 + 1],
        // A negative id is not a small id; it is not an id.
        ["ZZZZU32NEG", -1],
      ] as const) {
        await client.query("savepoint attempt");
        await expect(
          client.query(
            `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
             values ($1, $2, $3, 100, 'complete', $4)`,
            [TENANT_A, ASSET_A, code, value],
          ),
          `${value} must be refused by the CHECK, by name`,
        ).rejects.toThrow(/chain_assets_on_chain_id_fits_u32/);
        await client.query("rollback to savepoint attempt");
      }

      // AND THE RANGE'S EDGES ARE ACCEPTED — otherwise a CHECK of `false` would
      // pass every assertion above while refusing every real asset.
      for (const [code, value] of [
        ["ZZZZU32MIN", 0],
        ["ZZZZU32MAX", 2 ** 32 - 1],
      ] as const) {
        await client.query("savepoint ok");
        await client.query(
          `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
           values ($1, $2, $3, 100, 'complete', $4)`,
          [TENANT_A, ASSET_A, code, value],
        );
        await client.query("rollback to savepoint ok");
      }
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }

    // ZERO RESIDUE — rule 10's second half. A rollback that did not happen is
    // exactly the failure this arrangement exists to prevent, so it is checked
    // rather than assumed.
    const { rows: left } = await owner.query(
      `select count(*)::int as n from chain_assets where code like 'ZZZZU32%'`,
    );
    expect(left[0].n, "the attempts must leave nothing behind").toBe(0);
  });
});

/**
 * SPEC-0004 C48/C48a — the panel's read, and its honest silences.
 *
 * The panel is an audit that happens to be a page, so what it CANNOT show
 * matters as much as what it can. These assert both.
 */
describe("SPEC-0004 C48: the chain panel's read", () => {
  let owner: Pool;
  let seam: ChainSeam;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    seam = new ChainSeam();
  });

  afterEach(async () => {
    await deleteChain(owner);
  });

  afterAll(async () => {
    await cleanup(owner);
    await owner.end();
  });

  it("returns null for an asset that has never been tokenized", async () => {
    // Not an empty panel — no panel. A rendered panel full of blanks would say
    // "this asset is on chain and we know nothing about it", which is false.
    expect(
      await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A),
    ).toBeNull();
  });

  it("reads the issuer account for THIS asset's entity, not whichever row came first", async () => {
    // THE MUTATION IS PLANTED WHERE THE FIX DOES NOT REACH (rule 3).
    //
    // The lookup was `.from(chain_issuer_accounts).limit(1)` — no filter, no
    // ORDER BY. With one row it is right by luck, so a one-row test would have
    // passed against the broken code and proved nothing. This plants the OTHER
    // entity's row FIRST, which is what an unscoped `limit(1)` returns.
    //
    // Checkpoint finding on #110: the panel read "No confidential account
    // registered yet" above a completed mint. That was the empty table; this is
    // the bug waiting behind it once the table is populated — one issuer shown
    // another's keys, with no blank to give it away.
    const OTHER_ENTITY = "e9999999-9999-4999-8999-999999999999";
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'Z Holdings Ltd', 'company', 'GB', '00000009')`,
      [OTHER_ENTITY, TENANT_A],
    );
    for (const [entity, fill] of [
      [OTHER_ENTITY, 0x99], // inserted first — the row the broken read returns
      [ENTITY_A, 0x11],
    ] as const) {
      await owner.query(
        `insert into chain_issuer_accounts
           (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1, $2, decode($3,'hex'), decode($4,'hex'), 'issuer/test')`,
        [TENANT_A, entity, fill.toString(16).repeat(32), fill.toString(16).repeat(32)],
      );
    }
    await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZENTITY001', 1000, 'complete', 77)`,
      [TENANT_A, ASSET_A],
    );

    const panel = await seam.chainPanelFor(
      { tenantId: TENANT_A, assetId: ASSET_A },
      1_000n,
      ENTITY_A,
    );
    // ASSET_A belongs to ENTITY_A, so it gets the 0x11 keys — never the 0x99s.
    expect(panel?.issuerKeys?.accountKey).toBe(`0x${"11".repeat(32)}`);
    expect(panel?.issuerKeys?.encryptionKey).toBe(`0x${"11".repeat(32)}`);
  });

  it("orders evidence oldest first, so the burst reads as the sequence it was", async () => {
    const { rows: asset } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZPANEL001', 1000, 'complete', 9) returning id`,
      [TENANT_A, ASSET_A],
    );
    const chainAssetId = asset[0].id as string;

    // Inserted out of order deliberately: if the query did not sort, the
    // returned order would follow insertion and this would pass by accident.
    for (const [step, block] of [
      ["mint_asset", 300],
      ["register_accounts", 100],
      ["create_asset", 200],
    ] as const) {
      await owner.query(
        `insert into chain_evidence
           (tenant_id, chain_asset_id, step, block_number, block_hash, events, observed_at)
         values ($1, $2, $3, $4, $5, 'ConfidentialAssets(X', now())`,
        [TENANT_A, chainAssetId, step, block, Buffer.alloc(32, 1)],
      );
    }

    const panel = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
    expect(panel?.evidence.map((e) => e.step)).toEqual([
      "register_accounts",
      "create_asset",
      "mint_asset",
    ]);
    // The subscan link is built from this, so it must be `0x`-prefixed hex.
    expect(panel?.evidence[0]?.blockHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  /**
   * PR 10, 3(b) — A CORRECTED EVIDENCE ROW SUPERSEDES ITS PREDECESSOR ON THE
   * PANEL. `evidence-correct` writes a NEW row (the service holds INSERT and
   * no UPDATE); the burst's list is per step, so the panel shows the latest
   * row of each step and says how many earlier rows it supersedes — never two
   * `mint_asset` lines for one mint.
   */
  it("shows the latest row per step and counts the rows it supersedes", async () => {
    const { rows: asset } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZPANEL003', 1000, 'complete', 11) returning id`,
      [TENANT_A, ASSET_A],
    );
    const chainAssetId = asset[0].id as string;
    // THREE ROWS OF ONE STEP, IN THE ORDER THAT EXERCISES BOTH ARMS OF THE
    // FOLD (the G2 review: planted stale-first, the arm that lowers the
    // minimum was never reached). A middle observation first; the stale row
    // (the inclusion's hash, observed at the mint — Sitting Seven's 10
    // September) SECOND, so the fold must lower its first clock; the
    // correction (the finalized hash, observed on the 18th) LAST, so the fold
    // must carry the first clock forward while taking the latest row. Same
    // step, same block; the record's own clocks.
    for (const [hash, observed] of [
      ["dd", "2026-09-12T09:00:00.000Z"],
      ["eb", "2026-09-10T14:21:00.702Z"],
      ["b1", "2026-09-18T20:14:34.262Z"],
    ] as const) {
      await owner.query(
        `insert into chain_evidence
           (tenant_id, chain_asset_id, step, block_number, block_hash, events, observed_at)
         values ($1, $2, 'mint_asset', 25833460, decode($3,'hex'), 'ConfidentialAssets(AssetMinted', $4)`,
        [TENANT_A, chainAssetId, hash.repeat(32), observed],
      );
    }
    await owner.query(
      `insert into chain_evidence
         (tenant_id, chain_asset_id, step, block_number, block_hash, events, observed_at)
       values ($1, $2, 'create_asset', 25833400, decode($3,'hex'), 'ConfidentialAssets(AssetCreated', now())`,
      [TENANT_A, chainAssetId, "cc".repeat(32)],
    );

    const panel = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
    expect(panel?.evidence.map((e) => e.step)).toEqual(["create_asset", "mint_asset"]);
    const mint = panel?.evidence.find((e) => e.step === "mint_asset");
    expect(mint?.blockHash, "the LATEST row's hash — the correction's").toBe(`0x${"b1".repeat(32)}`);
    expect(mint?.superseded, "two earlier rows superseded").toBe(2);
    // 9(a): the act's first observation is the STALE row's clock — planted
    // second, so the fold had to lower it; the correction's is `observedAt`.
    expect(mint?.firstObservedAt.toISOString(), "the earliest row's observation").toBe("2026-09-10T14:21:00.702Z");
    expect(mint?.observedAt.toISOString(), "the latest row's observation").toBe("2026-09-18T20:14:34.262Z");
    const create = panel?.evidence.find((e) => e.step === "create_asset");
    expect(create?.superseded).toBe(0);
    expect(create?.firstObservedAt.getTime(), "one row: the two clocks are one").toBe(create?.observedAt.getTime());
  });

  it("reports the chain-read supply as NULL rather than echoing the request (C48a)", async () => {
    // THE AUDIT THAT MUST BE ABLE TO FAIL. `chain_assets.supply` is what the
    // operator asked for; returning it as the chain's figure would make the
    // agreement indicator agree with itself. #108 is the missing second source.
    await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, 'ZZPANEL002', 1000, 'complete')`,
      [TENANT_A, ASSET_A],
    );

    const panel = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
    expect(panel?.domainSupply).toBe(1_000n);
    expect(
      panel?.chainReportedSupply,
      "echoing the requested supply would be an audit that cannot fail",
    ).toBeNull();
  });

  it("carries the service's observation onto the panel when one exists (#108)", async () => {
    await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, 'ZZPANEL003', 1000, 'complete')`,
      [TENANT_A, ASSET_A],
    );
    await owner.query(`delete from chain_service_status`);

    // With no report, the panel says so.
    const before = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
    expect(before?.health.observed).toBeNull();
    // The queue half is real and must not be nulled along with it.
    expect(typeof before?.health.queued).toBe("number");

    // With one, the same shape carries data — C48a's "no shape change".
    await owner.query(
      `insert into chain_service_status (instance, runtime_spec_version, heartbeat_at)
       values ('test', 8001000, now())`,
    );
    const after = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
    expect(after?.health.observed?.runtimeSpecVersion).toBe(8001000);
    // Fields the worker has not reported stay null rather than becoming zero —
    // a live worker that cannot reach the node has a pulse and no chain facts.
    expect(after?.health.observed?.rootMatches).toBeNull();

    await owner.query(`delete from chain_service_status`);
  });
});

/**
 * THE PANEL'S SETTLEMENTS READ — SPEC-0004 PR 7b, finding F3.
 *
 * The panel is an audit that happens to be a page, and every other section
 * landed with its reader's tests. This one arrived without them.
 *
 * The read is unusual in one way worth pinning: `chain_settlements` keys on the
 * ORDER, and orders belong to `platform`, so the seam cannot ask "which
 * settlements are this asset's" — the caller passes the order ids. That makes
 * two of the three cases below about the CALLER's input rather than the row.
 */
describe("SPEC-0004 C32: the panel's settlements read", () => {
  let owner: Pool;
  let seam: ChainSeam;

  const ORDER_A = "0e000000-0000-4000-8000-00000000a001";
  const ORDER_B = "0e000000-0000-4000-8000-00000000b001";
  const REF = "11".repeat(32);

  /** venue → user → invitation → participation → offering → order, as owner. */
  async function anOrder(tenantId: string, assetId: string, orderId: string, tag: string) {
    // The final uuid group is TWELVE hex characters. A four-character tag plus a
    // six-digit suffix is ten, and Postgres rejects it — loudly, which is why
    // this is a corrected line and not a silent near-miss.
    // NO `padStart` HERE, deliberately. `money-boundary` scans `modules/` for
    // padding to a hardcoded width and flagged this — a false positive on a uuid,
    // but the guard is right to be blunt: iron rule 1 exists because a width
    // written by hand is how minor units get mangled. The tail is composed
    // instead, which needs no width argument at all.
    const at = (slot: string) => `0e000000-0000-4000-8000-${tag}0000000${slot}`;
    const venue = at("1");
    const user = at("2");
    const invite = at("3");
    const part = at("4");
    const offering = at("5");
    await owner.query(`insert into users (id, email) values ($1, $2)`, [user, `${tag}@f.test`]);
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$2,'V',$3)`,
      [venue, tenantId, `venue-${tag}`],
    );
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1,$2,$3,$4,$5, now() + interval '30 days', $6)`,
      [invite, tenantId, venue, `${tag}@f.test`, `h-${tag}`, user],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id)
       values ($1,$2,$3,$4,$5)`,
      [part, tenantId, venue, user, invite],
    );
    await owner.query(
      `insert into offerings (id, tenant_id, marketplace_id, asset_id, name, status,
                              price_per_token_minor, currency, tokens_offered)
       values ($1,$2,$3,$4,'O','live',100,'GBP',1000)`,
      [offering, tenantId, venue, assetId],
    );
    // AN ACCEPTED ORDER CARRIES ITS VERDICT — `orders_verdict_iff_decided` is a
    // biconditional, so a decided order without one is unrepresentable. Seeded
    // rather than sidestepped with `submitted`: a settlement belongs to an
    // ACCEPTED order, and a fixture that quietly used another status would be
    // testing the read against a state the domain never produces.
    const { rows: verdict } = await owner.query(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
       values ($1,$2,'INVEST',true,'[]'::jsonb,'v1','{}'::jsonb) returning id`,
      [tenantId, user],
    );
    await owner.query(
      `insert into orders (id, tenant_id, participation_id, offering_id, status, tokens,
                           price_per_token_minor, currency, client_ref, verdict_id, decided_at)
       values ($1,$2,$3,$4,'accepted',10,100,'GBP',$5,$6, now())`,
      [orderId, tenantId, part, offering, `ref-${tag}`, verdict[0].id],
    );
  }

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    seam = new ChainSeam();
  });
  afterEach(async () => {
    await deleteChain(owner);
    await owner.query(`delete from orders where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from verdicts where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from offerings where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from participations where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from invitations where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
    await owner.query(`delete from users where email like '%@f.test'`);
  });
  afterAll(async () => {
    await cleanup(owner);
    await owner.end();
  });

  async function aTokenizedAsset(): Promise<string> {
    const { rows } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZREADS001', 1000, 'complete', 55) returning id`,
      [TENANT_A, ASSET_A],
    );
    return rows[0].id as string;
  }

  /** Tenant B's own tokenized asset — its settlement must name ITS asset. */
  async function bTokenizedAsset(): Promise<string> {
    const { rows } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZREADS002', 1000, 'complete', 56) returning id`,
      [TENANT_B, ASSET_B],
    );
    return rows[0].id as string;
  }

  it("maps a settlement row through — reference as 0x-hex, state as written", async () => {
    const chainAssetId = await aTokenizedAsset();
    await anOrder(TENANT_A, ASSET_A, ORDER_A, "aaaa");
    await owner.query(
      `insert into chain_settlements
         (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
       values ($1,'platform',$2,'pending',decode($3,'hex'),$4)`,
      [TENANT_A, ORDER_A, REF, chainAssetId],
    );

    const panel = await seam.chainPanelFor(
      { tenantId: TENANT_A, assetId: ASSET_A },
      1_000n,
      ENTITY_A,
      [ORDER_A],
    );

    expect(panel?.settlements).toHaveLength(1);
    const s = panel!.settlements[0]!;
    expect(s.orderId).toBe(ORDER_A);
    expect(s.domainState).toBe("pending");
    // 0x-PREFIXED HEX, not a Buffer. The panel renders it directly, and a Buffer
    // would arrive as "[object Object]" on screen — visibly wrong, but only to
    // whoever happened to look.
    expect(s.settlementRef).toBe(`0x${REF}`);
    expect(s.createdAt).toBeInstanceOf(Date);
  });

  it("returns nothing when the caller names no orders, even though one exists", async () => {
    // The asset HAS a settlement; the caller simply asked about no orders. The
    // early return must not be reachable only when the table is empty — that
    // would pass for the wrong reason and hide a query that ran anyway.
    const chainAssetId = await aTokenizedAsset();
    await anOrder(TENANT_A, ASSET_A, ORDER_A, "bbbb");
    await owner.query(
      `insert into chain_settlements
         (tenant_id, origin, order_id, domain_state, chain_asset_id)
       values ($1,'platform',$2,'pending',$3)`,
      [TENANT_A, ORDER_A, chainAssetId],
    );

    const panel = await seam.chainPanelFor(
      { tenantId: TENANT_A, assetId: ASSET_A },
      1_000n,
      ENTITY_A,
      [],
    );
    expect(panel?.settlements).toEqual([]);
  });

  it("cannot see another tenant's settlement, even asked for by id", async () => {
    // RLS, asked at the seam. The order id is a uuid a caller could hold — the
    // panel must not become a way to read across the boundary by naming one.
    await aTokenizedAsset();
    const bChainAssetId = await bTokenizedAsset();
    await anOrder(TENANT_B, ASSET_B, ORDER_B, "cccc");
    await owner.query(
      `insert into chain_settlements
         (tenant_id, origin, order_id, domain_state, chain_asset_id)
       values ($1,'platform',$2,'pending',$3)`,
      [TENANT_B, ORDER_B, bChainAssetId],
    );

    const panel = await seam.chainPanelFor(
      { tenantId: TENANT_A, assetId: ASSET_A },
      1_000n,
      ENTITY_A,
      [ORDER_B],
    );
    expect(panel?.settlements, "a tenant's panel shows only its own").toEqual([]);
  });

  /**
   * C36a / R2's first half — what the ingest recorded and nothing has judged.
   *
   * The read reports facts and holds no policy (C28): whether a party resolves
   * to an account WE PROVISIONED is a different question from whether it has
   * standing, and only `platform` may ask both.
   */
  /** An ingested (external) settlement of TENANT_A with the given reference and legs — shared by the two describes below. */
  async function anIngested(
    chainAssetId: string,
    ref: string,
    legs: { sender: string; receiver: string }[],
  ) {
    const { rows } = await owner.query(
      `insert into chain_settlements
         (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
       values ($1,'external',null,'pending',decode($2,'hex'),$3) returning id`,
      [TENANT_A, ref, chainAssetId],
    );
    const id = rows[0].id as string;
    for (const [i, leg] of legs.entries()) {
      await owner.query(
        `insert into chain_settlement_legs
           (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount)
         values ($1,$2,$3,decode($4,'hex'),decode($5,'hex'),100)`,
        [TENANT_A, id, i, leg.sender.repeat(32), leg.receiver.repeat(32)],
      );
    }
    return id;
  }

  describe("ingested settlements awaiting a verdict", () => {
    /** An external settlement in TENANT_A's asset, optionally with legs. */

    /**
     * An investor account we provisioned, so its key resolves to a party.
     *
     * BUILT, NEVER FOUND. An earlier draft selected whatever participation
     * happened to exist and returned null when there was none — and there was
     * none, so the test skipped its own assertions and reported green. The
     * whole chain (user, invitation, participation) is created here.
     */
    async function aProvisionedInvestor(keyByte: string): Promise<string> {
      // ITS OWN VENUE. `afterEach` sweeps marketplaces, so selecting "the
      // tenant's venue" finds one only in the first test of the file — the
      // same shape of assumption that made this helper skip in the first place.
      const stamp = `${keyByte}-${Date.now()}`;
      const { rows: venue } = await owner.query(
        `insert into marketplaces (tenant_id, name, slug) values ($1,'R2 Venue',$2) returning id`,
        [TENANT_A, `r2-venue-${stamp}`],
      );
      const marketplaceId = venue[0].id as string;
      const email = `r2-read-${stamp}@f.test`;
      const { rows: u } = await owner.query(
        `insert into users (email) values ($1) returning id`,
        [email],
      );
      const { rows: inv } = await owner.query(
        `insert into invitations
           (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
         values ($1,$2,$3,$4, now() + interval '30 days', $5) returning id`,
        [TENANT_A, marketplaceId, email, `r2-read-${stamp}`, u[0].id as string],
      );
      const { rows: p } = await owner.query(
        `insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
         values ($1,$2,$3,$4) returning id`,
        [TENANT_A, marketplaceId, u[0].id as string, inv[0].id as string],
      );
      const participationId = p[0].id as string;
      await owner.query(
        `insert into chain_investor_accounts
           (tenant_id, participation_id, account_public_key, encryption_public_key,
            derivation_label)
         values ($1,$2,decode($3,'hex'),decode($3,'hex'),$4)`,
        [TENANT_A, participationId, keyByte.repeat(32), `investor:${participationId}`],
      );
      return participationId;
    }

    it("reports a stranger's settlement, and does not claim its parties are known", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, "a1".repeat(32), [{ sender: "f1", receiver: "f2" }]);

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_A);

      expect(awaiting).toHaveLength(1);
      expect(awaiting[0]!.assetId).toBe(ASSET_A);
      expect(awaiting[0]!.settlementRef).toBe(`0x${"a1".repeat(32)}`);
      expect(awaiting[0]!.legs).toHaveLength(1);
      expect(awaiting[0]!.legs[0]!.senderParticipationId).toBeNull();
      expect(awaiting[0]!.legs[0]!.receiverParticipationId).toBeNull();
      expect(
        awaiting[0]!.allPartiesKnown,
        "two strangers are not parties we know — this is R2's whole case",
      ).toBe(false);
    });

    it("names a party that resolves to an account we provisioned", async () => {
      const chainAssetId = await aTokenizedAsset();
      const participation = await aProvisionedInvestor("c1");
      await anIngested(chainAssetId, "a2".repeat(32), [{ sender: "f1", receiver: "c1" }]);

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_A);

      expect(awaiting).toHaveLength(1);
      const leg = awaiting[0]!.legs[0]!;
      expect(leg.receiverParticipationId).toBe(participation);
      expect(leg.senderParticipationId, "the sender is still a stranger").toBeNull();
      expect(
        awaiting[0]!.allPartiesKnown,
        "ONE known party is not all of them — the fold must be an AND",
      ).toBe(false);
    });

    /**
     * DESK CHORE 9 (addendum 1, B; R-43): each leg also says who its parties
     * are AS THE SEAM'S ONE RESOLVER SAYS IT — `partiesOf`, which knows an
     * issuer's account as well as an investor's — so an issuer on an external
     * leg stops reading as a stranger on the refuse page. The participation ids
     * stay as they were, for `allPartiesKnown` and the verdict's context: an
     * issuer's account is still no participation, and R2's default-refuse
     * does not move.
     */
    it("names each leg's parties by the seam's one resolver — an issuer's account by its entity, an investor by participation, a stranger unknown — and leaves the ids and the fold as they were", async () => {
      const chainAssetId = await aTokenizedAsset();
      const participation = await aProvisionedInvestor("c2");
      await owner.query(
        `insert into chain_issuer_accounts (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1, $2, decode($3, 'hex'), decode($3, 'hex'), 'issuer:dc9-reads')`,
        [TENANT_A, ENTITY_A, "d1".repeat(32)],
      );
      await anIngested(chainAssetId, "a9".repeat(32), [
        { sender: "d1", receiver: "c2" },
        { sender: "c2", receiver: "f1" },
      ]);

      const [awaiting] = await seam.ingestedAwaitingVerdict(TENANT_A);
      expect(awaiting!.legs).toMatchObject([
        {
          sender: { kind: "issuer", legalEntityId: ENTITY_A },
          receiver: { kind: "investor", participationId: participation },
          senderParticipationId: null,
          receiverParticipationId: participation,
        },
        {
          sender: { kind: "investor", participationId: participation },
          receiver: { kind: "unknown" },
          senderParticipationId: participation,
          receiverParticipationId: null,
        },
      ]);
      // CHAIN CHORE 4 (R-48): the issuer is known now; the second leg's stranger is what keeps the fold false.
      expect(awaiting!.allPartiesKnown, "a stranger on the second leg: not every party is known").toBe(false);
    });

    /**
     * R-48 (chain chore 4, ruling 9.6) — AN ISSUER'S ACCOUNT OF OURS IS A KNOWN
     * PARTY. The fold counts a leg's party known by `partyOf` — `kind !==
     * "unknown"` at both ends — so a leg from our issuer to our investor is all
     * known, though the issuer is no participation; the participation ids stay
     * on the leg for the record. THE PAIR THAT DIVERGES MOST (rule 20): the old
     * fold reads this settlement as holding a stranger.
     */
    it("R-48 — counts an issuer's account of ours as a known party: our issuer to our investor is all known, the participation ids left for the record", async () => {
      const chainAssetId = await aTokenizedAsset();
      const participation = await aProvisionedInvestor("c3");
      await owner.query(
        `insert into chain_issuer_accounts (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1, $2, decode($3, 'hex'), decode($3, 'hex'), 'issuer:cc4-reads')`,
        [TENANT_A, ENTITY_A, "d2".repeat(32)],
      );
      await anIngested(chainAssetId, "aa".repeat(32), [{ sender: "d2", receiver: "c3" }]);

      const [awaiting] = await seam.ingestedAwaitingVerdict(TENANT_A);
      expect(awaiting!.legs).toMatchObject([
        {
          sender: { kind: "issuer", legalEntityId: ENTITY_A },
          receiver: { kind: "investor", participationId: participation },
          senderParticipationId: null,
          receiverParticipationId: participation,
        },
      ]);
      expect(awaiting!.allPartiesKnown, "our issuer and our investor: every party known").toBe(true);
    });

    /**
     * THE DANGEROUS DEFAULT. Folding `&&` from `true` over an empty leg list
     * yields `true` — "all parties known" for a settlement whose parties have
     * not been read yet. For a gate whose purpose is refusing strangers that is
     * the worst possible default, so it starts false and every leg earns it.
     */
    it("does not call a legless settlement's parties known", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, "a3".repeat(32), []);

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_A);

      expect(awaiting).toHaveLength(1);
      expect(awaiting[0]!.legs, "the ingest has not filled them yet").toEqual([]);
      expect(
        awaiting[0]!.allPartiesKnown,
        "no legs read means nothing is known, never that everything is",
      ).toBe(false);
    });

    it("says nothing about a settlement that has already been judged", async () => {
      const chainAssetId = await aTokenizedAsset();
      const id = await anIngested(chainAssetId, "a4".repeat(32), [
        { sender: "f1", receiver: "f2" },
      ]);
      // A subject of our own, created here: `afterEach` sweeps `%@f.test`
      // users, so selecting "any user" finds none after the first test.
      const { rows: u } = await owner.query(
        `insert into users (email) values ($1) returning id`,
        [`r2-judged-${Date.now()}@f.test`],
      );
      const { rows: v } = await owner.query(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version,
                               context, reference)
         values ($1,$2,'INVEST',false,'[]'::jsonb,'r2.test','{}'::jsonb,$3) returning id`,
        [TENANT_A, u[0].id as string, `r2.judged:${id}`],
      );
      await owner.query(
        `update chain_settlements set verdict_id = $1, verdict_allowed = false where id = $2`,
        [v[0].id as string, id],
      );

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_A);
      expect(
        awaiting,
        "awaiting means UNJUDGED — a rejected settlement has been decided",
      ).toEqual([]);
    });

    it("does not leak another tenant's ingested settlement", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, "a5".repeat(32), [{ sender: "f1", receiver: "f2" }]);

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_B);
      expect(awaiting, "RLS, asked at the seam").toEqual([]);
    });
  });

  /**
   * F9 (the PR 9 review) — THE CHAIN'S OWN STATUS BYTE AND CLOCK, BY REFERENCE.
   *
   * PR 9 gave the panel the chain's status byte beside our settlement's word
   * (ruling 48) and dated "raised" by `SettlementCreated`'s block time (P33),
   * both read from `chain_events` by reference — and no web test planted a
   * harvest row, so every assertion on `chainStatus` and `raisedAt` was fed a
   * literal by a component test and the seam's two maps were empty in every
   * run. The rows here are what the watcher stores: the SCALE-encoded event,
   * unaltered — pallet and variant discriminants, the reference, the byte —
   * under a block lane of this describe's own, asserted empty before the first
   * plant and after the last delete (rule 27), and swept by reference.
   */
  describe("the chain's own status byte and clock, by reference (F9)", () => {
    const CREATED = "ConfidentialAssets.SettlementCreated";
    const STATUS = "ConfidentialAssets.SettlementStatusUpdated";
    const E1 = "e1".repeat(32);
    const E2 = "e2".repeat(32);
    const E3 = "e3".repeat(32);
    const E4 = "e4".repeat(32);
    const REFS = [E1, E2, E3, E4];
    const LANE = 990_000;

    /** A harvest row as the watcher stores it — the SCALE-encoded event, unaltered. */
    async function harvested(
      ref: string,
      kind: string,
      block: number,
      index: number,
      opts: { status?: number; blockTime?: string | null } = {},
    ) {
      // The byte as a byte: a Buffer's hex, never a width padded by hand
      // (rule 1's idiom guard reads every module file for `padStart(<n>`).
      const byte = Buffer.from([opts.status ?? 1]).toString("hex");
      const payload = kind === STATUS ? `4610${ref}${byte}` : `4607${ref}`;
      await owner.query(
        `insert into chain_events (block_number, event_index, kind, settlement_ref, payload, block_time)
         values ($1, $2, $3, decode($4, 'hex'), decode($5, 'hex'), $6)`,
        [block, index, kind, ref, payload, opts.blockTime ?? null],
      );
    }
    const laneCount = async () =>
      (
        await owner.query(`select count(*)::int as n from chain_events where block_number between $1 and $2`, [
          LANE,
          LANE + 999,
        ])
      ).rows[0].n as number;

    beforeAll(async () => {
      expect(
        await laneCount(),
        "block lane 990_000 is occupied — another fixture, or Rust's relative lanes climbed on an " +
          "un-replayed database; db:replay the scratch database",
      ).toBe(0);
    });
    afterEach(async () => {
      // BUFFERS, not hex strings: node-pg serialises a Buffer inside an array
      // as \\x<hex>; a hex string cast to bytea[] becomes 64 ASCII bytes that
      // match nothing, and the sweep would delete nothing, silently.
      await owner.query(`delete from chain_events where settlement_ref = any($1::bytea[])`, [
        REFS.map((h) => Buffer.from(h, "hex")),
      ]);
    });
    afterAll(async () => {
      // THE CLEANUP GUARD IS BROADER THAN THE DELETE (rule 3): the lane count
      // catches a plant the reference sweep did not reach, not merely a failed
      // delete.
      expect(await laneCount(), "the lane must be empty after the sweep").toBe(0);
    });

    it("reports the chain's latest status byte per reference — an earlier Executed never shadows a later Finalized", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, E1, [{ sender: "f1", receiver: "f2" }]);
      await anIngested(chainAssetId, E2, [{ sender: "f1", receiver: "f2" }]);
      // E1, the cross-block decoy: Executed at a LATER index of an EARLIER
      // block, Finalized at index 0 of the block after — a wrong block order
      // would return 1.
      await harvested(E1, STATUS, LANE + 1, 7, { status: 1 });
      await harvested(E1, STATUS, LANE + 2, 0, { status: 3 });
      // E2, the same-block decoy: Executed at index 2, Finalized at index 5 —
      // a wrong index order would return 1 while E1 stays right.
      await harvested(E2, STATUS, LANE + 3, 2, { status: 1 });
      await harvested(E2, STATUS, LANE + 3, 5, { status: 3 });

      const awaiting = await seam.ingestedAwaitingVerdict(TENANT_A);
      const byRef = new Map(awaiting.map((s) => [s.settlementRef, s.chainStatus]));
      expect(byRef.get(`0x${E1}`), "an earlier Executed must not shadow a later Finalized").toBe(3);
      expect(byRef.get(`0x${E2}`), "within one block, the later index wins").toBe(3);
    });

    it("shows the byte beside OUR settlement too — ruling 48", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anOrder(TENANT_A, ASSET_A, ORDER_A, "f9f9");
      await owner.query(
        `insert into chain_settlements
           (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
         values ($1,'platform',$2,'settled',decode($3,'hex'),$4)`,
        [TENANT_A, ORDER_A, E3, chainAssetId],
      );
      await harvested(E3, STATUS, LANE + 4, 0, { status: 3 });

      const panel = await seam.chainPanelFor({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A, [
        ORDER_A,
      ]);
      expect(panel?.settlements).toHaveLength(1);
      expect(panel!.settlements[0]!.chainStatus, "the chain's byte beside our word").toBe(3);
    });

    it("dates 'raised' by SettlementCreated's block time, and by that event only", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, E4, [{ sender: "f1", receiver: "f2" }]);
      await harvested(E4, CREATED, LANE + 5, 0, { blockTime: "2020-01-02T03:04:05Z" });
      // The decoy, inserted LAST: a status event with its own block time, which
      // a read that matched any kind would let overwrite the map.
      await harvested(E4, STATUS, LANE + 6, 0, { status: 1, blockTime: "2021-06-07T08:09:10Z" });

      const [e4] = (await seam.ingestedAwaitingVerdict(TENANT_A)).filter((s) => s.settlementRef === `0x${E4}`);
      expect(e4?.raisedAt?.toISOString()).toBe("2020-01-02T03:04:05.000Z");
    });

    it("leaves 'raised' null for a row harvested before 0052, never the epoch", async () => {
      const chainAssetId = await aTokenizedAsset();
      await anIngested(chainAssetId, E1, [{ sender: "f1", receiver: "f2" }]);
      await harvested(E1, CREATED, LANE + 7, 0, { blockTime: null });

      const [e1] = (await seam.ingestedAwaitingVerdict(TENANT_A)).filter((s) => s.settlementRef === `0x${E1}`);
      expect(e1?.raisedAt, "no block time means our clock, said so — never 1970").toBeNull();
    });
  });

  /**
   * PR 9a, item 1 — JUDGED EXTERNAL SETTLEMENTS: the history beside the queue.
   *
   * `ingestedAwaitingVerdict` is keyed on `verdict_id is null`; the moment the
   * mediate runner links the verdict, a stranger's settlement leaves the queue
   * and — until this read — was listed nowhere (Sitting Five: B-11 falsified;
   * captures s5c-21/22/25 read "None awaiting a verdict." while two refused
   * settlements sat in `chain_settlements`). This read is the complement:
   * external, judged, tenant-scoped, with TWO WITNESSES KEPT APART (9a ruling
   * 1.2): `rejected_at` is the CHAIN'S word, written by the interpreter from
   * the harvested `SettlementStatusUpdated`/`MediatorRejected`; the
   * `mediator_affirmation` evidence row proves OUR extrinsic landed and cannot
   * say what the chain decided — the same step label is written for an
   * affirmation and a rejection (`burst.rs:1372`).
   *
   * EVERY DECOY IS PLANTED TO WIN (rule 16): the unjudged twin, a platform
   * settlement carrying a verdict, another tenant's judged settlement inserted
   * FIRST, and a later `create_settlement` evidence row on the same settlement
   * — each is exactly what the read would return if one predicate fell.
   */
  describe("judged external settlements — the history beside the queue (9a)", () => {
    // ITS OWN LANE (rule 27): F9 above holds 990_000; these events sit in
    // 991_000 and are swept by reference, the lane asserted empty around it.
    const LANE = 991_000;
    const refOf = (n: number) => "9a".repeat(31) + Buffer.from([n]).toString("hex");
    const REFS = [1, 2, 3, 4, 5, 6].map(refOf);

    /** An external settlement of ANY tenant — `anIngested` above is TENANT_A's. */
    async function anExternalOf(
      tenantId: string,
      chainAssetId: string,
      ref: string,
      amounts: number[],
    ): Promise<string> {
      const { rows } = await owner.query(
        `insert into chain_settlements
           (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
         values ($1,'external',null,'pending',decode($2,'hex'),$3) returning id`,
        [tenantId, ref, chainAssetId],
      );
      const id = rows[0].id as string;
      for (const [i, amount] of amounts.entries()) {
        await owner.query(
          `insert into chain_settlement_legs
             (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount)
           values ($1,$2,$3,decode($4,'hex'),decode($5,'hex'),$6)`,
          [tenantId, id, i, "f1".repeat(32), "f2".repeat(32), amount],
        );
      }
      return id;
    }

    /**
     * A refusal verdict linked onto the settlement, as `link_verdict` writes
     * it: both columns, because ruling 26's FK is composite on
     * `(tenant_id, verdict_id, verdict_allowed)`. No subject and no ruleset —
     * 0043 forbids both on `REFUSE_SETTLEMENT`.
     */
    async function judged(
      tenantId: string,
      settlementId: string,
      reasons: string[],
      allowed = false,
    ): Promise<string> {
      const { rows } = await owner.query(
        `insert into verdicts
           (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
         values ($1, null, 'REFUSE_SETTLEMENT', $2, $3::jsonb, null, '{}'::jsonb, $4) returning id`,
        [tenantId, allowed, JSON.stringify(reasons), `settlement.refused:${settlementId}`],
      );
      await owner.query(
        `update chain_settlements set verdict_id = $1, verdict_allowed = $2 where id = $3`,
        [rows[0].id as string, allowed, settlementId],
      );
      return rows[0].id as string;
    }

    /** The chain's word — the interpreter's write from the harvested 03 + MediatorRejected. */
    async function rejectedOnChain(settlementId: string, at: string): Promise<void> {
      await owner.query(
        `update chain_settlements set domain_state = 'rejected', rejected_at = $1 where id = $2`,
        [at, settlementId],
      );
    }

    /**
     * Our extrinsic's evidence — the runner's row: a step LABEL, a block, its
     * hash. `observedAt` is a SQL expression (the clock is the fixture's to
     * set: a correction is a LATER row at the same step — `evidence-correct`
     * copies the extrinsic and writes `now()`); `extrinsicByte` lets two rows
     * share one extrinsic, as a correction and the row it supersedes do.
     */
    async function evidence(
      tenantId: string,
      settlementId: string,
      step: string,
      block: number,
      hashByte: number,
      observedAt = "now()",
      extrinsicByte = hashByte + 1,
    ): Promise<void> {
      await owner.query(
        `insert into chain_evidence
           (tenant_id, settlement_id, step, block_number, block_hash, extrinsic_hash, events, observed_at)
         values ($1,$2,$3,$4,$5,$6,'ConfidentialAssets(SettlementStatusUpdated', ${observedAt})`,
        [tenantId, settlementId, step, block, Buffer.alloc(32, hashByte), Buffer.alloc(32, extrinsicByte)],
      );
    }

    /** `SettlementCreated` in the harvest with its block time — where "raised" comes from (P33). */
    async function created(ref: string, block: number, blockTime: string): Promise<void> {
      await owner.query(
        `insert into chain_events
           (block_number, event_index, kind, settlement_ref, payload, observed_at, block_time)
         values ($1, 0, 'ConfidentialAssets.SettlementCreated', decode($2,'hex'), decode('00','hex'), now(), $3)`,
        [block, ref, blockTime],
      );
    }

    const laneCount = async () =>
      (
        await owner.query(`select count(*)::int as n from chain_events where block_number between $1 and $2`, [
          LANE,
          LANE + 999,
        ])
      ).rows[0].n as number;

    beforeAll(async () => {
      expect(
        await laneCount(),
        "block lane 991_000 is occupied — another fixture; db:replay the scratch database",
      ).toBe(0);
    });
    afterEach(async () => {
      await owner.query(`delete from chain_events where settlement_ref = any($1::bytea[])`, [
        REFS.map((h) => Buffer.from(h, "hex")),
      ]);
    });
    afterAll(async () => {
      expect(await laneCount(), "the lane must be empty after the sweep").toBe(0);
    });

    it("reports a judged settlement — the chain's word, our reject's evidence, the raise's block time — and not its unjudged twin", async () => {
      const chainAssetId = await aTokenizedAsset();
      const judgedId = await anExternalOf(TENANT_A, chainAssetId, refOf(1), [7]);
      await judged(TENANT_A, judgedId, ["UNKNOWN_COUNTERPARTY"]);
      await rejectedOnChain(judgedId, "2026-09-12T18:01:06Z");
      await evidence(TENANT_A, judgedId, "mediator_affirmation", LANE + 34, 0x82);
      // THE DECOY THE STEP PREDICATE EXISTS FOR: a LATER evidence row on the
      // same settlement under another label. Without `step = 'mediator_affirmation'`
      // the lateral's `order by block_number desc limit 1` returns this one.
      await evidence(TENANT_A, judgedId, "create_settlement", LANE + 99, 0x11);
      await created(refOf(1), LANE + 1, "2026-09-12T17:31:30.001Z");
      const unjudgedId = await anExternalOf(TENANT_A, chainAssetId, refOf(2), [11]);

      const history = await seam.judgedExternal(TENANT_A);

      expect(history.map((s) => s.id)).toEqual([judgedId]);
      const [s] = history;
      expect(s!.settlementRef).toBe(`0x${refOf(1)}`);
      expect(s!.assetId).toBe(ASSET_A);
      expect(s!.assetCode).toBe("ZZREADS001");
      expect(s!.onChainAssetId).toBe(55);
      expect(s!.raisedAt?.toISOString()).toBe("2026-09-12T17:31:30.001Z");
      expect(
        s!.rejectedAt?.toISOString(),
        "the chain's word, from the interpreter's write — never from the step label",
      ).toBe("2026-09-12T18:01:06.000Z");
      expect(s!.verdictAllowed).toBe(false);
      expect(s!.legs).toEqual([{ legId: 0, amount: 7n }]);
      expect(
        s!.reject?.blockNumber,
        "the MEDIATE's row, not the later create_settlement decoy",
      ).toBe(BigInt(LANE + 34));
      expect(s!.reject?.blockHash).toBe(`0x${"82".repeat(32)}`);
      expect(s!.reject?.extrinsicHash).toBe(`0x${"83".repeat(32)}`);
      expect(s!.reject?.superseded, "one row at the step: nothing superseded").toBe(0);

      // THE TWO READS ARE COMPLEMENTS: the twin is still awaiting, and only it.
      expect((await seam.ingestedAwaitingVerdict(TENANT_A)).map((s) => s.id)).toEqual([unjudgedId]);
    });

    /**
     * F-S7-3 (Sitting Seven, 6.10): the Refused line's hash did not follow an
     * evidence correction. `evidence-correct` writes the canonical hash as a
     * NEW row — same settlement, same step, same extrinsic, the block where
     * the extrinsic was found (the SAME block, at Sitting Seven: 25833460),
     * a later `observed_at` — and the lateral ordered by `block_number` alone
     * had no tie-break, so the abandoned row could win. The reject's row is
     * the latest per step, as the CHAIN section's fold reads it, and it says
     * how many rows it supersedes. The abandoned row is planted FIRST — rule
     * 16's decoy, planted where a lookup with no clock reaches it: on a
     * block-number tie the old lateral returned the row scanned first, and
     * a first draft of this test that planted it last stayed green on the
     * hash under the old query.
     */
    it("follows a correction — the latest mediator_affirmation row wins, and it counts the row it superseded (F-S7-3)", async () => {
      const chainAssetId = await aTokenizedAsset();
      const judgedId = await anExternalOf(TENANT_A, chainAssetId, refOf(1), [11]);
      await judged(TENANT_A, judgedId, ["LEGS_NOT_YET_INGESTED"]);
      await rejectedOnChain(judgedId, "2026-09-12T18:23:41Z");
      // The row the correction supersedes: the abandoned block's hash 0xeb…,
      // observed a day earlier — planted first.
      await evidence(TENANT_A, judgedId, "mediator_affirmation", LANE + 34, 0xeb, "now() - interval '1 day'", 0x71);
      // The correction: canonical hash 0xb1…, the SAME block and the SAME
      // extrinsic, observed today.
      await evidence(TENANT_A, judgedId, "mediator_affirmation", LANE + 34, 0xb1, "now()", 0x71);

      const [s] = await seam.judgedExternal(TENANT_A);
      expect(s?.id).toBe(judgedId);
      expect(s?.reject?.blockNumber).toBe(BigInt(LANE + 34));
      expect(s?.reject?.blockHash, "the canonical hash — the correction's row, not the abandoned block's").toBe(
        `0x${"b1".repeat(32)}`,
      );
      expect(s?.reject?.extrinsicHash).toBe(`0x${"71".repeat(32)}`);
      expect(s?.reject?.superseded, "the abandoned row, counted").toBe(1);
    });

    it("reports a judged settlement whose reject has not landed — no evidence, no chain word, no block time", async () => {
      const chainAssetId = await aTokenizedAsset();
      const id = await anExternalOf(TENANT_A, chainAssetId, refOf(3), [11]);
      await judged(TENANT_A, id, ["LEGS_NOT_YET_INGESTED"]);

      const [s] = await seam.judgedExternal(TENANT_A);
      expect(s?.id).toBe(id);
      expect(s?.reject, "no evidence row: the mediate is queued, failing, or unobserved").toBeNull();
      expect(s?.rejectedAt, "nothing harvested: the chain has not spoken").toBeNull();
      expect(s?.raisedAt, "no SettlementCreated with a block time: our clock, said so").toBeNull();
    });

    /**
     * 1.1 — A PLATFORM SETTLEMENT CARRYING A VERDICT is the decoy for
     * `origin = 'external'`: `fiamora` itself holds two (S1's SETTLE verdict,
     * S2's harness refusal), and a history that listed them would file our own
     * settlements under "refused by you".
     */
    it("does not report a platform settlement that carries a verdict", async () => {
      const chainAssetId = await aTokenizedAsset();
      const orderId = "0e9a0000-0000-4000-8000-000000000001";
      await anOrder(TENANT_A, ASSET_A, orderId, "9a01");
      const { rows } = await owner.query(
        `insert into chain_settlements
           (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
         values ($1,'platform',$2,'pending',decode($3,'hex'),$4) returning id`,
        [TENANT_A, orderId, refOf(4), chainAssetId],
      );
      await judged(TENANT_A, rows[0].id as string, ["UNKNOWN_COUNTERPARTY"]);

      expect(
        await seam.judgedExternal(TENANT_A),
        "ours is judged too, and it is not a stranger's — origin decides, not the verdict",
      ).toEqual([]);
    });

    it("does not report another tenant's judged settlement — planted first, where an unscoped read would reach it", async () => {
      const bAsset = await bTokenizedAsset();
      const bId = await anExternalOf(TENANT_B, bAsset, refOf(5), [3]);
      await judged(TENANT_B, bId, ["UNKNOWN_COUNTERPARTY"]);
      await evidence(TENANT_B, bId, "mediator_affirmation", LANE + 40, 0x44);
      const aAsset = await aTokenizedAsset();
      const aId = await anExternalOf(TENANT_A, aAsset, refOf(6), [5]);
      await judged(TENANT_A, aId, ["UNKNOWN_COUNTERPARTY"]);

      expect((await seam.judgedExternal(TENANT_A)).map((s) => s.id), "RLS, asked at the seam").toEqual([aId]);
      expect((await seam.judgedExternal(TENANT_B)).map((s) => s.id)).toEqual([bId]);
      // THE DECOY WINS WITHOUT THE SCOPE: the owner, with no tenant context and
      // the same predicate, sees both — B first. Narrowed to the two fixture
      // tenants because the scratch database keeps other suites' rows (rule 27).
      const { rows } = await owner.query(
        `select id from chain_settlements
          where origin = 'external' and verdict_id is not null and tenant_id = any($1::uuid[])
          order by created_at`,
        [[TENANT_A, TENANT_B]],
      );
      expect(rows.map((r) => r.id)).toEqual([bId, aId]);
    });

    it("orders the history by the raise's block time and folds each settlement's legs", async () => {
      const chainAssetId = await aTokenizedAsset();
      // Inserted FIRST, raised LATER — insertion order must not win.
      const later = await anExternalOf(TENANT_A, chainAssetId, refOf(2), [2, 3]);
      await judged(TENANT_A, later, ["UNKNOWN_COUNTERPARTY"]);
      await created(refOf(2), LANE + 60, "2026-09-12T18:23:30Z");
      const earlier = await anExternalOf(TENANT_A, chainAssetId, refOf(1), [1]);
      await judged(TENANT_A, earlier, ["UNKNOWN_COUNTERPARTY"]);
      await created(refOf(1), LANE + 50, "2026-09-12T17:31:30Z");

      const history = await seam.judgedExternal(TENANT_A);
      expect(history.map((s) => s.id), "by the chain's clock, not our insertion order").toEqual([earlier, later]);
      expect(history[1]!.legs).toEqual([
        { legId: 0, amount: 2n },
        { legId: 1, amount: 3n },
      ]);
    });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 R1a — THE CONSOLE'S FOUR READS (the order's stop 4; addendum 1,
 * D, K): the gateway per instance, the queue across every operator, and two
 * per-operator counts — each under `withUser` alone, through the console's
 * policies, for a person who holds a live platform seat. The seam's first
 * reads without a tenant: the platform's facts, admitted by the seat.
 *
 * THE DECOYS: a one-shot's row beside the continuous workers — inserted first
 * and freshest, so a read that forgot the filter would return it (#116's
 * shape) — and a person with no seat, who reads none of the queue. Two
 * tenants of this describe's own (`c0a504e0-…`), and the halves on chain from
 * `ON_CHAIN_SPANS.consoleReads`, under the gate alone (R-6).
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1a: the console's four reads — under withUser, admitted by the seat", () => {
  const cid = (group: string, n: string) => `c0a504e0-${group}-4000-8000-0000000000${n}`;
  const T = { a: cid("0001", "01"), b: cid("0001", "02") };
  const VIEWER = { seated: cid("0002", "01"), unseated: cid("0002", "02") };
  const ENTITY = { a: cid("0003", "01"), b: cid("0003", "02") };
  const ASSET = { a1: cid("0004", "01"), a2: cid("0004", "02"), b1: cid("0004", "03") };
  let owner: Pool;
  let seam: ChainSeam;

  async function sweepConsole(): Promise<void> {
    const tenants = Object.values(T);
    for (const table of ["chain_jobs", "chain_assets", "asset_policies", "assets", "legal_entities"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
    }
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
    await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(VIEWER)]);
    await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(VIEWER)]);
    await owner.query(`delete from chain_service_status where instance like 'r1a-%' or instance in ('gateway', 'gateway-once')`);
  }

  beforeAll(async () => {
    owner = ownerPool();
    seam = new ChainSeam();
    await sweepConsole();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'R1a Reads A', 'r1a-reads-a'), ($2, 'R1a Reads B', 'r1a-reads-b')`, [T.a, T.b]);
    await owner.query(`insert into users (id, email) values ($1, 'seated@r1a-reads.invalid'), ($2, 'unseated@r1a-reads.invalid')`, [
      VIEWER.seated, VIEWER.unseated,
    ]);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the seam reads test')`, [VIEWER.seated]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'R1a Reads A Ltd', 'company', 'GB', 'C0A504E1'), ($3, $4, 'R1a Reads B Ltd', 'company', 'GB', 'C0A504E2')`,
      [ENTITY.a, T.a, ENTITY.b, T.b],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values
         ($1, $2, $3, 'R1a Reads A1', 'equity_share', 100), ($4, $2, $3, 'R1a Reads A2', 'equity_share', 100), ($5, $6, $7, 'R1a Reads B1', 'equity_share', 100)`,
      [ASSET.a1, T.a, ENTITY.a, ASSET.a2, ASSET.b1, T.b, ENTITY.b],
    );
    await plantDefaultPolicies(owner, Object.values(T));
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, last_error, created_at) values
         ($1, 'tokenize', 'r1a-reads:a-queued', 'queued', null, null, now() - interval '30 minutes'),
         ($1, 'tokenize', 'r1a-reads:a-running', 'running', null, null, now() - interval '1 minute'),
         ($1, 'tokenize', 'r1a-reads:a-retrying', 'failed', now() + interval '1 minute', 'NodeUnreachable', now()),
         ($1, 'mediate', 'r1a-reads:a-hand', 'failed', null, 'mediate job yields — a person''s hand', now()),
         ($1, 'tokenize', 'r1a-reads:a-done', 'done', null, null, now()),
         ($2, 'tokenize', 'r1a-reads:b-queued', 'queued', null, null, now() - interval '2 hours'),
         ($2, 'tokenize', 'r1a-reads:b-retrying', 'failed', now() + interval '1 minute', 'NodeUnreachable', now())`,
      [T.a, T.b],
    );
  });

  afterAll(async () => {
    await sweepConsole();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where id::text like 'c0a504e0-%')::int as tenants,
              (select count(*) from users where id::text like 'c0a504e0-%')::int as users,
              (select count(*) from chain_service_status where instance like 'r1a-%')::int as instances`,
    );
    expect(rows, "this describe leaves nothing behind").toEqual([{ tenants: 0, users: 0, instances: 0 }]);
    await owner.end();
  });

  it("serviceObservations: every CONTINUOUS worker's row, ordered by instance — never a one-shot's, however fresh", async () => {
    await owner.query(`delete from chain_service_status`);
    await owner.query(
      `insert into chain_service_status (instance, runtime_spec_version, dart_rev, last_synced_block, root_matches, heartbeat_at) values
         ('gateway-once', 9999999, 'ONESHOT0', 1, false, now()),
         ('r1a-gw-2', 8001020, 'r1a00002', 300, true, now() - interval '2 seconds'),
         ('gateway', 8001020, 'bbfb31e3', 200, true, now() - interval '3 seconds'),
         ('r1a-gw-1', 8001020, 'r1a00001', 100, false, now() - interval '4 seconds')`,
    );
    const observed = await seam.serviceObservations();
    expect(observed.map((row) => [row.instance, row.dartRev, row.lastSyncedBlock, row.rootMatches])).toEqual([
      ["gateway", "bbfb31e3", 200n, true],
      ["r1a-gw-1", "r1a00001", 100n, false],
      ["r1a-gw-2", "r1a00002", 300n, true],
    ]);
    await owner.query(`delete from chain_service_status`);
    expect(await seam.serviceObservations(), "no worker has reported: no card, not a zero").toEqual([]);
  });

  it("queueAcrossOperators: the queue's numbers for a seated person, every operator's queue — and nothing for a person with no seat (R1b: the card's names)", async () => {
    const queue = await seam.queueAcrossOperators(VIEWER.seated);
    const { rows } = await owner.query(
      `select count(*) filter (where state = 'queued')::int as queued,
              count(*) filter (where state = 'running')::int as running,
              count(*) filter (where state = 'failed' and next_attempt_at is not null)::int as retrying
         from chain_jobs`,
    );
    expect(queue).toMatchObject({ queued: rows[0].queued, running: rows[0].running, failed: rows[0].retrying });
    // This describe's own rows are among them: B's queued is two hours old, the oldest; A's hand is a yield nobody decided.
    expect(queue.queued).toBeGreaterThanOrEqual(2);
    expect(queue.awaitingMediator).toBeGreaterThanOrEqual(1);
    expect(queue.oldestQueuedAt?.getTime()).toBeLessThanOrEqual(Date.now() - 7_200_000);

    expect(await seam.queueAcrossOperators(VIEWER.unseated)).toEqual({
      queued: 0,
      running: 0,
      failed: 0,
      stopped: 0,
      awaitingMediator: 0,
      failuresLast24h: 0,
      oldestQueuedAt: null,
      nextRetryAt: null,
    });
  });

  it("queueByTenant: each operator's OPEN jobs — queued, running, failed with a retry; never done, never a hand's", async () => {
    const open = await seam.queueByTenant(VIEWER.seated);
    expect([open.get(T.a), open.get(T.b)]).toEqual([3, 2]);
    expect((await seam.queueByTenant(VIEWER.unseated)).size).toBe(0);
  });

  it.runIf(UNDER_GATE)("onChainByTenant: each operator's assets on chain, by the settle interlock's predicate — complete WITH an id", async () => {
    await plantChainHalf(owner, { tenantId: T.a, assetId: ASSET.a1, onChainAssetId: ON_CHAIN_SPANS.consoleReads.from + 1 });
    await plantChainHalf(owner, { tenantId: T.a, assetId: ASSET.a2, onChainAssetId: ON_CHAIN_SPANS.consoleReads.from + 2 });
    await plantChainHalf(owner, { tenantId: T.b, assetId: ASSET.b1, onChainAssetId: ON_CHAIN_SPANS.consoleReads.from + 3 });
    // A2 spoiled to complete-WITHOUT-an-id and B1 to still bursting: neither is on chain (desk chore 10's predicate).
    await owner.query(`update chain_assets set on_chain_asset_id = null where asset_id = $1`, [ASSET.a2]);
    await owner.query(`update chain_assets set burst_state = 'minting', completed_at = null where asset_id = $1`, [ASSET.b1]);
    const onChain = await seam.onChainByTenant(VIEWER.seated);
    expect([onChain.get(T.a), onChain.get(T.b) ?? 0]).toEqual([1, 0]);
    expect((await seam.onChainByTenant(VIEWER.unseated)).size).toBe(0);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 R1b — THE QUEUE CARD'S TWO PREDICATES, THE JOBS PAGE'S READ, AN
 * OPERATOR'S CHAIN HALVES (the order's stops 2, 5, 6; addendum 1, F, G, N):
 * each under `withUser` alone, through 0065's `chain_jobs` and `chain_assets`
 * console policies — from `chain_jobs` alone where the console reads no hand,
 * settlement or decision.
 *
 * AWAITING A MEDIATOR is R1c's now, by the hands (stop 1 (d)): its proof is
 * the describe at this file's end.
 *
 * FAILURES, LAST 24 H — THE NUMBER AND THE LIST ARE ONE PREDICATE (addendum
 * 1, G): the card's count equals the jobs page's `?failures=24h` total, asked
 * of the same read; a yield is never a failure, a retried job that finished
 * is one, a job last attempted 25 hours ago is not.
 *
 * This describe's own namespace (rule 27): ids `c0b104e0-…`, references
 * `c0b104e0-…:…`, on-chain ids from `ON_CHAIN_SPANS.consoleReads` above its
 * R1a describe's three (from + 21).
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1b: the queue card's predicates, the jobs read, an operator's chain halves — under withUser, admitted by the seat", () => {
  const rid = (group: string, n: string) => `c0b104e0-${group}-4000-8000-0000000000${n}`;
  const T = { x: rid("0001", "01"), y: rid("0001", "02") };
  const VIEWER = { seated: rid("0002", "01"), unseated: rid("0002", "02") };
  const ENTITY = { x: rid("0003", "01") };
  const ASSET = { x1: rid("0004", "01"), x2: rid("0004", "02") };
  /** Settlements and verdicts, as the gateway keys a `mediate` job: `<settlement>:<verdict>`. */
  const S = { held: rid("0005", "01"), decided: rid("0005", "02"), yDecided: rid("0005", "03") };
  const V = { engine: rid("0006", "01"), person: rid("0006", "02"), heldPerson: rid("0006", "03") };
  const ref = (settlement: string, verdict: string) => `${settlement}:${verdict}`;
  let owner: Pool;
  let seam: ChainSeam;

  async function sweepR1b(): Promise<void> {
    const tenants = Object.values(T);
    for (const table of ["chain_jobs", "chain_assets", "asset_policies", "assets", "legal_entities"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
    }
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
    await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(VIEWER)]);
    await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(VIEWER)]);
  }

  /** A job, its clock and its attempts as the gateway would have left them. */
  async function job(tenantId: string, kind: string, domainRef: string, state: string, extra: { next?: string | null; attempts?: number; last?: string | null; created?: string; error?: string | null } = {}) {
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, attempts, last_attempt_at, last_error, created_at)
       values ($1, $2, $3, $4, ${extra.next ?? "null"}, $5, ${extra.last ?? "null"}, $6, ${extra.created ?? "now()"})`,
      [tenantId, kind, domainRef, state, extra.attempts ?? 0, extra.error ?? null],
    );
  }

  beforeAll(async () => {
    owner = ownerPool();
    seam = new ChainSeam();
    await sweepR1b();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'R1b Reads X', 'r1b-reads-x'), ($2, 'R1b Reads Y', 'r1b-reads-y')`, [T.x, T.y]);
    await owner.query(`insert into users (id, email) values ($1, 'seated@r1b-reads.invalid'), ($2, 'unseated@r1b-reads.invalid')`, [VIEWER.seated, VIEWER.unseated]);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the R1b reads test')`, [VIEWER.seated]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, 'R1b Reads X Ltd', 'company', 'GB', 'C0B104E1')`,
      [ENTITY.x, T.x],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, 'R1b Reads X1', 'equity_share', 100), ($4, $2, $3, 'R1b Reads X2', 'equity_share', 100)`,
      [ASSET.x1, T.x, ENTITY.x, ASSET.x2],
    );
    await plantDefaultPolicies(owner, [T.x]);
    // THE DECOY FIRST: the decided case's engine job stepped aside — every yield's reader would count it.
    await job(T.x, "mediate", ref(S.decided, V.engine), "failed", { attempts: 1, last: "now() - interval '2 hours'", created: "now() - interval '3 hours'", error: "mediate job yields — a person's hand" });
    await job(T.x, "mediate", ref(S.held, V.engine), "failed", { attempts: 1, last: "now() - interval '1 hour'", created: "now() - interval '2 hours'", error: "mediate job yields — a person's hand" });
    // The decided case's own job, raised by the person's decision under its verdict.
    await job(T.x, "mediate", ref(S.decided, V.person), "queued", { created: "now() - interval '1 hour'" });
    // Y — the 24 hours' failures, each kind of row the predicate must tell apart.
    await job(T.y, "tokenize", "c0b104e0:y-retried-done", "done", { attempts: 3, last: "now() - interval '1 hour'" });
    await job(T.y, "tokenize", "c0b104e0:y-failing", "failed", { attempts: 1, next: "now() + interval '290 seconds'", last: "now() - interval '10 minutes'", error: "NodeUnreachable" });
    await job(T.y, "tokenize", "c0b104e0:y-once-done", "done", { attempts: 1, last: "now() - interval '1 hour'" });
    await job(T.y, "tokenize", "c0b104e0:y-old-retried", "done", { attempts: 2, last: "now() - interval '25 hours'", created: "now() - interval '26 hours'" });
    await job(T.y, "mediate", ref(S.yDecided, V.engine), "failed", { attempts: 1, last: "now() - interval '1 hour'", error: "mediate job yields — a person's hand" });
    await job(T.y, "mediate", ref(S.yDecided, V.person), "done", { attempts: 1, last: "now() - interval '30 minutes'" });
  });

  afterAll(async () => {
    await sweepR1b();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where id::text like 'c0b104e0-%')::int as tenants,
              (select count(*) from users where id::text like 'c0b104e0-%')::int as users,
              (select count(*) from chain_jobs where domain_ref like 'c0b104e0%')::int as jobs`,
    );
    expect(rows, "this describe leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0 }]);
    await owner.end();
  });

  // AWAITING A MEDIATOR moved to the hands at R1c (stop 1 (d)): its proof is the describe at this file's end, on real
  // settlements and hands. This describe's two yields carry no settlement, so both read awaiting there.

  it("failures, last 24 h: the card's number is the jobs page's ?failures=24h total — one predicate; a retried job that finished counts, a failing one counts, a yield, a single clean attempt and a day-old retry do not (addendum 1, G)", async () => {
    const queue = await seam.queueAcrossOperators(VIEWER.seated);
    const listed = await seam.jobsAcrossOperators(VIEWER.seated, { failures24h: true }, { limit: 1, offset: 0 });
    expect(queue.failuresLast24h, "the number and the list agree").toBe(listed.total);
    const mine = await seam.jobsAcrossOperators(VIEWER.seated, { failures24h: true, tenantId: T.y }, { limit: 100, offset: 0 });
    expect(mine.rows.map((row) => row.domainRef).sort()).toEqual(["c0b104e0:y-failing", "c0b104e0:y-retried-done"]);
    expect(queue.failuresLast24h).toBeGreaterThanOrEqual(2);
  });

  it("the next retry: the soonest among the failing jobs — Y's, under five minutes away", async () => {
    const { nextRetryAt } = await seam.queueAcrossOperators(VIEWER.seated);
    expect(nextRetryAt).not.toBeNull();
    expect(nextRetryAt!.getTime()).toBeLessThanOrEqual(Date.now() + 290_000);
  });

  it("jobsAcrossOperators: newest first; by kind; by standing; a page and the total — and nothing for a person with no seat", async () => {
    const y = await seam.jobsAcrossOperators(VIEWER.seated, { tenantId: T.y }, { limit: 100, offset: 0 });
    // Newest first by created_at: the day-old retry last.
    expect(y.rows.at(-1)?.domainRef).toBe("c0b104e0:y-old-retried");
    expect(y.total).toBe(6);
    const failing = y.rows.find((row) => row.domainRef === "c0b104e0:y-failing");
    expect(failing).toMatchObject({ kind: "tokenize", standing: "failed", attempts: 1, lastError: "NodeUnreachable", tenantId: T.y });
    expect(failing?.nextAttemptAt).toBeInstanceOf(Date);
    const tokenize = await seam.jobsAcrossOperators(VIEWER.seated, { tenantId: T.y, kind: "mediate" }, { limit: 100, offset: 0 });
    expect(tokenize.rows.map((row) => row.domainRef).sort()).toEqual([ref(S.yDecided, V.engine), ref(S.yDecided, V.person)].sort());
    const done = await seam.jobsAcrossOperators(VIEWER.seated, { tenantId: T.y, standing: "done" }, { limit: 100, offset: 0 });
    expect(done.total).toBe(4);
    const failedOnly = await seam.jobsAcrossOperators(VIEWER.seated, { tenantId: T.y, standing: "failed" }, { limit: 100, offset: 0 });
    expect(failedOnly.rows.map((row) => row.domainRef), "a yield is not a failing job").toEqual(["c0b104e0:y-failing"]);
    // A PAGE: two at a time, the total the filter's.
    const page = await seam.jobsAcrossOperators(VIEWER.seated, { tenantId: T.y }, { limit: 2, offset: 2 });
    expect(page.rows).toHaveLength(2);
    expect(page.total).toBe(6);
    expect(page.rows.map((row) => row.domainRef)).toEqual(y.rows.slice(2, 4).map((row) => row.domainRef));

    expect(await seam.jobsAcrossOperators(VIEWER.unseated, {}, { limit: 100, offset: 0 })).toEqual({ rows: [], total: 0, subjects: 0 });
  });

  it.runIf(UNDER_GATE)("chainHalvesOf: one operator's halves by domain asset id — the id, the code, the burst's state; nothing for a person with no seat", async () => {
    await plantChainHalf(owner, { tenantId: T.x, assetId: ASSET.x1, onChainAssetId: ON_CHAIN_SPANS.consoleReads.from + 21 });
    const halves = await seam.chainHalvesOf(VIEWER.seated, T.x);
    expect([...halves.keys()]).toEqual([ASSET.x1]);
    expect(halves.get(ASSET.x1)).toEqual({ onChainAssetId: ON_CHAIN_SPANS.consoleReads.from + 21, code: `ZZ${ON_CHAIN_SPANS.consoleReads.from + 21}`, burstState: "complete" });
    expect((await seam.chainHalvesOf(VIEWER.seated, T.y)).size).toBe(0);
    expect((await seam.chainHalvesOf(VIEWER.unseated, T.x)).size).toBe(0);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 R1c — AWAITING A MEDIATOR, BY THE HANDS (the order's stop 1 (d);
 * the reading, F1): a `mediate` that stepped aside is DECIDED where a person's
 * decision is laid on its settlement (`chain_mediation_hands`, kind
 * `decision`, keyed on `chain_jobs.settlement_id`, 0066's console read), and
 * AWAITING otherwise — a hold is a person who has not yet decided.
 *
 *   THE HELD CASE, TWO YIELDS: both read awaiting; the card counts the
 *     settlement once, the page lists both jobs, and the read says on how many
 *     settlements they stand.
 *   THE DECIDED CASE: its yield reads decided; its decision's own job by its
 *     state. Its decision hand is planted FIRST — the decoy (rule 16): a
 *     predicate that lost `settlement_id` would call the held case decided.
 *   THE EDGE, CLOSED: a settlement no longer pending, a decision laid, and no
 *     decision job — R1b's predicate, from `chain_jobs` alone, read it
 *     awaiting; the hands read it decided.
 *
 * Real settlements, real hands: the mediation world's chain asset B, Priya's
 * mediator seat on B, a verdict of Halford's. UNDER THE GATE ONLY, as every
 * world with chain rows. This describe's own namespace (rule 27): ids
 * `5e771ed1-…`, slugs `r1c-hands-…`, addresses `…@r1c-hands.invalid`.
 * ══════════════════════════════════════════════════════════════════════════ */
describe.runIf(UNDER_GATE)("R1c: awaiting a mediator, by the hands — a decision decides, a hold still awaits; the edge closed (stop 1 (d)) — under the gate only", () => {
  const W = mediationWorld(
    { prefix: "5e771ed1", slug: "r1c-hands", domain: "r1c-hands.invalid", code: "R1CHND", name: "R1c Hands" },
    Date.now() - 10 * 3_600_000,
  );
  const H = W.tenants.halford.id;
  const hid = (group: string, n: string) => `5e771ed1-${group}-4000-8000-0000000000${n}`;
  const S = {
    held: hid("00a1", "01"),
    decided: hid("00a1", "02"),
    edge: hid("00a1", "03"),
    // CONSOLE CHORE 1 (stop 1 (d)): an `affirm` stepped aside on a held settlement, and on a decided one.
    affirmHeld: hid("00a1", "04"),
    affirmDecided: hid("00a1", "05"),
  };
  const V = { e1: hid("00a2", "01"), e2: hid("00a2", "02"), e3: hid("00a2", "03"), e4: hid("00a2", "04"), person: hid("00a2", "05") };
  const ref = (settlement: string, verdict: string) => `${settlement}:${verdict}`;
  /** A world person given a live platform seat for this describe — the console's reader. */
  const SEATED = W.people.lee.id;
  let owner: Pool;
  let seam: ChainSeam;
  let seat: string;
  let verdict: string;

  const yieldJob = (settlement: string, engine: string, ago: string) =>
    owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, last_attempt_at, next_attempt_at, last_error, settlement_id, created_at)
       values ($1, 'mediate', $2, 'failed', 1, now() - $3::interval, null, 'mediate job yields — a person''s hand', $4, now() - $3::interval)`,
      [H, ref(settlement, engine), ago, settlement],
    );
  const hand = (settlement: string, kind: "hold" | "decision") =>
    owner.query(
      `insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, until, seat_id, user_id)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [H, settlement, kind, kind === "decision" ? verdict : null, kind === "hold" ? new Date(Date.now() + 86_400_000) : null, seat, W.people.priya.id],
    );

  beforeAll(async () => {
    owner = ownerPool();
    seam = new ChainSeam();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the R1c hands test')`, [SEATED]);
    seat = await liveSeat(owner, W, "b", "priya", "mediator");
    const { rows } = await owner.query<{ id: string }>(`select id from verdicts where tenant_id = $1 order by id limit 1`, [H]);
    verdict = rows[0]!.id;
    await owner.query(
      `insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values
         ($1, $4, 'external', $5, 'pending'), ($2, $4, 'external', $5, 'pending'), ($3, $4, 'external', $5, 'settled')`,
      [S.held, S.decided, S.edge, H, W.assets.b.chainId],
    );
    // THE DECOY FIRST (rule 16): the decided case's decision, laid before the held case's hold.
    await hand(S.decided, "decision");
    await yieldJob(S.decided, V.e3, "3 hours");
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id, created_at) values ($1, 'mediate', $2, 'queued', $3, now() - interval '1 hour')`,
      [H, ref(S.decided, V.person), S.decided],
    );
    // The held case: a hold, and two engine jobs that stepped aside for it.
    await hand(S.held, "hold");
    await yieldJob(S.held, V.e1, "2 hours");
    await yieldJob(S.held, V.e2, "90 minutes");
    // THE EDGE: settled already, a decision laid — and no decision job raised, because the settlement was not pending.
    await hand(S.edge, "decision");
    await yieldJob(S.edge, V.e4, "4 hours");
    // CONSOLE CHORE 1 (stop 1 (d)): AN AFFIRM FAILED WITH NO RETRY — the founder's Recovery row's shape, which no code
    // writes — on a settlement a hold stands on and on one a decision stands on. R1c's predicate read the first
    // awaiting a mediator and the second decided; the narrowed one reads both stopped.
    await owner.query(
      `insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $3, 'external', $4, 'pending'), ($2, $3, 'external', $4, 'pending')`,
      [S.affirmHeld, S.affirmDecided, H, W.assets.b.chainId],
    );
    await hand(S.affirmHeld, "hold");
    await hand(S.affirmDecided, "decision");
    for (const [settlement, ago] of [[S.affirmHeld, "5 hours"], [S.affirmDecided, "6 hours"]] as const) {
      await owner.query(
        `insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, last_attempt_at, next_attempt_at, last_error, settlement_id, created_at)
         values ($1, 'affirm', $2, 'failed', 1, null, null, null, $3, now() - $4::interval)`,
        [H, `${settlement}:issuer`, settlement, ago],
      );
    }
  });

  afterAll(async () => {
    try {
      await owner.query(`delete from platform_seats where user_id = $1`, [SEATED]);
      const left = await sweepDeskWorld(owner, W);
      expect(left, "this describe leaves nothing behind").toEqual(Object.fromEntries(Object.keys(left).map((key) => [key, 0])));
    } finally {
      await owner.end();
    }
  });

  const standingsOf = async (subject: string) =>
    (await seam.jobsAcrossOperators(SEATED, { subject }, { limit: 100, offset: 0 })).rows.map((row) => [row.domainRef, row.standing]);

  it("the held case: both yields await a mediator — a hold is a person who has not decided", async () => {
    expect(await standingsOf(S.held)).toEqual([
      [ref(S.held, V.e2), "awaiting"],
      [ref(S.held, V.e1), "awaiting"],
    ]);
  });

  it("the decided case: its yield stepped aside — decided; its decision's own job by its state", async () => {
    expect(await standingsOf(S.decided)).toEqual([
      [ref(S.decided, V.person), "queued"],
      [ref(S.decided, V.e3), "decided"],
    ]);
  });

  it("THE EDGE: a decision on a settlement no longer pending raised no job — and its yield reads decided, not awaiting", async () => {
    expect(await standingsOf(S.edge)).toEqual([[ref(S.edge, V.e4), "decided"]]);
    const awaiting = await seam.jobsAcrossOperators(SEATED, { standing: "awaiting", subject: S.edge }, { limit: 100, offset: 0 });
    expect(awaiting.total).toBe(0);
  });

  it("the card counts the held case ONCE for its two yields; the page lists both, and says they stand on one settlement", async () => {
    const page = await seam.jobsAcrossOperators(SEATED, { standing: "awaiting", subject: S.held }, { limit: 100, offset: 0 });
    expect([page.total, page.subjects]).toEqual([2, 1]);
    const before = (await seam.queueAcrossOperators(SEATED)).awaitingMediator;
    // The held case decided: ONE fewer awaiting, not two — a case is one, however many engine jobs stepped aside for it.
    const { rows } = await hand(S.held, "decision");
    try {
      expect((await seam.queueAcrossOperators(SEATED)).awaitingMediator).toBe(before - 1);
      expect(await standingsOf(S.held)).toEqual([
        [ref(S.held, V.e2), "decided"],
        [ref(S.held, V.e1), "decided"],
      ]);
    } finally {
      await owner.query(`delete from chain_mediation_hands where id = $1`, [rows[0].id]);
    }
    expect((await seam.queueAcrossOperators(SEATED)).awaitingMediator).toBe(before);
  });

  it("a subject that is no uuid matches nothing — never every job", async () => {
    expect(await seam.jobsAcrossOperators(SEATED, { subject: "not-a-subject" }, { limit: 100, offset: 0 })).toEqual({ rows: [], total: 0, subjects: 0 });
  });

  it("console chore 1 (stop 1 (d)): an affirm that stepped aside is STOPPED — a hold on its settlement or a decision, never awaiting a mediator and never decided; the card counts it apart", async () => {
    expect(await standingsOf(S.affirmHeld)).toEqual([[`${S.affirmHeld}:issuer`, "stopped"]]);
    expect(await standingsOf(S.affirmDecided)).toEqual([[`${S.affirmDecided}:issuer`, "stopped"]]);
    for (const subject of [S.affirmHeld, S.affirmDecided]) {
      expect((await seam.jobsAcrossOperators(SEATED, { standing: "awaiting", subject }, { limit: 100, offset: 0 })).total, "never awaiting").toBe(0);
      expect((await seam.jobsAcrossOperators(SEATED, { standing: "stopped", subject }, { limit: 100, offset: 0 })).total, "stopped").toBe(1);
    }
    // The held case's `mediate` yields still await, beside it — the narrowing names the kind, it takes nothing else away.
    expect((await seam.jobsAcrossOperators(SEATED, { standing: "awaiting", subject: S.held }, { limit: 100, offset: 0 })).total).toBe(2);
    const counts = await seam.jobCountsAcrossOperators(SEATED, { tenantId: H });
    expect([counts.stopped, counts.stoppedSubjects]).toEqual([2, 2]);
    expect(counts.awaitingSubjects, "the held case alone, once").toBe(1);
    expect((await seam.queueAcrossOperators(SEATED)).stopped).toBeGreaterThanOrEqual(2);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CONSOLE CHORE 1 — THE JOBS PAGE'S READS AT SCALE (the order's stop 1 (b),
 * (c), (d); the reading, F2, F4, F5, P1; addendum 1, D, F): under `withUser`
 * alone, through 0065's console policy on `chain_jobs`. Without chain rows —
 * every subject here is `domain_ref`'s first part, so no settlement and no
 * hand is needed; the hands' half of the narrowing is the R1c describe's.
 *
 *   A — DONE: a settlement's chain, `settle` (2 attempts) → `affirm` → `affirm`
 *       → `mediate` → `claim` → `counter_update` (12 attempts), the repeated
 *       kind kept in created order;
 *   B — STOPPED: its `settle` done, its `affirm` failed with no retry and no
 *       attempt recorded — the founder's Recovery row's shape. THE PAIR THAT
 *       DIVERGES (F2, rule 20): a subject with a done step and a stopped one,
 *       so *the subjects of the done jobs* (3) and *the subjects all done* (2)
 *       are told apart;
 *   C — FAILING, its retry scheduled; D — AWAITING, a `mediate`'s yield with no
 *       hand; E — QUEUED, the newest clock of all; F — DONE, the newest done.
 *   Q's G — another operator's, the decoy the operator filter keeps out (rule
 *       16), done and newer than A so an unfiltered read would rank it.
 *
 * This describe's own namespace (rule 27): tenants and viewers `c0cc1e00-…`;
 * subjects `cc1a00a0-…` to `cc1f00f0-…` and `cc100000-…` — each its own first
 * eight, so a search by them finds exactly one; references
 * `cc1…:…`, nothing else in the suite begins so.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("console chore 1: the counts, the subjects, the narrowing and the search — under withUser, admitted by the seat", () => {
  const nid = (group: string, n: string) => `c0cc1e00-${group}-4000-8000-0000000000${n}`;
  // R — a third operator, whose one job shares Q's subject's text (the review, #1).
  const T = { p: nid("0001", "01"), q: nid("0001", "02"), r: nid("0001", "03") };
  const VIEWER = { seated: nid("0002", "01"), unseated: nid("0002", "02") };
  const SUBJECT = {
    a: "cc1a00a0-0000-4000-8000-000000000001",
    b: "cc1b00b0-0000-4000-8000-000000000001",
    c: "cc1c00c0-0000-4000-8000-000000000001",
    d: "cc1d00d0-0000-4000-8000-000000000001",
    e: "cc1e00e0-0000-4000-8000-000000000001",
    f: "cc1f00f0-0000-4000-8000-000000000001",
    g: "cc100000-0000-4000-8000-000000000001",
    // ONE TEXT, TWO OPERATORS: Q's tokenise and R's settle — the idempotency key is (kind, domain_ref), across tenants.
    shared: "cc1ab0ab-0000-4000-8000-000000000001",
  };
  const VERDICT = "cc1dd000-0000-4000-8000-000000000002";
  let owner: Pool;
  let seam: ChainSeam;

  async function sweepCc1(): Promise<void> {
    await owner.query(`delete from chain_jobs where tenant_id = any($1::uuid[])`, [Object.values(T)]);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [Object.values(T)]);
    await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(VIEWER)]);
    await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(VIEWER)]);
  }

  /** A job as the gateway would have left it — its clocks as intervals ago. */
  async function job(
    tenantId: string,
    kind: string,
    domainRef: string,
    state: string,
    at: { created: string; last?: string; next?: string; attempts?: number; error?: string },
  ) {
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, created_at, last_attempt_at, next_attempt_at, last_error)
       values ($1, $2, $3, $4, $5, now() - $6::interval, now() - $7::interval, now() + $8::interval, $9)`,
      [tenantId, kind, domainRef, state, at.attempts ?? 1, at.created, at.last ?? null, at.next ?? null, at.error ?? null],
    );
  }

  beforeAll(async () => {
    owner = ownerPool();
    seam = new ChainSeam();
    await sweepCc1();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'Cc1 Reads P', 'cc1-reads-p'), ($2, 'Cc1 Reads Q', 'cc1-reads-q'), ($3, 'Cc1 Reads R', 'cc1-reads-r')`, [
      T.p,
      T.q,
      T.r,
    ]);
    await owner.query(`insert into users (id, email) values ($1, 'seated@cc1-reads.invalid'), ($2, 'unseated@cc1-reads.invalid')`, [VIEWER.seated, VIEWER.unseated]);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the console chore 1 reads test')`, [VIEWER.seated]);
    // THE DECOY FIRST (rule 16): Q's done subject, newer than A — a read that lost its operator filter would rank it.
    await job(T.q, "tokenize", SUBJECT.g, "done", { created: "3 hours", last: "3 hours" });
    await job(T.q, "tokenize", SUBJECT.shared, "done", { created: "4 hours", last: "4 hours" });
    await job(T.r, "settle", SUBJECT.shared, "done", { created: "4 hours", last: "4 hours" });
    // A — a settlement's chain, done; created first to last, the clocks hours old.
    await job(T.p, "settle", SUBJECT.a, "done", { created: "10 hours", last: "9 hours 59 minutes", attempts: 2 });
    await job(T.p, "affirm", `${SUBJECT.a}:issuer`, "done", { created: "9 hours 58 minutes", last: "9 hours 57 minutes" });
    await job(T.p, "affirm", `${SUBJECT.a}:investor`, "done", { created: "9 hours 56 minutes", last: "9 hours 55 minutes" });
    await job(T.p, "mediate", `${SUBJECT.a}:${VERDICT}`, "done", { created: "9 hours 54 minutes", last: "9 hours 53 minutes" });
    await job(T.p, "claim", SUBJECT.a, "done", { created: "9 hours 52 minutes", last: "9 hours 51 minutes" });
    await job(T.p, "counter_update", `${SUBJECT.a}:counter`, "done", { created: "9 hours 51 minutes", last: "9 hours", attempts: 12 });
    // B — its settle done; its affirm failed with no retry and no attempt recorded.
    await job(T.p, "settle", SUBJECT.b, "done", { created: "8 hours", last: "8 hours" });
    await job(T.p, "affirm", `${SUBJECT.b}:issuer`, "failed", { created: "7 hours" });
    // C — failing, its retry five minutes away.
    await job(T.p, "tokenize", SUBJECT.c, "failed", { created: "1 hour", last: "10 minutes", next: "5 minutes", attempts: 3, error: "NodeUnreachable" });
    // D — a mediate's yield, no hand on anything: awaiting a mediator.
    await job(T.p, "mediate", `${SUBJECT.d}:${VERDICT}`, "failed", { created: "3 hours", last: "2 hours", error: "mediate job yields — a person's hand" });
    // E — queued, the newest clock of all; F — done, the newest done. E CARRIES A RETRY CLOCK SOONER THAN C's (addendum 3,
    // B; rule 16): a `requeue_due` leaves one on a queued row, and a soonest-retry read that lost its FAILING filter takes it.
    await job(T.p, "tokenize", SUBJECT.e, "queued", { created: "5 seconds", attempts: 0, next: "1 minute" });
    await job(T.p, "provision_investor_account", SUBJECT.f, "done", { created: "11 minutes", last: "10 minutes" });
  });

  afterAll(async () => {
    try {
      await sweepCc1();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where id::text like 'c0cc1e00-%')::int as tenants,
                (select count(*) from users where id::text like 'c0cc1e00-%')::int as users,
                (select count(*) from chain_jobs where domain_ref like 'cc1%')::int as jobs`,
      );
      expect(rows, "this describe leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0 }]);
    } finally {
      await owner.end();
    }
  });

  const P = { tenantId: T.p };
  const subjectsOf = async (filter: Parameters<ChainSeam["subjectsAcrossOperators"]>[1], page = { limit: 100, offset: 0 }) =>
    (await seam.subjectsAcrossOperators(VIEWER.seated, filter, page)).rows.map((row) => row.subject);

  it("THE NARROWING (stop 1 (d)): B's affirm, failed with no retry, is stopped — not awaiting a mediator; D's mediate yield awaits; each standing's filter lists its own", async () => {
    const standing = async (filter: "awaiting" | "stopped") =>
      (await seam.jobsAcrossOperators(VIEWER.seated, { ...P, standing: filter }, { limit: 100, offset: 0 })).rows.map((row) => [row.kind, row.subject, row.standing]);
    expect(await standing("awaiting")).toEqual([["mediate", SUBJECT.d, "awaiting"]]);
    expect(await standing("stopped")).toEqual([["affirm", SUBJECT.b, "stopped"]]);
    // A yield is not failing: the failing filter is C's alone.
    expect((await seam.jobsAcrossOperators(VIEWER.seated, { ...P, standing: "failed" }, { limit: 100, offset: 0 })).rows.map((row) => row.subject)).toEqual([SUBJECT.c]);
  });

  it("THE COUNTS (stop 1 (c)): every standing's jobs, the subjects four ways, the subjects of the done jobs — B's settle among them (F2) — the last clocks, the oldest a person answers; open is the Operators register's count", async () => {
    const counts = await seam.jobCountsAcrossOperators(VIEWER.seated, P);
    expect(counts).toMatchObject({
      jobs: 12,
      queued: 1,
      running: 0,
      failing: 1,
      stopped: 1,
      awaiting: 1,
      done: 8,
      open: 2,
      subjects: 6,
      attentionSubjects: 4,
      awaitingSubjects: 1,
      stoppedSubjects: 1,
      personSubjects: 2,
      // F2 (addendum 1, A): THE SUBJECTS OF THE DONE JOBS — A, B and F. The subjects all done would be A and F alone.
      doneSubjects: 3,
    });
    expect(counts.open, "the Operators register's Jobs column, the same count").toBe((await seam.queueByTenant(VIEWER.seated)).get(T.p));
    // The last clock is E's creation, seconds ago; the last done is F's attempt, ten minutes ago.
    expect(Date.now() - counts.lastAt!.getTime()).toBeLessThan(120_000);
    expect(Date.now() - counts.lastDoneAt!.getTime()).toBeGreaterThan(9 * 60_000);
    expect(Date.now() - counts.lastDoneAt!.getTime()).toBeLessThan(12 * 60_000);
    // THE SOONEST RETRY AMONG THE FAILING (addendum 3, B): C's, five minutes away — never queued E's minute, the decoy.
    expect(counts.nextRetryAt!.getTime() - Date.now()).toBeGreaterThan(4 * 60_000);
    expect(counts.nextRetryAt!.getTime() - Date.now()).toBeLessThan(6 * 60_000);
    expect((await seam.jobCountsAcrossOperators(VIEWER.seated, { ...P, kind: "settle" })).nextRetryAt, "nothing failing under the filter: none").toBeNull();
    // THE OLDEST A PERSON ANSWERS: B's affirm, seven hours stopped (no attempt — its creation), before D's two-hour yield.
    expect(counts.oldest).toMatchObject({ tenantId: T.p, kind: "affirm", subject: SUBJECT.b, standing: "stopped", settlementId: null });
    expect(Date.now() - counts.oldest!.since.getTime()).toBeGreaterThan(6.5 * 3_600_000);
    expect(Date.now() - counts.oldest!.since.getTime()).toBeLessThan(7.5 * 3_600_000);
    // By kind and by subject, the same read: the standing links' and level three's numbers.
    expect(await seam.jobCountsAcrossOperators(VIEWER.seated, { ...P, kind: "affirm" })).toMatchObject({ jobs: 3, done: 2, stopped: 1, subjects: 2 });
    expect(await seam.jobCountsAcrossOperators(VIEWER.seated, { subject: SUBJECT.a })).toMatchObject({ jobs: 6, done: 6, subjects: 1, doneSubjects: 1 });
    expect(await seam.jobCountsAcrossOperators(VIEWER.unseated, P)).toMatchObject({ jobs: 0, subjects: 0, oldest: null, lastAt: null });
  });

  it("THE SUBJECTS (stop 1 (b); F4, F5): one row each, the worst first — awaiting, stopped, failing, queued — then the done by their last clock, newest first; never Q's; the attention set alone where asked", async () => {
    expect(await subjectsOf(P)).toEqual([SUBJECT.d, SUBJECT.b, SUBJECT.c, SUBJECT.e, SUBJECT.f, SUBJECT.a]);
    expect(await subjectsOf({ ...P, attention: true })).toEqual([SUBJECT.d, SUBJECT.b, SUBJECT.c, SUBJECT.e]);
    // Every operator: Q's G among the done, by its clock — three hours, between F's ten minutes and A's nine hours. The
    // whole suite's subjects in one page, so another file's rows cannot cut ours off.
    const all = await subjectsOf({}, { limit: 100_000, offset: 0 });
    expect(all.filter((subject) => [SUBJECT.f, SUBJECT.g, SUBJECT.a].includes(subject))).toEqual([SUBJECT.f, SUBJECT.g, SUBJECT.a]);
  });

  it("a subject's steps first to last — the repeated affirm kept, each with its attempts and standing; B's two steps, done then stopped", async () => {
    const read = await seam.subjectsAcrossOperators(VIEWER.seated, P, { limit: 100, offset: 0 });
    const a = read.rows.find((row) => row.subject === SUBJECT.a);
    expect(a?.steps.map((step) => [step.kind, step.attempts, step.standing])).toEqual([
      ["settle", 2, "done"],
      ["affirm", 1, "done"],
      ["affirm", 1, "done"],
      ["mediate", 1, "done"],
      ["claim", 1, "done"],
      ["counter_update", 12, "done"],
    ]);
    expect(read.rows.find((row) => row.subject === SUBJECT.b)?.steps.map((step) => [step.kind, step.standing])).toEqual([
      ["settle", "done"],
      ["affirm", "stopped"],
    ]);
    // The failing step carries its retry's clock and the gateway's words.
    expect(read.rows.find((row) => row.subject === SUBJECT.c)?.steps[0]).toMatchObject({ standing: "failed", attempts: 3, lastError: "NodeUnreachable" });
    expect(read.rows.find((row) => row.subject === SUBJECT.c)?.steps[0]?.nextAttemptAt).toBeInstanceOf(Date);
  });

  it("THE CUT (P1): a page of the grouped read, its total the grouping's own and the counts' — the same number by two roads", async () => {
    const page = await seam.subjectsAcrossOperators(VIEWER.seated, P, { limit: 2, offset: 2 });
    expect(page.rows.map((row) => row.subject)).toEqual([SUBJECT.c, SUBJECT.e]);
    const counts = await seam.jobCountsAcrossOperators(VIEWER.seated, P);
    expect(page.total).toBe(counts.subjects);
    expect((await seam.subjectsAcrossOperators(VIEWER.seated, { ...P, attention: true }, { limit: 1, offset: 0 })).total).toBe(counts.attentionSubjects);
    // Past the last page: nothing, never a wrap.
    expect((await seam.subjectsAcrossOperators(VIEWER.seated, P, { limit: 25, offset: 25 })).rows).toEqual([]);
    expect(await seam.subjectsAcrossOperators(VIEWER.unseated, P, { limit: 25, offset: 0 })).toEqual({ rows: [], total: 0 });
  });

  it("TWO OPERATORS, ONE SUBJECT'S TEXT (the review, #1): the counts count a subject by its operator and its id, as the list groups — the cut's total is the rows it lists", async () => {
    const shared = { search: { text: "cc1ab0ab", assetIds: [] } };
    const read = await seam.subjectsAcrossOperators(VIEWER.seated, shared, { limit: 100, offset: 0 });
    expect(read.rows.map((row) => row.tenantId).sort()).toEqual([T.q, T.r].sort());
    const counts = await seam.jobCountsAcrossOperators(VIEWER.seated, shared);
    expect([counts.subjects, counts.doneSubjects, read.total], "one subject each, two rows").toEqual([2, 2, 2]);
  });

  it("THE SEARCH (addendum 1, D): a subject by its first eight, whatever the case; an asset by the ids platform found for its name; a stranger finds nothing — and the counts are the search's", async () => {
    expect(await subjectsOf({ ...P, search: { text: "CC1B00B0", assetIds: [] } })).toEqual([SUBJECT.b]);
    expect(await subjectsOf({ ...P, search: { text: "nothing-here", assetIds: [SUBJECT.c] } })).toEqual([SUBJECT.c]);
    expect(await subjectsOf({ ...P, search: { text: "zz-nobody", assetIds: [] } })).toEqual([]);
    // A `%` is a character, never a pattern: it matches no subject's id.
    expect(await subjectsOf({ ...P, search: { text: "%", assetIds: [] } })).toEqual([]);
    expect(await seam.jobCountsAcrossOperators(VIEWER.seated, { ...P, search: { text: "cc1a00a0", assetIds: [] } })).toMatchObject({ jobs: 6, subjects: 1 });
    // The jobs read takes the same search on the same terms.
    expect((await seam.jobsAcrossOperators(VIEWER.seated, { ...P, search: { text: "cc1b", assetIds: [] } }, { limit: 100, offset: 0 })).total).toBe(2);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * CONSOLE CHORE 1, ADDENDUM 4 — THE TWO ORDERS (A2, D), under withUser,
 * admitted by the seat.
 *
 * A2 — THE SUBJECTS NEEDING A PERSON SORT BY THE MOMENT THEY STOPPED, oldest
 * first; every other rank keeps its newest first. Each person's pair is
 * planted to DIVERGE (rule 20) — every wrong reading of *when it stopped*
 * orders them otherwise:
 *   stopped — SA stopped 33 days ago, a step done 5 days ago after it; SB a
 *     step done 60 days ago, stopped 7 days ago; SC stopped 20 days ago,
 *     alone. By the moment they stopped: SA, SC, SB. By the newest clock,
 *     newest first (the order before): SA, SB, SC. By the newest clock,
 *     oldest first: SC, SB, SA. By the earliest clock: SB, SA, SC.
 *   waiting — WA a `mediate` waiting 10 days; WB a step done 30 days ago,
 *     waiting 3 days, a step done 1 day ago. By the moment: WA, WB. By the
 *     newest clock, newest first, or by the earliest: WB, WA.
 *   done — DA last 2 hours ago, DB 1 hour ago: newest first, DB, DA.
 *
 * D — TWO STEPS ON ONE CLOCK: X's `settle` and `affirm` share a created clock
 * to the microsecond, the affirm's id the lower — so the order before, by the
 * clock then the id, set the affirm first (rule 16: the decoy wins under the
 * old ORDER BY, which is total, so no plan decides it). By the chain's
 * sequence the settle stands first; newest first, the affirm.
 *
 * This describe's own namespace (rule 27): tenant and viewer `c0ad4e00-…`;
 * subjects and job ids `ad4e…`; every reference begins `ad4e` and nothing else
 * in the suite does — asserted before anything is planted.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("console chore 1, addendum 4 — the subjects needing a person by the moment they stopped; two steps on one clock by the chain's sequence", () => {
  const T = "c0ad4e00-0001-4000-8000-000000000001";
  const VIEWER = "c0ad4e00-0002-4000-8000-000000000001";
  const S = {
    sa: "ad4e0a00-0000-4000-8000-000000000001",
    sb: "ad4e0b00-0000-4000-8000-000000000001",
    sc: "ad4e0c00-0000-4000-8000-000000000001",
    wa: "ad4e1a00-0000-4000-8000-000000000001",
    wb: "ad4e1b00-0000-4000-8000-000000000001",
    da: "ad4e2a00-0000-4000-8000-000000000001",
    db: "ad4e2b00-0000-4000-8000-000000000001",
    x: "ad4e3000-0000-4000-8000-000000000001",
  };
  // THE DECOY'S ID LEADS: the affirm's below the settle's, so an order by the id alone sets the affirm first.
  const ID = { affirm: "ad4e3000-0000-4000-8000-0000000000a1", settle: "ad4e3000-0000-4000-8000-0000000000f1" };
  const VERDICT = "ad4e9000-0000-4000-8000-000000000001";
  // ONE ANCHOR FOR EVERY CLOCK, so two steps given the same interval share a created clock exactly.
  const ANCHOR = new Date();
  let owner: Pool;
  let seam: ChainSeam;

  async function sweep(): Promise<void> {
    await owner.query(`delete from chain_jobs where tenant_id = $1`, [T]);
    await owner.query(`delete from tenants where id = $1`, [T]);
    await owner.query(`delete from platform_seats where user_id = $1`, [VIEWER]);
    await owner.query(`delete from users where id = $1`, [VIEWER]);
  }

  /** A job, its clocks as intervals before the anchor; a failed one with no retry has yielded. */
  async function job(kind: string, domainRef: string, state: string, at: { created: string; last?: string; id?: string }) {
    await owner.query(
      `insert into chain_jobs (id, tenant_id, kind, domain_ref, state, attempts, created_at, last_attempt_at, next_attempt_at)
       values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, 1, $6::timestamptz - $7::interval, $6::timestamptz - $8::interval, null)`,
      [at.id ?? null, T, kind, domainRef, state, ANCHOR, at.created, at.last ?? null],
    );
  }

  beforeAll(async () => {
    owner = ownerPool();
    seam = new ChainSeam();
    await sweep();
    const { rows } = await owner.query(`select count(*)::int as n from chain_jobs where domain_ref like 'ad4e%'`);
    expect(rows, "THE PARTITION (rule 27): no other file's reference begins ad4e").toEqual([{ n: 0 }]);
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'Addendum Four Reads', 'ad4e-reads')`, [T]);
    await owner.query(`insert into users (id, email) values ($1, 'seated@ad4e-reads.invalid')`, [VIEWER]);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the console chore 1 addendum 4 reads test')`, [VIEWER]);
    // STOPPED — an affirm failed with no retry: the gateway has given up on it.
    await job("settle", S.sa, "done", { created: "40 days", last: "40 days" });
    await job("affirm", `${S.sa}:issuer`, "failed", { created: "33 days" });
    await job("counter_update", `${S.sa}:counter`, "done", { created: "5 days", last: "5 days" });
    await job("claim", S.sb, "done", { created: "60 days", last: "60 days" });
    await job("affirm", `${S.sb}:issuer`, "failed", { created: "7 days" });
    await job("affirm", `${S.sc}:issuer`, "failed", { created: "20 days" });
    // WAITING — a mediate's yield with no hand on its settlement.
    await job("mediate", `${S.wa}:${VERDICT}`, "failed", { created: "10 days", last: "10 days" });
    await job("claim", S.wb, "done", { created: "30 days", last: "30 days" });
    await job("mediate", `${S.wb}:${VERDICT}`, "failed", { created: "3 days", last: "3 days" });
    await job("counter_update", `${S.wb}:counter`, "done", { created: "1 day", last: "1 day" });
    // DONE.
    await job("tokenize", S.da, "done", { created: "2 hours", last: "2 hours" });
    await job("tokenize", S.db, "done", { created: "1 hour", last: "1 hour" });
    // TWO STEPS ON ONE CLOCK, the affirm planted first and its id the lower — the decoy, winning under the old order.
    await job("affirm", `${S.x}:issuer`, "done", { created: "4 hours", last: "3 hours", id: ID.affirm });
    await job("settle", S.x, "done", { created: "4 hours", last: "4 hours", id: ID.settle });
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where id::text like 'c0ad4e00-%')::int as tenants,
                (select count(*) from users where id::text like 'c0ad4e00-%')::int as users,
                (select count(*) from chain_jobs where domain_ref like 'ad4e%')::int as jobs`,
      );
      expect(rows, "this describe leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("A2: waiting, then stopped — each by the moment it stopped, OLDEST FIRST — then the done, newest first; the moment the Last column shows ascends", async () => {
    const read = await seam.subjectsAcrossOperators(VIEWER, { tenantId: T }, { limit: 100, offset: 0 });
    expect(read.rows.map((row) => row.subject)).toEqual([S.wa, S.wb, S.sa, S.sc, S.sb, S.db, S.da, S.x]);
    // THE LAST COLUMN'S MOMENT, from each row's own steps — the earliest last clock among the steps standing so.
    const moment = (subject: string, standing: "awaiting" | "stopped") =>
      Math.min(...(read.rows.find((row) => row.subject === subject)?.steps ?? []).filter((step) => step.standing === standing).map((step) => (step.lastAttemptAt ?? step.createdAt).getTime()));
    const stopped = [S.sa, S.sc, S.sb].map((subject) => moment(subject, "stopped"));
    expect([...stopped].sort((a, b) => a - b), "the stopped rows' moments, in the order listed").toEqual(stopped);
    expect(moment(S.wa, "awaiting")).toBeLessThan(moment(S.wb, "awaiting"));
    // THE ATTENTION VIEW, the same order without the done.
    expect((await seam.subjectsAcrossOperators(VIEWER, { tenantId: T, attention: true }, { limit: 100, offset: 0 })).rows.map((row) => row.subject)).toEqual([
      S.wa,
      S.wb,
      S.sa,
      S.sc,
      S.sb,
    ]);
  });

  it("D: two steps on one clock — the settle before the affirm by the chain's sequence, whatever their ids; newest first, the reverse", async () => {
    const { rows } = await owner.query(`select count(distinct created_at)::int as clocks from chain_jobs where id = any($1::uuid[])`, [[ID.affirm, ID.settle]]);
    expect(rows, "the two share one created clock").toEqual([{ clocks: 1 }]);
    expect(ID.affirm < ID.settle, "the decoy's id leads, so an order by the id alone sets the affirm first").toBe(true);
    // THE SUBJECTS' STEPS, the chain on a line.
    const read = await seam.subjectsAcrossOperators(VIEWER, { tenantId: T }, { limit: 100, offset: 0 });
    expect(read.rows.find((row) => row.subject === S.x)?.steps.map((step) => [step.kind, step.id])).toEqual([
      ["settle", ID.settle],
      ["affirm", ID.affirm],
    ]);
    // LEVEL THREE, first to last; every job, newest first — the reverse.
    const level3 = await seam.jobsAcrossOperators(VIEWER, { tenantId: T, subject: S.x }, { limit: 100, offset: 0, oldestFirst: true });
    expect(level3.rows.map((step) => step.kind)).toEqual(["settle", "affirm"]);
    const newest = await seam.jobsAcrossOperators(VIEWER, { tenantId: T, subject: S.x }, { limit: 100, offset: 0 });
    expect(newest.rows.map((step) => step.kind)).toEqual(["affirm", "settle"]);
  });

  it("THE CHAIN'S SEQUENCE IS THE TABLE'S KINDS, every one once (rule 15) — the enum read live, and settle before affirm", () => {
    expect([...CHAIN_SEQUENCE].sort()).toEqual([...CHAIN_JOB_KINDS].sort());
    expect(new Set(CHAIN_SEQUENCE).size).toBe(CHAIN_SEQUENCE.length);
    expect(CHAIN_SEQUENCE.indexOf("settle")).toBeLessThan(CHAIN_SEQUENCE.indexOf("affirm"));
  });
});
