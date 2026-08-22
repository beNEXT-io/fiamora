import { createHmac, randomBytes } from "node:crypto";
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { logServerError } from "@/log";
import { cognitoEnv, type CognitoEnv } from "../env";
import {
  InvalidSignInCodeError,
  type CompleteSignInInput,
  type IdentityProvider,
  type VerifiedIdentity,
} from "../seam";

/**
 * Amazon Cognito, eu-west-2 (ADR-0008), via NATIVE passwordless email OTP.
 *
 * `USER_AUTH` with `PREFERRED_CHALLENGE: EMAIL_OTP` — no custom-auth Lambda
 * triggers, no KMS key, no SES wiring. That is the ADR-0008 amendment: magic
 * links need all three, which is the work its ~2-day tripwire existed to catch.
 *
 * THE CONTINUATION IS COGNITO'S `Session`. `InitiateAuth` returns it and
 * `RespondToAuthChallenge` requires it, which is the reason the seam has a
 * continuation at all. It stays opaque above this file.
 *
 * EVERY FAILURE BECOMES `InvalidSignInCodeError`. Cognito distinguishes an
 * expired session from a wrong code from an unknown user; the person typing the
 * code must not be able to. One error, no detail — the same rule the stub
 * follows.
 */

/** Cognito's own session expiry for a challenge is minutes, not hours. */
const ID_TOKEN_CLOCK_TOLERANCE_SECONDS = 5;

export interface CognitoProviderOptions {
  /** Injected so tests never construct a real AWS client. */
  client?: CognitoIdentityProviderClient;
  env?: CognitoEnv;
  /**
   * The key source for ID-token verification. Injected in tests as a LOCAL JWK
   * set, so the real `idTokenVerifier` below runs against a key we control.
   *
   * Deliberately not an injected verifier function. An earlier revision let
   * tests supply the whole verifier, which meant the production one — the only
   * thing between a forged token and a session — had no coverage at all:
   * deleting its issuer, audience and token_use checks left every test green.
   */
  keys?: JWTVerifyGetKey;
}

