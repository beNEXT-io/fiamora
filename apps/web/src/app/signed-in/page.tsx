import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { getTenantForUser } from "@/modules/platform";

/**
 * Proof the walking skeleton stands up: session → user → tenant, with the
 * tenant derived from membership rather than from anything the request carries
 * (A3). Step 6 replaces this with the marketplace surface.
 */
export default async function SignedInPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const tenant = await getTenantForUser(session.userId);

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
      <h2 className="mt-4 text-lg font-semibold tracking-tight">Tenant</h2>
      {tenant ? (
        <dl className="text-sm">
          <dt className="text-neutral-600">Name</dt>
          <dd className="mb-2">{tenant.name}</dd>
          <dt className="text-neutral-600">Slug</dt>
          <dd className="font-mono text-xs">{tenant.slug}</dd>
        </dl>
      ) : (
        <p className="text-sm text-red-700">
          No tenant found for this user — provisioning did not complete.
        </p>
      )}
      <form action="/api/auth/sign-out" method="post">
        <button type="submit" className="rounded border border-neutral-300 p-2 text-sm">
          Sign out
        </button>
      </form>
    </main>
  );
}
