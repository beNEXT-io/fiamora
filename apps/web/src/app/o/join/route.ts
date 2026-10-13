import { type NextRequest, NextResponse } from "next/server";
import { seatHopCookie } from "@/app/_lib/seat-hop-cookie";

/**
 * WHERE A SEAT INVITATION'S LINK LANDS (SPEC-0005 W3 §2, §4.7):
 * `/o/join?invite=…`. It stores the token in the seat hop and sends the
 * visitor on to `/o/join/redeem`, the one place that decides — exactly the
 * marketplace's join route's two acts, for the marketplace's reason.
 *
 * A ROUTE HANDLER, because a page may not set a cookie. AT THE DESK'S ROOT,
 * wrapped by no layout: the shell is for a desk, and the visitor may hold no
 * standing anywhere yet. Provisioned slugs carry a six-hex suffix, so no
 * operator can be named `join`.
 *
 * IT VALIDATES NOTHING AND DISCLOSES NOTHING: a real token and a guessed one
 * are answered the same, so this is no oracle for guessing tokens (CLAUDE.md,
 * the landing route that stores a credential). A token past 200 characters is
 * dropped, as the marketplace's join drops it; the redeem then says there is
 * no invitation being redeemed.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("invite");
  const response = NextResponse.redirect(new URL("/o/join/redeem", request.nextUrl.origin), 303);
  if (token && token.length <= 200) {
    const cookie = seatHopCookie();
    response.cookies.set(cookie.name, token, cookie.options);
  }
  return response;
}
