import type { Metadata } from "next";

/**
 * *CHANGE THE DUTIES POLICY* (SPEC-0005 W4, ruling 6.4) — the policy's form, a
 * page of its own under the seats page. W4, COMMIT 0: a stub, drawn for anyone,
 * so its gate's decoys are red until commit 1 builds it.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PolicyPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await params;
  await searchParams;
  return <main className="flex flex-col gap-4">W4, COMMIT 0</main>;
}
