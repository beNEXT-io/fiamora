import { createHmac } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SignJWT, exportJWK, generateKeyPair, type JWK } from "jose";
import { createLocalJWKSet } from "jose";
import { createCognitoProvider } from "../providers/cognito";
import { InvalidSignInCodeError } from "../seam";
import type { CognitoEnv } from "../env";
import type { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";

/**
 * SPEC-0001 step 4b — the Cognito provider.
 *
 * NOTHING HERE TOUCHES AWS. The SDK client is injected, and ID tokens are
 * minted with a local key pair whose public half stands in for the pool's
 * JWKS. That was a resolved open question in SPEC-0001: `pnpm test` must never
 * need credentials, or CI needs a cloud account and every contributor needs
 * one too.
 */

const env: CognitoEnv = {
  AWS_REGION: "eu-west-2",
  COGNITO_USER_POOL_ID: "eu-west-2_TESTPOOL",
  COGNITO_CLIENT_ID: "test-client-id",
  COGNITO_CLIENT_SECRET: "test-client-secret",
};

const ISSUER = `https://cognito-idp.${env.AWS_REGION}.amazonaws.com/${env.COGNITO_USER_POOL_ID}`;

let privateKey: CryptoKey;
let publicJwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256", { extractable: true });
  privateKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), alg: "RS256", kid: "test-key" };
});

