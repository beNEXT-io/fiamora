import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { readOrderForOperator } from "@/modules/platform";
import { deskAt, offeringAt } from "../../../_components/offering-desk";
import { orderPath } from "../../../_components/operator-form";

/**
 * AN ORDER'S OLD ADDRESS (SPEC-0005 desk chore 4, §2.5): the evidence page
 * moved beneath its asset — `/assets/[assetId]/orders/[orderId]` — so this is
 * a permanent redirect there (308), kept so a bookmark, an old picture or an
 * old link still lands.
 *
 * RESOLVED BEFORE IT REDIRECTS, as the page resolves: the desk the URL names,
 * the order read under it (an id that is not one never reaches the
 * database), its offering read under it too, and the reader admitted to that
 * offering's asset (`offeringAt`). Everyone else meets the one `notFound()`
 * in the segment's sentence, at the same status as before: the redirect
 * discloses nothing the page would not.
 *
 * Rendered on demand, never indexed, as every desk page.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OldOrderAddress({ params }: { params: Promise<{ slug: string; orderId: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // DECIDED OUTSIDE ANY `try`: `notFound()` and `permanentRedirect()` work by throwing (Framework traps).
  const { slug, orderId } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk) notFound();
  if (!z.string().uuid().safeParse(orderId).success) notFound();
  const order = await readOrderForOperator(desk.tenantId, orderId);
  if (!order) notFound();
  const at = await offeringAt(desk, order.offeringId);
  if (!at) notFound();
  permanentRedirect(orderPath(at.operator.slug, at.offering.assetId, orderId));
}
