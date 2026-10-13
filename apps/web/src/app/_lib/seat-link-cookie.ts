import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * CARRIES A FRESHLY MINTED SEAT LINK FROM THE ACT THAT MINTS IT TO THE ONE
 * PLACE THAT SHOWS IT (SPEC-0005 W3 §4.7; addendum 1, ruling 15) — the
 * operator's, as `fiamora_invite_link` is for a marketplace invitation; the
 * invitee's hop is `fiamora_seat_hop`, a different cookie with a different
 * life.
 *
 * IT NAMES THE INVITATION AND CARRIES ITS TOKEN: `<invitation id>:<token>`.
 * The asset page reads the ID alone — to show a mask on that invitation's
 * asset under that operator, and nowhere else — and never puts the token in
 * its markup, its props or its payload (P43, rule 19). `/o/seat-link`, a
 * route, is what answers with the link: once, clearing this cookie in the
 * same response, because a page cannot clear a cookie and *shown once* is
 * enforced at the one place that can.
 *
 * Minutes long, `hardenedCookie`'s prefix, `Secure`, `HttpOnly` and refusal,
 * and in `HARDENED_COOKIES`, so signing out clears it (ruling 3).
 */
const SEAT_LINK_TTL_SECONDS = 5 * 60;

/**
 * Where the link is shown once: the route at the desk's root
 * (`app/o/seat-link/route.ts`), beside `/o/invite-link`. A PLAIN ANCHOR on the
 * strip reaches it — no client JavaScript on the asset page.
 */
export const SEAT_LINK_ROUTE = "/o/seat-link";

/** An invitation's id and a token of the mint's shape — anything else reads as no link. */
const VALUE_PATTERN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([A-Za-z0-9_-]{43})$/;

export interface SeatLink {
  invitationId: string;
  /** Secret — never put in a URL, a log, a prop or a page that is not the link route's. */
  token: string;
}

export function seatLinkCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_seat_link",
    "an issued seat-invitation link cookie",
    "It carries a live seat invitation's token back to the operator who created it.",
  );
  return { name, options: { ...options, maxAge: SEAT_LINK_TTL_SECONDS } };
}

/** Stores the minted link. Called from the strip's action, where cookie writes are allowed. */
export async function setSeatLink(link: SeatLink): Promise<void> {
  const cookie = seatLinkCookie();
  const store = await cookies();
  store.set(cookie.name, `${link.invitationId}:${link.token}`, cookie.options);
}

/** The link this browser holds, if it holds one that still looks like one. */
export async function readSeatLink(): Promise<SeatLink | null> {
  const store = await cookies();
  const match = VALUE_PATTERN.exec(store.get(seatLinkCookie().name)?.value ?? "");
  return match ? { invitationId: match[1] as string, token: match[2] as string } : null;
}
