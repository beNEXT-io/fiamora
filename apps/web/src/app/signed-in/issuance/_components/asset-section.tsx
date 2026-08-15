import { redirect } from "next/navigation";
import { getSession } from "@/auth";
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
  emptyClass,
  isStorableTokenCount,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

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
      const { name, code, constraint } = cause as Record<string, unknown>;
      console.error("[platform] createAsset failed", { name, code, constraint });
      redirect("/signed-in/issuance?msg=failed");
    }

    redirect(`/signed-in/issuance?msg=${created ? "asset_created" : "asset_exists"}`);
  }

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
          <select id="legalEntityId" name="legalEntityId" required className={inputClass}>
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

          <button type="submit" className={submitClass}>
            Record asset
          </button>
        </form>
      )}
    </Section>
  );
}
