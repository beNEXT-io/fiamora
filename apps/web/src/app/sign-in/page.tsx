import { redirect } from "next/navigation";
import { z } from "zod";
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
import {
  getOrCreateUserFromOidc,
  provisionTenantForUser,
  recordTenantCreated,
} from "@/modules/platform";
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

const searchParamsSchema = z.object({
  // Parsed, not indexed — an unvalidated query param reaching an object lookup
  // is what made /signed-in 500 on `?error=__proto__`.
  error: z.enum(["invalid_code", "failed"]).optional(),
  sent: z.literal("1").optional(),
});

const BANNERS = {
  invalid_code: "That sign-in code is not valid. Request a new one.",
  failed: "Something went wrong signing you in. Request a new code.",
} as const;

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

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect("/signed-in");

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { error, sent } = parsed.success ? parsed.data : {};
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
        console.error("[auth] startSignIn failed", cause instanceof Error ? cause.name : "unknown");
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
    redirect("/sign-in?sent=1");
  }

  async function useDifferentAddress() {
    "use server";

    // The way out of a dead end. Without this, someone whose code never arrives
    // — spam-trapped, wrong address, mistyped — has no route back to the email
    // form except clearing a cookie by hand or waiting ten minutes.
    await abandonSignIn();
    redirect("/sign-in");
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
        console.error("[auth] completeSignIn failed", cause instanceof Error ? cause.name : "unknown");
      }
      redirect("/sign-in?error=invalid_code");
    }

    try {
      // Identical to what the old callback route did, and still unconditional:
      // each of these is idempotent, and calling recordTenantCreated on every
      // sign-in is what repairs an event lost between two transactions.
      const { userId } = await getOrCreateUserFromOidc(identity);
      const { tenantId } = await provisionTenantForUser({ userId, email: identity.email });
      await recordTenantCreated({
        tenantId,
        userId,
        name: identity.email.split("@")[0] ?? "tenant",
      });

      const session = await createSession({ ...identity, userId });
      const cookie = sessionCookie();
      const store = await cookies();
      store.set(cookie.name, session.value, { ...cookie.options, maxAge: session.maxAge });
    } catch (cause) {
      // The code was valid, so this is our failure, not theirs. Say so rather
      // than blaming the code they just typed correctly.
      console.error("[auth] provisioning after sign-in failed", cause);
      redirect("/sign-in?error=failed");
    }

    redirect("/signed-in");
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
