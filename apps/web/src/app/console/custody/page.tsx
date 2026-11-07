import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { readCustody } from "@/modules/platform";
import { Table, stackedCell } from "@/app/o/_components/table";
import { TonedRow } from "@/app/o/_components/toned";
import { custodyStateOf } from "../_components/custody";
import { consoleAt } from "../_components/console-reads";
import { CountedLinks } from "../_components/counted-links";
import { RegisterCut } from "../_components/register-cut";
import { type CustodyRowView, type KeyCell, custodyView } from "../_components/views";
import { CUSTODY_WORDS, REGISTER_WORDS } from "../_components/words";

/**
 * CUSTODY IN THE CONSOLE (SPEC-0005 R1c, stop 2; console chore 1, stop 5;
 * ruling 3.4; addendum 4, C) — ONE REGISTER OF WHAT THE PLATFORM HOLDS,
 * read-only: the sentence first — how many accounts the platform holds the
 * keys to, how many registered on the chain, how many assets it sits on as
 * their mediator and auditor, how many operators hold anything on chain —
 * then the platform's own key and the paragraph (one seed only the gateway
 * holds; the public key behind a label from `key-of`, run on the host), each
 * led in bold, then one table: Operator · Kind · Holder · Key ·
 * Registered, *not registered* first. A search, five filters with their
 * counts, twenty-five a page with 25 · 50 · 100. Public keys only, short with
 * the whole on hover — no leak. No CSV: the whole key is in no file here.
 *
 * NO LINK INTO `/o/[slug]`: an operator's name opens its page in the console
 * (P-4). A person with no live platform seat reads the one sentence
 * (`console/not-found.tsx`).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const FIELD = "rounded border border-neutral-300 px-2 py-1";

const short = (cell: KeyCell, muted = false): ReactNode => (
  <span title={cell.title} className={`whitespace-nowrap${muted ? " text-neutral-600" : ""}`}>
    {cell.text}
  </span>
);

function registered(row: CustodyRowView): ReactNode {
  if ("clock" in row.registered) return <span key="registered">{stackedCell(row.registered.clock)}</span>;
  if ("amber" in row.registered) return <span key="registered" className="text-amber-800">{row.registered.amber}</span>;
  return row.registered.text;
}

export default async function ConsoleCustodyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const view = custodyView(await readCustody(session.userId), custodyStateOf(await searchParams));

  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight">{CUSTODY_WORDS.title}</h1>
      {/* THREE LINES IN PLAIN ENGLISH (addendum 4, C), each led in bold: the sentence, the key line, the paragraph. */}
      <p className="text-sm">
        <strong>
          <TonedRow row={{ lines: [view.sentence.lead] }} />
        </strong>{" "}
        {view.sentence.rest}
      </p>
      <p className="text-sm">
        <strong>{view.tier0.line}</strong> <code>{view.tier0.label}</code>
        {view.tier0.key ? (
          <>
            {" · "}
            {short(view.tier0.key)}
          </>
        ) : null}
      </p>
      <p className="text-sm text-neutral-600">
        <strong>{view.note.lead}</strong> {view.note.rest}
      </p>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <form method="get" className="flex items-center gap-2">
          {view.search.hidden.map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <input
            type="search"
            name="q"
            defaultValue={view.search.q}
            placeholder={CUSTODY_WORDS.searchPlaceholder}
            aria-label={CUSTODY_WORDS.searchPlaceholder}
            className={`${FIELD} w-64`}
          />
          <button type="submit" className={FIELD}>
            {REGISTER_WORDS.search}
          </button>
        </form>
        <CountedLinks label={REGISTER_WORDS.show} links={view.filters} />
      </div>
      {"empty" in view.table ? (
        <p className="text-neutral-600">{view.table.empty}</p>
      ) : (
        <Table
          cols={CUSTODY_WORDS.columns.map((label) => ({ label }))}
          rows={view.table.rows.map((row) => ({
            key: row.key,
            cells: [
              <a key="operator" href={row.operator.href} className="whitespace-nowrap underline underline-offset-4">
                {row.operator.text}
              </a>,
              row.kind,
              <span key="holder">{stackedCell(row.holder)}</span>,
              <span key="key" className="flex flex-col">
                {short(row.account.key)}
                {short(row.account.label, true)}
              </span>,
              registered(row),
            ],
          }))}
        />
      )}
      <RegisterCut cut={view.cut} />
    </main>
  );
}
