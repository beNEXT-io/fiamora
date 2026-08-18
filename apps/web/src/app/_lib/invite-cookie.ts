import { cookies } from "next/headers";
import { authEnv } from "@/auth/env";

/**
 * Carries an invitation token across the sign-in round trip (SPEC-0003 step 2).
 *
 * An invitee arrives holding a token, but must sign in before it can be
 * redeemed — and sign-in is three requests: the email form, the code form, and
 * completion. The token has to survive all three, because provisioning FORKS on
 * it: an invitee must not be given a tenant, and only the token can say which
 * tenant this concerns (`invitations` is tenant-scoped, so an email-keyed lookup
 * across tenants is something `fiamora_app` cannot do and should not be able
 * to).
 *
 * ITS OWN COOKIE, not a field on the pending sign-in. `auth` is a seam that
 * knows about identities and providers; teaching it what an invitation is would
 * couple the module that must stay swappable to a concept it never needs. The
 * pending cookie is also cleared the moment sign-in completes, which is exactly
 * when this value is still required.
 *
 * NOT IN THE URL. The token would otherwise sit in browser history, in server
 * access logs, and in any `Referer` for the whole flow. It travels in an emailed
 * link once, which is unavoidable; repeating it through three redirects is not.
 *
 * TRANSPORT-SCOPED TTL, deliberately NOT the invitation's expiry. An invitation
 * may stand for days; this measures one hop through a form, which takes minutes.
 * Tying them together would keep a credential in the browser long after the
 * journey it belongs to ended.
 */
const INVITE_COOKIE_TTL_SECONDS = 15 * 60;

export function inviteCookie(): { name: string; options: Record<string, unknown> } {
  // Mirrors `pendingCookie()` exactly, including deriving `Secure` and the
  // `__Host-` prefix from AUTH_URL rather than hard-coding them — see
  // session.ts for why that branching exists at all (WebKit refuses `Secure`
  // cookies over http, measured).
  const secure = authEnv().AUTH_URL.startsWith("https://");

  return {
    name: secure ? "__Host-fiamora_invite" : "fiamora_invite",
    options: {
      httpOnly: true,
      secure,
      // Lax, like the pending cookie: the invitee arrives by following a link
      // from their mail client, and Strict would drop the cookie on exactly
      // that navigation.
      sameSite: "lax" as const,
      path: "/",
      maxAge: INVITE_COOKIE_TTL_SECONDS,
    },
  };
}

/** Stores the token for the sign-in hop. */
export async function setInviteToken(token: string): Promise<void> {
  const cookie = inviteCookie();
  const store = await cookies();
  store.set(cookie.name, token, cookie.options);
}

/** The token, if the hop is still in progress. */
export async function readInviteToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(inviteCookie().name)?.value ?? null;
}

/**
 * Clears it. Called once redemption has completed — successfully or not.
 *
 * A spent or refused token left in the browser is a credential nobody needs,
 * and the next sign-in would carry it into a flow it has nothing to do with.
 */
export async function clearInviteToken(): Promise<void> {
  const cookie = inviteCookie();
  const store = await cookies();
  store.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
}
