import type { ReactNode } from "react";

/**
 * THE SEATS PAGE (SPEC-0005 desk chore 6, §3.3) — commit 1's stub, with its
 * real signature: the page arrives at commit 3.
 */
export default async function SeatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  void params;
  void searchParams;
  throw new Error("desk chore 6: the seats page arrives at commit 3");
}
