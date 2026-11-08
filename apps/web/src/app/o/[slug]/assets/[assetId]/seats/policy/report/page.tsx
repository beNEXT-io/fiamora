import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { type ReportPeriod, ownsOrAdministers, policyOf, policyReport, policyReportFigures, readDeskOperator, resolveAsset } from "@/modules/platform";
import { deskAt, entitiesAt, refusalToNull } from "../../../../../../_components/offering-desk";
import { assetPath, casePath, entitiesPath, entityPath, policyReportCsvPath, policyReportPath, seatsPath } from "../../../../../../_components/operator-form";
import { PageHeader } from "../../../../../../_components/page-header";
import { monthBefore, reportHref, reportQueryOf, thisMonth } from "../../../../../../_components/policy-report";
import { pageOf } from "../../../../../../_components/register";
import { Card } from "../../../../../../_components/shared";
import { Table } from "../../../../../../_components/table";
import { ISSUER_WORDS, POLICY_REPORT_WORDS, SEAT_WORDS, clock, num, periodWords, reportCaseCells, reportGroundWords, reportSentence, spanWords } from "../../../../../../_components/words";

/**
 * *POLICY REPORT* (SPEC-0005 R2a, stop 5; M-8; drawing 5; addendum 1, D) — how the referral policy is working out,
 * derived when the page is read and never stored: the evidence on which a person moves the dial.
 *
 * THE GATE: the session; the desk the slug names; `resolveAsset` — a live seat on this asset or the membership —
 * then the report's own readers, the Settlements tab's three (`policyReport` refuses anyone else: an issuer seat, a
 * plain member). Every refusal the one 404 with the desk's sentence (this route's `not-found.tsx`, F10). Decided
 * outside any `try`.
 *
 * THE PAGE: the crumb for a holder of the operator; the sentence first; the filters as links — *Policy: v3 · v2 · v1 ·
 * every version* and *Period: this month · last month · all* — and the CSV; four cards (referrals by ground; how the
 * referred cases closed, a cleared case a person took among them; time in queue; holds); every case, newest first,
 * cut at the register's size.
 *
 * Rendered on demand, never prerendered: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Parsed, not indexed: the keys this page answers. */
const reportSearchParams = z.object({ version: z.string().optional(), period: z.string().optional(), page: z.string().optional() });

