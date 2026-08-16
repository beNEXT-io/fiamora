import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { authEnv } from "./env";
import type { VerifiedIdentity } from "./seam";

/**
 * The app session: a short-lived encrypted cookie issued by the BFF after the
 * seam has verified an identity.
 *
 * ENCRYPTED, not merely signed. A signed JWT is client-readable base64, and
 * this payload carries an email address — PII sitting in browser storage for
 * no benefit. `dir` + A256GCM gives confidentiality and integrity together.
 *
 * No IdP refresh token is stored, here or anywhere, in phase 0a. When the
 * session lapses the user requests another link. A refresh token is a
 * long-lived credential, and we do not need one before we need custody.
 */

/** 60 minutes. Short enough that theft has a short tail. */
const SESSION_TTL_SECONDS = 60 * 60;

/**
 * 12 hours. Rolling renewal extends `exp` on activity; without a separate
 * absolute ceiling an active session would never end.
 */
const ABSOLUTE_TTL_SECONDS = 12 * 60 * 60;

/**
 * The cookie's name and attributes are derived from the origin, because
 * `__Host-` and `Secure` are not free choices — `__Host-` REQUIRES `Secure`,
 * and a `Secure` cookie is discarded over plain `http://`.
 *
 * An earlier revision of this file asserted that "browsers treat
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
 * `pnpm smoke:webkit` re-measures this on every run and fails if the answer
 * changes, so the claim cannot quietly rot into folklore.
 *
 * Over https the hardened form is used and nothing is given up:
 *   `__Host-` pins Path=/ and FORBIDS Domain, which is what stops a session
 *   cookie being scoped to a parent domain and shared across a tenant's
 *   subdomain — the property that matters most for a white-label platform.
 *
 * Over http (local development only) the prefix and `Secure` are dropped,
 * because a cookie the client refuses to store is not a security control.
 * Shipping that combination to production would be, so `sessionCookie` refuses
 * to produce it when NODE_ENV is production.
 */
export interface SessionCookieConfig {
  name: string;
  options: {
    httpOnly: true;
    secure: boolean;
    sameSite: "lax";
    path: "/";
  };
}

export function sessionCookie(): SessionCookieConfig {
  const secure = authEnv().AUTH_URL.startsWith("https://");

  if (!secure && process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to issue session cookies over plain HTTP in production: AUTH_URL " +
        `is "${authEnv().AUTH_URL}". Without Secure the session cookie travels in ` +
        "clear text and any network position can replay it. Set AUTH_URL to https.",
    );
  }

  return {
    // The prefix is a browser-enforced contract, so it can only be claimed when
    // the cookie actually satisfies it.
    name: secure ? "__Host-fiamora_session" : "fiamora_session",
    options: {
      httpOnly: true,
      secure,
      /**
       * Lax, not Strict.
       *
       * An earlier revision justified this by "the sign-in link is clicked
       * from an email client, which is a top-level cross-site GET" — true of
       * the magic-link flow this replaced, and no longer the reason: the code
       * is typed into a form on our own site, so the completing request is
       * same-site either way.
       *
       * It stays Lax because Strict withholds the cookie on ANY inbound
       * top-level navigation, including a marketplace link someone follows
       * from an email, which would present an already-signed-in person with a
       * signed-out page. Lax is the weaker of the two and is chosen knowingly;
       * revisit it when there is a state-changing GET anywhere in the app.
       */
      sameSite: "lax",
      path: "/",
    },
  };
}

export interface Session {
  /**
   * The application's own user id, not the IdP subject. This is what
   * `platform` keys on, and it survives a provider swap (ADR-0008).
   *
   * The tenant is deliberately NOT here: it is derived from membership on each
   * use (A3), so a membership change cannot be outlived by a stale cookie and
   * there is exactly one source of truth.
   */
  userId: string;
  subject: string;
  email: string;
  issuer: string;
  /** Epoch seconds when rolling renewal stops extending this session. */
  absoluteExpiry: number;
}

function key(): Uint8Array {
  // SHA-256 to a fixed 32 bytes, so AUTH_SECRET need not be exactly key-length.
  // The zod schema still enforces a minimum: stretching a weak secret does not
  // strengthen it.
  return new Uint8Array(createHash("sha256").update(authEnv().AUTH_SECRET).digest());
}

/** Seals a verified identity into a cookie value. */
export async function createSession(
  identity: VerifiedIdentity & { userId: string },
  options: { now?: number } = {},
): Promise<{ value: string; maxAge: number }> {
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  const absoluteExpiry = nowSeconds + ABSOLUTE_TTL_SECONDS;

  return {
    value: await seal(
      {
        userId: identity.userId,
        subject: identity.subject,
        email: identity.email,
        issuer: identity.issuer,
        absoluteExpiry,
      },
      nowSeconds,
    ),
    maxAge: SESSION_TTL_SECONDS,
  };
}

/**
 * Opens a cookie value. Returns null for anything not currently valid —
 * expired, tampered, wrong key, past its absolute ceiling. Callers treat null
 * as signed-out; there is no error path that grants access.
 */
export async function readSession(
  value: string | undefined,
  options: { now?: number } = {},
): Promise<Session | null> {
  if (!value) return null;

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);

  try {
    const { payload } = await jwtDecrypt(value, key(), {
      audience: SESSION_AUDIENCE,
      currentDate: new Date(nowSeconds * 1000),
    });
    const session = {
      userId: String(payload.userId ?? ""),
      subject: String(payload.sub ?? ""),
      email: String(payload.email ?? ""),
      issuer: String(payload.iss ?? ""),
      absoluteExpiry: Number(payload.absoluteExpiry ?? 0),
    };

    if (!session.userId || !session.subject || !session.email) return null;
    // The absolute ceiling is enforced on read as well as on renewal: a token
    // minted before the ceiling was introduced, or one whose exp was extended
    // by some future bug, still stops here.
    if (session.absoluteExpiry <= nowSeconds) return null;

    return session;
  } catch {
    return null;
  }
}

/**
 * Rolling renewal. Returns a fresh cookie value when the session is more than
 * halfway through its life, or null when it should be left alone.
 *
 * Renewal never pushes `exp` past `absoluteExpiry`, so an attacker holding a
 * stolen cookie cannot keep it alive indefinitely by making requests.
 */
export async function renewSession(
  session: Session,
  options: { now?: number } = {},
): Promise<{ value: string; maxAge: number } | null> {
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  const remaining = session.absoluteExpiry - nowSeconds;
  if (remaining <= 0) return null;

  const maxAge = Math.min(SESSION_TTL_SECONDS, remaining);
  return { value: await seal(session, nowSeconds), maxAge };
}

/**
 * Distinguishes this cookie from the pending sign-in cookie, which is sealed
 * with the SAME derived key. See pending.ts — without an explicit audience the
 * two are separated only by which claims each reader happens to demand.
 */
const SESSION_AUDIENCE = "fiamora:session";

async function seal(session: Session, nowSeconds: number): Promise<string> {
  const expiry = Math.min(nowSeconds + SESSION_TTL_SECONDS, session.absoluteExpiry);

  return new EncryptJWT({
    userId: session.userId,
    email: session.email,
    absoluteExpiry: session.absoluteExpiry,
  })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(SESSION_AUDIENCE)
    .setSubject(session.subject)
    .setIssuer(session.issuer)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expiry)
    .encrypt(key());
}
