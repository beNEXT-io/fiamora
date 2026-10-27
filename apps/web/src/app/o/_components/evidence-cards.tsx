import type { ReactNode } from "react";
import type { EvidenceView } from "./words";

/**
 * THE EVIDENCE PAGE'S THREE CARDS (SPEC-0005 desk chore 7, §3.2) — commit 1's
 * stubs, with their real signatures: they arrive at commit 3.
 */
export function EvidenceBurst({ rows, events }: EvidenceView["burst"]): ReactNode {
  void rows;
  void events;
  throw new Error("desk chore 7: the burst's card arrives at commit 3");
}

export function EvidenceKeys({ rows }: { rows: EvidenceView["keys"] }): ReactNode {
  void rows;
  throw new Error("desk chore 7: the keys' card arrives at commit 3");
}

export function EvidenceSettlements({ rows }: { rows: EvidenceView["settlements"] }): ReactNode {
  void rows;
  throw new Error("desk chore 7: the settlements' card arrives at commit 3");
}
