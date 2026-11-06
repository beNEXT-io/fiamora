import type { ReactNode } from "react";
import { Table, type TableColumn, stackedCell } from "@/app/o/_components/table";
import { Toned, TonedRow } from "@/app/o/_components/toned";
import type { JobRowView, SubjectRowView } from "./views";
import { JOBS_WORDS } from "./words";

/** A state, its error beneath it as the gateway wrote it — broken where it must, a code with no space in it included. */
function stateCell(row: JobRowView): ReactNode {
  return (
    <span key="state" className="flex flex-col">
      <Toned line={row.state} />
      {row.error === null ? null : (
        <span className={`[overflow-wrap:anywhere]${row.error.tone === "muted" ? " text-neutral-600" : ""}`}>{row.error.text}</span>
      )}
    </span>
  );
}

/** A clock as a date over a time, never wrapped mid-clock; `—` where none is recorded. */
const clockOf = (key: string, cell: JobRowView["lastAttempt"]): ReactNode => (cell === null ? "—" : <span key={key}>{stackedCell(cell)}</span>);

/**
 * EVERY JOB AS A TABLE (SPEC-0005 R1b, stops 5 and 6; R1c, stop 1; console
 * chore 1, stop 2 (e)) — the jobs view's, six columns from eight: the
 * operator, its name holding its line (the column as wide as the longest name
 * on the page); the kind in words; the SUBJECT, the whole reference in its
 * hover title, a link to its own jobs; the STATE, the attempts folded in and
 * said only where more than one, the gateway's error beneath it where there
 * is one; the last attempt and the creation, each a date over a time. The
 * operator a link to its page in the console, never its desk (P-4).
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
          ...(withOperator
            ? [
                row.operator === null ? (
                  "—"
                ) : (
                  <a key="operator" href={row.operator.href} className="whitespace-nowrap underline underline-offset-4">
                    {row.operator.text}
                  </a>
                ),
              ]
            : []),
          row.kind,
          <a key="subject" href={row.subject.href} title={row.subject.title} className="underline underline-offset-4">
            {row.subject.text}
          </a>,
          stateCell(row),
          clockOf("last", row.lastAttempt),
          clockOf("created", row.created),
        ],
      }))}
    />
  );
}

/**
 * ONE SUBJECT'S JOBS, FIRST TO LAST (console chore 1, stop 2 (d)) — level
 * three, four columns: the step in words, its state — a stopped or failing
 * step amber, the gateway's error beneath it as written — its creation and its
 * last attempt, each a date over a time.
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
 * EVERY SUBJECT, ONE ROW EACH (console chore 1, stop 2 (c)) — levels one and
 * two: the subject, a link to its own jobs, its kind beneath; its operator, a
 * link to its page in the console; its CHAIN on a line — the steps first to
 * last, each with its mark; its state, amber with *since* beneath where a
 * person or the gateway still owes it; its last clock, one line.
 */
export function SubjectsTable({ rows }: { rows: readonly SubjectRowView[] }): ReactNode {
  return (
    <Table
      cols={JOBS_WORDS.subjectColumns.map((label) => ({ label }))}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          <span key="subject" className="flex flex-col">
            <a href={row.subject.href} title={row.subject.title} className="underline underline-offset-4">
              {row.subject.text}
            </a>
            <span className="text-neutral-600">{row.subject.kind}</span>
          </span>,
          row.operator === null ? (
            "—"
          ) : (
            <a key="operator" href={row.operator.href} className="whitespace-nowrap underline underline-offset-4">
              {row.operator.text}
            </a>
          ),
          <TonedRow key="chain" row={{ lines: [row.chain] }} />,
          <span key="state" className="flex flex-col">
            <Toned line={row.state.line} />
            {row.state.beneath === null ? null : <span className="whitespace-nowrap text-neutral-600">{row.state.beneath}</span>}
          </span>,
          <span key="last" className="whitespace-nowrap">
            {row.last}
          </span>,
        ],
      }))}
    />
  );
}
