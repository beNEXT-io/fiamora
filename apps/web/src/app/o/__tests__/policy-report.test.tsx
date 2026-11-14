/**
 * SPEC-0005 R2a — THE POLICY REPORT (the order's stop 5; M-8; drawing 5; addendum 1, D; the reading's F10, F11).
 *
 * THE FIGURES, PURE: on cases built here — referred and cleared, a person's affirm and refuse, a cleared case a person
 * took, the rules' and the engine's not yet, a hold that lapsed and one in force — each figure as the plan says, the
 * sentence in its forms (none, one, a cleared case taken apart), the spans in two units, the address read, the file's
 * header and a row whose grounds carry a comma.
 *
 * THE READ AND THE PAGE, UNDER THE GATE: W1's desk world, read through `policyReport` and rendered — the gate (the
 * Settlements tab's three readers; an issuer seat, a stranger and a seat elsewhere the one 404; the file 401 and 404);
 * the read against the rows as the database counts them, by its own SQL; two versions and two months, a case at the
 * last millisecond of the last month; the page's sentence, filters, cards, cases and file; the Audit tab's line for
 * its readers and never the issuer seat. Every row a test moves is put back in its `finally`.
 *
 * This file's own namespace (rule 27): ids and key bytes `a2a0f001-…`, slugs `r2a-report-…`, addresses
 * `…@r2a-report.invalid`, chain codes `R2AREP…`, names `R2a Report …`.
 */
