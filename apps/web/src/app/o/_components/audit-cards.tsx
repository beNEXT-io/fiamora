import type { ReactNode } from "react";
import { Card, RecordList } from "./shared";
import { Pill } from "./pill";
import { Table, stackedCell, type Cell, type TableColumn } from "./table";
import { Toned } from "./toned";
import {
  AUDIT_CARD_WORDS,
  type AttestationRowView,
  type AuditCardView,
  type AuditCell,
  type AuditRow,
  type ExceptionRowView,
  type ToneLine,
} from "./words";

/**
 * THE AUDIT TAB'S CARDS (SPEC-0005 desk chore 8b, §3.4; ruling 6.5): each
 * check a card that states its result in its head — muted in the normal
 * state, amber where it fails (rule 5) — its rows a record list, and what is
 * behind the result a native disclosure inside the card: a `<details>` with
 * no `open` attribute and no script, its table in the markup whether open or
 * shut. Each draws the finished words `words.ts` built on the server (rule 19).
 */

/** A row's value: its lines, a block each, each in its tone. */
function valueOf(row: AuditRow): ReactNode {
  return (
    <>
      {row.lines.map((line, i) => (
        <div key={i}>
          <Toned line={line} />
        </div>
      ))}
    </>
  );
}

/**
 * A DISCLOSURE'S CELL, BY ITS KIND (desk chore 8c, §3.5; rulings 6.1, 6.6): a
 * fact, or a link — the Reference opening its case — as the table draws them;
 * a toned line in its tone (an uncovered decision amber, an absent side
 * muted); the stacked Decision cell through `stackedCell`, the one stacked cell
 * (rule 9).
 */
function disclosureCell(cell: AuditCell): Cell {
  if (typeof cell === "string" || "href" in cell) return cell;
  if ("tone" in cell) return <Toned line={cell} />;
  return stackedCell(cell);
}

/** A DISCLOSURE'S SUMMARY, in a link's style: a word a person clicks, with no script behind it. */
const SUMMARY = "cursor-pointer text-neutral-900 underline underline-offset-4";

/**
 * THE DISCLOSURES' COLUMNS, BY THEIR LABEL (A5; addendum 1, §D's lesson — found
 * at dc8-09, desk chore 8b commit 4b): each its widest and 8 px in the half
 * card — Tokens 52 (its head, 44 at 12 px semibold; a figure past 10,000
 * widens it, digits never break), Reference 157 (`0x88888888…888888`, 149, so
 * the short form never wraps after its ellipsis); Holder, Decision, Sender and
 * Receiver take the rest and wrap.
 */
const DISCLOSURE_WIDTHS: Readonly<Record<string, string>> = { Tokens: "52px", Reference: "157px" };

/** One of the four cards (§3.4): its title, its result as the aside, its rows, its disclosures beneath them. */
export function AuditCard({ card }: { card: AuditCardView }): ReactNode {
  return (
    <Card title={card.title} aside={<Toned line={card.aside} />}>
      <RecordList rows={card.rows.map((row) => [row.key, valueOf(row)] as const)} />
      {card.disclosures.map((d) => (
        <details key={d.summary}>
          <summary className={SUMMARY}>{d.summary}</summary>
          <Table cols={d.columns.map((label) => ({ label, width: DISCLOSURE_WIDTHS[label] }))} rows={d.rows.map((r) => ({ key: r.key, cells: r.cells.map(disclosureCell) }))} />
        </details>
      ))}
      {/* THE CARD'S FOOT (desk chore 9, addendum 1, G): a link where the card has one — the Cap table's to the Holders tab. */}
      {card.link ? (
        <p>
          <a href={card.link.href} className="text-neutral-900 underline underline-offset-4">
            {card.link.text}
          </a>
        </p>
      ) : null}
    </Card>
  );
}

/**
 * THE EXCEPTIONS TABLE'S COLUMNS (A3), each its longest content's measured
 * width and 8 px (WebKit, Tailwind's sans stack, 14 px, tabular figures):
 * Settlement 157 (the reference beneath the tokens at its widest, all
 * digits, `0x88888888…888888`, 149 — addendum 1, §D's lesson; A3's 150 was
 * measured on a letter-heavy one, 142); State 136 (`by Priya S. (auditor)`,
 * 128, under the pill — a longer name wraps); When 172 (`29 Sep 2026, 12:40
 * UTC`, 164); the acts 107 (`Close` and `Reopen` as two links 12 px apart,
 * 99 — A3's 106 measured `Close · Reopen` as one string, 98); Finding takes
 * the rest and wraps.
 */
