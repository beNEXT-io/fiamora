import type { Metadata } from "next";

/**
 * AN OPERATOR'S OWN PAGE IN THE CONSOLE (SPEC-0005 R1b, stop 5) — R1b, COMMIT
 * 0: the page is commit 2's.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleOperatorPage({ params }: { params: Promise<{ slug: string }> }): Promise<never> {
  void params;
  throw new Error("R1b, COMMIT 0: an operator's page is commit 2's");
}
