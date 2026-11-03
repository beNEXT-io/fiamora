import type { Metadata } from "next";

/**
 * THE CONSOLE'S JOBS (SPEC-0005 R1b, stop 6) — R1b, COMMIT 0: the page is
 * commit 2's.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleJobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<never> {
  void searchParams;
  throw new Error("R1b, COMMIT 0: the jobs page is commit 2's");
}
