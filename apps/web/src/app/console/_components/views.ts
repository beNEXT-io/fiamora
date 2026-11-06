/**
 * THE CONSOLE'S PAGES, FINISHED ON THE SERVER (SPEC-0005 R1b, stops 4–6;
 * rule 19): the Operators register, an operator's own page and the jobs page
 * made into what the pages draw — every word from `words.ts`, every listing
 * from `operators.ts`, nothing of the domain's vocabulary handed to a page
 * unfinished. Framework-free.
 */
import { CHAIN_JOB_KINDS } from "@/modules/chain";
import type {
  ConsoleCustody,
  ConsoleJob,
  ConsoleJobs,
  ConsolePerson,
  OperatorInvitationRow,
  OperatorInvitationState,
  OperatorPage,
  OperatorRow,
  PlatformSeatRow,
} from "@/modules/platform";
import { truncate } from "@/app/o/_components/shared";
import { type HiddenField, type StackedCell, type ToneLine, clock, clockSeconds, count, num } from "@/app/o/_components/words";
import { pageNumberOf, pageOf, queryValue as one } from "@/app/o/_components/register";
import {
  OPERATOR_SHOWS,
  OPERATOR_SORTS,
  type OperatorShow,
  type OperatorsState,
  operatorHeaderHref,
  operatorsHref,
  operatorsListing,
  showCounts,
} from "./operators";
import {
  CONSOLE_PATHS,
  CREATED_WORDS,
  CUSTODY_WORDS,
  INVITATIONS_WORDS,
  JOBS_WORDS,
  OPERATOR_COLUMNS,
  OPERATOR_PAGE_WORDS,
  REGISTER_WORDS,
  SEATS_WORDS,
  consoleInvitationWithdrawPath,
  consoleOperatorPath,
  consoleSeatRevokePath,
  createdBy,
  createdCell,
  jobsOnSettlements,
  operatorCreatedBanner,
  personWords,
  registeredCount,
  subjectText,
  tokenisationWords,
} from "./words";

/** A figure's cell: the number, greyed where it is zero (the founder's register). */
export type FigureCell = string | { zero: string };
const figure = (n: number | bigint): FigureCell => (n === 0 || n === 0n ? { zero: num(n) } : num(n));

/** A header as the register draws it: its words, the link that sorts by it, and which way where it is the sorted one. */
export interface HeadView {
  text: string;
  href: string;
  sort?: "ascending" | "descending";
}

/** One operator's row as it draws. */
export interface OperatorRowView {
  key: string;
  name: string;
  href: string;
  slug: string;
  /** The owners' names or addresses, a line each — empty where there is none, which the page says in amber. */
  owners: string[];
  created: StackedCell;
  figures: [FigureCell, FigureCell, FigureCell, FigureCell, FigureCell];
}

/** THE OPERATORS REGISTER, FINISHED (R1b, stop 4; addendum 1, J, L, M). */
export interface OperatorsView {
  banner: string | null;
  search: { q: string; hidden: readonly HiddenField[] };
  filters: { show: OperatorShow; text: string; href: string; current: boolean }[];
  heads: HeadView[];
  table: { rows: OperatorRowView[] } | { empty: string };
  foot: string;
  cut: { line: string; earlier: string | null; later: string | null } | null;
  csvHref: string;
}

/** The register's foot, as the founder drew it: the count, the order where it is the default, how to sort, where a name leads. */
export function registerFoot(total: number, newestFirst: boolean): string {
  return [count(total, "operator"), ...(newestFirst ? ["newest first"] : []), "click a heading to sort", "an operator's name opens its page in the console (read-only)"].join(
    " · ",
  );
}

/** The register's cut, where it is cut: `operators 1–100 of 101`. */
export const operatorsCut = (from: number, to: number, total: number): string => `operators ${num(from)}–${num(to)} of ${num(total)}`;

/** A search that matched nothing: `no operator matches "zzz"`. */
export const noOperatorMatches = (q: string): string => `no operator matches "${q}"`;

