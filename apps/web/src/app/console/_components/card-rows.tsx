import type { ReactNode } from "react";
import { Table } from "@/app/o/_components/table";
import type { CardRow } from "./words";

/**
 * THE HOME'S COUNTED CARDS, DRAWN (SPEC-0005 R1b, stops 2 and 3; ruling 3):
 * the founder's three columns — the label, muted; the number, tabular and
 * bold; what it says, muted — amber where a person is needed, the number with
 * it, and a link after the words where the row has one. The house's one table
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
            {/* CONSOLE CHORE 1 (P2): beside the failing count, amber — *· 1 stopped*. */}
            {row.aside ? <span className="font-normal text-amber-800"> {row.aside}</span> : null}
          </span>,
          <span key="says" className={row.amber ? "text-amber-800" : "text-neutral-600"}>
            {row.says}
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
