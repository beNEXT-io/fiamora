import type { ReactNode } from "react";
import { Card, RecordList } from "./shared";
import { Table, type TableColumn } from "./table";
import { Toned } from "./toned";
import { CASE_PAGE_WORDS, CASE_WORDS, type ActLink, type CaseRow, type ChainAnswerView, type LegView, type ToneLine } from "./words";

/**
 * A RECORD CARD'S ROW (desk chore 8b): a case's — its lines as themselves, the
 * chain's answer where it is the row's — or an auditor's act page's, whose
 * lines carry their tones (`AuditRow`). One card draws both.
 */
export type RecordRow = Omit<CaseRow, "lines"> & { lines: readonly (string | ToneLine)[] };

/**
 * THE CASE'S CARDS (SPEC-0005 desk chore 8a, §3.2): *The case*, *Legs* and
 * *The decision* — the fourth, *Evidence*, is the evidence page's
 * `EvidenceBurst` under its own title (rule 9). Each draws the finished words
 * `words.ts` built on the server (rule 19); none holds a form — an act is a
 * page of its own (§2a rule 2), linked from the decision card's head.
 */

/**
 * THE CHAIN'S ANSWER IN ITS WORDS (R-41, `chainAnswerWords`): the verb, the
 * witness by block number as a link where there is a block — a node, as the
 * evidence page's *subscan* is — and the stored hash and any correction after
 * it. The decision card's *the chain* row and the Refused table's last cell.
 */
export function ChainAnswerLine({ answer }: { answer: ChainAnswerView }): ReactNode {
  return (
    <>
      {answer.lead}
      {answer.link ? (
        <>
          {" · "}
          <a href={answer.link.href} className="underline underline-offset-4" rel="noreferrer noopener" target="_blank">
            {answer.link.text}
          </a>
        </>
      ) : null}
      {answer.tail ? ` · ${answer.tail}` : null}
    </>
  );
}

/** A record row's value: its lines, a block each — a decision and what it owes, a hold a line, a line in its tone — and the chain's answer where it is the row's. */
function valueOf(row: RecordRow): ReactNode {
  return (
    <>
      {row.lines.map((line, i) => (
        <div key={i}>{typeof line === "string" ? line : <Toned line={line} />}</div>
      ))}
      {row.answer ? (
        <div>
          <ChainAnswerLine answer={row.answer} />
        </div>
      ) : null}
    </>
  );
}

/**
 * A RECORD CARD OF THE CASE'S ROWS — *The case*, and the act pages' record.
 * Its key column: the default, or the card's own where its longest key
 * measures past it (A3) — *The case* sets `w-40`: `settlement-time verdict` is
 * 152 px at 14 px (WebKit, Tailwind's sans stack), and 8 px of slack.
 */
export function CaseRecordCard({ title, rows, keyWidth, aside }: { title: string; rows: readonly RecordRow[]; keyWidth?: "w-32" | "w-40"; aside?: ReactNode }): ReactNode {
  return (
    <Card title={title} aside={aside}>
      <RecordList rows={rows.map((row) => [row.key, valueOf(row)] as const)} keyWidth={keyWidth} />
    </Card>
  );
}

/**
 * THE LEGS' COLUMNS — each its longest content's measured width and 8 px (§2a,
 * desk chore 8a): Leg 32 (the head, 23 at 12 px semibold), Tokens 52 (the
 * head, 44), From and To 188 (`someone not on your books`, 180), Sender and
 * Receiver 67 (`unknown`, 59); Mediator takes the rest.
 */
const LEG_COLUMNS: readonly TableColumn[] = CASE_PAGE_WORDS.legColumns.map((label, i) => ({
  label,
  width: ["32px", "52px", "188px", "188px", "67px", "67px", undefined][i],
}));

/** *Legs* (§3.2): a table, the three affirmations as the chain's words in text — never a pill (§0.6); the card's sentence where none is read back. */
export function LegsCard({ legs }: { legs: readonly ({ key: string } & LegView)[] }): ReactNode {
  return (
    <Card title={CASE_PAGE_WORDS.cards.legs}>
      {legs.length === 0 ? (
        <p className="text-neutral-600">{CASE_WORDS.legsNotRead}</p>
      ) : (
        <Table cols={LEG_COLUMNS} rows={legs.map((leg) => ({ key: leg.key, cells: [leg.leg, leg.tokens, leg.from, leg.to, leg.sender, leg.receiver, leg.mediator] }))} />
      )}
    </Card>
  );
}

/**
 * *The decision* (§3.2): the decision and what it owes, the holds, the
 * exceptions, ours and the chain's for one raised by others, the gate's
 * sentence last — and IN ITS HEAD THE ACTS THE GATES ADMIT, each a link to its
 * page: *Affirm · Refuse · Hold*, or *Complete the decision*, or nothing.
 */
export function DecisionCard({ rows, acts }: { rows: readonly CaseRow[]; acts: readonly ActLink[] }): ReactNode {
  const aside =
    acts.length === 0 ? null : (
      <span className="flex gap-4">
        {acts.map((link) => (
          <a key={link.act} href={link.href} className="text-neutral-900 underline underline-offset-4">
            {link.text}
          </a>
        ))}
      </span>
    );
  return <CaseRecordCard title={CASE_PAGE_WORDS.cards.decision} rows={rows} aside={aside} />;
}
