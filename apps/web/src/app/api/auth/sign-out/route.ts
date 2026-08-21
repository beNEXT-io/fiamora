import { NextResponse } from "next/server";
import { HARDENED_COOKIES } from "@/app/_lib/hardened-cookies";

/**
 * BFF: sign out. POST rather than GET so a link or image tag on another site
 * cannot log a user out, and so it is not prefetched.
 */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/sign-in", new URL(request.url).origin), {
    status: 303,
  });

  /*
   * EVERY hardened cookie, not the two this route happened to know about.
   *
   * It cleared the session and the pending attempt, and left three credentials
   * in the browser: the invitation hop, the verification reference, and the
   * issued invitation link — which holds a live invitation token in the
   * operator's browser. On a shared machine "sign out" left the next person
   * holding something that admits its bearer to a venue.
   *
   * DRIVEN BY THE LIST rather than by a line per cookie, so the fourth was the
   * last one that could be forgotten. The membership rule is the same one
   * `hardenedCookie` applies: if it needed hardening, it is a credential, and a
   * credential does not survive its owner signing out.
   *
   * CLEARED UNCONDITIONALLY, whether or not the request carried it. A clear for
   * an absent cookie costs one header and is a no-op in the browser; a clear
   * that fires only when the value is present is a clear that misses exactly
   * when a stale cookie is scoped or spelled slightly differently from what this
   * request happened to send.
   */
  for (const cookie of HARDENED_COOKIES) {
    const { name, options } = cookie();
    response.cookies.set(name, "", { ...options, maxAge: 0 });
  }
  return response;
}
