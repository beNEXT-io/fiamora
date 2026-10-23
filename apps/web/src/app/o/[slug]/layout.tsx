import type { ReactNode } from "react";
import { headers } from "next/headers";
import { PATHNAME_HEADER } from "@/app/_lib/pathname-header";
import { getSession } from "@/auth";
import { countAwaiting, displayNameOf, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { deskAt, deskCardsAt, standingAt } from "../_components/offering-desk";
import { ShellMenu, shellMenu } from "../_components/shell-menu";
import { profileRole, standingLine } from "../_components/words";

/**
 * THE DESK'S SHELL (SPEC-0005 W3 §4.1; desk chore 3, §1): a side menu down
 * the left — the profile block, *Desk*, the sections — and the page beside it
 * in the working pane, around every page under `/o/[slug]/`. The pages keep
 * their own `<main>`, their own widths and their own heading; the shell draws
 * no `h1` and no `<header>`.
 *
 * IT NEVER REFUSES (W3's order §2; the Builder's Q1). A `notFound()` thrown in
 * a layout is caught by an ancestor's boundary, never by its own segment's —
 * today Next's built-in page — so the layout does not decide. With no
 * session, no standing at the slug, or a slug that is nobody's, it renders
 * its page BARE: nothing of an operator is drawn for a person with no
 * standing there, and the page's own gate answers as it always has, its
 * segment's `not-found.tsx` saying the one sentence. A person WITH standing
 * refused by a role gate (a seat holder on the issuance page) sees the shell
 * and the sentence beside it — nothing leaks that their standing does not
 * already show.
 *
 * ONE READ OF EACH PER REQUEST: `deskAt`, `standingAt` and `deskCardsAt` are
 * memoised in the app (React's `cache`), so the page's own gate and the
 * Desk's cards cost nothing more. The count is its own narrow read
 * (`countAwaiting`); the cards are read only for a person whose menu lists
 * them — not the owner or an admin, whose menu has Issuance instead. The
 * current page is the request's pathname, which the middleware sets as a
 * header because a layout is given `params` alone.
 *
 * Route handlers are wrapped by no layout, so `/o/join`, `/o/join/redeem`,
 * `/o/seat-link`, `/o/invite-link` and the attestation download sit outside
 * the shell by placement, as the chooser at `/o` does.
 */
export default async function DeskShell({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session) return <>{children}</>;

  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk) return <>{children}</>;

  const holdsOperator = ownsOrAdministers(desk);
  const [operator, displayName, awaiting, requested, standing, cards] = await Promise.all([
    readDeskOperator(desk),
    displayNameOf(session.userId),
    countAwaiting(desk),
    headers(),
    standingAt(session.userId),
    holdsOperator ? Promise.resolve([]) : deskCardsAt(desk),
  ]);

  const profile = {
    operator: operator.name,
    name: displayName,
    email: session.email,
    role: profileRole(desk.membership, cards),
    operators: standing.operators.map((other) => ({
      name: other.name,
      href: `/o/${encodeURIComponent(other.slug)}/desk`,
      line: standingLine(other),
      current: other.tenantId === desk.tenantId,
    })),
  };

  return (
    <div className="flex min-h-screen">
      <ShellMenu
        sections={shellMenu(operator.slug, holdsOperator, awaiting, cards)}
        current={requested.get(PATHNAME_HEADER)}
        profile={profile}
      />
      <div className="min-w-0 flex-1 p-8">{children}</div>
    </div>
  );
}
