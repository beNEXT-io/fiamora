import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool, PoolClient } from "pg";
import { cleanup, ownerPool, seedIssuance, seedTwoTenants, TENANT_A, ASSET_A } from "./helpers";

/**
 * Migration 0045 — the ingest's disposition, the legs' key kinds, the legs'
 * identity, and the counter a bound can read (P1–P5, P45, F9).
 *
 * ATTEMPT-BASED, AND THEREFORE ROLLED BACK — workflow rule 10. Every proof here
 * is a constraint proof: the refusal IS the assertion, so the attempt has to be
 * made, and when a constraint regresses that attempt SUCCEEDS and leaves the row
 * behind. Twice on this repo such a row then blocked the constraint from being
 * restored. Re-running this file must leave ZERO rows.
 */
describe("0045: the ingest names its disposition", () => {
  let owner: Pool;

  const CHAIN_ASSET = "c0045000-0000-4000-8000-000000000045";

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    await owner.query(`delete from chain_assets where id = $1`, [CHAIN_ASSET]);
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, $3, 'MIG0045', 1000, 'complete')`,
      [CHAIN_ASSET, TENANT_A, ASSET_A],
    );
  });

  afterAll(async () => {
    // CHAIN ROWS FIRST, then the issuance they hang off — `cleanup` deletes
    // tenants, and a `chain_assets` row referencing one blocks that. Leaving
    // either behind makes the NEXT run of this file fail in `seedTwoTenants`,
    // which is exactly how it failed the first time it was run.
    await owner.query(`delete from chain_assets where id = $1`, [CHAIN_ASSET]);
    await cleanup(owner);
    await owner.end();
  });

  /** Runs `body` inside a transaction that always rolls back. */
  async function rolledBack(body: (c: PoolClient) => Promise<void>): Promise<void> {
    const client = await owner.connect();
    try {
      await client.query("begin");
      await body(client);
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }
  }

  /** An external settlement, which is the only kind an ingest ever touches. */
  async function external(c: PoolClient, disposition: string | null): Promise<string> {
    const r = await c.query(
      `insert into chain_settlements (tenant_id, origin, chain_asset_id, ingest_disposition)
       values ($1, 'external', $2, $3) returning id`,
      [TENANT_A, CHAIN_ASSET, disposition],
    );
    return r.rows[0].id as string;
  }

  describe("the disposition column", () => {
    it("accepts each of the three words, and NULL for an ingest that has not run", async () => {
      await rolledBack(async (c) => {
        for (const word of [null, "recorded", "unindexed", "cleared"]) {
          await expect(external(c, word)).resolves.toBeTruthy();
        }
      });
    });

    it("refuses a fourth word", async () => {
      await rolledBack(async (c) => {
        await expect(external(c, "deferred")).rejects.toThrow(
          /chain_settlements_ingest_disposition_check/,
        );
      });
    });

    /**
     * A PLATFORM settlement carrying a disposition is a claim about work that
     * never happened: a platform settlement raises its own legs at the settle
     * path and no ingest ever touches it.
     *
     * THE OTHER CONSTRAINT IS DROPPED INSIDE THE TRANSACTION, and that is the
     * point rather than a shortcut. `chain_settlements_origin_order_biconditional`
     * makes `origin = 'platform'` require an `order_id`, whose FK would need a
     * participation, an invitation and a user built for one insert. Worse, it
     * would fire FIRST — so a test that let it stand would prove the
     * biconditional works and say nothing whatsoever about the constraint it
     * claims to be testing. Isolating the constraint under test is what makes
     * this assertion about the constraint under test. The DDL rolls back with
     * everything else.
     */
    it("refuses a disposition on a platform settlement", async () => {
      await rolledBack(async (c) => {
        await c.query(
          `alter table chain_settlements
             drop constraint chain_settlements_origin_order_biconditional`,
        );
        await expect(
          c.query(
            `insert into chain_settlements
                 (tenant_id, origin, chain_asset_id, ingest_disposition)
             values ($1, 'platform', $2, 'recorded')`,
            [TENANT_A, CHAIN_ASSET],
          ),
        ).rejects.toThrow(/chain_settlements_disposition_is_external/);
      });
    });

    /**
     * AND THE SAME ROW WITHOUT THE DISPOSITION IS ACCEPTED — the contrast that
     * stops the assertion above passing for the wrong reason. Without this, a
     * platform insert refused by anything at all would read as a pass.
     */
    it("accepts the same platform row when it claims no disposition", async () => {
      await rolledBack(async (c) => {
        await c.query(
          `alter table chain_settlements
             drop constraint chain_settlements_origin_order_biconditional`,
        );
        await expect(
          c.query(
            `insert into chain_settlements (tenant_id, origin, chain_asset_id)
             values ($1, 'platform', $2)`,
            [TENANT_A, CHAIN_ASSET],
          ),
        ).resolves.toBeTruthy();
      });
    });
  });

  describe("the legs' key kinds", () => {
    async function leg(c: PoolClient, settlement: string, kind: string) {
      return c.query(
        `insert into chain_settlement_legs
             (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
              amount, sender_key_kind)
         values ($1, $2, 0, decode(repeat('11', 32), 'hex'),
                 decode(repeat('22', 32), 'hex'), 5, $3)`,
        [TENANT_A, settlement, kind],
      );
    }

    it("defaults to 'account', which keeps every row written before 0045 true", async () => {
      await rolledBack(async (c) => {
        const s = await external(c, "recorded");
        await c.query(
          `insert into chain_settlement_legs
               (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount)
           values ($1, $2, 0, decode(repeat('11', 32), 'hex'),
                   decode(repeat('22', 32), 'hex'), 5)`,
          [TENANT_A, s],
        );
        const r = await c.query(
          `select sender_key_kind, receiver_key_kind from chain_settlement_legs
            where settlement_id = $1`,
          [s],
        );
        expect(r.rows[0]).toEqual({ sender_key_kind: "account", receiver_key_kind: "account" });
      });
    });

    it("accepts 'encryption', which is what an unindexed party is recorded by", async () => {
      await rolledBack(async (c) => {
        const s = await external(c, "unindexed");
        await expect(leg(c, s, "encryption")).resolves.toBeTruthy();
      });
    });

    it("refuses a kind that is neither", async () => {
      await rolledBack(async (c) => {
        const s = await external(c, "unindexed");
        await expect(leg(c, s, "public")).rejects.toThrow(
          /chain_settlement_legs_sender_key_kind_check/,
        );
      });
    });
  });

  describe("the legs table declares its identity (P45)", () => {
    it("carries a PRIMARY KEY on (settlement_id, leg_id), not a UNIQUE wearing the name", async () => {
      const r = await owner.query(
        `select c.contype, array_agg(a.attname::text order by a.attname::text) as cols
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join unnest(c.conkey) k(attnum) on true
           join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
          where t.relname = 'chain_settlement_legs' and c.contype = 'p'
          group by c.contype`,
      );
      expect(r.rows).toHaveLength(1);
      expect(r.rows[0].cols.sort()).toEqual(["leg_id", "settlement_id"]);
    });

    it("left no UNIQUE named _pk behind", async () => {
      const r = await owner.query(
        `select conname from pg_constraint c
           join pg_class t on t.oid = c.conrelid
          where t.relname = 'chain_settlement_legs' and conname = 'chain_settlement_legs_pk'`,
      );
      expect(r.rows).toHaveLength(0);
    });

    it("still refuses a duplicate leg, which is what the identity is for", async () => {
      await rolledBack(async (c) => {
        const s = await external(c, "recorded");
        const insert = () =>
          c.query(
            `insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount)
             values ($1, $2, 0, decode(repeat('11', 32), 'hex'),
                     decode(repeat('22', 32), 'hex'), 5)`,
            [TENANT_A, s],
          );
        await insert();
        await expect(insert()).rejects.toThrow(/chain_settlement_legs_pkey/);
      });
    });
  });

  describe("the counter the bound reads (F9)", () => {
    it("starts at zero and refuses to go negative", async () => {
      await rolledBack(async (c) => {
        const r = await c.query(
          `insert into chain_jobs (tenant_id, kind, domain_ref)
           values ($1, 'ingest', $2) returning deferrals`,
          [TENANT_A, "0045-counter-proof"],
        );
        expect(r.rows[0].deferrals).toBe(0);
        // ISOLATED, like the platform-origin proof above. 0046's subset CHECK
        // (`absent_reads <= deferrals`) fires FIRST on a negative `deferrals`,
        // so leaving it standing would prove 0046's constraint works and say
        // nothing about this one. Found by running the file after 0046 landed.
        await c.query(
          `alter table chain_jobs drop constraint chain_jobs_absent_reads_within_deferrals`,
        );
        await expect(
          c.query(`update chain_jobs set deferrals = -1 where domain_ref = $1`, [
            "0045-counter-proof",
          ]),
        ).rejects.toThrow(/chain_jobs_deferrals_nonnegative/);
      });
    });

    /**
     * 0046, R45(a) — THE COUNTER THAT MAY SPEND THE BOUND.
     *
     * A strict subset of `deferrals`: every absent read is a wait, not every
     * wait is an absent read. The CHECK is what stops the bound being advanced
     * by something that never waited.
     */
    it("counts the chain's answers apart, and never more of them than waits", async () => {
      await rolledBack(async (c) => {
        const r = await c.query(
          `insert into chain_jobs (tenant_id, kind, domain_ref)
           values ($1, 'ingest', $2) returning deferrals, absent_reads`,
          [TENANT_A, "0046-answers"],
        );
        expect(r.rows[0]).toEqual({ deferrals: 0, absent_reads: 0 });
        await expect(
          c.query(`update chain_jobs set absent_reads = -1 where domain_ref = $1`, [
            "0046-answers",
          ]),
        ).rejects.toThrow(/chain_jobs_absent_reads_nonnegative/);
      });
    });

    it("refuses more answers than waits — an answer is always also a wait", async () => {
      await rolledBack(async (c) => {
        await c.query(
          `insert into chain_jobs (tenant_id, kind, domain_ref, deferrals, absent_reads)
           values ($1, 'ingest', $2, 2, 2)`,
          [TENANT_A, "0046-subset"],
        );
        await expect(
          c.query(
            `update chain_jobs set absent_reads = 3 where domain_ref = $1`,
            ["0046-subset"],
          ),
        ).rejects.toThrow(/chain_jobs_absent_reads_within_deferrals/);
      });
    });

    /**
     * THE PROPERTY THAT MADE THE COLUMN NECESSARY, asserted so a future reader
     * who "simplifies" `defer` back into `attempts` finds this instead of a
     * bound that silently never fires: the two columns are independent.
     */
    it("is a different column from attempts, and does not move with it", async () => {
      await rolledBack(async (c) => {
        await c.query(
          `insert into chain_jobs (tenant_id, kind, domain_ref, attempts, deferrals)
           values ($1, 'ingest', $2, 1, 2)`,
          [TENANT_A, "0045-independence"],
        );
        await c.query(
          `update chain_jobs set attempts = greatest(attempts - 1, 0) where domain_ref = $1`,
          ["0045-independence"],
        );
        const r = await c.query(
          `select attempts, deferrals from chain_jobs where domain_ref = $1`,
          ["0045-independence"],
        );
        expect(r.rows[0]).toEqual({ attempts: 0, deferrals: 2 });
      });
    });
  });
});
