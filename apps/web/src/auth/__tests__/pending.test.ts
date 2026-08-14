import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pendingCookie, readPendingSignIn, sealPendingSignIn } from "../pending";
import { resetAuthEnvForTests } from "../env";

/**
 * The pending sign-in cookie holds a live authentication attempt — the
 * provider's continuation, which together with the code is the whole
 * credential. These pin that it cannot be read, forged or outlived.
 */

const SECRET = "test-only-secret-at-least-32-characters-long";

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("AUTH_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_PROVIDER", "stub");
  resetAuthEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetAuthEnvForTests();
});

const pending = { email: "founder@example.com", continuation: "opaque-continuation-value" };

describe("pending sign-in cookie", () => {
  it("round-trips", async () => {
    const sealed = await sealPendingSignIn(pending);
    await expect(readPendingSignIn(sealed)).resolves.toEqual(pending);
  });

  it("is ENCRYPTED, not merely signed", async () => {
    // The continuation is half a credential and the email is PII. Neither may
    // be readable in browser storage, so the payload must not appear in the
    // cookie value in any decodable form.
    const sealed = await sealPendingSignIn(pending);

    expect(sealed).not.toContain(pending.continuation);
    expect(sealed).not.toContain(pending.email);

    const decoded = sealed
      .split(".")
      .map((part) => Buffer.from(part, "base64url").toString("utf8"))
      .join(" ");
    expect(decoded).not.toContain(pending.continuation);
    expect(decoded).not.toContain(pending.email);
  });

  it("returns null for a tampered value", async () => {
    const sealed = await sealPendingSignIn(pending);
    const parts = sealed.split(".");
    // Corrupt the ciphertext, leaving the structure intact.
    parts[3] = Buffer.from("tampered-ciphertext").toString("base64url");

    await expect(readPendingSignIn(parts.join("."))).resolves.toBeNull();
  });

  it("returns null under a different secret", async () => {
    const sealed = await sealPendingSignIn(pending);

    vi.stubEnv("AUTH_SECRET", "a-completely-different-secret-32-chars");
    resetAuthEnvForTests();

    await expect(readPendingSignIn(sealed)).resolves.toBeNull();
  });

  it("returns null AT the expiry boundary, not merely well past it", async () => {
    // 10 minutes exactly, either side. Testing 9 against 11 passes whether the
    // comparison is < or <=, and never exercises the moment it is made.
    const now = Date.now();
    const sealed = await sealPendingSignIn(pending, { now });

    await expect(
      readPendingSignIn(sealed, { now: now + 10 * 60 * 1000 - 1000 }),
    ).resolves.toEqual(pending);
    await expect(
      readPendingSignIn(sealed, { now: now + 10 * 60 * 1000 + 1000 }),
    ).resolves.toBeNull();
  });

  it("REFUSES to seal an attempt a browser would silently discard", async () => {
    // Browsers drop a cookie over ~4096 bytes with no error and no warning: the
    // visitor would be sent to the code form, arrive with no attempt, be shown
    // the email box again, and loop with nothing in any log to explain it.
    //
    // A real Cognito challenge session measured 1542 characters — 2339 bytes
    // sealed — so this is headroom, not slack, and the session's size is the
    // provider's to change.
    const { PendingSignInTooLargeError } = await import("../pending");

    await expect(
      sealPendingSignIn({ email: "founder@example.com", continuation: "x".repeat(1542) }),
    ).resolves.toBeTypeOf("string");

    await expect(
      sealPendingSignIn({ email: "founder@example.com", continuation: "x".repeat(4000) }),
    ).rejects.toBeInstanceOf(PendingSignInTooLargeError);
  });

  it("returns null for absent or empty input", async () => {
    await expect(readPendingSignIn(undefined)).resolves.toBeNull();
    await expect(readPendingSignIn("")).resolves.toBeNull();
    await expect(readPendingSignIn("not-a-jwe")).resolves.toBeNull();
  });

  it("returns null when the payload is missing a field", async () => {
    const sealed = await sealPendingSignIn({ email: "founder@example.com", continuation: "" });
    await expect(readPendingSignIn(sealed)).resolves.toBeNull();
  });

  it("cannot be confused with a session cookie, IN EITHER DIRECTION", async () => {
    // Both are `dir` + A256GCM under the SAME derived key, so nothing about the
    // ciphertext keeps them apart — only the audience claim does. Asserting one
    // direction is not enough: the day someone adds a `continuation` to the
    // session payload, the untested direction is the one that opens.
    const { name } = pendingCookie();
    expect(name).not.toContain("session");

    const { readSession, createSession } = await import("../session");

    const sealedPending = await sealPendingSignIn(pending);
    await expect(readSession(sealedPending)).resolves.toBeNull();

    const session = await createSession({
      userId: "11111111-1111-4111-8111-111111111111",
      subject: "subject-1",
      email: "founder@example.com",
      emailVerified: true,
      issuer: "urn:fiamora:stub",
    });
    await expect(readPendingSignIn(session.value)).resolves.toBeNull();
  });

  it("derives its attributes from the origin, like the session cookie", async () => {
    expect(pendingCookie()).toMatchObject({
      name: "fiamora_pending",
      options: { httpOnly: true, secure: false, sameSite: "lax", path: "/" },
    });

    vi.stubEnv("AUTH_URL", "https://app.example.com");
    resetAuthEnvForTests();

    expect(pendingCookie()).toMatchObject({
      name: "__Host-fiamora_pending",
      options: { secure: true },
    });
  });

  it("REFUSES to issue over plain HTTP in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_URL", "http://app.example.com");
    resetAuthEnvForTests();

    expect(() => pendingCookie()).toThrow(/Refusing to issue a pending sign-in cookie/);
  });
});
