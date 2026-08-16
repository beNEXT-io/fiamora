import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  InvalidAmountError,
  currencyLabel,
  formatMoney,
  moneyFromMinorUnits,
} from "@/modules/ledger";
import {
  type AssetSummary,
  InvalidRequestError,
  type MarketplaceSummary,
  NoActiveRulesetError,
  OfferingCurrencyMismatchError,
  type OfferingSummary,
  SupplyExceededError,
  UnknownAssetError,
  UnknownMarketplaceError,
  createOffering,
  getTenantForUser,
  publishOffering,
} from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Blocked,
  Section,
  bannerFor,
  isStorableTokenCount,
  emptyClass,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

/**
 * The currency a price is entered in. GBP because that is what the platform
 * settles (`isOfferable`), and `createOffering` applies the same default — this
 * names the glyph, it does not choose the currency.
 *
 * It should eventually come from the *asset's* denomination rather than from
 * here, since ADR-0012 invariant 4 says those must agree. That needs the form
 * to react to the asset picker, which needs client JavaScript this page does
 * not have; both arrive with the first non-GBP offerable currency (ADR-0012's
 * deferred entry). Until then every asset is GBP-denominated and the two
 * cannot disagree.
 */
const PRICE_SYMBOL = currencyLabel("GBP");

/**
 * The junction of ADR-0012's two axes: what (asset) × where (marketplace) ×
 * terms. Beat 3's destination.
 *
 * Publishing is a separate submission per draft, not a checkbox on the create
 * form: it pins the ruleset version and enforces the supply invariant, and both
 * are decisions rather than form fields.
 *
 * A DEFAULT IS ONLY HONEST WHEN EXACTLY ONE VALID VALUE EXISTS.
 *
 * A `<select>` preselects its first option, so with two assets or two
 * marketplaces the form arrives already answered — and the answer is
 * alphabetical accident rather than intent. `required` cannot help, because
 * something is always selected. Submit without looking and the offering is
 * created against whichever asset happened to sort first, which is a real
 * mistake this page can make silently: nothing downstream can tell an
 * unconsidered choice from a considered one.
 *
 * So where a choice exists, these selects start on a disabled empty option and
 * `required` refuses the submission until someone picks. Where exactly one
 * value exists there is no choice to make, the preselect states a fact, and a
 * placeholder would be ceremony.
 *
 * The rule generalises past these two fields: a default is a claim about what
 * the user probably wants, and that claim is only safe when there is nothing
 * else they could have wanted.
 *
 * Two nearby selects that the rule does NOT change, for different reasons:
 *
 *  - `instrumentType` (asset form) carries an explicit
 *    `defaultValue="equity_share"`. That is a stated choice over a fixed list
 *    where every option is valid, not the first-option accident described
 *    above — the distinction is that someone decided it, and it survives a
 *    reordering of the options.
 *  - The asset's denomination is text rather than a picker at all (ADR-0012's
 *    deferred entry), which is the same rule taken further: there is currently
 *    exactly one offerable currency, so a picker would offer choices that
 *    cannot be published.
 *
 * `legalEntityId` on the asset form is NOT covered here and has the same shape
 * as the two selects below — a data-driven picker with no placeholder, so a
 * second legal entity makes it silently preselect whichever sorts first. Left
 * alone deliberately: this change was scoped to the offering form, and
 * widening it silently is how a scoped change becomes an unreviewable one.
 */
