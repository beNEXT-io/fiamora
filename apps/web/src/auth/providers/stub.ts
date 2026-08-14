import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  InvalidSignInCodeError,
  type CompleteSignInInput,
  type IdentityProvider,
  type VerifiedIdentity,
} from "../seam";

/**
 * LOCAL DEVELOPMENT AND TEST PROVIDER — NEVER PRODUCTION.
 *
 * Accepts any email address and prints the sign-in code to the server console
 * instead of sending it. That is, by construction, an unauthenticated login for
 * anyone who can read the logs.
 *
 * It is therefore guarded the same way ADR-0010's role check is guarded: by
 * refusing to construct, not by a comment saying "dev only". A stub identity
 * provider reachable in production is not a degraded auth system — it is no
 * auth system, with a login form on top.
 */

const CODE_TTL_MS = 15 * 60 * 1000;

interface PendingSignIn {
  email: string;
  code: string;
  expiresAt: number;
}

export interface StubProviderOptions {
  /** Overridable so tests can capture codes instead of printing them. */
  deliver?: (input: { email: string; code: string }) => void;
  /** Overridable so tests can exercise expiry without waiting. */
  now?: () => number;
  /** Overridable so tests get an isolated store instead of the shared one. */
  store?: Map<string, PendingSignIn>;
}

const STORE_KEY = Symbol.for("fiamora.auth.stub.pendingSignIns");

function sharedStore(): Map<string, PendingSignIn> {
  const holder = globalThis as typeof globalThis & {
    [STORE_KEY]?: Map<string, PendingSignIn>;
  };
  holder[STORE_KEY] ??= new Map<string, PendingSignIn>();
  return holder[STORE_KEY];
}

export function createStubProvider(options: StubProviderOptions = {}): IdentityProvider {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing to construct the stub identity provider in production: it grants " +
        "a session to any email address without verifying anything (ADR-0008). " +
        "Set AUTH_PROVIDER=cognito.",
    );
  }

  // Shared via globalThis, not module scope.
  //
  // Next gives each route its own module instance in dev, so a Map held in
  // module scope means the two halves of sign-in keep SEPARATE stores: every
  // code is issued into one map and looked up in another, and every sign-in
  // fails as invalid. Unit tests do not catch this because they hold one
  // provider instance — only running the app does.
  //
  // Per-instance state would also not survive across serverless invocations,
  // but the stub is refused in production by construction, so dev is the only
  // environment that has to work.
  const pending = options.store ?? sharedStore();
  const now = options.now ?? (() => Date.now());
  const deliver =
    options.deliver ??
    (({ email, code }) => {
      // The console IS this provider's delivery channel — see the file header.
      console.info(`\n  [auth:stub] sign-in code for ${email}\n  ${code}\n`);
    });

  return {
    name: "stub",

    // Nothing to be wrong with: no network, no credentials. The one thing that
    // could be — running in production — is refused at construction above.
    async assertReady() {},

    async startSignIn({ email }) {
      // The continuation is the store key, which is why it must be
      // unguessable: possessing it plus the code is the whole credential.
      const continuation = randomBytes(32).toString("base64url");
      // EIGHT digits, matching what Cognito actually sends. The stub used six,
      // which meant dev and CI agreed with each other and disagreed with the
      // only provider that matters — and the form's own validation rejected
      // every real code. A stub that models the wrong shape is worse than no
      // stub, because it makes the wrong shape look verified.
      const code = randomInt(0, 100_000_000).toString().padStart(8, "0");

      pending.set(continuation, { email, code, expiresAt: now() + CODE_TTL_MS });
      deliver({ email, code });

      return { continuation };
    },

    async completeSignIn({ email, code, continuation }: CompleteSignInInput) {
      const attempt = pending.get(continuation);
      if (!attempt) throw new InvalidSignInCodeError();

      // Single-use, and deleted BEFORE any of the checks below: a replay of an
      // expired or wrong-code attempt must not be distinguishable from a replay
      // of a fresh one, including by timing.
      pending.delete(continuation);

      if (attempt.expiresAt <= now()) throw new InvalidSignInCodeError();
      // The continuation is bound to the address it was issued for, so one
      // person's live attempt cannot be completed for somebody else's account.
      if (attempt.email.toLowerCase() !== email.toLowerCase()) throw new InvalidSignInCodeError();
      if (!codesMatch(attempt.code, code)) throw new InvalidSignInCodeError();

      const identity: VerifiedIdentity = {
        // Derived from the email rather than random, so the same address is the
        // same subject across server restarts. A stub whose subjects churn
        // would make step 5's idempotent provisioning (A2) look broken in dev
        // for a reason that has nothing to do with step 5.
        subject: stableSubjectFor(attempt.email),
        email: attempt.email,
        emailVerified: true,
        issuer: "urn:fiamora:stub",
      };
      return identity;
    },
  };
}

/**
 * Constant-time comparison. The stub is dev-only, but a six-digit code is a
 * small enough space that comparing it with `===` here would teach the wrong
 * pattern to whatever gets written next to it.
 */
function codesMatch(expected: string, supplied: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A stable, UUID-shaped subject derived from the address. Dev only. */
function stableSubjectFor(email: string): string {
  const hash = createHash("sha256").update(`fiamora:stub:${email.toLowerCase()}`).digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `8${hash.slice(17, 20)}`,
    hash.slice(20, 32),
  ].join("-");
}
