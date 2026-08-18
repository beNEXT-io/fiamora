import { type NextRequest, NextResponse } from "next/server";
import { inviteCookie } from "@/app/_lib/invite-cookie";

/**
 * Where an invitation link lands (SPEC-0003 step 2).
 *
 * A ROUTE HANDLER, not a page, for a reason the framework decides: a Server
 * Component may not set a cookie during render — only an action or a route
 * handler can. The first thing an invitation must do is take the token out of
 * the URL and put it somewhere HttpOnly, so this cannot be a page.
 *
 * It does exactly two things: store the token, and send the invitee on to the
 * venue's gated surface. After this single hop the token appears in no further
 * URL, so it stops accumulating in history, access logs and `Referer` headers
 * for the rest of the journey — it travelled in an emailed link once, which is
 * unavoidable, and repeating it through three redirects is not.
 *
 * No validation happens here. The token is not checked, the venue is not
 * checked, and nothing is disclosed either way: a bad token simply produces a
 * pending state and, eventually, a refusal from `redeemInvitation`, which is
 * the one place that decides. Answering "is this a real invitation?" at an
 * unauthenticated endpoint would make this an oracle for guessing tokens.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await params;
  const token = request.nextUrl.searchParams.get("invite");

  const destination = new URL(`/m/${encodeURIComponent(slug)}/invest`, request.nextUrl.origin);
  const response = NextResponse.redirect(destination, 303);

  if (token && token.length <= 200) {
    const cookie = inviteCookie();
    response.cookies.set(cookie.name, token, cookie.options);
  }

  return response;
}
