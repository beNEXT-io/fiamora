import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { currencyLabel } from "@/modules/ledger";
import {
  AssetNameTaken,
  type AssetSummary,
  InvalidRequestError,
  type LegalEntitySummary,
  UnknownLegalEntityError,
  createAsset,
  getTenantForUser,
} from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Blocked,
  Section,
  bannerFor,
  choiceOf,
  emptyClass,
  isStorableTokenCount,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

/**
 * What `createAsset` applies when the form names no currency, stated here so
 * the screen and the module cannot drift apart silently. Not sent as a field —
 * see the note beside it in the form.
 */
const DEFAULT_DENOMINATION = "GBP";

/**
 * One fungible class of security, issued by exactly one entity (ADR-0012).
 *
 * Grouped by issuer rather than listed flat: ordinaries and a bond from the
 * same company are two assets, and an issuer heading is what makes that legible
 * the moment a second one exists. The demo shows one; the shape does not assume
 * it.
 */
export function AssetSection({
  assets,
  entities,
  msg,
}: {
  assets: AssetSummary[];
  entities: LegalEntitySummary[];
  msg: BannerCode | undefined;
}) {
  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    const supply = String(formData.get("totalSupply") ?? "");
    if (!isStorableTokenCount(supply)) redirect("/signed-in/issuance?msg=asset_invalid");

    let created: boolean;
    try {
      const result = await createAsset({
        tenantId: owned.id,
        actorUserId: actor.userId,
        legalEntityId: String(formData.get("legalEntityId") ?? ""),
        name: String(formData.get("name") ?? ""),
        instrumentType: String(formData.get("instrumentType") ?? ""),
        // Token units, so BigInt — a Number would lose precision on a large
        // supply, and the string came straight off a form field.
        totalSupply: BigInt(supply),
      });
      created = result.created;
    } catch (cause) {
      if (cause instanceof AssetNameTaken) redirect("/signed-in/issuance?msg=asset_name_taken");
      if (cause instanceof UnknownLegalEntityError) {
        redirect("/signed-in/issuance?msg=asset_unknown_entity");
      }
      if (cause instanceof InvalidRequestError) redirect("/signed-in/issuance?msg=asset_invalid");
      logDriverError("platform", "createAsset", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect(`/signed-in/issuance?msg=${created ? "asset_created" : "asset_exists"}`);
  }

  // One issuer means no choice to make; two or more means the form must not
  // answer on the operator's behalf. See `choiceOf`.
  const issuer = choiceOf(entities.length, "Select an issuer…");

  const byEntity = entities.map((entity) => ({
    entity,
    owned: assets.filter((asset) => asset.legalEntityId === entity.id),
  }));

  return (
    <Section
      title="Assets"
      hint="A class of security an entity has issued. Total supply is how much exists; offerings allocate from it."
    >
      <Banner code={bannerFor(msg, "asset_")} />

      {assets.length > 0 ? (
        <ul className="flex flex-col gap-3 text-sm">
          {byEntity
            .filter((group) => group.owned.length > 0)
            .map((group) => (
              <li key={group.entity.id} className="flex flex-col gap-2">
                <span className="text-xs font-medium text-neutral-500">
                  {group.entity.legalName}
                </span>
                <ul className="flex flex-col gap-2">
                  {group.owned.map((asset) => (
                    <li
                      key={asset.id}
                      className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded border border-neutral-300 p-3"
                    >
                      <span className="flex-1 font-medium">{asset.name}</span>
                      <span className="text-xs text-neutral-600">
                        {asset.instrumentType.replace("_", " ")}
                      </span>
                      <span className="font-mono text-xs text-neutral-600">
                        {asset.totalSupply.toLocaleString("en-GB")} tokens
                      </span>
                      {/* Shown, not implied. Every offering of this asset must
                          price in this currency (ADR-0012 invariant 4), so it
                          is a term of the instrument rather than a display
                          preference — and the reader should not have to assume
                          it from the price on a different row. */}
                      {/* One expression, not `{code} ({symbol})`: React splits
                          adjacent dynamic and static text with `<!-- -->`
                          markers, so the label a reader sees as one phrase
                          would not exist as one string in the markup — which
                          the smoke test discovered by failing to find it. */}
                      <span className="text-xs text-neutral-600">
                        {`${asset.denominationCurrency} (${currencyLabel(asset.denominationCurrency)})`}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
        </ul>
      ) : (
        <p className={emptyClass}>None yet.</p>
      )}

      {entities.length === 0 ? (
        <Blocked>Record a legal entity first — an asset is issued by someone.</Blocked>
      ) : (
        <form action={create} className="flex flex-col gap-3">
          <label htmlFor="legalEntityId" className={labelClass}>
            Issued by
          </label>
          <select
            id="legalEntityId"
            name="legalEntityId"
            required
            defaultValue={issuer.defaultValue}
            className={inputClass}
          >
            {issuer.placeholder}
            {entities.map((entity) => (
              <option key={entity.id} value={entity.id}>
                {entity.legalName}
              </option>
            ))}
          </select>

          <label htmlFor="assetName" className={labelClass}>
            Asset name
          </label>
          <input id="assetName" name="name" required maxLength={200} className={inputClass} />
          <p className="-mt-1 text-xs text-neutral-500">
            One issuer cannot have two asset classes with the same name — it would make every
            statement that names an asset ambiguous.
          </p>

          <label htmlFor="instrumentType" className={labelClass}>
            Instrument
          </label>
          <select
            id="instrumentType"
            name="instrumentType"
            required
            defaultValue="equity_share"
            className={inputClass}
          >
            <option value="equity_share">Equity share</option>
            <option value="bond_note">Bond / note</option>
            <option value="fund_unit">Fund unit</option>
            <option value="revenue_share">Revenue share</option>
            <option value="other">Other</option>
          </select>

          <label htmlFor="totalSupply" className={labelClass}>
            Total supply (tokens)
          </label>
          <input
            id="totalSupply"
            name="totalSupply"
            required
            inputMode="numeric"
            pattern="[0-9]+"
            className={`${inputClass} font-mono`}
          />

          {/* Stated rather than chosen. The model puts the choice with the
              issuer (ADR-0012), but a picker over currencies the platform
              cannot settle would let someone record an asset whose offerings
              can never be published — so the choosing UI arrives with the first
              non-GBP offerable currency, and until then this says plainly what
              the default is instead of leaving it to be discovered later.

              Text, not a hidden input: the module applies the same default, and
              a field the form never varies is a value pretending to be a
              decision. */}
          <p className="text-xs text-neutral-500">
            {`Denominated in ${DEFAULT_DENOMINATION} (${currencyLabel(DEFAULT_DENOMINATION)})`} — the
            currency every offering of this asset must be priced in.
          </p>

          <button type="submit" className={submitClass}>
            Record asset
          </button>
        </form>
      )}
    </Section>
  );
}
