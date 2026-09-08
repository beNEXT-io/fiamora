import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { ownerPool } from "@/db/__tests__/helpers";
import { RULESET_JUDGED_ACTIONS, isGrantAction, isUnjudgedAction } from "@/modules/compliance";

/**
 * P55, P56 — THE SETTLEMENT-TIME VERDICT'S LETTER.
 *
 * ADR-0020 says the verdict runs twice. `SETTLE` is the second run, and the
 * whole point of putting it in `RULESET_JUDGED_ACTIONS` is that the DATABASE
 * then binds it without a line of new DDL: 0043's biconditionals already force
 * a non-null `ruleset_version` and a non-null `subject_id` on any action that is
 * neither `GRANT\_%` nor `REFUSE_SETTLEMENT`.
 *
 * Every constraint proof here is attempt-based and rolled back (rule 10): the
 * refusal IS the assertion, and if a CHECK regresses the attempt SUCCEEDS and
 * leaves a malformed verdict behind.
 */
describe("SETTLE — the settlement-time verdict (ruling 42b)", () => {
  it("is ruleset-judged, and is neither of the other two families", () => {
    expect(RULESET_JUDGED_ACTIONS).toContain("SETTLE");
    expect(isGrantAction("SETTLE")).toBe(false);
    expect(
      isUnjudgedAction("SETTLE"),
      "an unjudged action is one 0043 forbids a ruleset version — the opposite of what a " +
        "settlement-time judgment is",
    ).toBe(false);
  });

  describe("the database binds it, with no new DDL", () => {
    const TENANT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    async function rolledBack(body: (c: PoolClient) => Promise<void>): Promise<void> {
      const owner = ownerPool();
      const client = await owner.connect();
      try {
        await client.query("begin");
        // Seeded inside the transaction, so nothing survives the rollback.
        await client.query(
          `insert into tenants (id, name, slug) values ($1,'Settle Co','settle-verdict')
             on conflict (id) do nothing`,
          [TENANT],
        );
        await body(client);
      } finally {
        await client.query("rollback").catch(() => {});
        client.release();
        await owner.end();
      }
    }

    async function subject(c: PoolClient): Promise<string> {
      const r = await c.query(
        `insert into users (email) values ('settle-verdict@fiamora.test') returning id`,
      );
      return r.rows[0].id as string;
    }

    it("accepts a well-formed allowed SETTLE", async () => {
      await rolledBack(async (c) => {
        const user = await subject(c);
        await expect(
          c.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                                   ruleset_version, context)
             values ($1,$2,'SETTLE',true,'[]'::jsonb,'settle.1','{}'::jsonb)`,
            [TENANT, user],
          ),
        ).resolves.toBeTruthy();
      });
    });

    /**
     * THE PAIR THAT DIVERGES MOST (rule 20). A `SETTLE` with no ruleset is the
     * shape a copy-paste from `REFUSE_SETTLEMENT` would produce, and it is the
     * one the biconditional exists to refuse.
     */
    it("refuses a SETTLE with no ruleset version", async () => {
      await rolledBack(async (c) => {
        const user = await subject(c);
        await expect(
          c.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                                   ruleset_version, context)
             values ($1,$2,'SETTLE',true,'[]'::jsonb,null,'{}'::jsonb)`,
            [TENANT, user],
          ),
        ).rejects.toThrow(/verdicts_unjudged_has_no_ruleset/);
      });
    });

    it("refuses a SETTLE with no subject", async () => {
      await rolledBack(async (c) => {
        await expect(
          c.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                                   ruleset_version, context)
             values ($1,null,'SETTLE',true,'[]'::jsonb,'settle.1','{}'::jsonb)`,
            [TENANT],
          ),
        ).rejects.toThrow(/verdicts_settlement_refusal_has_no_subject/);
      });
    });

    /**
     * AND A REFUSED SETTLE IS LAWFUL. The engine may say no, and that letter
     * must be recordable — otherwise the only settlement-time verdict the
     * schema admits is a yes, and the rules engine is decoration.
     */
    it("accepts a REFUSED SETTLE, because the engine may say no", async () => {
      await rolledBack(async (c) => {
        const user = await subject(c);
        await expect(
          c.query(
            `insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                                   ruleset_version, context)
             values ($1,$2,'SETTLE',false,'["JURISDICTION"]'::jsonb,'settle.1','{}'::jsonb)`,
            [TENANT, user],
          ),
        ).resolves.toBeTruthy();
      });
    });
  });
});
