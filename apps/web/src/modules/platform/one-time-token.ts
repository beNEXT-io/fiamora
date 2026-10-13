import { createHash, randomBytes } from "node:crypto";

/**
 * THE ONE-TIME TOKEN, LIVED ONCE (SPEC-0005 W3 §4.5; addendum 1, ruling 13):
 * the mechanics two invitations share — the marketplace's (SPEC-0003) and a
 * seat's (W3). A token is minted once, handed to its caller once, and stored
 * only as its hash; its expiry is a timestamp, judged where it matters and
 * stored as no state. Internal to `platform`: its `index.ts` is the only
 * caller, so the module's door is unchanged (rule 5).
 */

/**
 * A token and its stored form. 32 random bytes as base64url — 43 characters —
 * so guessing is infeasible; the caller puts the token in a link and forgets
 * it, and keeps the hash.
 */
export function mintToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

/**
 * SHA-256, hex. The stored form of a token and the value the GUC carries.
 *
 * Not a password hash, and deliberately not one: bcrypt/argon exist to make
 * GUESSING expensive for low-entropy secrets. This token is 32 random bytes —
 * guessing is already infeasible — and the read path needs a deterministic
 * lookup by hash, which a salted KDF cannot give. What this buys is that a
 * database dump yields no working credential.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Computed, not stored (SPEC-0003 B2b): the only writer of a stored `expired`
 * would be a job nothing has, so the flag would sit permanently false. At its
 * instant a token is expired — the boundary belongs to the past.
 */
export function judgeExpiry(expiresAt: Date, now: Date): "in date" | "expired" {
  return expiresAt.getTime() <= now.getTime() ? "expired" : "in date";
}
