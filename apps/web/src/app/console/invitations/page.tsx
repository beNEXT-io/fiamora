import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { OPERATOR_LINK_ROUTE, readOperatorLink } from "@/app/_lib/operator-link-cookie";
import { listOperatorInvitations } from "@/modules/platform";
import { Table } from "@/app/o/_components/table";
import { consoleAt } from "../_components/console-reads";
import { invitationsView } from "../_components/views";
import { CONSOLE_MESSAGES, CONSOLE_PATHS, CONSOLE_WORDS, INVITATIONS_WORDS, consoleMessageOf } from "../_components/words";

/**
 * THE OPERATOR INVITATIONS (SPEC-0005 R1c, stop 4) — every one, by its state:
 * pending, with *Withdraw*; accepted, the operator it became a link to its
 * page in the console; withdrawn; expired. *Invite an operator* above it.
 *
 * THE LINK'S MASK (rule 19): after *Create the invitation*, *the link, for
 * ⟨address⟩ — shown once* and a plain anchor to `/console/operator-link`, the
 * route that shows it once and clears the cookie. This page reads the
 * cookie's invitation id alone, never its token: the token is in no markup,
 * no prop and no payload here.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

const LINK = "text-neutral-900 underline underline-offset-4";

export default async function ConsoleInvitationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!(await consoleAt(session.userId))) notFound();
  const message = consoleMessageOf((await searchParams).msg);
  const held = await readOperatorLink();
  const view = invitationsView(await listOperatorInvitations(session.userId), held?.invitationId ?? null, OPERATOR_LINK_ROUTE);

  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{INVITATIONS_WORDS.title}</h1>
        <a href={CONSOLE_PATHS.inviteOperator} className="rounded border border-neutral-900 px-3 py-1 text-sm">
          {CONSOLE_WORDS.inviteOperator}
        </a>
      </div>
      {message ? (
        <p role="status" className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          {CONSOLE_MESSAGES[message]}
        </p>
      ) : null}
      {view.mask ? (
        <p className="text-sm">
          {INVITATIONS_WORDS.mask} {view.mask.owner} {INVITATIONS_WORDS.maskTail}{" "}
          <a href={view.mask.href} className={LINK}>
            {INVITATIONS_WORDS.showLink}
          </a>
        </p>
      ) : null}
      {view.groups.map((group) => (
        <section key={group.key} aria-label={group.title} className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">{group.title}</h2>
          {"empty" in group.rows ? (
            <p className="text-sm text-neutral-600">{group.rows.empty}</p>
          ) : (
            <Table
              cols={[...INVITATIONS_WORDS.columns, ""].map((label) => ({ label }))}
              rows={group.rows.map((row) => ({
                key: row.key,
                cells: [row.operator, row.slug, row.owner, row.issued, row.state, row.act === null ? "" : { text: row.act.text, href: row.act.href }],
              }))}
            />
          )}
        </section>
      ))}
    </main>
  );
}
