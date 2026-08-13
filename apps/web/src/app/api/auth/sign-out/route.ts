import { NextResponse } from "next/server";
import { sessionCookie } from "@/auth";

/**
 * BFF: sign out. POST rather than GET so a link or image tag on another site
 * cannot log a user out, and so it is not prefetched.
 */
export async function POST(request: Request) {
  const response = NextResponse.redirect(new URL("/sign-in", new URL(request.url).origin), {
    status: 303,
  });
  const cookie = sessionCookie();
  response.cookies.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
  return response;
}
