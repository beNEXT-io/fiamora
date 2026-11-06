import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { OPERATOR_LINK_ROUTE, readOperatorLink } from "@/app/_lib/operator-link-cookie";
import { listOperatorInvitations } from "@/modules/platform";
import { Table, stackedCell } from "@/app/o/_components/table";
import { TonedRow } from "@/app/o/_components/toned";
import { consoleAt } from "../_components/console-reads";
import { RegisterCut } from "../_components/register-cut";
import { invitationsStateOf, invitationsView } from "../_components/views";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, CONSOLE_WORDS, INVITATIONS_WORDS, REGISTER_WORDS, consoleMessageOf, invitationMaskLine } from "../_components/words";

/**
 * THE OPERATOR INVITATIONS (SPEC-0005 R1c, stop 4; console chore 1, stop 7;
 * ruling 3.5) — ONE REGISTER: a count line, the State filter with its counts,
 * one table — Operator (name over slug; the accepted one's name its console
 * page) · Owner · Issued (clock over who) · State (stacked: the time left or
 * the clock, and beneath it who or when it expires) · the act — pending first,
 * then newest issued first, twenty-five a page. *Invite an operator* above it.
 *
 * THE LINK'S MASK (rule 19): after *Create the invitation*, *the link, for
 * ⟨address⟩ — shown once* and a plain anchor to `/console/operator-link`, the
 * route that shows it once and clears the cookie. This page reads the
 * cookie's invitation id alone, never its token: the token is in no markup,
 * no prop and no payload here. THE WITHDRAWN BANNER NAMES THE OPERATOR, from
 * the row this request read.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";
const STATUS = "rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800";

export default async function ConsoleInvitationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const query = await searchParams;
  const message = consoleMessageOf(query.msg);
  const held = await readOperatorLink();
  const view = invitationsView(await listOperatorInvitations(session.userId), held?.invitationId ?? null, OPERATOR_LINK_ROUTE, invitationsStateOf(query), new Date());

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{INVITATIONS_WORDS.title}</h1>
        <a href={CONSOLE_PATHS.inviteOperator} className="rounded border border-neutral-900 px-3 py-1 text-sm">
          {CONSOLE_WORDS.inviteOperator}
        </a>
      </div>
      {message ? (
        <p role="status" className={STATUS}>
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      {view.banner ? (
        <p role="status" className={STATUS}>
          {view.banner}
        </p>
      ) : null}
      {view.mask ? (
        <p className="text-sm">
          {invitationMaskLine(view.mask.owner)}{" "}
          <a href={view.mask.href} className={LINK}>
            {INVITATIONS_WORDS.showLink}
          </a>
        </p>
      ) : null}
      <p className="text-sm text-neutral-600">
        <TonedRow row={{ lines: [view.count] }} />
      </p>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
        <span>{REGISTER_WORDS.show}</span>
        {view.filters.map((filter) => (
          <span key={filter.href} className="whitespace-nowrap">
            <a href={filter.href} aria-current={filter.current ? "page" : undefined} className={`${LINK}${filter.current ? " font-semibold" : ""}`}>
              {filter.text}
            </a>{" "}
            <span className="tabular-nums">{filter.count}</span>
          </span>
        ))}
      </p>
      {"empty" in view.table ? (
        <p className="text-neutral-600">{view.table.empty}</p>
      ) : (
        <Table
          cols={INVITATIONS_WORDS.columns.map((label) => ({ label }))}
          rows={view.table.rows.map((row) => ({
            key: row.key,
            cells: [
              <span key="operator" className="flex flex-col">
                {typeof row.operator.name === "string" ? (
                  <span>{row.operator.name}</span>
                ) : (
                  <a href={row.operator.name.href} className="underline underline-offset-4">
                    {row.operator.name.text}
                  </a>
                )}
                <span className="text-neutral-600">{row.operator.slug}</span>
              </span>,
              row.owner,
              <span key="issued">{stackedCell(row.issued)}</span>,
              <span key="state">{stackedCell(row.state)}</span>,
              row.act === null ? "" : { text: row.act.text, href: row.act.href },
            ],
          }))}
        />
      )}
      <RegisterCut cut={view.cut} />
    </main>
  );
}