export function createCognitoProvider(options: CognitoProviderOptions = {}): IdentityProvider {
  const env = options.env ?? cognitoEnv();
  const client =
    options.client ?? new CognitoIdentityProviderClient({ region: env.AWS_REGION });
  const verifyIdToken = idTokenVerifier(env, options.keys);

  /**
   * Cognito authenticates the app client itself with an HMAC over the username
   * and client id. Required on every call because the client was created WITH a
   * secret — this is a confidential server-side client, not a browser one.
   */
  function secretHash(username: string): string {
    return createHmac("sha256", env.COGNITO_CLIENT_SECRET)
      .update(username + env.COGNITO_CLIENT_ID)
      .digest("base64");
  }

  async function initiate(email: string) {
    return client.send(
      new InitiateAuthCommand({
        AuthFlow: "USER_AUTH",
        ClientId: env.COGNITO_CLIENT_ID,
        AuthParameters: {
          USERNAME: email,
          PREFERRED_CHALLENGE: "EMAIL_OTP",
          SECRET_HASH: secretHash(email),
        },
      }),
    );
  }

  /**
   * Enrols someone on first sign-in.
   *
   * Two calls, not one: `AdminCreateUser` alone leaves the account in
   * FORCE_CHANGE_PASSWORD, which blocks the choice-based flow. Setting a
   * permanent password moves it to CONFIRMED. The password is random and is
   * never revealed to anyone, including us — it exists because Cognito insists
   * an account has one, not because anything signs in with it. See
   * infra/cognito/setup.sh for why PASSWORD is an allowed factor at all.
   */
  async function enrol(email: string): Promise<void> {
    try {
      await client.send(
        new AdminCreateUserCommand({
          UserPoolId: env.COGNITO_USER_POOL_ID,
          Username: email,
          // SUPPRESS: Cognito's invitation email would announce an account the
          // person did not ask for, and the sign-in code follows immediately.
          MessageAction: "SUPPRESS",
          UserAttributes: [
            { Name: "email", Value: email },
            // The address is not proven yet — the code sent to it is what
            // proves it. Marking it verified is what makes Cognito willing to
            // send there. Nothing may treat this as evidence: see the
            // emailVerified note in the verifier.
            { Name: "email_verified", Value: "true" },
          ],
        }),
      );
    } catch (cause) {
      // Two people starting sign-in for the same new address at once: the loser
      // finds the account already made, which is the outcome it wanted anyway.
      if (errorName(cause) !== "UsernameExistsException") throw cause;
    }

    // ALWAYS, including when the account already existed. If a previous attempt
    // created the user and then failed here, the account is stuck in
    // FORCE_CHANGE_PASSWORD — which blocks the choice-based flow, so that
    // address could never sign in again while being told a code was on its way.
    // Re-running this is what makes the stuck state recoverable.
    await client.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: env.COGNITO_USER_POOL_ID,
        Username: email,
        Password: `${randomBytes(24).toString("base64url")}Aa1!`,
        Permanent: true,
      }),
    );
  }

  return {
    name: "cognito",

    /**
     * Proves at boot that the admin credentials enrolment needs are actually
     * there and actually work.
     *
     * `DescribeUserPool` is chosen because it needs the SAME credentials as
     * `AdminCreateUser` and changes nothing. Checking that credentials merely
     * *resolve* would not do: an expired SSO token resolves fine and fails on
     * use with UnrecognizedClientException.
     *
     * This is not hypothetical. A dev server started without AWS_PROFILE
     * behaved perfectly for every address already in the pool — `InitiateAuth`
     * is an unauthenticated API — and silently failed for every NEW one, which
     * looked exactly like an email deliverability problem and was diagnosed as
     * one.
     */
    async assertReady() {
      try {
        await client.send(
          new DescribeUserPoolCommand({ UserPoolId: env.COGNITO_USER_POOL_ID }),
        );
      } catch (cause) {
        // The profile is named because it is what tells the two likely causes
        // apart. "No profile, so stale default credentials" and "right profile,
        // expired session" both surface as UnrecognizedClientException, and
        // without this line the reader cannot tell which they are looking at.
        const profile = process.env.AWS_PROFILE || undefined;
        throw new Error(
          `Refusing to start: the identity provider is configured but unusable (${errorName(cause)}). ` +
            "Enrolling a new user needs AWS credentials for " +
            `${env.COGNITO_USER_POOL_ID} in ${env.AWS_REGION}. Without them, everyone already in ` +
            "the pool signs in normally and every NEW address silently receives no code.\n" +
            (profile
              ? `  AWS_PROFILE=${profile} — if that is right, the session has probably expired: ` +
                `run \`aws sso login --profile ${profile}\`.`
              : "  AWS_PROFILE is not set, so the default credential chain was used. Set it in " +
                "apps/web/.env (see .env.example) rather than prefixing every command."),
          { cause },
        );
      }
    },

    async startSignIn({ email }) {
      const address = email.toLowerCase();

      let response;
      try {
        response = await initiate(address);
      } catch (cause) {
        // A credentials failure is systemic, not address-specific — no choice of
        // address can provoke it — so letting it propagate tells an attacker
        // nothing, and letting it be swallowed tells the OPERATOR nothing.
        if (isCredentialsFailure(cause)) {
          throw new Error(
            `Cognito rejected our credentials (${errorName(cause)}). New users cannot be ` +
              "enrolled, so no code was sent. Check AWS_PROFILE or run `aws sso login`.",
            { cause },
          );
        }
        if (!meansUnknownUser(cause)) throw cause;
        // First sign-in. Enrolling here is also what keeps the endpoint from
        // enumerating: every address behaves identically because every address
        // ends up existing.
        await enrol(address);
        response = await initiate(address);
      }

      if (response.ChallengeName !== "EMAIL_OTP" || !response.Session) {
        // Cognito answered with something other than the code challenge — a
        // misconfigured pool, most likely. Fail rather than hand back a
        // continuation that cannot be completed.
        throw new Error(
          `Cognito did not issue an email code challenge (got ${response.ChallengeName ?? "no challenge"}).`,
        );
      }

      return { continuation: response.Session };
    },

    async completeSignIn({ email, code, continuation }: CompleteSignInInput) {
      const address = email.toLowerCase();

      let response;
      try {
        response = await client.send(
          new RespondToAuthChallengeCommand({
            ChallengeName: "EMAIL_OTP",
            ClientId: env.COGNITO_CLIENT_ID,
            Session: continuation,
            ChallengeResponses: {
              USERNAME: address,
              EMAIL_OTP_CODE: code,
              SECRET_HASH: secretHash(address),
            },
          }),
        );
      } catch (cause) {
        // Wrong code, expired session, too many attempts, unknown user — all
        // one answer to the caller. But the NAME is logged: without it a wrong
        // client secret or a Cognito outage tells every user their code is
        // wrong and leaves no trace anywhere. The name alone carries no
        // continuation, which is why the error object itself is not logged.
        logServerError("auth", "cognito rejected the challenge response", errorName(cause));
        throw new InvalidSignInCodeError();
      }

      const idToken = response.AuthenticationResult?.IdToken;
      // A challenge answered correctly but not completed (Cognito wants another
      // factor) is not a sign-in.
      if (!idToken) throw new InvalidSignInCodeError();

      return verifyIdToken(idToken);
    },
  };
}

