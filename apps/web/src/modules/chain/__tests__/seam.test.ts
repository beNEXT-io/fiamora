import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  ASSET_A,
  ENTITY_A,
  ASSET_B,
  TENANT_A,
  TENANT_B,
  cleanup,
  deleteChain,
  ownerPool,
  seedIssuance,
  seedTwoTenants,
} from "@/db/__tests__/helpers";
import { SUPPLY_CEILING } from "../ceiling";
import { isAccepted, isRefusal } from "../errors";
import { ChainSeam } from "../seam";

/**
 * SPEC-0004 C24/C25 — the seam's commands, against a real database.
 *
 * Against a REAL database rather than a mocked one, because the properties under
 * test are properties of the database: `unique(kind, domain_ref)` is what makes a
 * repeat converge, RLS is what keeps one tenant's job out of another's, and the
 * grant matrix is what decides whether the app can enqueue at all. A mocked
 * `tx` would assert that this file's own expectations are self-consistent.
 *
 * NOTHING HERE TOUCHES A NODE (C54). The sidecar is the mock, and the network
 * guard in `network-free.test.ts` is what proves that rather than this sentence.
 */
describe("SPEC-0004 C24/C25: the seam's commands", () => {
  let owner: Pool;
  let seam: ChainSeam;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
  });

  afterEach(async () => {
    // Between tests, not only at the end: these tests enqueue jobs keyed on
    // `(kind, domain_ref)` across ALL tenants, so a job left behind makes the
    // next test's first call report `deduplicated: true` and the idempotency
    // assertions would pass for the wrong reason.
    await deleteChain(owner);
  });

  afterAll(async () => {
    await cleanup(owner);
    await owner.end();
  });

  beforeAll(() => {
    seam = new ChainSeam();
  });

  describe("tokenize", () => {
    it("accepts a valid request and enqueues exactly one job", async () => {
      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);

      expect(isAccepted(result), JSON.stringify(result)).toBe(true);
      if (!isAccepted(result)) return;
      expect(result.deduplicated).toBe(false);
      expect(result.job.kind).toBe("tokenize");

      const { rows } = await owner.query(
        `select id, kind, domain_ref, state, attempts from chain_jobs where tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: result.job.id,
        kind: "tokenize",
        domain_ref: ASSET_A,
        state: "queued",
        attempts: 0,
      });
    });

    /**
     * THE ROW IS THE CONTRACT — and this test exists because CI was green over a
     * broken hand-off.
     *
     * `params` WAS tested: in `mock.submit.*.json` and in `network-free`, against
     * `Sidecar.submit`. But nothing calls `submit` (#105) — the outbox is the
     * channel, and the outbox had no contract test at all. So the dead channel
     * carried the fixtures while the live one carried the work, and `enqueue`
     * dropped the supply on the floor with every check still passing. The
     * founder's checkpoint caught it; the merge gate is what a merge gate is for.
     *
     * Asserted against the ROW rather than the return value, because the row is
     * what the worker reads. A test on `Accepted` would have passed throughout.
     */
    it("writes the operator's supply into the row the worker reads", async () => {
      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_234n, ENTITY_A);
      expect(isAccepted(result), JSON.stringify(result)).toBe(true);

      const { rows } = await owner.query(
        `select params from chain_jobs where kind = 'tokenize' and domain_ref = $1`,
        [ASSET_A],
      );
      expect(rows).toHaveLength(1);
      // THE WHOLE INTENT, asserted exhaustively with `toEqual` rather than
      // field by field. A `toMatchObject` here would pass while a field the
      // worker needs quietly stopped being written — which is the failure this
      // test exists for, twice over now (#106's supply, #111's entity).
      expect(
        rows[0].params,
        "the worker reads params.supply and params.legalEntityId; a row missing either is half a command",
      ).toEqual({ supply: "1234", legalEntityId: ENTITY_A });
    });

    it("carries the supply as a STRING, because bigint does not survive JSON", async () => {
      // Iron rule 1 and C26: amounts cross a boundary as integers or strings,
      // never floats. `JSON.stringify(1n)` THROWS, so the alternative to a
      // string is not a number — it is a lossy `Number()` above 2^53, and a
      // token count reaches that sooner than it looks.
      const big = 100_000_000n;
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, big, ENTITY_A);

      const { rows } = await owner.query(
        `select params ->> 'supply' as supply, jsonb_typeof(params -> 'supply') as kind
           from chain_jobs where domain_ref = $1`,
        [ASSET_A],
      );
      expect(rows[0].supply).toBe(big.toString());
      expect(rows[0].kind, "stored as a JSON string, not a number").toBe("string");
    });

    it("leaves params null for a command that carries none", async () => {
      // "No parameters" and "parameters I forgot" must not look the same to the
      // worker — the distinction #106 was paid for.
      //
      // REPOINTED FROM `settle` (PR 7). It used to name `settle`, which carried
      // only a reference; settle now carries the asset, the participation and
      // the token count, because the service can look up none of them (C21).
      // `provisionInvestorAccount` is the command that genuinely carries none:
      // the participation IS its domain reference, and putting it in `params`
      // as well would be two copies of one fact in one row.
      await seam.provisionInvestorAccount({
        tenantId: TENANT_A,
        participationId: "0d000000-0000-4000-8000-0000000000f1",
      });
      const { rows } = await owner.query(
        `select params from chain_jobs where kind = 'provision_investor_account'`,
      );
      expect(rows[0].params).toBeNull();
    });

    it("converges on ONE job when called twice — C24", async () => {
      // The property C24 actually states. Two successful calls is not the
      // assertion; ONE job is. A unique index alone would converge by REFUSING,
      // which a caller then has to handle; this converges by agreeing.
      const first = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
      const second = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);

      expect(isAccepted(first) && isAccepted(second)).toBe(true);
      if (!isAccepted(first) || !isAccepted(second)) return;

      expect(first.deduplicated).toBe(false);
      expect(second.deduplicated).toBe(true);
      expect(second.job.id, "the same job, not a second one").toBe(first.job.id);

      const { rows } = await owner.query(
        `select count(*)::int as n from chain_jobs where kind = 'tokenize' and domain_ref = $1`,
        [ASSET_A],
      );
      expect(rows[0].n, "jobs enqueued for one asset after two identical commands").toBe(1);
    });

    it("converges even when the supply differs — the REFERENCE is the key", async () => {
      // A caller retrying with a different supply is still the same command by
      // C24's definition, because the domain reference is the key and there is
      // no caller-supplied one. Worth asserting rather than assuming: the
      // alternative reading — key on (reference, supply) — would enqueue two
      // tokenizations of one asset, which C11 forbids and C10 could not resume.
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
      const second = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 2_000n, ENTITY_A);

      expect(isAccepted(second) && second.deduplicated).toBe(true);
      const { rows } = await owner.query(
        `select count(*)::int as n from chain_jobs where kind = 'tokenize' and domain_ref = $1`,
        [ASSET_A],
      );
      expect(rows[0].n).toBe(1);
    });

    it("refuses a supply of zero", async () => {
      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 0n, ENTITY_A);
      expect(isRefusal(result)).toBe(true);
      if (!isRefusal(result)) return;
      expect(result.code).toBe("SupplyNotPositive");
    });

    it("refuses a supply above the ceiling, and NAMES the ceiling", async () => {
      const result = await seam.tokenize(
        { tenantId: TENANT_A, assetId: ASSET_A },
        SUPPLY_CEILING + 1n,
        ENTITY_A,
      );
      expect(isRefusal(result)).toBe(true);
      if (!isRefusal(result)) return;
      expect(result.code).toBe("SupplyAboveCeiling");
      // C13: the refusal names the number, because "too large" sends an operator
      // to guess and "above 100,000,000" sends them to a decision.
      expect(result.message).toContain(SUPPLY_CEILING.toString());
    });

    it("ACCEPTS a supply exactly at the ceiling — the boundary is inclusive", async () => {
      // The off-by-one that a refusal test alone cannot catch. The database
      // CHECK is `supply <= 100000000`, and a seam refusing at the ceiling would
      // disagree with its own storage.
      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, SUPPLY_CEILING, ENTITY_A);
      expect(isAccepted(result), JSON.stringify(result)).toBe(true);
    });

    it("refuses when the asset already has a chain asset — C11", async () => {
      await owner.query(
        `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1, $2, 'ZZZZTEST01', 1000, 'complete')`,
        [TENANT_A, ASSET_A],
      );

      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
      expect(isRefusal(result)).toBe(true);
      if (!isRefusal(result)) return;
      expect(result.code).toBe("AlreadyTokenized");
    });

    it("refuses supply BEFORE touching the database, so an unreachable db still decides", async () => {
      // Ordering asserted rather than assumed: the two supply refusals are pure
      // and are answered before `withTenant` opens a transaction. That is what
      // makes them the cheapest refusals in the system, and it is a property a
      // reordering would silently lose.
      const before = await owner.query(`select count(*)::int as n from chain_jobs`);
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, -1n, ENTITY_A);
      const after = await owner.query(`select count(*)::int as n from chain_jobs`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    });
  });

  describe("tenancy", () => {
    it("does not see another tenant's chain asset", async () => {
      // Tenant B has its own asset already tokenized; A asking about A's own
      // must not be refused because of it. RLS is what holds this, and the
      // assertion is that the seam runs inside it.
      await owner.query(
        `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1, $2, 'ZZZZTESTB1', 1000, 'complete')`,
        [TENANT_B, ASSET_B],
      );

      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
      expect(isAccepted(result), "tenant A must be unaffected by tenant B's row").toBe(true);
    });

    it("writes the job under the tenant it was commanded for", async () => {
      await seam.tokenize({ tenantId: TENANT_B, assetId: ASSET_B }, 5n, ENTITY_A);
      const { rows } = await owner.query(
        `select tenant_id from chain_jobs where domain_ref = $1`,
        [ASSET_B],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].tenant_id).toBe(TENANT_B);
    });
  });

  describe("the other three commands", () => {
    /**
     * THE INTERLOCK'S PRECONDITION, seeded (architect ruling, 26 Aug).
     *
     * `settle` refuses `AssetNotOnChain` unless the asset's burst reached
     * `complete` with an on-chain id. Every test below is about something else,
     * so the precondition is satisfied here rather than inside each — and the
     * tests that are ABOUT the precondition remove or spoil this row themselves.
     */
    beforeEach(async () => {
      await owner.query(
        `insert into chain_assets
           (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
         values ($1, $2, 'ZZSETTLE01', 1000, 'complete', 42)`,
        [TENANT_A, ASSET_A],
      );
    });

    const PARTICIPATION = "0d000000-0000-4000-8000-0000000000aa";

    /** One leg, issuer to investor — the only shape this slice creates (C18). */
    // THE ORDER'S VERDICT RIDES THE INTENT (chain chore 1, R-10): the settlement
    // is born in the gateway, so the verdict that accepted the order has to
    // travel in the job to be written on it. The seam carries the reference
    // and never reads it (C28); the FK judges it at the row's birth.
    const VERDICT = "0d000000-0000-4000-8000-0000000000e1";
    const oneLeg = (participationId: string) => ({
      assetId: ASSET_A,
      legalEntityId: ENTITY_A,
      legs: [{ participationId, tokens: 100n }],
      verdict: { verdictId: VERDICT, outcome: "approved" as const },
    });

    it("settle enqueues on the order reference and converges", async () => {
      const orderId = "0d000000-0000-4000-8000-00000000000a";
      const first = await seam.settle({ tenantId: TENANT_A, orderId }, oneLeg(PARTICIPATION));
      const second = await seam.settle({ tenantId: TENANT_A, orderId }, oneLeg(PARTICIPATION));

      expect(isAccepted(first) && !first.deduplicated).toBe(true);
      expect(isAccepted(second) && second.deduplicated).toBe(true);
      const { rows } = await owner.query(
        `select kind, domain_ref from chain_jobs where tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows).toEqual([{ kind: "settle", domain_ref: orderId }]);
    });

    it("refuses AssetNotOnChain when the asset's burst has not completed", async () => {
      // THE INTERLOCK (architect ruling, 26 Aug). A settlement moves tokens of
      // an asset that must already exist on chain.
      //
      // SPOILED RATHER THAN DELETED, and that is the point: a row that exists
      // but is mid-burst is the dangerous case. Deleting it would test
      // "no row", which `UnknownAsset` already covers; leaving it at
      // `registering` tests the case that looks present and is not.
      await owner.query(
        `update chain_assets set burst_state = 'registering', on_chain_asset_id = null
          where asset_id = $1`,
        [ASSET_A],
      );

      const result = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d1" },
        oneLeg(PARTICIPATION),
      );

      expect(isRefusal(result)).toBe(true);
      if (!isRefusal(result)) throw new Error("unreachable");
      expect(result.code).toBe("AssetNotOnChain");

      // AND NOTHING WAS ENQUEUED. The refusal is only half the property — a
      // refusal that still queued the work would settle into an asset that does
      // not exist, which is the whole thing the interlock prevents.
      const { rows } = await owner.query(
        `select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows, "a refused raise enqueues nothing").toHaveLength(0);
    });

    it("refuses a burst that has an on-chain id but has not minted — the #116 state", async () => {
      // THE CASE THAT MAKES `burst_state` LOAD-BEARING, and my first ladder
      // missed it: the other precondition test nulled BOTH fields, so dropping
      // the `burst_state` check passed every test.
      //
      // Since #116 the on-chain id is persisted the moment `create_asset`
      // confirms — deliberately, so a mid-burst failure resumes instead of
      // minting a second asset. The consequence is a real, reachable state: an
      // asset that EXISTS on chain, carries an id, and holds nothing, because
      // `mint_asset` has not run. Settling into it would move tokens that do not
      // exist yet.
      //
      // So the id alone is not the precondition. Both halves are.
      await owner.query(
        `update chain_assets set burst_state = 'registering' where asset_id = $1`,
        [ASSET_A],
      );
      const result = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d6" },
        oneLeg(PARTICIPATION),
      );
      expect(isRefusal(result) && result.code).toBe("AssetNotOnChain");

      const { rows } = await owner.query(
        `select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows, "a refused raise enqueues nothing").toHaveLength(0);
    });

    it("refuses AssetNotOnChain when the burst is complete but has no on-chain id", async () => {
      // BOTH HALVES OF THE PRECONDITION, separately. A check that read only
      // `burst_state` would pass this row — and `on_chain_asset_id` is the field
      // a settlement actually needs, so a state that says complete without one
      // is the more dangerous of the two.
      await owner.query(
        `update chain_assets set on_chain_asset_id = null where asset_id = $1`,
        [ASSET_A],
      );
      const result = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d2" },
        oneLeg(PARTICIPATION),
      );
      expect(isRefusal(result) && result.code).toBe("AssetNotOnChain");
    });

    it("asks the interlock's own question at publication — assetOnChain — and settle agrees with it in every state (desk chore 10, stop 1)", async () => {
      // ONE TEXT, TWO DOORS: `settle` raises exactly where `assetOnChain` says the asset is on chain and refuses
      // `AssetNotOnChain` exactly where it says not — each state spoiled from the seeded complete half, as above.
      expect(await seam.assetOnChain({ tenantId: TENANT_B, assetId: ASSET_A }), "another tenant's asset is nothing here").toBe(false);
      const states = [
        { why: "complete, with its id", spoil: null, onChain: true },
        { why: "complete, with no id", spoil: `update chain_assets set on_chain_asset_id = null where asset_id = $1`, onChain: false },
        { why: "an id, not minted — the #116 state", spoil: `update chain_assets set burst_state = 'minting', on_chain_asset_id = 42 where asset_id = $1`, onChain: false },
        { why: "registering, no id — the burst in flight", spoil: `update chain_assets set burst_state = 'registering', on_chain_asset_id = null where asset_id = $1`, onChain: false },
        { why: "no row — never tokenised", spoil: `delete from chain_assets where asset_id = $1`, onChain: false },
      ];
      for (const [n, state] of states.entries()) {
        if (state.spoil) await owner.query(state.spoil, [ASSET_A]);
        expect(await seam.assetOnChain({ tenantId: TENANT_A, assetId: ASSET_A }), state.why).toBe(state.onChain);
        const raised = await seam.settle({ tenantId: TENANT_A, orderId: `0d000000-0000-4000-8000-0000000000f${n}` }, oneLeg(PARTICIPATION));
        expect(isRefusal(raised) ? raised.code : "raised", `settle, ${state.why}`).toBe(state.onChain ? "raised" : "AssetNotOnChain");
      }
    });

    it("refuses a leg that moves nothing, before the sidecar ever sees it", async () => {
      // THE SEAM'S HALF OF A PAIR with migration 0039. The table now permits
      // `amount >= 0`, because an EXTERNAL settlement's legs are the chain's
      // business and refusing to record a leg the chain plainly holds would make
      // our projection a lie about what happened.
      //
      // That relaxation removed the only thing stopping a PLATFORM settlement of
      // zero tokens — the old `amount > 0` CHECK, which fired deep inside the
      // sidecar at insert time, after the job was queued, in a process the
      // caller cannot see. This is the refusal that replaces it, at the boundary
      // where the caller can read it (C27).
      for (const tokens of [0n, -5n]) {
        const result = await seam.settle(
          { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d7" },
          {
            assetId: ASSET_A,
            legalEntityId: ENTITY_A,
            legs: [{ participationId: PARTICIPATION, tokens }],
            verdict: { verdictId: VERDICT, outcome: "approved" },
          },
        );
        expect(isRefusal(result) && result.code, `tokens=${tokens}`).toBe("LegNotPositive");
      }

      // AND NOTHING WAS ENQUEUED. A refusal that still queues work is not a
      // refusal — it is a delayed failure with a job row to prove it.
      const { rows } = await owner.query(
        `select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows).toHaveLength(0);
    });

    it("refuses MultiLegNotSupported rather than settling part of the request", async () => {
      // C18: the schema is plural, the domain is singular, and the constraint
      // lives here. Two legs is not "one leg plus something to do later" — it is
      // a request this slice cannot honour, and half-honouring it would move
      // tokens the caller did not ask to move alone.
      const two = {
        assetId: ASSET_A,
        legalEntityId: ENTITY_A,
        legs: [
          { participationId: PARTICIPATION, tokens: 60n },
          { participationId: "0d000000-0000-4000-8000-0000000000ab", tokens: 40n },
        ],
        verdict: { verdictId: VERDICT, outcome: "approved" as const },
      };
      const result = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d3" },
        two,
      );
      expect(isRefusal(result) && result.code).toBe("MultiLegNotSupported");

      const { rows } = await owner.query(
        `select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows, "a refused raise enqueues nothing").toHaveLength(0);
    });

    it("refuses zero legs too — the constraint is exactly one", async () => {
      // The other side of the bound. `legs.length !== 1`, not `> 1`: an empty
      // request would otherwise enqueue a settlement with nothing to settle, and
      // the worker would meet it holding an index into an empty array.
      const result = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d4" },
        { assetId: ASSET_A, legalEntityId: ENTITY_A, legs: [], verdict: { verdictId: VERDICT, outcome: "approved" } },
      );
      expect(isRefusal(result) && result.code).toBe("MultiLegNotSupported");
    });

    it("refuses a REFUSING verdict before any other check — RefusingVerdict, nothing enqueued (chain chore 4, R-14)", async () => {
      // THE SEAM'S DOOR. A rejected order raises no settlement, and a settlement
      // born with a verdict is born cleared — so an intent carrying a refusing
      // verdict is no command anyone should write, and the seam says so before
      // the job exists for the gateway's door to fail.
      const rejected = { verdictId: VERDICT, outcome: "rejected" as const };
      const one = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d8" },
        { ...oneLeg(PARTICIPATION), verdict: rejected },
      );
      expect(isRefusal(one) && one.code, "one leg, a refusing verdict").toBe("RefusingVerdict");
      if (!isRefusal(one)) throw new Error("unreachable");
      expect(one.message).toBe("a rejected order raises no settlement — a settlement born with a verdict is born cleared");

      // THE MOST FUNDAMENTAL FIRST: two legs AND a refusing verdict is refused for the verdict.
      const two = await seam.settle(
        { tenantId: TENANT_A, orderId: "0d000000-0000-4000-8000-0000000000d9" },
        {
          assetId: ASSET_A,
          legalEntityId: ENTITY_A,
          legs: [
            { participationId: PARTICIPATION, tokens: 60n },
            { participationId: "0d000000-0000-4000-8000-0000000000ab", tokens: 40n },
          ],
          verdict: rejected,
        },
      );
      expect(isRefusal(two) && two.code, "before the leg count").toBe("RefusingVerdict");

      const { rows } = await owner.query(
        `select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows, "a refused raise enqueues nothing").toHaveLength(0);
    });

    it("carries the whole settlement intent into the row the worker reads", async () => {
      // #111's law, third time. The service can look none of this up: C21 grants
      // it nothing on orders, offerings or participations.
      const orderId = "0d000000-0000-4000-8000-0000000000d5";
      await seam.settle({ tenantId: TENANT_A, orderId }, oneLeg(PARTICIPATION));

      const { rows } = await owner.query(
        `select params from chain_jobs where kind = 'settle' and domain_ref = $1`,
        [orderId],
      );
      expect(rows[0].params).toEqual({
        assetId: ASSET_A,
        legalEntityId: ENTITY_A,
        participationId: PARTICIPATION,
        tokens: "100",
        // AND THE VERDICT, by reference and by its named letter (ruling 26).
        verdictId: VERDICT,
        outcome: "approved",
      });
    });

    it("provisionInvestorAccount enqueues on the participation reference", async () => {
      const participationId = "0d000000-0000-4000-8000-00000000000b";
      const result = await seam.provisionInvestorAccount({
        tenantId: TENANT_A,
        participationId,
      });
      expect(isAccepted(result)).toBe(true);
      const { rows } = await owner.query(
        `select kind, domain_ref from chain_jobs where tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows).toEqual([
        { kind: "provision_investor_account", domain_ref: participationId },
      ]);
    });

    it("lets a FAILED job be revived by the raise's own convergence", async () => {
      // THE TOMBSTONE (rider 2 on #119). `on conflict do nothing` on
      // (kind, domain_ref) is what makes two raises converge — and it also meant
      // a FAILED row held the key forever. The app has INSERT only on this
      // table, so a re-raise converged onto the failure and did nothing, and the
      // work became unreachable through every app-side channel.
      //
      // The founder's checkpoint met exactly that: a provision job failed by a
      // mis-dispatch could not be revived by investing again.
      //
      // The idempotency index is now partial — `WHERE state <> 'failed'` — so a
      // failure falls out of the key and a retry inserts fresh work.
      const participationId = "0d000000-0000-4000-8000-0000000000f7";
      const first = await seam.provisionInvestorAccount({ tenantId: TENANT_A, participationId });
      expect(isAccepted(first)).toBe(true);

      // The job fails, exactly as the worker records it.
      await owner.query(
        `update chain_jobs set state = 'failed', last_error = 'planted' where domain_ref = $1`,
        [participationId],
      );

      const revived = await seam.provisionInvestorAccount({ tenantId: TENANT_A, participationId });
      expect(isAccepted(revived), "a failure must not block its own heal").toBe(true);
      if (!isAccepted(revived)) throw new Error("unreachable");
      expect(revived.deduplicated, "the raise inserts fresh work, it does not converge on a corpse").toBe(false);

      // THE FAILURE STAYS AS HISTORY. This table records attempts, and rewriting
      // or deleting one to make room would throw away the record of what went
      // wrong — which is the thing an operator reads first.
      const { rows } = await owner.query(
        `select state from chain_jobs where domain_ref = $1 order by created_at`,
        [participationId],
      );
      expect(rows.map((r) => r.state)).toEqual(["failed", "queued"]);

      // And the JobRef names the LIVE job, not the corpse beside it.
      const { rows: live } = await owner.query(
        `select state from chain_jobs where id = $1`,
        [revived.job.id],
      );
      expect(live[0].state).toBe("queued");
    });

    it("keeps a DONE job holding the key — one account per participation survives", async () => {
      // The other half, and the one that makes the partial index safe. If `done`
      // fell out of the key too, every retry after a successful provisioning
      // would queue another registration — C7's "one account per participation"
      // would hold only by the chain refusing a duplicate, and we would pay a
      // fee to discover it each time.
      const participationId = "0d000000-0000-4000-8000-0000000000f8";
      const first = await seam.provisionInvestorAccount({ tenantId: TENANT_A, participationId });
      expect(isAccepted(first)).toBe(true);

      await owner.query(`update chain_jobs set state = 'done' where domain_ref = $1`, [
        participationId,
      ]);

      const again = await seam.provisionInvestorAccount({ tenantId: TENANT_A, participationId });
      expect(isAccepted(again)).toBe(true);
      if (!isAccepted(again)) throw new Error("unreachable");
      expect(again.deduplicated, "a completed job still converges").toBe(true);

      const { rows } = await owner.query(
        `select state from chain_jobs where domain_ref = $1`,
        [participationId],
      );
      expect(rows.map((r) => r.state), "one job, however many raises").toEqual(["done"]);
    });

    it("keeps two KINDS on one reference apart — the outbox keys on both", async () => {
      // `unique(kind, domain_ref)` rather than `unique(domain_ref)`, and this is
      // why: two different pieces of work about one thing must not collapse into
      // one, which is what a reference-only key would do.
      //
      // THE TWO COMMANDS SHARE A REFERENCE ON PURPOSE. An earlier version of
      // this test used a settle and a mediate — which carry DIFFERENT references
      // by construction, so it asserted "two jobs" about two things that could
      // never have collided, and a mutation keying the outbox on the reference
      // alone walked straight through it. Neither command resolves its domain
      // reference (both belong to `platform`), so the same uuid can be handed to
      // both, and now the collision is real.
      const shared = "0d000000-0000-4000-8000-00000000000c";

      await seam.settle({ tenantId: TENANT_A, orderId: shared }, oneLeg(PARTICIPATION));
      await seam.provisionInvestorAccount({ tenantId: TENANT_A, participationId: shared });

      const { rows } = await owner.query(
        `select kind from chain_jobs where domain_ref = $1 order by kind`,
        [shared],
      );
      expect(rows.map((r) => r.kind), "one reference, two kinds, two jobs").toEqual([
        "provision_investor_account",
        "settle",
      ]);
    });

    it("returns the job of the RIGHT kind when converging on a shared reference", async () => {
      // The other half, and the one the count above cannot see. On the dedup
      // path the seam re-reads the existing job; if that read matched on the
      // reference alone it could hand back the OTHER kind's job — a `JobRef`
      // naming real work that is not the work the caller asked for, which is
      // worse than an error because everything downstream would treat it as
      // correct.
      //
      // BOTH KINDS ARE CONVERGED, and that is what makes this deterministic. A
      // re-read filtered only by reference returns whichever of the two rows
      // Postgres reaches first under `limit 1` — so checking ONE kind detects
      // the fault at best half the time, which is a test that reports a
      // coin-flip. Asserting both means any single answer must be wrong for one
      // of them.
      const shared = "0d000000-0000-4000-8000-00000000000e";

      const settleFirst = await seam.settle({ tenantId: TENANT_A, orderId: shared }, oneLeg(PARTICIPATION));
      const provisionFirst = await seam.provisionInvestorAccount({
        tenantId: TENANT_A,
        participationId: shared,
      });
      const settleAgain = await seam.settle({ tenantId: TENANT_A, orderId: shared }, oneLeg(PARTICIPATION));
      const provisionAgain = await seam.provisionInvestorAccount({
        tenantId: TENANT_A,
        participationId: shared,
      });

      const accepted = [settleFirst, provisionFirst, settleAgain, provisionAgain].every(isAccepted);
      expect(accepted).toBe(true);
      if (
        !isAccepted(settleFirst) ||
        !isAccepted(provisionFirst) ||
        !isAccepted(settleAgain) ||
        !isAccepted(provisionAgain)
      ) {
        return;
      }

      expect(settleAgain.deduplicated).toBe(true);
      expect(provisionAgain.deduplicated).toBe(true);
      expect(settleAgain.job.id, "settle must converge on the settle job").toBe(
        settleFirst.job.id,
      );
      expect(provisionAgain.job.id, "provision must converge on the provision job").toBe(
        provisionFirst.job.id,
      );
      expect(settleAgain.job.id, "the two kinds are different jobs").not.toBe(
        provisionAgain.job.id,
      );
    });

    it("enqueues a mediate keyed on the settlement AND the verdict", async () => {
      // A settlement names its asset (ruling 30). This test is about the
      // mediate job's idempotency key, so the asset only has to be real.
      // Whether an earlier test in this describe already tokenized ASSET_A
      // depends on ordering, so this takes the existing row when there is one
      // rather than assuming either way.
      await owner.query(
        `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1, $2, 'ZZMEDIATE1', 1000, 'complete')
         on conflict (asset_id) do nothing`,
        [TENANT_A, ASSET_A],
      );
      const { rows: ca } = await owner.query(
        `select id from chain_assets where tenant_id = $1 and asset_id = $2`,
        [TENANT_A, ASSET_A],
      );
      const { rows: settlement } = await owner.query(
        `insert into chain_settlements (tenant_id, origin, order_id, chain_asset_id)
         values ($1, 'external', null, $2) returning id`,
        [TENANT_A, ca[0].id as string],
      );
      const settlementId = settlement[0].id as string;
      const verdictId = "0d000000-0000-4000-8000-00000000000d";

      const mediated = await seam.mediate(
        { tenantId: TENANT_A, settlementId },
        { tenantId: TENANT_A, verdictId },
        "approved",
      );
      expect(isAccepted(mediated), JSON.stringify(mediated)).toBe(true);

      // AND THE SETTLEMENT IS NAMED IN ITS OWN COLUMN — P34's web half. The
      // reader's lookup (`chain_jobs.settlement_id`) has more than one door only
      // if every settlement-bearing producer fills it; the seam produces
      // `mediate` and used to leave it null, so the mediate job could be found
      // by parsing `domain_ref` and no other way. `settle` cannot fill it — its
      // settlement does not exist until the worker creates it — and is not
      // asserted here.
      const { rows } = await owner.query(
        `select domain_ref, settlement_id from chain_jobs where kind = 'mediate' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(rows).toEqual([{ domain_ref: `${settlementId}:${verdictId}`, settlement_id: settlementId }]);

      // AND THE OUTCOME IS IN THE PARAMS, as a named value. The runner derives
      // its `accept` from this after the FK has confirmed the verdict said it
      // (ruling 26) — so if this ever stops being written, the gate has nothing
      // to check and the mediation cannot proceed at all.
      const { rows: params } = await owner.query(
        `select params from chain_jobs where kind = 'mediate' and tenant_id = $1`,
        [TENANT_A],
      );
      expect(params[0].params).toMatchObject({ outcome: "approved", verdictId });
    });

    it("mediate refuses an unknown settlement — a table the seam DOES own", async () => {
      const result = await seam.mediate(
        { tenantId: TENANT_A, settlementId: "0d000000-0000-4000-8000-0000000000ff" },
        { tenantId: TENANT_A, verdictId: "0d000000-0000-4000-8000-00000000000d" },
        "approved",
      );
      expect(isRefusal(result)).toBe(true);
      if (!isRefusal(result)) return;
      expect(result.code).toBe("UnknownSettlement");
    });
  });

  describe("C25: nothing blocks on the chain", () => {
    it("accepts a command with no worker running at all — the outbox earning its keep", async () => {
      // THE ACCEPTANCE TEST FOR THE WHOLE DESIGN. It used to inject a mock
      // sidecar and make it throw; since #105 there is no sidecar to inject,
      // and the property is stronger for it: the seam CANNOT reach the service,
      // so "the service is down" is not a state this test has to simulate. It
      // is every state.
      //
      // Nothing drains the queue in this suite, so a command that needed the
      // worker would hang or fail here rather than returning.
      const result = await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);
      expect(isAccepted(result), "tokenize must succeed with nothing draining").toBe(true);

      const { rows } = await owner.query(
        `select state from chain_jobs where domain_ref = $1`,
        [ASSET_A],
      );
      expect(rows[0].state, "the job waits, queued").toBe("queued");
    });

    it("writes a row matching the committed contract both sides read", async () => {
      // C55 RE-AIMED (#105). The fixture is one file; this is the producer's
      // witness, and `jobs::supply_from`'s tests in Rust are the consumer's.
      // Previously the fixtures pinned `Sidecar.submit` — the channel nothing
      // called — while this one went untested, which is how `enqueue` came to
      // drop the supply with every check green.
      await seam.tokenize({ tenantId: TENANT_A, assetId: ASSET_A }, 1_000n, ENTITY_A);

      const { rows } = await owner.query(
        `select kind, state, params from chain_jobs where domain_ref = $1`,
        [ASSET_A],
      );
      const contract = JSON.parse(
        await readFile(path.join(import.meta.dirname, "fixtures", "job-row.json"), "utf8"),
      );
      expect({ kind: rows[0].kind, state: rows[0].state, params: rows[0].params }).toEqual(contract);
    });
  });
});
