import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** SPEC-0005 desk chore 8a — the case page. Commit 1's stub, with its real signature: it arrives at commit 3. */
export default async function CasePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; settlementId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  void params;
  void searchParams;
  throw new Error("desk chore 8a: the case page arrives at commit 3");
}
