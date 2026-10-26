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
