import Link from "next/link";

/**
 * A8's "clean 404 page, not an error".
 *
 * Deliberately says nothing about why. A visitor cannot tell an unknown slug
 * from a malformed one, and — since slugs are a single global namespace — this
 * page must not become a way to probe which addresses exist.
 */
export default function MarketplaceNotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold tracking-tight">No such marketplace</h1>
      <p className="text-sm text-neutral-600">
        There is nothing at this address. Check the link, or ask whoever sent it to you.
      </p>
      <Link href="/" className="text-sm underline underline-offset-4">
        Fiamora home
      </Link>
    </main>
  );
}
