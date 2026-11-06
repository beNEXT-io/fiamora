import { redirect } from "next/navigation";
import { z } from "zod";
import { readInviteHop } from "@/app/_lib/invite-cookie";
import { operatorHopCookie, readOperatorHop } from "@/app/_lib/operator-hop-cookie";
import { readSeatHop, seatHopCookie } from "@/app/_lib/seat-hop-cookie";
import { operatorRedeemDestination } from "@/app/o/join/_operator-redeem";
import { seatRedeemDestination } from "@/app/o/join/_redeem";
import { clearCookie } from "@/auth/cookie";
import { logServerError } from "@/log";
import { PendingSignInTooLargeError } from "@/auth/pending";
import {
  InvalidSignInCodeError,
  abandonSignIn,
  completeSignIn,
  createSession,
  getPendingSignIn,
  getSession,
  identityProvider,
  sessionCookie,
  startSignIn,
} from "@/auth";
import { type Landing, getOrCreateUserFromOidc, landingFor } from "@/modules/platform";
import { cookies } from "next/headers";

/**
 * Sign-in, in two steps: claim an address, then prove it with the code that was
 * sent there.
 *
 * Deliberately unstyled. ADR-0008 says we own the auth UI because white-label
 * demands it; the branded per-marketplace version is a later slice. This exists
 * so the seam can be exercised by hand.
 *
 * Server actions rather than JSON routes, matching the create-marketplace
 * decision: the form works without client JavaScript, and there is no API
 * consumer to justify one. The previous `GET /api/auth/callback` is gone with
 * the link it existed to receive.
 */

const BANNERS = {
  invalid_code: "That sign-in code is not valid. Request a new one.",
  invite_lost:
    "That invitation could not be matched to this sign-in. Open your invitation link again.",
  // SPEC-0005 W3: the seat's hop, lost the same way, and answered the same way.
  seat_lost:
    "That seat invitation could not be matched to this sign-in. Open your invitation link again.",
  // SPEC-0005 R1c (stop 4): an operator invitation's hop, lost the same way, and answered the same way.
  operator_lost:
    "That operator invitation could not be matched to this sign-in. Open your invitation link again.",
  failed: "Something went wrong signing you in. Request a new code.",
} as const;

type BannerCode = keyof typeof BANNERS;

/**
 * The sign-in situations a marker can name (SPEC-0005 W3 adds the seat's):
 * ONE NAMED LIST, so the parse and the marker read it rather than a literal
 * enum beside the banner map, which the banner guard would read — rightly —
 * as the two-lists shape.
 */
const FLOWS = ["invite", "seat", "operator"] as const;
type Flow = (typeof FLOWS)[number];

const searchParamsSchema = z.object({
  /*
   * DERIVED FROM THE MAP, never listed again. Parsed rather than indexed,
   * because an unvalidated query param reaching an object lookup reaches
   * `Object.prototype` — that is what made the legacy issuer page (retired in
   * desk chore 1) 500 on `?error=__proto__`, and the enum is what stops it.
   *
   * Written out by hand it was a second list of the same codes twelve lines
   * from the first, which is how the investor page lost `declaration_failed`:
   * the code was in the map, absent from the enum, and one bad member makes
   * zod reject the WHOLE object — so the banner silently rendered nothing.
   */
  error: z.enum(Object.keys(BANNERS) as [BannerCode, ...BannerCode[]]).optional(),
  /**
   * Non-secret marker: which sign-in situation this is — an investor's
   * invitation, a professional's seat invitation (SPEC-0005 W3), or neither.
   */
  flow: z.enum(FLOWS).optional(),
  sent: z.literal("1").optional(),
});

/** Bounded: this value is sealed into a cookie, and cookies have a size limit. */
const emailSchema = z.string().email().max(320);

/**
 * A RANGE, not an exact length, because the length is the provider's to choose
 * and this is above the seam.
 *
 * It was `{6}` until a live sign-in proved Cognito sends EIGHT digits — so the
 * form refused every real code before Cognito ever saw it, and reported it as
 * "that code is not valid". 204 tests could not catch it: the stub invented its
 * own six-digit codes, so every layer agreed with itself and none agreed with
 * the provider.
 */
