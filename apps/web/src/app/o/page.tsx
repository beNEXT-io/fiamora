import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readInviteHop } from "@/app/_lib/invite-cookie";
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
 * the request.
 *
 * NOTHING IN EITHER LIST is a page, not a redirect (desk chore 1): one
 * sentence, status 200, so no two pages can send a person to each other. The
 * common case is an invitee whose sign-in finished before their redemption
 * did, or whose redemption was refused — they hold a session and nothing
 * else — so when the hop cookie names a venue, the page offers the way back
 * to it (addendum 1, item 3). The SLUG, never the hop: the token beside it
 * admits its holder to a venue and goes into no markup and no prop. The hop
 * is read only here, so a person with standing never pays for the cookie read.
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
  const displayName = await displayNameOf(session.userId);

  if (standing.operators.length === 0 && standing.venues.length === 0) {
    const venue = (await readInviteHop())?.slug ?? null;
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 p-8">
        <DeskHeader title={displayName ?? session.email} person={displayName ? session.email : null} />
        <p className="mt-4 text-sm text-neutral-600">{CHOOSER_WORDS.nothing}</p>
        {venue ? (
          <a
            href={`/m/${encodeURIComponent(venue)}/invest`}
            className="rounded border border-neutral-300 p-3 text-sm underline underline-offset-4"
          >
            {`${CHOOSER_WORDS.continueTo} /m/${venue}`}
          </a>
        ) : null}
      </main>
    );
  }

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
