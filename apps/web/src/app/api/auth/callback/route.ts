import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  createSession,
  identityProvider,
} from "@/auth";

/**
 * BFF: complete sign-in. Redeems the token through the seam, then issues the
 * app session cookie. The provider's tokens are never written to the response.
 */

const querySchema = z.object({
  token: z.string().min(1).max(512),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({ token: url.searchParams.get("token") });

  if (!parsed.success) {
    return NextResponse.redirect(new URL("/sign-in?error=invalid_link", url.origin));
  }

  let session;
  try {
    const identity = await identityProvider().redeemSignInLink({ token: parsed.data.token });
    session = await createSession(identity);
  } catch {
    // Unknown, expired and already-redeemed all land here and look identical.
    return NextResponse.redirect(new URL("/sign-in?error=invalid_link", url.origin));
  }

  const response = NextResponse.redirect(new URL("/signed-in", url.origin));
  response.cookies.set(SESSION_COOKIE, session.value, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: session.maxAge,
  });
  return response;
}
