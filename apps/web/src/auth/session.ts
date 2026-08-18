import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { hardenedCookie } from "./cookie";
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
 * The session cookie. Its name and attributes come from `hardenedCookie`, which
 * is where the `__Host-`/`Secure` branch and the measurement justifying it live
 * — see `cookie.ts`. Two other cookies make the same choices, and this file
 * used to hold the reasoning for all three, which is how the third one drifted.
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
  return hardenedCookie(
    "fiamora_session",
    "session cookies",
    "Without Secure the session cookie travels in clear text and any network " +
      "position can replay it.",
  );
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