/**
 * THE REGISTER'S VIEW: the banner after a create (the owner's address read
 * from the row this request read, never from the query); the search, its
 * form keeping the filter and the sort; the four filters with their counts
 * over the whole register, each a link keeping the search and the sort; the
 * eight heads, each a link that sorts; a hundred rows of the listing — or
 * the one sentence; the foot; the cut; the file's address with the view's
 * search, filter and sort.
 */
export function operatorsView(rows: readonly OperatorRow[], state: OperatorsState, created: string | null): OperatorsView {
  const base = CONSOLE_PATHS.operators;
  const createdRow = created === null ? undefined : rows.find((row) => row.slug === created);
  const createdOwner = createdRow?.owners[0];
  const counts = showCounts(rows);
  const listing = operatorsListing(rows, state);
  const cut = pageOf(listing, state.page);
  const page = (n: number | null) => (n === null ? null : operatorsHref(base, { q: state.q, show: state.show, sort: state.sort, dir: state.dir, page: n }));
  const fileParams = operatorsHref(CONSOLE_PATHS.operatorsFile, { q: state.q, show: state.show, sort: state.sort, dir: state.dir });
  return {
    banner: createdRow && createdOwner ? operatorCreatedBanner(createdRow.name, createdOwner.email) : null,
    search: {
      q: state.q,
      hidden: [...(state.show === "all" ? [] : [["show", state.show] as const]), ["sort", state.sort], ["dir", state.dir]],
    },
    filters: OPERATOR_SHOWS.map((show) => ({
      show,
      text: `${REGISTER_WORDS.filters[show]} ${num(counts[show])}`,
      href: operatorsHref(base, { q: state.q, show, sort: state.sort, dir: state.dir }),
      current: state.show === show,
    })),
    heads: OPERATOR_SORTS.map((sort, i) => ({
      text: OPERATOR_COLUMNS[i] as string,
      href: operatorHeaderHref(base, state, sort),
      ...(state.sort === sort ? { sort: state.dir === "asc" ? ("ascending" as const) : ("descending" as const) } : {}),
    })),
    table:
      cut.total === 0
        ? { empty: noOperatorMatches(state.q) }
        : {
            rows: cut.rows.map((row) => ({
              key: row.tenantId,
              name: row.name,
              href: consoleOperatorPath(row.slug),
              slug: row.slug,
              owners: row.owners.map(personWords),
              created: createdCell(row),
              figures: [figure(row.assets), figure(row.onChain), figure(row.marketplaces), figure(row.people), figure(row.openJobs)],
            })),
          },
    foot: registerFoot(listing.length, state.sort === "created" && state.dir === "desc"),
    cut: cut.total > cut.rows.length ? { line: operatorsCut(cut.from, cut.to, cut.total), earlier: page(cut.earlier), later: page(cut.later) } : null,
    csvHref: fileParams,
  };
}

/* ─── THE JOBS PAGE (R1b, stop 6; addendum 1, G, N) ─────────────────────────── */

/** The standings the page filters by, as `?state=` carries them — `decided` has no filter, it reads under *all*. */
export const JOB_STATES = ["queued", "running", "failed", "awaiting", "done"] as const;
export type JobStateFilter = (typeof JOB_STATES)[number];

/** The jobs page's state, as its address carries it. */
export interface JobsState {
  standing: JobStateFilter | null;
  failures24h: boolean;
  kind: string | null;
  operator: string | null;
  /**
   * THE FIFTH FILTER (R1c, stop 1 (a)): a subject's id, as the Subject column links it — kept as the address gave
   * it, so a value that is no subject's empties the list (the seam matches nothing) rather than showing every job.
   */
  subject: string | null;
  page: number;
}

/** The address's query as the page's state — each part parsed, anything it does not know left out. */
export function jobsStateOf(query: Record<string, string | string[] | undefined>): JobsState {
  const state = one(query.state);
  const kind = one(query.kind);
  const operator = one(query.operator)?.trim();
  const subject = one(query.subject)?.trim();
  return {
    standing: state !== undefined && (JOB_STATES as readonly string[]).includes(state) ? (state as JobStateFilter) : null,
    failures24h: one(query.failures) === "24h",
    kind: kind !== undefined && CHAIN_JOB_KINDS.includes(kind) ? kind : null,
    operator: operator ? operator.slice(0, 63) : null,
    subject: subject ? subject.slice(0, 64) : null,
    page: pageNumberOf(one(query.page)),
  };
}

