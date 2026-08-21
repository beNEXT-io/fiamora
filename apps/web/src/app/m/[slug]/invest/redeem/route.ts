import { clearCookie } from "@/auth/cookie";
import { type NextRequest, NextResponse } from "next/server";
import { inviteCookie, readInviteToken } from "@/app/_lib/invite-cookie";
import { getSession } from "@/auth";
import {
  InvitationAlreadyRedeemedError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationVenueMismatchError,
  UnknownInvitationError,
  redeemInvitation,
} from "@/modules/platform";

/**
 * Where a held invitation is spent (SPEC-0003 step 2, corrected in step 3).
 *
 * A ROUTE HANDLER, and it has to be, for the reason the `join` handler is one: a
 * Server Component may not modify a cookie during render. Redemption's last act
 * is to clear the invite cookie — the token is spent, and a spent credential
 * left in a browser is one the next sign-in would carry into a flow it has
 * nothing to do with — so redemption cannot live in a page.
 *
 * IT DID, until step 3's smoke drove the gated route with a cookie for the first
 * time and got a 500. The unit tests never saw it because they call
 * `redeemInvitation` directly, and step 2's smoke asserted the sign-in fork
 * without ever completing the join through the page. A real invitee would have
 * hit it on their first visit.
 *
 * The page now redirects here when it sees a token, and this hands back a
 * cookie-free URL — so the token appears in no rendered request at all.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await params;
  const invest = new URL(`/m/${encodeURIComponent(slug)}/invest`, request.nextUrl.origin);

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in?flow=invite", request.nextUrl.origin), 303);

  const token = await readInviteToken();
  if (!token) return NextResponse.redirect(invest, 303);

  const cookie = inviteCookie();
  const spend = (to: URL) => {
    const response = NextResponse.redirect(to, 303);
    // Cleared on EVERY outcome, success or refusal. A token that has been
    // judged is spent whichever way the judgment went; leaving a refused one in
    // place would re-run the same refusal on every subsequent page view.
    clearCookie(response.cookies, cookie);
    return response;
  };

  try {
    await redeemInvitation({
      token,
      userId: session.userId,
      email: session.email,
      marketplaceSlug: slug,
    });
  } catch (cause) {
    const code =
      cause instanceof InvitationAlreadyRedeemedError
        ? "invite_used"
        : cause instanceof InvitationExpiredError
          ? "invite_expired"
          : cause instanceof InvitationEmailMismatchError
            ? "invite_wrong_email"
            : cause instanceof InvitationVenueMismatchError
              ? "invite_wrong_venue"
              : cause instanceof UnknownInvitationError
                ? "invite_unknown"
                : null;
    // An untyped failure is ours, not theirs: rethrow rather than reporting a
    // refusal we did not make.
    if (!code) throw cause;
    invest.searchParams.set("msg", code);
    return spend(invest);
  }

  return spend(invest);
}
