import { redirect } from "next/navigation";
import { setIssuedInviteLink } from "@/app/_lib/invite-link-cookie";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import { CopyInviteLink } from "./copy-invite-link";
import {
  InvalidRequestError,
  type MarketplaceSummary,
  UnknownMarketplaceError,
  createInvitation,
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
} from "../../../_components/shared";
import { issuanceAt, issuanceRefused, operatorFrom } from "../../../_components/operator-form";

/**
 * The operator's half of the door (SPEC-0003 step 2).
 *
 * An invitation is not plumbing: ADR-0013's lawful route to showing a deal is
 * invitation plus certification, so creating one IS the financial-promotion act.
 * It belongs on the issuance surface beside the offerings it will admit people
 * to.
 *
 * THE LINK IS SHOWN FOR MINUTES, NOT FOR ONE RENDER. Only a hash is stored, so
 * once the cookie carrying it expires there is nowhere it could come from — but
 * "shown once" was never true and the Back button proved it, so the screen now
 * says what actually happens. Email delivery is out of scope for the demo (the
 * spine says so); the operator sends the link themselves.
 *
 * Surviving a few minutes is deliberate. It used to survive exactly one render,
 * which meant any other section's redirect destroyed the operator's only chance
 * to copy it — drafting an offering lost the invitation. That papercut is what
 * surfaced the transport problem underneath it.
 */
export function InvitationSection({
  marketplaces,
  msg,
  maskedInviteLink,
  slug,
}: {
  marketplaces: MarketplaceSummary[];
  msg: BannerCode | undefined;
  /**
   * ALREADY MASKED by the page (P43). This component never holds the full link:
   * under `next dev` React Flight serialises a Server Component's props into
   * the page source, so a prop carrying the credential would publish it. The
   * page reads the cookie, masks, and hands down only what is shown.
   */
  maskedInviteLink: string | null;
  /** The operator this page is for: rendered into every form's hidden field, and read back by each action from the form — never from this prop, which would bind the action (desk chore 1). */
  slug: string;
}) {
  async function invite(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");
    // The operator, named apart from the VENUE's slug this action also reads below.
    const { desk, slug: operatorSlug } = await operatorFrom(formData, actor.userId, issuanceRefused);

    /*
     * TWO TRIES AROUND ONE DECISION, and the shape is the fix.
     *
     * `redirect()` is control flow BY EXCEPTION. All of this used to sit in one
     * try, so the refusal below threw a `NEXT_REDIRECT` that the catch caught,
     * matched against neither typed arm, and rewrote into
     * `?msg=failed` — while logging the framework's own control-flow exception
     * as a driver fault. An operator who picked a marketplace that had just been
     * deleted was told "Something went wrong. Try again." about a form they had
     * filled in correctly, and the server console blamed the database.
     *
     * The rule this file now follows: FALLIBLE WORK INSIDE A TRY, EVERY
     * `redirect()` OUTSIDE ONE. The lookup can fail, so it has a try; the
     * creation can fail, so it has a try; deciding whether the venue exists
     * cannot fail, so it sits between them where nothing can catch it.
     *
     * NOT FIXED BY RETHROWING ON `isRedirectError`. That would keep the redirect
     * inside the catch's reach and teach this site to recognise the framework's
     * internal exception — a hand-maintained copy of Next's control flow, at
     * every site that ever needs it. Removing the exposure is smaller and does
     * not rot when Next renames a digest.
     */
    let venues: MarketplaceSummary[];
    try {
      // Looked up rather than read from the `marketplaces` prop.
      //
      // Closing over a render value turns a server action into a BOUND one, and
      // Next then encodes it without the `$ACTION_ID_…` hidden field that an
      // unbound form carries. Invisible in a browser; fatal to anything that
      // selects a form by that field, which is how `pnpm smoke` drives every
      // form in this app. It cost three debugging rounds here.
      venues = await listMarketplaces(desk.tenantId);
    } catch (cause) {
      logDriverError("platform", "listMarketplaces", cause);
      redirect(`${issuanceAt(operatorSlug)}?msg=failed`);
    }

    const marketplaceId = String(formData.get("marketplaceId") ?? "");
    const venue = venues.find((m) => m.id === marketplaceId);
    // THE REFUSAL, decided where nothing can catch it.
    if (!venue) redirect(`${issuanceAt(operatorSlug)}?msg=invite_unknown_marketplace`);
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
      // KEPT, although the check above now short-circuits the ordinary path.
      // `createInvitation` can still raise this in a race — the venue deleted
      // between the list and the create — and a race handler is not dead code
      // just because the happy path stopped reaching it.
      if (cause instanceof UnknownMarketplaceError) {
        redirect(`${issuanceAt(operatorSlug)}?msg=invite_unknown_marketplace`);
      }
      if (cause instanceof InvalidRequestError) redirect(`${issuanceAt(operatorSlug)}?msg=invite_invalid`);
      logDriverError("platform", "createInvitation", cause);
      redirect(`${issuanceAt(operatorSlug)}?msg=failed`);
    }

    // The link goes back in a cookie, and the redirect carries no trace of it.
    //
    // It used to travel as `?link=…`. The argument for that was that the
    // alternative — "holding it server-side to show later" — would be storing a
    // credential to solve a display problem. The dichotomy was false: a
    // short-TTL HttpOnly cookie is neither a URL nor server-side storage, and
    // the URL was the worse of the three. It put a live invitation token in the
    // operator's history, in the access log and in every subsequent `Referer`;
    // manual testing found the dev server had captured it three times over.
    //
    // Kept as a comment rather than quietly swapped, because the reasoning is
    // the part worth having: `verification-ref-cookie.ts` cites "the invitation
    // token's reason" for being a cookie, while the invitation token itself was
    // still going by URL. The newer pattern named the rule and the older site
    // was never swept against it.
    await setIssuedInviteLink(`/m/${slug}/join?invite=${token}`);
    redirect(`${issuanceAt(operatorSlug)}?msg=invite_created`);
  }

  const venue = choiceOf(marketplaces.length, "Select a marketplace…");

  return (
    <Section
      title="Invitations"
      hint="Invite an investor to one marketplace. The link works once, for that address only."
    >
      <Banner code={bannerFor(msg, "invite_")} />

      {maskedInviteLink ? (
        <div className="flex flex-col gap-2 rounded border border-neutral-300 p-3">
          <span className="text-xs text-neutral-600">
            Copy this now — it disappears from this screen after a few minutes and
            cannot be retrieved afterwards.
          </span>
          {/* MASKED, NOT SHOWN (P43). The link is a live credential and this
              page is screenshotted, left open and viewed-source. The mask is
              enough to recognise what was copied; the full link travels only
              on click, from the route `CopyInviteLink` names, and never as a
              prop to anything — see the page for why "anything" includes this
              Server Component. */}
          <code className="break-all font-mono text-xs">{maskedInviteLink}</code>
          <CopyInviteLink />
        </div>
      ) : null}

      {marketplaces.length === 0 ? (
        <Blocked>Create a marketplace first — an invitation is to one venue.</Blocked>
      ) : (
        <form action={invite} className="flex flex-col gap-3">
          <input type="hidden" name="slug" value={slug} />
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
