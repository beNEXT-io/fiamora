import { NextResponse, type NextRequest } from "next/server";
import { readSession, renewSession, sessionCookie } from "@/auth/session";
import { PATHNAME_HEADER } from "@/app/_lib/pathname-header";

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
 * THE SESSION-LIFECYCLE ROUTES ARE EXCLUDED AS A CLASS, and this is
 * correctness rather than tidiness. Middleware runs BEFORE the route handler or
 * action, and its `Set-Cookie` travels on the SAME response — so on any request
 * that itself writes `fiamora_session`, one header renews the old session and
 * another writes the new state, with no guaranteed order between them. The
 * result is a session that is right or wrong depending on how two headers happen
 * to get merged.
 *
 * The class is: THE REQUEST THAT ENDS A SESSION AND THE REQUEST THAT CREATES ONE
 * MUST NOT EXTEND THE OLD ONE. Two routes satisfy that today —
 * `POST /api/auth/sign-out` and `POST /sign-in` — and they are excluded for the
 * one reason rather than as two special cases, so a third writer is a question
 * about this rule instead of a bug nobody connected to it.
 *
 * SIGN-IN IS THE WORSE HALF, and it is reachable. A shared browser holding an
 * operator's live session is exactly the scenario #76 closed at sign-out: an
 * invitee completing sign-in on that machine posts a request carrying the
 * operator's cookie, middleware renews it, and the action writes the invitee's.
 * If the renewal wins the merge the invitee is signed in AS THE OPERATOR — a
 * tenant's whole surface, handed over by header ordering.
 *
 * A sign-out that fails leaves a credential behind. A sign-in that fails hands
 * one over.
 */
export const config = {
  runtime: "nodejs",
  /*
   * Everything except Next's own static output and the two session-lifecycle
   * routes above.
   *
   * The negative lookahead is the documented Next matcher idiom. It is written
   * as one pattern rather than a list of positive routes on purpose: a positive
   * list is a hand-maintained mirror of the route tree (rule 15), and the page
   * added next week would silently stop renewing.
   */
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sign-in|api/auth/sign-out).*)"],
};

export async function middleware(request: NextRequest): Promise<NextResponse> {
  // THE PATHNAME, HANDED TO THE DESK'S SHELL (SPEC-0005 W3 §4.1; addendum 1,
  // ruling 5). A layout is given `params` and nothing else, so it cannot know
  // which page under it is rendering; the row's current word reads this
  // request header instead. SET, NEVER APPENDED: a request that arrives
  // carrying its own is overruled, so the word is the middleware's alone. It
  // rides Next's request override, which also reaches the re-render after a
  // server action. Every exit below returns this one response.
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers } });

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
