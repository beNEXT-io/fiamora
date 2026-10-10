import Link from "next/link";
import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { logRefusal } from "@/log";
import { getSession } from "@/auth";
import {
  InvalidAmountError,
  currencyLabel,
  formatMoney,
  moneyFromMinorUnits,
} from "@/modules/ledger";
import {
  RulesetNotSelectableError,
  type RulesetSummary,
  UnknownRulesetError,
} from "@/modules/compliance";
import {
  type AssetSummary,
  InvalidRequestError,
  type MarketplaceSummary,
  RulesetNotSelectedError,
  OfferingCurrencyMismatchError,
  OfferingNameTakenError,
  type OfferingSummary,
  SupplyExceededError,
  UnknownAssetError,
  UnknownMarketplaceError,
  createOffering,
  publishOffering,
} from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Blocked,
  Section,
  bannerFor,
  choiceOf,
  isStorableTokenCount,
  emptyClass,
  inputClass,
  labelClass,
  submitClass,
} from "../../../_components/shared";
import { issuanceAt, issuanceRefused, marketplacesAt, operatorFrom } from "../../../_components/operator-form";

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
 * The asset and marketplace pickers demand an explicit choice when there is one
 * to make — see `choiceOf` in ./shared for the rule and why it lives there
 * rather than in each section.
 */
