import type { Metadata } from "next";
import { permanentRedirect, redirect } from "next/navigation";
import { getSession } from "@/auth";

/**
 * THE INBOX'S OLD ADDRESS (SPEC-0005 W3 §2; desk chore 3, §6): the Desk
 * absorbed the Inbox — its queue is *Awaiting you* on `/o/[slug]/desk` — so
 * this is a permanent redirect there (308), kept so a bookmark or an old link
 * still lands.
 *
 * AFTER THE SESSION CHECK, AND NOTHING ELSE: with no session there is nobody
 * to send anywhere but sign-in; with one, every slug is sent to its Desk,
 * which decides — the one refusal for a person with no standing and for a
 * slug that is nobody's. Deciding nothing here, this route discloses nothing.
 *
 * Rendered on demand, never indexed, as every desk page.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function InboxPage({ params }: { params: Promise<{ slug: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  permanentRedirect(`/o/${encodeURIComponent(slug)}/desk`);
}