async function idToken(claims: Record<string, unknown> = {}, overrides: { issuer?: string; audience?: string } = {}) {
  return new SignJWT({ token_use: "id", email: "founder@example.com", email_verified: true, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setSubject("cognito-subject-1")
    .setIssuer(overrides.issuer ?? ISSUER)
    .setAudience(overrides.audience ?? env.COGNITO_CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

/**
 * A LOCAL key set standing in for the pool's JWKS.
 *
 * Note what this is not: a stand-in verifier. An earlier revision injected a
 * reimplemented verifier, which meant the production one had no coverage — the
 * reviewer proved it by deleting its issuer, audience and token_use checks and
 * watching every test stay green. Injecting only the keys means the assertions
 * below run against the real `idTokenVerifier`.
 */
function localKeys() {
  return createLocalJWKSet({ keys: [publicJwk] });
}

function fakeClient(handler: (command: object) => Promise<unknown>) {
  return { send: vi.fn(handler) } as unknown as CognitoIdentityProviderClient;
}

const commandName = (command: object) => command.constructor.name;

describe("cognito provider — starting sign-in", () => {
  it("asks for an email code and returns Cognito's session as the continuation", async () => {
    const client = fakeClient(async (command) => {
      expect(commandName(command)).toBe("InitiateAuthCommand");
      const input = (command as { input: Record<string, unknown> }).input;
      expect(input.AuthFlow).toBe("USER_AUTH");
      expect(input.AuthParameters).toMatchObject({
        USERNAME: "founder@example.com",
        PREFERRED_CHALLENGE: "EMAIL_OTP",
      });
      return { ChallengeName: "EMAIL_OTP", Session: "cognito-session-value" };
    });

    const provider = createCognitoProvider({ client, env, keys: localKeys() });
    await expect(provider.startSignIn({ email: "Founder@Example.com" })).resolves.toEqual({
      continuation: "cognito-session-value",
    });
  });

  it("computes SECRET_HASH the way Cognito does", async () => {
    // Wrong here and every call fails with an opaque NotAuthorizedException, so
    // the algorithm is pinned rather than trusted to the next reader.
    let seen = "";
    const client = fakeClient(async (command) => {
      seen = (command as { input: { AuthParameters: { SECRET_HASH: string } } }).input.AuthParameters
        .SECRET_HASH;
      return { ChallengeName: "EMAIL_OTP", Session: "s" };
    });

    await createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
      email: "founder@example.com",
    });

    const expected = createHmac("sha256", env.COGNITO_CLIENT_SECRET)
      .update("founder@example.com" + env.COGNITO_CLIENT_ID)
      .digest("base64");
    expect(seen).toBe(expected);
  });

  it("enrols an unknown address, then retries — first sign-in is a sign-up", async () => {
    const calls: string[] = [];
    let initiated = 0;
    const client = fakeClient(async (command) => {
      calls.push(commandName(command));
      if (commandName(command) === "InitiateAuthCommand") {
        if (initiated++ === 0) {
          const error = new Error("User does not exist.");
          error.name = "UserNotFoundException";
          throw error;
        }
        return { ChallengeName: "EMAIL_OTP", Session: "after-enrolment" };
      }
      return {};
    });

    const provider = createCognitoProvider({ client, env, keys: localKeys() });
    await expect(provider.startSignIn({ email: "new@example.com" })).resolves.toEqual({
      continuation: "after-enrolment",
    });

    expect(calls).toEqual([
      "InitiateAuthCommand",
      "AdminCreateUserCommand",
      // The password step is not optional: AdminCreateUser alone leaves the
      // account in FORCE_CHANGE_PASSWORD, which blocks the choice-based flow.
      "AdminSetUserPasswordCommand",
      "InitiateAuthCommand",
    ]);
  });

  it("enrols with a suppressed invitation and a verified address", async () => {
    // SUPPRESS because Cognito's invitation email would announce an account the
    // person did not ask for. email_verified because Cognito will not send a
    // code to an unverified address — which is why nothing may treat that flag
    // as evidence the address was proven.
    let attributes: { Name: string; Value: string }[] = [];
    let messageAction = "";
    const client = fakeClient(async (command) => {
      const name = commandName(command);
      if (name === "AdminCreateUserCommand") {
        const input = (command as { input: Record<string, unknown> }).input;
        attributes = input.UserAttributes as { Name: string; Value: string }[];
        messageAction = input.MessageAction as string;
        return {};
      }
      if (name === "InitiateAuthCommand" && attributes.length === 0) {
        const error = new Error("no such user");
        error.name = "UserNotFoundException";
        throw error;
      }
      return { ChallengeName: "EMAIL_OTP", Session: "s" };
    });

    await createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
      email: "new@example.com",
    });

    expect(messageAction).toBe("SUPPRESS");
    expect(attributes).toEqual(
      expect.arrayContaining([
        { Name: "email", Value: "new@example.com" },
        { Name: "email_verified", Value: "true" },
      ]),
    );
  });

  it("survives two first sign-ins racing for the same address", async () => {
    // The loser of the race finds the account already made, which is the
    // outcome it wanted. Without this it gets no email and a dead continuation.
    let initiated = 0;
    const client = fakeClient(async (command) => {
      const name = commandName(command);
      if (name === "InitiateAuthCommand") {
        if (initiated++ === 0) {
          const error = new Error("no such user");
          error.name = "UserNotFoundException";
          throw error;
        }
        return { ChallengeName: "EMAIL_OTP", Session: "s" };
      }
      if (name === "AdminCreateUserCommand") {
        const error = new Error("already exists");
        error.name = "UsernameExistsException";
        throw error;
      }
      return {};
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "racing@example.com",
      }),
    ).resolves.toEqual({ continuation: "s" });
  });

  it("treats NotAuthorizedException as an unknown user too", async () => {
    // What Cognito returns instead of UserNotFoundException when the app client
    // has PreventUserExistenceErrors=ENABLED. Without this, a client recreated
    // by hand would enrol nobody, and every new visitor would be told a code
    // was on its way forever.
    let initiated = 0;
    const client = fakeClient(async (command) => {
      if (commandName(command) === "InitiateAuthCommand") {
        if (initiated++ === 0) {
          const error = new Error("not authorized");
          error.name = "NotAuthorizedException";
          throw error;
        }
        return { ChallengeName: "EMAIL_OTP", Session: "after" };
      }
      return {};
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "hidden@example.com",
      }),
    ).resolves.toEqual({ continuation: "after" });
  });

  it("does not swallow a failure that is NOT an unknown user", async () => {
    // Enrolling in response to any error would create accounts in response to
    // throttling or an outage.
    const client = fakeClient(async () => {
      const error = new Error("Rate exceeded");
      error.name = "TooManyRequestsException";
      throw error;
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "founder@example.com",
      }),
    ).rejects.toThrow(/Rate exceeded/);
  });

  it("refuses a challenge that is not the email code", async () => {
    // A pool configured differently would otherwise hand back a continuation
    // that can never be completed.
    const client = fakeClient(async () => ({ ChallengeName: "PASSWORD", Session: "s" }));

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "founder@example.com",
      }),
    ).rejects.toThrow(/did not issue an email code challenge/);
  });
});

