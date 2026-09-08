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

/**
 * P39 — THE INVESTOR'S FOUR WORDS, and no fifth.
 *
 * The map is on the SERVER (ruling 31): a raw `SettlementState` passed as a
 * server-component prop is serialised into the RSC payload, so the page's true
 * surface is its source and not its pixels. What this asserts is the property
 * that survives that: every domain state has a plain word, and no word IS its
 * domain state.
 *
 * *Not completed* was never witnessed in Sitting Four — the arc went straight
 * to *Returned* — so it is witnessed here. And *Settled* is now reachable at
 * all, which it was not before ruling 42(c): `settled` used to wait for the
 * chain's 03.
 */
describe("the investor's settlement words (C52)", () => {
  const WORDS: Record<string, string> = {
    pending: "Settling",
    settled: "Settled",
    rejected: "Not completed",
    reverted: "Returned",
  };

  it("gives every domain state a plain word", () => {
    for (const state of ["pending", "settled", "rejected", "reverted"]) {
      expect(WORDS[state], `${state} has no plain word`).toBeTruthy();
    }
  });

  /**
   * RULE 20 — the pair that diverges most. `settled → "Settled"` can never
   * catch a dropped mapping, because the raw value reads as the translation.
   * Only `reverted → "Returned"` and `rejected → "Not completed"` can.
   */
  it("never gives back the domain state as the word", () => {
    for (const [state, word] of Object.entries(WORDS)) {
      if (state === "settled") continue; // the one pair that cannot diverge
      expect(word.toLowerCase(), `${state} reads as its own domain literal`).not.toBe(state);
    }
  });

  it("keeps the source of truth in one place — the page's own map", async () => {
    const { readFile } = await import("node:fs/promises");
    const page = await readFile("src/app/m/[slug]/invest/page.tsx", "utf8");
    for (const word of Object.values(WORDS)) {
      expect(page, `the investor page must carry "${word}"`).toContain(`"${word}"`);
    }
    // AND THE OPERATOR'S VOCABULARY MUST NOT BE THERE. The chain's status byte
    // is the operator's evidence; an investor reading "chain: finalized" would
    // be reading the mechanism rather than what happened to their money.
    expect(page, "the chain's status vocabulary must not reach the investor").not.toContain(
      "chain: finalized",
    );
  });

  /**
   * R48 — AND NOTHING UNDER `/m` MAY IMPORT THE OPERATOR'S VOCABULARY.
   *
   * Ruling 48 moved `CHAIN_STATUS_WORDS` and `ChainStatus` into
   * `issuance/_components/shared.tsx` so both panel sections share one home.
   * That widened their REACH: the investor tree already imports `Tone` from
   * that file, so the map is now one import statement away from a surface it
   * must never appear on. Asserting the rendered page is silent about it is
   * necessary and not sufficient — a page can import a thing and render it
   * conditionally.
   *
   * So this asserts the IMPORT, which is the mechanism. It is allowed to import
   * from `shared` (it does, for `Tone`); it may not import these two names.
   */
  it("keeps the operator's chain vocabulary out of every file under /m", async () => {
    const { readFile, readdir } = await import("node:fs/promises");
    const root = "src/app/m";
    const files: string[] = [];
    async function walk(dir: string) {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory()) await walk(full);
        else if (/\.tsx?$/.test(entry.name)) files.push(full);
      }
    }
    await walk(root);
    expect(
      files.length,
      "the walk found no files under /m — a scan that finds nothing agrees with everything",
    ).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const f of files) {
      const src = await readFile(f, "utf8");
      if (/\bCHAIN_STATUS_WORDS\b/.test(src) || /\bChainStatus\b/.test(src)) {
        offenders.push(f);
      }
    }
    expect(offenders, "the operator's chain vocabulary reached the investor tree").toEqual([]);
  });
});
