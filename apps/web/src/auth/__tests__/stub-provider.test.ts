import { afterEach, describe, expect, it, vi } from "vitest";
import { createStubProvider } from "../providers/stub";
import { InvalidSignInTokenError } from "../seam";

afterEach(() => {
  vi.unstubAllEnvs();
});

function capturing(store?: Map<string, { email: string; expiresAt: number }>) {
  const links: { email: string; url: string }[] = [];
  const provider = createStubProvider({
    baseUrl: "http://localhost:3000",
    deliver: (link) => links.push(link),
    // Isolated per test. The real provider shares one store across route
    // bundles via globalThis; tests must not inherit each other's tokens.
    store: store ?? new Map(),
  });
  return { provider, links };
}

function tokenFrom(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

describe("stub provider — production guard", () => {
  it("REFUSES TO CONSTRUCT in production", () => {
    // The stub grants a session to any address without verifying anything.
    // Reachable in production it is not degraded auth, it is no auth with a
    // login form on top — so it fails closed rather than carrying a comment.
    vi.stubEnv("NODE_ENV", "production");

    expect(() => createStubProvider({ baseUrl: "https://example.com" })).toThrow(
      /Refusing to construct the stub identity provider in production/,
    );
  });

  it("constructs outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(() => createStubProvider({ baseUrl: "http://localhost:3000" })).not.toThrow();
  });
});

describe("stub provider — sign-in flow", () => {
  it("issues a link and redeems it to a verified identity", async () => {
    const { provider, links } = capturing();
    await provider.requestSignInLink({ email: "founder@example.com" });

    expect(links).toHaveLength(1);
    const identity = await provider.redeemSignInLink({ token: tokenFrom(links[0]!.url) });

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
    await first.provider.requestSignInLink({ email: "founder@example.com" });
    const a = await first.provider.redeemSignInLink({ token: tokenFrom(first.links[0]!.url) });

    const second = capturing();
    await second.provider.requestSignInLink({ email: "FOUNDER@example.com" });
    const b = await second.provider.redeemSignInLink({ token: tokenFrom(second.links[0]!.url) });

    expect(b.subject).toBe(a.subject);
  });

  it("tokens are single-use", async () => {
    // A magic link sits in an inbox, and inboxes get forwarded and backed up.
    const { provider, links } = capturing();
    await provider.requestSignInLink({ email: "founder@example.com" });
    const token = tokenFrom(links[0]!.url);

    await provider.redeemSignInLink({ token });
    await expect(provider.redeemSignInLink({ token })).rejects.toThrow(InvalidSignInTokenError);
  });

  it("redeems a link issued by a DIFFERENT provider instance", async () => {
    // Regression test for a bug only running the app revealed. Next gives each
    // route its own module instance in dev, so /api/auth/request-link and
    // /api/auth/callback construct separate providers. With the pending-token
    // map in module scope every link was issued into one store and looked up in
    // another, and every real sign-in failed as "invalid link" — while these
    // unit tests passed, because each held a single instance.
    const shared = new Map<string, { email: string; expiresAt: number }>();
    const issuer = capturing(shared);
    const redeemer = capturing(shared);

    await issuer.provider.requestSignInLink({ email: "founder@example.com" });
    const identity = await redeemer.provider.redeemSignInLink({
      token: tokenFrom(issuer.links[0]!.url),
    });

    expect(identity.email).toBe("founder@example.com");
  });

  it("rejects unknown tokens", async () => {
    const { provider } = capturing();
    await expect(provider.redeemSignInLink({ token: "never-issued" })).rejects.toThrow(
      InvalidSignInTokenError,
    );
  });

  it("rejects expired tokens", async () => {
    const clock = { now: Date.now() };
    const links: { email: string; url: string }[] = [];
    const provider = createStubProvider({
      baseUrl: "http://localhost:3000",
      deliver: (link) => links.push(link),
      now: () => clock.now,
      store: new Map(),
    });

    await provider.requestSignInLink({ email: "founder@example.com" });
    clock.now += 16 * 60 * 1000;

    await expect(
      provider.redeemSignInLink({ token: tokenFrom(links[0]!.url) }),
    ).rejects.toThrow(InvalidSignInTokenError);
  });

  it("does not leak whether an address is known", async () => {
    // requestSignInLink resolves identically for any address — there is no
    // account store to consult, and the real providers must behave the same.
    const { provider } = capturing();
    await expect(provider.requestSignInLink({ email: "nobody@example.com" })).resolves.toBeUndefined();
  });
});