describe("cognito provider — refusing to start when unusable", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes when the pool can be described", async () => {
    const client = fakeClient(async (command) => {
      expect(commandName(command)).toBe("DescribeUserPoolCommand");
      return { UserPool: { Id: env.COGNITO_USER_POOL_ID } };
    });
    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).assertReady(),
    ).resolves.toBeUndefined();
  });

  it("REFUSES to start when the credentials are rejected", async () => {
    // The real incident: a dev server started without AWS_PROFILE. Every
    // address already in the pool signed in perfectly, because InitiateAuth is
    // unauthenticated; every NEW address silently got no code, because
    // enrolment needs an admin API. It looked exactly like an email
    // deliverability problem and was diagnosed as one.
    const client = fakeClient(async () => {
      const error = new Error("The security token included in the request is invalid.");
      error.name = "UnrecognizedClientException";
      throw error;
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).assertReady(),
    ).rejects.toThrow(/Refusing to start.*UnrecognizedClientException/s);
  });

  async function readyError() {
    const client = fakeClient(async () => {
      const error = new Error("expired");
      error.name = "ExpiredTokenException";
      throw error;
    });
    return createCognitoProvider({ client, env, keys: localKeys() })
      .assertReady()
      .catch((cause) => cause);
  }

  it("names the PROFILE and the exact command when one is set", async () => {
    // The two likely causes — no profile, so stale default credentials; or the
    // right profile with an expired session — both surface as the same SDK
    // error. Naming the profile is what tells them apart, and its absence is
    // what made a real incident take an evening.
    //
    // AWS_PROFILE is stubbed rather than read: .env sets it on a developer
    // machine and CI does not, so a test that trusted the ambient value would
    // pass locally and fail in CI, or worse, pass in both while asserting a
    // different branch in each.
    vi.stubEnv("AWS_PROFILE", "some-profile");

    const thrown = await readyError();
    expect(thrown.message).toMatch(/AWS_PROFILE=some-profile/);
    expect(thrown.message).toMatch(/aws sso login --profile some-profile/);
    expect(thrown.message).toMatch(/silently receives no code/);
  });

  it("says so plainly when NO profile is set", async () => {
    vi.stubEnv("AWS_PROFILE", "");

    const thrown = await readyError();
    expect(thrown.message).toMatch(/AWS_PROFILE is not set/);
    expect(thrown.message).toMatch(/\.env/);
  });
});

describe("cognito provider — a credentials failure is not swallowed", () => {
  it("surfaces it instead of pretending a code was sent", async () => {
    // Systemic, not address-specific: no choice of address provokes it, so
    // surfacing leaks nothing — while swallowing hides a total outage behind
    // "your code is on its way".
    const client = fakeClient(async (command) => {
      if (commandName(command) === "InitiateAuthCommand") {
        const error = new Error("invalid token");
        error.name = "UnrecognizedClientException";
        throw error;
      }
      return {};
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "someone@example.com",
      }),
    ).rejects.toThrow(/Cognito rejected our credentials/);
  });

  it("still swallows an unknown user, which IS address-specific", async () => {
    let initiated = 0;
    const client = fakeClient(async (command) => {
      if (commandName(command) === "InitiateAuthCommand") {
        if (initiated++ === 0) {
          const error = new Error("no such user");
          error.name = "UserNotFoundException";
          throw error;
        }
        return { ChallengeName: "EMAIL_OTP", Session: "s" };
      }
      return {};
    });

    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).startSignIn({
        email: "new@example.com",
      }),
    ).resolves.toEqual({ continuation: "s" });
  });
});

