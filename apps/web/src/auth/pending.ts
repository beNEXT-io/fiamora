import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { authEnv } from "./env";

/**
 * The in-progress sign-in: the address someone claimed and the provider's
 * opaque continuation, held between "send me a code" and "here is the code".
 *
 * ENCRYPTED, like the session, and for a stronger reason. The continuation is a
 * live authentication attempt — with the code, it is the whole credential — and
 * the payload also carries an unverified email address. A signed-only cookie
 * would put both in readable browser storage.
 *
 * SEPARATE FROM THE SESSION COOKIE on purpose. This one is issued to someone
 * who has proved nothing yet, and it must not be mistakable for proof: it
 * carries no user id, and `readSession` will not accept it because the payloads
 * differ. It is deleted the moment sign-in completes or fails.
 */

/**
 * 10 minutes. Long enough for an email to arrive and be read, short enough that
 * an abandoned attempt is not a credential sitting in a browser all day.
 *
 * Whichever of this and the provider's own expiry is shorter is the one that
 * bites, and today that is this one — the stub's codes last 15 minutes.
 * Neither is the authority: both must pass, and the provider is the only side
 * that can refuse the code itself.
 */
const PENDING_TTL_SECONDS = 10 * 60;

/**
 * Distinguishes this cookie from the session cookie, which is sealed with the
 * SAME derived key. Without it, separation rests on nothing but the two readers
 * happening to demand different claims — so the day someone adds a
 * `continuation` to the session payload, one cookie silently becomes readable
 * as the other and no test notices.
 */
const PENDING_AUDIENCE = "fiamora:pending";

export interface PendingSignIn {
  email: string;
  continuation: string;
}

export function pendingCookie(): { name: string; options: PendingCookieOptions } {
  // Mirrors `sessionCookie()` exactly, including the production guard it
  // applies — see session.ts for why the attributes are derived from AUTH_URL
  // rather than hard-coded.
  const secure = authEnv().AUTH_URL.startsWith("https://");

  if (!secure && process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to issue a pending sign-in cookie over plain HTTP in production: " +
        `AUTH_URL is "${authEnv().AUTH_URL}". It carries a live authentication ` +
        "attempt. Set AUTH_URL to https.",
    );
  }

  return {
    name: secure ? "__Host-fiamora_pending" : "fiamora_pending",
    options: {
      httpOnly: true,
      secure,
      // Lax rather than Strict: the code is typed into a form on our own site,
      // so the completing request is same-site either way, and Lax keeps the
      // attempt alive if the person arrives via a link from their mail client.
      sameSite: "lax",
      path: "/",
      maxAge: PENDING_TTL_SECONDS,
    },
  };
}

export interface PendingCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

function key(): Uint8Array {
  // Same derivation as the session. One secret, one place it is stretched.
  return new Uint8Array(createHash("sha256").update(authEnv().AUTH_SECRET).digest());
}

/**
 * Browsers drop a cookie over roughly 4096 bytes SILENTLY — no error, no
 * warning. The visitor would be redirected to the code form, arrive with no
 * pending attempt, be shown the email box again, and loop forever with nothing
 * in any log to explain it.
 *
 * This is not hypothetical headroom. A real Cognito challenge session measured
 * 1542 characters, which seals to 2339 bytes — comfortable, but under half the
 * budget, and the session's size is the provider's to change, not ours. So the
 * limit is checked rather than assumed, and breaching it is a loud failure.
 */
const MAX_COOKIE_BYTES = 3800;

export async function sealPendingSignIn(
  pending: PendingSignIn,
  options: { now?: number } = {},
): Promise<string> {
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);

  const sealed = await new EncryptJWT({
    email: pending.email,
    continuation: pending.continuation,
  })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(PENDING_AUDIENCE)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + PENDING_TTL_SECONDS)
    .encrypt(key());

  if (sealed.length > MAX_COOKIE_BYTES) {
    throw new PendingSignInTooLargeError(sealed.length);
  }
  return sealed;
}

/** Thrown when a sealed attempt would exceed what a browser will store. */
export class PendingSignInTooLargeError extends Error {
  readonly name = "PendingSignInTooLargeError";
  constructor(size: number) {
    super(
      `The pending sign-in cookie would be ${size} bytes, over the ${MAX_COOKIE_BYTES}-byte ` +
        "limit, and browsers discard an oversized cookie without saying so. The provider's " +
        "continuation has grown; hold it server-side instead of in the cookie.",
    );
  }
}

/**
 * Opens a pending-sign-in cookie. Returns null for anything not currently valid
 * — expired, tampered, wrong key, or simply absent. Callers treat null as "no
 * attempt in progress"; there is no error path that grants access.
 */
export async function readPendingSignIn(
  value: string | undefined,
  options: { now?: number } = {},
): Promise<PendingSignIn | null> {
  if (!value) return null;

  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);

  try {
    const { payload } = await jwtDecrypt(value, key(), {
      audience: PENDING_AUDIENCE,
      currentDate: new Date(nowSeconds * 1000),
    });

    const email = String(payload.email ?? "");
    const continuation = String(payload.continuation ?? "");
    if (!email || !continuation) return null;

    return { email, continuation };
  } catch {
    return null;
  }
}
