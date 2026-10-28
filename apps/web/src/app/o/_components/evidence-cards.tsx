import type { ReactNode } from "react";
import { Card, RecordList } from "./shared";
import { Table, type TableColumn } from "./table";
import { Toned } from "./toned";
import { EVIDENCE_WORDS, type EvidenceView } from "./words";

/**
 * THE EVIDENCE PAGE'S THREE CARDS (SPEC-0005 desk chore 7, §3.2; the order
 * §0.2): everything the chain panel said, with full precision, re-homed one
 * step away from the Overview. Components the page draws — and the panel's
 * two test files drive, without the page's gate — each handed the finished
 * words `evidenceView` built on the server (rule 19).
 *
 * POSTGRES ONLY (C48): what they show was read from the tables the service
 * writes, never by dialling it — a stopped worker is exactly when this page is
 * opened, and a page that reached for the process would fail precisely then.
 * Where a fact has no row, the words say *not recorded* and why: a blank that
 * looks like data is worse than a sentence admitting a gap.
 */

const columns = (labels: readonly string[], widths: readonly (string | undefined)[]): TableColumn[] =>
  labels.map((label, index) => ({ label, width: widths[index] }));

/**
 * THE BURST'S COLUMNS, each its content's width (desk chore 5's rule), measured
 * from these cells rather than the drawing's — the drawing's Block column holds
 * the number alone; ours holds the stored hash beneath it: Step 184 (its
 * longest, `receiver_revert_affirmation`, 176 px, and 8 — desk chore 8a: the
 * case page's burst shows a settlement's steps, longer than the asset's
 * `register_account_assets`, 159), Block 232 (the hash line, 219 — the
 * brief's number, §4, past its 8 px; desk chore 8a), First observed 180 (the ISO stamp,
 * 161; a correction wraps beneath it), Extrinsic 150 (144); the link takes the
 * rest.
 */
const BURST = columns(EVIDENCE_WORDS.burstColumns, ["184px", "232px", "180px", "150px", undefined]);

/** The settlements' columns: the pill, the chain's word, the order's eight characters, the reference — the rest. */
const SETTLEMENTS = columns(EVIDENCE_WORDS.settlementColumns, ["80px", "160px", "90px", undefined]);

/**
 * A CELL OF TWO LINES: the fact, and beneath it, muted, what qualifies it — the
 * block and its stored hash; the first observation and its correction. Two
 * cells want it, in one table, so `Table` keeps its shapes (the order §0.9:
 * three would make it the component's).
 */
function stacked(fact: string, beneath: string | null): ReactNode {
  return (
    <span className="flex flex-col">
      <span>{fact}</span>
      {beneath ? <span className="text-neutral-600">{beneath}</span> : null}
    </span>
  );
}

/**
 * THE BURST, one row per step in the chain's order (oldest block first). THE
 * ACT FIRST, THE CORRECTION SECOND (PR 11, 9(a)): the step's first observation
 * leads its cell, the ISO stamp (§2a rule 6) — the table holds no block time —
 * and a correction follows beneath, counted. THE INDEPENDENT WITNESS, BY
 * NUMBER (PR 10, 3(c)): `subscan` opens the block on the explorer, the stored
 * hash beside it is our claim. Each step's events, which no column can hold,
 * follow beneath the table, one muted line each — measured: a step's events run
 * 943 px at 14 px against the card's 926.
 */
export function EvidenceBurst({
  rows,
  events,
  title = EVIDENCE_WORDS.burst,
  empty = EVIDENCE_WORDS.noExtrinsics,
}: EvidenceView["burst"] & {
  /** The card's title and its sentence where nothing is recorded — the case page's *Evidence* (desk chore 8a, §3.2): one table, two cards. */
  title?: string;
  empty?: string;
}): ReactNode {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <p className="text-neutral-600">{empty}</p>
      ) : (
        <>
          <Table
            cols={BURST}
            rows={rows.map((row) => ({
              key: row.key,
              cells: [
                row.step,
                stacked(row.block, row.blockHash),
                stacked(row.firstObserved, row.corrected),
                row.extrinsic,
                <a key="subscan" href={row.href} className="underline underline-offset-4" rel="noreferrer noopener" target="_blank">
                  {EVIDENCE_WORDS.subscan}
                </a>,
              ],
            }))}
          />
          <div className="flex flex-col gap-1">
            {events.map((line, index) => (
              <p key={index} className="text-xs text-neutral-600">
                {line}
              </p>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/**
 * THE KEYS, THE SEATS AND THE SERVICE, a record: the version pair, the issuer's
 * keys, each seat the chain enforces and the free ones, the worker's pulse, the
 * replica and its roots as of now, the operator's queue — the panel's words
 * under their keys, byte for byte (addendum 1, A5), each in its tone: what
 * needs a person amber, what is not recorded muted.
 */
export function EvidenceKeys({ rows }: { rows: EvidenceView["keys"] }): ReactNode {
  return (
    <Card title={EVIDENCE_WORDS.keys}>
      <RecordList rows={rows.map((row) => [row.key, <Toned key={row.key} line={row} />] as const)} />
    </Card>
  );
}

/**
 * THE SETTLEMENTS, a table — present only where the asset has any (rule 7). OUR
 * WORD AND THE CHAIN'S, TOGETHER (ruling 48): the stored state in its pill
 * (the vocabulary's), and beside it the chain's own word, the column naming
 * whose — never one instead of the other, and nothing before the chain has
 * published a status.
 */
export function EvidenceSettlements({ rows }: { rows: EvidenceView["settlements"] }): ReactNode {
  if (rows.length === 0) return null;
  return (
    <Card title={EVIDENCE_WORDS.settlements}>
      <Table cols={SETTLEMENTS} rows={rows.map((row) => ({ key: row.key, cells: [{ pill: row.status }, row.chain, row.order, row.reference] }))} />
    </Card>
  );
}
