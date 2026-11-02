import { spawnSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { plantDefaultPolicy } from "../_default-policy.mjs";

/**
 * P57 — THE SCRIPT COMPOSES THE SEAMS; nothing else proves that it does.
 *
 * `judgeSettlement` is proved by `settlement-verdict.test.ts` (P55) and the
 * `mediate` raise by `seam.test.ts`. What neither can say is that
 * `scripts/platform-affirm.mts` calls the first and then the second, and that
 * it REFUSES an external settlement before either. A hand act nobody has
 * driven under test is a runbook step that works until the day it does not.
 *
 * DRIVEN AS A PROCESS, the way the runbook drives it: `pnpm exec tsx` on the
 * real file with a real settlement id, exit code and streams read back. The
 * pattern is `gate-exit.test.mjs`'s. Seeded as the owner with the same fixture
 * shape `settlement-verdict.test.ts` uses, under its own tenant id so the two
 * files cannot tread on each other's rows.
 *
 * WHAT THE REFUSAL KEYS ON, stated because it is not obvious: the script
 * refuses when the settlement names NO ORDER (`order_id is null`), which is the
 * shape every external settlement has — it does not read `origin`.
 * `platform-reject.mts` keys on `origin`; `judgeSettlement` checks `origin` too,
 * so a platform settlement without an order (impossible today) would be
 * refused one step later. The test fixture is a genuine external settlement,
 * so both readings agree on it.
 */
const WEB = path.resolve(import.meta.dirname, "..", "..");
const T = "affa0000-0000-4000-8000-00000000affa";

/**
 * A process, not a function: tsx compiles the module graph on every spawn.
 *
 * THE SCRIPT ENDS WHEN ITS TICK PRINTS (F-C4). It used to linger about ten
 * seconds after the tick, because the app-side `pg` pool it imported through
 * `platform` and `chain` was never closed and only its idle timeout let the
 * process exit. `ENDS_WITHIN_MS` is the bound that linger breaches and a loaded
 * machine does not: the spawn itself (pnpm, tsx compiling the graph, two
 * database round trips) is a few seconds; the idle timeout alone is ten.
 */
const ENDS_WITHIN_MS = 8_000;

function affirm(settlementId) {
  const started = Date.now();
  const result = spawnSync("pnpm", ["exec", "tsx", "scripts/platform-affirm.mts", settlementId], {
    cwd: WEB,
    encoding: "utf8",
    env: process.env,
    timeout: 30_000,
  });
  return { ...result, elapsedMs: Date.now() - started };
}

describe("scripts/platform-affirm.mts", () => {
  /** @type {Client} */
  let owner;
  let platformSettlementId;
  let externalSettlementId;

  const q = async (sql, params = []) => (await owner.query(sql, params)).rows;

  async function teardown() {
    for (const t of [
      "chain_settlement_legs",
      "chain_jobs",
      "chain_settlements",
      "chain_assets",
      "verdicts",
      "events",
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
    await owner.query(`delete from users where email like 'affirm-%@fiamora.test'`);
  }

  beforeAll(async () => {
    owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await owner.connect();
    await teardown();

    await q(`insert into tenants (id,name,slug) values ($1,'Affirm Co','affirm-co')`, [T]);
    const [e] = await q(
      `insert into legal_entities (tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
       values ($1,'Affirm Ltd','company','GB','AFFIRM1') returning id`,
      [T],
    );
    const [a] = await q(
      `insert into assets (tenant_id,legal_entity_id,name,instrument_type,total_supply)
       values ($1,$2,'Affirm Ordinaries','equity_share',1000) returning id`,
      [T, e.id],
    );
    // W4 (addendum 1, A): its v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(owner, { tenantId: T, assetId: a.id });
    const [m] = await q(`insert into marketplaces (tenant_id,name,slug) values ($1,'V','affirm-venue') returning id`, [T]);
    const [u] = await q(`insert into users (email) values ('affirm-gb@fiamora.test') returning id`);
    const [inv] = await q(
      `insert into invitations (tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
       values ($1,$2,'affirm-gb@fiamora.test','affirm-hash', now() + interval '30 days', $3) returning id`,
      [T, m.id, u.id],
    );
    // GB, against a ruleset that allows GB: the rules say yes, so the letter the
    // script writes is an approval and the job it raises says so.
    const [p] = await q(
      `insert into participations
         (tenant_id,marketplace_id,user_id,invitation_id,investor_category,jurisdiction,verified_at)
       values ($1,$2,$3,$4,'retail','GB', now()) returning id`,
      [T, m.id, u.id, inv.id],
    );
    await q(`insert into rulesets (tenant_id,version,definition,status) values ($1,'affirm.1',$2::jsonb,'available')`, [
      T,
      JSON.stringify({
        allowedJurisdictions: ["GB"],
        investorCategories: ["retail"],
        minInvestment: { minor: "0", currency: "GBP" },
        maxInvestment: { minor: "1000000", currency: "GBP" },
      }),
    ]);
    const [o] = await q(
      `insert into offerings
         (tenant_id,marketplace_id,asset_id,name,status,tokens_offered,price_per_token_minor,currency,ruleset_version)
       values ($1,$2,$3,'Affirm Offering','live',100,1000,'GBP','affirm.1') returning id`,
      [T, m.id, a.id],
    );
    const [ord] = await q(
      `insert into orders
         (tenant_id,participation_id,offering_id,status,tokens,price_per_token_minor,currency,client_ref)
       values ($1,$2,$3,'submitted',10,1000,'GBP','affirm-ref') returning id`,
      [T, p.id, o.id],
    );
    const [ca] = await q(
      `insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
       values ($1,$2,'ZZAFFIRM01',1000,'complete',9201) returning id`,
      [T, a.id],
    );
    // OURS: raised for an order, so it has an investor to judge.
    [{ id: platformSettlementId }] = await q(
      `insert into chain_settlements (tenant_id,origin,chain_asset_id,order_id,settlement_ref)
       values ($1,'platform',$2,$3,decode(repeat('a1',32),'hex')) returning id`,
      [T, ca.id, ord.id],
    );
    // A STRANGER'S: no order, so no investor of ours — the shape the refusal keys on.
    [{ id: externalSettlementId }] = await q(
      `insert into chain_settlements (tenant_id,origin,chain_asset_id,order_id,settlement_ref)
       values ($1,'external',$2,null,decode(repeat('b2',32),'hex')) returning id`,
      [T, ca.id],
    );
  });

  afterAll(async () => {
    await teardown();
    await owner.end();
  });

  it("refuses an EXTERNAL settlement, exit 1, naming why — it has no order", { timeout: ENDS_WITHIN_MS + 5_000 }, () => {
    const r = affirm(externalSettlementId);
    console.log(`platform-affirm ended in ${r.elapsedMs} ms (exit ${r.status})`);
    expect(r.elapsedMs, `the script must end when its tick prints, not at the pool's idle timeout (took ${r.elapsedMs} ms)`).toBeLessThan(ENDS_WITHIN_MS);
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(externalSettlementId);
    // THE SHAPE IT KEYS ON: the settlement names no order. Not a generic
    // failure and not `judgeSettlement`'s later origin refusal — the script
    // decides this itself, before it judges anything.
    expect(r.stderr).toMatch(/names no order/);
    expect(r.stderr).toContain("origin='external'");
    // And it wrote nothing: no verdict, no job.
    return Promise.all([
      q(`select count(*)::int as n from verdicts where tenant_id = $1`, [T]).then(([row]) =>
        expect(row.n, "a refused act must record no verdict").toBe(0),
      ),
      q(`select count(*)::int as n from chain_jobs where tenant_id = $1`, [T]).then(([row]) =>
        expect(row.n, "a refused act must raise no job").toBe(0),
      ),
    ]);
  });

  it("judges a PLATFORM settlement and raises ONE mediate job that names settlement and verdict", { timeout: ENDS_WITHIN_MS + 5_000 }, async () => {
    const r = affirm(platformSettlementId);
    console.log(`platform-affirm ended in ${r.elapsedMs} ms (exit ${r.status})`);
    expect(r.elapsedMs, `the script must end when its tick prints, not at the pool's idle timeout (took ${r.elapsedMs} ms)`).toBeLessThan(ENDS_WITHIN_MS);
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/✓ SETTLE approved/);

    const verdicts = await q(
      `select id, allowed, subject_id, ruleset_version from verdicts where tenant_id = $1 and action = 'SETTLE'`,
      [T],
    );
    expect(verdicts, "one settlement-time verdict").toHaveLength(1);
    expect(verdicts[0].allowed).toBe(true);
    expect(verdicts[0].ruleset_version, "the OFFERING's pinned version").toBe("affirm.1");

    const jobs = await q(
      `select kind, domain_ref, settlement_id, params from chain_jobs where tenant_id = $1`,
      [T],
    );
    expect(jobs, "exactly one job, and it is the mediate").toHaveLength(1);
    expect(jobs[0].kind).toBe("mediate");
    expect(jobs[0].domain_ref).toBe(`${platformSettlementId}:${verdicts[0].id}`);
    expect(jobs[0].params).toMatchObject({ outcome: "approved", verdictId: verdicts[0].id });
    // P34's web half: the job names its settlement in the column the reader
    // looks in, not only inside the composite domain_ref.
    expect(jobs[0].settlement_id, "mediate must set chain_jobs.settlement_id").toBe(platformSettlementId);
    // And the script told the operator which job to drain.
    expect(r.stdout).toContain(`mediate job ${(await q(`select id from chain_jobs where tenant_id = $1`, [T]))[0].id}`);
  });

  it("converges on a second run — one verdict, one job, exit 0", { timeout: ENDS_WITHIN_MS + 5_000 }, async () => {
    const r = affirm(platformSettlementId);
    console.log(`platform-affirm ended in ${r.elapsedMs} ms (exit ${r.status})`);
    expect(r.elapsedMs, `the script must end when its tick prints, not at the pool's idle timeout (took ${r.elapsedMs} ms)`).toBeLessThan(ENDS_WITHIN_MS);
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/converged/);
    const [{ n: verdicts }] = await q(`select count(*)::int as n from verdicts where tenant_id = $1`, [T]);
    const [{ n: jobs }] = await q(`select count(*)::int as n from chain_jobs where tenant_id = $1`, [T]);
    expect(verdicts).toBe(1);
    expect(jobs).toBe(1);
  });
});
