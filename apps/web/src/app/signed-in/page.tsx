import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/auth";
import {
  InvalidRequestError,
  SlugTakenError,
  createMarketplace,
  getTenantForUser,
  listMarketplaces,
} from "@/modules/platform";

/**
 * The issuer's surface: the tenant's marketplaces, and the form that creates
 * one (SPEC-0001 step 6, demo beat 2).
 *
 * Deliberately a server action rather than a JSON route handler — the form
 * works without client JavaScript, and there is no API surface here without a
 * consumer. A9/A10 are therefore realised as a 303 back to this page with a
 * clean banner, never a 500 and never a Postgres message.
 */

const BANNERS = {
  slug_taken: "That address is already in use. Choose a different one.",
  slug_exists: "You already have a marketplace at that address.",
  invalid:
    "Check the form: the address must be 1–63 lowercase letters, digits or hyphens; the logo must be an https:// URL; the colour must be a hex value such as #1a2b3c.",
  no_tenant: "No tenant found for this user — provisioning did not complete.",
  // Says "the same address" deliberately: resubmitting the same slug is what
  // repairs a MarketplaceCreated event lost to a crash. See createMarketplace.
  failed: "Something went wrong. Try again with the same address.",
} as const;

/**
 * Query params are request input, so they are parsed like any other boundary.
 *
 * Not a nicety: indexing a plain object with an unvalidated key reaches
 * `Object.prototype`, so `?error=__proto__` and `?error=toString` returned a
 * non-string, React refused to render it, and the page 500'd — the exact
 * failure A9 says must not happen. Next also types these as `string |
 * string[]`, which the previous signature quietly mis-declared.
 */
const searchParamsSchema = z.object({
  error: z.enum(["slug_taken", "slug_exists", "invalid", "no_tenant", "failed"]).optional(),
  created: z.literal("1").optional(),
});

