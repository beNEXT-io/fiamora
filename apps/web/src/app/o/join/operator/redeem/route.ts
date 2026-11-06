import { type NextRequest, NextResponse } from "next/server";
import { operatorHopCookie, readOperatorHop } from "@/app/_lib/operator-hop-cookie";
import { getSession } from "@/auth";
import { clearCookie } from "@/auth/cookie";
import { operatorRedeemDestination } from "../../_operator-redeem";

/**
 * AN OPERATOR INVITATION DECIDED FOR A VISITOR WHO REACHES IT SIGNED IN
 * (SPEC-0005 R1c, stop 4; the reading, F8) — the seat's `/o/join/redeem` one
 * level up. The decision is `operatorRedeemDestination`'s, spelled once and
 * shared with sign-in's action:
 *
 *   no session → `/sign-in?flow=operator`, the hop left standing for the
 *     round trip: sign-in's operator branch decides it there;
 *   no hop → the chooser, `operator_link_none`;
 *   otherwise → the decision's address — the new operator's desk, or the
 *     chooser with the refusal's key.
 *
 * THE HOP IS SPENT ON EVERY OUTCOME IT JUDGED, as the seat's is; an UNTYPED
 * failure is ours: it propagates, and the hop is left as it was.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in?flow=operator", origin), 303);

  const token = await readOperatorHop();
  if (!token) return NextResponse.redirect(new URL("/o?msg=operator_link_none", origin), 303);

  const destination = await operatorRedeemDestination({ token, userId: session.userId, email: session.email });
  const response = NextResponse.redirect(new URL(destination, origin), 303);
  clearCookie(response.cookies, operatorHopCookie());
  return response;
}
