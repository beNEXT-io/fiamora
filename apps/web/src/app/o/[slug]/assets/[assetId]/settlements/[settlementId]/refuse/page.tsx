import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** SPEC-0005 desk chore 8a — the refuse page. Commit 1's stub, with its real signature: it arrives at commit 5. */
export default async function RefusePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; settlementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  void params;
  void searchParams;
  throw new Error("desk chore 8a: the refuse page arrives at commit 5");
}
