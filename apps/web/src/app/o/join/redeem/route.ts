import { type NextRequest, NextResponse } from "next/server";
import { readSeatHop, seatHopCookie } from "@/app/_lib/seat-hop-cookie";
import { getSession } from "@/auth";
import { clearCookie } from "@/auth/cookie";
import { seatRedeemDestination } from "../_redeem";

/**
 * A SEAT INVITATION DECIDED FOR A VISITOR WHO REACHES IT SIGNED IN (SPEC-0005
 * W3 §2, §4.7) — the mirror of `/m/[slug]/invest/redeem`. The decision itself
 * is `seatRedeemDestination`'s, spelled once and shared with sign-in's action,
 * which answers a seat's invitee in one hop (gate chore 3, R-36): this route
 * keeps its own two gates and the response that ends the acceptance.
 *
 *   no session → `/sign-in?flow=seat`, the hop left standing for the round
 *     trip: sign-in's seat branch decides it there.
 *   no hop → the chooser, `seat_none`.
 *   otherwise → the decision's address — the asset's page, or the chooser
 *     with the refusal's key.
 *
 * THE HOP IS SPENT ON EVERY OUTCOME IT JUDGED (addendum 1, ruling 2), as the
 * marketplace's is: a token that has been judged is spent whichever way the
 * judgment went, and the link opened again costs nothing. An UNTYPED failure
 * is ours: it propagates, and the hop is left as it was.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in?flow=seat", origin), 303);

  const token = await readSeatHop();
  if (!token) return NextResponse.redirect(new URL("/o?msg=seat_none", origin), 303);

  const destination = await seatRedeemDestination({ token, userId: session.userId, email: session.email });
  const response = NextResponse.redirect(new URL(destination, origin), 303);
  clearCookie(response.cookies, seatHopCookie());
  return response;
}
