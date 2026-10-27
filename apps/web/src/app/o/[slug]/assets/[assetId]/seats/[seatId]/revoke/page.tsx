import type { ReactNode } from "react";

/**
 * THE REVOKE PAGE (SPEC-0005 desk chore 6, §3.5) — commit 1's stub, with its
 * real signature: the page arrives at commit 4.
 */
export default async function RevokeSeatPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string; seatId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  void params;
  void searchParams;
  throw new Error("desk chore 6: the revoke page arrives at commit 4");
}
