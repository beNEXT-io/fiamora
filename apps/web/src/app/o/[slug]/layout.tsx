import type { ReactNode } from "react";
import { headers } from "next/headers";
import { PATHNAME_HEADER } from "@/app/_lib/pathname-header";
import { getSession } from "@/auth";
import { countAwaiting, displayNameOf, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { DeskHeader } from "../_components/desk-header";
import { deskAt } from "../_components/offering-desk";
import { ShellRow, shellRow } from "../_components/shell-row";

/**
 * THE DESK'S SHELL (SPEC-0005 W3 §4.1): one header — the operator, the
 * person, *Sign out* — and the row beneath it, around every page under
 * `/o/[slug]/`. The pages keep their crumbs and their own `<main>`; the shell
 * draws the `<header>` and the row above it, at the width every desk page
 * sits inside.
 *
 * IT NEVER REFUSES (the order §2; the Builder's Q1). A `notFound()` thrown in
 * a layout is caught by an ancestor's boundary, never by its own segment's —
 * today Next's built-in page — so the layout does not decide. With no
 * session, no standing at the slug, or a slug that is nobody's, it renders
 * its page BARE: nothing of an operator is drawn for a person with no
 * standing there, and the page's own gate answers as it always has, its
 * segment's `not-found.tsx` saying the one sentence. A person WITH standing
 * refused by a role gate (a seat holder on the issuance page) sees the shell
 * and the sentence inside it — nothing leaks that their standing does not
 * already show.
 *
 * ONE READ OF THE DESK PER REQUEST: `deskAt` is memoised in the app (React's
 * `cache`), so the page's own gate costs nothing more. The count is its own
 * narrow read (`countAwaiting`); the current page's word is the request's
 * pathname, which the middleware sets as a header because a layout is given
 * `params` alone.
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

  const [operator, displayName, awaiting, requested] = await Promise.all([
    readDeskOperator(desk),
    displayNameOf(session.userId),
    countAwaiting(desk),
    headers(),
  ]);

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 p-8">
      <DeskHeader title={operator.name} person={displayName ?? session.email} />
      <ShellRow words={shellRow(operator.slug, ownsOrAdministers(desk), awaiting)} current={requested.get(PATHNAME_HEADER)} />
      {children}
    </div>
  );
}
