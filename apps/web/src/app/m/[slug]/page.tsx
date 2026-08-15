import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicMarketplace } from "@/modules/platform";

/**
 * The public, white-label face of a marketplace (SPEC-0001 step 7, A8).
 *
 * The first page in this app with NO session. It reads tenant-scoped data as an
 * anonymous visitor, which is only possible because migration 0005 admits the
 * single named slug through a FOR SELECT policy — see `withPublicSlug`.
 *
 * Rendered on demand, never prerendered: this is another tenant's data and must
 * not be baked into the build output.
 */
export const dynamic = "force-dynamic";

/**
 * `generateMetadata` and the component both need the marketplace, and this
 * route is anonymous, uncached and unrate-limited — so without `cache()` every
 * hit opens two transactions on the runtime pool to answer the same question.
 * React de-duplicates per request, not across them.
 */
const loadMarketplace = cache(getPublicMarketplace);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const marketplace = await loadMarketplace(slug);
  return {
    title: marketplace ? marketplace.name : "Not found",
    // Phase 0a is a testnet demo. Tenant names and slugs are not for crawlers
    // until there is a real launch decision, and this is the first anonymous
    // route in the app.
    robots: { index: false, follow: false },
  };
}

export default async function MarketplacePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const marketplace = await loadMarketplace(slug);

  // A missing slug and an ill-formed one are the same answer: there is no such
  // marketplace. Nothing distinguishes them to the visitor.
  if (!marketplace) notFound();

  const primary = marketplace.primaryColor ?? "#171717";

  return (
    <main className="min-h-screen">
      {/* The colour is an exact six-digit hex or nothing — validated on write
          and again on read — so it is safe to put in a style attribute. */}
      <header className="flex items-center gap-4 p-8 text-white" style={{ backgroundColor: primary }}>
        {marketplace.logoUrl ? (
          // Plain <img>, not next/image: optimising a tenant-supplied remote URL
          // would mean `images.remotePatterns` open to arbitrary hosts, which
          // turns this app into an image proxy. Phase 0a does not need it.
          // The URL is https-only by validation, on write and on read.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={marketplace.logoUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-12 w-12 rounded bg-white/10 object-contain"
          />
        ) : null}
        <h1 className="text-3xl font-semibold tracking-tight">{marketplace.name}</h1>
      </header>

      {/* This page carries NO offering-derived data — not a listing, not a
          count (ADR-0013 invariant 2). "3 live deals" would itself be deal-flow
          promotion. Showing deals to anonymous visitors is a financial
          promotion under s21 FSMA, so offerings are default-deny and the
          investor read path is authenticated, membership-scoped and
          verification-gated. The earlier copy here promised a listing feed;
          that promise will never be kept, which is why it is gone. */}
      <section className="mx-auto max-w-2xl p-8">
        <p className="text-neutral-600">
          {marketplace.name} raises capital through invited, verified investors. There is nothing
          to browse here — access to an opportunity follows an invitation and identity checks.
        </p>
        <p className="mt-4 text-sm text-neutral-500">
          If you were invited, use the link you were sent to sign in.
        </p>
        <p className="mt-4 font-mono text-xs text-neutral-500">/m/{marketplace.slug}</p>
      </section>
    </main>
  );
}
