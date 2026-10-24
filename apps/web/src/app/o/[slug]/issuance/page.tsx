import type { Metadata } from "next";
import { permanentRedirect, redirect } from "next/navigation";
import { getSession } from "@/auth";

/**
 * THE ISSUANCE PAGE'S OLD ADDRESS (SPEC-0005 desk chore 4, §0.6): the one
 * long page that held six lists is retired — its entities, assets, offerings,
 * settlements, rulesets and invitations each a page where its noun sits, in
 * the tree under ISSUANCE — so this is a permanent redirect to its first
 * word, the legal entities list (308), kept so a bookmark or an old link
 * still lands. The Inbox's precedent, in shape.
 *
 * AFTER THE SESSION CHECK, AND NOTHING ELSE: with no session there is nobody
 * to send anywhere but sign-in; with one, every slug is sent to its entities
 * list, which decides — the one refusal for a person the list does not admit
 * and for a slug that is nobody's. Deciding nothing here, this route
 * discloses nothing. The segment keeps its sentence (addendum 1 §1.3): a
 * redirect page never calls `notFound()`, and the sentence stays one.
 *
 * Rendered on demand, never indexed, as every desk page.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function IssuancePage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  // The target spelled here, as the Inbox's is: the issuance helpers retired with the page.
  permanentRedirect(`/o/${encodeURIComponent(slug)}/entities`);
}
