import { isValidElement, type ReactNode } from "react";
import { Pill, type PillWord } from "./pill";
import type { StackedCell } from "./words";

/**
 * A TABLE'S CELL (SPEC-0005 desk chore 5, §3.4): a string as text; a link;
 * a stored word as a pill; a muted aside; or a node drawn as itself.
 */
export type Cell = string | { text: string; href: string } | { pill: PillWord } | { muted: string } | { zero: string } | ReactNode;

/**
 * A HEADER THAT SORTS (desk chore 9, the order §0.5): its words, the link that
 * sorts by it — the same header again reverses, the page's to say — and, on
 * the sorted one, which way, carried as the `<th>`'s `aria-sort` and drawn as
 * its arrow.
 */
export interface SortingHeader {
  text: string;
  href: string;
  sort?: "ascending" | "descending";
}

/**
 * A column: its label (empty for an unlabelled one), or a header that sorts;
 * its content's width, a CSS length — the `<col>` adds the cell's own
 * padding; and whether it holds figures (SPEC-0005 R1b, stop 4): a figure's
 * column, head and cells, is right-aligned, so its digits line up by place.
 */
export interface TableColumn {
  label: string | SortingHeader;
  width?: string;
  numeric?: boolean;
}

/** A column's words, whatever its header. */
const labelText = (label: TableColumn["label"]): string => (typeof label === "string" ? label : label.text);

/** A header as the reader sees it: its words, or its link — and the sorted one's arrow beside the link, not in it. */
function head(label: TableColumn["label"]): ReactNode {
  if (typeof label === "string") return label;
  return (
    <>
      <a href={label.href} className="underline underline-offset-4">
        {label.text}
      </a>
      {label.sort ? <span aria-hidden="true">{label.sort === "ascending" ? " ↑" : " ↓"}</span> : null}
    </>
  );
}

/** A row: a key, and its cells in the columns' order. */
export interface TableRow {
  key: string;
  cells: readonly Cell[];
}

/** One of the four cell shapes this component draws itself — never an element, a list or a promise, which are nodes. */
const shaped = (cell: Cell): cell is { text: string; href: string } | { pill: PillWord } | { muted: string } | { zero: string } =>
  typeof cell === "object" &&
  cell !== null &&
  !isValidElement(cell) &&
  !Array.isArray(cell) &&
  ("href" in cell || "pill" in cell || "muted" in cell || "zero" in cell);

/**
 * A cell as the reader sees it: a link underlined as every link is, a pill, a
 * muted aside, a zero greyed — the founder's register (R1b): greyed so the eye
 * lands on what is there — or the text or node itself.
 */
function drawn(cell: Cell): ReactNode {
  if (!shaped(cell)) return cell as ReactNode;
  if ("href" in cell) {
    return (
      <a href={cell.href} className="underline underline-offset-4">
        {cell.text}
      </a>
    );
  }
  if ("pill" in cell) return <Pill word={cell.pill} />;
  if ("zero" in cell) return <span className="text-neutral-400">{cell.zero}</span>;
  return <span className="text-neutral-600">{cell.muted}</span>;
}

/**
 * A CELL OF LINES (desk chore 8a, the order §4; desk chore 8b, rule 9): the
 * facts a line each, and beneath them, muted, what qualifies them — the
 * evidence page's block and its hash, the Settlements tab's clock and its
 * kind, the Audit tab's subject and its reference. Three tables draw it, so it
 * is the component's. A cell marked `oneLine` keeps each line unwrapped — the
 * console register's clock (R1b) — and its muted lines beneath still wrap.
 */
export function stackedCell(cell: StackedCell): ReactNode {
  return (
    <span className="flex flex-col">
      {cell.lines.map((line, i) => (
        <span key={`line-${i}`} className={cell.oneLine ? "whitespace-nowrap" : undefined}>
          {line}
        </span>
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
 * ONE TABLE, FROM ONE COMPONENT (SPEC-0005 desk chore 5, §3.4; the charter's
 * §2a rule 8): a list of records with more than one fact per row is a real
 * `<table>` — a `<thead>` with one `<th scope="col">` per column, a `<tbody>`
 * with one `<tr>` per row — and its digits line up (`tabular-nums`). Nothing
 * is mono. The Offerings tab, the Orders tab and the offering's page draw it;
 * chores 6, 8 and 9 take it from here.
 *
 * THE WIDTHS ARE EACH COLUMN'S, on its `<col>` as an inline `style` — and not
 * a `w-[…]` class: Tailwind v4 generates only the classes it finds spelled
 * out in the source, and a width that arrives as data is one it never saw
 * (addendum 2 §2.2; the marketplace colours are styled inline for the same
 * reason). A page gives each column its CONTENT's width, the order's numbers
 * (§0.9); the `<col>` adds the cell's own right padding (`pr-4`, 1rem), so
 * the columns sit where the drawings put them — measured, each drawn column
 * is its number and 16 px. A column without a width takes the rest.
 *
 * A TABLE WIDER THAN ITS COLUMN SCROLLS INSIDE ITS CARD (the order §11): its
 * wrapper is `overflow-x-auto`, which scrolls only when the table does not
 * fit — the pictures' tables fit the 960 px column — so on a narrow window
 * the page itself never scrolls sideways.
 *
 * AN EMPTY LIST DRAWS NO TABLE: the page keeps its one sentence (*No orders
 * yet.*, *None yet.*). No sorting of its own, no paging, no script — a header
 * may be a LINK that sorts (desk chore 9), the page's read doing the sorting
 * and the `<th>` carrying `aria-sort`; nothing else moves.
 *
 * A TABLE NO COLUMN LABELS IS A LIST OF NAMES, NOT A REGISTER (desk chore 6,
 * the order §0.1; addendum 1, A1): one condition, here — no `<thead>`, and
 * its rows unruled and closer (`py-1.5`), as the Overview's Seats card is
 * drawn. One labelled column is enough to make it a register again.
 */
export function Table({ cols, rows }: { cols: readonly TableColumn[]; rows: readonly TableRow[] }): ReactNode {
  if (rows.length === 0) return null;
  const labelled = cols.some((col) => labelText(col.label) !== "");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <colgroup>
          {cols.map((col, index) => (
            <col key={index} style={col.width ? { width: `calc(${col.width} + 1rem)` } : undefined} />
          ))}
        </colgroup>
        {labelled ? (
          <thead>
            <tr>
              {cols.map((col, index) => (
                <th
                  key={index}
                  scope="col"
                  aria-sort={typeof col.label === "string" ? undefined : col.label.sort}
                  className={`border-b border-neutral-300 py-1.5 pr-4 ${col.numeric ? "text-right" : "text-left"} text-xs font-semibold tracking-wide text-neutral-600`}
                >
                  {head(col.label)}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={labelled ? "border-b border-neutral-200" : undefined}>
              {row.cells.map((cell, index) => (
                <td key={index} className={`${labelled ? "py-2" : "py-1.5"} pr-4 align-top tabular-nums${cols[index]?.numeric ? " text-right" : ""}`}>
                  {drawn(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
