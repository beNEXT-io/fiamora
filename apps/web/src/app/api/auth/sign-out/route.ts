import { NextResponse } from "next/server";
import { pendingCookie, sessionCookie } from "@/auth";

/**
 * BFF: sign out. POST rather than GET so a link or image tag on another site
 * cannot log a user out, and so it is not prefetched.
 */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/sign-in", new URL(request.url).origin), {
    status: 303,
  });

  // Both credentials, not just the session. An attempt started before signing
  // out would otherwise survive its full ten minutes in the browser, so the
  // next person at the machine lands on a code box for someone else's address.
  for (const cookie of [sessionCookie(), pendingCookie()]) {
    response.cookies.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
  }
  return response;
}
