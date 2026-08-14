import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { authEnv } from "./env";
import { pendingCookie, readPendingSignIn, sealPendingSignIn } from "./pending";
import { createCognitoProvider } from "./providers/cognito";
import { createStubProvider } from "./providers/stub";
import { InvalidSignInCodeError, type IdentityProvider, type VerifiedIdentity } from "./seam";
import { readSession, renewSession, sessionCookie, type Session } from "./session";

/**
 * The auth module's public surface. Route handlers, server components and
 * `platform` import from here and never from `./providers/*` — that import rule
 * is what keeps the provider swappable, and it is asserted by a test rather
 * than left to discipline.
 */
export type { IdentityProvider, VerifiedIdentity } from "./seam";
export { InvalidSignInCodeError } from "./seam";
export type { Session } from "./session";
export { sessionCookie } from "./session";
export { pendingCookie } from "./pending";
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
      provider = createStubProvider();
      return provider;
    case "cognito":
      provider = createCognitoProvider();
      return provider;
  }
}

/**
 * A16's counterpart for identity: refuse to start with an unusable provider.
 *
 * Called from instrumentation alongside the database role check, and for the
 * same reason — a mis-wired dependency should stop the process rather than
 * degrade into something that half works.
 */
export async function assertIdentityProviderReady(): Promise<void> {
  await identityProvider().assertReady();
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

/**
 * Starts sign-in and stores the attempt. Only callable where cookies are
 * writable — server actions and route handlers.
 *
 * A provider failure is deliberately INDISTINGUISHABLE from success. With a
 * real provider, "no such user" is one of the ways `startSignIn` fails, and if
 * that meant no pending cookie, the next page would render the email box
 * instead of the code box — turning the shape of the form into an
 * account-existence oracle, which is exactly the leak the seam's contract
 * forbids. So a failure still seals an attempt, with a continuation no provider
 * will ever accept.
 */
export async function startSignIn(email: string): Promise<void> {
  let continuation: string;
  try {
    ({ continuation } = await identityProvider().startSignIn({ email }));
  } catch (cause) {
    console.error("[auth] startSignIn failed", summarise(cause));
    continuation = randomBytes(32).toString("base64url");
  }

  const store = await cookies();
  const cookie = pendingCookie();
  store.set(cookie.name, await sealPendingSignIn({ email, continuation }), cookie.options);
}

/**
 * Discards the sign-in attempt in progress.
 *
 * Needed because the code-entry screen was otherwise a dead end: someone whose
 * code never arrives — spam-trapped, mistyped address, wrong mailbox — could
 * only escape by clearing a cookie by hand or waiting for it to expire.
 *
 * Discarding is also the safe direction. The continuation left behind is a live
 * authentication attempt, and abandoning one should not leave it lying in the
 * browser for the next person at the machine.
 */
export async function abandonSignIn(): Promise<void> {
  const store = await cookies();
  const cookie = pendingCookie();
  store.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
}

/**
 * The address of the sign-in attempt in progress, or null.
 *
 * Deliberately does NOT return the continuation. Callers are server components
 * rendering a form, and a continuation that reaches a page is one hidden input
 * or one debug dump away from being in the RSC payload — a live authentication
 * attempt in the browser, which pending.ts and the seam both forbid.
 */
export async function getPendingSignIn(): Promise<{ email: string } | null> {
  const store = await cookies();
  const pending = await readPendingSignIn(store.get(pendingCookie().name)?.value);
  return pending ? { email: pending.email } : null;
}

/**
 * What is safe to log about a provider failure.
 *
 * Never the error object: an SDK error can carry the request it failed on,
 * including the continuation, and this goes to a log aggregator.
 */
function summarise(cause: unknown): string {
  if (cause instanceof Error) return `${cause.name}`;
  return typeof cause;
}

/**
 * Completes sign-in and returns the verified identity, clearing the pending
 * cookie either way.
 *
 * Cleared on failure as well as success, so a wrong code costs a fresh attempt
 * rather than leaving a live continuation in the browser for someone to keep
 * guessing against. Throws `InvalidSignInCodeError` — including when there is
 * no attempt at all, because "you have no attempt in progress" and "your code
 * is wrong" are the same answer to anyone guessing.
 */
export async function completeSignIn(code: string): Promise<VerifiedIdentity> {
  const store = await cookies();
  const cookie = pendingCookie();
  const pending = await readPendingSignIn(store.get(cookie.name)?.value);

  store.set(cookie.name, "", { ...cookie.options, maxAge: 0 });
  if (!pending) throw new InvalidSignInCodeError();

  return identityProvider().completeSignIn({
    email: pending.email,
    code,
    continuation: pending.continuation,
  });
}
