import { redirect } from "next/navigation";
import { getSession, identityProvider } from "@/auth";

/**
 * Deliberately unstyled. ADR-0008 says we own the auth UI because white-label
 * demands it, but the branded per-marketplace version is step 6/7's work — this
 * exists so the seam can be exercised by hand.
 */
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  if (await getSession()) redirect("/signed-in");

  const { error, sent } = await searchParams;

  async function requestLink(formData: FormData) {
    "use server";

    const email = String(formData.get("email") ?? "");
    try {
      await identityProvider().requestSignInLink({ email });
    } catch (cause) {
      console.error("[auth] requestSignInLink failed", cause);
    }
    // Same destination regardless of outcome — no enumeration through timing
    // or redirect target.
    redirect("/sign-in?sent=1");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>

      {sent ? (
        <p className="rounded border border-neutral-300 p-3 text-sm">
          If that address has an account, a sign-in link is on its way. With{" "}
          <code>AUTH_PROVIDER=stub</code> the link is printed in the server console.
        </p>
      ) : null}

      {error ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">
          That sign-in link is not valid. Request a new one.
        </p>
      ) : null}

      <form action={requestLink} className="flex flex-col gap-3">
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
          Email me a sign-in link
        </button>
      </form>
    </main>
  );
}