export function OfferingSection({
  offerings,
  assets,
  marketplaces,
  selectableRulesets,
  msg,
  slug,
}: {
  offerings: OfferingSummary[];
  assets: AssetSummary[];
  marketplaces: MarketplaceSummary[];
  selectableRulesets: RulesetSummary[];
  msg: BannerCode | undefined;
  /** The operator this page is for: rendered into every form's hidden field, and read back by each action from the form — never from this prop, which would bind the action (desk chore 1). */
  slug: string;
}) {
  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    const tokens = String(formData.get("tokensOffered") ?? "");
    if (!isStorableTokenCount(tokens)) redirect(`${issuanceAt(slug)}?msg=offering_invalid`);

    try {
      await createOffering({
        tenantId: desk.tenantId,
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
        redirect(`${issuanceAt(slug)}?msg=offering_unknown_asset`);
      }
      if (cause instanceof UnknownMarketplaceError) {
        redirect(`${issuanceAt(slug)}?msg=offering_unknown_marketplace`);
      }
      if (cause instanceof InvalidRequestError || cause instanceof InvalidAmountError) {
        redirect(`${issuanceAt(slug)}?msg=offering_invalid`);
      }
      logDriverError("platform", "createOffering", cause);
      redirect(`${issuanceAt(slug)}?msg=failed`);
    }

    redirect(`${issuanceAt(slug)}?msg=offering_created`);
  }

  async function publish(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const { desk, slug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    // THE REQUIREMENT, STATED (SPEC-0005 W1): the issuer's switch and the
    // regime in words, both required. A post without either is told so in its
    // own words rather than as "check the form" — decided before the `try`,
    // because `redirect()` throws and the `catch` below would swallow it.
    const switched = formData.get("mediatorRequired");
    const reason = String(formData.get("mediatorRequirementReason") ?? "").trim();
    if ((switched !== "true" && switched !== "false") || reason === "") {
      redirect(`${issuanceAt(slug)}?msg=offering_no_requirement`);
    }

    try {
      await publishOffering({
        tenantId: desk.tenantId,
        actorUserId: actor.userId,
        offeringId: String(formData.get("offeringId") ?? ""),
        rulesetVersion: String(formData.get("rulesetVersion") ?? ""),
        mediatorRequired: switched === "true",
        mediatorRequirementReason: reason,
      });
    } catch (cause) {
      // B8's three successors under ADR-0016, told apart because they send an
      // operator to three different places: you did not choose; that version
      // does not exist; that version is off the shelf. The last one is the
      // race the gate exists for — someone archived it between this page
      // rendering and this submit.
      if (cause instanceof RulesetNotSelectedError) {
        redirect(`${issuanceAt(slug)}?msg=offering_no_ruleset`);
      }
      if (cause instanceof UnknownRulesetError) {
        redirect(`${issuanceAt(slug)}?msg=offering_unknown_ruleset`);
      }
      if (cause instanceof RulesetNotSelectableError) {
        redirect(`${issuanceAt(slug)}?msg=offering_ruleset_archived`);
      }
      if (cause instanceof SupplyExceededError) redirect(`${issuanceAt(slug)}?msg=offering_supply`);
      // P42 — its own banner: a decision about a name, not a supply problem
      // and not a fault.
      if (cause instanceof OfferingNameTakenError) {
        redirect(`${issuanceAt(slug)}?msg=offering_name_taken`);
      }
      if (cause instanceof InvalidRequestError) redirect(`${issuanceAt(slug)}?msg=offering_invalid`);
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
        //
        // THROUGH `logRefusal`, NOT `logServerError` (issue #92, defect 1). This
        // is a DECISION — ADR-0012 invariant 4, refused rather than converted
        // because phase 0a has no FX to convert with. `logServerError` stamps
        // the sentinel `pnpm smoke` fails a run on, so a rule working correctly
        // was reporting itself as a server bug.
        logRefusal("platform", "publishOffering refused a currency mismatch", {
          assetId: cause.assetId,
          offeringCurrency: cause.offeringCurrency,
          denominationCurrency: cause.denominationCurrency,
        });
        // AND ITS OWN BANNER, because `failed` is now fault-class. The earlier
        // reasoning — that a banner nobody can reach is an "unimplemented
        // feature" smell — was sound while `failed` was the only generic
        // available. It stopped being sound the moment `failed` declared itself
        // a fault: pointing a refusal at it renders a decision as a system
        // wobble, which is the same conflation in the opposite direction.
        // Unreachable-and-correctly-classified beats reachable-and-miscast.
        redirect(`${issuanceAt(slug)}?msg=offering_currency_mismatch`);
      }
      logDriverError("platform", "publishOffering", cause);
      redirect(`${issuanceAt(slug)}?msg=failed`);
    }

    redirect(`${issuanceAt(slug)}?msg=offering_published`);
  }

  const assetName = (id: string) => assets.find((a) => a.id === id)?.name ?? "unknown asset";

  // Named `…Choice` rather than `asset`/`market`: the bare names would shadow
  // the `assets.map((asset) => …)` parameter below, and a shadowed identifier in
  // JSX is the kind of thing that reads correctly and renders the wrong value.
  const assetChoice = choiceOf(assets.length, "Select an asset…");
  // The fourth caller of `choiceOf`, and the field it matters most for:
  // eligibility is the most policy-bearing choice in the product, so an
  // unnoticed preselect here publishes an offering under rules nobody picked.
  const rulesetChoice = choiceOf(selectableRulesets.length, "Select a ruleset…");
  const marketChoice = choiceOf(marketplaces.length, "Select a marketplace…");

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
              {/* THE WAY IN TO THE AUDIT SURFACE (SPEC-0003 step 6), and only
                  for a live offering: a draft has no orders, so a link there
                  leads to a not-found and teaches the operator that the feature
                  is broken. The way in to beat 3 is on the desk for the same
                  reason — a screen nobody can reach is not a screen. */}
              {offering.status !== "draft" ? (
                <Link
                  href={`/o/${encodeURIComponent(slug)}/offerings/${offering.id}`}
                  className="text-xs underline underline-offset-4"
                >
                  Orders
                </Link>
              ) : null}
              {offering.status === "draft" ? (
                <form action={publish} className="ml-auto flex items-center gap-2">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="offeringId" value={offering.id} />
                  {/* Per draft, not once for the section: two drafts may
                      legitimately publish under different rulesets, which is
                      the concurrent-tranche case ADR-0016 exists for. */}
                  <select
                    name="rulesetVersion"
                    required
                    aria-label="Ruleset"
                    defaultValue={rulesetChoice.defaultValue}
                    className="rounded border border-neutral-300 px-2 py-1 text-xs"
                  >
                    {rulesetChoice.placeholder}
                    {selectableRulesets.map((ruleset) => (
                      <option key={ruleset.version} value={ruleset.version}>
                        {ruleset.label ? `${ruleset.label} · ${ruleset.version}` : ruleset.version}
                      </option>
                    ))}
                  </select>
                  {/* THE MEDIATOR REQUIREMENT (SPEC-0005 W1), beside the
                      ruleset and pinned with it: neither choice preselected,
                      for the ruleset's reason — the regime is the issuer's to
                      state, either way, never a default nobody picked. */}
                  <fieldset className="flex items-center gap-2 text-xs">
                    <legend className="sr-only">Mediator</legend>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="mediatorRequired" value="true" required />
                      a mediator is required
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="radio" name="mediatorRequired" value="false" required />
                      not required
                    </label>
                  </fieldset>
                  <input
                    name="mediatorRequirementReason"
                    required
                    maxLength={500}
                    aria-label="Why — the regime, in your words"
                    placeholder="why — the regime, in your words"
                    className="w-64 rounded border border-neutral-300 px-2 py-1 text-xs"
                  />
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

      {selectableRulesets.length === 0 && offerings.some((o) => o.status === "draft") ? (
        <Blocked>
          Compile a ruleset first — publishing needs rules to pin. A live offering records the
          version it was judged against, and that record is permanent.
        </Blocked>
      ) : null}

      {assets.length === 0 ? (
        <Blocked>Record an asset first — an offering allocates part of one.</Blocked>
      ) : marketplaces.length === 0 ? (
        <Blocked>
          Create a marketplace first — an offering is made somewhere.{" "}
          <a href={marketplacesAt(slug)} className="underline underline-offset-4">
            Back to marketplaces
          </a>
          .
        </Blocked>
      ) : (
        <form action={create} className="flex flex-col gap-3">
          <input type="hidden" name="slug" value={slug} />
          <label htmlFor="assetId" className={labelClass}>
            Asset
          </label>
          <select
            id="assetId"
            name="assetId"
            required
            defaultValue={assetChoice.defaultValue}
            className={inputClass}
          >
            {assetChoice.placeholder}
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
            defaultValue={marketChoice.defaultValue}
            className={inputClass}
          >
            {marketChoice.placeholder}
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
