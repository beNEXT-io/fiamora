import type { Metadata } from "next";
import { Fragment } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { awaitingInOrder, deskSentence, inboxFor, readDeskGateway, readDeskOperator } from "@/modules/platform";
import { deskAt, deskCardsAt } from "../../_components/offering-desk";
import { casePath } from "../../_components/operator-form";
import { PageHeader } from "../../_components/page-header";
import { Pill } from "../../_components/pill";
import { cardClass } from "../../_components/shared";
import { Toned } from "../../_components/toned";
import {
  ASSET_WORDS,
  DESK_SENTENCE,
  DESK_WORDS,
  INBOX_WORDS,
  SHELL_WORDS,
  cardLine,
  gatewayFindings,
  gatewayLine,
  inboxInvitationLine,
  inboxRowLine,
} from "../../_components/words";

/**
 * An operator's desk (SPEC-0005 C1a the list, C1b the cards; desk chore 3 the
 * Inbox absorbed): the page's head — *Desk*, the charter's sentence beneath —
 * then what awaits the person, then their seats. The menu beside it is the
 * SHELL's (`../layout.tsx`).
 *
 * AWAITING YOU (desk chore 3, §6; the Inbox of W3 §2, §4.9, moved here, not
 * reworded; desk chore 8c, §0.6): ONE LIST of everything awaiting this person
 * at this operator — the cases on the assets they hold a live mediator seat
 * on, referred and undecided, held or not; and, for the owner or an admin, the
 * settlements raised by others awaiting the operator's verdict — in the
 * queue's order across both kinds (`awaitingInOrder`: a hold expired at the
 * top, then oldest first), each row a plain link to its case's page, where
 * the act is: a mediator's case the Settlements tab's own line with the asset
 * in front, a stranger's `⟨asset⟩ · raised by others · awaiting your verdict ·
 * age ⟨age⟩`. For the owner or an admin, beneath: the operator's pending seat
 * invitations, each a link to its asset. The count line and its link to the
 * entities list are retired (desk chore 8c). An auditor and a plain member read
 * that nothing is waiting — nothing ever does (R3 may add an auditor's list).
 * The heading's count is the list's rows, only above zero; the menu's *Desk ·
 * n* is `countAwaiting`, a narrow read pinned equal to the mediator's rows and
 * the strangers by test (addendum 1, A2). `/inbox` is a permanent redirect
 * here.
 *
 * YOUR SEATS, BY ASSET: one card per asset the person holds a seat on in THIS
 * operator — its name, its issuer of record, its instrument and supply,
 * whether it is on the chain yet, and the person's seats on it as pills. A
 * card's title is a link to the asset's page (`/o/[slug]/assets/[assetId]`,
 * C1c), and nothing else on a card is a link. The cards are the shell's own
 * read (`deskCardsAt`, memoised): the menu's YOUR ASSETS lists the same.
 *
 * THE ROUTE NAMES THE TENANT. `/o/[slug]/…` sits beside the marketplace's
 * `/m/[slug]/…` — `o` for operator, ADR-0012's word — and a person with desks
 * at several operators moves between them by URL, from the profile block, or
 * from the chooser at `/o`. The session proves the person, `resolveDesk`
 * proves a seat or a membership at the operator the slug names, and only then
 * does anything read under `withTenant` — the one way a desk binds its tenant.
 *
 * NO BODY LINK TO A MENU PAGE: Issuance and Marketplaces are the menu's words
 * (W3 moved them up from after the cards; desk chore 3 down into the side
 * menu). A stranger's row links its case, an act-link, not wayfinding.
 *
 * ONE ANSWER FOR EVERY REFUSAL. An operator the person holds nothing in and an
 * operator that does not exist are the same 404 with the same sentence
 * (`not-found.tsx`), so this route cannot be used to learn which slugs exist.
 *
 * THE WORDS ARE FINISHED ON THE SERVER (`_components/words.ts`): what crosses
 * to the markup is the reader's line, built from the module's facts here.
 *
 * Rendered on demand, never prerendered: it is one person's view of one
 * tenant's data.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function DeskPage({ params }: { params: Promise<{ slug: string }> }) {
  // BEFORE ANY LOOKUP, and the same for every slug: with no session there is
  // nobody to refuse, so nothing about the slug is decided or disclosed.
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;

  // DECIDED OUTSIDE ANY `try`. `notFound()` works by throwing, as `redirect()`
  // does: raised inside a block that catches, it would be rewritten into
  // whatever that block reports (CLAUDE.md, Framework traps). THE READER IS
  // THE SHELL'S OWN (`deskAt`, memoised per request): the layout has already
  // asked, so this costs nothing in a render (W3 §4.1).
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();

  // Everything on the page is read under the desk's tenant, by the resolver's
  // seats — the queue, the cards, and the operator's slug for their links.
  const [operator, cards, inbox, gateway] = await Promise.all([
    readDeskOperator(desk),
    deskCardsAt(desk),
    inboxFor(desk, session.userId),
    readDeskGateway(desk),
  ]);
  const sentence = deskSentence(desk);
  const now = new Date();
  // THE GATEWAY'S ONE LINE (chain chore 3, ruling 9.1; addendum 1, D): for the owner or an admin where the operator
  // has something on chain — null for anyone else — and nothing at all in the normal state (§2a rule 7).
  const needsPerson = gateway === null ? null : gatewayLine(gatewayFindings(gateway, now));
  const at = `/o/${encodeURIComponent(operator.slug)}`;
  // THE ONE LIST (desk chore 8c, §0.6): the mediator's cases and the strangers, in the queue's order across both.
  const listed = awaitingInOrder(inbox);
  const awaiting = listed.length;

  return (
    <main className="flex flex-col gap-4">
      <PageHeader title={SHELL_WORDS.desk} facts={DESK_SENTENCE} />

      {needsPerson !== null ? (
        <p className="text-sm">
          <Toned line={{ text: needsPerson, tone: "amber" }} />
        </p>
      ) : null}

      <h2 className="mt-2 text-lg font-semibold tracking-tight">
        {awaiting > 0 ? `${DESK_WORDS.awaiting} · ${awaiting}` : DESK_WORDS.awaiting}
      </h2>
      {listed.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {listed.map((row) => (
            <li key={row.settlementId} className="rounded border border-neutral-300 p-3">
              {/* THE CASE, A PAGE OF ITS OWN (desk chore 8a, §3.2; the reading's C1) — `?case=` is retired from the asset page;
                  a stranger's row too, where the operator's Refuse stands (desk chore 8c). */}
              <a href={casePath(operator.slug, row.assetId, row.settlementId)} className="underline underline-offset-4">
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
        </>
      ) : null}

      <h2 className="mt-4 text-lg font-semibold tracking-tight">{DESK_WORDS.seats}</h2>
      {cards.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {cards.map((card) => (
            // A CARD AT THE ONE MEASURE (desk chore 7, §3.5): the Desk's asset cards are the desk's cards.
            <li key={card.assetId} className={cardClass}>
              <h2 className="text-lg font-semibold tracking-tight">
                <a href={`${at}/assets/${card.assetId}`} className="underline underline-offset-4">
                  {card.name}
                </a>
              </h2>
              <p className="text-sm text-neutral-600">{cardLine(card)}</p>
              <p className="mt-2 text-xs">
                {card.roles.map((role, index) => (
                  <Fragment key={role}>
                    {index > 0 ? " · " : null}
                    <Pill word={role} />
                  </Fragment>
                ))}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {sentence ? <p className="text-sm">{sentence}</p> : null}
    </main>
  );
}
