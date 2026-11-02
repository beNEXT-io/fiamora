"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { InvalidAmountError } from "@/modules/ledger";
import { InvalidRequestError, UnknownAssetError, UnknownMarketplaceError, createOffering } from "@/modules/platform";
import { assetPath, entitiesPath, issuerOrAdminFrom, newOfferingPath, operatorFrom } from "../../../../../_components/operator-form";
import { isStorableTokenCount } from "../../../../../_components/shared";

/**
 * THE OFFERING'S ACT (SPEC-0002 step 6; desk chore 4, §3), moved from the
 * issuance page's offering section with its refusals unchanged — less the
 * asset picker: the asset is the one in the form page's address, carried in
 * the hidden `assetId`.
 *
 * THE ASSET IS THE MODULE'S TO PROVE: `createOffering` reads it under the
 * desk's tenant, and one that is not this desk's is `UnknownAssetError` —
 * `offering_unknown_asset` on the entities list, since its own form page
 * would only say the page is not here. A refusal about the offering returns
 * to the form page with its banner; a success lands on the asset's
 * Offerings tab, where the draft is a row with its publish form.
 */

/** A posted asset id, if it has an id's shape — the only shape that may stand in an address. */
const assetIdOf = (formData: FormData): string | null => {
  const parsed = z.string().uuid().safeParse(formData.get("assetId"));
  return parsed.success ? parsed.data : null;
};

export async function draftOffering(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");

  const assetId = assetIdOf(formData);
  // A refused poster is answered by the form page it posted from, whose gate says the one sentence. W4 (ruling 6.5):
  // THE ISSUER SEAT DRAFTS ON ITS OWN ASSET, beside the owner or an admin — admitted on the asset the form names. A form
  // naming no asset has no seat to admit: the operator's gate alone, and the entities list says so.
  const { desk, slug } =
    assetId === null
      ? await operatorFrom(formData, actor.userId, (named) => `${entitiesPath(named)}?msg=no_tenant`)
      : await issuerOrAdminFrom(formData, actor.userId, assetId, (named) => `${newOfferingPath(named, assetId)}?msg=no_tenant`);
  if (assetId === null) redirect(`${entitiesPath(slug)}?msg=offering_unknown_asset`);
  const form = newOfferingPath(slug, assetId);

  const tokens = String(formData.get("tokensOffered") ?? "");
  if (!isStorableTokenCount(tokens)) redirect(`${form}?msg=offering_invalid`);

  try {
    await createOffering({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      assetId,
      marketplaceId: String(formData.get("marketplaceId") ?? ""),
      name: String(formData.get("name") ?? ""),
      // Entered in pounds; `createOffering` hands it to ledger.parseMoney,
      // which is the only thing that knows what a pound divides into.
      pricePerToken: String(formData.get("pricePerToken") ?? ""),
      tokensOffered: BigInt(tokens),
    });
  } catch (cause) {
    if (cause instanceof UnknownAssetError) redirect(`${entitiesPath(slug)}?msg=offering_unknown_asset`);
    if (cause instanceof UnknownMarketplaceError) redirect(`${form}?msg=offering_unknown_marketplace`);
    if (cause instanceof InvalidRequestError || cause instanceof InvalidAmountError) redirect(`${form}?msg=offering_invalid`);
    logDriverError("platform", "createOffering", cause);
    redirect(`${form}?msg=failed`);
  }

  redirect(`${assetPath(slug, assetId, "offerings")}&msg=offering_created`);
}
