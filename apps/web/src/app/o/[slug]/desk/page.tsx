import type { Metadata } from "next";
import { Fragment } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { deskSentence, listDeskCards, readDeskOperator } from "@/modules/platform";
import { deskAt } from "../../_components/offering-desk";
import { DESK_SENTENCE, cardLine } from "../../_components/words";

/**
 * An operator's desk (SPEC-0005 C1a the list, C1b the cards): one card per
 * asset the person holds a seat on in THIS operator — its name, its issuer of
 * record, its instrument and supply, whether it is on the chain yet, and the
 * person's seats on it as pills — under the charter's sentence. The header
 * and the row above it are the SHELL's (`../layout.tsx`, W3). A card's title is a link to the asset's page
 * (`/o/[slug]/assets/[assetId]`, C1c), and nothing else on a card is a link;
 * queues, cases and counts are C2's.
 *
 * THE ROUTE NAMES THE TENANT. `/o/[slug]/…` sits beside the marketplace's
 * `/m/[slug]/…` — `o` for operator, ADR-0012's word — and a person with desks
 * at several operators moves between them by URL, or from the chooser at
 * `/o`. The session proves the person, `resolveDesk` proves a seat or a
 * membership at the operator the slug names, and only then does anything
 * read under `withTenant` — the one way a desk binds its tenant (the legacy
 * resolver and its first-membership pick were removed in desk chore 1).
 *
 * THE OPERATOR'S TWO LINKS lived after the cards from desk chore 1 to W3,
 * which moved them up into the shell's row — *Issuance · Marketplaces* after
 * *Desk · Inbox*, for the owner or an admin — where every page under the
 * slug carries them (the order §4.1).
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
  // seats — the cards, and the operator's slug for their links.
  const [operator, cards] = await Promise.all([readDeskOperator(desk), listDeskCards(desk)]);
  const sentence = deskSentence(desk);

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <p className="text-sm text-neutral-600">{DESK_SENTENCE}</p>
      {cards.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {cards.map((card) => (
            <li key={card.assetId} className="rounded border border-neutral-300 p-4">
              <h2 className="text-lg font-semibold tracking-tight">
                <a
                  href={`/o/${encodeURIComponent(operator.slug)}/assets/${card.assetId}`}
                  className="underline underline-offset-4"
                >
                  {card.name}
                </a>
              </h2>
              <p className="text-sm text-neutral-600">{cardLine(card)}</p>
              <p className="mt-2 text-xs">
                {card.roles.map((role, index) => (
                  <Fragment key={role}>
                    {index > 0 ? " · " : null}
                    <span className="rounded-full border border-neutral-300 px-2 py-1">{role}</span>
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
