import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * CARRIES A SEAT INVITATION'S TOKEN ACROSS THE SIGN-IN ROUND TRIP (SPEC-0005
 * W3 §2, §4.7) — the invitee's, written by `/o/join`, read by `/o/join/redeem`
 * and by sign-in's seat branch, and spent by the redeem on every outcome it
 * judges (addendum 1, ruling 2).
 *
 * ITS OWN COOKIE, never the marketplace's hop with a kind: the two hops have
 * different lives and different ends — a venue to join, a seat to take — and
 * a value that could be either would make every reader ask which.
 *
 * THE TOKEN ALONE. A seat's destination is the invitation's asset under its
 * operator, which the redeem reads from the row the token names; nothing here
 * needs to be redirected to before that, so nothing else is stored.
 *
 * TRANSPORT-SCOPED TTL, the marketplace hop's fifteen minutes and NOT the
 * invitation's seven days: it measures one hop through a form. In
 * `HARDENED_COOKIES`, so signing out clears it (ruling 3); a person who signs
 * out on the wrong address opens the link again — the token stays valid until
 * accepted, withdrawn or expired.
 */
const SEAT_HOP_TTL_SECONDS = 15 * 60;

/** A token of any shape a link could carry, base64url, bounded — anything else reads as no hop. */
const VALUE_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

export function seatHopCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_seat_hop",
    "a seat-invitation hop cookie",
    "It carries a seat invitation's token, which admits its holder to a seat.",
  );
  return { name, options: { ...options, maxAge: SEAT_HOP_TTL_SECONDS } };
}

/** The token the hop holds, if it still looks like one. */
export async function readSeatHop(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(seatHopCookie().name)?.value ?? "";
  return VALUE_PATTERN.test(value) ? value : null;
}
