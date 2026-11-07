/**
 * THE CONSOLE'S PAGES, FINISHED ON THE SERVER (SPEC-0005 R1b, stops 4–6;
 * rule 19): the Operators register, an operator's own page and the jobs page
 * made into what the pages draw — every word from `words.ts`, every listing
 * from `operators.ts`, nothing of the domain's vocabulary handed to a page
 * unfinished. Framework-free.
 */
import { CHAIN_JOB_KINDS, SUBJECT_STANDINGS } from "@/modules/chain";
import type { JobRead, JobStanding, SubjectStanding } from "@/modules/chain";
import type {
  ConsoleCustody,
  ConsoleJob,
  ConsoleJobs,
  ConsolePerson,
  ConsoleSubject,
  ConsoleSubjects,
  OperatorInvitationRow,
  OperatorPage,
  OperatorRow,
  PlatformSeatRow,
} from "@/modules/platform";
import { truncate } from "@/app/o/_components/shared";
import { type HiddenField, type LineTone, type StackedCell, type ToneLine, clock, clockSeconds, count, day, daysAndHours, num } from "@/app/o/_components/words";
import { REGISTER_SIZES, type RegisterSize, pageNumberOf, pageOf, queryOf, queryValue as one, sizeOf } from "@/app/o/_components/register";
import { CUSTODY_SHOWS, type CustodyRow, type CustodyState, custodyCounts, custodyHref, custodyListing, custodyRows } from "./custody";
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
  QUEUE_WORDS,
  REGISTER_WORDS,
  SEATS_WORDS,
  consoleInvitationWithdrawPath,
  consoleOperatorPath,
  consoleSeatRevokePath,
  actLine,
  createdBy,
  createdCell,
  type CardRow,
  type ConsoleSpan,
  stepActs,
  jobKindWords,
  jobsOnSettlements,
  jobsRows,
  mediatorClause,
  operatorCreatedBanner,
  custodySentence,
  invitationWithdrawnBanner,
  invitationsCountLine,
  operatorJobsLine,
  personWords,
  retryClause,
  seatGrantedBanner,
  seatRevokedBanner,
  seatsCountLine,
  subjectCell,
  subjectSentence,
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
  /** The cut with the size choice (console chore 1): drawn wherever a row is. */
  cut: CutView | null;
  csvHref: string;
}

