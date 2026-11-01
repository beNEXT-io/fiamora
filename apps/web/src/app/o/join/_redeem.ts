import { SeatRedeemRefusal, redeemSeatInvitation } from "@/modules/platform";
import type { RedeemMessage } from "../_components/words";

/**
 * THE SEAT INVITATION'S REDEEM, DECIDED ONCE (gate chore 3, R-36; rule 9) —
 * for its two callers, each of which clears the hop on the response that ends
 * the acceptance:
 *
 *   `/o/join/redeem`, the route, for a visitor who reaches it signed in and
 *     carrying a hop — the link opened again, or opened by someone who was
 *     signed in already;
 *   sign-in's action, which answers a seat's invitee IN ONE HOP. Its redirect
 *     used to hand the invitee to that route, and in a browser with script
 *     Next follows an action's same-origin redirect on the server
 *     (`createRedirectRenderResult`), copying no `Set-Cookie` back: the route's
 *     303 and the hop's clear never reached the browser, the address bar kept
 *     the route's address, and a refresh redeemed a spent token — "this
 *     invitation has already been accepted" (the founder's walk of desk chore 6;
 *     measured in WebKit against gate chore 3's commit 1).
 *
 * `redeemSeatInvitation` decides: the row by the token's hash, the address
 * against the row's, the seat and the invitation's acceptance in one
 * transaction. Accepted: the asset's page under its operator. Refused: the
 * chooser with the reason's key — the one page every signed-in person can
 * see — and nothing written. An UNTYPED failure is ours, not theirs: rethrown,
 * never reported as a refusal nobody made.
 */
const KEYS: Record<SeatRedeemRefusal["reason"], RedeemMessage> = {
  address: "seat_address",
  accepted: "seat_accepted",
  withdrawn: "seat_withdrawn",
  expired: "seat_expired",
  // A TOKEN THAT NAMES NOTHING is no invitation being redeemed: a guess and a
  // missing hop read the same, so the redeem is no oracle either.
  unknown: "seat_none",
  // W4 (ruling 6.3; addendum 1, F): THE POLICY AT ACCEPTANCE forbids one person
  // holding the issuer and mediator seats — the chooser's sentence, which names
  // no asset; the invitation stays pending for the owner to withdraw or expire.
  duties: "seat_forbidden",
};

/** Where an accepted or a refused seat invitation lands: an address on this origin. */
export async function seatRedeemDestination(input: { token: string; userId: string; email: string }): Promise<string> {
  try {
    const landed = await redeemSeatInvitation(input);
    return `/o/${encodeURIComponent(landed.slug)}/assets/${landed.assetId}`;
  } catch (cause) {
    if (!(cause instanceof SeatRedeemRefusal)) throw cause;
    return `/o?msg=${KEYS[cause.reason]}`;
  }
}
