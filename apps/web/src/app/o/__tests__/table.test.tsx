/**
 * SPEC-0005 DESK CHORE 5 — ONE TABLE (the brief §3.4, §4.2; the charter's §2a
 * rule 8): a real `<table>`, its columns' widths through `<colgroup>`, one
 * `<th scope="col">` per column, one `<tr>` per row, and the cell kinds — a
 * string, a link, a pill, a muted aside, a node as itself. An empty list
 * draws no table: the page keeps its one sentence. No script: the existing
 * no-client-JavaScript test stands unchanged. Its wrapper scrolls a table
 * wider than its column inside the card, so the page never scrolls sideways
 * (the order §11; desk chore 5 commit 6).
 *
 * DESK CHORE 6 (the order §0.1; addendum 1, A1): a table no column labels is
 * a list of names — the Overview's Seats card — with no head and its rows
 * unruled and closer, as the drawing has it; one condition, in the component.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Table } from "../_components/table";

const COLS = [
  { label: "Status", width: "60px" },
  { label: "Offering", width: "220px" },
  { label: "Note" },
  { label: "" },
];

const draw = (rows: Parameters<typeof Table>[0]["rows"]) => renderToStaticMarkup(<Table cols={COLS} rows={rows} />);

describe("the table", () => {
  it("is a table: a colgroup with each column's width, a thead with one th scope=col per column, a tbody with one tr per row", () => {
    const html = draw([
      { key: "a", cells: [{ pill: "live" }, "Series A", "first", ""] },
      { key: "b", cells: [{ pill: "draft" }, "Tranche 2", "second", ""] },
    ]);
    expect(html).toMatch(/^<div class="overflow-x-auto"><table class="w-full text-sm">/);
    expect(html.match(/<col\b/g)).toHaveLength(4);
    // EACH COLUMN ITS CONTENT'S WIDTH AND THE CELL'S OWN PADDING — where the drawings put it.
    expect(html).toContain('<col style="width:calc(60px + 1rem)"/>');
    expect(html).toContain('<col style="width:calc(220px + 1rem)"/>');
    expect(html.match(/<th scope="col"/g)).toHaveLength(4);
    const heads = [...html.matchAll(/<th scope="col"[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(heads).toEqual(["Status", "Offering", "Note", ""]);
    expect(html.match(/<tbody>[\s\S]*<\/tbody>/)?.[0].match(/<tr\b/g)).toHaveLength(2);
  });

  it("draws each kind of cell — a string as text, a link, a pill, a muted aside, a node as itself", () => {
    const html = draw([
      {
        key: "a",
        cells: [{ pill: "accepted" }, { text: "Series A", href: "/o/x/assets/a/offerings/o" }, { muted: "newest first" }, <em key="n">node</em>],
      },
    ]);
    expect(html).toContain('<span class="rounded-full bg-neutral-100 px-2 py-0.5 text-xs text-neutral-900">accepted</span>');
    expect(html).toContain('<a href="/o/x/assets/a/offerings/o" class="underline underline-offset-4">Series A</a>');
    expect(html).toContain('<span class="text-neutral-600">newest first</span>');
    expect(html).toContain("<em>node</em>");
  });

  it("carries the house's classes: the heads small and semibold, the rows ruled, the cells' digits aligned — and nothing mono", () => {
    const html = draw([{ key: "a", cells: ["1,000", "x", "y", ""] }]);
    expect(html).toContain('class="border-b border-neutral-300 py-1.5 pr-4 text-left text-xs font-semibold tracking-wide text-neutral-600"');
    expect(html).toContain('<tr class="border-b border-neutral-200">');
    expect(html).toContain('<td class="py-2 pr-4 align-top tabular-nums">1,000</td>');
    expect(html).not.toContain("font-mono");
  });

  // DESK CHORE 9 (the order §0.5): A HEADER THAT SORTS — a link; the sorted one carrying `aria-sort` and its arrow
  // beside the link; a plain label as it was. Nothing else about the table moves.
  it("draws a header that sorts as a link — the sorted one aria-sort with its arrow beside the link; a plain label as before (desk chore 9)", () => {
    const html = renderToStaticMarkup(
      <Table
        cols={[
          { label: { text: "Holder", href: "/x?sort=holder&dir=asc" }, width: "120px" },
          { label: { text: "Held", href: "/x?sort=held&dir=asc", sort: "descending" } },
          { label: { text: "Since", href: "/x?sort=since&dir=desc", sort: "ascending" } },
          { label: "Note" },
        ]}
        rows={[{ key: "a", cells: ["Tom R.", "590", "29 Sep 2026", ""] }]}
      />,
    );
    const heads = [...html.matchAll(/<th\b([^>]*)>([\s\S]*?)<\/th>/g)].map(([, attrs, inner]) => [attrs, inner]);
    expect(heads.map(([attrs]) => attrs?.match(/aria-sort="([^"]+)"/)?.[1] ?? null)).toEqual([null, "descending", "ascending", null]);
    expect(heads.map(([, inner]) => inner)).toEqual([
      '<a href="/x?sort=holder&amp;dir=asc" class="underline underline-offset-4">Holder</a>',
      '<a href="/x?sort=held&amp;dir=asc" class="underline underline-offset-4">Held</a><span aria-hidden="true"> ↓</span>',
      '<a href="/x?sort=since&amp;dir=desc" class="underline underline-offset-4">Since</a><span aria-hidden="true"> ↑</span>',
      "Note",
    ]);
    // A HEADER THAT SORTS IS A LABEL: the table is a register, its head drawn.
    expect(html).toContain("<thead>");
  });

  it("draws nothing for no rows — the page keeps its one sentence", () => {
    expect(draw([])).toBe("");
  });

  it("draws a table no column labels as a list of names, not a register — no head, the rows unruled and closer (desk chore 6, the order §0.1; addendum 1, A1)", () => {
    const html = renderToStaticMarkup(
      <Table
        cols={[{ label: "", width: "110px" }, { label: "" }]}
        rows={[
          { key: "m", cells: [{ muted: "Martin H. · you" }, "issuer · mediator"] },
          { key: "p", cells: [{ muted: "Priya S." }, "mediator"] },
        ]}
      />,
    );
    expect(html).not.toContain("<thead");
    expect(html).not.toContain("<th");
    expect(html).toContain('<col style="width:calc(110px + 1rem)"/>');
    expect(html.match(/<tr\b/g)).toHaveLength(2);
    expect(html).not.toContain("border-b");
    expect(html).toContain('<tr><td class="py-1.5 pr-4 align-top tabular-nums"><span class="text-neutral-600">Martin H. · you</span></td>');
  });

  it("one labelled column is a register: its head and its ruled rows, as before", () => {
    const html = renderToStaticMarkup(<Table cols={[{ label: "" }, { label: "Role" }]} rows={[{ key: "a", cells: ["x", "y"] }]} />);
    expect(html.match(/<th scope="col"/g)).toHaveLength(2);
    expect(html).toContain('<tr class="border-b border-neutral-200">');
    expect(html).toContain('<td class="py-2 pr-4 align-top tabular-nums">x</td>');
  });
});