import type { Pool } from "pg";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { type PolicyReportCase, type ReferralRecord, holdStanding, policyReport, policyReportFigures, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { cardOf, tableOf } from "@/test/markup";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { reportCsvOf, reportQueryOf } from "../_components/policy-report";
import { POLICY_REPORT_WORDS, reportCaseCells, reportGroundWords, reportSentence, spanWords } from "../_components/words";

const who = vi.hoisted(() => ({ userId: null as string | null, email: "" }));

vi.mock("@/auth", () => ({
  getSession: async () =>
    who.userId === null ? null : { userId: who.userId, subject: "policy-report", email: who.email, issuer: "urn:fiamora:test", absoluteExpiry: 0, issuedAt: 0 },
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));

import ReportPage from "../[slug]/assets/[assetId]/seats/policy/report/page";
import { GET as reportCsv } from "../[slug]/assets/[assetId]/seats/policy/report.csv/route";
import AssetPage from "../[slug]/assets/[assetId]/page";

const HOUR = 3_600_000;
const T = Date.parse("2026-11-05T10:00:00.000Z");
const record = (over: Partial<ReferralRecord> = {}): ReferralRecord => ({ setting: "grounds", grounds: ["first-time"], version: 3, threshold: 25_000n, sample: null, exponent: 0, ...over });
const aCase = (n: string, over: Partial<PolicyReportCase> = {}): PolicyReportCase => ({
  orderId: `a2a0f001-0000-4000-8000-0000000000${n}`,
  settlementId: `a2a0f001-0001-4000-8000-0000000000${n}`,
  referredAt: new Date(T),
  outcome: "referred",
  record: record(),
  closed: null,
  taken: false,
  holds: [],
  ...over,
});
const person = (act: "affirm" | "refuse", afterHours: number) => ({ by: "person" as const, act, name: "Priya D.", at: new Date(T + afterHours * HOUR) });

/** The plan: six cases, each figure counted by hand below. */
const PLAN: PolicyReportCase[] = [
  aCase("01", { record: record({ grounds: ["first-time", "threshold"] }), closed: person("affirm", 2), taken: true }),
  aCase("02", { record: record({ grounds: ["threshold"] }), closed: person("refuse", 30), taken: true, holds: [{ by: "Priya D.", from: new Date(T), heldMs: 4 * HOUR, inForce: false, expiredUnrenewed: true }] }),
  aCase("03", { holds: [{ by: "Rae R.", from: new Date(T), heldMs: HOUR, inForce: true, expiredUnrenewed: false }], taken: true }),
  aCase("04", { outcome: "cleared", record: record({ grounds: [] }), closed: { by: "rules" } }),
  aCase("05", { outcome: "cleared", record: record({ grounds: [] }) }),
  aCase("06", { outcome: "cleared", record: record({ grounds: [] }), closed: person("affirm", 1), taken: true }),
];

describe("R2a — the policy report's figures, sentence and file, pure (stop 5)", () => {
  it("each figure as the plan counts it — the cleared taken apart, every case a person had in how they closed (addendum 1, D)", () => {
    expect(policyReportFigures(PLAN)).toEqual({
      subscriptions: 6,
      cleared: { all: 3, byRules: 2, taken: 1 },
      referred: { all: 3, affirmed: 1, refused: 1, byAgent: 0, ended: 0, open: 1 },
      closed: { affirmed: 2, refused: 1, byAgent: 0, ended: 0, open: 1 },
      byGround: [
        { cause: "first-time", count: 2 },
        { cause: "threshold", count: 2 },
      ],
      // 1 h, 2 h and 30 h closed: the median the middle; the longest case 02's; two within a day.
      queue: { medianMs: 2 * HOUR, longest: { ms: 30 * HOUR, settlementId: PLAN[1]?.settlementId }, withinADay: 2, closed: 3 },
      holds: { count: 2, cases: 2, heldMs: 5 * HOUR, expiredUnrenewed: 1 },
    });
    // AN EVEN COUNT: the two middles' mean, floored.
    expect(policyReportFigures([PLAN[0] as PolicyReportCase, PLAN[5] as PolicyReportCase]).queue?.medianMs).toBe(1.5 * HOUR);
    // NONE CLOSED: no time in queue to say.
    expect(policyReportFigures([PLAN[2] as PolicyReportCase]).queue).toBeNull();
  });

  it("the sentence first — the plan's, then the forms for none, one, nothing taken and nothing referred", () => {
    expect(reportSentence(policyReportFigures(PLAN), 3, { kind: "month", year: 2026, month: 11 })).toBe(
      "6 subscriptions under policy v3 in November 2026: 3 cleared — 2 by the rules, 1 taken by a person, 3 referred to a person — 1 affirmed, 1 refused, 1 still open · median time in queue 2 h, the longest 1 d 6 h · 2 holds, 5 h held in all.",
    );
    // R2b (R2a's walk (ii)): THE ALL-TIME PERIOD — *over every month*, never *in all*.
    expect(reportSentence(policyReportFigures([]), null, { kind: "all" })).toBe("No subscriptions under every version over every month.");
    expect(reportSentence(policyReportFigures([PLAN[3] as PolicyReportCase]), 1, { kind: "month", year: 2026, month: 10 })).toBe(
      "1 subscription under policy v1 in October 2026: 1 cleared by the rules, none referred to a person · no holds.",
    );
  });

  it("a referred case the chain ended with no decision — rejected by a party — is neither still open nor decided: its own count, its words, no clock to a decision (R2a's review, 3)", () => {
    const ended = aCase("07", { closed: { by: "chain", state: "rejected" } });
    const figures = policyReportFigures([...PLAN, ended]);
    expect(figures.referred).toEqual({ all: 4, affirmed: 1, refused: 1, byAgent: 0, ended: 1, open: 1 });
    expect(figures.closed).toEqual({ affirmed: 2, refused: 1, byAgent: 0, ended: 1, open: 1 });
    expect(figures.queue?.closed, "no decision's clock: not in the time in queue").toBe(3);
    expect(reportSentence(figures, 3, { kind: "month", year: 2026, month: 11 })).toContain("4 referred to a person — 1 affirmed, 1 refused, 1 ended on the chain, no decision, 1 still open");
    // NO DECISION'S CLOCK: in no queue — the file's minutes field empty (R2b, R2a's walk (iii)).
    expect(reportCsvOf([ended], new Date(T + 48 * HOUR)).split("\r\n")[1]).toBe(`${ended.settlementId},2026-11-05T10:00:00.000Z,first-time counterparty,no decision — rejected on the chain,`);
  });

  it("a case the issuer's floor referred under a version of conditions (addendum 2, A): the offering's requirement on the card in its own words, though the version's grounds do not hold it — and a case with the floor and a condition counted once under each", () => {
    const v2 = { referral: { setting: "grounds" as const, grounds: ["first-time", "threshold"] as const, threshold: 50n, sample: null }, exponent: 0 };
    const atV2 = (grounds: PolicyReportCase["record"]["grounds"]) => record({ version: 2, grounds: [...grounds], threshold: 50n });
    const floor = aCase("08", { record: atV2(["offering"]) });
    const both = aCase("09", { record: atV2(["offering", "threshold"]) });
    const above = aCase("10", { record: atV2(["threshold"]) });
    const figures = policyReportFigures([floor, both, above]);
    expect(figures.byGround).toEqual([
      { cause: "offering", count: 2 },
      { cause: "threshold", count: 2 },
    ]);
    expect(figures.referred).toEqual({ all: 3, affirmed: 0, refused: 0, byAgent: 0, ended: 0, open: 3 });
    expect(reportGroundWords("offering", v2), "not among v2's own grounds").toBe("the offering requires a mediator");
    expect(reportGroundWords("threshold", v2)).toBe("above 50 units");
    expect(reportSentence(figures, 2, { kind: "all" })).toBe("3 subscriptions under policy v2 over every month: 0 cleared by the rules, 3 referred to a person — 3 still open · no holds.");
    expect(reportCsvOf([both], new Date(T)).split("\r\n")[1]?.split(",")[2]).toBe("the offering requires a mediator · above 50 units");
  });

  it("a hold as it stands, the one derivation (R2a's review, 6) — renewed, ended by the decision inside its window, in force, expired — each with the instant its span ended", () => {
    const hold = { createdAt: new Date(T), expiresAt: new Date(T + 2 * HOUR) };
    const at = (hours: number) => new Date(T + hours * HOUR);
    expect(holdStanding(hold, { createdAt: at(1) }, null, at(5)), "a later hold before it ran out").toEqual({ status: "renewed", end: at(1) });
    expect(holdStanding(hold, { createdAt: at(3) }, null, at(5)), "a later hold after it ran out renews nothing").toEqual({ status: "expired", end: at(2) });
    expect(holdStanding(hold, undefined, at(0.5), at(5)), "the decision inside its window").toEqual({ status: "ended", end: at(0.5) });
    expect(holdStanding(hold, undefined, at(2.5), at(5)), "a decision after it ran out ends nothing").toEqual({ status: "expired", end: at(2) });
    expect(holdStanding(hold, undefined, null, at(1.5)), "standing: its span to now").toEqual({ status: "in force", end: at(1.5) });
    expect(holdStanding(hold, undefined, null, at(2)), "at its expiry exactly: expired").toEqual({ status: "expired", end: at(2) });
  });

  it("a span in two units — under a minute, minutes, hours and minutes, days and hours", () => {
    expect([30_000, 35 * 60_000, 102 * 60_000, 120 * 60_000, 52 * HOUR, 48 * HOUR].map(spanWords)).toEqual(["under a minute", "35 m", "1 h 42 m", "2 h", "2 d 4 h", "2 d"]);
  });

  it("the address read: a month, all, a version, every version — anything else this month and the version in force", () => {
    const now = new Date("2026-11-08T16:00:00.000Z");
    const november = { kind: "month", year: 2026, month: 11 };
    expect(reportQueryOf({}, now, 3)).toEqual({ version: 3, period: november, page: 1 });
    expect(reportQueryOf({ version: "2", period: "2026-10", page: "3" }, now, 3)).toEqual({ version: 2, period: { kind: "month", year: 2026, month: 10 }, page: 3 });
    expect(reportQueryOf({ version: "all", period: "all" }, now, 3)).toEqual({ version: null, period: { kind: "all" }, page: 1 });
    // A YEAR OUTSIDE THE READ'S BOUNDS (R2a's review, 2): this month, never the read's fault.
    for (const [version, period] of [["0", "2026-13"], ["v2", "2026-1"], ["-1", "November"], ["3", "1999-12"], ["3", "0000-01"]]) {
      expect(reportQueryOf({ version, period }, now, 3), `${version} ${period}`).toEqual({ version: 3, period: november, page: 1 });
    }
  });

  it("the file: the five columns, the clocks ISO, the grounds ·-joined — a field with a comma quoted (RFC 4180) — and the time in queue in WHOLE MINUTES (R2b)", () => {
    const [header, row, end] = reportCsvOf([PLAN[0] as PolicyReportCase], new Date(T + 48 * HOUR)).split("\r\n");
    // R2b (R2a's walk (iii)): the file's own header, the last column a number of whole minutes — the page keeps *2 h*.
    expect(header).toBe("Settlement,Referred,Grounds,Closed,In queue (min)");
    expect(row).toBe(`${PLAN[0]?.settlementId},2026-11-05T10:00:00.000Z,"first-time counterparty · above 25,000 units",affirmed by Priya D. · 2026-11-05T12:00:00.000Z,120`);
    expect(end).toBe("");
    // A CLEARED CASE NOBODY TOOK: the engine's, in no queue — then the rules', once its affirmation landed: empty.
    const engines = reportCsvOf([PLAN[4] as PolicyReportCase], new Date(T + 48 * HOUR)).split("\r\n")[1];
    expect(engines).toBe(`${PLAN[4]?.settlementId},2026-11-05T10:00:00.000Z,none of the conditions held,cleared — the engine affirms it,`);
    expect(reportCsvOf([PLAN[3] as PolicyReportCase], new Date(T)).split("\r\n")[1]).toMatch(/,cleared by the rules,$/);
    // THE PAGE'S CELL IS UNCHANGED — two units, *2 h* — and the minutes floor what is not whole (rule 20: 89 s is 1).
    expect(reportCaseCells(PLAN[0] as PolicyReportCase, null, new Date(T + 48 * HOUR)).inQueue).toBe("2 h");
    const odd = aCase("09", { closed: { by: "person", act: "affirm", name: "Priya D.", at: new Date(T + 89_000) } });
    expect(reportCsvOf([odd], new Date(T + 48 * HOUR)).split("\r\n")[1]).toMatch(/,1$/);
  });

  it("R2b: THE AGENT'S CASE ON THE REPORT — counted under *decided by an agent*, its Closed cell and file row naming the agent from the row", () => {
    const agents = aCase("0a", { closed: { by: "agent", act: "refuse", agent: "rules-mirror v1", at: new Date(T + 30 * 60_000) } });
    const figures = policyReportFigures([agents]);
    expect(figures.referred).toMatchObject({ all: 1, byAgent: 1, affirmed: 0, refused: 0 });
    expect(reportCaseCells(agents, null, new Date(T + 48 * HOUR)).closed).toBe("refused by the agent rules-mirror v1 · 5 Nov 2026, 10:30 UTC");
    expect(reportCsvOf([agents], new Date(T + 48 * HOUR)).split("\r\n")[1]).toBe(
      `${agents.settlementId},2026-11-05T10:00:00.000Z,first-time counterparty,refused by the agent rules-mirror v1 · 2026-11-05T10:30:00.000Z,30`,
    );
    // WHERE AN AGENT DECIDED, *referred* stands alone (R2b's addendum 3, B; the review's N4) — not every case went to a person.
    expect(reportSentence(figures, 3, { kind: "all" })).toBe(
      "1 subscription under policy v3 over every month: 0 cleared by the rules, 1 referred — 1 decided by an agent · median time in queue 30 m, the longest 30 m · no holds.",
    );
    // AND *referred to a person* WHEREVER NO AGENT DECIDED — the same open case beside it, the agent's case taken away
    // (rule 20: the pair one fact apart).
    const open = aCase("0b", {});
    expect(reportSentence(policyReportFigures([agents, open]), 3, { kind: "all" })).toContain(": 0 cleared by the rules, 2 referred — 1 decided by an agent, 1 still open");
    expect(reportSentence(policyReportFigures([open]), 3, { kind: "all" })).toContain(": 0 cleared by the rules, 1 referred to a person — 1 still open");
  });
});

/**
 * W1'S DESK, UNDER THE GATE (the plant of on-chain ids refuses anywhere else): asset B — Martin its issuer seat
 * alone, Priya its mediator and auditor, Tom and Rae mediators, Ivy its auditor; Kai mediates A and nothing here.
 */
const V = mediationWorld({ prefix: "a2a0f001", slug: "r2a-report", domain: "r2a-report.invalid", code: "R2AREP", name: "R2a Report" }, Date.now() - 10 * HOUR);
const D = V.desk;

describe.runIf(UNDER_GATE)("the policy report on W1's desk — the gate, the read against the rows, the filters, the page, its file and its links (stop 5) — under the gate only", () => {
  let owner: Pool;
  let held: HeldCursor | undefined;
  const B = V.assets.b.id;
  const H = V.tenants.halford.id;
  const slug = V.tenants.halford.slug;
  const base = `/o/${slug}/assets/${B}/seats/policy/report`;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, V, { onChainIds: true });
    await plantDeskWorld(owner, V);
    held = await holdCursor({ interpreter: { block: 8_400_000n, at: new Date(Date.now() - 150 * 60_000) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, V);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this world leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  const as = (person: keyof typeof V.people | null) => {
    who.userId = person === null ? null : V.people[person].id;
    who.email = person === null ? "" : V.people[person].email;
  };
  async function page(person: keyof typeof V.people | null, query: Record<string, string> = {}): Promise<string> {
    as(person);
    return renderToStaticMarkup(await ReportPage({ params: Promise.resolve({ slug, assetId: B }), searchParams: Promise.resolve(query) }));
  }
  async function refused(person: keyof typeof V.people | null): Promise<string> {
    try {
      await page(person);
      return "rendered";
    } catch (cause) {
      return cause instanceof Error ? cause.message : String(cause);
    }
  }
  async function file(person: keyof typeof V.people | null, query = "version=all&period=all"): Promise<Response> {
    as(person);
    return reportCsv(new Request(`http://localhost${base}.csv?${query}`), { params: Promise.resolve({ slug, assetId: B }) });
  }
  const read = async (person: keyof typeof V.people, version: number | null, period: { kind: "all" } | { kind: "month"; year: number; month: number }) =>
    policyReport(await resolveDesk(V.people[person].id, slug), B, V.people[person].id, { version, period });

  it("the gate — the three readers read it; an issuer seat, a stranger and a seat elsewhere are the one 404; nobody the sign-in page; the file 401, 404 and 200", async () => {
    expect(await refused("priya"), "the mediator seat").toBe("rendered");
    expect(await refused("ivy"), "the auditor seat").toBe("rendered");
    expect(await refused(null)).toBe("NEXT_REDIRECT /sign-in");
    for (const [person, why] of [["martin", "B's issuer seat, and no membership"], ["ade", "a stranger to Halford"], ["kai", "a seat on A, none on B"]] as const) {
      expect(await refused(person), why).toBe("NEXT_NOT_FOUND");
    }
    expect((await file(null)).status).toBe(401);
    expect((await file("martin")).status, "the issuer seat").toBe(404);
    const ok = await file("ivy");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  });

  it("the read, against the rows as the database counts them — every referral of B's offerings, by outcome; the person's decisions by act; the holds on their settlements", async () => {
    const figures = policyReportFigures((await read("priya", null, { kind: "all" })).cases);
    const { rows: outcomes } = await owner.query<{ outcome: string; n: number }>(
      `select r.outcome, count(*)::int as n from referrals r join offerings o on o.id = r.offering_id where r.tenant_id = $1 and o.asset_id = $2 group by r.outcome`,
      [H, B],
    );
    const counted = Object.fromEntries(outcomes.map((row) => [row.outcome, row.n]));
    expect(figures.cleared.all).toBe(counted.cleared ?? 0);
    expect(figures.referred.all).toBe(counted.referred ?? 0);
    expect(figures.subscriptions).toBe((counted.cleared ?? 0) + (counted.referred ?? 0));
    expect(figures.subscriptions, "the world plants cases on B").toBeGreaterThan(5);
    const { rows: acts } = await owner.query<{ act: string; n: number }>(
      `select d.act, count(*)::int as n from decisions d join chain_settlements s on s.id = d.settlement_id
         join referrals r on r.order_id = s.order_id join offerings o on o.id = r.offering_id
        where d.tenant_id = $1 and o.asset_id = $2 and d.author_kind = 'person' group by d.act`,
      [H, B],
    );
    const byAct = Object.fromEntries(acts.map((row) => [row.act, row.n]));
    expect(figures.closed.affirmed).toBe(byAct.affirm ?? 0);
    expect(figures.closed.refused).toBe(byAct.refuse ?? 0);
    expect(figures.closed.affirmed, "the world decides some").toBeGreaterThan(0);
    const { rows: holdRows } = await owner.query<{ n: number }>(
      `select count(*)::int as n from holds h join chain_settlements s on s.id = h.settlement_id
         join referrals r on r.order_id = s.order_id join offerings o on o.id = r.offering_id
        where h.tenant_id = $1 and o.asset_id = $2`,
      [H, B],
    );
    expect(figures.holds.count).toBe(holdRows[0]?.n);
    expect(figures.holds.expiredUnrenewed, "the world's expired hold").toBeGreaterThan(0);
  });

  it("two versions and two months: v2 reads its own cases and v1 the rest (a row from before R2a counts under v1); last month holds the case at its last millisecond, this month does not", async () => {
    const now = new Date();
    const thisMonth = { kind: "month" as const, year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
    const lastMonthEnd = new Date(Date.UTC(thisMonth.year, thisMonth.month - 1, 1) - 1);
    const lastMonth = { kind: "month" as const, year: lastMonthEnd.getUTCFullYear(), month: lastMonthEnd.getUTCMonth() + 1 };
    const moved = [D.orders.oAffirmed.id, D.orders.oRefused.id];
    const { rows: before } = await owner.query<{ order_id: string; created_at: Date }>(
      `select r.order_id, r.created_at from referrals r join offerings o on o.id = r.offering_id where r.tenant_id = $1 and o.asset_id = $2`,
      [H, B],
    );
    await owner.query(
      `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, reason, created_at)
       values ($1, $2, 2, 'permit', 'grounds', array['first-time']::text[], 'an R2a report test''s version', now() - interval '40 days')`,
      [H, B],
    );
    try {
      // EVERY CASE ON B THIS MONTH — a minute into it — but the two moved to v2, one of them at last month's last millisecond.
      await owner.query(
        `update referrals r set created_at = $3::timestamptz from offerings o where o.id = r.offering_id and r.tenant_id = $1 and o.asset_id = $2`,
        [H, B, new Date(Date.UTC(thisMonth.year, thisMonth.month - 1, 1) + 60_000).toISOString()],
      );
      await owner.query(`update referrals set grounds = array['first-time']::text[], policy_asset_id = $2, policy_version = 2 where order_id = any($1::uuid[])`, [moved, B]);
      await owner.query(`update referrals set created_at = $2::timestamptz where order_id = $1`, [D.orders.oAffirmed.id, lastMonthEnd.toISOString()]);

      const orders = async (version: number | null, period: typeof thisMonth | typeof lastMonth | { kind: "all" }) => (await read("priya", version, period)).cases.map((c) => c.orderId).sort();
      expect(await orders(2, { kind: "all" })).toEqual([...moved].sort());
      const v1 = await orders(1, { kind: "all" });
      expect(v1.length).toBe(before.length - 2);
      expect(v1.some((order) => moved.includes(order)), "v1 holds neither moved case").toBe(false);
      expect(await orders(2, lastMonth), "the last millisecond of last month is last month's").toEqual([D.orders.oAffirmed.id]);
      expect(await orders(2, thisMonth), "and not this month's").toEqual([D.orders.oRefused.id]);
      expect((await orders(null, thisMonth)).length, "every version this month: all but the one").toBe(before.length - 1);
      // THE CASE RECORDS ITS VERSION'S GROUNDS — v2's, as the row says.
      const affirmed = (await read("priya", 2, lastMonth)).cases[0];
      expect(affirmed?.record).toMatchObject({ version: 2, setting: "grounds", grounds: ["first-time"] });
      expect(affirmed?.closed).toMatchObject({ by: "person", act: "affirm", name: "Priya P." });
    } finally {
      await owner.query(`update referrals set grounds = '{}', policy_asset_id = null, policy_version = null where order_id = any($1::uuid[])`, [moved]);
      for (const row of before) await owner.query(`update referrals set created_at = $2 where order_id = $1`, [row.order_id, row.created_at]);
      await owner.query(`delete from asset_policies where tenant_id = $1 and asset_id = $2 and version = 2`, [H, B]);
    }
  });

  it("as Tom — a mediator on B who is the investor behind cases there (I-6; rule 19): none of his own cases in the read, its figures, the page or the file, and the page says so; Priya, no party, reads every case and no such line", async () => {
    const { rows: his } = await owner.query<{ order_id: string; settlement_id: string | null }>(
      `select o.id as order_id, s.id as settlement_id
         from orders o join participations p on p.id = o.participation_id
         join referrals r on r.order_id = o.id join offerings f on f.id = r.offering_id
         left join chain_settlements s on s.order_id = o.id
        where o.tenant_id = $1 and f.asset_id = $2 and p.user_id = $3`,
      [H, B, V.people.tom.id],
    );
    expect(his.length, "Tom is the investor behind cases on B").toBeGreaterThan(1);
    const asTom = await read("tom", null, { kind: "all" });
    const asPriya = await read("priya", null, { kind: "all" });
    expect(asPriya.ownLeftOut, "Priya is no party").toBe(false);
    expect(asTom.ownLeftOut).toBe(true);
    expect(asTom.cases.filter((c) => his.some((h) => h.order_id === c.orderId)), "none of his own in the read").toEqual([]);
    expect(asTom.cases.length, "and every other case").toBe(asPriya.cases.length - his.length);
    // THE PAGE AND THE FILE: a NEGATIVE sweep — no settlement of his, by its full id (the href and the file carry it).
    const html = await page("tom", { version: "all", period: "all" });
    const text = await (await file("tom")).text();
    const settled = his.flatMap((h) => (h.settlement_id ? [h.settlement_id] : []));
    expect(settled.length, "his cases became settlements").toBeGreaterThan(0);
    for (const id of settled) {
      expect(html, `the page names his settlement ${id}`).not.toContain(id);
      expect(text, `the file names his settlement ${id}`).not.toContain(id);
    }
    expect(html).toContain(POLICY_REPORT_WORDS.ownLeftOut);
    expect(await page("priya", { version: "all", period: "all" }), "no such line for one who is no party").not.toContain(POLICY_REPORT_WORDS.ownLeftOut);
  });

  it("the holds, case by case, against the clocks planted (R2a's review, 6): one in force to now, one expired after its three hours, one the decision ended after thirty minutes", async () => {
    const decidedAt = D.decisions.sAffirmed.decidedAt;
    const { rows: seat } = await owner.query<{ id: string }>(`select id from seats where tenant_id = $1 and asset_id = $2 and user_id = $3 and role = 'mediator' and revoked_at is null`, [
      H,
      B,
      V.people.priya.id,
    ]);
    const ended = "a2a0f001-0014-4000-8000-0000000000e1";
    await owner.query(
      `insert into holds (id, tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
       values ($1, $2, $3, $4, $5, 'HOLD_AWAITING_DOCUMENTS', 'an R2a report test''s hold', $6, $7)`,
      [ended, H, D.settlements.sAffirmed.id, seat[0]?.id, V.people.priya.id, new Date(decidedAt.getTime() + HOUR), new Date(decidedAt.getTime() - 30 * 60_000)],
    );
    try {
      const now = new Date();
      const report = await policyReport(await resolveDesk(V.people.priya.id, slug), B, V.people.priya.id, { version: null, period: { kind: "all" } }, now);
      const holdsOf = (settlementId: string) => report.cases.find((c) => c.settlementId === settlementId)?.holds;
      expect(holdsOf(D.settlements.sHeld.id)).toEqual([{ by: "Priya P.", from: D.holds.live.createdAt, heldMs: now.getTime() - D.holds.live.createdAt.getTime(), inForce: true, expiredUnrenewed: false }]);
      expect(holdsOf(D.settlements.sHoldExpired.id)).toEqual([{ by: "Priya P.", from: D.holds.expired.createdAt, heldMs: 3 * HOUR, inForce: false, expiredUnrenewed: true }]);
      expect(holdsOf(D.settlements.sAffirmed.id), "ended by the decision inside its window").toEqual([
        { by: "Priya P.", from: new Date(decidedAt.getTime() - 30 * 60_000), heldMs: 30 * 60_000, inForce: false, expiredUnrenewed: false },
      ]);
    } finally {
      await owner.query(`delete from holds where id = $1`, [ended]);
    }
  });

  it("a referred case whose settlement the chain rejected with no decision (R2a's review, 3): closed by the chain — not still open — and its words on the page; a cleared case nobody took stays the engine's when its settlement settles", async () => {
    const lapsed = D.settlements.sLapsed.id;
    const cleared = D.settlements.sCleared.id;
    const { rows: was } = await owner.query<{ id: string; domain_state: string }>(`select id, domain_state from chain_settlements where id = any($1::uuid[])`, [[lapsed, cleared]]);
    expect(was.map((row) => row.domain_state), "both pending, undecided, before").toEqual(["pending", "pending"]);
    const before = policyReportFigures((await read("priya", null, { kind: "all" })).cases);
    expect(before.cleared.byRules, "the cleared case is nobody's").toBeGreaterThan(0);
    await owner.query(`update chain_settlements set domain_state = 'rejected' where id = $1`, [lapsed]);
    await owner.query(`update chain_settlements set domain_state = 'settled' where id = $1`, [cleared]);
    try {
      const report = await read("priya", null, { kind: "all" });
      expect(report.cases.find((c) => c.settlementId === lapsed)?.closed).toEqual({ by: "chain", state: "rejected" });
      // THE ENGINE'S, NOT THE CHAIN'S: no person had it, and its landing is not planted — it stays as it read.
      expect(report.cases.find((c) => c.settlementId === cleared)?.closed, "a cleared case nobody took").toBeNull();
      const after = policyReportFigures(report.cases);
      expect(after.referred.open, "one fewer still open").toBe(before.referred.open - 1);
      expect(after.referred.ended).toBe(1);
      expect(after.closed.ended, "the cleared one is no case a person had").toBe(1);
      expect(await page("priya", { version: "all", period: "all" })).toContain(`${POLICY_REPORT_WORDS.noDecision} rejected ${POLICY_REPORT_WORDS.onTheChain}`);
    } finally {
      await owner.query(`update chain_settlements set domain_state = 'pending' where id = any($1::uuid[])`, [[lapsed, cleared]]);
    }
  });

  it("the page: the sentence first, the filters as links, the four cards, the cases a person had with their link — and the file's header and the affirmed case's row", async () => {
    const html = await page("priya", { version: "all", period: "all" });
    const figures = policyReportFigures((await read("priya", null, { kind: "all" })).cases);
    expect(html).toContain(reportSentence(figures, null, { kind: "all" }).replaceAll("'", "&#x27;"));
    expect(html).toMatch(new RegExp(`href="${base}\\?version=1&amp;period=all"`));
    expect(html).toContain(`href="${base}.csv?version=all&amp;period=all"`);
    for (const title of Object.values(POLICY_REPORT_WORDS.cards)) expect(cardOf(html, title), title).not.toBe("");
    const cases = tableOf(cardOf(html, POLICY_REPORT_WORDS.cards.cases));
    expect(cases?.heads).toEqual([...POLICY_REPORT_WORDS.columns]);
    expect(cases?.rows.length, "every case — the referred and the cleared").toBe(figures.subscriptions);
    expect(html).toContain(`/o/${slug}/assets/${B}/cases/${D.settlements.sAffirmed.id}`);

    const text = await (await file("priya")).text();
    const [header, ...rows] = text.trimEnd().split("\r\n");
    expect(header).toBe("Settlement,Referred,Grounds,Closed,In queue (min)");
    expect(rows.length).toBe(figures.subscriptions);
    expect(rows.find((row) => row.startsWith(D.settlements.sAffirmed.id))).toMatch(/,affirmed by Priya P\. · \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z,/);
  });

  it("the Audit tab's line to the report, for its readers — the auditor — and never for the issuer seat, whose page offers the report nowhere (F10)", async () => {
    const audit = async (person: keyof typeof V.people) => {
      as(person);
      return renderToStaticMarkup(await AssetPage({ params: Promise.resolve({ slug, assetId: B }), searchParams: Promise.resolve({ tab: "audit" }) }));
    };
    const line = `${POLICY_REPORT_WORDS.auditLine} <a href="${base}"`;
    expect(await audit("ivy"), "the auditor").toContain(line);
    // THE ISSUER SEAT: the Audit tab a ghost to it, and the report offered nowhere on its page.
    expect(await audit("martin"), "the issuer seat is offered no report").not.toContain(base);
  });
});
