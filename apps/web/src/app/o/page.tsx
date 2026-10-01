import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { displayNameOf, listStanding } from "@/modules/platform";
import { DeskHeader } from "./_components/desk-header";
import { CHOOSER_WORDS, standingLine } from "./_components/words";

/**
 * The chooser (SPEC-0005 C1b): where a person holds seats, and where they
 * invest — every operator they hold a live seat or a membership at, each a
 * link to its desk with a line of what they hold there; every marketplace
 * they hold a participation on, each a link to the venue. THE VENUE CARD
 * LIVES HERE and not on an operator's desk: a desk is one operator's and
 * shows seats; a participation is the person's relationship with a venue,
 * and Tom's on ABC must not open ABC's desk (C1a's decoy 2).
 *
 * READ FROM THE PERSON'S OWN ROWS and nothing else (`listStanding`): every
 * tenant under its own context, all of them whatever this page then shows,
 * so what is asked of the database is a function of the person and never of
 * the request. A person with nothing in either list is sent to the legacy
 * page, where sign-in would have provisioned them a tenant.
 *
 * PLAIN ANCHORS rather than `next/link`: a chooser is a full navigation to
 * another surface, and a page with no client JavaScript renders as a function
 * in its test with nothing to stand in for.
 *
 * Rendered on demand, never prerendered: it is one person's standing.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ChooserPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const standing = await listStanding(session.userId);
  if (standing.operators.length === 0 && standing.venues.length === 0) redirect("/signed-in");
  const displayName = await displayNameOf(session.userId);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 p-8">
      <DeskHeader title={displayName ?? session.email} person={displayName ? session.email : null} />

      <h2 className="mt-4 text-lg font-semibold tracking-tight">{CHOOSER_WORDS.seats}</h2>
      {standing.operators.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {standing.operators.map((operator) => (
            <li key={operator.tenantId} className="rounded border border-neutral-300 p-3">
              <a href={`/o/${encodeURIComponent(operator.slug)}/desk`} className="underline underline-offset-4">
                {operator.name}
              </a>
              <span className="text-neutral-600"> · {standingLine(operator)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">{CHOOSER_WORDS.none}</p>
      )}

      <h2 className="mt-4 text-lg font-semibold tracking-tight">{CHOOSER_WORDS.invest}</h2>
      {standing.venues.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {standing.venues.map((venue) => (
            <li key={venue.marketplaceId} className="rounded border border-neutral-300 p-3">
              <a href={`/m/${encodeURIComponent(venue.slug)}`} className="underline underline-offset-4">
                {venue.name}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">{CHOOSER_WORDS.none}</p>
      )}
    </main>
  );
}
