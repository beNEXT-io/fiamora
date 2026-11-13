import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { HEARTBEAT_SQL, heartbeatRefusal } from "@/test/interpreter-cursor";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

/**
 * SPEC-0005 R2b, STOP 2 — `pnpm agent:decide <operator-slug> [--dry-run]`: THE SCRIPT COMPOSES THE DOOR.
 *
 * `decideAsAgent` is proved in `decide-as-agent.test.ts`. What it cannot say is that `scripts/agent-decide.mts` finds
 * the operator by its slug, lists the agent's cases through `agentCasesOf`, asks the door of each, prints ONE LINE PER
 * CASE in the order's words, oldest first, and the closing line — and that `--dry-run` writes NOTHING and says so on
 * every line. DRIVEN AS A PROCESS, the way the founder drives it — `pnpm exec tsx` on the real file — because the
 * script sits outside `typecheck` (R-12), as `platform-affirm.test.mjs` drives its twin.
 *
 * UNDER THE GATE ONLY, AND NEVER OVER A LIVE GATEWAY: the agent raises real `mediate` jobs (decide.test.ts's rule).
 *
 * This file's own namespace (rule 27): ids and key bytes `a9e17b02-…`, slugs `r2b-command-…`, addresses
 * `…@r2b-command.invalid`, chain codes `R2BCMD…`, names `R2b Command …`.
 */
const WEB = path.resolve(import.meta.dirname, "..", "..");
const W = mediationWorld(
  { prefix: "a9e17b02", slug: "r2b-command", domain: "r2b-command.invalid", code: "R2BCMD", name: "R2b Command" },
  Date.now() - 10 * 3_600_000,
);
const S = W.desk.settlements;
const H = W.tenants.halford.id;
const SLUG = W.tenants.halford.slug;

/**
 * THE SCRIPT ENDS WHEN ITS LAST LINE PRINTS (F-C4) — a pool left open lingers to its idle timeout, ten seconds. The
 * bound is the whole run's: a handful of cases, each the rules' run and a decision's writes.
 */
const ENDS_WITHIN_MS = 25_000;

function agentDecide(...args) {
  const started = Date.now();
  const result = spawnSync("pnpm", ["exec", "tsx", "scripts/agent-decide.mts", ...args], {
    cwd: WEB,
    encoding: "utf8",
    env: process.env,
    timeout: 60_000,
  });
  return { ...result, elapsedMs: Date.now() - started };
}

/** @type {import("pg").Pool} */
let owner;
let prepared;
const ready = () => (prepared ??= prepare());

async function prepare() {
  const [beat] = (await owner.query(HEARTBEAT_SQL)).rows;
  const { rows } = await owner.query("select current_database() as name");
  const refused = heartbeatRefusal({
    subject: "R2b's agent command tests",
    database: rows[0].name,
    heartbeatAgeSeconds: beat?.age ?? null,
    instance: beat?.instance ?? null,
  });
  if (refused) throw new Error(`${refused} — and the agent raises mediate jobs it would claim`);
  await plantMediationWorld(owner, W);
  await plantDeskWorld(owner, W);
  // B AT LEVEL 3: the agent decides what conditions refer. The world's other assets stay at v1 — the offering decides.
  await owner.query(
    `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, author_user_id, reason)
     values ($1, $2, 2, 'permit', 'agent', array['first-time'], $3, 'R2b command test — level 3')`,
    [H, W.assets.b.id, W.people.martin.id],
  );
  // B's REFERRED CASES REFERRED UNDER IT (the review's D2: the agent decides only what level 3 referred) — their rows
  // re-pointed at v2, above the threshold, as orders referred while B was at level 3 record.
  await owner.query(
    `update referrals r set policy_asset_id = $1, policy_version = 2, grounds = array['threshold']
       from orders o join offerings f on f.id = o.offering_id
      where r.order_id = o.id and f.asset_id = $1 and r.outcome = 'referred' and r.tenant_id = $2`,
    [W.assets.b.id, H],
  );
  // ONE THE ISSUER'S FLOOR REFERRED, BESIDE A CONDITION (addendum 3, A): a case the run would otherwise affirm, left.
  await owner.query(
    `update referrals r set grounds = array['offering', 'threshold'] from chain_settlements s where s.order_id = r.order_id and s.id = $1`,
    [S.sDeadAttempt.id],
  );
}

/** The agent's line for a case the issuer's requirement referred (addendum 3, A). */
const FLOOR = "left — the issuer requires a mediator on this offering — a person decides";

/** What the agent could write anywhere in this world — what "nothing written" compares. */
async function written() {
  const { rows } = await owner.query(
    `select (select count(*) from decisions where tenant_id = $1)::int as decisions,
            (select count(*) from chain_mediation_hands where tenant_id = $1)::int as hands,
            (select count(*) from verdicts where tenant_id = $1)::int as verdicts,
            (select count(*) from chain_jobs where tenant_id = $1)::int as jobs,
            (select count(*) from events where tenant_id = $1)::int as events`,
    [H],
  );
  return rows[0];
}

const caseLines = (stdout) => stdout.split("\n").filter((line) => /^[0-9a-f-]{36} · /.test(line));