/** THE PAGE'S ADDRESS FOR A STATE: the operator, the kind, the subject, the standing or the 24 hours, the page past the first. */
export function jobsHref(state: Omit<JobsState, "page" | "subject"> & { subject?: string | null; page?: number }): string {
  const params = new URLSearchParams();
  if (state.operator) params.set("operator", state.operator);
  if (state.kind) params.set("kind", state.kind);
  if (state.subject) params.set("subject", state.subject);
  if (state.standing) params.set("state", state.standing);
  if (state.failures24h) params.set("failures", "24h");
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  const query = params.toString();
  return query === "" ? CONSOLE_PATHS.jobs : `${CONSOLE_PATHS.jobs}?${query}`;
}

/**
 * A JOB'S STATE IN WORDS (R1c, stop 1 (b): Next attempt folded in) — queued,
 * running, `failed — retry at HH:MM:SS UTC`, awaiting a mediator, done,
 * stepped aside — decided. The retry's clock is the gateway's own
 * `next_attempt_at`, to the second.
 */
function standingWords(job: ConsoleJob): ToneLine {
  if (job.standing === "failed" && job.nextAttemptAt !== null) {
    return { text: `${JOBS_WORDS.retryAt} ${job.nextAttemptAt.toISOString().slice(11, 19)} UTC`, tone: "plain" };
  }
  return { text: JOBS_WORDS.standings[job.standing], tone: "plain" };
}

/** The Error column: a failure as the gateway wrote it; on a queued row, a wait's reason, muted; nothing on a done one. */
function errorCell(job: ConsoleJob): ToneLine | null {
  if (job.lastError === null || job.standing === "done") return null;
  if (job.standing === "queued") return { text: `waiting — ${job.lastError}`, tone: "muted" };
  return { text: job.lastError, tone: "plain" };
}

/** One job's row as it draws — the operator, where the page names one, a link to its page in the console. */
export interface JobRowView {
  key: string;
  operator: { text: string; href: string } | null;
  kind: string;
  /**
   * WHAT THE JOB IS ABOUT (R1c, stop 1 (a)): the asset's name or the
   * settlement's short reference; the whole reference as the cell's hover
   * title, as before; a link to the jobs page filtered on that subject —
   * never into the operator (P-4).
   */
  subject: { text: string; title: string; href: string };
  state: ToneLine;
  attempts: string;
  lastAttempt: string;
  error: ToneLine | null;
  created: string;
}

/** A job's row: the clocks with seconds — the gateway's own record, the cards' kin — `—` where there is none. */
export function jobRowView(job: ConsoleJob, operator: { name: string; slug: string } | null): JobRowView {
  const at = (d: Date | null) => (d === null ? "—" : clockSeconds(d));
  return {
    key: job.id,
    operator: operator === null ? null : { text: operator.name, href: consoleOperatorPath(operator.slug) },
    kind: job.kind,
    subject: {
      text: subjectText(job.about),
      title: job.domainRef,
      href: jobsHref({ operator: null, kind: null, subject: job.about.id, standing: null, failures24h: false }),
    },
    state: standingWords(job),
    attempts: num(job.attempts),
    lastAttempt: at(job.lastAttemptAt),
    error: errorCell(job),
    created: at(job.createdAt),
  };
}

/** THE JOBS PAGE, FINISHED: its heading's line, its state links, its kind and operator form, its rows or the one sentence, its cut. */
export interface JobsView {
  /**
   * BOTH NUMBERS, WHERE THEY DIFFER (R1c, stop 1 (d)): under *awaiting a
   * mediator* the card counts settlements and the page lists jobs, so where a
   * case has more than one yield the heading says `3 jobs on 2 settlements`.
   */
  heading: string | null;
  states: { text: string; href: string; current: boolean }[];
  kinds: { value: string; text: string }[];
  operators: { value: string; text: string }[];
  form: { kind: string; operator: string; hidden: readonly HiddenField[] };
  table: { rows: JobRowView[] } | { empty: string };
  cut: { line: string; earlier: string | null; later: string | null } | null;
}

