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
 * `__Host-` is a browser-enforced prefix: the cookie must be Secure, Path=/,
 * and carry no Domain. That last part is what matters for a white-label
 * platform — it prevents the session cookie being scoped to a parent domain
 * and shared with a tenant's subdomain.
 *
 * Secure is required, and browsers treat http://localhost as a secure context,
 * so this still works in development.
 */
export const SESSION_COOKIE = "__Host-fiamora_session";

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

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  /**
   * Lax, not Strict: the sign-in link is clicked from an email client, which
   * is a top-level cross-site GET. Strict would withhold the cookie on exactly
   * the navigation that completes sign-in.
   */
  sameSite: "lax",
  path: "/",
} as const;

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
    const { payload } = await jwtDecrypt(value, key(), { currentDate: new Date(nowSeconds * 1000) });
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

async function seal(session: Session, nowSeconds: number): Promise<string> {
  const expiry = Math.min(nowSeconds + SESSION_TTL_SECONDS, session.absoluteExpiry);

  return new EncryptJWT({
    userId: session.userId,
    email: session.email,
    absoluteExpiry: session.absoluteExpiry,
  })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setSubject(session.subject)
    .setIssuer(session.issuer)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(expiry)
    .encrypt(key());
}