const codeSchema = z.string().regex(/^[0-9]{4,10}$/);

/**
 * The marker that says which sign-in this is — as ONE component, not four
 * hand-copied ternaries.
 *
 * It shipped on two of this page's four forms. The two it missed were the
 * ESCAPE HATCHES: resend a code, use a different address. So an invitee whose
 * code went to spam, or who mistyped their address, completed sign-in on the
 * issuer path and was handed their own tenant — invariant 1 failing silently,
 * reachable by anyone unlucky with their inbox. Three sprinkles and a fourth
 * would have been the same bug waiting for the fifth form (rule 9).
 *
 * IT CARRIES NO AUTHORITY and is not a secret. It says which of three
 * situations this is, so the ambiguous one can fail closed rather than be
 * guessed — which is what makes it safe in a hidden field, and a hidden field
 * is what keeps every action on this page UNBOUND.
 *
 * THIS COMPONENT IS NOT THE GUARANTEE. JSX cannot make a missing hidden input
 * unrepresentable, so a fifth form can still forget it. `assertFlowMarkerPresent`
 * in `smoke.mjs` is the guarantee, and it reads the RENDERED page rather than
 * this file — a scan for `<FlowMarker` would only ever agree with the source it
 * was scanning.
 */
function FlowMarker({ flow }: { flow?: Flow }) {
  return flow ? <input type="hidden" name="flow" value={flow} /> : null;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Already signed in: where their standing says, as the completion sends
  // them — one function for both, so the two cannot disagree (SPEC-0005 C1b).
  const signedIn = await getSession();
  if (signedIn) redirect(await landingFor(signedIn.userId));

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { error, sent, flow } = parsed.success ? parsed.data : {};
  const pending = await getPendingSignIn();
  const usingStub = identityProvider().name === "stub";

  async function requestCode(formData: FormData) {
    "use server";

    // Validated here because there is no route handler left to do it, and an
    // unbounded address is not harmless: it is sealed into a cookie, and past
    // ~4 kB the browser silently drops the cookie, leaving the visitor stuck on
    // "a code is on its way" with nowhere to type it.
    const email = emailSchema.safeParse(formData.get("email"));

    if (email.success) {
      try {
        await startSignIn(email.data);
      } catch (cause) {
        logServerError("auth", "startSignIn failed", cause instanceof Error ? cause.name : "unknown");
        // The one failure that must NOT look like success: no attempt was
        // stored, so sending them to the code form would be the infinite loop
        // the size guard exists to prevent. This failure is ours, not theirs,
        // and it leaks nothing about the address.
        if (cause instanceof PendingSignInTooLargeError) redirect("/sign-in?error=failed");
      }
    }

    // One destination for every other outcome — valid, invalid, provider down.
    // A rejected address that redirected somewhere else would answer a question
    // nobody is entitled to ask.
    // The marker rides along. Dropping it here would lose the invitee between
    // the two forms and hand them the ISSUER path at completion — the
    // silent-tenant failure, arriving through a redirect nobody thought about.
    //
    // READ FROM THE FORM, not from the enclosing render scope. (This paragraph
    // opened with a stale line saying the exact opposite — "read from the
    // closure rather than a hidden field" — left behind when the fix landed. A
    // comment that contradicts itself two lines apart is how a reader learns the
    // wrong lesson from correct code, and this file is the one that teaches it.)
    //
    // Closing over a render value turns a server action into a BOUND one, and
    // Next then encodes it differently: the `$ACTION_ID_…` hidden field the
    // unbound form carries is replaced by a bound-argument encoding. That is
    // invisible in the browser and breaks anything selecting a form by that
    // field — `pnpm smoke` picked the wrong form and reported a sign-in failure
    // that had nothing to do with sign-in.
    //
    // A hidden field keeps the action unbound, and the marker carries no
    // authority, so putting it in the form costs nothing.
    // TWO MARKERS SINCE W3 — an investor's invitation and a seat's — each
    // carried as the literal it is, the comparison deciding.
    const marked = String(formData.get("flow") ?? "");
    const carried = marked === "invite" ? "&flow=invite" : marked === "seat" ? "&flow=seat" : marked === "operator" ? "&flow=operator" : "";
    redirect(`/sign-in?sent=1${carried}`);
  }

  async function useDifferentAddress(formData: FormData) {
    "use server";

    // The way out of a dead end. Without this, someone whose code never arrives
    // — spam-trapped, wrong address, mistyped — has no route back to the email
    // form except clearing a cookie by hand or waiting ten minutes.
    await abandonSignIn();

    // AND THE MARKER SURVIVES IT, which it did not. The escape hatch was a
    // trapdoor: an invitee who took it restarted with no `flow`, completed
    // sign-in on the ISSUER path, and was provisioned their own tenant. The
    // resend form dropped the marker the same way, but by a different mechanism
    // — a form missing an input, against a redirect losing a query parameter —
    // which is why the two are guarded separately.
    //
    // A LITERAL, never the value that arrived. The comparison decides; the
    // destination is written out in full. Nothing from a form body is
    // interpolated into a `Location` here, and this page is not the place to
    // start that habit — `requestCode` does exactly the same thing twelve lines
    // up, with the same literal.
    //
    // READ FROM THE FORM, not the enclosing scope, for the reason `requestCode`
    // spells out: closing over a render value BINDS the action, and Next then
    // omits the `$ACTION_ID_…` field that every form selector depends on.
    const marked = String(formData.get("flow") ?? "");
    redirect(
      marked === "invite" ? "/sign-in?flow=invite" : marked === "seat" ? "/sign-in?flow=seat" : marked === "operator" ? "/sign-in?flow=operator" : "/sign-in",
    );
  }

  async function submitCode(formData: FormData) {
    "use server";

    const code = codeSchema.safeParse(formData.get("code"));
    // A malformed code is refused exactly as a wrong one is: same destination,
    // same banner, no round-trip to the provider.
    if (!code.success) redirect("/sign-in?error=invalid_code");

    let identity;
    try {
      identity = await completeSignIn(code.data);
    } catch (cause) {
      if (!(cause instanceof InvalidSignInCodeError)) {
        logServerError("auth", "completeSignIn failed", cause instanceof Error ? cause.name : "unknown");
      }
      redirect("/sign-in?error=invalid_code");
    }

    /*
     * THE FORK (SPEC-0003 step 2, invariant 1).
     *
     * Provisioning used to be unconditional, which is right for an operator and
     * wrong for an invitee: an investor's relationship with a venue is a
     * participation, and they must never be handed a tenant.
     *
     * Four cases, and the third is why the marker exists:
     *
     *   marker + cookie   → the invite path. No tenant, and this returns them to
     *                       the venue the cookie names, where the invest route
     *                       redeems.
     *
     *                       That last clause used to read "the invest route
     *                       redeems once this returns", which described the
     *                       SMOKE rather than a person: smoke drives the next
     *                       hop with an explicit fetch, so it never noticed that
     *                       a browser was being sent to the legacy issuer page
     *                       (retired in desk chore 1) with no route onward.
     *                       Invariant 1 held throughout; the journey simply
     *                       ended.
     *   marker, NO cookie → REFUSED. The cookie expired or was dropped, and we
     *                       cannot tell which venue this person was joining.
     *                       Falling through to the plain landing would lose the
     *                       venue silently — and until R1a it made them an
     *                       operator, invariant 1 failing quietly — which is far
     *                       worse than an error they can act on.
     *   no marker         → THE LANDING (SPEC-0005 C1b; R1a). A person is sent
     *                       where their standing says — their one desk, the
     *                       chooser, their venue, or for platform staff with
     *                       nothing else the console — and NOBODY is handed a
     *                       tenant. SIGN-IN PROVISIONS NOTHING (R1a, closing
     *                       R-27; the charter's P-3): an operator is made from
     *                       the console and nowhere else, so a stranger, a
     *                       revoked professional and a person whose only
     *                       history is a seat invitation land on the same
     *                       sentence — the chooser's `nothing` — and nothing
     *                       needs to tell them apart. Sign-in once provisioned
     *                       an operator for anyone with none, named after the
     *                       mailbox; that branch and its two helpers are gone.
     *
     * The marker is not a secret and does not need to be: it carries no
     * authority. It says which situation this is, so the ambiguous one can fail
     * closed rather than be guessed.
     *
     * Recovery is real rather than theoretical — someone refused here signs in
     * normally and follows their link again. Redemption is email-bound (B2a), so
     * arriving late is exactly as vetted as arriving in order.
     *
     * DECIDED BEFORE THE `try`, deliberately. `redirect()` works by throwing, so
     * a refusal raised inside the block below is caught by its own catch and
     * rewritten into the generic "something went wrong" banner — which is what
     * happened, and it turned a designed refusal into a shrug. The refusal also
     * now precedes `getOrCreateUserFromOidc`, so a refused invitee leaves
     * nothing behind at all, which is what the test actually asserts.
     */
    const marked = String(formData.get("flow") ?? "");
    const wantsInvite = marked === "invite";
    // Read once, and read the whole hop: the venue decides where this ends, and
    // taking the two halves from two reads would let a cookie that expired
    // between them produce a refusal with a destination, or worse, the reverse.
    const hop = wantsInvite ? await readInviteHop() : null;
    if (wantsInvite && !hop) redirect("/sign-in?error=invite_lost");
    // THE SEAT'S MARKER (SPEC-0005 W3 §2), the same shape: with the seat hop
    // held, the completion decides the redeem itself, below (gate chore 3,
    // R-36); with none, `seat_lost` — never the plain landing, which would
    // lose the seat the invitee came for. Read once.
    const wantsSeat = marked === "seat";
    const seatToken = wantsSeat ? await readSeatHop() : null;
    if (wantsSeat && !seatToken) redirect("/sign-in?error=seat_lost");
    // THE OPERATOR INVITATION'S MARKER (SPEC-0005 R1c, stop 4), the seat's shape one level up: with the operator hop
    // held, the completion decides the redeem below, beside the seat's; with none, `operator_lost`. Read once.
    const wantsOperator = marked === "operator";
    const operatorToken = wantsOperator ? await readOperatorHop() : null;
    if (wantsOperator && !operatorToken) redirect("/sign-in?error=operator_lost");

    // Decided inside the `try` because it reads the database, and carried out
    // of it because `redirect()` throws: the one redirect is below the catch.
    // The invite path never reads it — the hop decides — so its first value is
    // only ever a default.
    let landing: Landing = "/o";
    // The person signing in, carried out of the `try` for a seat's redeem below.
    let userId = "";
    try {
      // Identical to what the old callback route did, and still unconditional:
      // the user row is idempotent whatever their standing.
      ({ userId } = await getOrCreateUserFromOidc(identity));

      if (!wantsInvite && !wantsSeat && !wantsOperator) {
        // WHERE THE STANDING SAYS, AND NOTHING MADE (R1a, R-27): `landingFor`
        // reads the standing once and answers the chooser for none at all —
        // the stranger, the revoked professional and the invitee whose
        // invitation is all their history read the one sentence alike.
        landing = await landingFor(userId);
      }

      const session = await createSession({ ...identity, userId });
      const cookie = sessionCookie();
      const store = await cookies();
      store.set(cookie.name, session.value, { ...cookie.options, maxAge: session.maxAge });
    } catch (cause) {
      // The code was valid, so this is our failure, not theirs. Say so rather
      // than blaming the code they just typed correctly.
      logServerError("auth", "provisioning after sign-in failed", cause);
      redirect("/sign-in?error=failed");
    }

    // An invitee goes back to their venue; everyone else where their standing
    // says — their desk, the chooser, their venue, or the desk of the tenant
    // just made for them.
    //
    // One landing for BOTH is what once stranded the invitee: the legacy issuer
    // page (retired in desk chore 1) showed an invitee nothing they could use,
    // and had no link to the venue they were joining. The invest route redeems the
    // token on arrival, so this hands the journey straight back to where it
    // was.
    //
    // The slug came through `readInviteHop`'s pattern, so it cannot carry a path
    // or a scheme; the encode below is belt to those braces, and matches the join
    // route that wrote it.
    // A SEAT'S INVITEE IS DECIDED HERE, IN ONE HOP (gate chore 3, R-36): the
    // redeem's decision, spelled once (`seatRedeemDestination`), and the hop
    // cleared on this same response, beside the session it sets. Handing the
    // invitee on to `/o/join/redeem` is what a browser never completed: Next
    // follows an action's same-origin redirect on the server and copies no
    // `Set-Cookie` back, so the route's clear never reached the browser, the
    // address bar kept the route's address, and a refresh redeemed a spent
    // token (measured in WebKit against gate chore 3's commit 1). Outside the
    // `try`, because `redirect()` throws (Framework traps).
    if (seatToken) {
      const destination = await seatRedeemDestination({ token: seatToken, userId, email: identity.email });
      clearCookie(await cookies(), seatHopCookie());
      redirect(destination);
    }
    // AN OPERATOR INVITATION'S INVITEE, decided here in one hop, the seat's way (R1c, stop 4): the redeem makes the
    // operator — its owner the address that just signed in — and lands on its desk; a refusal, on the chooser.
    if (operatorToken) {
      const destination = await operatorRedeemDestination({ token: operatorToken, userId, email: identity.email });
      clearCookie(await cookies(), operatorHopCookie());
      redirect(destination);
    }
    redirect(hop ? `/m/${encodeURIComponent(hop.slug)}/invest` : landing);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>

      {sent ? (
        <p className="rounded border border-neutral-300 p-3 text-sm">
          If that address has an account, a sign-in code is on its way.
          {/* Only say this when it is TRUE. The line was unconditional, so a
              real deployment told people to go and read a server console, and
              anyone debugging a missing email was told the wrong place to look. */}
          {usingStub ? (
            <>
              {" "}
              With <code>AUTH_PROVIDER=stub</code> no email is sent — the code is printed in the
              server console.
            </>
          ) : (
            " It can take a minute, and it may land in spam."
          )}
        </p>
      ) : null}

      {error ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">{BANNERS[error]}</p>
      ) : null}

      {pending ? (
        <>
          <form action={submitCode} className="flex flex-col gap-3">
            <FlowMarker flow={flow} />
            <label htmlFor="code" className="text-sm text-neutral-600">
              Code sent to <span className="font-mono text-xs">{pending.email}</span>
            </label>
            <input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{4,10}"
              maxLength={10}
              required
              className="rounded border border-neutral-300 p-2 font-mono text-lg tracking-widest"
            />
            <button type="submit" className="rounded bg-neutral-900 p-2 text-white">
              Sign in
            </button>
          </form>

          <div className="flex gap-4">
            <form action={requestCode}>
              <FlowMarker flow={flow} />
              {/* Re-sending needs the address again, and it is not a secret to
                  the person who just typed it. */}
              <input type="hidden" name="email" value={pending.email} />
              <button
                type="submit"
                className="text-sm text-neutral-600 underline underline-offset-4"
              >
                Send a new code
              </button>
            </form>

            <form action={useDifferentAddress}>
              <FlowMarker flow={flow} />
              <button
                type="submit"
                className="text-sm text-neutral-600 underline underline-offset-4"
              >
                Use a different address
              </button>
            </form>
          </div>
        </>
      ) : (
        <form action={requestCode} className="flex flex-col gap-3">
          <FlowMarker flow={flow} />
          <label htmlFor="email" className="text-sm text-neutral-600">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            className="rounded border border-neutral-300 p-2"
          />
          <button type="submit" className="rounded bg-neutral-900 p-2 text-white">
            Email me a sign-in code
          </button>
        </form>
      )}
    </main>
  );
}