/** The jobs page's cut: `jobs 1–100 of 237`. */
export const jobsCut = (from: number, to: number, total: number): string => `jobs ${num(from)}–${num(to)} of ${num(total)}`;

/**
 * THE JOBS PAGE'S VIEW. An operator the address names and nobody holds keeps
 * its own option (the review): its list is empty — `listJobs` matches nothing,
 * never every job — and the form says which operator emptied it rather than
 * falling back to *every operator* over a list that is not every operator's.
 */
export function jobsView(jobs: ConsoleJobs, state: JobsState): JobsView {
  const keep = { operator: state.operator, kind: state.kind, subject: state.subject };
  const size = jobs.pageSize;
  const unheld = state.operator !== null && !jobs.operators.some((operator) => operator.slug === state.operator) ? [{ value: state.operator, text: state.operator }] : [];
  const from = jobs.total === 0 ? 0 : (jobs.page - 1) * size + 1;
  const to = (jobs.page - 1) * size + jobs.rows.length;
  const pages = Math.max(1, Math.ceil(jobs.total / size));
  const page = (n: number) => jobsHref({ ...keep, standing: state.standing, failures24h: state.failures24h, page: n });
  return {
    // Under *awaiting a mediator* every job is a `mediate`, so its subjects are its settlements.
    heading: state.standing === "awaiting" && jobs.subjects !== jobs.total ? jobsOnSettlements(jobs.total, jobs.subjects) : null,
    states: [
      { text: JOBS_WORDS.standings.all, href: jobsHref({ ...keep, standing: null, failures24h: false }), current: state.standing === null && !state.failures24h },
      ...JOB_STATES.map((standing) => ({
        text: JOBS_WORDS.standings[standing],
        href: jobsHref({ ...keep, standing, failures24h: false }),
        current: state.standing === standing,
      })),
      { text: JOBS_WORDS.failures24h, href: jobsHref({ ...keep, standing: null, failures24h: true }), current: state.failures24h },
    ],
    kinds: [{ value: "", text: JOBS_WORDS.everyKind }, ...CHAIN_JOB_KINDS.map((kind) => ({ value: kind, text: kind }))],
    operators: [{ value: "", text: JOBS_WORDS.everyOperator }, ...jobs.operators.map((operator) => ({ value: operator.slug, text: operator.name })), ...unheld],
    form: {
      kind: state.kind ?? "",
      operator: state.operator ?? "",
      hidden: [
        ...(state.subject ? [["subject", state.subject] as const] : []),
        ...(state.standing ? [["state", state.standing] as const] : []),
        ...(state.failures24h ? [["failures", "24h"] as const] : []),
      ],
    },
    table: jobs.rows.length === 0 ? { empty: JOBS_WORDS.none } : { rows: jobs.rows.map((job) => jobRowView(job, job.operator)) },
    cut: jobs.total > jobs.rows.length ? { line: jobsCut(from, to, jobs.total), earlier: jobs.page > 1 ? page(jobs.page - 1) : null, later: jobs.page < pages ? page(jobs.page + 1) : null } : null,
  };
}

/* ─── AN OPERATOR'S OWN PAGE (R1b, stop 5) ───────────────────────────────────── */

/** AN OPERATOR'S PAGE, FINISHED: its key table, its four sections, each a table or its one sentence. */
export interface OperatorPageView {
  title: string;
  keys: (readonly [string, string])[];
  /** Each asset: its name, its issuer (R1c), supply and currency, then its chain half in three — Chain id, Code, Tokenisation. */
  assets: { rows: { key: string; cells: [string, string, string, string, string, string, string] }[] } | { empty: string };
  marketplaces: { rows: { key: string; cells: [string, string] }[] } | { empty: string };
  people: { rows: { key: string; cells: [string, string, string[]] }[] } | { empty: string };
  /** Its jobs — and where it has more than the page shows, the cut said and the way to all of them on the jobs page. */
  jobs: { rows: JobRowView[]; more: { line: string; href: string } | null } | { empty: string };
}

