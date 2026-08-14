import { afterEach, describe, expect, it, vi } from "vitest";
import { createStubProvider } from "../providers/stub";
import { InvalidSignInCodeError } from "../seam";

afterEach(() => {
  vi.unstubAllEnvs();
});

interface PendingSignIn {
  email: string;
  code: string;
  expiresAt: number;
}

function capturing(store?: Map<string, PendingSignIn>, now?: () => number) {
  const sent: { email: string; code: string }[] = [];
  const provider = createStubProvider({
    deliver: (delivery) => sent.push(delivery),
    ...(now ? { now } : {}),
    // Isolated per test. The real provider shares one store across route
    // bundles via globalThis; tests must not inherit each other's attempts.
    store: store ?? new Map(),
  });
  return { provider, sent };
}

describe("stub provider — production guard", () => {
  it("REFUSES TO CONSTRUCT in production", () => {
    // The stub grants a session to any address without verifying anything.
    // Reachable in production it is not degraded auth, it is no auth with a
    // login form on top — so it fails closed rather than carrying a comment.
    vi.stubEnv("NODE_ENV", "production");

    expect(() => createStubProvider()).toThrow(
      /Refusing to construct the stub identity provider in production/,
    );
  });

  it("constructs outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(() => createStubProvider()).not.toThrow();
  });
});

