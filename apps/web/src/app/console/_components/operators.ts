import type { OperatorRow } from "@/modules/platform";
import type { SortDirection } from "@/app/o/_components/holders";

/**
 * THE OPERATORS REGISTER'S PURE FUNCTIONS (SPEC-0005 R1b, stop 4; addendum 1,
 * J, L, M): the sort, the search, the filters, the page's addresses and the
 * file — framework-free, beside `holders.ts`, whose generic half they share
 * through `o/_components/register.ts` (reused, never copied). The page and
 * the route make their view of one read here, so the table and the file are
 * one listing through the same search, filter and sort, the file skipping
 * only the cut.
 */

/** The eight columns' sort keys, in the register's order — a header's link carries one. */
export const OPERATOR_SORTS = ["operator", "owner", "created", "assets", "on-chain", "marketplaces", "people", "jobs"] as const;
export type OperatorSort = (typeof OPERATOR_SORTS)[number];

/** The filters, as `?show=` carries them (addendum 1, L: their counts over the whole register). */
export const OPERATOR_SHOWS = ["all", "with-people", "with-assets", "without-owner"] as const;
export type OperatorShow = (typeof OPERATOR_SHOWS)[number];

/** The register reads newest first by default (R1b, stop 4). */
export const DEFAULT_OPERATOR_SORT: OperatorSort = "created";

/** The register's state, as its address carries it: the search, the filter, the sort and its direction, the page. */
export interface OperatorsState {
  q: string;
  show: OperatorShow;
  sort: OperatorSort;
  dir: SortDirection;
  page: number;
}

const STUB = (what: string): never => {
  throw new Error(`R1b, COMMIT 0: ${what} is commit 2's`);
};

/** The address's query as the register's state — each part parsed, anything it does not know the default. */
export function operatorsStateOf(query: Record<string, string | string[] | undefined>): OperatorsState {
  void query;
  return STUB("operatorsStateOf");
}

/** THE LIST BEFORE ITS CUT: the register searched, then filtered, then sorted — the table's rows and the file's, the same. */
export function operatorsListing(rows: readonly OperatorRow[], state: Pick<OperatorsState, "q" | "show" | "sort" | "dir">): OperatorRow[] {
  void rows;
  void state;
  return STUB("operatorsListing");
}

/** Each filter's count, over the whole register — a search does not move them (addendum 1, L). */
export function showCounts(rows: readonly OperatorRow[]): Record<OperatorShow, number> {
  void rows;
  return STUB("showCounts");
}

/** THE REGISTER'S ADDRESS FOR A STATE: the search and the filter where there are any, the sort and its direction, the page past the first. */
export function operatorsHref(base: string, state: Omit<OperatorsState, "page"> & { page?: number }): string {
  void base;
  void state;
  return STUB("operatorsHref");
}

/** A header's link: its column, the same column again reversed, any other its first direction — the page reset. */
export function operatorHeaderHref(base: string, state: OperatorsState, sort: OperatorSort): string {
  void base;
  void state;
  void sort;
  return STUB("operatorHeaderHref");
}

/** THE CSV'S HEADER (addendum 1, M). */
export const OPERATORS_CSV_HEADER = ["operator", "slug", "owners", "created_at", "created_by", "assets", "on_chain", "marketplaces", "people", "jobs"] as const;

/** THE CSV (addendum 1, M): the header, then every row given in the order given — the view unpaged; `\r\n` line ends, no BOM. */
export function operatorsCsv(rows: readonly OperatorRow[]): string {
  void rows;
  return STUB("operatorsCsv");
}