/**
 * AN ASSET'S CHAIN HALF IN THREE CELLS (the founder at the walk): its chain
 * id (`#41`, or `—` before the chain has given one), its code (`—` where there
 * is no chain row), and its tokenisation in his words — *not started* where
 * there is no row.
 */
function chainHalfCells(chain: OperatorPage["assets"][number]["chain"]): [string, string, string] {
  if (chain === null) return ["—", "—", tokenisationWords(null)];
  return [chain.onChainAssetId === null ? "—" : `#${chain.onChainAssetId}`, chain.code, tokenisationWords(chain.burstState)];
}

export function operatorPageView(page: OperatorPage): OperatorPageView {
  const { row } = page;
  const keys = OPERATOR_PAGE_WORDS.keys;
  return {
    title: row.name,
    keys: [
      [keys.name, row.name],
      [keys.slug, row.slug],
      [keys.created, row.created.kind === "none" ? CREATED_WORDS.beforeConsole : `${clockSeconds(row.createdAt)} · ${createdBy(row.created)}`],
      [keys.owners, row.owners.length === 0 ? REGISTER_WORDS.noOwner : row.owners.map(personWords).join(", ")],
      [keys.people, num(row.people)],
      [keys.openJobs, num(row.openJobs)],
    ],
    assets:
      page.assets.length === 0
        ? { empty: OPERATOR_PAGE_WORDS.noAssets }
        : {
            rows: page.assets.map((asset) => ({
              key: asset.id,
              cells: [asset.name, asset.issuer ?? "—", num(asset.totalSupply), asset.currency, ...chainHalfCells(asset.chain)],
            })),
          },
    marketplaces:
      page.marketplaces.length === 0
        ? { empty: OPERATOR_PAGE_WORDS.noMarketplaces }
        : { rows: page.marketplaces.map((market) => ({ key: market.id, cells: [market.name, market.slug] })) },
    people:
      page.people.length === 0
        ? { empty: OPERATOR_PAGE_WORDS.noPeople }
        : {
            rows: page.people.map((person) => ({
              key: person.userId,
              cells: [personWords(person.person), person.membership ?? "—", person.seats.map((seat) => `${seat.role} on ${seat.assetName}`)],
            })),
          },
    jobs:
      page.jobs.length === 0
        ? { empty: OPERATOR_PAGE_WORDS.noJobs }
        : {
            rows: page.jobs.map((job) => jobRowView(job, null)),
            more:
              page.jobsTotal > page.jobs.length
                ? { line: jobsCut(1, page.jobs.length, page.jobsTotal), href: jobsHref({ operator: row.slug, kind: null, standing: null, failures24h: false }) }
                : null,
          },
  };
}

/* ─── CUSTODY (R1c, stop 2) ──────────────────────────────────────────────────── */

/** A key as the Holders register draws one: short on the page, the whole as its hover title. */
export interface KeyCell {
  text: string;
  title: string;
}

/** A Registered cell: the chain's clock, to the second — or *not registered*, muted. */
export type RegisteredCell = { text: string } | { muted: string };

/** CUSTODY, FINISHED: the tier-0 label and the sentence above it all, then each operator's three sections. */
export interface CustodyView {
  tier0: { line: string; label: string };
  sentence: string;
  operators:
    | {
        key: string;
        name: string;
        /** Its slug, the link to its page in the console. */
        slug: string;
        href: string;
        issuers: { count: string; rows: { key: string; entity: string; account: KeyCell; label: string; registered: RegisteredCell }[] } | { empty: string };
        investors: { count: string; rows: { key: string; account: KeyCell; label: string; registered: RegisteredCell }[] } | { empty: string };
        seats: { rows: { key: string; asset: string; chainId: string; roles: string; seatKey: KeyCell }[] } | { empty: string };
      }[]
    | { empty: string };
}