export default async function PolicyReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try` (Framework traps): `notFound()` works by throwing.
  const { slug, assetId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  const asset = await resolveAsset(desk, assetId).catch(refusalToNull);
  if (!asset) notFound();

  const now = new Date();
  const parsed = reportSearchParams.safeParse(await searchParams);
  const current = await policyOf(desk.tenantId, asset.assetId);
  const query = reportQueryOf(parsed.success ? parsed.data : {}, now, current.version);
  // THE REPORT'S READERS: anyone else the one refusal. The viewer named: their own cases are left out (rule 19).
  const report = await policyReport(desk, asset.assetId, session.userId, { version: query.version, period: query.period }, now).catch(refusalToNull);
  if (!report) notFound();

  const operator = await readDeskOperator(desk);
  const holdsOperator = ownsOrAdministers(desk);
  const entity = holdsOperator ? (await entitiesAt(desk)).find((row) => row.id === asset.legalEntityId) : undefined;
  const crumb = entity
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        { text: asset.name, href: assetPath(operator.slug, asset.assetId) },
        { text: SEAT_WORDS.seats, href: seatsPath(operator.slug, asset.assetId) },
      ]
    : undefined;

  const base = policyReportPath(operator.slug, asset.assetId);
  const figures = policyReportFigures(report.cases);
  const chosen = report.version === null ? null : report.versions.find((v) => v.version === report.version);
  const groundVersion = chosen ? { referral: chosen.referral, exponent: report.exponent } : null;
  // EVERY CASE — the referred and the cleared, as the order's file holds them — newest first, a page of them.
  const cut = pageOf(report.cases, query.page);
  const month = query.period.kind === "month" ? query.period : thisMonth(now);
  const periods: readonly ReportPeriod[] = [thisMonth(now), monthBefore(thisMonth(now)), { kind: "all" }];
  const link = "text-neutral-900 underline underline-offset-4";
  const chosenLink = "font-semibold text-neutral-900";

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={POLICY_REPORT_WORDS.title} facts={reportSentence(figures, report.version, report.period)} />
      {report.ownLeftOut ? <p className="text-sm text-neutral-600">{POLICY_REPORT_WORDS.ownLeftOut}</p> : null}

      {/* THE FILTERS, AS LINKS — the chosen one bold, never a link to itself; the CSV of what is read. */}
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-neutral-600">{POLICY_REPORT_WORDS.policy}:</span>
        {[...report.versions.map((v) => v.version), null].map((version) => {
          const words = version === null ? POLICY_REPORT_WORDS.allVersions : `v${version}`;
          return version === report.version ? (
            <span key={String(version)} className={chosenLink}>
              {words}
            </span>
          ) : (
            <a key={String(version)} href={reportHref(base, version, query.period)} className={link}>
              {words}
            </a>
          );
        })}
        <span className="text-neutral-600">· {POLICY_REPORT_WORDS.period}:</span>
        {periods.map((period) => {
          const words = periodWords(period);
          const same = period.kind === query.period.kind && (period.kind === "all" || (query.period.kind === "month" && period.month === query.period.month && period.year === query.period.year));
          return same ? (
            <span key={words} className={chosenLink}>
              {words}
            </span>
          ) : (
            <a key={words} href={reportHref(base, report.version, period)} className={link}>
              {words}
            </a>
          );
        })}
        {/* A MONTH THE ADDRESS NAMED THAT IS NEITHER OF THE TWO OFFERED: said, so the reader knows what is read. */}
        {query.period.kind === "month" && !periods.some((p) => p.kind === "month" && p.month === month.month && p.year === month.year) ? (
          <span className={chosenLink}>{periodWords(query.period)}</span>
        ) : null}
        <span className="text-neutral-600">·</span>
        <a href={reportHref(policyReportCsvPath(operator.slug, asset.assetId), report.version, query.period)} className={link}>
          {POLICY_REPORT_WORDS.csv}
        </a>
      </p>

      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card title={POLICY_REPORT_WORDS.cards.byGround}>
          {figures.byGround.length === 0 ? (
            <p className="text-neutral-600">{POLICY_REPORT_WORDS.noGround}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              {figures.byGround.map((g) => (
                <li key={g.cause}>
                  {reportGroundWords(g.cause, groundVersion)} <span className="font-semibold">{num(g.count)}</span>
                </li>
              ))}
              <li className="text-neutral-600">{POLICY_REPORT_WORDS.byGroundNote}</li>
            </ul>
          )}
        </Card>
        <Card title={POLICY_REPORT_WORDS.cards.closed}>
          <ul className="flex flex-col gap-1 text-sm">
            <li>
              {POLICY_REPORT_WORDS.affirmedByPerson} <span className="font-semibold">{num(figures.closed.affirmed)}</span>
            </li>
            <li>
              {POLICY_REPORT_WORDS.refusedByPerson} <span className="font-semibold">{num(figures.closed.refused)}</span>
            </li>
            <li>
              {POLICY_REPORT_WORDS.decidedByAgent} <span className="font-semibold">{num(figures.closed.byAgent)}</span>
            </li>
            {/* A SETTLEMENT THE CHAIN ENDED with no decision: its own row, drawn only where one stands. */}
            {figures.closed.ended > 0 ? (
              <li>
                {POLICY_REPORT_WORDS.endedOnChain} <span className="font-semibold">{num(figures.closed.ended)}</span>
              </li>
            ) : null}
            <li>
              {POLICY_REPORT_WORDS.stillOpen} <span className="font-semibold">{num(figures.closed.open)}</span>
            </li>
            <li className="text-neutral-600">({POLICY_REPORT_WORDS.closedNote})</li>
          </ul>
        </Card>
        <Card title={POLICY_REPORT_WORDS.cards.queue}>
          {figures.queue === null ? (
            <p className="text-neutral-600">{POLICY_REPORT_WORDS.noneClosed}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm">
              <li>
                {POLICY_REPORT_WORDS.median} <span className="font-semibold">{spanWords(figures.queue.medianMs)}</span>
              </li>
              <li>
                {POLICY_REPORT_WORDS.longest} <span className="font-semibold">{spanWords(figures.queue.longest.ms)}</span>
                {figures.queue.longest.settlementId ? (
                  <>
                    {" — "}
                    <a href={casePath(operator.slug, asset.assetId, figures.queue.longest.settlementId)} className={link}>
                      {figures.queue.longest.settlementId.slice(0, 8)}…
                    </a>
                  </>
                ) : null}
              </li>
              <li>
                {POLICY_REPORT_WORDS.withinADay}{" "}
                <span className="font-semibold">
                  {num(figures.queue.withinADay)} of {num(figures.queue.closed)}
                </span>{" "}
                closed
              </li>
            </ul>
          )}
        </Card>
        <Card title={POLICY_REPORT_WORDS.cards.holds}>
          <ul className="flex flex-col gap-1 text-sm">
            <li>
              {POLICY_REPORT_WORDS.holds} <span className="font-semibold">{num(figures.holds.count)}</span>, {POLICY_REPORT_WORDS.onCases}{" "}
              <span className="font-semibold">{num(figures.holds.cases)}</span> {figures.holds.cases === 1 ? "case" : "cases"}
            </li>
            <li>
              {POLICY_REPORT_WORDS.heldInAll}{" "}
              <span className="font-semibold">{figures.holds.count === 0 ? POLICY_REPORT_WORDS.nothingHeld : spanWords(figures.holds.heldMs)}</span>
            </li>
            <li>
              {POLICY_REPORT_WORDS.expiredUnrenewed} <span className="font-semibold">{num(figures.holds.expiredUnrenewed)}</span>
            </li>
          </ul>
        </Card>
      </div>

      <Card title={POLICY_REPORT_WORDS.cards.cases}>
        {cut.total === 0 ? (
          <p className="text-neutral-600">{POLICY_REPORT_WORDS.noCases}</p>
        ) : (
          <>
            <Table
              cols={POLICY_REPORT_WORDS.columns.map((label, i) => ({ label, width: ["120px", "180px", undefined, "260px", "100px"][i] }))}
              rows={cut.rows.map((c) => {
                const cells = reportCaseCells(c, c.settlementId ? casePath(operator.slug, asset.assetId, c.settlementId) : null, now);
                return { key: c.orderId, cells: [cells.settlement, cells.referred, cells.grounds, cells.closed, cells.inQueue] };
              })}
            />
            {/* THE REGISTER'S CUT, SAID: the cases shown of how many, and the way to the rest. */}
            <p className="text-xs text-neutral-500">
              cases {num(cut.from)}–{num(cut.to)} of {num(cut.total)}
              {cut.earlier !== null ? (
                <>
                  {" · "}
                  <a href={reportHref(base, report.version, query.period, cut.earlier)} className={link}>
                    earlier
                  </a>
                </>
              ) : null}
              {cut.later !== null ? (
                <>
                  {" · "}
                  <a href={reportHref(base, report.version, query.period, cut.later)} className={link}>
                    later
                  </a>
                </>
              ) : null}
            </p>
          </>
        )}
      </Card>
      <p className="text-xs text-neutral-500">read {clock(now)}</p>
    </main>
  );
}
