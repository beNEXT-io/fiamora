import type { ReactNode } from "react";
import type { LineTone, ToneLine } from "./words";

/**
 * A LINE'S TONE, DRAWN (SPEC-0005 desk chore 7; the charter's §2a rule 5):
 * as itself; muted, as a fact the record does not hold is said; or amber —
 * the one tone the desk keeps for a state that needs a person, a marked line
 * and never a pill holding a sentence (the brief §6.4). `text-amber-800` is
 * the refusal banner's amber, the tree's one. Once, here (rule 9): the On
 * chain card and the evidence page's keys draw it.
 */
const TONE: Record<LineTone, string | undefined> = { plain: undefined, muted: "text-neutral-600", amber: "text-amber-800" };

export function Toned({ line }: { line: ToneLine }): ReactNode {
  const className = TONE[line.tone];
  return className ? <span className={className}>{line.text}</span> : line.text;
}
