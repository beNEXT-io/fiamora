import type { ReactNode } from "react";

/**
 * THE EVIDENCE PAGE (SPEC-0005 desk chore 7, §3.2) — commit 1's stub, with
 * its real signature: the page arrives at commit 3.
 */
export default async function EvidencePage({
  params,
}: {
  params: Promise<{ slug: string; assetId: string }>;
}): Promise<ReactNode> {
  void params;
  throw new Error("desk chore 7: the evidence page arrives at commit 3");
}
