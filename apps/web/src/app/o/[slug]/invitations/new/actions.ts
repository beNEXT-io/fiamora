"use server";

import { redirect } from "next/navigation";
import { setIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { InvalidRequestError, type MarketplaceSummary, UnknownMarketplaceError, createInvitation, listMarketplaces } from "@/modules/platform";
import { invitationsPath, newInvitationPath, operatorFrom } from "../../../_components/operator-form";

/**
 * THE INVITATION'S ACT (SPEC-0003 step 2; desk chore 4, §5), moved from the
 * issuance page's invitation section with its body unchanged — the
 * operator's half of the door. A refusal returns to the form page with its
 * banner; a success lands on the list, which then shows the issued link's
 * mask.
 *
 * TWO TRIES AROUND ONE DECISION, and the shape is the fix: FALLIBLE WORK
 * INSIDE A TRY, EVERY `redirect()` OUTSIDE ONE. The venues' lookup can fail,
 * so it has a try; the creation can fail, so it has a try; deciding whether
 * the venue exists cannot, so it sits between them where nothing can catch
 * it. (All of it in one try once rewrote the refusal's `NEXT_REDIRECT` into
 * `failed` and blamed the database.)
 *
 * THE LINK GOES BACK IN A COOKIE, and the redirect carries no trace of it: a
 * short-TTL HttpOnly cookie is neither a URL nor server-side storage, and the
 * URL was the worse of the three (`invite-link-cookie.ts`).
 */

/** Where a refused post lands: the form page of the operator the form named, whose gate says the one sentence. */
const refused = (slug: string): string => `${newInvitationPath(slug)}?msg=no_tenant`;

export async function inviteInvestor(formData: FormData): Promise<void> {
  const actor = await getSession();
  if (!actor) redirect("/sign-in");
  // The operator, named apart from the VENUE's slug this action also reads below.
  const { desk, slug: operatorSlug } = await operatorFrom(formData, actor.userId, refused);

  let venues: MarketplaceSummary[];
  try {
    // Looked up, never read from a render: a closure over one would bind the action.
    venues = await listMarketplaces(desk.tenantId);
  } catch (cause) {
    logDriverError("platform", "listMarketplaces", cause);
    redirect(`${newInvitationPath(operatorSlug)}?msg=failed`);
  }

  const marketplaceId = String(formData.get("marketplaceId") ?? "");
  const venue = venues.find((m) => m.id === marketplaceId);
  // THE REFUSAL, decided where nothing can catch it.
  if (!venue) redirect(`${newInvitationPath(operatorSlug)}?msg=invite_unknown_marketplace`);
  const slug = venue.slug;

  let token: string;
  try {
    const created = await createInvitation({
      tenantId: desk.tenantId,
      actorUserId: actor.userId,
      marketplaceId,
      email: String(formData.get("email") ?? ""),
    });
    token = created.token;
  } catch (cause) {
    // KEPT for the race: the venue deleted between the list and the create.
    if (cause instanceof UnknownMarketplaceError) redirect(`${newInvitationPath(operatorSlug)}?msg=invite_unknown_marketplace`);
    if (cause instanceof InvalidRequestError) redirect(`${newInvitationPath(operatorSlug)}?msg=invite_invalid`);
    logDriverError("platform", "createInvitation", cause);
    redirect(`${newInvitationPath(operatorSlug)}?msg=failed`);
  }

  await setIssuedInviteLink(`/m/${slug}/join?invite=${token}`);
  redirect(`${invitationsPath(operatorSlug)}?msg=invite_created`);
}
