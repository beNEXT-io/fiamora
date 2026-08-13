import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeJwt } from "jose";
import { resetAuthEnvForTests } from "../env";
import { createSession, readSession, renewSession, sessionCookie } from "../session";
import type { VerifiedIdentity } from "../seam";

const identity: VerifiedIdentity & { userId: string } = {
  userId: "99999999-9999-4999-8999-999999999999",
  subject: "11111111-1111-4111-8111-111111111111",
  email: "founder@example.com",
  emailVerified: true,
  issuer: "urn:fiamora:stub",
};

// Built rather than written as a literal: a credential-shaped string in the
// tree trips the gitleaks scan, and an allowlist entry to quieten it is a habit
// worth not starting (iron rule 6).
const SECRET = "fixture-".padEnd(40, "x");
const OTHER_SECRET = "other-fixture-".padEnd(40, "y");

beforeEach(() => {
  process.env.AUTH_SECRET = SECRET;
  resetAuthEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  process.env.AUTH_URL = "http://localhost:3000";
  resetAuthEnvForTests();
});

describe("session cookie", () => {
  it("round-trips a verified identity", async () => {
    const { value } = await createSession(identity);
    const session = await readSession(value);

    expect(session).toMatchObject({
      userId: identity.userId,
      subject: identity.subject,
      email: identity.email,
      issuer: identity.issuer,
    });
  });

  it("is encrypted, not merely signed — the payload is not client-readable", async () => {
    const { value } = await createSession(identity);

    // A signed JWT would decode without any key. This must not.
    expect(() => decodeJwt(value)).toThrow();
    expect(value).not.toContain(identity.email);
    expect(Buffer.from(value.split(".")[1] ?? "", "base64url").toString()).not.toContain(
      identity.email,
    );
  });

  it("rejects a tampered cookie", async () => {
    const { value } = await createSession(identity);
    const parts = value.split(".");
    // Flip the ciphertext.
    parts[3] = Buffer.from("tampered-ciphertext").toString("base64url");

    expect(await readSession(parts.join("."))).toBeNull();
  });

  it("rejects a cookie sealed with a different secret", async () => {
    const { value } = await createSession(identity);

    process.env.AUTH_SECRET = OTHER_SECRET;
    resetAuthEnvForTests();

    expect(await readSession(value)).toBeNull();
  });

  it("rejects an expired session", async () => {
    const issuedAt = Date.now();
    const { value } = await createSession(identity, { now: issuedAt });

    const justInside = issuedAt + 59 * 60 * 1000;
    const justOutside = issuedAt + 61 * 60 * 1000;

    expect(await readSession(value, { now: justInside })).not.toBeNull();
    expect(await readSession(value, { now: justOutside })).toBeNull();
  });

  it("treats missing and empty cookies as signed out", async () => {
    expect(await readSession(undefined)).toBeNull();
    expect(await readSession("")).toBeNull();
    expect(await readSession("not-a-jwe")).toBeNull();
  });
});

describe("rolling renewal", () => {
  it("extends an active session", async () => {
    const issuedAt = Date.now();
    const { value } = await createSession(identity, { now: issuedAt });
    const session = await readSession(value, { now: issuedAt });

    const later = issuedAt + 40 * 60 * 1000;
    const renewed = await renewSession(session!, { now: later });

    expect(renewed).not.toBeNull();
    // Valid well past the original 60-minute expiry.
    const wayLater = issuedAt + 90 * 60 * 1000;
    expect(await readSession(renewed!.value, { now: wayLater })).not.toBeNull();
  });

  it("cannot extend a session past its 12-hour absolute ceiling", async () => {
    // The point of the ceiling: a stolen cookie kept warm by periodic requests
    // would otherwise live forever.
    const issuedAt = Date.now();
    const { value } = await createSession(identity, { now: issuedAt });
    let session = await readSession(value, { now: issuedAt });

    // Renew every 40 minutes for 13 hours.
    let clock = issuedAt;
    for (let i = 0; i < 20 && session; i += 1) {
      clock += 40 * 60 * 1000;
      const renewed = await renewSession(session, { now: clock });
      if (!renewed) break;
      session = await readSession(renewed.value, { now: clock });
    }

    const past12Hours = issuedAt + 12 * 60 * 60 * 1000 + 1000;
    expect(session === null || (await renewSession(session, { now: past12Hours }))).toBeFalsy();
  });

  it("refuses to renew once the ceiling has passed", async () => {
    const issuedAt = Date.now();
    const { value } = await createSession(identity, { now: issuedAt });
    const session = await readSession(value, { now: issuedAt });

    const past = issuedAt + 13 * 60 * 60 * 1000;
    expect(await renewSession(session!, { now: past })).toBeNull();
  });
});

describe("cookie configuration derives from the origin", () => {
  // Regression tests for a bug that reached a real browser: the cookie was
  // unconditionally named `__Host-` and marked Secure, which Chrome and Firefox
  // accept on localhost but Safari and curl discard. Sign-in then "succeeded"
  // and bounced straight back to /sign-in with nothing in the logs.
  it("uses the hardened form over https", () => {
    process.env.AUTH_URL = "https://app.fiamora.example";
    resetAuthEnvForTests();

    const cookie = sessionCookie();
    expect(cookie.name).toBe("__Host-fiamora_session");
    expect(cookie.options).toMatchObject({
      secure: true,
      httpOnly: true,
      sameSite: "lax",
      path: "/",
    });
  });

  it("drops the prefix and Secure over http, so the client will actually store it", () => {
    process.env.AUTH_URL = "http://localhost:3000";
    resetAuthEnvForTests();

    const cookie = sessionCookie();
    // __Host- REQUIRES Secure, so the prefix cannot be kept once Secure is off:
    // a browser would reject the whole cookie for violating the prefix contract.
    expect(cookie.name).toBe("fiamora_session");
    expect(cookie.options.secure).toBe(false);
    // Everything not tied to transport security is unchanged.
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("REFUSES to issue an insecure cookie in production", () => {
    // The relaxation is a development affordance. In production it would put a
    // session token in clear text, so it fails closed rather than degrading.
    process.env.AUTH_URL = "http://app.fiamora.example";
    resetAuthEnvForTests();
    vi.stubEnv("NODE_ENV", "production");

    expect(() => sessionCookie()).toThrow(/Refusing to issue session cookies over plain HTTP/);
  });

  it("allows the hardened cookie in production", () => {
    process.env.AUTH_URL = "https://app.fiamora.example";
    resetAuthEnvForTests();
    vi.stubEnv("NODE_ENV", "production");

    expect(sessionCookie().name).toBe("__Host-fiamora_session");
  });
});
