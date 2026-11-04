import type { ReactNode } from "react";
import { Table, type TableColumn } from "@/app/o/_components/table";
import { Toned } from "@/app/o/_components/toned";
import type { JobRowView } from "./views";
import { JOBS_WORDS } from "./words";

/**
 * THE JOBS AS A TABLE (SPEC-0005 R1b, stops 5 and 6) — the jobs page's, and an
 * operator's page's without its Operator column: the kind, the reference as
 * the gateway keys it — short, its first eight (a mediation's each half's),
 * whole in its hover title — the standing in words (the yield told apart),
 * the attempts, the last and next attempts and the clock it was created, and
 * the gateway's own error as written — a queued row's wait muted. EVERY CLOCK
 * ON ONE LINE, never wrapped (the founder at the walk). The operator, where
 * the table names one, is a link to its page in the console, never its desk
 * (P-4).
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
          <span key="ref" title={row.reference.title}>
            {row.reference.text}
          </span>,
          <Toned key="state" line={row.state} />,
          row.attempts,
          oneLine("last", row.lastAttempt),
          oneLine("next", row.nextAttempt),
          row.error === null ? "" : row.error.tone === "muted" ? { muted: row.error.text } : row.error.text,
          oneLine("created", row.created),
        ],
      }))}
    />
  );
}
