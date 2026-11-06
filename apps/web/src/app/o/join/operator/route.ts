import { type NextRequest, NextResponse } from "next/server";
import { OPERATOR_REDEEM_ROUTE, operatorHopCookie } from "@/app/_lib/operator-hop-cookie";

/**
 * WHERE AN OPERATOR INVITATION'S LINK LANDS (SPEC-0005 R1c, stop 4):
 * `/o/join/operator?invite=…`. It stores the token in the operator hop and
 * sends the visitor on to `/o/join/operator/redeem`, the one place that
 * decides — the seat's landing (`/o/join`) one level up, its two acts.
 *
 * A ROUTE HANDLER, because a page may not set a cookie. UNDER `/o/join`, a
 * segment the console's reserved slugs already take (`RESERVED_SLUGS`, F5),
 * so no new word is reserved beside `/o/[slug]`.
 *
 * IT VALIDATES NOTHING AND DISCLOSES NOTHING: a real token and a guessed one
 * are answered the same — no oracle for guessing tokens (CLAUDE.md, the
 * landing route that stores a credential). A token past 200 characters is
 * dropped; the redeem then says no invitation is being redeemed.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get("invite");
  const response = NextResponse.redirect(new URL(OPERATOR_REDEEM_ROUTE, request.nextUrl.origin), 303);
  if (token && token.length <= 200) {
    const cookie = operatorHopCookie();
    response.cookies.set(cookie.name, token, cookie.options);
  }
  return response;
}
