import { NextResponse, type NextRequest } from "next/server";
import { readSession, renewSession, sessionCookie } from "@/auth/session";

/**
 * ROLLING SESSION RENEWAL, and this file exists because it had no caller.
 *
 * `renewSession` shipped in #11 with a 60-minute session, a 12-hour ceiling and
 * unit tests proving it extends correctly. Nothing ever invoked it. A person
 * working continuously was signed out at 61 minutes with ELEVEN HOURS of
 * ceiling left, and every test stayed green — the tests proved the function,
 * and nothing proved the wiring. `getSessionAndRenew` existed for the job and
 * was called from nowhere; it is gone with this, because a helper nobody calls
 * is the same hole wearing a name.
 *
 * MIDDLEWARE, and there is no alternative in this app rather than a preference.
 * Renewal has to happen where a cookie can be WRITTEN, and a Server Component
 * may not set one during render (CLAUDE.md framework traps) — which is every
 * page here. The only other writable contexts are server actions and route
 * handlers, and the app's are sign-in and sign-out: the two moments where a
 * session is created or destroyed, never the ones where it needs extending.
 * Middleware is the only thing that sees an ordinary page view.
 *
 * IT IMPORTS `@/auth/session`, NOT the `@/auth` barrel, and that is forced
 * rather than careless: the barrel deliberately exports `getSession`, which
 * reads through `next/headers` — an API middleware does not have. `readSession`
 * and `renewSession` are not on the barrel at all. Middleware works from the
 * request's own cookie jar and writes to the response's, which is a different
 * surface from the one every page uses, and the import says so.
 *
 * THE NODE RUNTIME, deliberately. `session.ts` derives its key with
 * `node:crypto`'s `createHash`, which the edge runtime does not provide.
 * Reaching for `crypto.subtle` instead would make key derivation ASYNCHRONOUS
 * and ripple through every sealer and reader in `auth` — a large change to the
 * thing that guards every session, made to satisfy a runtime this app does not
 * deploy to (ADR-0007: standalone output, a container or Lambda).
 *
 * SIGN-OUT IS EXCLUDED, and this is a correctness matter rather than an
 * optimisation. Middleware runs BEFORE the route handler and its `Set-Cookie`
 * headers travel on the same response. On `POST /api/auth/sign-out` that means
 * one header renewing the session and another clearing it, with no guaranteed
 * order between them — a sign-out that works or does not depending on how two
 * headers happen to be merged. The request that ends a session is not a request
 * that should extend it.
 */
export const config = {
  runtime: "nodejs",
  /*
   * Everything except Next's own static output and the sign-out route.
   *
   * The negative lookahead is the documented Next matcher idiom. It is written
   * as one pattern rather than a list of positive routes on purpose: a positive
   * list is a hand-maintained mirror of the route tree (rule 15), and the page
   * added next week would silently stop renewing.
   */
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth/sign-out).*)"],
};

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next();

  const cookie = sessionCookie();
  const value = request.cookies.get(cookie.name)?.value;
  // No cookie, or one this server cannot open: nothing to renew, and nothing to
  // say about it. An anonymous request costs one map lookup.
  if (!value) return response;

  const session = await readSession(value);
  if (!session) return response;

  const renewed = await renewSession(session);
  if (!renewed) return response;

  response.cookies.set(cookie.name, renewed.value, { ...cookie.options, maxAge: renewed.maxAge });
  return response;
}