const EXCEPTION_COLUMNS: readonly TableColumn[] = AUDIT_CARD_WORDS.exceptionsColumns.map((label, i) => ({
  label,
  width: [undefined, "157px", "136px", "172px", "107px"][i],
}));

/**
 * THE EXCEPTIONS CARD (§3.4): the count by status as the aside; the table; the keys no longer raised beneath it, muted;
 * *Record an exception* in the head. A settlement's subject a link to its case (desk chore 8c, §4; ruling 6.1).
 */
export function ExceptionsCard({
  aside,
  rows,
  history,
  recordHref,
}: {
  aside: ToneLine;
  rows: readonly ({ key: string } & ExceptionRowView)[];
  history: readonly string[];
  recordHref: string;
}): ReactNode {
  return (
    <Card
      title={AUDIT_CARD_WORDS.cards.exceptions}
      aside={
        <span className="flex items-center gap-4">
          <Toned line={aside} />
          <a href={recordHref} className="text-neutral-900 underline underline-offset-4">
            {AUDIT_CARD_WORDS.record}
          </a>
        </span>
      }
    >
      <Table
        cols={EXCEPTION_COLUMNS}
        rows={rows.map((x) => ({
          key: x.key,
          cells: [
            x.finding,
            x.settlementHref ? (
              <a key="settlement" href={x.settlementHref} className="underline underline-offset-4">
                {stackedCell(x.settlement)}
              </a>
            ) : (
              stackedCell(x.settlement)
            ),
            <span key="state" className="flex flex-col items-start gap-1">
              <Pill word={x.state.pill} />
              {x.state.lines.map((line, i) => (
                <span key={`line-${i}`}>{line}</span>
              ))}
              {x.state.beneath.map((line, i) => (
                <span key={`beneath-${i}`} className="text-neutral-600">
                  {line}
                </span>
              ))}
            </span>,
            stackedCell(x.when),
            <span key="acts" className="flex flex-wrap gap-x-3">
              {x.acts.map((act) => (
                <a key={act.href} href={act.href} className="underline underline-offset-4">
                  {act.text}
                </a>
              ))}
            </span>,
          ],
        }))}
      />
      {history.map((line, i) => (
        <p key={`history-${i}`} className="text-neutral-600">
          {line}
        </p>
      ))}
    </Card>
  );
}

/**
 * THE ATTESTATIONS TABLE'S COLUMNS (A4), measured as above: By 57
 * (`Priya S.`, 49); Block 107 (a ten-digit block, 99); Period 145
 * (`28 Sep – 3 Oct 2026`, 137 — a year's turn wraps); Attested 172; File 189
 * (`file · 8888888888…888888`, 181 — `truncate` keeps ten characters of a
 * bare sum, not A4's eight, and digits are the widest); Supply takes the rest
 * — the readback's sentence on two lines.
 */
const ATTESTATION_COLUMNS: readonly TableColumn[] = AUDIT_CARD_WORDS.attestationsColumns.map((label, i) => ({
  label,
  width: ["57px", "107px", "145px", "172px", undefined, "189px"][i],
}));

/** THE ATTESTATIONS CARD (§3.4): the count and the last block as the aside; the table; *Attest* in the head — or, with no cursor, the refusal's sentence beneath the table and no link. */
export function AttestationsCard({
  aside,
  rows,
  attest,
}: {
  aside: ToneLine;
  rows: readonly ({ key: string } & AttestationRowView)[];
  attest: { href: string } | { refusal: string };
}): ReactNode {
  return (
    <Card
      title={AUDIT_CARD_WORDS.cards.attestations}
      aside={
        <span className="flex items-center gap-4">
          <Toned line={aside} />
          {"href" in attest ? (
            <a href={attest.href} className="text-neutral-900 underline underline-offset-4">
              {AUDIT_CARD_WORDS.attest}
            </a>
          ) : null}
        </span>
      }
    >
      <Table
        cols={ATTESTATION_COLUMNS}
        rows={rows.map((a) => ({
          key: a.key,
          cells: [
            a.by,
            a.block,
            a.period,
            a.attested,
            a.supply,
            <span key="file" title={a.file.title}>
              <a href={a.file.href} className="underline underline-offset-4">
                {a.file.text}
              </a>
              {` · ${a.file.sum}`}
            </span>,
          ],
        }))}
      />
      {"refusal" in attest ? <p className="text-neutral-600">{attest.refusal}</p> : null}
    </Card>
  );
}
