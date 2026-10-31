import type { RegisterHolder } from "@/modules/platform";

/**
 * THE HOLDERS TAB'S PURE FUNCTIONS (SPEC-0005 desk chore 9, the order §0.3,
 * §0.6; addendum 1, A): the sort, the filter, the page cut and the CSV —
 * framework-free, beside `operator-form.ts`, each with its table test
 * (`holders.test.ts`). `platform` reads the register at a block, every holder
 * named, and nothing about the view's order or cut; the page and the route
 * make their view of it here, so the table and the file are one read through
 * the same filter and the same sort, the file skipping only the cut.
 *
 * DESK CHORE 9, COMMIT 0 — the signatures; the bodies are commit 2's (the
 * CSV's commit 3's).
 */

/** The six columns' sort keys, in the table's order — a header's link carries one. */
export const HOLDER_SORTS = ["holder", "held", "of-issued", "since", "last-settled", "settlements"] as const;
export type HolderSort = (typeof HOLDER_SORTS)[number];
export type SortDirection = "asc" | "desc";

/** A hundred rows a page (the brief §2.C). */
export const HOLDERS_PAGE_SIZE = 100;

/** THE CSV'S HEADER (§0.6; ruling 9.4). */
export const CSV_HEADER = ["holder", "account_key", "held", "of_issued", "since", "last_settled", "settlements"] as const;

const stub = (name: string): never => {
  throw new Error(`DESK CHORE 9, COMMIT 0 — ${name} is a stub`);
};

/** `?sort=` as a column's key, or the default for anything that is not one. */
export function sortOf(value: string | undefined): HolderSort {
  void value;
  return stub("sortOf");
}

/** `?dir=` as a direction, or the column's first for anything that is not one. */
export function directionOf(value: string | undefined, sort: HolderSort): SortDirection {
  void value;
  void sort;
  return stub("directionOf");
}

/** `?page=` as a page, or 1 for anything that is not a whole number from 1. */
export function pageNumberOf(value: string | undefined): number {
  void value;
  return stub("pageNumberOf");
}

/** THE SORT (§0.3). */
export function sortHolders(rows: readonly RegisterHolder[], sort: HolderSort, dir: SortDirection): RegisterHolder[] {
  void rows;
  void sort;
  void dir;
  return stub("sortHolders");
}

/** THE FILTER (§0.3). */
export function filterHolders(rows: readonly RegisterHolder[], q: string): RegisterHolder[] {
  void rows;
  void q;
  return stub("filterHolders");
}

/** One page of a list, and where it sits in the whole (§0.3): `from` and `to` count from 1; `earlier` and `later` are pages, or null. */
export interface PageCut<T> {
  rows: T[];
  from: number;
  to: number;
  total: number;
  earlier: number | null;
  later: number | null;
}

/** THE CUT (§0.3). */
export function pageOf<T>(rows: readonly T[], page: number, size = HOLDERS_PAGE_SIZE): PageCut<T> {
  void rows;
  void page;
  void size;
  return stub("pageOf");
}

/** OF ISSUED (§0.5). */
export function ofIssued(held: bigint, issued: bigint): string {
  void held;
  void issued;
  return stub("ofIssued");
}

/** THE CSV (§0.6; ruling 9.4). */
export function csvOf(rows: readonly RegisterHolder[], issued: bigint, decimals: number): string {
  void rows;
  void issued;
  void decimals;
  return stub("csvOf");
}

/** The file's name (§0.6). */
export function csvFilename(assetName: string, block: bigint): string {
  void assetName;
  void block;
  return stub("csvFilename");
}