describe.runIf(UNDER_GATE)("scripts/agent-decide.mts — the fixture's agent, run by a person (SPEC-0005 R2b, stop 2) — under the gate only", () => {
  beforeAll(() => {
    owner = ownerPool();
  });

  afterAll(async () => {
    try {
      if (prepared) {
        const left = await sweepDeskWorld(owner, W);
        expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
      }
    } finally {
      await owner.end();
    }
  });

  it("USAGE: no slug, two slugs or an unknown flag — exit 2, the usage line, nothing read", { timeout: 60_000 }, () => {
    for (const args of [[], [SLUG, "another"], [SLUG, "--force"]]) {
      const r = agentDecide(...args);
      expect(r.status, `${args.join(" ")}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(2);
      expect(r.stderr).toContain("usage: pnpm agent:decide <operator-slug> [--dry-run]");
    }
  });

  it("AN OPERATOR NOBODY HAS: exit 1, said by its slug", { timeout: 60_000 }, () => {
    const r = agentDecide("r2b-command-nobody");
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(1);
    expect(r.stderr).toContain("no operator r2b-command-nobody");
  });

  it("THE DRY RUN: every line ends `· dry run`, the closing line says nothing was written — and NOTHING is", { timeout: 60_000 }, async () => {
    await ready();
    const before = await written();
    const r = agentDecide(SLUG, "--dry-run");
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0);
    expect(r.elapsedMs, `the script must end when its last line prints (took ${r.elapsedMs} ms)`).toBeLessThan(ENDS_WITHIN_MS);
    const lines = caseLines(r.stdout);
    expect(lines.length, "one line per case").toBeGreaterThan(3);
    for (const line of lines) expect(line, "a dry run's line says so").toMatch(/ · dry run$/);
    expect(lines).toContain(`${S.sReferred.id} · affirmed — the rules allowed at settlement time · dry run`);
    expect(lines.find((line) => line.startsWith(S.sLapsed.id))).toMatch(/ · refused — the rules refused at settlement time \(.+\) · dry run$/);
    expect(lines.find((line) => line.startsWith(S.sHeld.id))).toMatch(/ · left — a person has it \(held by Priya P\. until \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\) · dry run$/);
    expect(lines).toContain(`${S.sDeadAttempt.id} · ${FLOOR} · dry run`);
    const would = lines.filter((line) => / · (affirmed|refused) — /.test(line)).length;
    expect(r.stdout).toContain(`would decide ${would}, would leave ${lines.length - would}, over 1 assets at level 3 — dry run, nothing written`);
    expect(await written(), "a dry run writes nothing").toEqual(before);
  });

  it("THE RUN: one line per case, oldest first — the rules' letter, or left — the agent's rows written, the closing line", { timeout: 60_000 }, async () => {
    await ready();
    const r = agentDecide(SLUG);
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0);
    expect(r.elapsedMs, `the script must end when its last line prints (took ${r.elapsedMs} ms)`).toBeLessThan(ENDS_WITHIN_MS);
    const lines = caseLines(r.stdout);
    expect(lines).toContain(`${S.sReferred.id} · affirmed — the rules allowed at settlement time`);
    expect(lines.find((line) => line.startsWith(S.sLapsed.id))).toMatch(/ · refused — the rules refused at settlement time \(.+\)$/);
    expect(lines.find((line) => line.startsWith(S.sHeld.id))).toMatch(/ · left — a person has it \(held by Priya P\. until .+ UTC\)$/);
    expect(lines).toContain(`${S.sDeadAttempt.id} · ${FLOOR}`);
    for (const line of lines) expect(line).not.toContain("dry run");
    // OLDEST FIRST, by our record's clock.
    const ids = lines.map((line) => line.slice(0, 36));
    const { rows: clock } = await owner.query(`select id from chain_settlements where id = any($1::uuid[]) order by created_at, id`, [ids]);
    expect(ids, "the lines run oldest first").toEqual(clock.map((row) => row.id));
    // THE ROWS ARE THE AGENT'S — for every line that decided, and for no line that left.
    const decidedIds = lines.filter((line) => / · (affirmed|refused) — /.test(line)).map((line) => line.slice(0, 36));
    const { rows: rows } = await owner.query(`select settlement_id, author_kind, agent, seat_id from decisions where settlement_id = any($1::uuid[]) order by settlement_id`, [ids]);
    expect(rows.map((row) => row.settlement_id).sort()).toEqual([...decidedIds].sort());
    for (const row of rows) expect(row).toMatchObject({ author_kind: "agent", agent: "rules-mirror v1", seat_id: null });
    expect(r.stdout).toContain(`decided ${decidedIds.length}, left ${lines.length - decidedIds.length}, over 1 assets at level 3`);
  });

  it("A SECOND RUN decides nothing twice: the decided cases are no longer the agent's to list, the held ones are left again", { timeout: 60_000 }, async () => {
    await ready();
    const before = await written();
    const r = agentDecide(SLUG);
    expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0);
    const lines = caseLines(r.stdout);
    for (const line of lines) expect(line).toMatch(/ · left — /);
    expect(lines.some((line) => line.startsWith(S.sReferred.id)), "a case the agent decided is not listed again").toBe(false);
    expect(r.stdout).toContain(`decided 0, left ${lines.length}, over 1 assets at level 3`);
    expect(await written(), "nothing written twice").toEqual(before);
  });
});
