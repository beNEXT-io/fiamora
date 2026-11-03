/**
 * AN OPERATOR'S PAGE THAT IS NOT THERE (SPEC-0005 R1b, stop 5) — R1b, COMMIT
 * 0: its sentences are commit 2's.
 */
export default async function ConsoleOperatorNotFound(): Promise<never> {
  throw new Error("R1b, COMMIT 0: the operator page's not-found is commit 2's");
}
