import { cookies } from "next/headers";
import { authEnv } from "./env";
import { createStubProvider } from "./providers/stub";
import type { IdentityProvider } from "./seam";
import { readSession, renewSession, sessionCookie, type Session } from "./session";

/**
 * The auth module's public surface. Route handlers, server components and
 * `platform` import from here and never from `./providers/*` — that import rule
 * is what keeps the provider swappable, and it is asserted by a test rather
 * than left to discipline.
 */
export type { IdentityProvider, VerifiedIdentity } from "./seam";
export { InvalidSignInTokenError } from "./seam";
export type { Session } from "./session";
export { sessionCookie } from "./session";
export type { SessionCookieConfig } from "./session";
export { createSession } from "./session";

let provider: IdentityProvider | undefined;

/**
 * Resolves the configured provider.
 *
 * The stub refuses to construct in production (see providers/stub.ts). This
 * function does not second-guess that — one guard, in the dangerous thing
 * itself, rather than a check here that a future caller could route around.
 */
export function identityProvider(): IdentityProvider {
  if (provider) return provider;

  const env = authEnv();
  switch (env.AUTH_PROVIDER) {
    case "stub":
      provider = createStubProvider({ baseUrl: env.AUTH_URL });
      return provider;
    case "cognito":
      // Lands in the Cognito PR, behind this same seam. Until then, failing
      // loudly beats silently falling back to the stub.
      throw new Error(
        "AUTH_PROVIDER=cognito is not implemented yet (SPEC-0001 step 4b). " +
          "Use AUTH_PROVIDER=stub for local development.",
      );
  }
}

/** Test seam: drops the memoised provider so configuration can vary. */
export function resetIdentityProviderForTests(): void {
  provider = undefined;
}

/**
 * The current session, or null. Safe to call from any server component, server
 * action or route handler — this is the only sanctioned way to learn who is
 * signed in.
 */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return readSession(store.get(sessionCookie().name)?.value);
}

/**
 * Reads the session and, if it is more than halfway through its life, writes a
 * renewed cookie. Only callable where cookies are writable — route handlers and
 * server actions, not server components.
 */
export async function getSessionAndRenew(): Promise<Session | null> {
  const store = await cookies();
  const cookie = sessionCookie();
  const session = await readSession(store.get(cookie.name)?.value);
  if (!session) return null;

  const renewed = await renewSession(session);
  if (renewed) {
    store.set(cookie.name, renewed.value, { ...cookie.options, maxAge: renewed.maxAge });
  }
  return session;
}

/** Clears the session cookie. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const cookie = sessionCookie();
  store.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
}
