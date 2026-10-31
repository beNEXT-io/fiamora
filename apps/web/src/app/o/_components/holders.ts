import { formatTokenAmount, type RegisterHolder } from "@/modules/platform";

/**
 * THE HOLDERS TAB'S PURE FUNCTIONS (SPEC-0005 desk chore 9, the order §0.3,
 * §0.5, §0.6; addendum 1, A): the sort, the filter, the page cut, the tab's
 * addresses and the CSV — framework-free, beside `operator-form.ts`, each with
 * its table test (`holders.test.ts`). `platform` reads the register at a
 * block, every holder named, and nothing about the view's order or cut; the
 * page and the route make their view of it here, so the table and the file are
 * one read through the same filter and the same sort, the file skipping only
 * the cut.
 */

/** The six columns' sort keys, in the table's order — a header's link carries one. */
export const HOLDER_SORTS = ["holder", "held", "of-issued", "since", "last-settled", "settlements"] as const;
export type HolderSort = (typeof HOLDER_SORTS)[number];
export type SortDirection = "asc" | "desc";

/** A hundred rows a page (the brief §2.C). */
export const HOLDERS_PAGE_SIZE = 100;

/** The register sorts as it reads by default: the largest holding first (the brief §2.C). */
export const DEFAULT_SORT: HolderSort = "held";

/** A column's first direction: a name A–Z, a figure or a clock largest or latest first. */
export const firstDirection = (sort: HolderSort): SortDirection => (sort === "holder" ? "asc" : "desc");

/** `?sort=` as a column's key — a member of the list by value, never a name the prototype lends — or the default. */
export function sortOf(value: string | undefined): HolderSort {
  return (HOLDER_SORTS as readonly string[]).includes(value ?? "") ? (value as HolderSort) : DEFAULT_SORT;
}

/** `?dir=` as a direction, or the column's first for anything that is not one. */
export function directionOf(value: string | undefined, sort: HolderSort): SortDirection {
  return value === "asc" || value === "desc" ? value : firstDirection(sort);
}

/** `?page=` as a page, or 1 for anything that is not a whole number from 1. */
export function pageNumberOf(value: string | undefined): number {
  return value !== undefined && /^[1-9]\d{0,5}$/.test(value) ? Number.parseInt(value, 10) : 1;
}

/** `?q=` trimmed, at most two hundred characters — a search, never an instruction. */
export function queryOf(value: string | undefined): string {
  return (value ?? "").trim().slice(0, 200);
}

/** What a row is sorted and searched by as the Holder: its name, or its key where it has none. */
const holderText = (row: RegisterHolder): string => (row.party.kind === "unknown" ? row.accountKey : row.party.name);

/**
 * THE SORT (§0.3): by a column, in a direction, the key ascending as the
 * tiebreak whatever the direction; a row whose clock is unknown sorts last
 * either way. *Of issued* is the holding over one total, so it sorts as Held.
 */
export function sortHolders(rows: readonly RegisterHolder[], sort: HolderSort, dir: SortDirection): RegisterHolder[] {
  const sign = dir === "asc" ? 1 : -1;
  const compare = (a: RegisterHolder, b: RegisterHolder): number => {
    switch (sort) {
      case "holder": {
        const x = holderText(a).toLowerCase();
        const y = holderText(b).toLowerCase();
        return x < y ? -sign : x > y ? sign : 0;
      }
      case "held":
      case "of-issued":
        return a.held < b.held ? -sign : a.held > b.held ? sign : 0;
      case "settlements":
        return (a.settlements - b.settlements) * sign;
      case "since":
      case "last-settled": {
        const x = (sort === "since" ? a.since : a.lastSettled)?.getTime() ?? null;
        const y = (sort === "since" ? b.since : b.lastSettled)?.getTime() ?? null;
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (x - y) * sign;
      }
    }
  };
  return [...rows].sort((a, b) => compare(a, b) || (a.accountKey < b.accountKey ? -1 : a.accountKey > b.accountKey ? 1 : 0));
}

