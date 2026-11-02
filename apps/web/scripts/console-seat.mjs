/**
 * THE FIRST PLATFORM SEAT (SPEC-0005 R1a, stop 3) — R1a, COMMIT 0: a stub.
 */

/** R1a, COMMIT 0: the reason's floor — not yet the platform's. */
export const CONSOLE_REASON_FLOOR = 0;

/** R1a, COMMIT 0: refuses everything. */
export function refusal() {
  return "R1a, COMMIT 0: console-seat refuses everything";
}

/** R1a, COMMIT 0. */
export async function seat() {
  throw new Error("R1a, COMMIT 0: seat");
}
