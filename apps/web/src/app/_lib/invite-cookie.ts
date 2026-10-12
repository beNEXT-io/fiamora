import { cookies } from "next/headers";
import { hardenedCookie } from "@/auth/cookie";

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
 *
 * IT CARRIES THE VENUE TOO, and that is what lets sign-in send the invitee back
 * where they were going. Without it the invite branch redirected to the legacy
 * issuer page (retired in desk chore 1) and the journey dead-ended there with no
 * route back.
 * Smoke never saw it, because smoke drives the next hop by hand.
 *
 * THE VENUE IS NOT DERIVED FROM THE TOKEN, and the reason is the design's own.
 * `readInvitationByToken` would answer "is this a real invitation?" one step
 * after an unauthenticated endpoint refused to — see the join route, which
 * declines to be an oracle for guessing tokens. And it could not work anyway:
 * this whole path stores WITHOUT validating so that exactly one place decides,
 * which means a dud token must still land somewhere. A destination derived from
 * the token has nowhere to send the person holding a mistyped link. The slug is
 * a path segment of a public URL and not a secret; the token beside it is.
 */
const INVITE_COOKIE_TTL_SECONDS = 15 * 60;

/**
 * `<slug>:<token>`, and one delimiter is enough because neither half can contain
 * it — slugs are lower-case alphanumeric with hyphens, tokens are base64url.
 * JSON would buy nothing here except a parse that can throw.
 *
 * VALIDATED ON READ, on `invite-link-cookie.ts`'s precedent: `HttpOnly` stops a
 * script reading a cookie, not a local actor setting one, so a crafted slug must
 * not be able to steer the redirect. Anything that fails this reads as NO
 * INVITE, which lands in the `invite_lost` refusal that already exists and is
 * already tested — a designed path rather than a new failure mode. A cookie
 * written in the older token-only format fails the same way, which at a
 * fifteen-minute TTL is the right amount of ceremony for a format change.
 */
const INVITE_VALUE_PATTERN = /^([a-z0-9-]{1,64}):([A-Za-z0-9_-]{1,200})$/;

export interface InviteHop {
  /** The venue the invitation names. Public, and safe to redirect to. */
  slug: string;
  /** The invitation token. Secret — never put in a URL, a log, or a prop. */
  token: string;
}

export function inviteCookie(): { name: string; options: Record<string, unknown> } {
  // Through `hardenedCookie`, so the `__Host-` prefix, `Secure` and the
  // production refusal are inherited rather than copied. This function used to
  // carry a comment claiming it mirrored `pendingCookie()` exactly; it did not,
  // because it omitted the guard — which is why the derivation now lives in one
  // place and no call site can drift from it again.
  const { name, options } = hardenedCookie(
    "fiamora_invite",
    "an invitation cookie",
    "It carries an invitation token, which admits its holder to a venue.",
  );
  return { name, options: { ...options, maxAge: INVITE_COOKIE_TTL_SECONDS } };
}

/**
 * The stored value, built in one place so the reader's pattern and the writer's
 * format cannot drift apart.
 *
 * A VALUE RATHER THAN A SETTER. There used to be a `setInviteToken` here that
 * called `cookies().set`, and nothing ever called it: the only writer is a route
 * handler, which must set the cookie on its own `NextResponse` rather than
 * through the request-scoped store. It was removed with the rename rather than
 * carried, because an unused setter implies a way of writing this cookie that
 * does not work.
 */
export function inviteCookieValue(hop: InviteHop): string {
  return `${hop.slug}:${hop.token}`;
}

/**
 * The hop, if one is still in progress and still looks like one.
 *
 * A single reader for both halves, so no caller can take the token while
 * skipping the validation that makes the slug safe to redirect to.
 */
export async function readInviteHop(): Promise<InviteHop | null> {
  const store = await cookies();
  const value = store.get(inviteCookie().name)?.value;
  if (!value) return null;

  const match = INVITE_VALUE_PATTERN.exec(value);
  if (!match) return null;

  return { slug: match[1] as string, token: match[2] as string };
}

/** The token alone, for callers that only redeem. */
export async function readInviteToken(): Promise<string | null> {
  return (await readInviteHop())?.token ?? null;
}

/*
 * `clearInviteToken` was here, and nothing ever called it. Its docblock said
 * "Called once redemption has completed — successfully or not", which was the
 * design and never the code: redemption clears the cookie on its own
 * `NextResponse`, because a route handler must, and this store-based version
 * could not have worked there even if something had reached for it.
 *
 * Deleted rather than wired up. The clearing that matters is in
 * `invest/redeem/route.ts` and in sign-out, both through `clearCookie`, and both
 * asserted by `pnpm smoke`.
 */
