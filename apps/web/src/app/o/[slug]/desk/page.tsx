import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { DeskRefusal, deskSentence, listDeskLines, resolveDesk } from "@/modules/platform";

/**
 * An operator's desk (SPEC-0005 C1a) — for now a plain list: one line per
 * asset the person holds a seat on in THIS operator, the seat's roles beside
 * it. Cards, tabs and styling are C1b's and C1c's; nothing else is rendered.
 *
 * THE ROUTE NAMES THE TENANT. `/o/[slug]/…` sits beside the marketplace's
 * `/m/[slug]/…` — `o` for operator, ADR-0012's word — and a person with desks
 * at several operators moves between them by URL. The session proves the
 * person, `resolveDesk` proves a seat or a membership at the operator the slug
 * names, and only then does anything read under `withTenant`. The legacy
 * resolver and its first-membership pick are not called here.
 *
 * ONE ANSWER FOR EVERY REFUSAL. An operator the person holds nothing in and an
 * operator that does not exist are the same 404 with the same sentence
 * (`not-found.tsx`), so this route cannot be used to learn which slugs exist.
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
  // whatever that block reports (CLAUDE.md, Framework traps).
  const desk = await resolveDesk(session.userId, slug).catch((cause: unknown) => {
    if (cause instanceof DeskRefusal) return null;
    throw cause;
  });
  if (!desk) notFound();

  // The seats rendered are the resolver's — `listDeskLines` reads the assets'
  // names under the desk's tenant and nothing else.
  const lines = await listDeskLines(desk);
  const sentence = deskSentence(desk);

  return (
    <main>
      {lines.length > 0 ? (
        <ul>
          {lines.map((line) => (
            <li key={line.assetId}>
              {line.assetName} · {line.roles.join(", ")}
            </li>
          ))}
        </ul>
      ) : null}
      {sentence ? <p>{sentence}</p> : null}
    </main>
  );
}
