import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { logDriverError } from "@/app/_lib/log";
import { getSession } from "@/auth";
import {
  DeskRefusal,
  InvalidRequestError,
  SlugTakenError,
  createMarketplace,
  displayNameOf,
  listMarketplaces,
  ownerOrAdminDesk,
  readDeskOperator,
} from "@/modules/platform";
import { Crumbs } from "../../_components/crumbs";
import { DeskHeader } from "../../_components/desk-header";
import { issuanceAt, marketplacesAt, operatorFrom } from "../../_components/operator-form";
import { ASSET_WORDS, ISSUER_WORDS } from "../../_components/words";

/**
 * The operator's marketplaces, and the form that creates one (SPEC-0001 step
 * 6, demo beat 2) — under the desk since desk chore 1: `/o/[slug]/marketplaces`,
 * for the operator's owner or an admin, under the desk's header and the crumb
 * *Desk › Marketplaces*. Its old root, and the tenant-less visitor's state it
 * kept for a stranded invitee, are gone: the gate admits no tenant-less
 * visitor, and the chooser's empty state is where such a person lands now.
 *
 * ONE NAME, ONE MEANING (addendum 1, item 4): the operator travels in the
 * hidden `slug`, as on every desk form; the new venue's public address is the
 * form's `venue` field.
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
  // What the creation form's action answers when the operator it names is
  // refused (desk chore 1): the page's own gate answers that address first, so
  // this is seldom seen — but a refusal is emitted, so it has its words.
  no_tenant: "No tenant found for this user — provisioning did not complete.",
  // Says "the same address" deliberately: resubmitting the same slug is what
  // repairs a MarketplaceCreated event lost to a crash. See createMarketplace.
  failed: "Something went wrong. Try again with the same address.",
} as const;

type BannerCode = keyof typeof BANNERS;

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
  // DERIVED FROM THE MAP above, never listed again — see `sign-in/page.tsx`
  // for what the second list cost when the two drifted.
  error: z.enum(Object.keys(BANNERS) as [BannerCode, ...BannerCode[]]).optional(),
  created: z.literal("1").optional(),
});

/** Where the creation form sends a refused post: this page, whose gate answers. */
const marketplacesRefused = (slug: string): string => `${marketplacesAt(slug)}?error=no_tenant`;

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function MarketplacesPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  // THE OPERATOR THE URL NAMES, FOR ITS OWNER OR AN ADMIN (desk chore 1),
  // decided outside any `try`: `notFound()` works by throwing.
  const { slug } = await params;
  const desk = await ownerOrAdminDesk(session.userId, slug).catch((cause: unknown) => {
    if (cause instanceof DeskRefusal) return null;
    throw cause;
  });
  if (!desk) notFound();

  const parsed = searchParamsSchema.safeParse(await searchParams);
  const { error, created } = parsed.success ? parsed.data : {};
  const [operator, displayName, marketplaces] = await Promise.all([
    readDeskOperator(desk),
    displayNameOf(session.userId),
    listMarketplaces(desk.tenantId),
  ]);
  // Shown next to the slug field so the whole URL reads as one line. Host only:
  // the scheme is noise in a form field.
  const publicOrigin = new URL(process.env.AUTH_URL ?? "http://localhost:3000").host;

  async function create(formData: FormData) {
    "use server";

    const actor = await getSession();
    if (!actor) redirect("/sign-in");

    // The operator the form names, proven against the person's own standing
    // and role (desk chore 1) — never trusted, never closed over: these names
    // shadow the page's on purpose. A `tenantId` field is simply not looked at.
    const { desk, slug } = await operatorFrom(formData, actor.userId, marketplacesRefused);

    let outcome: { created: boolean };
    try {
      outcome = await createMarketplace({
        tenantId: desk.tenantId,
        actorUserId: actor.userId,
        name: String(formData.get("name") ?? ""),
        // The venue's address, from its own field (addendum 1, item 4).
        slug: String(formData.get("venue") ?? ""),
        logoUrl: String(formData.get("logoUrl") ?? ""),
        primaryColor: String(formData.get("primaryColor") ?? ""),
      });
    } catch (cause) {
      if (cause instanceof SlugTakenError) redirect(`${marketplacesAt(slug)}?error=slug_taken`);
      if (cause instanceof InvalidRequestError) redirect(`${marketplacesAt(slug)}?error=invalid`);
      // Narrowed rather than logged whole — see `logDriverError` for what the
      // narrowing keeps out of the log, and why it is one function now.
      logDriverError("platform", "createMarketplace", cause);
      redirect(`${marketplacesAt(slug)}?error=failed`);
    }

    // The module is idempotent for the caller's own slug so a crashed attempt
    // can repair its event; at the UI that is still a duplicate, and says so.
    redirect(outcome.created ? `${marketplacesAt(slug)}?created=1` : `${marketplacesAt(slug)}?error=slug_exists`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-4 p-8">
      {/* THE DESK'S HEADER AND THE CRUMB, in place of the page's own (desk chore
          1, addendum 1 item 12); the way to the issuance page kept. */}
      <DeskHeader title={operator.name} person={displayName ?? session.email} />
      <Crumbs
        trail={[{ text: ASSET_WORDS.desk, href: `/o/${encodeURIComponent(operator.slug)}/desk` }, { text: ISSUER_WORDS.marketplaces }]}
      />
      <p className="text-sm">
        <Link href={issuanceAt(operator.slug)} className="underline underline-offset-4">
          {ISSUER_WORDS.issuance}
        </Link>
      </p>

      {created ? (
        <p className="rounded border border-neutral-300 p-3 text-sm">Marketplace created.</p>
      ) : null}

      {error ? (
        <p className="rounded border border-red-300 p-3 text-sm text-red-700">
          {BANNERS[error]}
        </p>
      ) : null}

      {/* THE OPERATOR'S HALF — the whole page now: the gate admits nobody else
          (desk chore 1). Kept at the nesting it had under the branch that used to
          choose it, so the file's history follows it (addendum 1, item 15). */}
      {
        <>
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
            <input type="hidden" name="slug" value={operator.slug} />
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

            <label htmlFor="venue" className="text-sm text-neutral-600">
              Public address
            </label>
            {/* The prefix is shown rather than described. "Address /m/…" assumed
                the reader already knew /m/ was the public route, which is the
                one thing a first-time user does not know. */}
            <div className="flex items-stretch rounded border border-neutral-300">
              <span className="flex items-center bg-neutral-100 px-2 font-mono text-xs text-neutral-600">
                {publicOrigin}/m/
              </span>
              <input
                id="venue"
                name="venue"
                required
                maxLength={63}
                pattern="[a-z0-9]([a-z0-9\-]{0,61}[a-z0-9])?"
                className="min-w-0 flex-1 rounded-r p-2 font-mono"
              />
            </div>
            <p className="-mt-1 text-xs text-neutral-500">
              Lowercase letters, numbers and hyphens. Anyone can visit this page — and it cannot
              be changed later without breaking every link you have shared.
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
        </>
      }
    </main>
  );
}

