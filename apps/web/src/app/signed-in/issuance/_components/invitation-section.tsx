import { redirect } from "next/navigation";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  InvalidRequestError,
  type MarketplaceSummary,
  UnknownMarketplaceError,
  createInvitation,
  getTenantForUser,
  listMarketplaces,
} from "@/modules/platform";
import {
  Banner,
  type BannerCode,
  Blocked,
  Section,
  bannerFor,
  choiceOf,
  inputClass,
  labelClass,
  submitClass,
} from "./shared";

/**
 * The operator's half of the door (SPEC-0003 step 2).
 *
 * An invitation is not plumbing: ADR-0013's lawful route to showing a deal is
 * invitation plus certification, so creating one IS the financial-promotion act.
 * It belongs on the issuance surface beside the offerings it will admit people
 * to.
 *
 * THE LINK IS SHOWN ONCE AND NEVER AGAIN. Only a hash is stored, so this render
 * is the single opportunity to copy it — which is stated on the screen rather
 * than left for someone to discover by reloading. Email delivery is out of scope
 * for the demo (the spine says so); the operator sends the link themselves.
 */
export function InvitationSection({
  marketplaces,
  msg,
  issuedLink,
}: {
  marketplaces: MarketplaceSummary[];
  msg: BannerCode | undefined;
  issuedLink: string | null;
}) {
  async function invite(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in/issuance?msg=no_tenant");

    let token: string;
    let slug: string;
    try {
      const marketplaceId = String(formData.get("marketplaceId") ?? "");
      // Looked up rather than read from the `marketplaces` prop.
      //
      // Closing over a render value turns a server action into a BOUND one, and
      // Next then encodes it without the `$ACTION_ID_…` hidden field that an
      // unbound form carries. Invisible in a browser; fatal to anything that
      // selects a form by that field, which is how `pnpm smoke` drives every
      // form in this app. It cost three debugging rounds here.
      const venues = await listMarketplaces(owned.id);
      const venue = venues.find((m) => m.id === marketplaceId);
      if (!venue) redirect("/signed-in/issuance?msg=invite_unknown_marketplace");
      slug = venue.slug;

      const created = await createInvitation({
        tenantId: owned.id,
        actorUserId: actor.userId,
        marketplaceId,
        email: String(formData.get("email") ?? ""),
      });
      token = created.token;
    } catch (cause) {
      if (cause instanceof UnknownMarketplaceError) {
        redirect("/signed-in/issuance?msg=invite_unknown_marketplace");
      }
      if (cause instanceof InvalidRequestError) redirect("/signed-in/issuance?msg=invite_invalid");
      logDriverError("platform", "createInvitation", cause);
      redirect("/signed-in/issuance?msg=failed");
    }

    // The token travels back in the URL exactly once, to be rendered exactly
    // once. It is never stored in the clear, so there is nowhere else it could
    // come from — and the alternative, holding it server-side to show later,
    // would be storing a credential to solve a display problem.
    redirect(
      `/signed-in/issuance?msg=invite_created&link=${encodeURIComponent(`/m/${slug}/join?invite=${token}`)}`,
    );
  }

  const venue = choiceOf(marketplaces.length, "Select a marketplace…");

  return (
    <Section
      title="Invitations"
      hint="Invite an investor to one marketplace. The link works once, for that address only."
    >
      <Banner code={bannerFor(msg, "invite_")} />

      {issuedLink ? (
        <div className="flex flex-col gap-1 rounded border border-neutral-300 p-3">
          <span className="text-xs text-neutral-600">
            Copy this now — it is shown once and cannot be retrieved.
          </span>
          <code className="break-all font-mono text-xs">{issuedLink}</code>
        </div>
      ) : null}

      {marketplaces.length === 0 ? (
        <Blocked>Create a marketplace first — an invitation is to one venue.</Blocked>
      ) : (
        <form action={invite} className="flex flex-col gap-3">
          <label htmlFor="inviteEmail" className={labelClass}>
            Investor email
          </label>
          <input id="inviteEmail" name="email" type="email" required className={inputClass} />

          <label htmlFor="inviteMarketplace" className={labelClass}>
            Marketplace
          </label>
          <select
            id="inviteMarketplace"
            name="marketplaceId"
            required
            defaultValue={venue.defaultValue}
            className={inputClass}
          >
            {venue.placeholder}
            {marketplaces.map((marketplace) => (
              <option key={marketplace.id} value={marketplace.id}>
                {marketplace.name}
              </option>
            ))}
          </select>

          <button type="submit" className={submitClass}>
            Create invitation
          </button>
        </form>
      )}
    </Section>
  );
}
