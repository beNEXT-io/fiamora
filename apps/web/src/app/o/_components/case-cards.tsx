import type { ReactNode } from "react";
import type { ActLink, CaseRow, LegView } from "./words";

/**
 * THE CASE'S CARDS (SPEC-0005 desk chore 8a, §3.2): *The case*, *Legs* and
 * *The decision* — the evidence is the evidence page's `EvidenceBurst`.
 * Commit 1's stubs, with their real signatures: they arrive at commit 3.
 */

export function CaseRecordCard({ title, rows, keyWidth }: { title: string; rows: readonly CaseRow[]; keyWidth?: "w-32" | "w-40" }): ReactNode {
  void title;
  void rows;
  void keyWidth;
  throw new Error("desk chore 8a: the case's record card arrives at commit 3");
}

export function LegsCard({ legs }: { legs: readonly ({ key: string } & LegView)[] }): ReactNode {
  void legs;
  throw new Error("desk chore 8a: the Legs card arrives at commit 3");
}

export function DecisionCard({ rows, acts }: { rows: readonly CaseRow[]; acts: readonly ActLink[] }): ReactNode {
  void rows;
  void acts;
  throw new Error("desk chore 8a: the decision card arrives at commit 3");
}
