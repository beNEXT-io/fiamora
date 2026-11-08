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
import { type PolicyReportCase, type ReferralRecord, policyReport, policyReportFigures, resolveDesk } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { cardOf, tableOf } from "@/test/markup";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { reportCsvOf, reportQueryOf } from "../_components/policy-report";
import { POLICY_REPORT_WORDS, reportSentence, spanWords } from "../_components/words";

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
      referred: { all: 3, affirmed: 1, refused: 1, byAgent: 0, open: 1 },
      closed: { affirmed: 2, refused: 1, byAgent: 0, open: 1 },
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
    expect(reportSentence(policyReportFigures([]), null, { kind: "all" })).toBe("No subscriptions under every version in all.");
    expect(reportSentence(policyReportFigures([PLAN[3] as PolicyReportCase]), 1, { kind: "month", year: 2026, month: 10 })).toBe(
      "1 subscription under policy v1 in October 2026: 1 cleared by the rules, none referred to a person · no holds.",
    );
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
    for (const [version, period] of [["0", "2026-13"], ["v2", "2026-1"], ["-1", "November"]]) {
      expect(reportQueryOf({ version, period }, now, 3), `${version} ${period}`).toEqual({ version: 3, period: november, page: 1 });
    }
  });

  it("the file: the five columns, the clocks ISO, the grounds ·-joined — a field with a comma quoted (RFC 4180)", () => {
    const [header, row, end] = reportCsvOf([PLAN[0] as PolicyReportCase], new Date(T + 48 * HOUR)).split("\r\n");
    expect(header).toBe("Settlement,Referred,Grounds,Closed,In queue");
    expect(row).toBe(`${PLAN[0]?.settlementId},2026-11-05T10:00:00.000Z,"first-time counterparty · above 25,000 units",affirmed by Priya D. · 2026-11-05T12:00:00.000Z,2 h`);
    expect(end).toBe("");
    // A CLEARED CASE NOBODY TOOK: the engine's, in no queue — then the rules', once its affirmation landed.
    const engines = reportCsvOf([PLAN[4] as PolicyReportCase], new Date(T + 48 * HOUR)).split("\r\n")[1];
    expect(engines).toBe(`${PLAN[4]?.settlementId},2026-11-05T10:00:00.000Z,none of the grounds held,cleared — the engine affirms it,—`);
    expect(reportCsvOf([PLAN[3] as PolicyReportCase], new Date(T)).split("\r\n")[1]).toMatch(/,cleared by the rules,—$/);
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
    policyReport(await resolveDesk(V.people[person].id, slug), B, { version, period });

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

      const orders = async (version: number | null, period: typeof thisMonth | typeof lastMonth | { kind: "all" }) => (await read("ivy", version, period)).cases.map((c) => c.orderId).sort();
      expect(await orders(2, { kind: "all" })).toEqual([...moved].sort());
      const v1 = await orders(1, { kind: "all" });
      expect(v1.length).toBe(before.length - 2);
      expect(v1.some((order) => moved.includes(order)), "v1 holds neither moved case").toBe(false);
      expect(await orders(2, lastMonth), "the last millisecond of last month is last month's").toEqual([D.orders.oAffirmed.id]);
      expect(await orders(2, thisMonth), "and not this month's").toEqual([D.orders.oRefused.id]);
      expect((await orders(null, thisMonth)).length, "every version this month: all but the one").toBe(before.length - 1);
      // THE CASE RECORDS ITS VERSION'S GROUNDS — v2's, as the row says.
      const affirmed = (await read("ivy", 2, lastMonth)).cases[0];
      expect(affirmed?.record).toMatchObject({ version: 2, setting: "grounds", grounds: ["first-time"] });
      expect(affirmed?.closed).toMatchObject({ by: "person", act: "affirm", name: "Priya P." });
    } finally {
      await owner.query(`update referrals set grounds = '{}', policy_asset_id = null, policy_version = null where order_id = any($1::uuid[])`, [moved]);
      for (const row of before) await owner.query(`update referrals set created_at = $2 where order_id = $1`, [row.order_id, row.created_at]);
      await owner.query(`delete from asset_policies where tenant_id = $1 and asset_id = $2 and version = 2`, [H, B]);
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
    expect(header).toBe("Settlement,Referred,Grounds,Closed,In queue");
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
