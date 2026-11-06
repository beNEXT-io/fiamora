import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listPlatformSeats } from "@/modules/platform";
import { Table } from "@/app/o/_components/table";
import { consoleAt } from "../_components/console-reads";
import { seatsView } from "../_components/views";
import { CONSOLE_MESSAGES, SEATS_WORDS, consoleMessageOf } from "../_components/words";

/**
 * THE PLATFORM SEATS (SPEC-0005 R1c, stop 3; the brief's 2.1, 2.3): every
 * seat, live and revoked — its person, who granted it and when, the reason;
 * who revoked it, when, why — live first, newest first. *Grant a seat* above
 * it; *Revoke* on every live seat but the reader's own, which no page
 * revokes. An act's banner, where one came back, above it all.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";

export default async function ConsoleSeatsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const message = consoleMessageOf((await searchParams).msg);
  const view = seatsView(await listPlatformSeats(session.userId));

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{SEATS_WORDS.title}</h1>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      <p>
        <a href={view.grant.href} className={LINK}>
          {view.grant.text}
        </a>
      </p>
      {"empty" in view.table ? (
        <p className="text-neutral-600">{view.table.empty}</p>
      ) : (
        <Table
          cols={SEATS_WORDS.columns.map((label) => ({ label }))}
          rows={view.table.rows.map((row) => ({
            key: row.key,
            cells: [...row.cells, row.act === null ? "" : "muted" in row.act ? { muted: row.act.muted } : { text: row.act.text, href: row.act.href }],
          }))}
        />
      )}
    </main>
  );
}
