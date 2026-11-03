import type { Metadata } from "next";

/**
 * THE CONSOLE'S OPERATORS, AS A REGISTER (SPEC-0005 R1b, stop 4) — R1b, COMMIT
 * 0: the register is commit 2's.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ConsoleOperatorsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<never> {
  void searchParams;
  throw new Error("R1b, COMMIT 0: the Operators register is commit 2's");
}
