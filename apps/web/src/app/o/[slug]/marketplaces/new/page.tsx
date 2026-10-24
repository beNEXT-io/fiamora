import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import { ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { deskAt } from "../../../_components/offering-desk";
import { marketplacesPath } from "../../../_components/operator-form";
import { PageHeader } from "../../../_components/page-header";
import { cancelClass, inputClass, labelClass, submitClass } from "../../../_components/shared";
import { ISSUER_WORDS, MARKETPLACE_ERRORS } from "../../../_components/words";
import { createVenue } from "./actions";

type MarketplaceError = keyof typeof MARKETPLACE_ERRORS;

/**
 * Query params are request input, parsed like any other boundary — and the
 * enum DERIVED FROM THE MAP, never listed again (`banner-codes.test.ts`):
 * indexing a plain object with `?error=__proto__` once returned a non-string
 * and 500'd the page, the exact failure A9 says must not happen.
 */
const searchParamsSchema = z.object({
  error: z.enum(Object.keys(MARKETPLACE_ERRORS) as [MarketplaceError, ...MarketplaceError[]]).optional(),
});

/**
 * THE MARKETPLACE'S FORM PAGE (SPEC-0001 step 6; SPEC-0005 desk chore 4,
 * §5): the Marketplaces page's form, moved to a page of its own beneath
 * *Marketplaces* in the crumb, with *Cancel* back to the list. The venue's
 * name, its public address (the prefix shown, not described), its logo and
 * its colour; the operator in the hidden field. Its answers are its own
 * (`MARKETPLACE_ERRORS`): the list says none of them now. For the owner or an
 * admin; the segment's sentence is the Marketplaces page's, which it
 * inherits.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewMarketplacePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug } = await params;
  const desk = await deskAt(session.userId, slug);
  if (!desk || !ownsOrAdministers(desk)) notFound();

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const error = parsed.success ? parsed.data.error : undefined;
  const operator = await readDeskOperator(desk);
  // Shown next to the address field so the whole URL reads as one line. Host only: the scheme is noise in a form field.
  const publicOrigin = new URL(process.env.AUTH_URL ?? "http://localhost:3000").host;

  return (
    <main className="flex max-w-xl flex-col gap-4">
      <PageHeader crumb={[{ text: ISSUER_WORDS.marketplaces, href: marketplacesPath(operator.slug) }]} title={ISSUER_WORDS.newMarketplace} />

      {error ? <p className="rounded border border-red-300 p-3 text-sm text-red-700">{MARKETPLACE_ERRORS[error]}</p> : null}

      <form action={createVenue} className="flex flex-col gap-3">
        <input type="hidden" name="slug" value={operator.slug} />
        <label htmlFor="name" className={labelClass}>
          Name
        </label>
        <input id="name" name="name" required maxLength={200} className={inputClass} />

        <label htmlFor="venue" className={labelClass}>
          Public address
        </label>
        {/* The prefix is shown rather than described: /m/ is the one thing a first-time user does not know. */}
        <div className="flex items-stretch rounded border border-neutral-300">
          <span className="flex items-center bg-neutral-100 px-2 font-mono text-xs text-neutral-600">{publicOrigin}/m/</span>
          <input
            id="venue"
            name="venue"
            required
            maxLength={63}
            pattern="[a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?"
            className="min-w-0 flex-1 rounded-r p-2 font-mono"
          />
        </div>
        <p className="-mt-1 text-xs text-neutral-500">
          Lowercase letters, numbers and hyphens. Anyone can visit this page — and it cannot be changed later without
          breaking every link you have shared.
        </p>

        <label htmlFor="logoUrl" className={labelClass}>
          Logo URL (https)
        </label>
        <input id="logoUrl" name="logoUrl" type="url" required maxLength={2048} className={inputClass} />

        <label htmlFor="primaryColor" className={labelClass}>
          Primary colour
        </label>
        <input
          id="primaryColor"
          name="primaryColor"
          type="color"
          required
          defaultValue="#1a2b3c"
          className="h-10 w-20 rounded border border-neutral-300 p-1"
        />

        <div className="flex items-center gap-4">
          <button type="submit" className={submitClass}>
            Create marketplace
          </button>
          <a href={marketplacesPath(operator.slug)} className={cancelClass}>
            {ISSUER_WORDS.cancel}
          </a>
        </div>
      </form>
    </main>
  );
}
