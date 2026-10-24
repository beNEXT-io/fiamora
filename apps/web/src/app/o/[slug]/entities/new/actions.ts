"use server";

import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { InvalidRequestError, LegalEntityConflictError, createLegalEntity } from "@/modules/platform";
import { entitiesPath, newEntityPath, operatorFrom } from "../../../_components/operator-form";

/**
 * THE LEGAL ENTITY'S ACT (SPEC-0002 step 6; desk chore 4, §2), moved from the
 * issuance page's first section with its body unchanged: the operator proven
 * from the form (`operatorFrom` — never trusted, never closed over), the
 * entity recorded, and the answer a banner code. A refusal returns to the
 * FORM page, whose own gate answers a refused operator; a success lands on
 * the list, where the new entity is a row.
 *
 * A MODULE-LEVEL ACTION, so there is no render to close over and nothing for
 * the bound-action trap to bind (Framework traps). Every `redirect()` sits
 * outside the `try`, or in its `catch`: `redirect()` works by throwing.
 */

/** Where a refused post lands: the form page of the operator the form named, whose gate then says the one sentence. */
const refused = (slug: string): string => `${newEntityPath(slug)}?msg=no_tenant`;

export async function recordEntity(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");

  // The operator the form names, proven against the person's own standing
  // and role — never trusted, and never closed over (desk chore 1).
  const { desk, slug } = await operatorFrom(formData, actor.userId, refused);

  const ref = String(formData.get("registrationRef") ?? "").trim();

  let created: boolean;
  try {
    const result = await createLegalEntity({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      legalName: String(formData.get("legalName") ?? ""),
      entityKind: String(formData.get("entityKind") ?? ""),
      jurisdiction: String(formData.get("jurisdiction") ?? ""),
      // Absent rather than empty: a natural person has no registration, and
      // "" would be a value the uniqueness rule would try to dedup on.
      ...(ref ? { registrationRef: ref } : {}),
    });
    created = result.created;
  } catch (cause) {
    if (cause instanceof LegalEntityConflictError) redirect(`${newEntityPath(slug)}?msg=entity_conflict`);
    if (cause instanceof InvalidRequestError) redirect(`${newEntityPath(slug)}?msg=entity_invalid`);
    logDriverError("platform", "createLegalEntity", cause);
    redirect(`${newEntityPath(slug)}?msg=failed`);
  }

  redirect(`${entitiesPath(slug)}?msg=${created ? "entity_created" : "entity_exists"}`);
}