describe("stub provider — sign-in flow", () => {
  it("issues a code and completes to a verified identity", async () => {
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });

    expect(sent).toHaveLength(1);
    // Eight, matching Cognito. See the stub for why this is not arbitrary.
    expect(sent[0]!.code).toMatch(/^[0-9]{8}$/);

    const identity = await provider.completeSignIn({
      email: "founder@example.com",
      code: sent[0]!.code,
      continuation,
    });

    expect(identity).toMatchObject({
      email: "founder@example.com",
      emailVerified: true,
      issuer: "urn:fiamora:stub",
    });
    expect(identity.subject).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("gives the same subject for the same address across provider instances", async () => {
    // Step 5's idempotent provisioning (A2) should not look broken in dev
    // merely because the server restarted.
    const first = capturing();
    const a = await first.provider.startSignIn({ email: "founder@example.com" });
    const one = await first.provider.completeSignIn({
      email: "founder@example.com",
      code: first.sent[0]!.code,
      continuation: a.continuation,
    });

    const second = capturing();
    const b = await second.provider.startSignIn({ email: "FOUNDER@example.com" });
    const two = await second.provider.completeSignIn({
      email: "FOUNDER@example.com",
      code: second.sent[0]!.code,
      continuation: b.continuation,
    });

    expect(two.subject).toBe(one.subject);
  });

  it("codes are single-use", async () => {
    // A code sits in an inbox, and inboxes get forwarded and backed up.
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });
    const input = { email: "founder@example.com", code: sent[0]!.code, continuation };

    await provider.completeSignIn(input);
    await expect(provider.completeSignIn(input)).rejects.toThrow(InvalidSignInCodeError);
  });

  it("completes an attempt started by a DIFFERENT provider instance", async () => {
    // Regression test for a bug only running the app revealed. Next gives each
    // route its own module instance in dev, so the two halves of sign-in
    // construct separate providers. With the pending map in module scope every
    // code was issued into one store and looked up in another, and every real
    // sign-in failed as invalid — while these unit tests passed, because each
    // held a single instance.
    const shared = new Map<string, PendingSignIn>();
    const issuer = capturing(shared);
    const completer = capturing(shared);

    const { continuation } = await issuer.provider.startSignIn({ email: "founder@example.com" });
    const identity = await completer.provider.completeSignIn({
      email: "founder@example.com",
      code: issuer.sent[0]!.code,
      continuation,
    });

    expect(identity.email).toBe("founder@example.com");
  });

  it("rejects an unknown continuation", async () => {
    const { provider } = capturing();
    await expect(
      provider.completeSignIn({
        email: "founder@example.com",
        code: "00000000",
        continuation: "never-issued",
      }),
    ).rejects.toThrow(InvalidSignInCodeError);
  });

  it("rejects a wrong code", async () => {
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });

    const wrong = sent[0]!.code === "00000000" ? "11111111" : "00000000";
    await expect(
      provider.completeSignIn({ email: "founder@example.com", code: wrong, continuation }),
    ).rejects.toThrow(InvalidSignInCodeError);
  });

  it("BURNS the attempt on a wrong code", async () => {
    // Otherwise a six-digit code with an unlimited number of guesses is a
    // twenty-bit secret guessable in an afternoon. One attempt, one code.
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });
    const right = sent[0]!.code;
    const wrong = right === "00000000" ? "11111111" : "00000000";

    await expect(
      provider.completeSignIn({ email: "founder@example.com", code: wrong, continuation }),
    ).rejects.toThrow(InvalidSignInCodeError);

    await expect(
      provider.completeSignIn({ email: "founder@example.com", code: right, continuation }),
    ).rejects.toThrow(InvalidSignInCodeError);
  });

  it("rejects a code redeemed for a DIFFERENT address", async () => {
    // The continuation is bound to the address it was issued for. Without this,
    // possessing any live continuation plus a guessed code would sign you in as
    // whoever you named.
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });

    await expect(
      provider.completeSignIn({
        email: "victim@example.com",
        code: sent[0]!.code,
        continuation,
      }),
    ).rejects.toThrow(InvalidSignInCodeError);
  });

  it("rejects a code AT the expiry boundary, not merely well past it", async () => {
    // Exactly 15 minutes, not 16. A test that jumps clear of the window passes
    // just as happily against `<` as against `<=`, and never exercises the
    // moment the decision is actually made.
    const clock = { now: Date.now() };
    const { provider, sent } = capturing(new Map(), () => clock.now);

    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });
    clock.now += 15 * 60 * 1000;

    await expect(
      provider.completeSignIn({
        email: "founder@example.com",
        code: sent[0]!.code,
        continuation,
      }),
    ).rejects.toThrow(InvalidSignInCodeError);
  });

  it("accepts a code one millisecond BEFORE expiry", async () => {
    // The other side of the same boundary: without this, a provider that
    // rejected everything would satisfy the test above.
    const clock = { now: Date.now() };
    const { provider, sent } = capturing(new Map(), () => clock.now);

    const { continuation } = await provider.startSignIn({ email: "founder@example.com" });
    clock.now += 15 * 60 * 1000 - 1;

    await expect(
      provider.completeSignIn({
        email: "founder@example.com",
        code: sent[0]!.code,
        continuation,
      }),
    ).resolves.toMatchObject({ email: "founder@example.com" });
  });

  it("returns the STORED address, not the one it was called with", async () => {
    // The identity must come from what was recorded when the code was issued.
    // If the caller's input became the identity, the address binding above
    // would be the only thing standing between a guessed code and an
    // impersonation — and defence in depth means it should not be.
    const { provider, sent } = capturing();
    const { continuation } = await provider.startSignIn({ email: "Founder@Example.com" });

    const identity = await provider.completeSignIn({
      // Same address, different case — accepted by the binding check, so the
      // returned value shows which of the two was used.
      email: "founder@example.com",
      code: sent[0]!.code,
      continuation,
    });

    expect(identity.email).toBe("Founder@Example.com");
  });

  it("does not leak whether an address is known", async () => {
    // startSignIn resolves identically for any address — there is no account
    // store to consult, and the real providers must behave the same.
    const { provider } = capturing();
    await expect(provider.startSignIn({ email: "nobody@example.com" })).resolves.toMatchObject({
      continuation: expect.any(String),
    });
  });

  it("gives every attempt a distinct continuation", async () => {
    const { provider } = capturing();
    const a = await provider.startSignIn({ email: "founder@example.com" });
    const b = await provider.startSignIn({ email: "founder@example.com" });
    expect(a.continuation).not.toBe(b.continuation);
  });
});
