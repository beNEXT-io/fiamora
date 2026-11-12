import { type PolicyReportCase, REPORT_YEARS, type ReportPeriod } from "@/modules/platform";
import { csvField, pageNumberOf } from "./register";
import { POLICY_REPORT_WORDS, reportCaseCells, reportQueueMs } from "./words";

/**
 * THE POLICY REPORT'S ADDRESS AND FILE (SPEC-0005 R2a, stop 5 (b), (c)) — framework-free, the page's and the CSV
 * route's one reading of `?version=`, `?period=` and `?page=` (rule 9), the filters' links, and the file: the
 * cases table's five columns, every clock ISO, the grounds `·`-joined.
 */

/** What the report's address asks: a version (null for every one), a period, a page of the cases. */
export interface ReportQuery {
  version: number | null;
  period: ReportPeriod;
  page: number;
}

/** A period that is a month. */
export type ReportMonth = Extract<ReportPeriod, { kind: "month" }>;

/** This month, in UTC — the report's period when the address names none. */
export function thisMonth(now: Date): ReportMonth {
  return { kind: "month", year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}

/** The month before a month. */
export function monthBefore(period: ReportMonth): ReportMonth {
  return period.month === 1 ? { kind: "month", year: period.year - 1, month: 12 } : { kind: "month", year: period.year, month: period.month - 1 };
}

/**
 * `?period=` as a period: `YYYY-MM`, a month in UTC; `all`; anything else — absent, malformed, a thirteenth month, a
 * year before 2000 (R2a's review, 2) — this month. `?version=`: `all` every version; a whole number from 1 that
 * version; anything else the one in force.
 */
export function reportQueryOf(query: { version?: string; period?: string; page?: string }, now: Date, inForce: number): ReportQuery {
  const month = query.period ? /^(\d{4})-(\d{2})$/.exec(query.period) : null;
  const m = month ? Number.parseInt(month[2] ?? "", 10) : 0;
  const y = month ? Number.parseInt(month[1] ?? "", 10) : 0;
  const period: ReportPeriod =
    query.period === "all" ? { kind: "all" } : month && m >= 1 && m <= 12 && y >= REPORT_YEARS.from && y <= REPORT_YEARS.to ? { kind: "month", year: y, month: m } : thisMonth(now);
  const version = query.version === "all" ? null : query.version && /^[1-9]\d{0,5}$/.test(query.version) ? Number.parseInt(query.version, 10) : inForce;
  return { version, period, page: pageNumberOf(query.page) };
}

/** A period as the address carries it: `2026-11`, or `all`. */
export function periodParam(period: ReportPeriod): string {
  return period.kind === "all" ? "all" : `${period.year}-${String(period.month).padStart(2, "0")}`;
}

/** The report's address with a version and a period — the filters' links and the CSV's. */
export function reportHref(base: string, version: number | null, period: ReportPeriod, page = 1): string {
  const params = new URLSearchParams({ version: version === null ? "all" : String(version), period: periodParam(period) });
  if (page > 1) params.set("page", String(page));
  return `${base}?${params.toString()}`;
}

/**
 * THE FILE (stop 5 (c)): the cases table's five columns — the settlement's full id, the clocks ISO, the grounds
 * `·`-joined — newest first, no totals. The time in queue as WHOLE MINUTES under *In queue (min)* (R2b, R2a's walk
 * (iii)) — a number a spreadsheet sums — and empty where the case is in no queue.
 */
export function reportCsvOf(cases: readonly PolicyReportCase[], now: Date): string {
  const iso = (c: PolicyReportCase) => {
    const cells = reportCaseCells(c, null, now);
    const closed = c.closed === null || c.closed.by === "rules" || c.closed.by === "chain" ? cells.closed : `${cells.closed.slice(0, cells.closed.lastIndexOf(" · "))} · ${c.closed.at.toISOString()}`;
    const queued = reportQueueMs(c, now);
    return [c.settlementId ?? POLICY_REPORT_WORDS.notRaised, c.referredAt.toISOString(), cells.grounds, closed, queued === null ? "" : String(Math.floor(queued / 60_000))];
  };
  return [POLICY_REPORT_WORDS.csvColumns.join(","), ...cases.map((c) => iso(c).map(csvField).join(","))].join("\r\n") + "\r\n";
}

/** The file's name: the asset and the period it reads — `riverside-loan-notes-policy-report-2026-11.csv`. */
export function reportCsvFilename(assetName: string, period: ReportPeriod): string {
  const slug = assetName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "asset"}-policy-report-${periodParam(period)}.csv`;
}
