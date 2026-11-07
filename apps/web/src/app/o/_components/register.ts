/**
 * A REGISTER'S GENERIC HALF (SPEC-0005 R1b, stop 4; addendum 1, J) — lifted
 * from desk chore 9's `holders.ts`, which imports it, so the Holders tab and
 * the console's Operators register are one text (rule 9), reused and never
 * copied: the direction, the page and the search as an address carries them,
 * the page's cut, and the file's two rules — RFC 4180's field and the name a
 * spreadsheet will not run. Framework-free; each register keeps its own sort
 * keys, filter and addresses beside it.
 */

export type SortDirection = "asc" | "desc";

/** A hundred rows a page — the Holders tab's (the Holders brief §2.C), unchanged by console chore 1 (ruling 3.7). */
export const REGISTER_PAGE_SIZE = 100;

/**
 * THE PAGE SIZES A CONSOLE REGISTER OFFERS (console chore 1, ruling 3.7):
 * twenty-five by default, then fifty and a hundred, chosen in the cut line and
 * kept in the address as `?size=`. ONE LIST: the console's module holds what it
 * is handed to a bound, never to a copy of this (addendum 1, J).
 */
export const REGISTER_SIZES = [25, 50, 100] as const;
export type RegisterSize = (typeof REGISTER_SIZES)[number];

/** `?size=` as one of the three, spelled as the cut line writes it, or the first — twenty-five — for anything else. */
export function sizeOf(value: string | undefined): RegisterSize {
  return REGISTER_SIZES.find((size) => String(size) === value) ?? REGISTER_SIZES[0];
}

/** One value of a query, or nothing where it is absent or given twice — an address carries each part once. */
export function queryValue(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** `?dir=` as a direction, or the column's first for anything that is not one. */
export function directionOr(value: string | undefined, first: SortDirection): SortDirection {
  return value === "asc" || value === "desc" ? value : first;
}

/** `?page=` as a page, or 1 for anything that is not a whole number from 1. */
export function pageNumberOf(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d{0,5}$/.test(value) ? Number.parseInt(value, 10) : 1;
}

/** `?q=` trimmed, at most two hundred characters — a search, never an instruction. */
export function queryOf(value: string | undefined): string {
  return (value ?? "").trim().slice(0, 200);
}

/** One page of a list, and where it sits in the whole: `from` and `to` count from 1; `earlier` and `later` are pages, or null. */
export interface PageCut<T> {
  rows: T[];
  from: number;
  to: number;
  total: number;
  earlier: number | null;
  later: number | null;
}

/** THE CUT: a page of `size` rows, the page asked for held to the pages there are. */
export function pageOf<T>(rows: readonly T[], page: number, size = REGISTER_PAGE_SIZE): PageCut<T> {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(Math.max(1, page), pages);
  const start = (at - 1) * size;
  const cut = rows.slice(start, start + size);
  return { rows: cut, from: cut.length === 0 ? 0 : start + 1, to: start + cut.length, total, earlier: at > 1 ? at - 1 : null, later: at < pages ? at + 1 : null };
}

/** A field as RFC 4180 writes it: quoted where it carries a comma, a quote or a line break, its quotes doubled. */
export function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * A NAME A SPREADSHEET WILL NOT RUN (desk chore 9, the review's finding): a
 * name is free text and a person's falls back to an address, so one opening
 * with `=`, `+`, `-`, `@`, a tab or a carriage return would be read by Excel
 * as a formula. Such a name gains a leading `'` — the spreadsheet's own mark
 * for "this is text" — and only a name: a field the platform writes (a key, a
 * figure, a day) needs none.
 */
export function inertName(name: string): string {
  return /^[=+\-@\t\r]/.test(name) ? `'${name}` : name;
}
