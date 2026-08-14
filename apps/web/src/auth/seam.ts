/**
 * THE AUTH SEAM (ADR-0008).
 *
 * Everything above this interface — routes, sessions, `platform` — depends on
 * these types and nothing else. The managed provider and the local stub both
 * sit below it. That is what makes the ADR-0008 fallback a provider swap rather
 * than a rewrite, and it is the reason the seam was defined before any provider
 * existed.
 *
 * TWO CALLS, WITH AN OPAQUE CONTINUATION BETWEEN THEM
 *
 * An earlier revision modelled this as "send a link / redeem a token", and
 * claimed that shape was what the managed providers genuinely share. That was
 * wrong, and the first real implementation proved it: the passwordless flow we
 * use returns a session value from its first call that MUST be replayed to its
 * second. A stateless `redeem(token)` cannot express that.
 *
 * The fix is not to leak provider state upward. `continuation` is an opaque
 * string the provider itself minted and only the provider can interpret — the
 * caller stores it, hands it back, and never looks inside. Provider tokens,
 * JWKS, claims and SDK types still stop at this boundary.
 *
 * The alternative — the provider keeping that state internally, keyed by email
 * — was rejected: it works in one process and fails the moment there are two,
 * which the Lambda-first direction in ADR-0007 guarantees there will be.
 */

/** What the application is allowed to know about a signed-in person. */
export interface VerifiedIdentity {
  /** The IdP's stable subject claim. Never an email — emails change. */
  subject: string;
  email: string;
  emailVerified: boolean;
  /** Issuer URL, retained so a provider migration is auditable. */
  issuer: string;
}

export interface StartSignInResult {
  /**
   * Opaque to every caller. Hand it back to `completeSignIn` unchanged.
   *
   * It is a live authentication attempt, so callers must treat it as a
   * credential: short-lived, not logged, and not exposed to the browser in
   * readable form.
   */
  continuation: string;
}

export interface CompleteSignInInput {
  /** The address the attempt was started for, so the provider can bind the two. */
  email: string;
  /** Whatever the person was sent — today a one-time code. */
  code: string;
  continuation: string;
}

export interface IdentityProvider {
  /** For logging and the A-series tests. Not a behavioural switch. */
  readonly name: string;

  /**
   * Fails if this provider is not usable — bad credentials, missing pool,
   * wrong configuration.
   *
   * Called once at boot, alongside the database role check (A16), for the same
   * reason: a mis-wired provider must stop the process rather than degrade into
   * something that half works. Without it, the failure surfaces per-request as
   * "your code is on its way" for a code that was never sent — which is
   * indistinguishable, by design, from success.
   */
  assertReady(): Promise<void>;

  /**
   * Begins sign-in for `email`, sending them a one-time code.
   *
   * Must NOT reveal whether an account exists — callers always report success.
   * Account enumeration through a sign-in form is the classic leak here.
   */
  startSignIn(input: { email: string }): Promise<StartSignInResult>;

  /**
   * Completes sign-in.
   *
   * Throws `InvalidSignInCodeError` when the code is wrong, expired, already
   * used, or does not belong to this continuation. Codes are single-use: a code
   * sitting in an inbox is a bearer credential, and inboxes get forwarded.
   */
  completeSignIn(input: CompleteSignInInput): Promise<VerifiedIdentity>;
}

/** Thrown when a sign-in code is wrong, expired, already redeemed, or mismatched. */
export class InvalidSignInCodeError extends Error {
  readonly name = "InvalidSignInCodeError";

  constructor() {
    // No detail, and one error for every cause. The caller renders this to an
    // anonymous visitor, and distinguishing "expired" from "wrong" from "never
    // existed" is free information for someone guessing.
    super("That sign-in code is not valid. Request a new one.");
  }
}
