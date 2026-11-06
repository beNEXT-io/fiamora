import type { ReactNode } from "react";
import { Table, type TableColumn } from "@/app/o/_components/table";
import { Toned } from "@/app/o/_components/toned";
import type { JobRowView } from "./views";
import { JOBS_WORDS } from "./words";

/**
 * THE JOBS AS A TABLE (SPEC-0005 R1b, stops 5 and 6; R1c, stop 1) — the jobs
 * page's, and an operator's page's without its Operator column, eight columns
 * from nine (the founder at R1b's walk): the kind; the SUBJECT — the asset's
 * name or the settlement's short reference, the whole reference in its hover
 * title, a link to the jobs about it; the STATE in words, a failing job's
 * retry clock folded in; the attempts, the last attempt and the clock it was
 * created, and the gateway's own error as written — a queued row's wait
 * muted. EVERY CLOCK ON ONE LINE, never wrapped (the founder at the walk).
 * The operator, where the table names one, is a link to its page in the
 * console, never its desk (P-4); so is every subject.
 */
export function JobsTable({ rows, withOperator }: { rows: readonly JobRowView[]; withOperator: boolean }): ReactNode {
  const labels = withOperator ? JOBS_WORDS.columns : JOBS_WORDS.columns.slice(1);
  const cols: TableColumn[] = labels.map((label) => ({ label, ...(label === "Attempts" ? { numeric: true } : {}) }));
  const oneLine = (key: string, clock: string) => (
    <span key={key} className="whitespace-nowrap">
      {clock}
    </span>
  );
  return (
    <Table
      cols={cols}
      rows={rows.map((row) => ({
        key: row.key,
        cells: [
          ...(withOperator ? [row.operator === null ? "—" : { text: row.operator.text, href: row.operator.href }] : []),
          row.kind,
          <a key="subject" href={row.subject.href} title={row.subject.title} className="whitespace-nowrap underline underline-offset-4">
            {row.subject.text}
          </a>,
          <span key="state" className="whitespace-nowrap">
            <Toned line={row.state} />
          </span>,
          row.attempts,
          oneLine("last", row.lastAttempt),
          row.error === null ? "" : row.error.tone === "muted" ? { muted: row.error.text } : row.error.text,
          oneLine("created", row.created),
        ],
      }))}
    />
  );
}
