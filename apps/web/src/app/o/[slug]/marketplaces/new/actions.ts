"use server";

import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { InvalidRequestError, SlugTakenError, createMarketplace } from "@/modules/platform";
import { marketplacesPath, newMarketplacePath, operatorFrom } from "../../../_components/operator-form";

/**
 * THE MARKETPLACE'S ACT (SPEC-0001 step 6, demo beat 2; desk chore 4, §5),
 * moved from the Marketplaces page with its body unchanged. A9/A10 are a
 * redirect with a clean answer, never a 500 and never a Postgres message: a
 * refusal back to the FORM page in its `?error=` code (the page's query-code
 * style, kept — the brief §8), a success to the list with `?created=1`.
 *
 * ONE NAME, ONE MEANING (desk chore 1, addendum 1, item 4): the operator
 * travels in the hidden `slug` and is proven from it (`operatorFrom`); the
 * new venue's public address is the form's `venue` field. A `tenantId` field
 * is simply not looked at.
 */

/** Where a refused post lands: the form page of the operator the form named, whose gate says the one sentence. */
const refused = (slug: string): string => `${newMarketplacePath(slug)}?error=no_tenant`;

export async function createVenue(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");
  const { desk, slug } = await operatorFrom(formData, actor.userId, refused);

  let outcome: { created: boolean };
  try {
    outcome = await createMarketplace({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      name: String(formData.get("name") ?? ""),
      // The venue's address, from its own field (addendum 1, item 4).
      slug: String(formData.get("venue") ?? ""),
      logoUrl: String(formData.get("logoUrl") ?? ""),
      primaryColor: String(formData.get("primaryColor") ?? ""),
    });
  } catch (cause) {
    if (cause instanceof SlugTakenError) redirect(`${newMarketplacePath(slug)}?error=slug_taken`);
    if (cause instanceof InvalidRequestError) redirect(`${newMarketplacePath(slug)}?error=invalid`);
    // Narrowed rather than logged whole — see `logDriverError` for what the narrowing keeps out of the log.
    logDriverError("platform", "createMarketplace", cause);
    redirect(`${newMarketplacePath(slug)}?error=failed`);
  }

  // The module is idempotent for the caller's own slug so a crashed attempt
  // can repair its event; at the UI that is still a duplicate, and says so.
  redirect(outcome.created ? `${marketplacesPath(slug)}?created=1` : `${newMarketplacePath(slug)}?error=slug_exists`);
}
