import type { ReactNode } from "react";
import { Table } from "@/app/o/_components/table";
import { Spans } from "./spans";
import type { CardRow } from "./words";

/**
 * THE HOME'S COUNTED CARDS, DRAWN (SPEC-0005 R1b, stops 2 and 3; ruling 3) —
 * and the jobs page's three rows (console chore 1, addendum 3, B), the same
 * component: the founder's three columns — the label, muted; the number, tabular and
 * bold; what it says, muted — amber where a person is needed, the number with
 * it, and a link after the words where the row has one — or inside them, where
 * the words carry their act (chain chore 5, F9: the first row's *Retry it, or
 * Retire it*). The house's one table
 * with no column labels: a list, unruled (§2a rule 8; `Table`'s own rule).
 * The label's column is its longest label's measure — `failures, last 24 h`
 * — and 8 px; the number's, a four-digit count's.
 */
export function CardRows({ rows }: { rows: readonly CardRow[] }): ReactNode {
  return (
    <Table
      cols={[{ label: "", width: "176px" }, { label: "", width: "36px" }, { label: "" }]}
      rows={rows.map((row) => ({
        key: row.label,
        cells: [
          { muted: row.label },
          <span key="n" className={`whitespace-nowrap font-semibold tabular-nums${row.amber ? " text-amber-800" : ""}`}>
            {row.number}
          </span>,
          <span key="says" className={row.amber ? "text-amber-800" : "text-neutral-600"}>
            {typeof row.says === "string" ? row.says : <Spans spans={row.says} />}
            {row.link ? (
              <>
                {" · "}
                <a href={row.link.href} className="text-neutral-900 underline underline-offset-4">
                  {row.link.text}
                </a>
              </>
            ) : null}
          </span>,
        ],
      }))}
    />
  );
}