export function OfferingSection({
  offerings,
  assets,
  marketplaces,
  hasActiveRuleset,
  msg,
}: {
  offerings: OfferingSummary[];
  assets: AssetSummary[];
  marketplaces: MarketplaceSummary[];
  hasActiveRuleset: boolean;
  msg: BannerCode | undefined;
}) {
  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    const tokens = String(formData.get("tokensOffered") ?? "");
    if (!isStorableTokenCount(tokens)) redirect("/signed-in/issuance?msg=offering_invalid");

    try {
      await createOffering({
        tenantId: owned.id,
        actorUserId: actor.userId,
        assetId: String(formData.get("assetId") ?? ""),
        marketplaceId: String(formData.get("marketplaceId") ?? ""),
        name: String(formData.get("name") ?? ""),
        // Entered in pounds; `createOffering` hands it to ledger.parseMoney,
        // which is the only thing that knows what a pound divides into.
        pricePerToken: String(formData.get("pricePerToken") ?? ""),
        tokensOffered: BigInt(tokens),
      });
    } catch (cause) {
      if (cause instanceof UnknownAssetError) {
        redirect("/signed-in/issuance?msg=offering_unknown_asset");
      }
      if (cause instanceof UnknownMarketplaceError) {
        redirect("/signed-in/issuance?msg=offering_unknown_marketplace");
      }
      if (cause instanceof InvalidRequestError || cause instanceof InvalidAmountError) {
        redirect("/signed-in/issuance?msg=offering_invalid");
      }
      logDriverError("platform", "createOffering", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect("/signed-in/issuance?msg=offering_created");
  }

  async function publish(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    try {
      await publishOffering({
        tenantId: owned.id,
        actorUserId: actor.userId,
        offeringId: String(formData.get("offeringId") ?? ""),
      });
    } catch (cause) {
      if (cause instanceof NoActiveRulesetError) {
        redirect("/signed-in/issuance?msg=offering_no_ruleset");
      }
      if (cause instanceof SupplyExceededError) redirect("/signed-in/issuance?msg=offering_supply");
      if (cause instanceof InvalidRequestError) redirect("/signed-in/issuance?msg=offering_invalid");
      // ADR-0012 invariant 4. Caught by name so it is logged as itself rather
      // than as an unrecognised driver error, but mapped to the generic banner
      // rather than its own: this page has no denomination picker, so every
      // asset is GBP-denominated and no submission can produce a mismatch. A
      // banner string no user can reach is the same "unimplemented feature"
      // smell that kept the `cancelled` status out of SPEC-0002. It gets real
      // wording when the picker lands (ADR-0012's deferred entry) — by which
      // point the form derives its currency from the asset, and this becomes
      // unreachable again, for a better reason.
      if (cause instanceof OfferingCurrencyMismatchError) {
        // Logged with its own fields rather than through `logDriverError`: that
        // narrows a *driver* error down to name/code/constraint, which for a
        // typed error would discard the only three facts worth having. Currency
        // codes are identifiers, not amounts, so there is nothing to withhold.
        console.error("[platform] publishOffering refused a currency mismatch", {
          assetId: cause.assetId,
          offeringCurrency: cause.offeringCurrency,
          denominationCurrency: cause.denominationCurrency,
        });
        redirect("/signed-in/issuance?msg=failed");
      }
      logDriverError("platform", "publishOffering", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect("/signed-in/issuance?msg=offering_published");
  }

  const assetName = (id: string) => assets.find((a) => a.id === id)?.name ?? "unknown asset";

  return (
    <Section
      title="Offerings"
      hint="Part of an asset, offered on one marketplace, at a price. Publishing pins the ruleset it is judged against."
    >
      <Banner code={bannerFor(msg, "offering_")} />

      {offerings.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {offerings.map((offering) => (
            <li
              key={offering.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded border border-neutral-300 p-3"
            >
              <span
                className={
                  offering.status === "draft"
                    ? "rounded bg-neutral-100 px-2 py-0.5 text-xs text-neutral-600"
                    : "rounded bg-neutral-900 px-2 py-0.5 text-xs text-white"
                }
              >
                {offering.status.toUpperCase()}
              </span>
              <span className="font-medium">{offering.name}</span>
              <span className="text-xs text-neutral-600">{assetName(offering.assetId)}</span>
              <span className="font-mono text-xs">
                {/* Through the registry, never string interpolation: 1250n is
                    £12.50 because GBP has two minor-unit digits and only the
                    registry knows that (ADR-0011). moneyFromMinorUnits rather
                    than an object literal because the currency arrives from a
                    char(3) column as a bare string, and validating it is what
                    that constructor is for. */}
                {formatMoney(
                  moneyFromMinorUnits(offering.pricePerTokenMinor, offering.currency),
                )}
                {" × "}
                {offering.tokensOffered.toLocaleString("en-GB")}
              </span>
              {offering.rulesetVersion ? (
                <span className="font-mono text-xs text-neutral-500">
                  ruleset {offering.rulesetVersion}
                </span>
              ) : null}
              {offering.status === "draft" ? (
                <form action={publish} className="ml-auto">
                  <input type="hidden" name="offeringId" value={offering.id} />
                  <button
                    type="submit"
                    className="rounded border border-neutral-900 px-3 py-1 text-xs"
                  >
                    Publish
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}

      {!hasActiveRuleset && offerings.some((o) => o.status === "draft") ? (
        <Blocked>
          Activate an eligibility ruleset above before publishing — a live offering records the
          rules it was published against.
        </Blocked>
      ) : null}

      {assets.length === 0 ? (
        <Blocked>Record an asset first — an offering allocates part of one.</Blocked>
      ) : marketplaces.length === 0 ? (
        <Blocked>
          Create a marketplace first — an offering is made somewhere.{" "}
          <a href="/signed-in" className="underline underline-offset-4">
            Back to marketplaces
          </a>
          .
        </Blocked>
      ) : (
        <form action={create} className="flex flex-col gap-3">
          <label htmlFor="assetId" className={labelClass}>
            Asset
          </label>
          <select
            id="assetId"
            name="assetId"
            required
            // Empty when there is a choice to make, so `required` has something
            // to refuse. Omitted when there is exactly one asset, which leaves
            // the browser's own preselect in place.
            defaultValue={assets.length === 1 ? undefined : ""}
            className={inputClass}
          >
            {assets.length > 1 ? (
              <option value="" disabled>
                Select an asset…
              </option>
            ) : null}
            {assets.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name} ({asset.totalSupply.toLocaleString("en-GB")} tokens)
              </option>
            ))}
          </select>

          <label htmlFor="marketplaceId" className={labelClass}>
            Marketplace
          </label>
          <select
            id="marketplaceId"
            name="marketplaceId"
            required
            defaultValue={marketplaces.length === 1 ? undefined : ""}
            className={inputClass}
          >
            {marketplaces.length > 1 ? (
              <option value="" disabled>
                Select a marketplace…
              </option>
            ) : null}
            {marketplaces.map((marketplace) => (
              <option key={marketplace.id} value={marketplace.id}>
                {marketplace.name}
              </option>
            ))}
          </select>

          <label htmlFor="offeringName" className={labelClass}>
            Offering name
          </label>
          <input
            id="offeringName"
            name="name"
            required
            maxLength={200}
            defaultValue="Series A"
            className={inputClass}
          />

          <label htmlFor="pricePerToken" className={labelClass}>
            Price per token ({PRICE_SYMBOL})
          </label>
          <input
            id="pricePerToken"
            name="pricePerToken"
            required
            inputMode="decimal"
            defaultValue="12.50"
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
            An allocation from the asset&rsquo;s supply. Everything already published counts against
            it, checked when you publish.
          </p>

          <button type="submit" className={submitClass}>
            Draft offering
          </button>
        </form>
      )}
    </Section>
  );
}
