import type { ReactNode } from "react";
import { ChainAnswerLine } from "./case-cards";
import { Card } from "./shared";
import { Table, type TableColumn } from "./table";
import { SETTLEMENTS_WORDS, type AwaitingRowView, type RefusedRowView, type StackedCell } from "./words";

/**
 * THE TWO TABLES' COLUMNS (desk chore 8a, §3.3; addendum 1, A4): the fixed
 * columns each their longest content's measured width and 8 px (WebKit,
 * Tailwind's sans stack, 14 px, tabular figures), the sentence columns taking
 * the rest and wrapping — Raised 172 (`28 Sep 2026, 23:59 UTC`, 164; what
 * qualifies it wraps beneath); Reference 157 (`0x82828282…828282`, 149);
 * *Awaiting*'s act 130 (`refusal recorded —`, 122 — the fact on two lines,
 * *Refuse* 45), its Legs the rest; *Refused*'s Tokens 125 (`leg 0 · 250
 * tokens`, 117) and Grounds 201 (`UNKNOWN_COUNTERPARTY`, 193 — a longer code
 * widens it, having no break to wrap at), the chain's answer the rest.
 */
const AWAITING_COLUMNS: readonly TableColumn[] = SETTLEMENTS_WORDS.awaitingColumns.map((label, i) => ({
  label,
  width: ["172px", "157px", undefined, "130px"][i],
}));
const REFUSED_COLUMNS: readonly TableColumn[] = SETTLEMENTS_WORDS.refusedColumns.map((label, i) => ({
  label,
  width: ["172px", "157px", "125px", "201px", undefined][i],
}));

/**
 * A CELL OF LINES (the order §4), as `stacked` is on the evidence page: the
 * facts a line each, and beneath them, muted, what qualifies them — the
 * clock's kind and the chain's status under Raised, the read-back under Legs.
 */
function stackedCell(cell: StackedCell): ReactNode {
  return (
    <span className="flex flex-col">
      {cell.lines.map((line, i) => (
        <span key={`line-${i}`}>{line}</span>
      ))}
      {cell.beneath.map((line, i) => (
        <span key={`beneath-${i}`} className="text-neutral-600">
          {line}
        </span>
      ))}
    </span>
  );
}

/**
 * THE SETTLEMENTS TAB (SPEC-0005 desk chore 8a, §3.3; addendum 1, A4; R-41):
 * two cards, each a table, drawing the finished cells `words.ts` built on the
 * server (rule 19).
 *
 * *AWAITING YOUR VERDICT* — what others raised in this asset, which cannot
 * proceed without our mediator's affirmation: Raised · Reference · Legs · the
 * act. *Refuse* is a link to its page (rule 2: the tab mounts no form); where
 * our half is done, the fact replaces it, and is no link.
 *
 * *REFUSED* — what the chain did with each refusal: Raised · Reference ·
 * Tokens · Grounds · The chain's answer, the answer in its four states spelled
 * once (`chainAnswerWords`, `ChainAnswerLine`). The spec's phrase is the card's
 * lead line (A4), above the rows it is true of — and with no rows, the card's
 * sentence alone.
 *
 * Both truths when empty (ruling 31): each card says so in its own sentence.
 */
export function SettlementsTab({
  awaiting,
  refused,
}: {
  awaiting: readonly ({ key: string } & AwaitingRowView)[];
  refused: readonly ({ key: string } & RefusedRowView)[];
}): ReactNode {
  return (
    <>
      <Card title={SETTLEMENTS_WORDS.awaiting} aside={SETTLEMENTS_WORDS.awaitingAside}>
        {awaiting.length === 0 ? (
          <p className="text-neutral-600">{SETTLEMENTS_WORDS.awaitingEmpty}</p>
        ) : (
          <Table
            cols={AWAITING_COLUMNS}
            rows={awaiting.map((row) => ({ key: row.key, cells: [stackedCell(row.raised), row.reference, stackedCell(row.legs), row.act] }))}
          />
        )}
      </Card>
      <Card title={SETTLEMENTS_WORDS.refused} aside={SETTLEMENTS_WORDS.refusedAside}>
        {refused.length === 0 ? (
          <p className="text-neutral-600">{SETTLEMENTS_WORDS.refusedEmpty}</p>
        ) : (
          <>
            <p className="text-neutral-600">{SETTLEMENTS_WORDS.refusedLead}</p>
            <Table
              cols={REFUSED_COLUMNS}
              rows={refused.map((row) => ({
                key: row.key,
                cells: [
                  stackedCell(row.raised),
                  row.reference,
                  stackedCell({ lines: row.tokens, beneath: [] }),
                  row.grounds,
                  <ChainAnswerLine key="answer" answer={row.answer} />,
                ],
              }))}
            />
          </>
        )}
      </Card>
    </>
  );
}
