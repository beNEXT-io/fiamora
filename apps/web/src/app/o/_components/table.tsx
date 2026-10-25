import type { ReactNode } from "react";
import type { PillWord } from "./pill";

/**
 * A TABLE'S CELL (SPEC-0005 desk chore 5, §3.4): a string as text; a link;
 * a stored word as a pill; a muted aside; or a node drawn as itself.
 */
export type Cell = string | { text: string; href: string } | { pill: PillWord } | { muted: string } | ReactNode;

/** A column: its label (empty for an unlabelled one) and its width, a CSS length on its `<col>`. */
export interface TableColumn {
  label: string;
  width?: string;
}

/** A row: a key, and its cells in the columns' order. */
export interface TableRow {
  key: string;
  cells: readonly Cell[];
}

/** ONE TABLE, from one component (desk chore 5, commit 3). */
export function Table({ cols, rows }: { cols: readonly TableColumn[]; rows: readonly TableRow[] }): ReactNode {
  void cols;
  void rows;
  throw new Error("desk chore 5: the table arrives at commit 3");
}
