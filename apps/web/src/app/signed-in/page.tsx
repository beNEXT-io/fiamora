import { redirect } from "next/navigation";
import { getSession } from "@/auth";

/**
 * Proof the session round-trips. Step 5 replaces this with tenant provisioning
 * and the real destination.
 */
export default async function SignedInPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Signed in</h1>
      <dl className="text-sm">
        <dt className="text-neutral-600">Email</dt>
        <dd className="mb-2">{session.email}</dd>
        <dt className="text-neutral-600">Subject</dt>
        <dd className="mb-2 font-mono text-xs">{session.subject}</dd>
        <dt className="text-neutral-600">Issuer</dt>
        <dd className="font-mono text-xs">{session.issuer}</dd>
      </dl>
      <p className="text-sm text-neutral-600">
        No tenant yet — provisioning is step 5.
      </p>
      <form action="/api/auth/sign-out" method="post">
        <button type="submit" className="rounded border border-neutral-300 p-2 text-sm">
          Sign out
        </button>
      </form>
    </main>
  );
}
