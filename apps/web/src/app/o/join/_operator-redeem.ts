import { OperatorRedeemRefusal, type OperatorRedeemRefusalReason, redeemOperatorInvitation } from "@/modules/platform";
import type { RedeemMessage } from "../_components/words";

/**
 * AN OPERATOR INVITATION'S REDEEM, DECIDED ONCE (SPEC-0005 R1c, stop 4; the
 * seat's `seatRedeemDestination`, one level up; rule 9) — for its two callers,
 * each of which clears the hop on the response that ends the redeem:
 *
 *   `/o/join/operator/redeem`, the route, for a visitor who reaches it signed
 *     in and carrying a hop — the link opened again, or by someone signed in
 *     already;
 *   sign-in's action, which answers the invitee IN ONE HOP — after its `try`,
 *     beside the seat's branch (gate chore 3's R-36: a browser never
 *     completes a route's redirect behind an action's).
 *
 * `redeemOperatorInvitation` decides. Made: the new operator's desk — empty,
 * the owner's. Refused: the chooser with the reason's key, nothing made. An
 * UNTYPED failure is ours, not theirs: rethrown, never reported as a refusal
 * nobody made.
 */
const KEYS: Record<OperatorRedeemRefusalReason, RedeemMessage> = {
  address: "operator_link_address",
  accepted: "operator_link_accepted",
  withdrawn: "operator_link_withdrawn",
  expired: "operator_link_expired",
  // A TOKEN THAT NAMES NOTHING is no invitation being redeemed: a guess and a missing hop read the same — no oracle.
  unknown: "operator_link_none",
  // The slug taken meanwhile — the invitation stays pending for a seat to withdraw and replace.
  slug_taken: "operator_link_taken",
  // Its issuer's seat revoked (addendum 1, C) — the row stays pending, for a live seat to withdraw.
  issuer_revoked: "operator_link_issuer_revoked",
};

/** Where a redeemed or a refused operator invitation lands: an address on this origin. */
export async function operatorRedeemDestination(input: { token: string; userId: string; email: string }): Promise<string> {
  try {
    const made = await redeemOperatorInvitation(input);
    return `/o/${encodeURIComponent(made.slug)}/desk`;
  } catch (cause) {
    if (!(cause instanceof OperatorRedeemRefusal)) throw cause;
    return `/o?msg=${KEYS[cause.reason]}`;
  }
}
