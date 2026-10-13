import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { inboxFor, readDeskOperator } from "@/modules/platform";
import { Crumbs } from "../../_components/crumbs";
import { deskAt } from "../../_components/offering-desk";
import { issuanceAt } from "../../_components/operator-form";
import { ASSET_WORDS, INBOX_WORDS, SHELL_WORDS, inboxInvitationLine, inboxRowLine } from "../../_components/words";

/**
 * THE INBOX (SPEC-0005 W3 §2, §4.9; the charter's M-1, across assets):
 * everything awaiting this person at this operator, oldest first across the
 * assets they hold a live mediator seat on — referred and undecided, held or
 * not, a hold expired at the top — each row the Mediate tab's own line with
 * the asset in front, a plain link to its case file where the act is. For the
 * owner or an admin, beneath: the operator's pending seat invitations, each a
 * link to its asset's strip, and the settlements raised by others awaiting
 * the operator's verdict, a link to the issuance page where that act lives.
 * An auditor's Inbox, and a plain member's, say nothing is waiting — nothing
 * ever does (the brief; R3 may add an auditor's list).
 *
 * A READ, NO TABLE: `inboxFor`, under the desk the shell already read
 * (`deskAt`, memoised). The row's count in the shell is `countAwaiting`, a
 * narrow read pinned equal to these rows by test. No standing at the slug:
 * the desk's own sentence, from this segment's `not-found.tsx`.
 *
 * PLAIN ANCHORS, so every hop re-runs the shell (W3 §2). Rendered on demand,
 * never indexed: one person's view of one tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function InboxPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` works by throwing (Framework traps).
  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();

  const [operator, inbox] = await Promise.all([readDeskOperator(desk), inboxFor(desk, session.userId)]);
  const now = new Date();
  const at = `/o/${encodeURIComponent(operator.slug)}`;

  return (
    <main className="flex flex-col gap-4">
      <Crumbs trail={[{ text: ASSET_WORDS.desk, href: `${at}/desk` }, { text: SHELL_WORDS.inbox }]} />

      {inbox.rows.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {inbox.rows.map((row) => (
            <li key={row.settlementId} className="rounded border border-neutral-300 p-3">
              <a href={`${at}/assets/${row.assetId}?tab=mediate&case=${row.settlementId}`} className="underline underline-offset-4">
                {inboxRowLine(row, now)}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">{INBOX_WORDS.nothing}</p>
      )}

      {inbox.invitations !== null ? (
        <>
          <h2 className="mt-4 text-lg font-semibold tracking-tight">{INBOX_WORDS.invitations}</h2>
          {inbox.invitations.length > 0 ? (
            <ul className="flex flex-col gap-2 text-sm">
              {inbox.invitations.map((invitation) => (
                <li key={invitation.invitationId}>
                  <a href={`${at}/assets/${invitation.assetId}`} className="underline underline-offset-4">
                    {inboxInvitationLine(invitation, now)}
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-neutral-600">{ASSET_WORDS.none}</p>
          )}
          <p className="text-sm">
            <a href={issuanceAt(operator.slug)} className="underline underline-offset-4">
              {`${INBOX_WORDS.strangers}: ${inbox.strangers ?? 0}`}
            </a>
          </p>
        </>
      ) : null}
    </main>
  );
}