/** THE FILTER (§0.3): a substring of the name or of the full key, case-insensitive, the query trimmed; an empty query keeps every row. */
export function filterHolders(rows: readonly RegisterHolder[], q: string): RegisterHolder[] {
  const wanted = q.trim().toLowerCase();
  if (wanted === "") return [...rows];
  return rows.filter((row) => (row.party.kind !== "unknown" && row.party.name.toLowerCase().includes(wanted)) || row.accountKey.toLowerCase().includes(wanted));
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

/** THE CUT (§0.3): a page of `size` rows, the page asked for held to the pages there are. */
export function pageOf<T>(rows: readonly T[], page: number, size = HOLDERS_PAGE_SIZE): PageCut<T> {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const at = Math.min(Math.max(1, page), pages);
  const start = (at - 1) * size;
  const cut = rows.slice(start, start + size);
  return { rows: cut, from: cut.length === 0 ? 0 : start + 1, to: start + cut.length, total, earlier: at > 1 ? at - 1 : null, later: at < pages ? at + 1 : null };
}

/** The tab's state, as its address carries it (§0.5): the search, the block asked for, the sort and its direction, the page. */
export interface HoldersState {
  q: string;
  block: bigint | null;
  sort: HolderSort;
  dir: SortDirection;
  page: number;
}

/** THE LIST BEFORE ITS CUT (addendum 1, A): the register filtered, then sorted — the table's rows and the file's, the same. */
export function holdersListing(holders: readonly RegisterHolder[], state: Pick<HoldersState, "q" | "sort" | "dir">): RegisterHolder[] {
  return sortHolders(filterHolders(holders, state.q), state.sort, state.dir);
}

/** THE PAGE'S VIEW (addendum 1, A): the listing, and its cut — the hundred the table shows, and where they sit. */
export function holdersPage(holders: readonly RegisterHolder[], state: HoldersState): PageCut<RegisterHolder> {
  return pageOf(holdersListing(holders, state), state.page);
}

/**
 * THE TAB'S ADDRESS FOR A STATE (§0.5): `?tab=holders`, then the search and
 * the block where there are any, the sort and its direction, the page past
 * the first — so every view is an address, and a link that changes one part
 * keeps the rest.
 */
export function holdersHref(base: string, state: Omit<HoldersState, "page"> & { page?: number }): string {
  const params = new URLSearchParams({ tab: "holders" });
  if (state.q !== "") params.set("q", state.q);
  if (state.block !== null) params.set("block", state.block.toString());
  params.set("sort", state.sort);
  params.set("dir", state.dir);
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  return `${base}?${params.toString()}`;
}

/** A header's link (§0.5): its column, the same column again reversed, any other its first direction — the page reset. */
export function headerHref(base: string, state: HoldersState, sort: HolderSort): string {
  const dir = state.sort === sort ? (state.dir === "asc" ? "desc" : "asc") : firstDirection(sort);
  return holdersHref(base, { q: state.q, block: state.block, sort, dir });
}

/** THE FILE'S ADDRESS (§0.5, §0.6; addendum 1, H): the block the view READ AT, as a number, so a moving cursor never changes the file; the search and the sort. */
export function csvHref(base: string, state: Pick<HoldersState, "q" | "sort" | "dir">, block: bigint): string {
  const params = new URLSearchParams({ block: block.toString() });
  if (state.q !== "") params.set("q", state.q);
  params.set("sort", state.sort);
  params.set("dir", state.dir);
  return `${base}/holders.csv?${params.toString()}`;
}

/**
 * OF ISSUED (§0.5): the holding over the sum of positions, to one decimal,
 * half up — in bigint tenths of a percent, never a float: per-mille rounded,
 * then the tenth split off.
 */
export function ofIssued(held: bigint, issued: bigint): string {
  if (issued <= 0n) return "0.0";
  // A NEGATIVE POSITION (a gap in the projection, an issuer's key no account records) keeps its sign once, in front —
  // never `-8.-9`; the magnitude is rounded half up as any other.
  const sign = held < 0n ? "-" : "";
  const magnitude = held < 0n ? -held : held;
  const tenths = (magnitude * 2000n + issued) / (2n * issued);
  return `${sign}${tenths / 10n}.${tenths % 10n}`;
}

/** THE CSV'S HEADER (§0.6; ruling 9.4). */
export const CSV_HEADER = ["holder", "account_key", "held", "of_issued", "since", "last_settled", "settlements"] as const;

/** A field as RFC 4180 writes it: quoted where it carries a comma, a quote or a line break, its quotes doubled. */
function field(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/**
 * A NAME A SPREADSHEET WILL NOT RUN (desk chore 9, the review's finding): a
 * legal entity's name is free text and a person's falls back to an address, so
 * one opening with `=`, `+`, `-`, `@`, a tab or a carriage return would be read
 * by Excel as a formula. Such a name gains a leading `'` — the spreadsheet's
 * own mark for "this is text" — and only the name: every other field is
 * written by the platform (a key, a figure, a day).
 */
const inert = (name: string): string => (/^[=+\-@\t\r]/.test(name) ? `'${name}` : name);

/** A figure unformatted: the asset's decimals as the point, no grouping, a negative's sign in front. */
const plainTokens = (amount: bigint, decimals: number): string =>
  `${amount < 0n ? "-" : ""}${formatTokenAmount(amount < 0n ? -amount : amount, decimals).replaceAll(",", "")}`;

/** An ISO day, or empty where the clock is unknown. */
const isoDay = (d: Date | null): string => (d === null ? "" : d.toISOString().slice(0, 10));

/**
 * THE CSV (§0.6; ruling 9.4): the header, then every row given, in the order
 * given — the view unpaged — the full key, the figures unformatted (the
 * asset's decimals as its point, no grouping), a holder known only by key
 * with an empty `holder`, a name a spreadsheet would run made inert; `\r\n`
 * line ends, no BOM, no totals row: a spreadsheet sums, and the page shows
 * the totals.
 */
export function csvOf(rows: readonly RegisterHolder[], issued: bigint, decimals: number): string {
  return [
    CSV_HEADER.join(","),
    ...rows.map((row) =>
      [
        row.party.kind === "unknown" ? "" : inert(row.party.name),
        row.accountKey,
        plainTokens(row.held, decimals),
        ofIssued(row.held, issued),
        isoDay(row.since),
        isoDay(row.lastSettled),
        String(row.settlements),
      ]
        .map(field)
        .join(","),
    ),
  ]
    .map((line) => `${line}\r\n`)
    .join("");
}

/** The file's name (§0.6): the asset's name in lower case, every run of anything else a hyphen, then the block it was read at. */
export function csvFilename(assetName: string, block: bigint): string {
  const slug = assetName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `${slug || "asset"}-holders-at-${block}.csv`;
}
