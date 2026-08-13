import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "@/auth";

/**
 * BFF: sign out. POST rather than GET so a link or image tag on another site
 * cannot log a user out, and so it is not prefetched.
 */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/sign-in", new URL(request.url).origin), {
    status: 303,
  });
  response.cookies.set(SESSION_COOKIE, "", { ...SESSION_COOKIE_OPTIONS, maxAge: 0 });
  return response;
}
