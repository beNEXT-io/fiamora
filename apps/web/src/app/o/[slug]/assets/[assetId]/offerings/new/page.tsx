import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/auth";
import { currencyLabel } from "@/modules/ledger";
import { listMarketplaces, ownsOrAdministers, readDeskOperator } from "@/modules/platform";
import { ClearFlash } from "../../../../../_components/clear-flash";
import { assetsAt, deskAt, entitiesAt } from "../../../../../_components/offering-desk";
import { admitted, assetPath, entitiesPath, entityPath, newMarketplacePath } from "../../../../../_components/operator-form";
import { PageHeader } from "../../../../../_components/page-header";
import {
  Banner,
  bannerFor,
  Blocked,
  cancelClass,
  choiceOf,
  formClass,
  inputClass,
  issuanceSearchParams,
  labelClass,
  submitClass,
} from "../../../../../_components/shared";
import { ISSUER_WORDS } from "../../../../../_components/words";
import { draftOffering } from "./actions";

/**
 * The currency a price is entered in. GBP because that is what the platform
 * settles (`isOfferable`), and `createOffering` applies the same default —
 * this names the glyph, it does not choose the currency.
 */
const PRICE_SYMBOL = currencyLabel("GBP");

/**
 * AN OFFERING'S FORM PAGE (SPEC-0005 desk chore 4, §3): the issuance page's
 * offering form, moved, with THE ASSET FIXED BY WHERE YOU ARE — the asset in
 * the address, carried in the hidden `assetId`, never a picker. The
 * marketplace is a choice (`choiceOf`: none preselected where there are two);
 * the name, the price in pounds and the tokens offered as before. Beneath
 * *Legal entities › the entity › the asset*; *Cancel* back to the asset's
 * Offerings tab. Where no marketplace exists, the sentence that says one
 * comes first, and the way to it, instead of a form that cannot succeed.
 *
 * THE OWNER'S, AN ADMIN'S, AND SINCE W4 (ruling 6.5) THE ISSUER SEAT'S ON ITS
 * OWN ASSET (`admitted`, the Offerings tab's predicate) — its crumb the asset
 * alone. A seat elsewhere, a mediator's or an auditor's seat, a plain member
 * and an asset that is not this desk's meet the one refusal — found among
 * `assetsAt`'s rows.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function NewOfferingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { slug, assetId } = await params;
  const desk = await deskAt(session.userId, slug);
  // W4 (ruling 6.5): THE ISSUER SEAT'S OWN WRITE — the owner, an admin, or the live issuer seat on THIS asset.
  if (!desk || !admitted(desk, assetId)) notFound();
  const holdsOperator = ownsOrAdministers(desk);

  const [operator, assets, entities, venues] = await Promise.all([
    readDeskOperator(desk),
    assetsAt(desk),
    entitiesAt(desk),
    listMarketplaces(desk.tenantId),
  ]);
  const asset = assets.find((row) => row.id === assetId);
  if (!asset) notFound();
  const entity = entities.find((row) => row.id === asset.legalEntityId);
  // A SAME-TENANT KEY: an asset's entity is always there — and if it ever is not, the one sentence, never a 500.
  if (!entity) notFound();

  const parsed = issuanceSearchParams.safeParse(await searchParams);
  const msg = parsed.success ? parsed.data.msg : undefined;
  const venue = choiceOf(venues.length, "Select a marketplace…");
  const back = assetPath(operator.slug, asset.id, "offerings");
  // THE CRUMB, the asset's ancestors for the owner or an admin; THE ASSET ALONE for the issuer seat (`offeringTrail`'s precedent).
  const assetCrumb = { text: asset.name, href: assetPath(operator.slug, asset.id) };
  const crumb = holdsOperator
    ? [
        { text: ISSUER_WORDS.legalEntities, href: entitiesPath(operator.slug) },
        { text: entity.legalName, href: entityPath(operator.slug, entity.id) },
        assetCrumb,
      ]
    : [assetCrumb];

  return (
    <main className="flex flex-col gap-4">
      <PageHeader crumb={crumb} title={ISSUER_WORDS.newOffering} />

      <Banner code={bannerFor(msg, "offering_")} />
      {msg === "no_tenant" || msg === "failed" ? <Banner code={msg} /> : null}
      <Suspense fallback={null}>
        <ClearFlash />
      </Suspense>

      <p className="text-sm text-neutral-600">
        Part of an asset, offered on one marketplace, at a price. Publishing pins the ruleset it is judged against.
      </p>

      {venues.length === 0 ? (
        <Blocked>
          {ISSUER_WORDS.marketplaceFirst}{" "}
          {/* THE WAY TO IT IS THE OPERATOR'S (W4): marketplaces stay the owner's or an admin's — a seat reads the sentence. */}
          {holdsOperator ? (
            <a href={newMarketplacePath(operator.slug)} className="underline underline-offset-4">
              {ISSUER_WORDS.newMarketplace}
            </a>
          ) : null}
        </Blocked>
      ) : (
        <form action={draftOffering} className={formClass}>
          <input type="hidden" name="slug" value={operator.slug} />
          <input type="hidden" name="assetId" value={asset.id} />

          <label htmlFor="marketplaceId" className={labelClass}>
            Marketplace
          </label>
          <select id="marketplaceId" name="marketplaceId" required defaultValue={venue.defaultValue} className={inputClass}>
            {venue.placeholder}
            {venues.map((marketplace) => (
              <option key={marketplace.id} value={marketplace.id}>
                {marketplace.name}
              </option>
            ))}
          </select>

          <label htmlFor="offeringName" className={labelClass}>
            Offering name
          </label>
          <input id="offeringName" name="name" required maxLength={200} className={inputClass} />

          <label htmlFor="pricePerToken" className={labelClass}>
            Price per token ({PRICE_SYMBOL})
          </label>
          <input
            id="pricePerToken"
            name="pricePerToken"
            required
            inputMode="decimal"
            className={`${inputClass} font-mono`}
          />
          <p className="-mt-1 text-xs text-neutral-500">
            Entered in pounds and stored in pence. No value here is ever held as a decimal number.
          </p>

          <label htmlFor="tokensOffered" className={labelClass}>
            Tokens offered
          </label>
          <input
            id="tokensOffered"
            name="tokensOffered"
            required
            inputMode="numeric"
            pattern="[0-9]+"
            className={`${inputClass} font-mono`}
          />
          <p className="-mt-1 text-xs text-neutral-500">
            {`An allocation from the asset's supply of ${asset.totalSupply.toLocaleString("en-GB")} tokens. Everything already published counts against it, checked when you publish.`}
          </p>

          <div className="flex items-center gap-4">
            <button type="submit" className={submitClass}>
              Draft offering
            </button>
            <a href={back} className={cancelClass}>
              {ISSUER_WORDS.cancel}
            </a>
          </div>
        </form>
      )}
    </main>
  );
}
