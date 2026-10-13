import { type NextRequest, NextResponse } from "next/server";
import { absoluteIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { readSeatLink, seatLinkCookie } from "@/app/_lib/seat-link-cookie";
import { getSession } from "@/auth";
import { clearCookie } from "@/auth/cookie";
import { authEnv } from "@/auth/env";
import { readSeatInvitationByToken } from "@/modules/platform";
import { SEAT_WORDS } from "../_components/words";

/**
 * THE SEAT LINK, SHOWN ONCE (SPEC-0005 W3 §4.7; addendum 1, ruling 15).
 *
 * The asset page shows a MASK — *the link, for ⟨address⟩ — shown once* — and
 * a plain anchor here. This route reads the link cookie the invite set,
 * confirms the invitation its token names is the one the cookie names (read
 * by the token's hash, as the redeem reads it), and answers ONCE: a plain
 * page with the address and the link, nothing else — no header, no shell —
 * and the cookie cleared in the same response. Asked again, it says the link
 * was shown once, and nothing else. *Shown once* is enforced here because
 * only a route can clear a cookie; the asset page never holds the token.
 *
 * AT THE DESK'S ROOT, beside `/o/invite-link`: it binds no tenant — the
 * cookie is the browser's own, and the token proves the invitation — so a
 * slug would add a gate for a thing the cookie owns. Wrapped by no layout,
 * as every route handler. `no-store`: a cached copy of a credential is a
 * credential with a second home.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in", request.nextUrl.origin), 303);

  const held = await readSeatLink();
  const invitation = held ? await readSeatInvitationByToken(held.token) : null;
  const shown = held !== null && invitation !== null && invitation.id === held.invitationId;
  const lines = shown
    ? [invitation.email, absoluteIssuedInviteLink(`/o/join?invite=${held.token}`, authEnv().AUTH_URL)]
    : [SEAT_WORDS.linkGone];

  const response = new NextResponse(page(lines), {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
  // CLEARED ON EVERY ANSWER: a link shown is spent, and a cookie that names
  // nothing this route will show is nothing to keep.
  if (held) clearCookie(response.cookies, seatLinkCookie());
  return response;
}

/** The whole page: each line its own paragraph, escaped, and nothing else. */
function page(lines: readonly string[]): string {
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#x27;");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"></head><body>${lines
    .map((line) => `<p>${escape(line)}</p>`)
    .join("")}</body></html>`;
}