/** The register's foot, as the founder drew it: the count, the order where it is the default, how to sort, where a name leads. */
export function registerFoot(total: number, newestFirst: boolean): string {
  return [count(total, "operator"), ...(newestFirst ? ["newest first"] : []), "click a heading to sort", "an operator's name opens its page in the console (read-only)"].join(
    " · ",
  );
}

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
  const cut = pageOf(listing, state.page, state.size);
  const page = (at: { page?: number; size: RegisterSize }) => operatorsHref(base, { q: state.q, show: state.show, sort: state.sort, dir: state.dir, size: at.size, ...(at.page !== undefined ? { page: at.page } : {}) });
  const fileParams = operatorsHref(CONSOLE_PATHS.operatorsFile, { q: state.q, show: state.show, sort: state.sort, dir: state.dir });
  return {
    banner: createdRow && createdOwner ? operatorCreatedBanner(createdRow.name, createdOwner.email) : null,
    search: {
      q: state.q,
      hidden: [
        ...(state.show === "all" ? [] : [["show", state.show] as const]),
        ["sort", state.sort],
        ["dir", state.dir],
        ...(state.size === REGISTER_SIZES[0] ? [] : [["size", String(state.size)] as const]),
      ],
    },
    filters: OPERATOR_SHOWS.map((show) => ({
      show,
      text: `${REGISTER_WORDS.filters[show]} ${num(counts[show])}`,
      href: operatorsHref(base, { q: state.q, show, sort: state.sort, dir: state.dir, size: state.size }),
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
    cut: cutView("operators", cut, state.size, page),
    csvHref: fileParams,
  };
}

/* ─── A REGISTER'S CUT, WITH THE SIZE CHOICE (console chore 1, ruling 3.7) ────── */

/**
 * THE CUT LINE OF EVERY CONSOLE REGISTER (console chore 1, stop 1 (a); ruling
 * 3.7): *subjects 1–25 of 29 · later · a page of **25** · 50 · 100* — where
 * the page sits, the way to the pages either side, and the three sizes, the
 * current one bold and no link, the other two links keeping every other part
 * of the address and opening at the first page. Drawn wherever a row is.
 */
export interface CutView {
  line: string;
  earlier: string | null;
  later: string | null;
  sizes: { text: string; href: string | null }[];
}

/** The cut of a page of `total` rows: its words, its links by `href` — a page, a size, everything else the caller's. */
export function cutView(
  noun: string,
  cut: { from: number; to: number; total: number; earlier: number | null; later: number | null },
  size: RegisterSize,
  href: (at: { page?: number; size: RegisterSize }) => string,
): CutView | null {
  if (cut.total === 0) return null;
  return {
    line: `${noun} ${num(cut.from)}–${num(cut.to)} of ${num(cut.total)}`,
    earlier: cut.earlier === null ? null : href({ page: cut.earlier, size }),
    later: cut.later === null ? null : href({ page: cut.later, size }),
    sizes: REGISTER_SIZES.map((choice) => ({ text: num(choice), href: choice === size ? null : href({ size: choice }) })),
  };
}

/** A read's page, as the cut counts it: the rows it holds, from where, of how many, the pages either side. */
function pageCutOf(page: number, size: number, rows: number, total: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  return { from, to: from === 0 ? 0 : from + rows - 1, total, earlier: page > 1 ? page - 1 : null, later: page < pages ? page + 1 : null };
}

/* ─── THE JOBS PAGE (R1b, stop 6; addendum 1, G, N; console chore 1) ────────── */

/**
 * The standings the page filters by, as `?state=` carries them — `decided` has no filter, it reads under *every job*;
 * the two acts' after *done* (chain chore 5, stop 3 (b)).
 */
export const JOB_STATES = ["queued", "running", "failed", "stopped", "awaiting", "done", "retired", "retried"] as const;
export type JobStateFilter = (typeof JOB_STATES)[number];

/** THE THREE VIEWS (console chore 1, stop 2 (b)), as `?view=` carries them — *needs attention* the default. */
export const JOB_VIEWS = ["attention", "subjects", "jobs"] as const;
export type JobView = (typeof JOB_VIEWS)[number];

/** The jobs page's state, as its address carries it. */
export interface JobsState {
  /**
   * WHICH LEVEL DRAWS (console chore 1, stop 2 (b); the reading, F6): one
   * subject where the address names one, from any view; the jobs view where a
   * standing, the 24 hours' failures or a kind is named — they are its controls
   * and select it, so the queue card's `?failures=24h` lands there unchanged in
   * form; else `?view=`, *needs attention* by default.
   */
  view: JobView | "subject";
  standing: JobStateFilter | null;
  failures24h: boolean;
  kind: string | null;
  operator: string | null;
  /**
   * THE FIFTH FILTER (R1c, stop 1 (a)): a subject's id, as the Subject column links it — kept as the address gave
   * it, so a value that is no subject's empties the list (the seam matches nothing) rather than showing every job.
   */
  subject: string | null;
  /** THE SUBJECT SEARCH (addendum 1, D): `queryOf`'s two hundred characters, carried through the views, pages and sizes. */
  q: string;
  size: RegisterSize;
  page: number;
}

/** The address's query as the page's state — each part parsed, anything it does not know left out. */
export function jobsStateOf(query: Record<string, string | string[] | undefined>): JobsState {
  const state = one(query.state);
  const asked = one(query.kind);
  const operator = one(query.operator)?.trim();
  const subject = one(query.subject)?.trim();
  const view = one(query.view);
  const standing = state !== undefined && (JOB_STATES as readonly string[]).includes(state) ? (state as JobStateFilter) : null;
  const failures24h = one(query.failures) === "24h";
  const kind = asked !== undefined && CHAIN_JOB_KINDS.includes(asked) ? asked : null;
  return {
    view: subject
      ? "subject"
      : standing !== null || failures24h || kind !== null
        ? "jobs"
        : view !== undefined && (JOB_VIEWS as readonly string[]).includes(view)
          ? (view as JobView)
          : "attention",
    standing,
    failures24h,
    kind,
    operator: operator ? operator.slice(0, 63) : null,
    subject: subject ? subject.slice(0, 64) : null,
    q: queryOf(one(query.q)),
    size: sizeOf(one(query.size)),
    page: pageNumberOf(one(query.page)),
  };
}

/**
 * THE PAGE'S ADDRESS FOR A STATE: the operator, the view where it is not the
 * default, the kind, the subject, the standing or the 24 hours, the search,
 * the size where it is not twenty-five, the page past the first. Every part
 * optional — what a link does not name, it does not carry.
 */
export function jobsHref(state: Partial<JobsState>): string {
  const params = new URLSearchParams();
  if (state.operator) params.set("operator", state.operator);
  if (state.view === "subjects" || state.view === "jobs") params.set("view", state.view);
  if (state.kind) params.set("kind", state.kind);
  if (state.subject) params.set("subject", state.subject);
  if (state.standing) params.set("state", state.standing);
  if (state.failures24h) params.set("failures", "24h");
  if (state.q) params.set("q", state.q);
  if (state.size !== undefined && state.size !== REGISTER_SIZES[0]) params.set("size", String(state.size));
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  const query = params.toString();
  return query === "" ? CONSOLE_PATHS.jobs : `${CONSOLE_PATHS.jobs}?${query}`;
}

/** A clock's time, to the second: `14:03:20 UTC`. */
const timeOf = (d: Date): string => `${d.toISOString().slice(11, 19)} UTC`;

/** A CLOCK AS A DATE OVER A TIME (console chore 1, stop 2 (e)), never wrapped mid-clock — the Operators register's Created's shape. */
const clockCell = (d: Date): StackedCell => ({ lines: [day(d), timeOf(d)], beneath: [], oneLine: true });

/** A step's last clock: its last attempt, or its creation where none is recorded (the order's 1 (b); F12). */
const lastClockOf = (job: Pick<JobRead, "lastAttemptAt" | "createdAt">): Date => job.lastAttemptAt ?? job.createdAt;

/** The standings a person owes — amber where they are drawn, and only they (addendum 3, C). */
const AMBER: ReadonlySet<JobStanding> = new Set(["stopped", "awaiting"]);

/** A STATE IN ONE WORD (addendum 3, C): *done · stopped · waiting · failing · queued · running* — and *decided* — amber for stopped and waiting. */
const stateWord = (standing: JobStanding): ToneLine => ({ text: JOBS_WORDS.stateWords[standing], tone: AMBER.has(standing) ? "amber" : "plain" });

/** The error beneath the State: a failure as the gateway wrote it; on a queued row, a wait's reason, muted; nothing on a done one. */
function errorLine(job: ConsoleJob): ToneLine | null {
  if (job.lastError === null || job.standing === "done") return null;
  if (job.standing === "queued") return { text: `waiting — ${job.lastError}`, tone: "muted" };
  return { text: job.lastError, tone: "plain" };
}

/**
 * A LINE BENEATH A STATE: a `ToneLine`, or — where it carries its act (chain chore 5; addendum 1, F9) — one tone over
 * console spans, a link among them: level three's stopped step's *Retry · Retire*.
 */
export type BeneathLine = ToneLine | { tone: LineTone; spans: readonly ConsoleSpan[] };

/**
 * WHAT LEVEL THREE KEEPS (addendum 3, C; addendum 4, A3, B; chain chore 5,
 * stop 4 (c)) — the detail the registers drop, each ending with what happens
 * next and whose it is: the stopped step's clock, *the gateway has given up on
 * it* and its two acts, *Retry · Retire*, links (C-1); the waiting step's and
 * *waiting for ⟨operator⟩'s mediator to decide the case on their Desk*, both
 * amber; the failing step's retry in the rows' clock — *the gateway is
 * retrying, the next at 14:03 UTC* — amber once it is overdue, by the moving
 * row's one predicate.
 */
function stepDetail(job: ConsoleJob, operator: string | null, now: Date): BeneathLine[] {
  switch (job.standing) {
    case "stopped":
      return [{ tone: "amber", spans: [{ text: `on ${clock(lastClockOf(job))} — ${JOBS_WORDS.givenUp} — ` }, ...stepActs(job.id)] }];
    case "awaiting":
      return [{ text: `${JOBS_WORDS.since} ${clock(lastClockOf(job))} — waiting ${mediatorClause(operator)}`, tone: "amber" }];
    case "failed":
      return job.nextAttemptAt === null ? [] : [retryClause(job.nextAttemptAt, now)];
    default:
      return [];
  }
}

/** One job's row as it draws — the jobs view's and a subject's step alike; the operator, where the page names one, a link to its page. */
export interface JobRowView {
  key: string;
  operator: { text: string; href: string } | null;
  /** The kind in words (stop 3). */
  kind: string;
  /**
   * WHAT THE JOB IS ABOUT (R1c, stop 1 (a); addendum 3, C): the name a person
   * knows over its kind and short id; the whole reference as the cell's hover
   * title; a link to the subject's own jobs — never into the operator (P-4).
   */
  subject: { text: string; beneath: string; title: string; href: string };
  /** The State in one word (addendum 3, C). */
  state: ToneLine;
  /**
   * BENEATH THE WORD, ONLY WHAT IS THERE: at level three the stopped, waiting or failing step's detail; a retired or
   * retried job's act — who, when, why — in every view (chain chore 5); *after ⟨N⟩ attempts* where more than one; the
   * gateway's error, as written, where there is one.
   */
  beneath: BeneathLine[];
  /** A date over a time; *never attempted* where none is recorded (addendum 3, E). */
  lastAttempt: StackedCell | string;
  created: StackedCell;
}

/** A job's row — `step`, with the request's clock, for level three's, which keeps its detail (addendum 3, C). */
export function jobRowView(job: ConsoleJob, operator: { name: string; slug: string } | null, step: { now: Date } | null = null): JobRowView {
  const error = errorLine(job);
  return {
    key: job.id,
    operator: operator === null ? null : { text: operator.name, href: consoleOperatorPath(operator.slug) },
    kind: jobKindWords(job.kind),
    subject: { ...subjectCell(job.about), title: job.domainRef, href: jobsHref({ subject: job.about.id }) },
    state: stateWord(job.standing),
    beneath: [
      ...(step === null ? [] : stepDetail(job, operator?.name ?? null, step.now)),
      // THE ACT'S LINE (chain chore 5, stop 4 (c)): who retired or retried it, when and why — the address, from `users`.
      ...(job.act === null ? [] : [{ text: actLine(job.act, job.actor?.email ?? "—", step !== null), tone: "muted" as const }]),
      ...(job.attempts > 1 ? [{ text: `${JOBS_WORDS.after} ${num(job.attempts)} ${JOBS_WORDS.attempts}`, tone: "muted" as const }] : []),
      ...(error === null ? [] : [error]),
    ],
    lastAttempt: job.lastAttemptAt === null ? JOBS_WORDS.neverAttempted : clockCell(job.lastAttemptAt),
    created: clockCell(job.createdAt),
  };
}

/**
 * A SUBJECT'S CHAIN ON A LINE (console chore 1, stop 2 (c); the reading, F4):
 * its steps first to last, in words, each with its mark — `✓` done; `—`
 * stopped or awaiting, amber; *retry at ⟨clock⟩* failing; *queued*;
 * *running*; *— decided*, muted, for a `mediate` a person's decision
 * answered — a run of the same kind done folded (*affirm ✓ ✓*), the attempts
 * after the mark only where more than one, muted. Spans, ` · ` between steps.
 */
export function chainLine(steps: readonly JobRead[]): ToneLine[] {
  const parts: ToneLine[][] = [];
  const once = (step: JobRead) => step.standing === "done" && step.attempts <= 1;
  for (let i = 0; i < steps.length; ) {
    const step = steps[i] as JobRead;
    const kind = jobKindWords(step.kind);
    if (once(step)) {
      let run = 1;
      while (i + run < steps.length && steps[i + run]?.kind === step.kind && once(steps[i + run] as JobRead)) run += 1;
      parts.push([{ text: `${kind} ${Array.from({ length: run }, () => "✓").join(" ")}`, tone: "plain" }]);
      i += run;
      continue;
    }
    const attempts: ToneLine[] = step.attempts > 1 ? [{ text: ` ${num(step.attempts)} ${JOBS_WORDS.attempts}`, tone: "muted" }] : [];
    const mark: ToneLine =
      step.standing === "done"
        ? { text: `${kind} ✓`, tone: "plain" }
        : step.standing === "stopped" || step.standing === "awaiting"
          ? { text: `${kind} —`, tone: "amber" }
          : step.standing === "decided"
            ? { text: `${kind} ${JOBS_WORDS.decidedMark}`, tone: "muted" }
            : step.standing === "failed" && step.nextAttemptAt !== null
              ? { text: `${kind} retry at ${timeOf(step.nextAttemptAt)}`, tone: "plain" }
              : { text: `${kind} ${JOBS_WORDS.stateWords[step.standing]}`, tone: "plain" };
    parts.push([mark, ...attempts]);
    i += 1;
  }
  return parts.flatMap((part, i) => (i === 0 ? part : [{ text: " · ", tone: "plain" as const }, ...part]));
}

/** A subject's standing: the worst of its steps' — `decided` with `done` (F4) — in `SUBJECT_STANDINGS`' order. */
function worstOf(steps: readonly JobRead[]): SubjectStanding {
  const rank = (standing: JobStanding) => SUBJECT_STANDINGS.indexOf(standing === "decided" ? "done" : standing);
  return SUBJECT_STANDINGS[Math.min(...steps.map((step) => rank(step.standing)), SUBJECT_STANDINGS.length - 1)] as SubjectStanding;
}

/**
 * A SUBJECT'S STATE AND ITS LAST CLOCK (console chore 1, stop 2 (c); addendum
 * 3, C): the worst step's standing in ONE WORD — *waiting*, *stopped* amber;
 * *failing*, *running*, *queued*, *done* — nothing beneath it. Its clock: for a
 * stopped or waiting subject the moment it stopped — the earliest last clock
 * among the steps that stand so — else its newest.
 */
export function subjectStateView(steps: readonly JobRead[]): { state: ToneLine; last: Date | null } {
  const worst = worstOf(steps);
  const clocks = (of: readonly JobRead[]) => of.map((step) => lastClockOf(step).getTime());
  const person = worst === "stopped" || worst === "awaiting";
  const from = person ? clocks(steps.filter((step) => step.standing === worst)) : clocks(steps);
  return { state: stateWord(worst), last: from.length === 0 ? null : new Date(person ? Math.min(...from) : Math.max(...from)) };
}

/** One subject's row as it draws (stop 2 (c); addendum 3, C): five columns. */
export interface SubjectRowView {
  key: string;
  /** The name a person knows over its kind and short id, a link to its own jobs; the whole id on hover. */
  subject: { text: string; beneath: string; title: string; href: string };
  operator: { text: string; href: string } | null;
  chain: ToneLine[];
  /** One word. */
  state: ToneLine;
  /** The one clock, no seconds (the Operators register's rule) — `—` only for a subject with no step, which no read returns. */
  last: string;
}

/** A subject's row. */
export function subjectRowView(subject: ConsoleSubject, size: RegisterSize): SubjectRowView {
  const { state, last } = subjectStateView(subject.steps);
  return {
    key: `${subject.tenantId} ${subject.subject}`,
    subject: { ...subjectCell(subject.about), title: subject.subject, href: jobsHref({ subject: subject.subject, size }) },
    operator: subject.operator === null ? null : { text: subject.operator.name, href: consoleOperatorPath(subject.operator.slug) },
    chain: chainLine(subject.steps),
    state,
    last: last === null ? "—" : clock(last),
  };
}

/** A link with its count beside it, outside it (the reading, F6: the smoke's `>awaiting a mediator</a>` stands). */
export interface CountedLink {
  text: string;
  count: string;
  href: string;
  current: boolean;
}

/** THE JOBS PAGE, FINISHED (console chore 1, stops 1 and 2; addendum 3): its rows or its subject's sentence, its controls, its table at the level asked, its cut. */
export interface JobsView {
  /** THE THREE ROWS (addendum 3, B) — the operator's whole queue, above the Show row; none at level three. */
  rows: CardRow[] | null;
  /**
   * Level three's first line, the subject's own sentence in the rows' words (stop 2 (d); addendum 3, C) — none
   * elsewhere. Spans (chain chore 5): a stopped step's *Retry it, or Retire it* are links in it.
   */
  sentence: ConsoleSpan[] | null;
  /** The *Show* row (stop 2 (b)), each view's count beside it — none at level three. */
  views: CountedLink[] | null;
  /** The standing links with their counts (stop 1 (d)) — the jobs view's; none at level three. */
  states: CountedLink[] | null;
  /** Level three's way back to every subject, beside the subject field. */
  back: { text: string; href: string } | null;
  /** R1c's heading where the awaiting jobs and their settlements differ: `3 jobs on 2 settlements`. */
  heading: string | null;
  kinds: { value: string; text: string }[] | null;
  operators: { value: string; text: string }[];
  form: { q: string; kind: string; operator: string; subject: string | null; hidden: readonly HiddenField[] };
  table: { subjects: SubjectRowView[] } | { jobs: JobRowView[] } | { steps: JobRowView[] } | { empty: string };
  cut: CutView | null;
}

/** What the jobs page read: the subjects view's, or the jobs view's and level three's. */
export type JobsRead = { level: "subjects"; read: ConsoleSubjects } | { level: "jobs"; read: ConsoleJobs };

/** No subject matched the search: `no subject matches "zzz"`. */
export const noSubjectMatches = (q: string): string => `no subject matches "${q}"`;

/**
 * THE JOBS PAGE'S VIEW (console chore 1, stops 1–3; the reading, F5, F6, F7;
 * addendum 1, A, D). An operator the address names and nobody holds keeps its
 * own option (R1b's review): its list is empty — the reads match nothing, never
 * every job — and the form says which operator emptied it.
 */
export function jobsView(jobs: JobsRead, state: JobsState, now: Date): JobsView {
  const { read } = jobs;
  const headline = read.headline;
  const shown = read.shown;
  const filtered = jobs.level === "jobs" ? jobs.read.filtered : shown;
  const unheld = state.operator !== null && !read.operators.some((operator) => operator.slug === state.operator) ? [{ value: state.operator, text: state.operator }] : [];
  const kept = { operator: state.operator, q: state.q, size: state.size };
  const level3 = state.view === "subject";
  const views: CountedLink[] = JOB_VIEWS.map((view) => ({
    text: JOBS_WORDS.views[view],
    count: num(view === "attention" ? shown.attentionSubjects : view === "subjects" ? shown.subjects : shown.jobs),
    href: jobsHref({ ...kept, view }),
    current: state.view === view,
  }));
  const counted: Record<JobStateFilter, number> = {
    queued: filtered.queued,
    running: filtered.running,
    failed: filtered.failing,
    stopped: filtered.stopped,
    awaiting: filtered.awaiting,
    done: filtered.done,
    retired: filtered.retired,
    retried: filtered.retried,
  };
  const states: CountedLink[] = [
    ...JOB_STATES.map((standing) => ({
      text: standing === "stopped" ? JOBS_WORDS.stoppedLink : JOBS_WORDS.standings[standing],
      count: num(counted[standing]),
      href: jobsHref({ ...kept, view: "jobs", kind: state.kind, standing }),
      current: state.standing === standing,
    })),
    {
      text: JOBS_WORDS.failures24h,
      count: num(filtered.failures24h),
      href: jobsHref({ ...kept, view: "jobs", kind: state.kind, failures24h: true }),
      current: state.failures24h,
    },
  ];
  const page = (at: { page?: number; size: RegisterSize }) =>
    jobsHref({
      ...kept,
      view: state.view,
      kind: level3 ? null : state.kind,
      subject: state.subject,
      standing: level3 ? null : state.standing,
      failures24h: level3 ? false : state.failures24h,
      size: at.size,
      ...(at.page !== undefined ? { page: at.page } : {}),
    });
  // THE EMPTY PAGE (F7): no job at all for the operator — *No jobs.*, in every view; a search that found nothing, said so;
  // the attention set empty where there are jobs — *Nothing needs attention.*
  const empty = (listed: number): string | null =>
    listed > 0 ? null : headline.counts.jobs === 0 ? JOBS_WORDS.none : state.q !== "" ? noSubjectMatches(state.q) : state.view === "attention" ? JOBS_WORDS.nothingNeedsAttention : JOBS_WORDS.none;
  let table: JobsView["table"];
  let cut: CutView | null;
  let sentence: ConsoleSpan[] | null = null;
  if (jobs.level === "subjects") {
    const subjects = jobs.read;
    const none = empty(subjects.rows.length);
    table = none !== null ? { empty: none } : { subjects: subjects.rows.map((subject) => subjectRowView(subject, state.size)) };
    cut = cutView("subjects", pageCutOf(subjects.page, subjects.pageSize, subjects.rows.length, subjects.total), state.size, page);
  } else {
    const listed = jobs.read;
    const rows = listed.rows.map((job) => jobRowView(job, job.operator, level3 ? { now } : null));
    const none = empty(rows.length);
    table = none !== null ? { empty: none } : level3 ? { steps: rows } : { jobs: rows };
    cut = cutView("jobs", pageCutOf(listed.page, listed.pageSize, listed.rows.length, listed.total), state.size, page);
    const first = listed.rows[0];
    if (level3 && first !== undefined) sentence = subjectSentence(first.about, first.operator, listed.filtered, now);
  }
  return {
    // A SUBJECT THE ADDRESS NAMES AND NOTHING MATCHES keeps the rows: there is no subject to say a sentence about.
    rows: sentence === null ? jobsRows(headline, now) : null,
    sentence,
    views: level3 ? null : views,
    states: level3 ? null : states,
    back: level3 ? { text: JOBS_WORDS.everySubject, href: jobsHref({ ...kept, view: "subjects" }) } : null,
    // Under *awaiting a mediator* every job is a `mediate` (console chore 1, stop 1 (d)), so its subjects are its settlements.
    heading:
      jobs.level === "jobs" && state.standing === "awaiting" && jobs.read.subjects !== jobs.read.total ? jobsOnSettlements(jobs.read.total, jobs.read.subjects) : null,
    kinds: state.view === "jobs" ? [{ value: "", text: JOBS_WORDS.everyKind }, ...CHAIN_JOB_KINDS.map((kind) => ({ value: kind, text: jobKindWords(kind) }))] : null,
    operators: [{ value: "", text: JOBS_WORDS.everyOperator }, ...read.operators.map((operator) => ({ value: operator.slug, text: operator.name })), ...unheld],
    form: {
      q: state.q,
      kind: state.kind ?? "",
      operator: state.operator ?? "",
      subject: state.subject,
      // THE FORM CARRIES WHAT IT DOES NOT SHOW: at level three the subject is its own field, the operator kept; elsewhere
      // the view, the standing, the 24 hours — the search, the kind and the operator are fields of their own.
      hidden: [
        ...(level3 && state.operator ? [["operator", state.operator] as const] : []),
        ...(state.view === "subjects" || state.view === "jobs" ? [["view", state.view] as const] : []),
        ...(state.standing && !level3 ? [["state", state.standing] as const] : []),
        ...(state.failures24h && !level3 ? [["failures", "24h"] as const] : []),
        ...(state.size !== REGISTER_SIZES[0] ? [["size", String(state.size)] as const] : []),
      ],
    },
    table,
    cut,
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
  /** ITS JOBS, ONE SENTENCE AND A LINK (console chore 1, stop 4): the count, the subjects, the open, the person's, the last — then *see the jobs*. */
  jobs: { line: ToneLine[]; link: { text: string; href: string } } | { empty: string };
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
      // THE SAME NUMBER BY THE SAME COUNT (console chore 1, stop 4): the Jobs card's *open*, the seam's `OPEN`.
      [keys.openJobs, num(page.jobs.counts.open)],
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
      page.jobs.counts.jobs === 0
        ? { empty: OPERATOR_PAGE_WORDS.noJobs }
        : {
            line: operatorJobsLine(page.jobs),
            // ADDENDUM 2, A: the card opens on the operator's SUBJECTS — what its sentence counts — never on the attention view,
            // which for a quiet operator says only *Nothing needs attention.*; that view stays a click away in the Show row.
            link: { text: QUEUE_WORDS.seeTheJobs, href: jobsHref({ operator: row.slug, view: "subjects" }) },
          },
  };
}

/* ─── CUSTODY (R1c, stop 2; console chore 1, stop 5) ─────────────────────────── */

/** A key as the Holders register draws one: short on the page, the whole as its hover title. */
export interface KeyCell {
  text: string;
  title: string;
}

/** A Registered cell: the chain's clock, a date over a time — *not registered*, amber — or the seat's roles. */
export type RegisteredCell = { clock: StackedCell } | { amber: string } | { text: string };

/** One row of the register as it draws. */
export interface CustodyRowView {
  key: string;
  operator: { text: string; href: string };
  kind: string;
  /** The holder, and beneath it what qualifies it — *known only by key* for an investor. */
  holder: StackedCell;
  /** The key short, the whole on hover; its `key-of` label beneath, short, the whole on hover. */
  account: { key: KeyCell; label: KeyCell };
  registered: RegisteredCell;
}

/**
 * CUSTODY, FINISHED (console chore 1, stop 5; addendum 4, C): the sentence, its first sentence bold; the key line, its
 * words bold; the paragraph, its first sentence bold; the search, the filters, the table and the cut.
 */
export interface CustodyView {
  sentence: { lead: ToneLine[]; rest: string };
  tier0: { line: string; label: string; key: KeyCell | null };
  note: { lead: string; rest: string };
  search: { q: string; hidden: readonly HiddenField[] };
  filters: CountedLink[];
  table: { rows: CustodyRowView[] } | { empty: string };
  cut: CutView | null;
}

const keyCell = (hex: string): KeyCell => ({ text: truncate(hex), title: hex });
/** A `key-of` label, short: a long id after its slash cut to its first eight and last four — `issuer/071d3e6d…0f78`; the Tier-0 label whole. */
const labelCell = (label: string): KeyCell => {
  const slash = label.indexOf("/");
  const tail = label.slice(slash + 1);
  return { text: tail.length > 24 ? `${label.slice(0, slash + 1)}${tail.slice(0, 8)}…${tail.slice(-4)}` : label, title: label };
};
const rolesOf = (seat: { isMediator: boolean; isAuditor: boolean }): string =>
  seat.isMediator && seat.isAuditor ? CUSTODY_WORDS.roles.both : seat.isMediator ? CUSTODY_WORDS.roles.mediator : CUSTODY_WORDS.roles.auditor;

/** A row's Holder: the entity; *participation ⟨first eight⟩* over *known only by key*; the asset's name · #⟨chain id⟩. */
function holderCell(row: CustodyRow): StackedCell {
  switch (row.kind) {
    case "issuer":
      return { lines: [row.holder ?? "—"], beneath: [] };
    case "investor":
      return { lines: [`${CUSTODY_WORDS.participation} ${row.holder === null ? "—" : truncateId(row.holder)}`], beneath: [CUSTODY_WORDS.knownByKey] };
    case "seat":
      return { lines: [`${row.holder ?? "—"}${row.chainId === null ? "" : ` · #${row.chainId}`}`], beneath: [] };
  }
}
const truncateId = (id: string): string => (id.length > 8 ? `${id.slice(0, 8)}…` : id);

/**
 * THE CUSTODY PAGE'S VIEW (console chore 1, stop 5; ruling 3.4; P4): the
 * sentence counted from the whole register; the key line with the seat's own
 * key beside the label; the search and the five filters with their counts over
 * the whole register; a page of the listing in the one order; the cut with the
 * size choice. An operator's name a link to its page in the console (P-4).
 */
export function custodyView(custody: ConsoleCustody, state: CustodyState): CustodyView {
  const rows = custodyRows(custody, CUSTODY_WORDS.tier0Label);
  const counts = custodyCounts(rows);
  const listing = custodyListing(rows, state);
  const cut = pageOf(listing, state.page, state.size);
  const accounts = rows.filter((row) => row.kind !== "seat");
  const seatKey = rows.find((row) => row.kind === "seat")?.key ?? null;
  const kept = { q: state.q, show: state.show };
  return {
    sentence: custodySentence({
      registered: accounts.filter((row) => row.registeredAt !== null).length,
      notRegistered: accounts.filter((row) => row.registeredAt === null).length,
      seats: counts.seats,
      holding: new Set(rows.map((row) => row.operator.tenantId)).size,
      operators: custody.operators.length,
    }),
    tier0: { line: CUSTODY_WORDS.tier0, label: CUSTODY_WORDS.tier0Label, key: seatKey === null ? null : keyCell(seatKey) },
    note: { lead: CUSTODY_WORDS.seed, rest: CUSTODY_WORDS.keyOf },
    search: { q: state.q, hidden: [...(state.show === "all" ? [] : [["show", state.show] as const]), ...(state.size === REGISTER_SIZES[0] ? [] : [["size", String(state.size)] as const])] },
    filters: CUSTODY_SHOWS.map((show) => ({
      text: CUSTODY_WORDS.filters[show],
      count: num(counts[show]),
      href: custodyHref({ q: state.q, show, size: state.size }),
      current: state.show === show,
    })),
    table:
      cut.total === 0
        ? { empty: custody.operators.length === 0 ? CUSTODY_WORDS.noOperators : state.q !== "" ? `nothing matches "${state.q}"` : CUSTODY_WORDS.nothingHeld }
        : {
            rows: cut.rows.map((row) => ({
              key: `${row.kind}:${row.key}:${row.operator.tenantId}:${row.chainId ?? ""}`,
              operator: { text: row.operator.name, href: consoleOperatorPath(row.operator.slug) },
              kind: CUSTODY_WORDS.kinds[row.kind],
              holder: holderCell(row),
              account: { key: keyCell(row.key), label: labelCell(row.label) },
              registered:
                row.roles !== null
                  ? { text: rolesOf(row.roles) }
                  : row.registeredAt === null
                    ? { amber: CUSTODY_WORDS.notRegistered }
                    : { clock: { lines: [day(row.registeredAt), `${row.registeredAt.toISOString().slice(11, 19)} UTC`], beneath: [], oneLine: true } },
            })),
          },
    cut: cutView("rows", cut, state.size, (at) => custodyHref({ ...kept, size: at.size, ...(at.page !== undefined ? { page: at.page } : {}) })),
  };
}

/* ─── THE PLATFORM SEATS (R1c, stop 3; console chore 1, stop 6) ───────────────── */

/** A seat register's act cell: *Revoke*, a link to its act page; *your seat*, muted; nothing on a revoked seat. */
export type SeatActCell = { text: string; href: string } | { muted: string } | null;

/** One seat's row: the person; the grant and the revocation, each the clock over who and why; the act. */
export interface SeatRowView {
  key: string;
  person: string;
  granted: StackedCell;
  /** The revocation's clock over who and why — or *live*. */
  revoked: StackedCell | { live: string };
  act: SeatActCell;
}

/** THE SEATS PAGE, FINISHED (console chore 1, stop 6): the banner naming the person, the way to grant, the count line, the live seats, the former. */
export interface SeatsView {
  banner: string | null;
  grant: { text: string; href: string };
  count: string;
  live: { rows: SeatRowView[] } | { empty: string };
  /** The former seats' own table, under its heading — absent where none is. */
  former: { title: string; rows: SeatRowView[] } | null;
}

/** A seat's clock over who and why: `1 Nov 2026, 16:13 UTC` over `by Sam F. — a second pair of hands` — the bootstrap where nobody inside granted it. */
const seatCell = (at: Date, who: ConsolePerson | null, nobody: string, why: string | null): StackedCell => ({
  lines: [clock(at)],
  beneath: [`${who === null ? nobody : `by ${personWords(who)}`}${why === null ? "" : ` — ${why}`}`],
  oneLine: true,
});

/**
 * THE SEATS PAGE'S VIEW (R1c, stop 3; console chore 1, stop 6; P3): the
 * count line; the live seats newest first, their act — *Revoke*, or the
 * reader's own *your seat*; the former seats under their own heading, newest
 * revocation first, absent where none is. THE BANNER NAMES THE PERSON from the
 * row this request read — `?granted=` or `?revoked=` a seat's id, `?created=`'s
 * shape — and an id nobody has says nothing.
 */
export function seatsView(rows: readonly PlatformSeatRow[], acted: { granted: string | null; revoked: string | null }): SeatsView {
  const rowView = (row: PlatformSeatRow): SeatRowView => ({
    key: row.seatId,
    person: personWords(row.person),
    granted: seatCell(row.grantedAt, row.grantedBy, SEATS_WORDS.bootstrap, row.note),
    revoked: row.revokedAt === null ? { live: SEATS_WORDS.live } : seatCell(row.revokedAt, row.revokedBy, "—", row.revokeNote),
    act: row.revokedAt !== null ? null : row.yours ? { muted: SEATS_WORDS.yours } : { text: SEATS_WORDS.revoke, href: consoleSeatRevokePath(row.seatId) },
  });
  const live = rows.filter((row) => row.revokedAt === null);
  const former = rows.filter((row) => row.revokedAt !== null);
  const granted = acted.granted === null ? undefined : rows.find((row) => row.seatId === acted.granted);
  const revoked = acted.revoked === null ? undefined : rows.find((row) => row.seatId === acted.revoked && row.revokedAt !== null);
  return {
    banner: granted ? seatGrantedBanner(granted.person.email) : revoked ? seatRevokedBanner(revoked.person.email) : null,
    grant: { text: SEATS_WORDS.grant, href: CONSOLE_PATHS.newSeat },
    count: seatsCountLine(live.length, former.length),
    live: live.length === 0 ? { empty: SEATS_WORDS.none } : { rows: live.map(rowView) },
    former: former.length === 0 ? null : { title: SEATS_WORDS.former, rows: former.map(rowView) },
  };
}

/* ─── THE OPERATOR INVITATIONS (R1c, stop 4; console chore 1, stop 7) ─────────── */

/** The State filter, as `?show=` carries it. */
export const INVITATION_SHOWS = ["all", "pending", "accepted", "withdrawn", "expired"] as const;
export type InvitationShow = (typeof INVITATION_SHOWS)[number];

/** The invitations register's state, as its address carries it. */
export interface InvitationsState {
  show: InvitationShow;
  page: number;
  size: RegisterSize;
  /** `?withdrawn=` — the invitation an act just withdrew, by its id: the banner names its operator. */
  withdrawn: string | null;
}

/** The address's query as the register's state. */
export function invitationsStateOf(query: Record<string, string | string[] | undefined>): InvitationsState {
  const show = one(query.show);
  const withdrawn = one(query.withdrawn);
  return {
    show: show !== undefined && (INVITATION_SHOWS as readonly string[]).includes(show) ? (show as InvitationShow) : "all",
    page: pageNumberOf(one(query.page)),
    size: sizeOf(one(query.size)),
    withdrawn: withdrawn !== undefined && withdrawn.length <= 64 ? withdrawn : null,
  };
}

/** The register's address: the filter where it is not *all*, the size where it is not twenty-five, the page past the first. */
export function invitationsHref(state: Partial<Omit<InvitationsState, "withdrawn">>): string {
  const params = new URLSearchParams();
  if (state.show !== undefined && state.show !== "all") params.set("show", state.show);
  if (state.size !== undefined && state.size !== REGISTER_SIZES[0]) params.set("size", String(state.size));
  if (state.page !== undefined && state.page > 1) params.set("page", String(state.page));
  const query = params.toString();
  return query === "" ? CONSOLE_PATHS.invitations : `${CONSOLE_PATHS.invitations}?${query}`;
}

/** One invitation's row as it draws — an accepted one's name the way to its operator's page in the console. */
export interface InvitationRowView {
  key: string;
  /** The operator's name over its slug — the accepted one's name a link. */
  operator: { name: { text: string; href: string } | string; slug: string };
  owner: string;
  issued: StackedCell;
  state: StackedCell;
  act: { text: string; href: string } | null;
}

/** THE INVITATIONS PAGE, FINISHED (console chore 1, stop 7): the mask, the banner, the count line, the filter, one table, the cut. */
export interface InvitationsView {
  /** The link just issued, masked — the owner it is for and the way to the route that shows it once. Never the token. */
  mask: { owner: string; href: string } | null;
  banner: string | null;
  count: ToneLine[];
  filters: CountedLink[];
  table: { rows: InvitationRowView[] } | { empty: string };
  cut: CutView | null;
}

/**
 * THE INVITATIONS PAGE'S VIEW (R1c, stop 4; console chore 1, stop 7; P3):
 * the mask where the cookie's invitation is still pending; the withdrawn
 * banner naming the operator, from the row read — an id nobody has says
 * nothing; the count line; the State filter with its counts over the whole
 * register; pending first, then newest issued first; twenty-five a page. The
 * State cell stacked: *pending · ⟨time left⟩ left* over *expires ⟨clock⟩*;
 * *accepted ⟨clock⟩* over *by its owner, at sign-in*; *withdrawn ⟨clock⟩* over
 * *by ⟨whom⟩ — ⟨reason⟩*; *expired ⟨clock⟩*. *Withdraw* on pending and expired.
 */
export function invitationsView(
  rows: readonly OperatorInvitationRow[],
  heldLinkId: string | null,
  linkRoute: string,
  state: InvitationsState,
  now: Date,
): InvitationsView {
  const held = heldLinkId === null ? undefined : rows.find((row) => row.id === heldLinkId && row.state === "pending");
  const withdrawn = state.withdrawn === null ? undefined : rows.find((row) => row.id === state.withdrawn && row.state === "withdrawn");
  const counts = Object.fromEntries(INVITATION_SHOWS.map((show) => [show, show === "all" ? rows.length : rows.filter((row) => row.state === show).length])) as Record<InvitationShow, number>;
  const stateCell = (row: OperatorInvitationRow): StackedCell => {
    switch (row.state) {
      case "pending":
        return {
          lines: [`${INVITATIONS_WORDS.pending} · ${daysAndHours((row.expiresAt.getTime() - now.getTime()) / 1000)} ${INVITATIONS_WORDS.left}`],
          beneath: [`${INVITATIONS_WORDS.expires} ${clock(row.expiresAt)}`],
        };
      case "accepted":
        return { lines: [`${INVITATIONS_WORDS.accepted}${row.acceptedAt === null ? "" : ` ${clock(row.acceptedAt)}`}`], beneath: [INVITATIONS_WORDS.byOwner] };
      case "withdrawn":
        return {
          lines: [`${INVITATIONS_WORDS.withdrawn}${row.withdrawnAt === null ? "" : ` ${clock(row.withdrawnAt)}`}`],
          beneath: [`${row.withdrawnBy === null ? "—" : `by ${personWords(row.withdrawnBy)}`}${row.withdrawNote === null ? "" : ` — ${row.withdrawNote}`}`],
        };
      case "expired":
        return { lines: [`${INVITATIONS_WORDS.expired} ${clock(row.expiresAt)}`], beneath: [] };
    }
  };
  // PENDING FIRST, THEN NEWEST ISSUED FIRST (stop 7).
  const listing = rows
    .filter((row) => state.show === "all" || row.state === state.show)
    .sort((a, b) => (a.state === "pending" ? 0 : 1) - (b.state === "pending" ? 0 : 1) || b.invitedAt.getTime() - a.invitedAt.getTime() || (a.id < b.id ? -1 : 1));
  const cut = pageOf(listing, state.page, state.size);
  return {
    mask: held === undefined ? null : { owner: held.ownerEmail, href: linkRoute },
    banner: withdrawn === undefined ? null : invitationWithdrawnBanner(withdrawn.name),
    count: invitationsCountLine(counts),
    filters: INVITATION_SHOWS.map((show) => ({
      text: INVITATIONS_WORDS.filters[show],
      count: num(counts[show]),
      href: invitationsHref({ show, size: state.size }),
      current: state.show === show,
    })),
    table:
      cut.total === 0
        ? // THE FILTER'S OWN WORD (addendum 4, D): *None pending.* under a filter that holds none; *No invitations.* only where the platform has none.
          { empty: rows.length === 0 || state.show === "all" ? INVITATIONS_WORDS.none : INVITATIONS_WORDS.noneUnder[state.show] }
        : {
            rows: cut.rows.map((row) => ({
              key: row.id,
              operator: { name: row.operator === null ? row.name : { text: row.operator.name, href: consoleOperatorPath(row.operator.slug) }, slug: row.slug },
              owner: row.ownerEmail,
              issued: { lines: [clock(row.invitedAt)], beneath: [`by ${personWords(row.invitedBy)}`], oneLine: true },
              state: stateCell(row),
              act: row.state === "pending" || row.state === "expired" ? { text: INVITATIONS_WORDS.withdraw, href: consoleInvitationWithdrawPath(row.id) } : null,
            })),
          },
    cut: cutView("invitations", cut, state.size, (at) => invitationsHref({ show: state.show, size: at.size, ...(at.page !== undefined ? { page: at.page } : {}) })),
  };
}
