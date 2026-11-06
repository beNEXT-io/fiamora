import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

/**
 * CARRIES A FRESHLY ISSUED OPERATOR-INVITATION LINK FROM THE ACT THAT ISSUES
 * IT TO THE ONE PLACE THAT SHOWS IT (SPEC-0005 R1c, stop 4) — the seat link's
 * mechanism one level up (`seat-link-cookie.ts`): the platform person's, back
 * from *Create the invitation*; the invitee's hop is `fiamora_operator_hop`, a
 * different cookie with a different life.
 *
 * IT NAMES THE INVITATION AND CARRIES ITS TOKEN: `<invitation id>:<token>`.
 * The invitations page reads the ID alone — to show a mask on that
 * invitation, and nowhere else — and never puts the token in its markup, its
 * props or its payload (rule 19). `/console/operator-link`, a route, is what
 * answers with the link: once, clearing this cookie in the same response.
 *
 * Minutes long, `hardenedCookie`'s prefix, `Secure`, `HttpOnly` and refusal,
 * and in `HARDENED_COOKIES`, so signing out clears it.
 */
const OPERATOR_LINK_TTL_SECONDS = 5 * 60;

/** Where the link is shown once: a route in the console, reached by a plain anchor — no client JavaScript. */
export const OPERATOR_LINK_ROUTE = "/console/operator-link";

/** An invitation's id and a token of the mint's shape — anything else reads as no link. */
const VALUE_PATTERN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([A-Za-z0-9_-]{43})$/;

export interface OperatorLink {
  invitationId: string;
  /** Secret — never put in a URL, a log, a prop or a page that is not the link route's. */
  token: string;
}

export function operatorLinkCookie(): { name: string; options: Record<string, unknown> } {
  const { name, options } = hardenedCookie(
    "fiamora_operator_link",
    "an issued operator-invitation link cookie",
    "It carries a live operator invitation's token back to the platform person who issued it.",
  );
  return { name, options: { ...options, maxAge: OPERATOR_LINK_TTL_SECONDS } };
}

/** Stores the issued link. Called from the invitation's action, where cookie writes are allowed. */
export async function setOperatorLink(link: OperatorLink): Promise<void> {
  const cookie = operatorLinkCookie();
  const store = await cookies();
  store.set(cookie.name, `${link.invitationId}:${link.token}`, cookie.options);
}

/** The link this browser holds, if it holds one that still looks like one. */
export async function readOperatorLink(): Promise<OperatorLink | null> {
  const store = await cookies();
  const match = VALUE_PATTERN.exec(store.get(operatorLinkCookie().name)?.value ?? "");
  return match ? { invitationId: match[1] as string, token: match[2] as string } : null;
}
