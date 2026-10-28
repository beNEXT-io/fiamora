import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** SPEC-0005 desk chore 8b — an exception's act page. Commit 1's stub, with its real signature: it arrives at commit 4. */
export default async function ExceptionActPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; key: string; act: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  void params;
  void searchParams;
  throw new Error("desk chore 8b: an exception's act page arrives at commit 4");
}
