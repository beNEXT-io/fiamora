import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
  createSession,
  identityProvider,
} from "@/auth";
import {
  getOrCreateUserFromOidc,
  provisionTenantForUser,
  recordTenantCreated,
} from "@/modules/platform";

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

    // Provisioning is idempotent, so this runs on every sign-in, not only the
    // first (A1/A2). `recordTenantCreated` is called unconditionally too — see
    // its doc comment: gating it on `created` would mean a crash between the
    // two commits leaves a tenant with no creation record, permanently.
    const { userId } = await getOrCreateUserFromOidc(identity);
    const { tenantId } = await provisionTenantForUser({ userId, email: identity.email });
    await recordTenantCreated({
      tenantId,
      userId,
      name: identity.email.split("@")[0] ?? "tenant",
    });

    session = await createSession({ ...identity, userId });
  } catch (error) {
    // Unknown, expired and already-redeemed links all land here and look
    // identical. Provisioning failures do too — the visitor learns nothing
    // either way, but they must be visible to us.
    console.error("[auth] sign-in callback failed", error);
    return NextResponse.redirect(new URL("/sign-in?error=invalid_link", url.origin));
  }

  const response = NextResponse.redirect(new URL("/signed-in", url.origin));
  response.cookies.set(SESSION_COOKIE, session.value, {
    ...SESSION_COOKIE_OPTIONS,
    maxAge: session.maxAge,
  });
  return response;
}
