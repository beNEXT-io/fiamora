import { createHash, randomBytes } from "node:crypto";
import { InvalidSignInTokenError, type IdentityProvider, type VerifiedIdentity } from "../seam";

/**
 * LOCAL DEVELOPMENT AND TEST PROVIDER — NEVER PRODUCTION.
 *
 * Accepts any email address and prints the sign-in link to the server console
 * instead of sending it. That is, by construction, an unauthenticated login for
 * anyone who can read the logs.
 *
 * It is therefore guarded the same way ADR-0010's role check is guarded: by
 * refusing to construct, not by a comment saying "dev only". A stub identity
 * provider reachable in production is not a degraded auth system — it is no
 * auth system, with a login form on top.
 */

const TOKEN_TTL_MS = 15 * 60 * 1000;

interface PendingLink {
  email: string;
  expiresAt: number;
}

export interface StubProviderOptions {
  /** Where sign-in links point. */
  baseUrl: string;
  /** Overridable so tests can capture links instead of printing them. */
  deliver?: (input: { email: string; url: string }) => void;
  /** Overridable so tests can exercise expiry without waiting. */
  now?: () => number;
  /** Overridable so tests get an isolated store instead of the shared one. */
  store?: Map<string, PendingLink>;
}

const STORE_KEY = Symbol.for("fiamora.auth.stub.pendingLinks");

function sharedStore(): Map<string, PendingLink> {
  const holder = globalThis as typeof globalThis & {
    [STORE_KEY]?: Map<string, PendingLink>;
  };
  holder[STORE_KEY] ??= new Map<string, PendingLink>();
  return holder[STORE_KEY];
}

export function createStubProvider(options: StubProviderOptions): IdentityProvider {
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
  // module scope means /api/auth/request-link and /api/auth/callback keep
  // SEPARATE stores: every link is issued into one map and looked up in
  // another, and every sign-in fails as "invalid link". Unit tests do not catch
  // this because they hold one provider instance — only running the app does.
  //
  // Per-instance state would also not survive across serverless invocations,
  // but the stub is refused in production by construction, so dev is the only
  // environment that has to work.
  const pending = options.store ?? sharedStore();
  const now = options.now ?? (() => Date.now());
  const deliver =
    options.deliver ??
    (({ email, url }) => {
      // The console IS this provider's delivery channel — see the file header.
      console.info(`\n  [auth:stub] sign-in link for ${email}\n  ${url}\n`);
    });

  return {
    name: "stub",

    async requestSignInLink({ email }) {
      const token = randomBytes(32).toString("base64url");
      pending.set(token, { email, expiresAt: now() + TOKEN_TTL_MS });

      const url = new URL("/api/auth/callback", options.baseUrl);
      url.searchParams.set("token", token);
      deliver({ email, url: url.toString() });
    },

    async redeemSignInLink({ token }) {
      const link = pending.get(token);
      if (!link) throw new InvalidSignInTokenError();

      // Single-use: delete before validating expiry, so a replay of an expired
      // token cannot be distinguished from a replay of a fresh one by timing.
      pending.delete(token);
      if (link.expiresAt <= now()) throw new InvalidSignInTokenError();

      const identity: VerifiedIdentity = {
        // Derived from the email rather than random, so the same address is the
        // same subject across server restarts. A stub whose subjects churn
        // would make step 5's idempotent provisioning (A2) look broken in dev
        // for a reason that has nothing to do with step 5.
        subject: stableSubjectFor(link.email),
        email: link.email,
        emailVerified: true,
        issuer: "urn:fiamora:stub",
      };
      return identity;
    },
  };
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
