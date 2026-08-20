import { type NextRequest, NextResponse } from "next/server";
import { inviteCookie, inviteCookieValue } from "@/app/_lib/invite-cookie";

/**
 * Where an invitation link lands (SPEC-0003 step 2).
 *
 * A ROUTE HANDLER, not a page, for a reason the framework decides: a Server
 * Component may not set a cookie during render — only an action or a route
 * handler can. The first thing an invitation must do is take the token out of
 * the URL and put it somewhere HttpOnly, so this cannot be a page.
 *
 * It does exactly two things: store the hop, and send the invitee on to the
 * venue's gated surface. After this single hop the token appears in no further
 * URL, so it stops accumulating in history, access logs and `Referer` headers
 * for the rest of the journey — it travelled in an emailed link once, which is
 * unavoidable, and repeating it through three redirects is not.
 *
 * THE VENUE IS STORED BESIDE THE TOKEN, and this is the only place that knows
 * it without asking: the slug is right there in the path. Sign-in needs it to
 * send the invitee back here afterwards, and deriving it from the token instead
 * would ask the question this handler deliberately refuses to answer. See
 * `invite-cookie.ts` for the full argument.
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
    // Still no validation of either half — the reader's pattern decides whether
    // what lands here is usable, and `redeemInvitation` decides whether the
    // token is real. A slug this handler cannot store is one the router already
    // matched, so the only thing that could fail the pattern is a value nobody
    // reached this route with.
    response.cookies.set(cookie.name, inviteCookieValue({ slug, token }), cookie.options);
  }

  return response;
}
