import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { listOperators, pendingOperatorInvitations } from "@/modules/platform";
import { StatusLine } from "@/app/o/_components/shared";
import { Table, type TableColumn, stackedCell } from "@/app/o/_components/table";
import { consoleAt } from "../_components/console-reads";
import { operatorsStateOf } from "../_components/operators";
import { operatorsView } from "../_components/views";
import { CONSOLE_PATHS, CONSOLE_WORDS, REGISTER_WORDS, pendingInvitationsLine } from "../_components/words";

/**
 * THE CONSOLE'S OPERATORS, AS A REGISTER (SPEC-0005 R1b, stop 4; addendum 1,
 * J, L, M; the charter's P-1, P-3, P-4) — the Holders tab's machinery, reused:
 * a search by name, slug or owner; the filters *all · with people · with
 * assets · without an owner*, each with its count over the whole register;
 * newest first by default, every heading a link that sorts; a hundred a page,
 * the cut said; the register as a CSV with the full facts. Eight columns —
 * Operator (the name, its page in the console; the slug beneath), Owner (*no
 * owner* in amber where none), Created (the clock, who beneath it), Assets, On
 * chain, Marketplaces, People, Jobs — figures right-aligned, zeros greyed.
 *
 * NO ROW OPENS A DESK: an operator's name opens its page IN THE CONSOLE,
 * read-only — the console reads an operator, it never enters one (P-4).
 *
 * AFTER A CREATE, `?created=<slug>` names the operator just created, and the
 * banner says its owner's address — read from the row this request read,
 * never from the query: a slug nobody created says nothing.
 *
 * Reading controls on a reading page — a GET form and links, no script —
 * not acts, so rule 2 does not move them to a page of their own.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";
const FIELD = "rounded border border-neutral-300 px-2 py-1";
const BUTTON = "rounded border border-neutral-300 px-2 py-1";

export default async function ConsoleOperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();

  const [rows, query, pending] = await Promise.all([listOperators(session.userId), searchParams, pendingOperatorInvitations(session.userId)]);
  const view = operatorsView(rows, operatorsStateOf(query), typeof query.created === "string" ? query.created : null);
  const columns: TableColumn[] = view.heads.map((head, i) => ({ label: head, ...(i >= 3 ? { numeric: true } : {}) }));

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{CONSOLE_WORDS.operators}</h1>
        <span className="flex items-center gap-3">
          <a href={CONSOLE_PATHS.newOperator} className="rounded bg-neutral-900 px-3 py-1 text-sm text-white">
            {CONSOLE_WORDS.newOperator}
          </a>
          {/* R1c (stop 4): the console's second way to make an operator, beside the first. */}
          <a href={CONSOLE_PATHS.inviteOperator} className="rounded border border-neutral-900 px-3 py-1 text-sm">
            {CONSOLE_WORDS.inviteOperator}
          </a>
        </span>
      </div>
      {/* R1c (stop 4): the pending invitations, counted in the request — the way to them. */}
      {pending > 0 ? (
        <p className="text-sm">
          <a href={CONSOLE_PATHS.invitations} className={LINK}>
            {pendingInvitationsLine(pending)}
          </a>
        </p>
      ) : null}
      {view.banner ? <StatusLine>{view.banner}</StatusLine> : null}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <form method="get" className="flex items-center gap-2">
          {view.search.hidden.map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <input
            type="search"
            name="q"
            defaultValue={view.search.q}
            placeholder={REGISTER_WORDS.searchPlaceholder}
            aria-label={REGISTER_WORDS.searchPlaceholder}
            className={`${FIELD} w-64`}
          />
          <button type="submit" className={BUTTON}>
            {REGISTER_WORDS.search}
          </button>
        </form>
        <p className="flex flex-wrap items-center gap-3 text-neutral-600">
          <span>{REGISTER_WORDS.show}</span>
          {view.filters.map((filter) => (
            <a key={filter.show} href={filter.href} aria-current={filter.current ? "page" : undefined} className={`${LINK}${filter.current ? " font-semibold" : ""}`}>
              {filter.text}
            </a>
          ))}
        </p>
      </div>
      {"empty" in view.table ? (
        <p className="text-neutral-600">{view.table.empty}</p>
      ) : (
        <Table
          cols={columns}
          rows={view.table.rows.map((row) => ({
            key: row.key,
            cells: [
              <span key="operator" className="flex flex-col">
                <a href={row.href} className="underline underline-offset-4">
                  {row.name}
                </a>
                <span className="text-neutral-600">{row.slug}</span>
              </span>,
              row.owners.length === 0 ? (
                <span key="owner" className="text-amber-800">
                  {REGISTER_WORDS.noOwner}
                </span>
              ) : (
                <span key="owner" className="flex flex-col">
                  {row.owners.map((owner) => (
                    <span key={owner}>{owner}</span>
                  ))}
                </span>
              ),
              stackedCell(row.created),
              ...row.figures,
            ],
          }))}
        />
      )}
      <p className="flex flex-wrap justify-between gap-3 text-sm text-neutral-600">
        <span>{view.foot}</span>
        <a href={view.csvHref} className={LINK}>
          {REGISTER_WORDS.csv}
        </a>
      </p>
      {view.cut !== null ? (
        <p className="flex gap-3 text-sm text-neutral-600">
          <span>{view.cut.line}</span>
          {view.cut.earlier ? (
            <a href={view.cut.earlier} className={LINK}>
              {REGISTER_WORDS.earlier}
            </a>
          ) : null}
          {view.cut.later ? (
            <a href={view.cut.later} className={LINK}>
              {REGISTER_WORDS.later}
            </a>
          ) : null}
        </p>
      ) : null}
    </main>
  );
}