describe("cognito provider — completing sign-in", () => {
  async function completing(response: unknown) {
    const client = fakeClient(async (command) => {
      expect(commandName(command)).toBe("RespondToAuthChallengeCommand");
      const input = (command as { input: Record<string, unknown> }).input;
      expect(input.ChallengeName).toBe("EMAIL_OTP");
      expect(input.Session).toBe("continuation-value");
      if (response instanceof Error) throw response;
      return response;
    });
    return createCognitoProvider({ client, env, keys: localKeys() });
  }

  it("sends USERNAME and SECRET_HASH with the challenge response", async () => {
    // Omitted or wrong, Cognito answers NotAuthorizedException, which the
    // provider maps to "invalid code" — so every sign-in would fail and present
    // as the user's fault. Asserted because it is invisible otherwise.
    let responses: Record<string, string> = {};
    const client = fakeClient(async (command) => {
      responses = (command as { input: { ChallengeResponses: Record<string, string> } }).input
        .ChallengeResponses;
      return { AuthenticationResult: { IdToken: await idToken() } };
    });

    await createCognitoProvider({ client, env, keys: localKeys() }).completeSignIn({
      email: "Founder@Example.com",
      code: "123456",
      continuation: "c",
    });

    expect(responses).toMatchObject({
      USERNAME: "founder@example.com",
      EMAIL_OTP_CODE: "123456",
      SECRET_HASH: createHmac("sha256", env.COGNITO_CLIENT_SECRET)
        .update("founder@example.com" + env.COGNITO_CLIENT_ID)
        .digest("base64"),
    });
  });

  it("returns a verified identity from the ID token", async () => {
    const provider = await completing({ AuthenticationResult: { IdToken: await idToken() } });

    await expect(
      provider.completeSignIn({
        email: "founder@example.com",
        code: "123456",
        continuation: "continuation-value",
      }),
    ).resolves.toEqual({
      subject: "cognito-subject-1",
      email: "founder@example.com",
      emailVerified: true,
      issuer: ISSUER,
    });
  });

  it("maps EVERY Cognito failure to one indistinguishable error", async () => {
    // Cognito can tell a wrong code from an expired session from an unknown
    // user. The person typing the code must not be able to.
    for (const name of [
      "CodeMismatchException",
      "NotAuthorizedException",
      "ExpiredCodeException",
      "UserNotFoundException",
      "TooManyFailedAttemptsException",
    ]) {
      const error = new Error(`cognito says: ${name}`);
      error.name = name;
      const provider = await completing(error);

      const thrown = await provider
        .completeSignIn({ email: "founder@example.com", code: "000000", continuation: "continuation-value" })
        .catch((cause) => cause);

      expect(thrown).toBeInstanceOf(InvalidSignInCodeError);
      expect(thrown.message).not.toContain(name);
      expect(thrown.message).not.toContain("cognito");
    }
  });

  it("refuses a challenge answered but not completed", async () => {
    // Correct code, but Cognito wants another factor: not a sign-in.
    const provider = await completing({ ChallengeName: "SMS_OTP", Session: "next" });

    await expect(
      provider.completeSignIn({
        email: "founder@example.com",
        code: "123456",
        continuation: "continuation-value",
      }),
    ).rejects.toBeInstanceOf(InvalidSignInCodeError);
  });
});

describe("cognito provider — ID token verification", () => {
  async function verifyWith(token: string) {
    const client = fakeClient(async () => ({ AuthenticationResult: { IdToken: token } }));
    return createCognitoProvider({ client, env, keys: localKeys() }).completeSignIn({
      email: "founder@example.com",
      code: "123456",
      continuation: "c",
    });
  }

  it("REJECTS an access token from the same pool", async () => {
    // Signed by the same key, so the signature check alone would pass it. Only
    // token_use tells them apart, and an access token carries no verified
    // identity claims.
    await expect(verifyWith(await idToken({ token_use: "access" }))).rejects.toThrow();
  });

  it("REJECTS a token for a different audience", async () => {
    await expect(verifyWith(await idToken({}, { audience: "another-app-client" }))).rejects.toThrow();
  });

  it("REJECTS a token from a different issuer", async () => {
    // A token from someone else's user pool is perfectly valid — just not ours.
    await expect(
      verifyWith(await idToken({}, { issuer: "https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_OTHER" })),
    ).rejects.toThrow();
  });

  it("REJECTS a token signed by an unknown key", async () => {
    const other = await generateKeyPair("RS256", { extractable: true });
    const forged = await new SignJWT({ token_use: "id", email: "attacker@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setSubject("forged")
      .setIssuer(ISSUER)
      .setAudience(env.COGNITO_CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(other.privateKey);

    await expect(verifyWith(forged)).rejects.toThrow();
  });

  it("REJECTS an expired token", async () => {
    const expired = await new SignJWT({ token_use: "id", email: "founder@example.com" })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setSubject("s")
      .setIssuer(ISSUER)
      .setAudience(env.COGNITO_CLIENT_ID)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(privateKey);

    await expect(verifyWith(expired)).rejects.toThrow();
  });

  it("reports emailVerified from the claim, not from the fact a code arrived", async () => {
    const client = fakeClient(async () => ({
      AuthenticationResult: { IdToken: await idToken({ email_verified: false }) },
    }));
    await expect(
      createCognitoProvider({ client, env, keys: localKeys() }).completeSignIn({
        email: "founder@example.com",
        code: "123456",
        continuation: "c",
      }),
    ).resolves.toMatchObject({ emailVerified: false });
  });
});
