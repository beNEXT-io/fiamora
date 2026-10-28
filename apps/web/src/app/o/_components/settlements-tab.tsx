import type { ReactNode } from "react";
import type { AwaitingRowView, RefusedRowView } from "./words";

/**
 * THE SETTLEMENTS TAB (SPEC-0005 desk chore 8a, §3.3; addendum 1, A4): two
 * cards, *Awaiting your verdict* and *Refused*, each a table. Commit 1's stub,
 * with its real signature: it arrives at commit 5.
 */
export function SettlementsTab({
  awaiting,
  refused,
}: {
  awaiting: readonly ({ key: string } & AwaitingRowView)[];
  refused: readonly ({ key: string } & RefusedRowView)[];
}): ReactNode {
  void awaiting;
  void refused;
  throw new Error("desk chore 8a: the Settlements tab arrives at commit 5");
}
