import { z } from "zod";

/**
 * Shared chrome for the issuance sections (SPEC-0002 step 6, demo beat 3).
 *
 * Four forms live on one page, so a single `?error=` would let one section show
 * another's failure. Every code is namespaced by section and each section
 * renders only its own — see `bannerFor`.
 */

/**
 * Query params are request input, parsed like any other boundary.
 *
 * The same lesson as `signed-in/page.tsx`: indexing a plain object with an
 * unvalidated key reaches `Object.prototype`, so `?error=__proto__` returned a
 * non-string, React refused to render it, and the page 500'd.
 */
export const BANNERS = {
  // Legal entities
  entity_conflict:
    "That registration already names a different company. Check the number, or use the existing entity.",
  entity_invalid:
    "Check the form: a legal name is required, and the jurisdiction is a two-letter code such as GB.",
  entity_created: "Legal entity recorded.",
  entity_exists: "You already have that entity — nothing changed.",

  // Assets
  asset_name_taken:
    "That issuer already has a different asset class by that name. Rename it, or edit the existing one.",
  asset_invalid: "Check the form: a name is required and the total supply must be a whole number above zero.",
  asset_unknown_entity: "That issuer no longer exists.",
  asset_created: "Asset class recorded.",
  asset_exists: "You already have that asset class — nothing changed.",

  // Rulesets
  ruleset_invalid:
    "Check the form: choose at least one jurisdiction and one investor category, and the minimum must not exceed the maximum.",
  ruleset_currency:
    "Investment limits must both be in pounds — this platform settles in GBP only.",
  ruleset_activated: "Ruleset activated. It now governs anything published from here.",

  // Offerings
  offering_invalid:
    "Check the form: a name is required, the price is in pounds such as 12.50, and tokens offered must be a whole number above zero.",
  offering_no_ruleset:
    "Activate an eligibility ruleset before publishing — a live offering must record the rules it was published against.",
  offering_supply:
    "That would offer more tokens than the asset has. Reduce the amount, or check what is already published.",
  offering_unknown_asset: "That asset no longer exists.",
  offering_unknown_marketplace: "That marketplace no longer exists.",
  offering_created: "Offering drafted. Publish it when the terms are right.",
  offering_published: "Offering is live.",

  // Whole-page
  no_tenant: "No tenant found for this user — provisioning did not complete.",
  failed: "Something went wrong. Try again.",
} as const;

export type BannerCode = keyof typeof BANNERS;

export const issuanceSearchParams = z.object({
  msg: z.enum(Object.keys(BANNERS) as [BannerCode, ...BannerCode[]]).optional(),
});

/** True when `msg` belongs to the named section, so sections stay quiet about
 *  each other's failures. */
export function bannerFor(msg: BannerCode | undefined, prefix: string): BannerCode | undefined {
  return msg && msg.startsWith(prefix) ? msg : undefined;
}

/** Codes that read as success rather than failure; styled accordingly. */
const GOOD = new Set<string>([
  "entity_created",
  "entity_exists",
  "asset_created",
  "asset_exists",
  "ruleset_activated",
  "offering_created",
  "offering_published",
]);

export function Banner({ code }: { code: BannerCode | undefined }) {
  if (!code) return null;
  const good = GOOD.has(code);
  return (
    <p
      className={
        good
          ? "rounded border border-neutral-300 p-3 text-sm"
          : "rounded border border-red-300 p-3 text-sm text-red-700"
      }
    >
      {BANNERS[code]}
    </p>
  );
}

export function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded border border-neutral-200 p-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {hint ? <p className="mt-1 text-sm text-neutral-600">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Shown where a section cannot act yet, instead of a dead form. */
export function Blocked({ children }: { children: React.ReactNode }) {
  return <p className="rounded bg-neutral-50 p-3 text-sm text-neutral-600">{children}</p>;
}

/**
 * The largest value a Postgres `bigint` column holds. Token quantities are
 * bigint minor-unit-style integers, so the guard has to stop here rather than
 * at "some digits" — 30 digits parsed cleanly into a BigInt and then failed in
 * the driver as an unexplained error.
 */
export const MAX_BIGINT = 9223372036854775807n;

/** True when `raw` is a positive whole number a bigint column can store. */
export function isStorableTokenCount(raw: string): boolean {
  if (!/^\d{1,19}$/.test(raw)) return false;
  const value = BigInt(raw);
  return value > 0n && value <= MAX_BIGINT;
}

export const labelClass = "text-sm text-neutral-600";
export const inputClass = "rounded border border-neutral-300 p-2";
export const submitClass = "rounded bg-neutral-900 p-2 text-white";
export const emptyClass = "text-sm text-neutral-600";
