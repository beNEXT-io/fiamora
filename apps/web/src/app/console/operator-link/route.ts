import { type NextRequest, NextResponse } from "next/server";
import { absoluteIssuedInviteLink } from "@/app/_lib/invite-link-display";
import { OPERATOR_JOIN_ROUTE } from "@/app/_lib/operator-hop-cookie";
import { operatorLinkCookie, readOperatorLink } from "@/app/_lib/operator-link-cookie";
import { getSession } from "@/auth";
import { clearCookie } from "@/auth/cookie";
import { authEnv } from "@/auth/env";
import { readOperatorInvitationByToken } from "@/modules/platform";
import { consoleAt } from "../_components/console-reads";
import { INVITATIONS_WORDS } from "../_components/words";

/**
 * THE OPERATOR INVITATION'S LINK, SHOWN ONCE (SPEC-0005 R1c, stop 4) — the
 * seat link's route one level up (`/o/seat-link`). The invitations page shows
 * a MASK and a plain anchor here; this route reads the link cookie *Create
 * the invitation* set, confirms the invitation its token names is the one the
 * cookie names (read by the token's hash, as the redeem reads it), and
 * answers ONCE: a plain page with the owner's address and the link, nothing
 * else, and the cookie cleared in the same response. Asked again, it says the
 * link was shown once.
 *
 * THE CONSOLE'S: a session holding a live platform seat, or nothing is shown
 * — the cookie is the issuer's browser's own, and so is the seat. `no-store`:
 * a cached copy of a credential is a credential with a second home.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in", request.nextUrl.origin), 303);
  const seated = (await consoleAt(session.userId)) !== null;

  const held = seated ? await readOperatorLink() : null;
  const invitation = held ? await readOperatorInvitationByToken(held.token) : null;
  // A PENDING INVITATION'S LINK ALONE (the review pass): withdrawn within the cookie's five minutes, it opens nothing,
  // so it is not shown — the route says the link is gone, as for any it will not show.
  const shown = held !== null && invitation !== null && invitation.id === held.invitationId && invitation.state === "pending";
  const lines = shown
    ? [invitation.ownerEmail, absoluteIssuedInviteLink(`${OPERATOR_JOIN_ROUTE}?invite=${held.token}`, authEnv().AUTH_URL)]
    : [INVITATIONS_WORDS.linkGone];

  const response = new NextResponse(page(lines), {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
  // CLEARED ON EVERY ANSWER A SEAT GETS: a link shown is spent, and a cookie that names nothing this route will show is nothing to keep.
  if (held) clearCookie(response.cookies, operatorLinkCookie());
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
