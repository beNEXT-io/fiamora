import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { deskAt, offeringAt } from "../../../_components/offering-desk";
import { offeringPath } from "../../../_components/operator-form";

/**
 * AN OFFERING'S OLD ADDRESS (SPEC-0005 desk chore 4, §2.5): the page moved
 * beneath its asset — `/assets/[assetId]/offerings/[offeringId]` — so this is
 * a permanent redirect there (308), kept so a bookmark, an old picture or an
 * old link still lands.
 *
 * RESOLVED BEFORE IT REDIRECTS — the hole the order forbids is a redirect
 * before the gate. The desk the URL names, the offering read under it, and
 * the reader admitted to it exactly as the page admits (`offeringAt`): only
 * then is the asset's id known, and only to a reader the page would show it
 * to. Everyone else — another operator's, nobody's, not an id, a seat the page
 * refuses — meets the one `notFound()` in the segment's sentence, at the same
 * status as before: a redirect discloses nothing the page would not.
 *
 * Rendered on demand, never indexed, as every desk page.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OldOfferingAddress({ params }: { params: Promise<{ slug: string; offeringId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` and `permanentRedirect()` work by throwing (Framework traps).
  const { slug, offeringId } = await params;
  const desk = await deskAt(session.userId, slug);
  const at = desk ? await offeringAt(desk, offeringId) : null;
  if (!at) notFound();
  permanentRedirect(offeringPath(at.operator.slug, at.offering.assetId, offeringId));
}
