import { authEnv } from "./env";

/**
 * The one place a cookie's transport hardening is decided.
 *
 * Three cookies claim the `__Host-` prefix — the session, the pending sign-in,
 * and the invitation hop — and until this file existed each derived that
 * independently, with a comment saying it "mirrors" one of the others. It did
 * not: `inviteCookie` was the third copy and it silently omitted the production
 * guard, so in production over http the session and the sign-in attempt refused
 * loudly while an invitation token downgraded to a cookie with no `Secure` at
 * all. CLAUDE.md workflow rule 9 exactly — three hand-applied copies, and the
 * one that mattered was the one nobody remembered.
 *
 * THE BRANCH IS NOT A STYLE CHOICE. `__Host-` REQUIRES `Secure`, and a
 * `Secure` cookie is discarded over plain `http://`.
 *
 * An earlier revision of `session.ts` asserted that "browsers treat
 * http://localhost as a secure context, so this still works in development".
 * That is true of Chrome and Firefox and FALSE of Safari and curl, both of
 * which drop the cookie outright — so sign-in appeared to succeed, then bounced
 * straight back to the sign-in page with nothing in the logs to explain it.
 *
 * MEASURED rather than remembered, 2026-08-16, WebKit 26.5 (Safari 26's
 * engine). It still reproduces, and the probe isolates the cause more precisely
 * than the paragraph above did:
 *
 *     over http://localhost   __Host- + Secure  DROPPED
 *                             Secure, no prefix DROPPED
 *                             plain             stored
 *     over https://localhost  all three         stored
 *
 * It is the `Secure` ATTRIBUTE that WebKit refuses over plain http, whatever
 * the cookie is called — `__Host-` is not the trigger, it merely requires
 * `Secure` and inherits the refusal. So the branching below is not a
 * workaround for a prefix quirk; it is the only way to have a session on
 * http at all in that engine.
 *
 * `pnpm smoke:webkit` re-measures this NIGHTLY, and on any PR touching auth,
 * cookies or the routes that set them (`.github/workflows/webkit.yml`) — so the
 * claim cannot quietly rot into folklore. It moved off every-push because
 * installing WebKit's system libraries cost up to five minutes a run while the
 * measurement itself can only change when Apple ships, not when we do.
 *
 * The half that CAN change when we do — whether this code still SENDS the
 * hardened form — is asserted on every PR instead, by `pnpm smoke:https` and by
 * `__tests__/cookie.test.ts`, for all three cookies at once. Sending the right
 * header and having a browser store it are two different claims, and only the
 * second one needs an engine.
 *
 * Over https the hardened form is used and nothing is given up:
 *   `__Host-` pins Path=/ and FORBIDS Domain, which is what stops a session
 *   cookie being scoped to a parent domain and shared across a tenant's
 *   subdomain — the property that matters most for a white-label platform.
 *
 * Over http (local development only) the prefix and `Secure` are dropped,
 * because a cookie the client refuses to store is not a security control.
 * Shipping that combination to production would be, so this refuses to produce
 * it when NODE_ENV is production — and every caller inherits that refusal by
 * construction rather than by remembering to copy it.
 */
export interface HardenedCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
}

/**
 * @param base    the cookie's unprefixed name, e.g. `fiamora_session`
 * @param subject how the refusal names it, e.g. `session cookies`
 * @param stake   one sentence on what is lost without `Secure`, so the error
 *                says why it matters rather than only what it refused
 */
export function hardenedCookie(
  base: string,
  subject: string,
  stake: string,
): { name: string; options: HardenedCookieOptions } {
  const { AUTH_URL } = authEnv();
  const secure = AUTH_URL.startsWith("https://");

  if (!secure && process.env.NODE_ENV === "production") {
    throw new Error(
      `Refusing to issue ${subject} over plain HTTP in production: AUTH_URL ` +
        `is "${AUTH_URL}". ${stake} Set AUTH_URL to https.`,
    );
  }

  return {
    // The prefix is a browser-enforced contract, so it can only be claimed when
    // the cookie actually satisfies it — which is why it is derived here and
    // never written as a literal at a call site.
    name: secure ? `__Host-${base}` : base,
    options: {
      httpOnly: true,
      secure,
      /**
       * Lax, not Strict, for all three.
       *
       * Strict withholds the cookie on ANY inbound top-level navigation,
       * including a marketplace link followed from an email — which would show
       * an already-signed-in person a signed-out page, and would drop the
       * invitation cookie on precisely the navigation it exists to survive.
       * Lax is the weaker of the two and is chosen knowingly; revisit it when
       * there is a state-changing GET anywhere in the app.
       */
      sameSite: "lax",
      path: "/",
    },
  };
}

/**
 * Anything that can write a cookie: the request-scoped store from
 * `next/headers`, or a `NextResponse`'s own jar.
 *
 * Structural rather than a union of the two Next types, because the only thing
 * `clearCookie` needs is the one method — and naming the framework's types here
 * would make this file care which of them a caller happens to hold.
 */
export interface CookieWriter {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
}

/**
 * Expires a cookie, wherever it is being written.
 *
 * The idiom — name, empty value, `maxAge: 0`, and *the cookie's own options* —
 * was hand-copied at six sites. Two of those were dead exports, deleted with
 * this; the rest now call here.
 *
 * SPREADING THE OPTIONS IS THE PART WORTH CENTRALISING, and the part a copy
 * gets wrong. A clear must match the original cookie's `path` and `secure`, or
 * the browser treats it as a different cookie and expires nothing while
 * appearing to succeed. `hardenedCookie` decides those attributes and they vary
 * by origin, so a site that spelled out `{ path: "/", maxAge: 0 }` by hand would
 * work over https and silently fail over http.
 *
 * IT DOES NOT DECIDE *WHICH* COOKIE. Each caller passes its own, because they
 * mean different things: sign-out clears every credential, redemption clears the
 * invitation it just spent, and abandoning a sign-in clears the attempt while
 * deliberately leaving an invitee's hop in place.
 */
export function clearCookie(
  jar: CookieWriter,
  // `object`, not `Record<string, unknown>`: an interface has no implicit index
  // signature, so the typed `PendingCookieOptions` and `HardenedCookieOptions`
  // would be rejected by the stricter spelling while being exactly what callers
  // hold.
  cookie: { name: string; options: object },
): void {
  jar.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
}
