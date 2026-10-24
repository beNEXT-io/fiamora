"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  AssetNameTaken,
  AssetSupplyAboveCeilingError,
  InvalidRequestError,
  UnknownLegalEntityError,
  createAsset,
  listLegalEntities,
} from "@/modules/platform";
import { entitiesPath, entityPath, newAssetPath, operatorFrom } from "../../../../../_components/operator-form";
import { isStorableTokenCount } from "../../../../../_components/shared";

/**
 * THE ASSET'S ACT (SPEC-0002 step 6; desk chore 4, §2), moved from the
 * issuance page's asset section with its refusals unchanged — less the
 * issuer picker: the issuer is the entity in the form page's address,
 * carried in the hidden `legalEntityId`.
 *
 * THE ENTITY IS PROVED, NOT TRUSTED (the order §11): read among the desk's
 * own entities (`listLegalEntities` under its tenant) before anything is
 * written. One that is not this desk's — another operator's, nobody's, not an
 * id — is `asset_unknown_entity` on the entities list: its own form page
 * would only say the page is not here. The module refuses it too
 * (`UnknownLegalEntityError`, kept for the race in which the entity goes
 * between the check and the write).
 *
 * A refusal about the asset returns to the form page with its banner; a
 * success lands on the entity's page, where the asset is a card. Every
 * `redirect()` outside the `try`, or in its `catch`.
 */

/** A posted entity id, if it has an id's shape — the only shape that may stand in an address. */
const entityIdOf = (formData: FormData): string | null => {
  const parsed = z.string().uuid().safeParse(formData.get("legalEntityId"));
  return parsed.success ? parsed.data : null;
};

export async function recordAsset(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");

  const entityId = entityIdOf(formData);
  // A refused operator is answered by the form page it posted from, whose gate says the one sentence.
  const { desk, slug } = await operatorFrom(formData, actor.userId, (named) =>
    entityId === null ? `${entitiesPath(named)}?msg=no_tenant` : `${newAssetPath(named, entityId)}?msg=no_tenant`,
  );

  // THE ISSUER, PROVED AGAINST THE DESK — each refusal decided outside the `try`, where nothing can catch it.
  if (entityId === null) redirect(`${entitiesPath(slug)}?msg=asset_unknown_entity`);
  let known: boolean;
  try {
    known = (await listLegalEntities(desk.tenantId)).some((entity) => entity.id === entityId);
  } catch (cause) {
    logDriverError("platform", "listLegalEntities", cause);
    redirect(`${newAssetPath(slug, entityId)}?msg=failed`);
  }
  if (!known) redirect(`${entitiesPath(slug)}?msg=asset_unknown_entity`);

  const supply = String(formData.get("totalSupply") ?? "");
  if (!isStorableTokenCount(supply)) redirect(`${newAssetPath(slug, entityId)}?msg=asset_invalid`);

  let created: boolean;
  try {
    const result = await createAsset({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      legalEntityId: entityId,
      name: String(formData.get("name") ?? ""),
      instrumentType: String(formData.get("instrumentType") ?? ""),
      // Token units, so BigInt — a Number would lose precision on a large
      // supply, and the string came straight off a form field.
      totalSupply: BigInt(supply),
    });
    created = result.created;
  } catch (cause) {
    if (cause instanceof AssetNameTaken) redirect(`${newAssetPath(slug, entityId)}?msg=asset_name_taken`);
    // Ruling 21: refused at declaration, and the banner names the ceiling.
    if (cause instanceof AssetSupplyAboveCeilingError) redirect(`${newAssetPath(slug, entityId)}?msg=asset_supply_ceiling`);
    if (cause instanceof UnknownLegalEntityError) redirect(`${entitiesPath(slug)}?msg=asset_unknown_entity`);
    if (cause instanceof InvalidRequestError) redirect(`${newAssetPath(slug, entityId)}?msg=asset_invalid`);
    logDriverError("platform", "createAsset", cause);
    redirect(`${newAssetPath(slug, entityId)}?msg=failed`);
  }

  redirect(`${entityPath(slug, entityId)}?msg=${created ? "asset_created" : "asset_exists"}`);
}