/**
 * Verifies the ID token rather than trusting it.
 *
 * The token arrives over TLS from an API we just called, so this is belt and
 * braces — but it is the same check any other consumer of this identity would
 * have to make, and doing it here means the claims are validated exactly once,
 * at the seam. Signature, issuer, audience, expiry, and `token_use` — the last
 * because an ACCESS token from the same pool is signed by the same key and
 * would otherwise sail through.
 */
export function idTokenVerifier(
  env: CognitoEnv,
  keys?: JWTVerifyGetKey,
): (token: string) => Promise<VerifiedIdentity> {
  const issuer = `https://cognito-idp.${env.AWS_REGION}.amazonaws.com/${env.COGNITO_USER_POOL_ID}`;
  const jwks = keys ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

  return async (token: string) => {
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: env.COGNITO_CLIENT_ID,
      // Pinned: free, and it forecloses an algorithm-confusion attempt against
      // a future key set that is not exclusively RSA.
      algorithms: ["RS256"],
      clockTolerance: ID_TOKEN_CLOCK_TOLERANCE_SECONDS,
    });

    if (payload.token_use !== "id") {
      throw new Error(`Expected an ID token, got token_use=${String(payload.token_use)}.`);
    }

    const subject = payload.sub;
    const email = payload.email;
    if (typeof subject !== "string" || typeof email !== "string") {
      throw new Error("Cognito ID token is missing sub or email.");
    }

    return {
      subject,
      email,
      // Cognito states this per token; we do not assume it from the fact that a
      // code arrived, because a future federated identity would not imply it.
      emailVerified: payload.email_verified === true,
      issuer,
    };
  };
}

function errorName(cause: unknown): string {
  const name = (cause as { name?: unknown })?.name;
  return typeof name === "string" ? name : typeof cause;
}

/**
 * Whether this failure means "we have never seen this address".
 *
 * `NotAuthorizedException` is included because it is what Cognito returns
 * instead of `UserNotFoundException` when the app client has
 * `PreventUserExistenceErrors=ENABLED` — the console default, and the
 * security-recommended setting. `setup.sh` pins LEGACY explicitly, but a client
 * recreated by hand would not, and the failure would be silent: nobody gets
 * enrolled, everybody is told a code is on its way, forever.
 */
/**
 * Whether this failure is about US rather than about the address.
 *
 * These cannot be provoked by choosing a particular address, so surfacing them
 * leaks nothing — while swallowing them hides a total outage behind a cheerful
 * "your code is on its way".
 */
function isCredentialsFailure(cause: unknown): boolean {
  return [
    "UnrecognizedClientException",
    "ExpiredTokenException",
    "InvalidSignatureException",
    "AccessDeniedException",
    "CredentialsProviderError",
    // NotAuthorizedException is deliberately ABSENT: it is what Cognito returns
    // for an unknown user when PreventUserExistenceErrors is ENABLED, so
    // treating it as systemic would break enrolment on a hardened client.
  ].includes(errorName(cause));
}

function meansUnknownUser(cause: unknown): boolean {
  return ["UserNotFoundException", "NotAuthorizedException"].includes(errorName(cause));
}
