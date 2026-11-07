import type { OperatorRow } from "@/modules/platform";
import { REGISTER_SIZES, type RegisterSize, type SortDirection, csvField, directionOr, inertName, pageNumberOf, queryOf, queryValue as one, sizeOf } from "@/app/o/_components/register";
import { createdByForFile, personWords } from "./words";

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

/** The register's state, as its address carries it: the search, the filter, the sort and its direction, the page and its size. */
export interface OperatorsState {
  q: string;
  show: OperatorShow;
  sort: OperatorSort;
  dir: SortDirection;
  page: number;
  /** Rows a page — 25, 50 or 100 (console chore 1, ruling 3.7). */
  size: RegisterSize;
}

/** A column's first direction: a name A–Z, a figure or a clock largest or latest first. */
const firstDirection = (sort: OperatorSort): SortDirection => (sort === "operator" || sort === "owner" ? "asc" : "desc");

/** A member of a list by value, never a name the prototype lends — or the fallback. */
const member = <T extends string>(list: readonly T[], value: string | undefined, fallback: T): T =>
  value !== undefined && (list as readonly string[]).includes(value) ? (value as T) : fallback;

/** The address's query as the register's state — each part parsed, anything it does not know the default. */
export function operatorsStateOf(query: Record<string, string | string[] | undefined>): OperatorsState {
  const sort = member(OPERATOR_SORTS, one(query.sort), DEFAULT_OPERATOR_SORT);
  return {
    q: queryOf(one(query.q)),
    show: member(OPERATOR_SHOWS, one(query.show), "all"),
    sort,
    dir: directionOr(one(query.dir), firstDirection(sort)),
    page: pageNumberOf(one(query.page)),
    size: sizeOf(one(query.size)),
  };
}

/** An owner as the search and the Owner sort read one: the name or the address, lower-cased. */
const ownerText = (row: OperatorRow): string | null => (row.owners[0] ? personWords(row.owners[0]).toLowerCase() : null);

/** THE SEARCH: a substring of the name, the slug, or any owner's name or address — case-insensitive; an empty search keeps every row. */
function searched(rows: readonly OperatorRow[], q: string): OperatorRow[] {
  const wanted = q.trim().toLowerCase();
  if (wanted === "") return [...rows];
  return rows.filter(
    (row) =>
      row.name.toLowerCase().includes(wanted) ||
      row.slug.toLowerCase().includes(wanted) ||
      row.owners.some((owner) => (owner.name ?? "").toLowerCase().includes(wanted) || owner.email.toLowerCase().includes(wanted)),
  );
}

/** Whether a row stands in a filter. */
const shows = (row: OperatorRow, show: OperatorShow): boolean =>
  show === "with-people" ? row.people > 0 : show === "with-assets" ? row.assets > 0 : show === "without-owner" ? row.owners.length === 0 : true;

/** A figure a column sorts by. */
const figure = (row: OperatorRow, sort: OperatorSort): number => {
  switch (sort) {
    case "created":
      return row.createdAt.getTime();
    case "assets":
      return row.assets;
    case "on-chain":
      return row.onChain;
    case "marketplaces":
      return row.marketplaces;
    case "people":
      return row.people;
    default:
      return row.openJobs;
  }
};

/**
 * THE SORT: by a column, in a direction, the slug ascending as the tiebreak
 * whichever way; an operator with no owner sorts last on Owner either way.
 */
function sorted(rows: readonly OperatorRow[], sort: OperatorSort, dir: SortDirection): OperatorRow[] {
  const sign = dir === "asc" ? 1 : -1;
  const bySlug = (a: OperatorRow, b: OperatorRow) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
  const compare = (a: OperatorRow, b: OperatorRow): number => {
    if (sort === "operator") {
      const [x, y] = [a.name.toLowerCase(), b.name.toLowerCase()];
      return x === y ? 0 : sign * (x < y ? -1 : 1);
    }
    if (sort === "owner") {
      const [x, y] = [ownerText(a), ownerText(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return x === y ? 0 : sign * (x < y ? -1 : 1);
    }
    return sign * (figure(a, sort) - figure(b, sort));
  };
  return [...rows].sort((a, b) => compare(a, b) || bySlug(a, b));
}

/** THE LIST BEFORE ITS CUT: the register searched, then filtered, then sorted — the table's rows and the file's, the same. */
export function operatorsListing(rows: readonly OperatorRow[], state: Pick<OperatorsState, "q" | "show" | "sort" | "dir">): OperatorRow[] {
  return sorted(
    searched(rows, state.q).filter((row) => shows(row, state.show)),
    state.sort,
    state.dir,
  );
}

/** Each filter's count, over the whole register — a search does not move them (addendum 1, L). */
export function showCounts(rows: readonly OperatorRow[]): Record<OperatorShow, number> {
  return Object.fromEntries(OPERATOR_SHOWS.map((show) => [show, rows.filter((row) => shows(row, show)).length])) as Record<OperatorShow, number>;
}

/**
 * THE REGISTER'S ADDRESS FOR A STATE: the search and the filter where there are any, the sort and its direction, the
 * size where it is not twenty-five, the page past the first.
 */
export function operatorsHref(base: string, state: Omit<OperatorsState, "page" | "size"> & { page?: number; size?: RegisterSize }): string {
  const params = new URLSearchParams();
  if (state.q !== "") params.set("q", state.q);
  if (state.show !== "all") params.set("show", state.show);
  params.set("sort", state.sort);
  params.set("dir", state.dir);
  if (state.size !== undefined && state.size !== REGISTER_SIZES[0]) params.set("size", String(state.size));
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  return `${base}?${params.toString()}`;
}

/** A header's link: its column, the same column again reversed, any other its first direction — the page reset. */
export function operatorHeaderHref(base: string, state: OperatorsState, sort: OperatorSort): string {
  const dir = state.sort === sort ? (state.dir === "asc" ? "desc" : "asc") : firstDirection(sort);
  return operatorsHref(base, { q: state.q, show: state.show, sort, dir, size: state.size });
}

/** THE CSV'S HEADER (addendum 1, M). */
export const OPERATORS_CSV_HEADER = ["operator", "slug", "owners", "created_at", "created_by", "assets", "on_chain", "marketplaces", "people", "jobs"] as const;

/**
 * THE CSV (addendum 1, M): the header, then every row given in the order given
 * — the view unpaged — the owners' addresses, the created clock as ISO, who
 * created it in the file's four forms; `\r\n` line ends, no BOM, no totals row.
 * EVERY FIELD A PERSON'S TEXT CAN OPEN IS MADE INERT (the review): the name,
 * and the owners and the by-line, which open with an address — and the house's
 * address check admits `+1@x.co` and `-2+3@x.co`, which a spreadsheet runs.
 */
export function operatorsCsv(rows: readonly OperatorRow[]): string {
  return [
    OPERATORS_CSV_HEADER.join(","),
    ...rows.map((row) =>
      [
        inertName(row.name),
        row.slug,
        inertName(row.owners.map((owner) => owner.email).join("; ")),
        row.createdAt.toISOString(),
        inertName(createdByForFile(row.created)),
        String(row.assets),
        String(row.onChain),
        String(row.marketplaces),
        String(row.people),
        String(row.openJobs),
      ]
        .map(csvField)
        .join(","),
    ),
  ]
    .map((line) => `${line}\r\n`)
    .join("");
}

/** The file's name: the operators, the day it was read. */
export function operatorsCsvFilename(now: Date): string {
  return `operators-${now.toISOString().slice(0, 10)}.csv`;
}
