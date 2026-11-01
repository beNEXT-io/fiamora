import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { ownerPool, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { RULESET_JUDGED_ACTIONS, isGrantAction, isUnjudgedAction } from "@/modules/compliance";
import { listJudgedExternal } from "@/modules/platform";
import { SRC, code } from "@/test/source-scan";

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
  // READ FROM THEIR HOMES, NOT RETYPED HERE (F6 of the PR 9 review; rule 15).
  // The old describe held a copy of the page's map and asserted the copy
  // against itself — the harness supplying the value under test — so a page
  // re-paired to `pending: "Not completed"` passed every test here, tsc, lint
  // and the smoke. Each reader guards its own parse before anything compares:
  // a parse that finds nothing must not be allowed to agree with another parse
  // that finds nothing.
  const PAGE = path.join(SRC, "app", "m", "[slug]", "invest", "page.tsx");
  const VIEWS = path.join(SRC, "modules", "chain", "views.ts");
  const SHARED = path.join(SRC, "app", "o", "_components", "shared.tsx");

  /** The page's own map, parsed from its source with the comments stripped. */
  async function investorWords(): Promise<Record<string, string>> {
    const src = code(await readFile(PAGE, "utf8"));
    const block = src.match(/const SETTLEMENT_WORDS: Record<SettlementState, string> = \{([\s\S]*?)\};/);
    expect(block, "the investor page must hold SETTLEMENT_WORDS as a total map over SettlementState").not.toBeNull();
    const pairs = [...block![1]!.matchAll(/^\s*(\w+):\s*"([^"]*)",?\s*$/gm)].map((m) => [m[1]!, m[2]!] as const);
    expect(pairs.length, "a map this scan cannot read is a scan that passes for the wrong reason").toBeGreaterThan(0);
    return Object.fromEntries(pairs);
  }

  /** The states the chain module declares — the smoke's own regexes. */
  async function settlementStates(): Promise<string[]> {
    const src = await readFile(VIEWS, "utf8");
    const block = src.match(/export type SettlementState =([^;]*);/);
    expect(block, "views.ts must declare SettlementState").not.toBeNull();
    const states = [...block![1]!.matchAll(/"([a-z]+)"/g)].map((m) => m[1]!);
    expect(states.length).toBeGreaterThan(0);
    return states;
  }

  /** The operator's chain words — the smoke's own regexes over their one home. */
  async function chainWords(): Promise<string[]> {
    const src = await readFile(SHARED, "utf8");
    const block = src.match(/export const CHAIN_STATUS_WORDS[^{]*\{([^}]*)\}/);
    expect(block, "shared.tsx must hold CHAIN_STATUS_WORDS").not.toBeNull();
    const words = [...block![1]!.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]!);
    expect(words.length, "a sweep over nothing agrees with everything").toBeGreaterThanOrEqual(4);
    return words;
  }

  it("names the states once — the page's map has exactly the keys views.ts declares, each with a word", async () => {
    const words = await investorWords();
    const states = await settlementStates();
    expect(Object.keys(words).sort()).toEqual([...states].sort());
    for (const state of states) {
      expect(words[state], `${state} has no plain word`).toBeTruthy();
    }
  });

  it("pairs every state with its C52 word — the map read from the page, the words from the charter", async () => {
    expect(await investorWords()).toEqual({
      pending: "Settling",
      settled: "Settled",
      rejected: "Not completed",
      reverted: "Returned",
    });
  });

  /**
   * RULE 20 — the pair that diverges most. `settled → "Settled"` can never
   * catch a dropped mapping, because the raw value reads as the translation.
   * Only `reverted → "Returned"` and `rejected → "Not completed"` can.
   */
  it("never gives back the domain state as the word", async () => {
    for (const [state, word] of Object.entries(await investorWords())) {
      if (state === "settled") continue; // the one pair that cannot diverge
      expect(word.toLowerCase(), `${state} reads as its own domain literal`).not.toBe(state);
    }
  });

  it("keeps the operator's chain vocabulary out of the page's source", async () => {
    // THE OPERATOR'S VOCABULARY MUST NOT BE THERE, and the vocabulary is read
    // from its one home rather than retyped. The chain's status byte is the
    // operator's evidence; an investor reading "chain: finalized" would be
    // reading the mechanism rather than what happened to their money. Bare
    // "cleared" is deliberately not swept here: the raw page carries
    // "Verification cleared." in its prose, and this sweep reads the source
    // where the smoke reads the rendered page.
    const page = code(await readFile(PAGE, "utf8"));
    for (const word of [...(await chainWords()), "· cleared"]) {
      expect(page, `the investor page carries the operator's chain word "${word}"`).not.toContain(word);
    }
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

/**
 * P55 — `judgeSettlement` ITSELF, which nothing tested.
 *
 * The row named this file as its proof and the file could not prove it: it
 * never imported the module under test. What it held was the LETTER's shape —
 * that `SETTLE` is ruleset-judged and the DDL binds it — not the engine run,
 * the pinning, the persistence or the link. This is that.
 */
describe("judgeSettlement — the second run of the verdict (P55)", () => {
  const T = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  /**
   * The whole chain, as the owner, because a settlement-time verdict needs an
   * order, an offering with a PINNED ruleset, and a participation to name as
   * its subject. Torn down in reverse.
   */
  async function seed(allowed: boolean) {
    const owner = ownerPool();
    const tag = allowed ? "ok" : "no";
    const q = async (sql: string, params: unknown[] = []) => (await owner.query(sql, params)).rows;

    await teardown(owner);
    await q(`insert into tenants (id,name,slug) values ($1,'Judge Co',$2)`, [T, `judge-${tag}`]);
    const [e] = await q(
      `insert into legal_entities (tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
       values ($1,'Judge Ltd','company','GB',$2) returning id`,
      [T, `JUDGE${tag}`],
    );
    const [a] = await q(
      `insert into assets (tenant_id,legal_entity_id,name,instrument_type,total_supply)
       values ($1,$2,'Judge Ordinaries','equity_share',1000) returning id`,
      [T, e.id],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(owner, { tenantId: T, assetId: a.id });
    const [m] = await q(
      `insert into marketplaces (tenant_id,name,slug) values ($1,'V',$2) returning id`,
      [T, `judge-venue-${tag}`],
    );
    const [u] = await q(`insert into users (email) values ($1) returning id`, [
      `judge-${tag}@fiamora.test`,
    ]);
    const [inv] = await q(
      `insert into invitations (tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
       values ($1,$2,$3,$4, now() + interval '30 days', $5) returning id`,
      [T, m.id, `judge-${tag}@fiamora.test`, `judge-hash-${tag}`, u.id],
    );
    // JURISDICTION IS THE LEVER. The ruleset below allows GB only, so a
    // participation in FR is refused BY THE RULES rather than by a flag — which
    // is what makes the refused case a real engine run.
    const [p] = await q(
      `insert into participations
         (tenant_id,marketplace_id,user_id,invitation_id,investor_category,jurisdiction,verified_at)
       values ($1,$2,$3,$4,'retail',$5, now()) returning id`,
      [T, m.id, u.id, inv.id, allowed ? "GB" : "FR"],
    );
    await q(
      `insert into rulesets (tenant_id,version,definition,status)
       values ($1,$2,$3::jsonb,'available')`,
      [
        T,
        `judge.${tag}.1`,
        JSON.stringify({
          allowedJurisdictions: ["GB"],
          investorCategories: ["retail"],
          minInvestment: { minor: "0", currency: "GBP" },
          maxInvestment: { minor: "1000000", currency: "GBP" },
        }),
      ],
    );
    const [o] = await q(
      `insert into offerings
         (tenant_id,marketplace_id,asset_id,name,status,tokens_offered,price_per_token_minor,currency,ruleset_version)
       values ($1,$2,$3,'Judge Offering','live',100,1000,'GBP',$4) returning id`,
      [T, m.id, a.id, `judge.${tag}.1`],
    );
    const [ord] = await q(
      `insert into orders
         (tenant_id,participation_id,offering_id,status,tokens,price_per_token_minor,currency,client_ref)
       values ($1,$2,$3,'submitted',10,1000,'GBP',$4) returning id`,
      [T, p.id, o.id, `judge-ref-${tag}`],
    );
    const [ca] = await q(
      `insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
       values ($1,$2,$3,1000,'complete',$4) returning id`,
      [T, a.id, `ZZJUDGE${tag.toUpperCase()}`, allowed ? 9101 : 9102],
    );
    await q(
      `insert into chain_settlements (tenant_id,origin,chain_asset_id,order_id,settlement_ref)
       values ($1,'platform',$2,$3,decode(repeat($4,32),'hex'))`,
      [T, ca.id, ord.id, allowed ? "e1" : "e2"],
    );
    return { owner, orderId: ord.id as string, userId: u.id as string };
  }

  async function teardown(owner: ReturnType<typeof ownerPool>) {
    for (const t of [
      "chain_settlement_legs",
      "chain_jobs",
      "chain_settlements",
      "chain_assets",
      "verdicts",
      "orders",
      "offerings",
      "rulesets",
      "participations",
      "invitations",
      "marketplaces",
      "asset_policies",
      "assets",
      "legal_entities",
      "tenants",
    ]) {
      const col = t === "tenants" ? "id" : "tenant_id";
      await owner.query(`delete from ${t} where ${col} = $1`, [T]);
    }
    await owner.query(`delete from users where email like 'judge-%@fiamora.test'`);
  }

  it("runs the engine under the offering's pinned ruleset and records an allowed SETTLE", async () => {
    const { owner, orderId, userId } = await seed(true);
    try {
      const { judgeSettlement } = await import("@/modules/platform");
      const j = await judgeSettlement(T, orderId);

      expect(j.allowed, "GB is in the pinned ruleset's allowed jurisdictions").toBe(true);
      expect(j.subjectId, "the subject is the INVESTOR, not the tenant").toBe(userId);
      expect(j.rulesetVersion).toBe("judge.ok.1");

      const [v] = (
        await owner.query(
          `select action, allowed, subject_id, ruleset_version, reference
             from verdicts where id = $1`,
          [j.verdictId],
        )
      ).rows;
      expect(v.action).toBe("SETTLE");
      expect(v.allowed).toBe(true);
      expect(v.subject_id).toBe(userId);
      expect(v.ruleset_version, "the OFFERING's pinned version, not today's").toBe("judge.ok.1");
      expect(v.reference).toBe(`settlement.judged:${(await settlementId(owner))!}`);
    } finally {
      await teardown(owner);
      await owner.end();
    }
  });

  /**
   * THE PAIR THAT DIVERGES MOST (rule 20). A path that only ever recorded
   * approvals would be a rubber stamp with a rules engine bolted to its side,
   * and the composite FK would sign it happily. The refusal has to be a REAL
   * engine outcome — here a jurisdiction the pinned ruleset does not allow.
   */
  it("records a REFUSED SETTLE when the rules say no", async () => {
    const { owner, orderId } = await seed(false);
    try {
      const { judgeSettlement } = await import("@/modules/platform");
      const j = await judgeSettlement(T, orderId);

      expect(j.allowed, "FR is not in the pinned ruleset's allowed jurisdictions").toBe(false);
      expect(j.reasons.length, "and the refusal says why").toBeGreaterThan(0);

      const [v] = (
        await owner.query(`select action, allowed from verdicts where id = $1`, [j.verdictId])
      ).rows;
      expect(v.action).toBe("SETTLE");
      expect(v.allowed).toBe(false);
    } finally {
      await teardown(owner);
      await owner.end();
    }
  });

  it("converges on one judgment — a second run records no second verdict", async () => {
    const { owner, orderId } = await seed(true);
    try {
      const { judgeSettlement } = await import("@/modules/platform");
      const first = await judgeSettlement(T, orderId);
      const again = await judgeSettlement(T, orderId);
      expect(again.verdictId).toBe(first.verdictId);
      expect(again.deduplicated).toBe(true);
      const { rows } = await owner.query(
        `select count(*)::int as n from verdicts where tenant_id = $1 and action = 'SETTLE'`,
        [T],
      );
      expect(rows[0].n, "one settlement, one settlement-time verdict").toBe(1);
    } finally {
      await teardown(owner);
      await owner.end();
    }
  });

  it("a converged run reports the verdict it names, not the fresh evaluation nobody persisted", async () => {
    // F1 (the PR 9 review, confirmed): `recordVerdict` dedups on the reference
    // and compares no content, so a second judgment's fresh outcome is never
    // persisted — yet `judgeSettlement` returned it, and platform-affirm.mts
    // printed `decision : refused` beside a verdict and a mediate job that both
    // said approved. The convergence test above re-runs over identical facts,
    // so the two evaluations agreed by construction and could not see it.
    // Here THE FACTS MOVE UNDER V — the jurisdiction column the verification
    // webhook rewrites across a user's participations — and the return must
    // still describe the row it names.
    const { owner, orderId } = await seed(true);
    try {
      const { judgeSettlement } = await import("@/modules/platform");
      const first = await judgeSettlement(T, orderId);
      expect(first.allowed, "control: GB is allowed, so V says yes").toBe(true);

      await owner.query(`update participations set jurisdiction = 'FR' where tenant_id = $1`, [T]);
      const again = await judgeSettlement(T, orderId);
      expect(again.verdictId).toBe(first.verdictId);
      const [v] = (
        await owner.query(`select allowed, reasons from verdicts where id = $1`, [again.verdictId])
      ).rows;
      // THE PROPERTY FIRST: the decision is the row's, read live (rule 15), and
      // the pair diverges — allowed against refused (rule 20).
      expect(
        again.allowed,
        "the judgment names V, so its decision is V's — not the fresh evaluation nobody persisted",
      ).toBe(v.allowed);
      expect([...again.reasons]).toEqual(v.reasons);
      expect(again.deduplicated).toBe(true);
      const { rows } = await owner.query(
        `select count(*)::int as n from verdicts where tenant_id = $1 and action = 'SETTLE'`,
        [T],
      );
      expect(rows[0].n, "still one settlement-time verdict").toBe(1);
    } finally {
      await teardown(owner);
      await owner.end();
    }
  });

  async function settlementId(owner: ReturnType<typeof ownerPool>): Promise<string | undefined> {
    const { rows } = await owner.query(`select id from chain_settlements where tenant_id = $1`, [T]);
    return rows[0]?.id as string | undefined;
  }
});

/**
 * PR 9a, item 1 — THE GROUNDS THROUGH COMPLIANCE'S DOOR.
 *
 * `chain` reports the judged settlement with its `verdict_id`; the reasons live
 * in `verdicts`, which is `compliance`'s table (C28). The composition is
 * `platform`'s and can be nowhere else — the same shape as
 * `listIngestedForRefusal`. A verdict row that cannot be read is unreachable
 * under ruling 26's FK, so the `null` branch is pinned at the component
 * (`judged-words.test.tsx`), not here.
 */
describe("listJudgedExternal — the grounds through compliance's door (9a)", () => {
  const T = "9a9a9a9a-9a9a-49a9-8a9a-9a9a9a9a9a9a";

  async function teardown(owner: ReturnType<typeof ownerPool>) {
    for (const t of ["chain_settlement_legs", "chain_jobs", "chain_settlements", "chain_assets", "verdicts", "asset_policies", "assets", "legal_entities"]) {
      await owner.query(`delete from ${t} where tenant_id = $1`, [T]);
    }
    await owner.query(`delete from tenants where id = $1`, [T]);
  }

  it("returns each judged settlement with its verdict's reasons, as recorded", async () => {
    const owner = ownerPool();
    const q = async (sql: string, params: unknown[] = []) => (await owner.query(sql, params)).rows;
    try {
      await teardown(owner);
      await q(`insert into tenants (id,name,slug) values ($1,'Probe Co','probe-9a')`, [T]);
      const [e] = await q(
        `insert into legal_entities (tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1,'Probe Ltd','company','GB','PROBE9A') returning id`,
        [T],
      );
      const [a] = await q(
        `insert into assets (tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1,$2,'Probe Ordinaries','equity_share',1000) returning id`,
        [T, e.id],
      );
      // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
      await plantDefaultPolicy(owner, { tenantId: T, assetId: a.id });
      const [ca] = await q(
        `insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1,$2,'ZZPROBE9A0',1000,'complete',9138) returning id`,
        [T, a.id],
      );
      const ids: string[] = [];
      for (const [byte, reasons] of [
        ["e1", ["UNKNOWN_COUNTERPARTY"]],
        ["e2", ["LEGS_NOT_YET_INGESTED"]],
      ] as const) {
        const [s] = await q(
          `insert into chain_settlements (tenant_id,origin,chain_asset_id,settlement_ref)
           values ($1,'external',$2,decode(repeat($3,32),'hex')) returning id`,
          [T, ca.id, byte],
        );
        const [v] = await q(
          `insert into verdicts (tenant_id,subject_id,action,allowed,reasons,ruleset_version,context,reference)
           values ($1,null,'REFUSE_SETTLEMENT',false,$2::jsonb,null,'{}'::jsonb,$3) returning id`,
          [T, JSON.stringify(reasons), `settlement.refused:${s.id}`],
        );
        await q(`update chain_settlements set verdict_id = $1, verdict_allowed = false where id = $2`, [v.id, s.id]);
        ids.push(s.id as string);
      }

      const rows = await listJudgedExternal(T);

      expect(rows.map((r) => [r.settlement.id, r.grounds])).toEqual([
        [ids[0], ["UNKNOWN_COUNTERPARTY"]],
        [ids[1], ["LEGS_NOT_YET_INGESTED"]],
      ]);
    } finally {
      await teardown(owner);
      await owner.end();
    }
  });
});
