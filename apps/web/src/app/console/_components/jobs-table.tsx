import type { ReactNode } from "react";
import { Table, type TableColumn, stackedCell } from "@/app/o/_components/table";
import { Toned, TonedRow } from "@/app/o/_components/toned";
import type { LineTone } from "@/app/o/_components/words";
import { Spans } from "./spans";
import type { JobRowView, SubjectRowView } from "./views";
import { JOBS_WORDS } from "./words";

/** A line beneath a State: muted, amber or plain as its tone says — broken where it must, a code with no space in it included. */
const beneathClass = (line: { tone: LineTone }): string =>
  `[overflow-wrap:anywhere]${line.tone === "muted" ? " text-neutral-600" : line.tone === "amber" ? " text-amber-800" : ""}`;

/**
 * A STATE IN ONE WORD (addendum 3, C), and beneath it only what is there — the step's detail, the act's line, the
 * attempts, the gateway's error; a line that carries its act drawn as spans, its links among them (chain chore 5, F9).
 */
function stateCell(row: JobRowView): ReactNode {
  return (
    <span key="state" className="flex flex-col">
      <Toned line={row.state} />
      {row.beneath.map((line, i) => (
        <span key={`beneath-${i}`} className={beneathClass(line)}>
          {"spans" in line ? <Spans spans={line.spans} /> : line.text}
        </span>
      ))}
    </span>
  );
}

/** A clock as a date over a time, never wrapped mid-clock; *never attempted* where none is recorded (addendum 3, E). */
const clockOf = (key: string, cell: JobRowView["lastAttempt"]): ReactNode =>
  typeof cell === "string" ? (
    <span key={key} className="text-neutral-600">
      {cell}
    </span>
  ) : (
    <span key={key}>{stackedCell(cell)}</span>
  );

/** A SUBJECT, STACKED (addendum 3, C) — the Operators register's shape: the name a person knows, a link to its own jobs, the whole id on hover; its kind and short id beneath. */
const subjectOf = (subject: JobRowView["subject"]): ReactNode => (
  <span key="subject" className="flex flex-col">
    <a href={subject.href} title={subject.title} className="underline underline-offset-4">
      {subject.text}
    </a>
    <span className="text-neutral-600">{subject.beneath}</span>
  </span>
);

/** An operator's name, a link to its page in the console — never its desk (P-4); `—` where nobody holds it. */
const operatorOf = (operator: JobRowView["operator"]): ReactNode =>
  operator === null ? (
    "—"
  ) : (
    <a key="operator" href={operator.href} className="whitespace-nowrap underline underline-offset-4">
      {operator.text}
    </a>
  );

/**
 * EVERY JOB AS A TABLE (SPEC-0005 R1b, stops 5 and 6; R1c, stop 1; console
 * chore 1, stop 2 (e); addendum 3, C) — the jobs view's, six columns: the
 * operator, its name holding its line; the kind in words; the SUBJECT stacked,
 * a link to its own jobs; the STATE in one word, *after ⟨N⟩ attempts* beneath
 * only where more than one and the gateway's error only where there is one;
 * the last attempt — *never attempted* where none — and the creation, each a
 * date over a time.
 */
export function JobsTable({ rows, withOperator }: { rows: readonly JobRowView[]; withOperator: boolean }): ReactNode {
  const labels = withOperator ? JOBS_WORDS.columns : JOBS_WORDS.columns.slice(1);
  const cols: TableColumn[] = labels.map((label) => ({ label }));
  return (
    <Table
      cols={cols}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          ...(withOperator ? [operatorOf(row.operator)] : []),
          row.kind,
          subjectOf(row.subject),
          stateCell(row),
          clockOf("last", row.lastAttempt),
          clockOf("created", row.created),
        ],
      }))}
    />
  );
}

/**
 * ONE SUBJECT'S JOBS, FIRST TO LAST (console chore 1, stop 2 (d); addendum 3,
 * C) — level three, four columns: the step in words; its State in one word —
 * the stopped or waiting step amber with its clock and what it means beneath,
 * the stopped step's *Retry · Retire* (chain chore 5), a retired or retried
 * step its act, the failing step its retry, the gateway's error beneath as
 * written — its creation and its last attempt, each a date over a time.
 */
export function StepsTable({ rows }: { rows: readonly JobRowView[] }): ReactNode {
  return (
    <Table
      cols={JOBS_WORDS.stepColumns.map((label) => ({ label }))}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [row.kind, stateCell(row), clockOf("created", row.created), clockOf("last", row.lastAttempt)],
      }))}
    />
  );
}

/**
 * THE SUBJECTS' FIVE COLUMNS, AT THE FOUNDER'S WIDTHS (addendum 3, C): each
 * `<col>` Subject 200 · Operator 150 · Chain 330 · State 90 · Last 150 px — the
 * `Table` adds the cell's own 16 px to the content's width given here — so a
 * six-step chain holds one line.
 */
const SUBJECT_COLUMN_WIDTHS = ["184px", "134px", "314px", "74px", "134px"] as const;

/**
 * EVERY SUBJECT, ONE ROW EACH (console chore 1, stop 2 (c); addendum 3, C) —
 * levels one and two: the subject stacked, a link to its own jobs; its
 * operator, a link to its page in the console; its CHAIN on a line — the steps
 * first to last, each with its mark; its STATE in one word, amber for stopped
 * and waiting, nothing beneath; its last clock, one line, no seconds.
 */
export function SubjectsTable({ rows }: { rows: readonly SubjectRowView[] }): ReactNode {
  return (
    <Table
      cols={JOBS_WORDS.subjectColumns.map((label, i) => ({ label, width: SUBJECT_COLUMN_WIDTHS[i] as string }))}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          subjectOf(row.subject),
          operatorOf(row.operator),
          <TonedRow key="chain" row={{ lines: [row.chain] }} />,
          <Toned key="state" line={row.state} />,
          <span key="last" className="whitespace-nowrap">
            {row.last}
          </span>,
        ],
      }))}
    />
  );
}
