/**
 * THE AUTH SEAM (ADR-0008).
 *
 * Everything above this interface — routes, sessions, `platform` — depends on
 * these types and nothing else. Cognito, Auth0 and the local stub all sit
 * below it. That is what makes the ADR-0008 fallback a provider swap rather
 * than a rewrite, and it is the reason the seam is defined before any provider
 * exists.
 *
 * Two methods, not an OIDC redirect pair, because we build our own auth UI for
 * white-label (ADR-0008) and because "send a link / redeem a token" is the
 * shape Cognito custom-auth and Auth0 passwordless genuinely share. Modelling
 * the authorization-code redirect here would leak one provider's flow into the
 * contract.
 *
 * Provider tokens, JWKS, claims and SDK types stop at this boundary. If a
 * Cognito-shaped value ever appears above it, the fallback has been lost.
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

export interface IdentityProvider {
  /** For logging and the A-series tests. Not a behavioural switch. */
  readonly name: string;

  /**
   * Sends a sign-in link to `email`.
   *
   * Must NOT reveal whether an account exists — callers always report success.
   * Account enumeration through a sign-in form is the classic leak here.
   */
  requestSignInLink(input: { email: string }): Promise<void>;

  /**
   * Redeems a token from a sign-in link.
   *
   * Throws `InvalidSignInTokenError` when the token is unknown, expired or
   * already used. Tokens are single-use: a magic link in an inbox is a bearer
   * credential, and inboxes get forwarded.
   */
  redeemSignInLink(input: { token: string }): Promise<VerifiedIdentity>;
}

/** Thrown when a sign-in token is unknown, expired, or already redeemed. */
export class InvalidSignInTokenError extends Error {
  readonly name = "InvalidSignInTokenError";

  constructor() {
    // No detail: the caller renders this to an anonymous visitor, and
    // distinguishing "expired" from "never existed" is free information.
    super("That sign-in link is not valid. Request a new one.");
  }
}