export default async function SignedInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { error, created } = parsed.success ? parsed.data : {};
  const tenant = await getTenantForUser(session.userId);
  const marketplaces = tenant ? await listMarketplaces(tenant.id) : [];
  // Shown next to the slug field so the whole URL reads as one line. Host only:
  // the scheme is noise in a form field.
  const publicOrigin = new URL(process.env.AUTH_URL ?? "http://localhost:3000").host;

  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");

    // Derived from the session's membership, never read from the form (A3).
    // A `tenantId` field in the submission is simply not looked at.
    const owned = await getTenantForUser(actor.userId);
    if (!owned) redirect("/signed-in?error=no_tenant");

    let outcome: { created: boolean };
    try {
      outcome = await createMarketplace({
        tenantId: owned.id,
        actorUserId: actor.userId,
        name: String(formData.get("name") ?? ""),
        slug: String(formData.get("slug") ?? ""),
        logoUrl: String(formData.get("logoUrl") ?? ""),
        primaryColor: String(formData.get("primaryColor") ?? ""),
      });
    } catch (cause) {
      if (cause instanceof SlugTakenError) redirect("/signed-in?error=slug_taken");
      if (cause instanceof InvalidRequestError) redirect("/signed-in?error=invalid");
      // Narrowed rather than logged whole: a driver error's `detail` embeds the
      // offending values, which is harmless for a slug and is not harmless once
      // this pattern is copied onto orders or KYC cases.
      //
      // `message` is excluded for the same reason, found by review: drizzle
      // wraps every query error in DrizzleQueryError, whose message is
      // "Failed query: <sql>\nparams: <bound values>". Logging it put the
      // parameters straight back into the log this narrowing exists to keep
      // them out of.
      const { name, code, constraint } = cause as Record<string, unknown>;
      console.error("[platform] createMarketplace failed", { name, code, constraint });
      redirect("/signed-in?error=failed");
    }

    // The module is idempotent for the caller's own slug so a crashed attempt
    // can repair its event; at the UI that is still a duplicate, and says so.
    redirect(outcome.created ? "/signed-in?created=1" : "/signed-in?error=slug_exists");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {tenant ? tenant.name : "Signed in"}
          </h1>
          <p className="text-sm text-neutral-600">
            {session.email}
            {tenant ? <span className="font-mono text-xs"> · {tenant.slug}</span> : null}
          </p>
        </div>
        {/* The way in to beat 3. Without it the issuance page is reachable only
            by typing the URL, which is not a thing to discover on stage.
            Hidden without a tenant, because every read behind it is
            tenant-scoped and there would be nothing to show. */}
        {tenant ? (
          <Link href="/signed-in/issuance" className="text-sm underline underline-offset-4">
            Issuance
          </Link>
        ) : null}
      </div>

      {created ? (
        <p className="rounded border border-neutral-300 p-3 text-sm">Marketplace created.</p>
      ) : null}

      {error ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">
          {BANNERS[error]}
        </p>
      ) : null}

      <h2 className="mt-4 text-lg font-semibold tracking-tight">Marketplaces</h2>
      {marketplaces.length > 0 ? (
        <ul className="flex flex-col gap-2 text-sm">
          {marketplaces.map((marketplace) => (
            <li
              key={marketplace.id}
              className="flex items-center gap-3 rounded border border-neutral-300 p-3"
            >
              <span
                aria-hidden
                className="size-4 rounded-full border border-neutral-300"
                style={{ backgroundColor: marketplace.primaryColor ?? "transparent" }}
              />
              <span className="flex-1">{marketplace.name}</span>
              <Link
                href={`/m/${marketplace.slug}`}
                className="font-mono text-xs text-neutral-600 underline underline-offset-4"
              >
                /m/{marketplace.slug}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-neutral-600">None yet.</p>
      )}

      <h2 className="mt-4 text-lg font-semibold tracking-tight">New marketplace</h2>
      <form action={create} className="flex flex-col gap-3">
        <label htmlFor="name" className="text-sm text-neutral-600">
          Name
        </label>
        <input
          id="name"
          name="name"
          required
          maxLength={200}
          className="rounded border border-neutral-300 p-2"
        />

        <label htmlFor="slug" className="text-sm text-neutral-600">
          Public address
        </label>
        {/* The prefix is shown rather than described. "Address /m/…" assumed the
            reader already knew /m/ was the public route, which is the one thing
            a first-time user does not know. */}
        <div className="flex items-stretch rounded border border-neutral-300">
          <span className="flex items-center bg-neutral-100 px-2 font-mono text-xs text-neutral-600">
            {publicOrigin}/m/
          </span>
          <input
            id="slug"
            name="slug"
            required
            maxLength={63}
            pattern="[a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?"
            className="min-w-0 flex-1 rounded-r p-2 font-mono"
          />
        </div>
        <p className="-mt-1 text-xs text-neutral-500">
          Lowercase letters, numbers and hyphens. Anyone can visit this page — and it cannot be
          changed later without breaking every link you have shared.
        </p>

        <label htmlFor="logoUrl" className="text-sm text-neutral-600">
          Logo URL (https)
        </label>
        <input
          id="logoUrl"
          name="logoUrl"
          type="url"
          required
          maxLength={2048}
          className="rounded border border-neutral-300 p-2"
        />

        <label htmlFor="primaryColor" className="text-sm text-neutral-600">
          Primary colour
        </label>
        <input
          id="primaryColor"
          name="primaryColor"
          type="color"
          required
          defaultValue="#1a2b3c"
          className="h-10 w-20 rounded border border-neutral-300 p-1"
        />

        <button type="submit" className="rounded bg-neutral-900 p-2 text-white">
          Create marketplace
        </button>
      </form>

      <form action="/api/auth/sign-out" method="post" className="mt-4">
        <button type="submit" className="rounded border border-neutral-300 p-2 text-sm">
          Sign out
        </button>
      </form>
    </main>
  );
}
