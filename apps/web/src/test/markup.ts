/**
 * A TABLE AS A READER READS IT, for the desk pages' tests (SPEC-0005 desk
 * chore 5): a rendered `<table>`'s column heads and each body row's cells,
 * asked of the markup — never of the payload, where a server component's
 * props sit whether or not they render (R-33). One reader for every page that
 * draws the one table component (rule 9), so what "the row says" is one
 * definition, not a copy per test file.
 */

/** Text as a reader sees it in one cell: tags taken away, React's entities decoded, the pieces joined by a space. */
export function cellText(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .replace(/<[^>]+>/g, "\n")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .split("\n")
    .map((piece) => piece.trim())
    .filter((piece) => piece.length > 0)
    .join(" ");
}

/** One body row: each cell's text in the columns' order, and the row's own markup — for its links. */
export interface ReadRow {
  cells: string[];
  html: string;
}

/** A table read back: its column heads (an unlabelled one as ""), its body rows top to bottom. */
export interface ReadTable {
  heads: string[];
  rows: ReadRow[];
}

/** The first `<table>` in `html`, read back — or null where the page drew none. */
export function tableOf(html: string): ReadTable | null {
  const start = html.indexOf("<table");
  if (start < 0) return null;
  const table = html.slice(start, html.indexOf("</table>", start));
  const heads = [...table.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)].map((m) => cellText(m[1] ?? ""));
  const body = table.slice(Math.max(0, table.indexOf("<tbody")));
  const rows = [...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => ({
    html: m[1] ?? "",
    cells: [...(m[1] ?? "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cellText(cell[1] ?? "")),
  }));
  return { heads, rows };
}

/** Every link's href in a piece of markup, as a browser reads it. */
export function hrefsOf(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => (m[1] ?? "").replaceAll("&amp;", "&"));
}

/**
 * ONE CARD, BY ITS TITLE (desk chore 8a): the section the `Card` component
 * draws, labelled by its title — the case page's four, the Settlements tab's
 * two. The first such section, to its own close: a card holds no section.
 */
export function cardOf(html: string, title: string): string {
  const label = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("'", "&#x27;");
  return html.match(new RegExp(`<section aria-label="${label}"[\\s\\S]*?</section>`))?.[0] ?? "";
}

/**
 * A RECORD CARD'S ROWS, AS A READER READS THEM (desk chore 8a): each key of the
 * one `RecordList` and its value's lines — a value of several lines (a
 * decision and what it owes, a hold per line) read line by line, as stacked.
 */
export function recordOf(card: string): [string, string[]][] {
  return [...card.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [cellText(m[1] ?? ""), linesOf(m[2] ?? "")]);
}

/** A value's lines: each block of text the markup draws, decoded, in order. */
function linesOf(html: string): string[] {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/g, "")
    .split(/<\/?(?:p|div|li|br)\b[^>]*>/)
    .map(cellText)
    .filter((line) => line.length > 0);
}
