import type { ReactNode } from "react";

/**
 * THE TOKENIZE PAGE (SPEC-0005 desk chore 7, §3.4) — commit 1's stub, with
 * its real signature: the page arrives at commit 5.
 */
export default async function TokenizePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; assetId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactNode> {
  void params;
  void searchParams;
  throw new Error("desk chore 7: the Tokenize page arrives at commit 5");
}
