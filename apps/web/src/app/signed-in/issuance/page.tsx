import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { getActiveRuleset } from "@/modules/compliance";
import {
  getTenantForUser,
  listAssets,
  listLegalEntities,
  listMarketplaces,
  listOfferings,
} from "@/modules/platform";
import { AssetSection } from "./_components/asset-section";
import { LegalEntitySection } from "./_components/legal-entity-section";
import { OfferingSection } from "./_components/offering-section";
import { RulesetSection } from "./_components/ruleset-section";
import { Banner, issuanceSearchParams } from "./_components/shared";

/**
 * The issuer's issuance surface — demo beat 3, end to end on one page.
 *
 * Composition only: a session guard, five reads, four sections. Each section
 * owns its own form, server action and error banners, which is what keeps this
 * file readable while the page does four different things.
 *
 * Server components throughout, no client JavaScript. Every form here works
 * with scripting disabled, which is a property the demo claims out loud and
 * `no-client-js.test.ts` holds to.
 */
export default async function IssuancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // Parsed, not indexed: `?msg=__proto__` reached Object.prototype and 500'd the
  // sibling page before its params were validated. Same boundary, same rule.
  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;

  const tenant = await getTenantForUser(session.userId);
  if (!tenant) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 p-8">
        <h1 className="text-2xl font-semibold tracking-tight">Issuance</h1>
        <Banner code="no_tenant" />
      </main>
    );
  }

  // Read in parallel: four independent tenant-scoped queries, and the page
  // cannot render until it has all of them.
  const [entities, assets, offerings, marketplaces, activeRuleset] = await Promise.all([
    listLegalEntities(tenant.id),
    listAssets(tenant.id),
    listOfferings(tenant.id),
    listMarketplaces(tenant.id),
    getActiveRuleset(tenant.id),
  ]);

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Issuance</h1>
          <p className="text-sm text-neutral-600">
            {tenant.name}
            <span className="font-mono text-xs"> · {tenant.slug}</span>
          </p>
        </div>
        <Link href="/signed-in" className="text-sm underline underline-offset-4">
          Marketplaces
        </Link>
      </div>

      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}

      <LegalEntitySection entities={entities} msg={msg} />
      <AssetSection assets={assets} entities={entities} msg={msg} />
      <RulesetSection active={activeRuleset} msg={msg} />
      <OfferingSection
        offerings={offerings}
        assets={assets}
        marketplaces={marketplaces}
        hasActiveRuleset={activeRuleset !== null}
        msg={msg}
      />
    </main>
  );
}
