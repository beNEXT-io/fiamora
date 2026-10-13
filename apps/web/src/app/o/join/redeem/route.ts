import { type NextRequest, NextResponse } from "next/server";
import { readSeatHop, seatHopCookie } from "@/app/_lib/seat-hop-cookie";
import { getSession } from "@/auth";
import { clearCookie } from "@/auth/cookie";
import { SeatRedeemRefusal, redeemSeatInvitation } from "@/modules/platform";
import type { RedeemMessage } from "../../_components/words";

/**
 * THE ONE PLACE A SEAT INVITATION IS DECIDED (SPEC-0005 W3 §2, §4.7) — the
 * mirror of `/m/[slug]/invest/redeem`, for a person who signed in a moment
 * ago and for one who was signed in already.
 *
 *   no session → `/sign-in?flow=seat`, the hop left standing for the round
 *     trip: sign-in's seat branch routes straight back here.
 *   no hop → the chooser, `seat_none`.
 *   otherwise → `redeemSeatInvitation`: the row by the token's hash, the
 *     session's address against the row's, the seat and the invitation's
 *     acceptance in one transaction. Accepted: the asset's page under its
 *     operator. Refused: the chooser with the reason's key — the one page
 *     every signed-in person can see — and nothing written.
 *
 * THE HOP IS SPENT ON EVERY OUTCOME IT JUDGED (addendum 1, ruling 2), as the
 * marketplace's is: a token that has been judged is spent whichever way the
 * judgment went, and the link opened again costs nothing. An UNTYPED failure
 * is ours, not theirs: rethrown, never reported as a refusal we did not make.
 */
const KEYS: Record<SeatRedeemRefusal["reason"], RedeemMessage> = {
  address: "seat_address",
  accepted: "seat_accepted",
  withdrawn: "seat_withdrawn",
  expired: "seat_expired",
  // A TOKEN THAT NAMES NOTHING is no invitation being redeemed: a guess and a
  // missing hop read the same, so the redeem is no oracle either.
  unknown: "seat_none",
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const origin = request.nextUrl.origin;
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/sign-in?flow=seat", origin), 303);

  const token = await readSeatHop();
  if (!token) return NextResponse.redirect(new URL("/o?msg=seat_none", origin), 303);

  const spend = (to: URL) => {
    const response = NextResponse.redirect(to, 303);
    clearCookie(response.cookies, seatHopCookie());
    return response;
  };

  try {
    const landed = await redeemSeatInvitation({ token, userId: session.userId, email: session.email });
    return spend(new URL(`/o/${encodeURIComponent(landed.slug)}/assets/${landed.assetId}`, origin));
  } catch (cause) {
    if (!(cause instanceof SeatRedeemRefusal)) throw cause;
    const to = new URL("/o", origin);
    to.searchParams.set("msg", KEYS[cause.reason]);
    return spend(to);
  }
}