const keyCell = (hex: string): KeyCell => ({ text: truncate(hex), title: hex });
const registeredCell = (at: Date | null): RegisteredCell => (at === null ? { muted: CUSTODY_WORDS.notRegistered } : { text: clockSeconds(at) });
const rolesOf = (seat: { isMediator: boolean; isAuditor: boolean }): string =>
  seat.isMediator && seat.isAuditor ? CUSTODY_WORDS.roles.both : seat.isMediator ? CUSTODY_WORDS.roles.mediator : CUSTODY_WORDS.roles.auditor;

/**
 * THE CUSTODY PAGE'S VIEW. Each account section says how many are registered
 * and how many are not, counted from its own rows; every operator is listed,
 * its slug a link to its page in the console, never its desk (P-4).
 */
export function custodyView(custody: ConsoleCustody): CustodyView {
  const counted = <T extends { registeredAt: Date | null }>(rows: readonly T[]) =>
    registeredCount(rows.filter((row) => row.registeredAt !== null).length, rows.filter((row) => row.registeredAt === null).length);
  return {
    tier0: { line: CUSTODY_WORDS.tier0, label: CUSTODY_WORDS.tier0Label },
    sentence: CUSTODY_WORDS.sentence,
    operators:
      custody.operators.length === 0
        ? { empty: CUSTODY_WORDS.noOperators }
        : custody.operators.map((operator) => ({
            key: operator.tenantId,
            name: operator.name,
            slug: operator.slug,
            href: consoleOperatorPath(operator.slug),
            issuers:
              operator.issuers.length === 0
                ? { empty: CUSTODY_WORDS.noIssuers }
                : {
                    count: counted(operator.issuers),
                    rows: operator.issuers.map((row) => ({
                      key: row.label,
                      entity: row.entity ?? "—",
                      account: keyCell(row.accountKey),
                      label: row.label,
                      registered: registeredCell(row.registeredAt),
                    })),
                  },
            investors:
              operator.investors.length === 0
                ? { empty: CUSTODY_WORDS.noInvestors }
                : {
                    count: counted(operator.investors),
                    rows: operator.investors.map((row) => ({
                      key: row.label,
                      account: keyCell(row.accountKey),
                      label: row.label,
                      registered: registeredCell(row.registeredAt),
                    })),
                  },
            seats:
              operator.platformSeats.length === 0
                ? { empty: CUSTODY_WORDS.noSeats }
                : {
                    rows: operator.platformSeats.map((seat, i) => ({
                      key: `${seat.encryptionKey}:${i}`,
                      asset: seat.asset ?? "—",
                      chainId: seat.onChainAssetId === null ? "—" : `#${seat.onChainAssetId}`,
                      roles: rolesOf(seat),
                      seatKey: keyCell(seat.encryptionKey),
                    })),
                  },
          })),
  };
}

/* ─── THE PLATFORM SEATS (R1c, stop 3) ───────────────────────────────────────── */

/** A seat register's act cell: *Revoke*, a link to its act page; *your seat*, muted; nothing on a revoked seat. */
export type SeatActCell = { text: string; href: string } | { muted: string } | null;

/** THE SEATS PAGE, FINISHED: the act's banner where one came back, the way to grant, the register or its sentence. */
export interface SeatsView {
  grant: { text: string; href: string };
  table: { rows: { key: string; cells: [string, string, string, string, string]; act: SeatActCell }[] } | { empty: string };
}

/** Who and when, as a seat's two clocks read: `1 Nov 2026, 16:13 UTC · by Sam F.` — the bootstrap where nobody inside granted it. */
const byWhom = (at: Date, who: ConsolePerson | null, nobody: string): string => `${clock(at)} · ${who === null ? nobody : `by ${personWords(who)}`}`;

/**
 * THE SEATS PAGE'S VIEW (R1c, stop 3): every seat — live first, newest first,
 * as `listPlatformSeats` orders them — its person, its grant, its reason, its
 * revocation and that reason; a live seat of another person's the way to its
 * revoke page, the reader's own *your seat*.
 */
