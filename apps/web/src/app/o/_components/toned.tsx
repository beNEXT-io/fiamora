import type { ReactNode } from "react";
import type { LineTone, ToneLine, ToneRow } from "./words";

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

/**
 * A ROW WHOSE TONE CHANGES WITHIN IT (SPEC-0005 R1b, stop 1; addendum 1, C):
 * each line a block of its own, each span in its own tone — the console's
 * gateway card and the evidence page's keys, one shape (rule 9). A row of one
 * line is drawn without a block, as `Toned` draws a line.
 */
export function TonedRow({ row }: { row: Pick<ToneRow, "lines"> }): ReactNode {
  const spans = (line: readonly ToneLine[]) => line.map((span, i) => <Toned key={i} line={span} />);
  if (row.lines.length === 1) return <>{spans(row.lines[0] ?? [])}</>;
  return (
    <span className="flex flex-col">
      {row.lines.map((line, i) => (
        <span key={i}>{spans(line)}</span>
      ))}
    </span>
  );
}
