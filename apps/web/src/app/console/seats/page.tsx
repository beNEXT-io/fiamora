import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listPlatformSeats } from "@/modules/platform";
import { queryValue } from "@/app/o/_components/register";
import { Table, stackedCell } from "@/app/o/_components/table";
import { consoleAt } from "../_components/console-reads";
import { type SeatRowView, seatsView } from "../_components/views";
import { CONSOLE_MESSAGES, SEATS_WORDS, consoleMessageOf } from "../_components/words";

/**
 * THE PLATFORM SEATS (SPEC-0005 R1c, stop 3; console chore 1, stop 6; ruling
 * 3.5) — four columns of two lines: the person; the grant, its clock over who
 * and why; the revocation the same, or *live*; the act. A count line above;
 * the live seats in the first table, the FORMER SEATS in a second under their
 * own heading. *Grant a seat* above it; *Revoke* on every live seat but the
 * reader's own, which no page revokes. THE BANNER NAMES THE PERSON — read from
 * the row this request read, never from the address — and a refusal's
 * sentence, where one came back, above it all.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";
const STATUS = "rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800";

const rowsOf = (rows: readonly SeatRowView[]) =>
  rows.map((row) => ({
    key: row.key,
    cells: [
      row.person,
      <span key="granted">{stackedCell(row.granted)}</span>,
      "live" in row.revoked ? row.revoked.live : <span key="revoked">{stackedCell(row.revoked)}</span>,
      row.act === null ? "" : "muted" in row.act ? { muted: row.act.muted } : { text: row.act.text, href: row.act.href },
    ] as ReactNode[],
  }));

export default async function ConsoleSeatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const query = await searchParams;
  const message = consoleMessageOf(query.msg);
  const view = seatsView(await listPlatformSeats(session.userId), { granted: queryValue(query.granted) ?? null, revoked: queryValue(query.revoked) ?? null });
  const cols = SEATS_WORDS.columns.map((label) => ({ label }));

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{SEATS_WORDS.title}</h1>
      {view.banner ? (
        <p role="status" className={STATUS}>
          {view.banner}
        </p>
      ) : null}
      {message ? (
        <p role="status" className={STATUS}>
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <p>
        <a href={view.grant.href} className={LINK}>
          {view.grant.text}
        </a>
      </p>
      <p className="text-sm text-neutral-600">{view.count}</p>
      {"empty" in view.live ? <p className="text-neutral-600">{view.live.empty}</p> : <Table cols={cols} rows={rowsOf(view.live.rows)} />}
      {view.former ? (
        <section aria-label={view.former.title} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{view.former.title}</h2>
          <Table cols={cols} rows={rowsOf(view.former.rows)} />
        </section>
      ) : null}
    </main>
  );
}