export function seatsView(rows: readonly PlatformSeatRow[]): SeatsView {
  return {
    grant: { text: SEATS_WORDS.grant, href: CONSOLE_PATHS.newSeat },
    table:
      rows.length === 0
        ? { empty: SEATS_WORDS.none }
        : {
            rows: rows.map((row) => ({
              key: row.seatId,
              cells: [
                personWords(row.person),
                byWhom(row.grantedAt, row.grantedBy, SEATS_WORDS.bootstrap),
                row.note,
                row.revokedAt === null ? SEATS_WORDS.live : byWhom(row.revokedAt, row.revokedBy, "—"),
                row.revokeNote ?? "—",
              ],
              act: row.revokedAt !== null ? null : row.yours ? { muted: SEATS_WORDS.yours } : { text: SEATS_WORDS.revoke, href: consoleSeatRevokePath(row.seatId) },
            })),
          },
  };
}

/* ─── THE OPERATOR INVITATIONS (R1c, stop 4) ─────────────────────────────────── */

/** One invitation's row as it draws — an accepted one's name the way to its operator's page in the console. */
export interface InvitationRowView {
  key: string;
  operator: { text: string; href: string } | string;
  slug: string;
  owner: string;
  issued: string;
  state: string;
  act: { text: string; href: string } | null;
}

/** THE INVITATIONS PAGE, FINISHED: the link's mask where one is held, then the four groups, each by its state. */
export interface InvitationsView {
  /** The link just issued, masked — the owner it is for and the way to the route that shows it once. Never the token. */
  mask: { owner: string; href: string } | null;
  groups: { key: OperatorInvitationState; title: string; rows: InvitationRowView[] | { empty: string } }[];
}

/**
 * THE INVITATIONS PAGE'S VIEW (R1c, stop 4): pending (with *Withdraw*),
 * accepted (the operator, a link to its console page — never its desk, P-4),
 * withdrawn and expired, each by its state as `listOperatorInvitations` judged
 * it. `heldLinkId` is the invitation the operator link cookie names — its id
 * alone; the mask shows only where that invitation is still pending.
 */
export function invitationsView(rows: readonly OperatorInvitationRow[], heldLinkId: string | null, linkRoute: string): InvitationsView {
  const held = heldLinkId === null ? undefined : rows.find((row) => row.id === heldLinkId && row.state === "pending");
  const stateCell = (row: OperatorInvitationRow): string => {
    switch (row.state) {
      case "pending":
        return `${INVITATIONS_WORDS.expires} ${clock(row.expiresAt)}`;
      case "accepted":
        return `${INVITATIONS_WORDS.accepted} ${row.acceptedAt === null ? "" : clock(row.acceptedAt)}`.trim();
      case "withdrawn":
        return `${INVITATIONS_WORDS.withdrawn} ${row.withdrawnAt === null ? "" : clock(row.withdrawnAt)}${row.withdrawnBy === null ? "" : ` · by ${personWords(row.withdrawnBy)}`}${row.withdrawNote === null ? "" : ` — ${row.withdrawNote}`}`;
      case "expired":
        return `${INVITATIONS_WORDS.expired} ${clock(row.expiresAt)}`;
    }
  };
  const rowView = (row: OperatorInvitationRow): InvitationRowView => ({
    key: row.id,
    operator: row.operator === null ? row.name : { text: row.operator.name, href: consoleOperatorPath(row.operator.slug) },
    slug: row.slug,
    owner: row.ownerEmail,
    issued: `${clock(row.invitedAt)} · by ${personWords(row.invitedBy)}`,
    state: stateCell(row),
    act: row.state === "pending" || row.state === "expired" ? { text: INVITATIONS_WORDS.withdraw, href: consoleInvitationWithdrawPath(row.id) } : null,
  });
  const states: readonly OperatorInvitationState[] = ["pending", "accepted", "withdrawn", "expired"];
  return {
    mask: held === undefined ? null : { owner: held.ownerEmail, href: linkRoute },
    groups: states.map((state) => {
      const mine = rows.filter((row) => row.state === state);
      return { key: state, title: INVITATIONS_WORDS.groups[state], rows: mine.length === 0 ? { empty: INVITATIONS_WORDS.emptyGroup } : mine.map(rowView) };
    }),
  };
}
