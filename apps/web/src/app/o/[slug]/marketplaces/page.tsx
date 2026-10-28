import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { listMarketplaces, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { deskAt } from "../../_components/offering-desk";
import { newMarketplacePath } from "../../_components/operator-form";
import { PageHeader } from "../../_components/page-header";
import { StatusLine, actionClass, cardClass } from "../../_components/shared";
import { ISSUER_WORDS } from "../../_components/words";

/**
 * THE OPERATOR'S MARKETPLACES (SPEC-0001 step 6, demo beat 2) — under the
 * desk since desk chore 1, for the operator's owner or an admin, beside the
 * shell's menu with its own heading and no crumb (desk chore 3). Since desk
 * chore 4 (§5) THE LIST AND NOTHING ELSE: its form is a page of its own,
 * `/marketplaces/new`, opened from *New marketplace* in the head, and its
 * answers are that page's — here only *Marketplace created.* after one, from
 * `?created=1` (the page's query-code style, kept — the brief §8).
 *
 * Query params are request input, parsed like any other boundary: indexing
 * with an unvalidated key once reached `Object.prototype` and 500'd the page.
 * An old `?error=` is ignored — the list no longer says the form's answers.
 */
const searchParamsSchema = z.object({
  created: z.literal("1").optional(),
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MarketplacesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // THE OPERATOR THE URL NAMES, FOR ITS OWNER OR AN ADMIN (desk chore 1),
  // decided outside any `try`: `notFound()` works by throwing. The shell's own
  // read (`deskAt`, memoised per request), then the role, asked here.
  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const created = parsed.success ? parsed.data.created : undefined;
  const [operator, marketplaces] = await Promise.all([readDeskOperator(desk), listMarketplaces(desk.tenantId)]);

  return (
    <main className="flex flex-col gap-4">
      {/* THE PAGE'S HEAD (desk chore 3, §5): its title and nothing above it — Marketplaces is a section of the menu. */}
      <PageHeader
        title={ISSUER_WORDS.marketplaces}
        actions={
          <a href={newMarketplacePath(operator.slug)} className={actionClass}>
            {ISSUER_WORDS.newMarketplace}
          </a>
        }
      />

      {/* WHAT THE FORM CAME BACK TO, IN THE ONE STATUS LINE (rule 9; the architect's ruling, relayed by the founder, desk chore 7). */}
      {created ? <StatusLine>{ISSUER_WORDS.marketplaceCreated}</StatusLine> : null}

      {marketplaces.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {marketplaces.map((marketplace) => (
            // AN ENTRY AT THE CARD'S ONE MEASURE (desk chore 7, R-35; the architect's ruling, relayed by the founder): a record per venue, as the library's
            // entries are — its line kept as a row inside the card.
            <li key={marketplace.id} className={cardClass}>
              <div className="flex items-center gap-3">
                <span
                  aria-hidden
                  className="size-4 rounded-full border border-neutral-300"
                  style={{ backgroundColor: marketplace.primaryColor ?? "transparent" }}
                />
                <span className="flex-1">{marketplace.name}</span>
                <a href={`/m/${marketplace.slug}`} className="font-mono text-xs text-neutral-600 underline underline-offset-4">
                  /m/{marketplace.slug}
                </a>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">None yet.</p>
      )}
    </main>
  );
}
