import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * CARRIES AN OPERATOR INVITATION'S TOKEN ACROSS THE SIGN-IN ROUND TRIP
 * (SPEC-0005 R1c, stop 4) — the seat hop one level up (`seat-hop-cookie.ts`):
 * written by `/o/join/operator`, read by `/o/join/operator/redeem` and by
 * sign-in's operator branch, and spent by the redeem on every outcome it
 * judges.
 *
 * ITS OWN COOKIE, never the seat's hop with a kind: an operator to make and a
 * seat to take are different ends, and a value that could be either would
 * make every reader ask which. THE TOKEN ALONE: the redeem reads everything
 * else from the row the token names.
 *
 * TRANSPORT-SCOPED TTL — fifteen minutes, one hop through a form, NOT the
 * invitation's seven days. In `HARDENED_COOKIES`, so signing out clears it; a
 * person who signs out on the wrong address opens the link again.
 */
const OPERATOR_HOP_TTL_SECONDS = 15 * 60;

/**
 * Where an operator invitation's link lands: `/o/join/operator?invite=…`, under
 * the seat's own landing — a segment the reserved slugs already take (F5), so
 * no new word is reserved beside `/o/[slug]`.
 */
export const OPERATOR_JOIN_ROUTE = "/o/join/operator";

/** Where the landing hands the hop on: the one place that decides for a signed-in visitor. */
export const OPERATOR_REDEEM_ROUTE = "/o/join/operator/redeem";

/** A token of any shape a link could carry, base64url, bounded — anything else reads as no hop. */
const VALUE_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

export function operatorHopCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_operator_hop",
    "an operator-invitation hop cookie",
    "It carries an operator invitation's token, which lets its holder make an operator.",
  );
  return { name, options: { ...options, maxAge: OPERATOR_HOP_TTL_SECONDS } };
}

/** The token the hop holds, if it still looks like one. */
export async function readOperatorHop(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(operatorHopCookie().name)?.value ?? "";
  return VALUE_PATTERN.test(value) ? value : null;
}
