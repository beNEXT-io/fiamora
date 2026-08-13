import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The enumeration property, which is the reason `startSignIn` swallows provider
 * failures rather than propagating them.
 *
 * With the stub every address succeeds, so nothing here is reachable in
 * development — but "no such user" is one of the ways a real provider fails,
 * and if that meant no pending cookie, the next page would render the email box
 * instead of the code box. The SHAPE OF THE FORM would then answer "does this
 * account exist?", which is the leak the seam's contract forbids.
 */

const store = new Map<string, { value: string; options: unknown }>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = store.get(name);
      return entry ? { name, value: entry.value } : undefined;
    },
    set: (name: string, value: string, options: unknown) => store.set(name, { value, options }),
  }),
}));

const startSignInMock = vi.fn();

vi.mock("../providers/stub", () => ({
  createStubProvider: () => ({
    name: "stub",
    startSignIn: startSignInMock,
    completeSignIn: vi.fn(),
  }),
}));

beforeEach(async () => {
  store.clear();
  startSignInMock.mockReset();
  vi.stubEnv("AUTH_SECRET", "test-only-secret-at-least-32-characters-long");
  vi.stubEnv("AUTH_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_PROVIDER", "stub");

  const { resetAuthEnvForTests } = await import("../env");
  const { resetIdentityProviderForTests } = await import("../index");
  resetAuthEnvForTests();
  resetIdentityProviderForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("startSignIn — a provider failure is indistinguishable from success", () => {
  it("seals a pending attempt when the provider SUCCEEDS", async () => {
    startSignInMock.mockResolvedValue({ continuation: "provider-continuation" });
    const { startSignIn, getPendingSignIn } = await import("../index");

    await startSignIn("founder@example.com");

    expect(store.size).toBe(1);
    await expect(getPendingSignIn()).resolves.toEqual({ email: "founder@example.com" });
  });

  it("STILL seals a pending attempt when the provider THROWS", async () => {
    // The whole point. A real provider raising "no such user" must not change
    // what the visitor sees.
    startSignInMock.mockRejectedValue(new Error("UserNotFoundException"));
    const { startSignIn, getPendingSignIn } = await import("../index");

    await expect(startSignIn("nobody@example.com")).resolves.toBeUndefined();

    expect(store.size).toBe(1);
    await expect(getPendingSignIn()).resolves.toEqual({ email: "nobody@example.com" });
  });

  it("the decoy attempt cannot actually sign anyone in", async () => {
    // Indistinguishable to a stranger, useless to them: the continuation is
    // random, so the provider will reject whatever code is submitted against it.
    startSignInMock.mockRejectedValue(new Error("UserNotFoundException"));
    const { startSignIn } = await import("../index");
    const { readPendingSignIn, pendingCookie } = await import("../pending");

    await startSignIn("nobody@example.com");

    const sealed = store.get(pendingCookie().name)?.value;
    const pending = await readPendingSignIn(sealed);
    expect(pending?.continuation).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(pending?.continuation).not.toBe("provider-continuation");
  });

  it("does not log the provider's error object", async () => {
    // An SDK error can carry the request it failed on — including the
    // continuation — and this goes to a log aggregator.
    const error = new Error("UserNotFoundException");
    (error as unknown as { $metadata: unknown }).$metadata = { secretSession: "leaked" };
    startSignInMock.mockRejectedValue(error);

    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { startSignIn } = await import("../index");
    await startSignIn("nobody@example.com");

    const line = logged.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(line).not.toContain("leaked");
    expect(line).not.toContain("$metadata");
    logged.mockRestore();
  });

  it("getPendingSignIn does NOT expose the continuation to callers", async () => {
    // Callers are server components rendering a form. A continuation that
    // reaches a page is one hidden input away from the RSC payload.
    startSignInMock.mockResolvedValue({ continuation: "provider-continuation" });
    const { startSignIn, getPendingSignIn } = await import("../index");

    await startSignIn("founder@example.com");
    const pending = await getPendingSignIn();

    expect(Object.keys(pending ?? {})).toEqual(["email"]);
    expect(JSON.stringify(pending)).not.toContain("provider-continuation");
  });
});
