import type { ConsoleCustody } from "@/modules/platform";
import { REGISTER_SIZES, type RegisterSize, pageNumberOf, queryOf, queryValue as one, sizeOf } from "@/app/o/_components/register";
import { CONSOLE_PATHS } from "./words";

/**
 * CUSTODY AS ONE REGISTER'S PURE FUNCTIONS (console chore 1, stop 5; ruling
 * 3.4; the reading, P4; addendum 1, I) — framework-free, beside
 * `operators.ts`: the read flattened into rows, one per thing the platform
 * holds a key for; the search, the five filters with their counts over the
 * whole register, the one order, the addresses. The read stays as R1c made
 * it; the cut is the Holders tab's `pageOf` over the flat list (a platform of
 * four thousand accounts moves it into SQL — the body's *Open*).
 */

/** What a row is: an issuer's account, an investor's account, or the platform's own seat on an asset. */
export type CustodyKind = "issuer" | "investor" | "seat";

/** One thing the platform holds a key for. */
export interface CustodyRow {
  kind: CustodyKind;
  operator: { tenantId: string; name: string; slug: string };
  /** The legal entity's name; the participation's id; the asset's name — null where the console could not name it. */
  holder: string | null;
  /** The seat's asset's chain id, where it has one. */
  chainId: number | null;
  /** The account's key, or seat 0's encryption key — `0x`-hex, public. */
  key: string;
  /** The label `key-of` takes: the account's derivation label, or the platform's Tier-0 label for the seat. */
  label: string;
  /** When the chain registered the account — null where it has not; null on a seat, which carries its roles instead. */
  registeredAt: Date | null;
  /** The seat's roles. */
  roles: { isMediator: boolean; isAuditor: boolean } | null;
}

/** The filters, as `?show=` carries them, with their counts over the whole register. */
export const CUSTODY_SHOWS = ["all", "not-registered", "issuers", "investors", "seats"] as const;
export type CustodyShow = (typeof CUSTODY_SHOWS)[number];

/** The register's state, as its address carries it. */
export interface CustodyState {
  q: string;
  show: CustodyShow;
  page: number;
  size: RegisterSize;
}

/** The address's query as the register's state — anything it does not know the default. */
export function custodyStateOf(query: Record<string, string | string[] | undefined>): CustodyState {
  const show = one(query.show);
  return {
    q: queryOf(one(query.q)),
    show: show !== undefined && (CUSTODY_SHOWS as readonly string[]).includes(show) ? (show as CustodyShow) : "all",
    page: pageNumberOf(one(query.page)),
    size: sizeOf(one(query.size)),
  };
}

/** THE READ FLATTENED: every account and seat of every operator a row — an operator that holds nothing is no row. */
export function custodyRows(custody: ConsoleCustody, tier0Label: string): CustodyRow[] {
  return custody.operators.flatMap((operator) => {
    const owner = { tenantId: operator.tenantId, name: operator.name, slug: operator.slug };
    return [
      ...operator.issuers.map((row) => ({
        kind: "issuer" as const,
        operator: owner,
        holder: row.entity,
        chainId: null,
        key: row.accountKey,
        label: row.label,
        registeredAt: row.registeredAt,
        roles: null,
      })),
      ...operator.investors.map((row) => ({
        kind: "investor" as const,
        operator: owner,
        holder: row.participation,
        chainId: null,
        key: row.accountKey,
        label: row.label,
        registeredAt: row.registeredAt,
        roles: null,
      })),
      ...operator.platformSeats.map((seat) => ({
        kind: "seat" as const,
        operator: owner,
        holder: seat.asset,
        chainId: seat.onChainAssetId,
        key: seat.encryptionKey,
        label: tier0Label,
        registeredAt: null,
        roles: { isMediator: seat.isMediator, isAuditor: seat.isAuditor },
      })),
    ];
  });
}

/** Whether a row stands under a filter. */
export const shows = (row: CustodyRow, show: CustodyShow): boolean =>
  show === "all" ||
  (show === "not-registered" && row.kind !== "seat" && row.registeredAt === null) ||
  (show === "issuers" && row.kind === "issuer") ||
  (show === "investors" && row.kind === "investor") ||
  (show === "seats" && row.kind === "seat");

/** Each filter's count, over the whole register — a search does not move them (the Operators register's rule). */
export function custodyCounts(rows: readonly CustodyRow[]): Record<CustodyShow, number> {
  return Object.fromEntries(CUSTODY_SHOWS.map((show) => [show, rows.filter((row) => shows(row, show)).length])) as Record<CustodyShow, number>;
}

/** THE SEARCH: a substring of the operator's name or slug, the holder, the key or its label — case-insensitive. */
function searched(rows: readonly CustodyRow[], q: string): CustodyRow[] {
  const wanted = q.trim().toLowerCase();
  if (wanted === "") return [...rows];
  return rows.filter((row) => [row.operator.name, row.operator.slug, row.holder ?? "", row.key, row.label].some((text) => text.toLowerCase().includes(wanted)));
}

/** The band a row reads in: what needs a hand first, then the accounts by age, then the platform's own seat. */
const band = (row: CustodyRow): number => (row.kind === "seat" ? 2 : row.registeredAt === null ? 0 : 1);
const text = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * THE ONE ORDER (the reading, P4; addendum 1, I) — three bands, a sort key
 * each: *not registered* by operator, then holder; the registered accounts by
 * their clock, newest first; the platform's seat by its asset's chain id,
 * highest first. The seat rows carry no clock in the read, so they read as
 * their own run at the foot rather than threaded among the accounts.
 */
function ordered(rows: readonly CustodyRow[]): CustodyRow[] {
  return [...rows].sort((a, b) => {
    const byBand = band(a) - band(b);
    if (byBand !== 0) return byBand;
    if (band(a) === 0) return text(a.operator.name, b.operator.name) || text(a.holder ?? "", b.holder ?? "") || text(a.key, b.key);
    if (band(a) === 1) return (b.registeredAt?.getTime() ?? 0) - (a.registeredAt?.getTime() ?? 0) || text(a.key, b.key);
    return (b.chainId ?? -1) - (a.chainId ?? -1) || text(a.operator.name, b.operator.name);
  });
}

/** THE LISTING: the search, then the filter, then the one order — what the table cuts a page of. */
export function custodyListing(rows: readonly CustodyRow[], state: Pick<CustodyState, "q" | "show">): CustodyRow[] {
  return ordered(searched(rows, state.q).filter((row) => shows(row, state.show)));
}

/** THE REGISTER'S ADDRESS FOR A STATE: the search and the filter where there are any, the size where it is not twenty-five, the page past the first. */
export function custodyHref(state: Partial<CustodyState>): string {
  const params = new URLSearchParams();
  if (state.q) params.set("q", state.q);
  if (state.show !== undefined && state.show !== "all") params.set("show", state.show);
  if (state.size !== undefined && state.size !== REGISTER_SIZES[0]) params.set("size", String(state.size));
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  const query = params.toString();
  return query === "" ? CONSOLE_PATHS.custody : `${CONSOLE_PATHS.custody}?${query}`;
}
