/**
 * THE CONSOLE'S WORDS (SPEC-0005 R1a, stop 5; addendum 1, G; R1b) — its one
 * home: the sections and the profile block's two lines, the home's three
 * cards, the Operators register's columns, filters and cells, an operator's
 * page, the jobs page, the New operator form, its refusals and the banner.
 * Every sentence here is in `words-table.test.ts`, by name.
 *
 * THE GATEWAY'S WORDS ARE THE DESK'S, READ, NEVER COPIED (rule 9): a card is
 * the evidence page's own rows — the version pair, the heartbeat, the watcher,
 * the registers and their ages — from `o/_components/words.ts`. None of an
 * operator's words: the console reads an operator, it never enters one.
 *
 * CREATED AND UPDATED — THE FOUNDER'S RULE, 3 NOVEMBER (R1b, stop 7): a
 * record's clock columns are *Created* and *Updated*, never *Made* or
 * *Modified*; an act's own verb — granted, revoked, published, recorded —
 * stays where the act is the thing. The act here is *Create the operator*, so
 * its banner, its refusals and its address code (`?created=`) say so too.
 * The charter's §2a carries the rule.
 */
import type { ChainJobKind, GatewayInstance, JobCounts, JobStanding, QueueAcross } from "@/modules/chain";
import type {
  ConsoleHome,
  JobActRefusalCode,
  JobsHeadline,
  JobSubject,
  OperatorCreation,
  OperatorInvitationRefusalCode,
  OperatorRefusalCode,
  OperatorRow,
  PlatformSeatRefusalCode,
} from "@/modules/platform";
import {
  ON_CHAIN_WORDS,
  type LineTone,
  type StackedCell,
  type ToneLine,
  type ToneRow,
  clock,
  clockSeconds,
  count,
  day,
  exactDuration,
  hhmm,
  num,
  secondsSince,
  versionPairRow,
  workerRows,
} from "@/app/o/_components/words";

/**
 * THE CONSOLE'S ADDRESSES, ONE HOME (SPEC-0005 R1b; rule 9): the menu, the
 * cards' links and the forms' way back read them here. Spelled once, so a
 * page never writes a console address inline — `no-html-link-for-pages`
 * reads a literal `/console/operators` as `/console/operators/[slug]`, whose
 * dynamic segment it lets match nothing at all.
 */
export const CONSOLE_PATHS = {
  home: "/console",
  operators: "/console/operators",
  newOperator: "/console/operators/new",
  operatorsFile: "/console/operators.csv",
  jobs: "/console/jobs",
  custody: "/console/custody",
  seats: "/console/seats",
  newSeat: "/console/seats/new",
  invitations: "/console/invitations",
  inviteOperator: "/console/operators/invite",
} as const;

/** An operator invitation's withdraw page (R1c, stop 4: the act-page shape). */
export const consoleInvitationWithdrawPath = (invitationId: string): string =>
  `${CONSOLE_PATHS.invitations}/${encodeURIComponent(invitationId)}/withdraw`;

/** An operator's own page in the console — never its desk (P-4). */
export const consoleOperatorPath = (slug: string): string => `${CONSOLE_PATHS.operators}/${encodeURIComponent(slug)}`;

/** A platform seat's revoke page (R1c, stop 3: the act-page shape). */
export const consoleSeatRevokePath = (seatId: string): string => `${CONSOLE_PATHS.seats}/${encodeURIComponent(seatId)}/revoke`;

/** A stopped job's two act pages (chain chore 5, stop 4 (a): the act-page shape). */
export const consoleJobRetryPath = (jobId: string): string => `${CONSOLE_PATHS.jobs}/${encodeURIComponent(jobId)}/retry`;
export const consoleJobRetirePath = (jobId: string): string => `${CONSOLE_PATHS.jobs}/${encodeURIComponent(jobId)}/retire`;

/**
 * A CONSOLE SPAN (chain chore 5; addendum 1, F9): words, or words that link — where C-1 puts an act INSIDE the words:
 * the first row's *Retry it, or Retire it*, level three's sentence, its stopped step's *Retry · Retire*. Its tone,
 * where it has one, is the Desk's `LineTone`, and a span without one takes the line's; the Desk's `ToneLine` is
 * untouched. Drawn by `spans.tsx`.
 */
export type ConsoleSpan = { text: string; tone?: LineTone } | { text: string; href: string };

/** A span's words, whatever it is — a line read as a person reads it, links and all. */
export const spokenSpans = (spans: readonly ConsoleSpan[]): string => spans.map((span) => span.text).join("");

export const CONSOLE_WORDS = {
  /** The menu's one section, and its three words. */
  section: "Console",
  home: "Home",
  operators: "Operators",
  jobs: "Jobs",
  custody: "Custody",
  seats: "Seats",
  invitations: "Invitations",
  newOperator: "New operator",
  inviteOperator: "Invite an operator",
  /** The profile block: the line above the name, and the role beneath it (addendum 1, G). */
  platform: "The platform",
  role: "platform seat",
  /** The home's three cards (R1b, stops 1–3). */
  gateway: "The gateway",
  queue: "The queue",
  platformCard: "The platform",
  /** The gateway card where no worker has ever reported — the Desk's head, read. */
  noInstance: ON_CHAIN_WORDS.noWorker,
} as const;

/**
 * *NEEDS A PERSON* — THE ONE PHRASE (console chore 1, addendum 3, E: the founder's plain English): the home's
 * *stopped* row, the jobs page's first row, one subject's sentence. Spelled here once.
 */
export const NEEDS_A_PERSON = "needs a person";

/** THE QUEUE CARD (R1b, stop 2; ruling 3): each row's label and what it says, as the founder drew them. */
export const QUEUE_WORDS = {
  queued: "queued",
  queuedSays: "waiting for the gateway",
  running: "running",
  runningSays: "being processed now",
  failed: "failed",
  failedSays: "will be retried automatically",
  /**
   * ADDENDUM 3, A — A ROW OF ITS OWN beneath *failed*, never a fact folded into it (the founder: *"two jobs that have
   * failed, or the same job with different messages?"*): the jobs the gateway will not try again; *nothing stopped* at zero.
   */
  stopped: "stopped",
  stoppedSays: `failed and will not be retried — ${NEEDS_A_PERSON}`,
  nothingStopped: "nothing stopped",
  awaiting: "awaiting a mediator",
  awaitingSays: "the gateway is waiting for a person's decision",
  oldest: "oldest queued",
  nothingQueued: "nothing queued",
  failures: "failures, last 24 h",
  failuresSays: "jobs that failed at least once, retried or not",
  seeTheJobs: "see the jobs",
} as const;

/** THE PLATFORM CARD (R1b, stop 3): each row's label and what it says. */
export const PLATFORM_WORDS = {
  operators: "operators",
  assets: "assets",
  marketplaces: "marketplaces",
  people: "people",
  peopleSays: "holding a membership or a seat at an operator",
  platformSeats: "platform seats",
  live: "live",
  lastCreated: "last operator created",
  noneYet: "none yet",
} as const;

/** WHO CREATED AN OPERATOR (R1b, stop 4; addendum 1, K): the by-line's fixed words. */
export const CREATED_WORDS = {
  beforeConsole: "before the console",
  byItsOwner: "by its owner, at sign-in",
  atSignIn: "at sign-in",
  /** R1c (stop 4): made through an operator invitation — the issuer its author, the invitee the one who clicked. */
  throughInvitation: "through an invitation",
  unknown: "an unknown person",
} as const;

/** The Operators register's columns, in their order (R1b, stop 4) — *Created*, never *Made* (stop 7). */
export const OPERATOR_COLUMNS = ["Operator", "Owner", "Created", "Assets", "On chain", "Marketplaces", "People", "Jobs"] as const;

/** THE OPERATORS REGISTER'S CONTROLS AND LINES (R1b, stop 4), as the founder drew them. */
export const REGISTER_WORDS = {
  search: "Search",
  searchPlaceholder: "search by name, slug or owner",
  show: "Show:",
  filters: { all: "all", "with-people": "with people", "with-assets": "with assets", "without-owner": "without an owner" },
  noOwner: "no owner",
  csv: "CSV",
  earlier: "earlier",
  later: "later",
  /** THE SIZE CHOICE IN THE CUT LINE (console chore 1, ruling 3.7): *a page of* **25** · 50 · 100. */
  pageOf: "a page of",
} as const;

/** AN OPERATOR'S OWN PAGE (R1b, stop 5): its key table, its four sections, its sentences. */
export const OPERATOR_PAGE_WORDS = {
  keys: { name: "name", slug: "slug", created: "created", owners: "owner", people: "people", openJobs: "open jobs" },
  assets: "Assets",
  marketplaces: "Marketplaces",
  people: "People",
  jobs: "Jobs",
  /**
   * The asset, its ISSUER — the legal entity's name (R1c, stop 1 (c): the founder's column at R1b's walk, through
   * 0066's console read) — then the chain half in three columns (R1b): its id, its code, how far its tokenisation has come.
   */
  assetColumns: ["Asset", "Issuer", "Supply", "Currency", "Chain id", "Code", "Tokenisation"],
  marketplaceColumns: ["Marketplace", "Slug"],
  peopleColumns: ["Person", "Membership", "Seats"],
  /**
   * TOKENISATION, from the chain row's `burst_state` (the founder at the walk): his five words for the burst's
   * steps, and *not started* — where there is no chain row, and where one stands at `pending`, nothing yet begun.
   */
  tokenisation: {
    pending: "not started",
    registering: "registering",
    creating: "creating accounts",
    minting: "minting",
    complete: "complete",
    failed: "failed",
  },
  notStarted: "not started",
  noAssets: "No assets.",
  noMarketplaces: "No marketplaces.",
  noPeople: "No people.",
  noJobs: "No jobs.",
  /** THE JOBS CARD'S SENTENCE (console chore 1, stop 4): `none open` where nothing is queued, running or failing; `2 open`. */
  noneOpen: "none open",
  open: "open",
  noOperator: "No operator has that address.",
} as const;

/**
 * THE JOBS PAGE (R1b, stop 6; addendum 1, G, N; console chore 1; addendum 3):
 * its three rows' words, its three views, its filters, its three tables'
 * columns, a job's state in one word, the kinds in words.
 */
export const JOBS_WORDS = {
  title: "Jobs",
  state: "State:",
  kind: "Kind:",
  operator: "Operator:",
  everyKind: "every kind",
  everyOperator: "every operator",
  filter: "Filter",
  /** THE SHOW ROW (console chore 1, stop 2 (b)): the three views, *needs attention* first and the default. */
  show: "Show:",
  views: { attention: "needs attention", subjects: "every subject", jobs: "every job" },
  /** THE STANDING LINKS' WORDS (console chore 1, stop 1 (d)) — the longer words, kept beside the one-word States (addendum 3, C). */
  standings: {
    queued: "queued",
    running: "running",
    failed: "failed, a retry scheduled",
    awaiting: "awaiting a mediator",
    done: "done",
    /** CHAIN CHORE 5 (stop 3 (b)): beside *done*, the two acts' standings — the jobs that will not move again. */
    retired: "retired",
    retried: "retried",
  },
  /** A stopped job's standing link (stop 1 (d)). */
  stoppedLink: "stopped",
  /**
   * A STATE IN ONE WORD (addendum 3, C: the founder — *"they just need to know which jobs failed"*): a subject's State
   * and every job's, amber for *stopped* and *waiting* alone; a `mediate` a person's decision answered, *decided*. One
   * line, after `standings` — the smoke reads the first four-space `awaiting:` in this file as the link's words.
   */
  stateWords: { queued: "queued", running: "running", failed: "failing", stopped: "stopped", awaiting: "waiting", decided: "decided", done: "done", retired: "retired", retried: "retried" } satisfies Record<JobStanding, string>,
  /**
   * THE NINE KINDS IN WORDS (console chore 1, stop 3; ruling 3.3): every cell, option and chain step the console prints
   * a kind in — the select's values stay the enum. Keyed by the table's own enum; `words-table.test.ts` holds the keys
   * to `CHAIN_JOB_KINDS` both ways (rule 15). The desk's own job words are not these.
   */
  kinds: {
    tokenize: "tokenise",
    provision_investor_account: "investor account",
    settle: "settle",
    affirm: "affirm",
    mediate: "mediate",
    claim: "claim",
    counter_update: "counter update",
    revert: "revert",
    ingest: "ingest",
  } satisfies Record<ChainJobKind, string>,
  failures24h: "failures, last 24 h",
  /**
   * EVERY JOB, SIX FROM EIGHT (console chore 1, stop 2 (e)): Attempts folded into State and said only where there were
   * more than one; the gateway's error beneath the state, where there is one.
   */
  columns: ["Operator", "Kind", "Subject", "State", "Last attempt", "Created"],
  /** THE SUBJECTS (stop 2 (c)): one row each, its chain on a line. */
  subjectColumns: ["Subject", "Operator", "Chain", "State", "Last"],
  /** ONE SUBJECT, FIRST TO LAST (stop 2 (d)). */
  stepColumns: ["Step", "State", "Created", "Last attempt"],
  /** Beneath a State, only where a job was tried more than once (addendum 3, C): *after 3 attempts*. */
  after: "after",
  attempts: "attempts",
  /** A job's Last attempt where none is recorded (addendum 3, E) — never `—`. */
  neverAttempted: "never attempted",
  since: "since",
  /** A `mediate` that stepped aside for a person's decision, as its step reads in a chain (the reading, F4). */
  decidedMark: "— decided",
  /** A subject's kind in a word — beneath it in the Subject column, in the rows, at the head of its own (stop 2). */
  subjectKinds: { settlement: "settlement", asset: "asset", order: "order", participation: "participation" },
  /**
   * THE THREE ROWS (addendum 3, B: the founder — *"messy wrapped text at the top … plain English"*): label · number ·
   * what it means, in the home card's shape, each one line; they count JOBS, so the three and *every job* add up.
   */
  rows: { person: NEEDS_A_PERSON, moving: "moving", done: "done" },
  /** The first row where nothing is stopped and no case waits — the smoke's line for the run's operator. */
  nothingWaiting: "nothing is waiting on anyone",
  /**
   * WHAT HAPPENS NEXT, AND WHOSE IT IS (addendum 4, B: the founder at the stopped row — *"what should this be telling
   * the operator to do?"*) — each attention state's clause. A STOPPED job: the gateway has given up, and since chain
   * chore 5 the console offers the act that moves it (C-1) — level three's stopped step says this, then *Retry ·
   * Retire*; the first row and the sentence say *Retry it, or Retire it* in its place (`JOB_ACT_WORDS`).
   */
  givenUp: "the gateway has given up on it",
  /**
   * A `mediate` WAITING: whose act it is — *for ⟨operator⟩'s mediator to decide the case on their Desk* — and none
   * offered: the console acts inside no operator (P-4).
   */
  mediatorDecides: "mediator to decide the case on their Desk",
  /** Where the operator is one nobody holds: *for its operator's mediator …*. */
  itsOperator: "its operator",
  /** A FAILING job: *the gateway is retrying, the next at ⟨clock⟩* — and on the jobs page, what to do if it keeps on. */
  retrying: "the gateway is retrying, the next at",
  keepsFailing: "if it keeps failing, open the subject for its error",
  /** Once the retry has been due three laps, unclaimed (addendum 4, A4): the gateway's to pick up, said so, amber. */
  retryWasDue: "a retry was due at",
  notPickedUp: "and the gateway has not picked it up",
  /** More than one: *2 waiting for a mediator, 1 stopped*. */
  waitingForAMediator: "waiting for a mediator",
  nothingMoving: "nothing queued, running or failing",
  noneDone: "no job is done yet",
  /** Level three's way back, beside the subject field (stop 2 (d)). */
  everySubject: "← every subject",
  subject: "Subject:",
  search: "Search",
  searchPlaceholder: "search a subject or an asset",
  none: "No jobs.",
  /** The *needs attention* view where the operator has jobs and nothing outstanding (the reading, F7). */
  nothingNeedsAttention: "Nothing needs attention.",
  earlier: "earlier",
  later: "later",
} as const;

/**
 * A STOPPED JOB'S TWO ACTS (SPEC-0005 chain chore 5, stop 4; the founder's rulings 5.2 (a), 5.3 (a); C-1): the words
 * that offer them wherever a stopped job is named — the first row, level three's sentence, its stopped step — the two
 * act pages, the line a retired or retried step reads beneath its one word, and the jobs page's two banners. Every
 * sentence by name in `words-table.test.ts`.
 */
export const JOB_ACT_WORDS = {
  /** The two acts, as links and as each page's title and button. */
  retry: "Retry",
  retire: "Retire",
  /** THE FIRST ROW'S MANY (stop 4 (c)): *… ⟨M⟩ stopped — each offers Retry or Retire on its page*. */
  eachOffers: "each offers Retry or Retire on its page",
  /** A RETIRED STEP, beneath its one word: *retired by ⟨the seat's address⟩ on ⟨day⟩ — "⟨reason⟩"*. */
  retiredBy: "retired by",
  /** A RETRIED STEP: *retried by ⟨the seat's address⟩ on ⟨day⟩ — "⟨reason⟩"* — and at level three, where it is so, … */
  retriedBy: "retried by",
  newAttemptBelow: "the new attempt is below",
  /** THE ACT PAGES (stop 4 (a)): what each act does, in one paragraph; the reason's helper in the jobs' words. */
  // R2a (stop 6; chain chore 5's walk): EACH ACT'S PARAGRAPH IN PLAIN ENGLISH, word for word the order's — its opening
  // phrase drawn bold (`strong`), the rest after it. What it does, what stays, what to do instead.
  retryPage: {
    title: "Retry",
    lead: {
      strong: "This runs the job again from the start",
      rest: ", with a fresh count of attempts. The stopped job stays in the record, shown as retried. If the cause of the failure has not been fixed, the new attempt will stop in the same way — use Retire instead.",
    },
    reasonHint: "at least ten characters — why the job runs again",
    submit: "Retry",
  },
  retirePage: {
    title: "Retire",
    // THE JOB, NOT THE SUBJECT (the review before the PR): a subject reads by the worst of its steps, retired ranked
    // with done — so a retired affirm beside its done settle reads *done*, and only the job always reads *retired*.
    lead: {
      strong: "This sets the job aside for good.",
      rest: " The gateway will not run it again; the console shows it as retired and counts it with the finished jobs. Nothing changes on the chain — whatever this job was going to do there will not happen now, and what the chain already holds stays as it is. If the cause of the failure has been fixed, use Retry instead.",
    },
    reasonHint: "at least ten characters — why the job is set aside for good",
    submit: "Retire",
  },
  reason: "Reason",
  cancel: "Cancel",
  /** The facts line's clause: *stopped on ⟨day⟩, ⟨clock⟩ UTC after ⟨N⟩ attempts* — or `JOBS_WORDS.neverAttempted`. */
  stoppedOn: "stopped on",
  /** An act page whose job is not stopped — or was acted on since — and the way back (stop 4 (a)). */
  notStopped: "This job is not stopped.",
  backToJobs: "← the jobs",
  /** THE BANNERS (stop 4 (b)), naming the job's subject and operator from the row this request read, never the address. */
  retriedBanner: "Job retried —",
  newAttemptQueued: "the new attempt is queued.",
  retiredBanner: "Job retired —",
} as const;

/**
 * CUSTODY (R1c, stop 2; console chore 1, stop 5; ruling 3.4): ONE REGISTER of
 * what the platform holds — a row per issuer account, investor account and
 * the platform's own seat on an asset; the operators that hold nothing are
 * not rows, the sentence counts them. The tier-0 label and the one sentence
 * above it all, as R1c wrote them. A key in the Holders register's form:
 * short, the whole on hover.
 */
export const CUSTODY_WORDS = {
  title: "Custody",
  /** The platform's Tier-0 label, as `key-of` takes it — `keys.rs`'s own text, held equal to it by a test (rule 15). */
  tier0Label: "platform/tier0-mediator-auditor",
  /** THE KEY LINE (addendum 4, C): its words bold, then the label and the key. */
  tier0: "The platform's own key:",
  /**
   * THE PARAGRAPH, IN PLAIN ENGLISH (addendum 4, C: the founder at the custody page) — its first sentence bold. Key
   * management itself is a development shape, to be redesigned before production (his note, in the PR's Open).
   */
  seed: "All of these keys come from one seed that only the gateway holds — the web app never sees it and can sign nothing.",
  keyOf: "The public key behind any label comes from the gateway's key-of command, run on the host.",
  columns: ["Operator", "Kind", "Holder", "Key", "Registered"],
  kinds: { issuer: "issuer account", investor: "investor account", seat: "the platform's seat" },
  /** The filters, with their counts over the whole register. */
  filters: { all: "all", "not-registered": "not registered", issuers: "issuer accounts", investors: "investor accounts", seats: "the platform's seat" },
  searchPlaceholder: "search by operator, holder or key",
  /** An investor account's Holder: the participation, known to the platform only by its key. */
  participation: "participation",
  knownByKey: "known only by key",
  notRegistered: "not registered",
  roles: { both: "mediator and auditor", mediator: "mediator", auditor: "auditor" },
  /** The sentence's form for none: *The platform holds the keys to no account yet.* */
  noAccount: "no account yet",
  nothingHeld: "Nothing held yet.",
  noOperators: "No operators.",
} as const;

/**
 * CUSTODY'S SENTENCE, IN PLAIN ENGLISH (console chore 1, stop 5; addendum 4,
 * C), counted from the register's rows in the request — its first sentence
 * bold: ***The platform holds the keys to 8 accounts — 7 registered on the
 * chain, 1 not registered.*** *It also sits on 5 assets as their mediator and
 * auditor. 4 of the 14 operators hold anything on chain.* — *not registered*
 * amber where any is; *no account yet* where none is; *1 account*, *1 asset*
 * (*its* mediator and auditor), *1 of the 14 operators*.
 */
export function custodySentence(stats: { registered: number; notRegistered: number; seats: number; holding: number; operators: number }): {
  lead: ToneLine[];
  rest: string;
} {
  const accounts = stats.registered + stats.notRegistered;
  const holds = "The platform holds the keys to";
  const lead: ToneLine[] =
    accounts === 0
      ? [{ text: `${holds} ${CUSTODY_WORDS.noAccount}.`, tone: "plain" }]
      : [
          { text: `${holds} ${count(accounts, "account")} — ${num(stats.registered)} registered on the chain, `, tone: "plain" },
          { text: `${num(stats.notRegistered)} ${CUSTODY_WORDS.notRegistered}`, tone: stats.notRegistered > 0 ? "amber" : "plain" },
          { text: ".", tone: "plain" },
        ];
  const theirs = stats.seats === 1 ? "its" : "their";
  return {
    lead,
    rest: `It also sits on ${count(stats.seats, "asset")} as ${theirs} mediator and auditor. ${num(stats.holding)} of the ${count(stats.operators, "operator")} hold anything on chain.`,
  };
}

/**
 * THE PLATFORM SEATS (R1c, stop 3; the brief's 2.1, 2.3): the register of
 * every seat, live first, its two acts — *Grant a seat* and *Revoke* — and
 * their forms. A seat's record is its row: who granted it and when, why; who
 * revoked it, when, why.
 */
export const SEATS_WORDS = {
  title: "Platform seats",
  grant: "Grant a seat",
  /** FOUR COLUMNS OF TWO LINES (console chore 1, stop 6; ruling 3.5): the clock over who and why; the act unheaded. */
  columns: ["Person", "Granted", "Revoked", ""],
  /** The second table's heading — the revoked, newest revocation first. */
  former: "Former seats",
  /** The first seat's granter: nobody inside — the bootstrap, as the migration role. */
  bootstrap: "the bootstrap, pnpm console:seat",
  revoke: "Revoke",
  /** The reader's own live seat, which no page revokes. */
  yours: "your seat",
  live: "live",
  /** The count line: `1 live seat · 1 former`, `2 live seats · none former`. */
  liveSeat: "live seat",
  formerWord: "former",
  noneFormer: "none former",
  /** THE BANNERS NAME THE PERSON (stop 6; P3): read from the row the page read, never the address. */
  grantedTo: "Seat granted to",
  revokedFrom: "Seat revoked from",
  none: "No platform seats.",
  form: {
    title: "Grant a seat",
    email: "Address",
    reason: "Reason",
    reasonHint: "at least ten characters — why this person holds the platform's seat",
    submit: "Grant the seat",
    cancel: "Cancel",
  },
  revokeForm: {
    title: "Revoke a platform seat",
    person: "Person",
    granted: "Granted",
    reason: "Reason",
    reasonHint: "at least ten characters — why the seat ends",
    submit: "Revoke the seat",
    cancel: "Cancel",
  },
  noSeat: "No platform seat has that address.",
} as const;

/**
 * THE OPERATOR INVITATION (R1c, stop 4; the brief's 3.7 (a)): its form — the
 * New operator form's four fields — the invitations register by state, the
 * link's mask (shown once, never its token), and the withdraw page.
 */
export const INVITATIONS_WORDS = {
  title: "Operator invitations",
  form: {
    title: "Invite an operator",
    lead: "The owner signs in at the link with this address and makes the operator; the invitation lives seven days and is used once.",
    submit: "Create the invitation",
  },
  /** ONE REGISTER (console chore 1, stop 7; ruling 3.5): four columns of two lines and the act, unheaded. */
  columns: ["Operator", "Owner", "Issued", "State", ""],
  /** The State filter, with its counts over the whole register. */
  filters: { all: "all", pending: "pending", accepted: "accepted", withdrawn: "withdrawn", expired: "expired" },
  /** A pending row's state: `pending · 6 days 23 h left` over its expiry, to the minute. */
  pending: "pending",
  left: "left",
  expires: "expires",
  accepted: "accepted",
  /** Beneath an accepted row's clock: who accepted it, and where. */
  byOwner: "by its owner, at sign-in",
  withdrawn: "withdrawn",
  expired: "expired",
  withdraw: "Withdraw",
  /**
   * A FILTER WITH NOTHING IN IT SAYS ITS OWN WORD (addendum 4, D: `?show=pending` read *No invitations.* with one
   * accepted) — *No invitations.* only where the platform has none at all.
   */
  noneUnder: { pending: "None pending.", accepted: "None accepted.", withdrawn: "None withdrawn.", expired: "None expired." },
  /** THE MASK — the link is the route's to show, once; the page never holds the token (rule 19). */
  mask: "The link, for",
  maskTail: "— shown once:",
  showLink: "show the link",
  none: "No invitations.",
  /** THE WITHDRAWN BANNER NAMES THE OPERATOR (stop 7; P3): `Invitation withdrawn — Africa123.` */
  withdrawnBanner: "Invitation withdrawn —",
  /** The operators page's line, counted in the request: `2 invitations pending`. */
  pendingNoun: "invitation",
  pendingTail: "pending",
  withdrawForm: {
    title: "Withdraw an operator invitation",
    operator: "Operator",
    slug: "Slug",
    owner: "Owner's address",
    issued: "Issued",
    reason: "Reason",
    reasonHint: "at least ten characters — why the invitation ends",
    submit: "Withdraw the invitation",
    cancel: "Cancel",
  },
  noInvitation: "No invitation has that address.",
  /** The link route's answer when the cookie names nothing it will show — asked twice, or never issued here. */
  linkGone: "This link was shown once. Create a new invitation to show another.",
} as const;

/**
 * THE MASK'S LINE, ONE STRING (the seat's `seatLinkMask` shape): `The link, for ⟨owner⟩ — shown once:`. Composed here
 * rather than in the page's JSX, where three adjacent pieces of text become three nodes and the sentence is never
 * whole in the markup a reader's search — or the smoke's — meets.
 */
export const invitationMaskLine = (owner: string): string => `${INVITATIONS_WORDS.mask} ${owner} ${INVITATIONS_WORDS.maskTail}`;

/** THE SEATS' COUNT LINE (console chore 1, stop 6): `1 live seat · 1 former`, `2 live seats · none former`. */
export const seatsCountLine = (live: number, former: number): string =>
  `${count(live, SEATS_WORDS.liveSeat)} · ${former === 0 ? SEATS_WORDS.noneFormer : `${num(former)} ${SEATS_WORDS.formerWord}`}`;

/** The seats' banners, naming the person by the address the row holds: `Seat granted to ops2@fiamora.demo.` */
export const seatGrantedBanner = (address: string): string => `${SEATS_WORDS.grantedTo} ${address}.`;
export const seatRevokedBanner = (address: string): string => `${SEATS_WORDS.revokedFrom} ${address}.`;

/** The invitations' withdrawn banner, naming the operator the invitation was for: `Invitation withdrawn — Africa123.` */
export const invitationWithdrawnBanner = (name: string): string => `${INVITATIONS_WORDS.withdrawnBanner} ${name}.`;

/**
 * THE INVITATIONS' COUNT LINE (console chore 1, stop 7): `1 pending · none
 * accepted · none withdrawn · none expired` — every state, *none* where none;
 * the first word capital; *pending* amber where any is.
 */
export function invitationsCountLine(counts: Record<"pending" | "accepted" | "withdrawn" | "expired", number>): ToneLine[] {
  const states = ["pending", "accepted", "withdrawn", "expired"] as const;
  return states.flatMap((state, i) => {
    const said = counts[state] === 0 ? `none ${INVITATIONS_WORDS.filters[state]}` : `${num(counts[state])} ${INVITATIONS_WORDS.filters[state]}`;
    const text = i === 0 ? `${said.charAt(0).toUpperCase()}${said.slice(1)}` : said;
    return [...(i === 0 ? [] : [{ text: " · ", tone: "plain" as const }]), { text, tone: state === "pending" && counts.pending > 0 ? ("amber" as const) : ("plain" as const) }];
  });
}

/** The operators page's line where invitations are pending: `1 invitation pending`, `2 invitations pending`. */
export const pendingInvitationsLine = (n: number): string => `${count(n, INVITATIONS_WORDS.pendingNoun)} ${INVITATIONS_WORDS.pendingTail}`;

/** The New operator form (R1b, stop 7: the act is *Create*). */
export const OPERATOR_FORM = {
  title: "New operator",
  name: "Name",
  slug: "Slug",
  slugHint: "lower-case letters, digits and hyphens — the operator's address, /o/<slug>",
  ownerEmail: "Owner's address",
  note: "Note",
  submit: "Create the operator",
  cancel: "Cancel",
} as const;

/** The form page's sentence for each `?msg=` the action redirects with — one a refusal code, and the fault's. The verb follows the act (R1b, stop 7; addendum 1, O). */
export const CONSOLE_MESSAGES = {
  operator_name_required: "A name is required — at most 120 characters; nothing was created.",
  operator_slug_invalid: "The slug is lower-case letters, digits and hyphens, beginning and ending with a letter or a digit; nothing was created.",
  // R1c (stop 8): a word the console's and the desk's own pages take — an operator by it could never be reached.
  operator_slug_reserved: "That slug is one the platform's own pages use — choose another; nothing was created.",
  // The review pass (R1a): a form posted twice meets its own first post here, so the sentence points at the list
  // rather than saying nothing was created — the first post may have created it.
  operator_slug_taken: "That slug is taken — the Operators page shows who holds it; nothing new was created.",
  // ADDENDUM 1, G: a slug a pending invitation holds — made here, the invitee's link would fail.
  operator_slug_invited: "A pending invitation holds that slug — the Invitations page shows it; withdraw it there or choose another; nothing was created.",
  operator_email_invalid: "The owner's address is not an e-mail address; nothing was created.",
  operator_note_too_long: "The note is at most 200 characters; nothing was created.",
  // One transaction (R-1): a failure wrote nothing, so the sentence may say so.
  operator_failed: "The operator was not created — nothing was written; try again.",
  // R1c (stop 3): the platform seats' two acts — each refusal by name, the fault's, and the act's own verb after it.
  platform_seat_email_invalid: "The address is not an e-mail address; no seat was granted.",
  platform_seat_reason_too_short: "A reason is required — at least ten characters; nothing was written.",
  platform_seat_already_seated: "That address already holds a live platform seat; no second seat was granted.",
  platform_seat_not_live: "That seat is not live — it is revoked already, or there is no such seat; nothing was written.",
  platform_seat_own_seat: "You cannot revoke your own seat from a page — another person who holds a platform seat revokes it.",
  platform_seat_failed: "The act did not finish — nothing was written; try again.",
  // CONSOLE CHORE 1 (P3): *Seat granted.* and *Seat revoked.* retired — the banners name the person, from the row.
  // R1c (stop 4): the operator invitation's acts — the shared four fields refuse as New operator's do, above.
  operator_invitation_slug_invited: "A pending invitation already holds that slug — the Invitations page shows it; no second invitation was created.",
  operator_invitation_not_pending: "That invitation is not pending — it was accepted or withdrawn already; nothing was written.",
  operator_invitation_reason_too_short: "A reason is required — at least ten characters; nothing was written.",
  operator_invitation_failed: "The invitation was not created — nothing was written; try again.",
  operator_invitation_created: "Invitation created — its link is below, shown once.",
  // CONSOLE CHORE 1 (P3): *Invitation withdrawn.* retired — the banner names the operator, from the row.
  // CHAIN CHORE 5 (stop 4 (b); addendum 1, C): a stopped job's two acts — each refusal by name, and the fault's. Nothing
  // is changed by a refusal: the door judges before it writes, in one transaction.
  job_act_not_stopped: "This job is not stopped, or was retried or retired since this page was drawn — nothing was changed.",
  job_act_reason: "A reason is required — at least ten characters; nothing was changed.",
  job_act_superseded: "A newer job for the same work already stands — nothing was changed; retire this one if it should not be retried.",
  job_act_failed: "The act did not finish — the jobs page says what stands; if it is not your act, try again.",
} as const satisfies Record<
  | `operator_${OperatorRefusalCode}`
  | "operator_failed"
  | `platform_seat_${PlatformSeatRefusalCode}`
  | "platform_seat_failed"
  | `operator_invitation_${OperatorInvitationRefusalCode}`
  | "operator_invitation_failed"
  | "operator_invitation_created"
  | `job_act_${JobActRefusalCode}`
  | "job_act_failed",
  string
>;
export type ConsoleMessage = keyof typeof CONSOLE_MESSAGES;

/**
 * EACH FORM'S OWN REFUSALS (addendum 1, F) — the messages its action comes
 * back with, and the only ones its page reads the draft for: another page's
 * banner, or a crafted `?msg=`, opens the form empty. New operator's: every
 * `OperatorRefusal` by name and its fault. The invitation's: the same four
 * fields' refusals, the invitation's own `slug_invited`, and its fault.
 * `words-table.test.ts` holds both equal to the module's live
 * `OPERATOR_REFUSALS` (rule 15), so a refusal the module gains is a red test,
 * not a form that forgets what was typed.
 */
export const NEW_OPERATOR_REFUSED = [
  "operator_name_required",
  "operator_slug_invalid",
  "operator_slug_reserved",
  "operator_slug_taken",
  "operator_slug_invited",
  "operator_email_invalid",
  "operator_note_too_long",
  "operator_failed",
] as const satisfies readonly ConsoleMessage[];
export const INVITE_OPERATOR_REFUSED = [
  "operator_name_required",
  "operator_slug_invalid",
  "operator_slug_reserved",
  "operator_slug_taken",
  "operator_slug_invited",
  "operator_email_invalid",
  "operator_note_too_long",
  "operator_invitation_slug_invited",
  "operator_invitation_failed",
] as const satisfies readonly ConsoleMessage[];
/**
 * A JOB ACT PAGE'S OWN REFUSALS (chain chore 5, stop 4 (b)): every `JobActRefusal` the act comes back to its page with
 * — all but `not_stopped`, which the jobs page says, since a job not stopped has no act page to come back to (the
 * order's 4 (a); addendum 1, F) — and the fault's. The draft's key: only these read the reason back.
 * `words-table.test.ts` holds it to the module's live `JOB_ACT_REFUSALS` (rule 15).
 */
export const JOB_ACT_REFUSED = ["job_act_reason", "job_act_superseded", "job_act_failed"] as const satisfies readonly ConsoleMessage[];
/** Whether `message` is one of `refused` — a form's own refusal, the draft's one key. */
export const refusedBy = (refused: readonly ConsoleMessage[], message: ConsoleMessage | null): boolean => message !== null && refused.includes(message);

/**
 * A CONSOLE PAGE WITH ITS MESSAGE (R1c): `<page>?msg=<code>`, the code typed
 * as a key of `CONSOLE_MESSAGES` — the map every console page reads back with
 * `consoleMessageOf` — so a code nothing can say does not compile. The one
 * place R1c's acts build the address (`banner-codes.test.ts`' eleventh).
 */
export const messageHref = (page: string, message: ConsoleMessage): string => `${page}?msg=${message}`;

/** A `?msg=` the form page knows, or nothing — an own key, never one off the prototype. */
export function consoleMessageOf(value: string | string[] | undefined): ConsoleMessage | null {
  return typeof value === "string" && Object.hasOwn(CONSOLE_MESSAGES, value) ? (value as ConsoleMessage) : null;
}

/** The Operators register's banner after a create (R1b, stop 7): *created*, the act's own verb. */
export function operatorCreatedBanner(name: string, ownerEmail: string): string {
  return `Operator created — ${name}; ${ownerEmail} signs in with this address and lands on its desk.`;
}

/** A person as the console names them: the display name, else the address. */
export function personWords(person: { name: string | null; email: string }): string {
  return person.name ?? person.email;
}

/**
 * THE CREATED BY-LINE (R1b, stop 4; addendum 1, K; R1c, stop 4): five forms,
 * by the event's payload — the console's door `by ⟨actor⟩`; an invitation's
 * `by ⟨issuer⟩, through an invitation`; sign-in's `by its owner, at sign-in`
 * while the actor still owns it, `by ⟨actor⟩, at sign-in` once they no longer
 * do; no event `before the console`. An actor in no `users` row is said so,
 * never guessed.
 */
export function createdBy(created: OperatorCreation): string {
  if (created.kind === "none") return CREATED_WORDS.beforeConsole;
  const actor = created.by === null ? CREATED_WORDS.unknown : personWords(created.by);
  if (created.kind === "console") return `by ${actor}`;
  if (created.kind === "invitation") return `by ${actor}, ${CREATED_WORDS.throughInvitation}`;
  return created.byOwner ? CREATED_WORDS.byItsOwner : `by ${actor}, ${CREATED_WORDS.atSignIn}`;
}

/**
 * The by-line as the CSV writes it (addendum 1, M): the address, never the
 * display name — `ops@fiamora.demo`, `its owner, at sign-in`, `⟨address⟩, at
 * sign-in`, `before the console`.
 */
export function createdByForFile(created: OperatorCreation): string {
  if (created.kind === "none") return CREATED_WORDS.beforeConsole;
  const actor = created.by === null ? CREATED_WORDS.unknown : created.by.email;
  if (created.kind === "console") return actor;
  if (created.kind === "invitation") return `${actor}, ${CREATED_WORDS.throughInvitation}`;
  return created.byOwner ? CREATED_WORDS.byItsOwner.replace(/^by /, "") : `${actor}, ${CREATED_WORDS.atSignIn}`;
}

/**
 * The register's Created cell (addendum 1, L): the clock on one line — the
 * register's clock, without seconds, never wrapped (the founder at the walk)
 * — and who beneath it, muted, which may; *before the console* alone where no
 * event names anyone.
 */
export function createdCell(row: Pick<OperatorRow, "created" | "createdAt">): StackedCell {
  if (row.created.kind === "none") return { lines: [], beneath: [CREATED_WORDS.beforeConsole] };
  return { lines: [clock(row.createdAt)], beneath: [createdBy(row.created)], oneLine: true };
}

/** A part of a reference as the jobs tables show it: its first eight characters, and `…` where more was cut. */
const firstEight = (part: string): string => (part.length > 8 ? `${part.slice(0, 8)}…` : part);

/**
 * A JOB'S REFERENCE, SHORT (the founder at the walk): its first eight
 * characters with an ellipsis — and a mediation's `⟨settlement⟩:⟨verdict⟩`
 * each half's first eight, so both halves stay told apart. The whole
 * reference is the cell's hover title.
 */
export function shortReference(kind: string, reference: string): string {
  const colon = reference.indexOf(":");
  if (kind === "mediate" && colon !== -1) return `${firstEight(reference.slice(0, colon))}:${firstEight(reference.slice(colon + 1))}`;
  return firstEight(reference);
}

/**
 * A JOB'S SUBJECT AS ITS CELL DRAWS IT (R1c, stop 1 (a); addendum 3, C, D) —
 * the Operators register's stacked shape: the name a person knows on the first
 * line, what it is beneath. A settlement by the asset it names (0067) over
 * *settlement 87f8e8de…*; an asset by its name over *asset*; one the console
 * could not name — and an order, a participation — by its word and first
 * eight over its word: *participation de5cf1a7…* over *participation*.
 */
export function subjectCell(about: JobSubject): { text: string; beneath: string } {
  const word = JOBS_WORDS.subjectKinds[about.kind];
  if (about.kind === "settlement" && about.assetName !== null) return { text: about.assetName, beneath: `${word} ${firstEight(about.id)}` };
  if (about.kind === "asset" && about.name !== null) return { text: about.name, beneath: word };
  return { text: `${word} ${firstEight(about.id)}`, beneath: word };
}

/**
 * A SUBJECT AT THE HEAD OF ITS OWN SENTENCE, WITH ITS OPERATOR (stop 2 (d);
 * addendum 3, D): *Settlement 87f8e8de… of Riverside Loan Notes at Halford
 * Demo Ltd* where the settlement's asset is read — else *Settlement 87f8e8de…
 * of Halford Demo Ltd*; *Asset Riverside Loan Notes of Halford Demo Ltd*;
 * *Order c0b105e0… of …*.
 */
export function subjectHeading(about: JobSubject, operator: string): string {
  const word = JOBS_WORDS.subjectKinds[about.kind];
  const capital = `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  if (about.kind === "settlement" && about.assetName !== null) return `${capital} ${firstEight(about.id)} of ${about.assetName} at ${operator}`;
  return `${capital} ${about.kind === "asset" ? (about.name ?? firstEight(about.id)) : firstEight(about.id)} of ${operator}`;
}

/**
 * A SUBJECT IN THE FIRST ROW'S WORDS (addendum 3, B, D) — what a stopped or
 * waiting job is *on*: the name a person knows where the console reads one,
 * *a settlement of Riverside Loan Notes at Halford Demo Ltd*, *Walkthrough
 * Ordinaries at Halford Demo Ltd*; else the addendum's words, *a settlement of
 * Recovery — asset 36*, *an order of …*.
 */
function subjectOn(about: JobSubject, operator: string): string {
  const word = JOBS_WORDS.subjectKinds[about.kind];
  if (about.kind === "settlement" && about.assetName !== null) return `${withArticle(word)} of ${about.assetName} at ${operator}`;
  if (about.kind === "asset" && about.name !== null) return `${about.name} at ${operator}`;
  return `${withArticle(word)} of ${operator}`;
}

/** Whole days since a clock (stop 2 (a)): `41 days`, `1 day`, `less than a day`. */
export function daysSince(at: Date, now: Date): string {
  const days = Math.floor(secondsSince(at, now) / 86_400);
  return days === 0 ? "less than a day" : count(days, "day");
}

/** An operator the console's jobs name and nobody holds. */
const NOBODY = "an operator nobody holds";

/** Words with their article: *an affirm*, *a mediate*, *an investor account*, *a settlement*. */
const withArticle = (words: string): string => `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;

/** A clock as the rows say it (addendum 3, B; no seconds): the time where it is today — `15:33 UTC` — else the day with it. */
const rowClock = (d: Date, now: Date): string => (day(d) === day(now) ? `${hhmm(d)} UTC` : clock(d));

/**
 * THREE LAPS (addendum 4, A4): `serve`'s loop sleeps five seconds between passes (`chain.rs`), so a retry due less than
 * fifteen seconds ago is one a healthy gateway has not yet come round to — never amber.
 */
const RETRY_GRACE_SECONDS = 15;

/**
 * WHETHER A RETRY IS OVERDUE (addendum 3, B; addendum 4, A3, A4) — due for fifteen seconds and more: the jobs page's
 * *moving* row's amber and level three's failing step's, one predicate. The queue card's *next due now* is its words',
 * not its amber's: its clock reached (`retryReached`).
 */
const retryDue = (next: Date, now: Date): boolean => secondsSince(next, now) >= RETRY_GRACE_SECONDS;

/** Whether a retry's clock has been reached — or is less than a second away, which whole seconds would say as `next in 0 s` (R1b, addendum 1, H). */
const retryReached = (next: Date, now: Date): boolean => secondsSince(now, next) === 0;

/**
 * A FAILING JOB'S CLAUSE (addendum 4, A3, B) — *the gateway is retrying, the next at ⟨clock⟩* in the rows' clock;
 * once overdue, *a retry was due at ⟨clock⟩ and the gateway has not picked it up*, amber. The moving row, level three's
 * sentence and its failing step say this one clause.
 */
export function retryClause(next: Date, now: Date): ToneLine {
  return retryDue(next, now)
    ? { text: `${JOBS_WORDS.retryWasDue} ${rowClock(next, now)} ${JOBS_WORDS.notPickedUp}`, tone: "amber" }
    : { text: `${JOBS_WORDS.retrying} ${rowClock(next, now)}`, tone: "plain" };
}

/** A WAITING `mediate`'S CLAUSE (addendum 4, B): *for Halford Demo Ltd's mediator to decide the case on their Desk*. */
export const mediatorClause = (operator: string | null): string => `for ${operator ?? JOBS_WORDS.itsOperator}'s ${JOBS_WORDS.mediatorDecides}`;

/**
 * A STOPPED JOB'S TWO ACTS, OFFERED IN THE WORDS (chain chore 5, stop 4 (c); C-1): *Retry it, or Retire it* — the two
 * words links to the job's act pages — where the first row and level three's sentence once said whose act it was.
 */
export const offeredActs = (jobId: string): ConsoleSpan[] => [
  { text: JOB_ACT_WORDS.retry, href: consoleJobRetryPath(jobId) },
  { text: " it, or " },
  { text: JOB_ACT_WORDS.retire, href: consoleJobRetirePath(jobId) },
  { text: " it" },
];

/** LEVEL THREE'S STOPPED STEP, AT THE END OF ITS LINE (stop 4 (c)): *Retry · Retire*, each a link to its act page. */
export const stepActs = (jobId: string): ConsoleSpan[] => [
  { text: JOB_ACT_WORDS.retry, href: consoleJobRetryPath(jobId) },
  { text: " · " },
  { text: JOB_ACT_WORDS.retire, href: consoleJobRetirePath(jobId) },
];

/**
 * A RETIRED OR RETRIED STEP'S LINE (stop 4 (c); addendum 1, F10): *retired by ⟨address⟩ on ⟨day⟩ — "⟨reason⟩"*, or
 * *retried by …* — the seat's address from `users`, never the display name; at level three a retried step adds *the
 * new attempt is below*, which is so there (first to last) and nowhere else.
 */
export function actLine(act: { act: "retry" | "retire"; at: Date; reason: string }, address: string, atSubject: boolean): string {
  const by = act.act === "retire" ? JOB_ACT_WORDS.retiredBy : JOB_ACT_WORDS.retriedBy;
  const line = `${by} ${address} on ${day(act.at)} — "${act.reason}"`;
  return act.act === "retry" && atSubject ? `${line} — ${JOB_ACT_WORDS.newAttemptBelow}` : line;
}

/** A job's subject and its operator, as the act pages and the banners name it: *Walkthrough Ordinaries at Recovery — asset 36*. */
export const subjectAt = (about: JobSubject, operator: { name: string } | null): string => `${subjectCell(about).text} at ${operator?.name ?? NOBODY}`;

/**
 * AN ACT PAGE'S FACTS LINE (stop 4 (a)): *⟨subject⟩ at ⟨operator⟩ · ⟨kind⟩ · stopped on ⟨day⟩, ⟨clock⟩ UTC after ⟨N⟩
 * attempts — "⟨last error⟩"* — *never attempted* in the clause's place where no attempt is recorded, as the jobs view
 * says it; the error only where there is one.
 */
export function jobFactsLine(job: {
  about: JobSubject;
  operator: { name: string } | null;
  kind: string;
  attempts: number;
  lastAttemptAt: Date | null;
  lastError: string | null;
}): string {
  const stopped = job.lastAttemptAt === null ? JOBS_WORDS.neverAttempted : `${JOB_ACT_WORDS.stoppedOn} ${clock(job.lastAttemptAt)} after ${count(job.attempts, "attempt")}`;
  return `${subjectAt(job.about, job.operator)} · ${jobKindWords(job.kind)} · ${stopped}${job.lastError === null ? "" : ` — "${job.lastError}"`}`;
}

/** THE JOBS PAGE'S BANNERS (stop 4 (b)): *Job retried — ⟨subject⟩ at ⟨operator⟩; the new attempt is queued.* and *Job retired — ⟨subject⟩ at ⟨operator⟩.* */
export const jobRetriedBanner = (subject: string): string => `${JOB_ACT_WORDS.retriedBanner} ${subject}; ${JOB_ACT_WORDS.newAttemptQueued}`;
export const jobRetiredBanner = (subject: string): string => `${JOB_ACT_WORDS.retiredBanner} ${subject}.`;

/** One job a person answers, said (addendum 3, B, E): what it is, on what where the row names it, its operator, and since when. */
interface OnePerson {
  /** Its id (chain chore 5): one stopped job's Retry and Retire are links by it. */
  jobId: string;
  kind: string;
  standing: "awaiting" | "stopped";
  since: Date;
  /** *a settlement of Recovery — asset 36* on the page's rows; nothing at level three, whose head names the subject. */
  on: string | null;
  /** Whose mediator decides a waiting case — null for an operator nobody holds. */
  operator: string | null;
}

/**
 * THE FIRST ROW'S WORDS (addendum 3, B; addendum 4, A1, B; chain chore 5,
 * stop 4 (c)) — the jobs stopped or waiting for a mediator: *nothing is
 * waiting on anyone*; one stopped, *an affirm on a settlement of Recovery —
 * asset 36, stopped on 26 Sep 2026 — **Retry** it, or **Retire** it*, the two
 * words links to its act pages (C-1); one waiting, *a mediate on a settlement
 * of Riverside Loan Notes at Halford Demo Ltd, waiting since ⟨day⟩ for Halford
 * Demo Ltd's mediator to decide the case on their Desk* — no *⟨N⟩ days ago*:
 * the date is there and the Last column carries the moment (A1); more, *⟨N⟩
 * waiting for a mediator, ⟨M⟩ stopped — each offers Retry or Retire on its
 * page — the oldest since ⟨day⟩ (⟨N⟩ days)*, the offer only where any is
 * stopped. Spans: a link is a span of its own.
 */
function needsPersonSays(counts: Pick<JobCounts, "awaiting" | "stopped">, one: OnePerson | null, now: Date): ConsoleSpan[] {
  const n = counts.awaiting + counts.stopped;
  if (n === 0) return [{ text: JOBS_WORDS.nothingWaiting }];
  const many = `${num(counts.awaiting)} ${JOBS_WORDS.waitingForAMediator}, ${num(counts.stopped)} ${JOBS_WORDS.stoppedLink}${counts.stopped > 0 ? ` — ${JOB_ACT_WORDS.eachOffers}` : ""}`;
  if (one === null) return [{ text: many }];
  if (n > 1) return [{ text: `${many} — the oldest ${JOBS_WORDS.since} ${day(one.since)} (${daysSince(one.since, now)})` }];
  const what = `${withArticle(jobKindWords(one.kind))}${one.on === null ? "" : ` on ${one.on}`}`;
  return one.standing === "stopped"
    ? [{ text: `${what}, stopped on ${day(one.since)} — ` }, ...offeredActs(one.jobId)]
    : [{ text: `${what}, waiting ${JOBS_WORDS.since} ${day(one.since)} ${mediatorClause(one.operator)}` }];
}

/**
 * THE JOBS THAT WILL NOT MOVE AGAIN, IN PARTS (chain chore 5, stop 3 (b)): *112 done, 1 retired* — each part only where
 * it is not zero; the done row's and level three's last part.
 */
function settledParts(counts: Pick<JobCounts, "done" | "retired" | "retried">): string {
  return [
    ...(counts.done > 0 ? [`${num(counts.done)} done`] : []),
    ...(counts.retired > 0 ? [`${num(counts.retired)} ${JOBS_WORDS.standings.retired}`] : []),
    ...(counts.retried > 0 ? [`${num(counts.retried)} ${JOBS_WORDS.standings.retried}`] : []),
  ].join(", ");
}

/**
 * THE SECOND ROW'S WORDS (addendum 3, B; addendum 4, A4, B): *nothing queued, running or failing*; *⟨Q⟩ queued, ⟨R⟩
 * running, ⟨F⟩ failing — the gateway is retrying, the next at ⟨clock⟩; if it keeps failing, open the subject for its
 * error*; once the retry is fifteen seconds overdue, *… — a retry was due at ⟨clock⟩ and the gateway has not picked it
 * up*, the row amber. AT LEVEL THREE (`atSubject`) the subject is open and its error printed beneath the failing step,
 * so the clause stops at the retry.
 */
function movingSays(
  counts: Pick<JobCounts, "queued" | "running" | "failing" | "nextRetryAt">,
  now: Date,
  atSubject = false,
): { says: string; overdue: boolean } {
  if (counts.queued + counts.running + counts.failing === 0) return { says: JOBS_WORDS.nothingMoving, overdue: false };
  const said = `${num(counts.queued)} queued, ${num(counts.running)} running, ${num(counts.failing)} failing`;
  const next = counts.failing > 0 ? counts.nextRetryAt : null;
  if (next === null) return { says: said, overdue: false };
  const clause = retryClause(next, now);
  const overdue = clause.tone === "amber";
  return { says: `${said} — ${clause.text}${overdue || atSubject ? "" : `; ${JOBS_WORDS.keepsFailing}`}`, overdue };
}

/** The third row's words, and level three's last clock (addendum 3, B): *on 29 subjects; the last on 2 Nov 2026 at 15:33 UTC*. */
const lastOn = (at: Date): string => `the last on ${day(at)} at ${hhmm(at)} UTC`;

/**
 * THE JOBS PAGE'S THREE ROWS (console chore 1, addendum 3, B) — in place of
 * the sentence, above the Show row, drawn by the home's card rows: *needs a
 * person* · the jobs stopped or waiting for a mediator, amber above zero;
 * *moving* · queued, running and failing, amber where a retry is overdue;
 * *done* · the jobs that will not move again — done, and since chain chore 5
 * retired and retried — *on ⟨S⟩ subjects; the last on ⟨day⟩ at ⟨clock⟩*, the
 * parts said first where any is not done: *112 done, 1 retired; on 29
 * subjects; …* (stop 3 (b)). THEY COUNT JOBS, so the three numbers and the
 * Show row's *every job* add up (1 + 0 + 112 = 113 on the founder's database)
 * — a decided yield is in none of the three. They describe the operator's
 * whole queue: the search narrows the list beneath them, never the rows.
 */
export function jobsRows(headline: JobsHeadline, now: Date): CardRow[] {
  const { counts, oldest } = headline;
  const person = counts.stopped + counts.awaiting;
  const moving = movingSays(counts, now);
  const settled = counts.done + counts.retired + counts.retried;
  const acted = counts.retired + counts.retried;
  const one =
    oldest === null
      ? null
      : {
          jobId: oldest.jobId,
          kind: oldest.kind,
          standing: oldest.standing,
          since: oldest.since,
          on: subjectOn(oldest.about, oldest.operator?.name ?? NOBODY),
          operator: oldest.operator?.name ?? null,
        };
  return [
    { label: JOBS_WORDS.rows.person, number: num(person), amber: person > 0, says: needsPersonSays(counts, one, now), link: null },
    { label: JOBS_WORDS.rows.moving, number: num(counts.queued + counts.running + counts.failing), amber: moving.overdue, says: moving.says, link: null },
    {
      label: JOBS_WORDS.rows.done,
      number: num(settled),
      amber: false,
      says:
        settled === 0 || (acted === 0 && counts.lastDoneAt === null)
          ? JOBS_WORDS.noneDone
          : `${acted === 0 ? "" : `${settledParts(counts)}; `}on ${count(counts.doneSubjects, "subject")}${counts.lastDoneAt === null ? "" : `; ${lastOn(counts.lastDoneAt)}`}`,
      link: null,
    },
  ];
}

/**
 * ONE SUBJECT'S SENTENCE (console chore 1, stop 2 (d); addendum 3, C, E;
 * addendum 4, B) — level three's first line, over the subject's own jobs, in
 * the three rows' words: *Settlement 87f8e8de… of Halford Demo Ltd — 6 jobs,
 * all done; the last on 2 Nov 2026 at 11:28 UTC.* — or, where any is not, what
 * is not: *… — 2 jobs; 1 needs a person: an affirm, stopped on 26 Sep 2026 —
 * **Retry** it, or **Retire** it; 1 done, the last on …*, the person's clause
 * amber, its two words links (chain chore 5, C-1). A retired or retried step is
 * said among the done (*1 done, 1 retired, the last on …*), never *all done*.
 */
export function subjectSentence(about: JobSubject, operator: { name: string } | null, counts: JobCounts, now: Date): ConsoleSpan[] {
  const head = `${subjectHeading(about, operator?.name ?? NOBODY)} — ${count(counts.jobs, "job")}`;
  // NOTHING OUTSTANDING IS *ALL DONE* — a `mediate` a person's decision answered reads with the done (the reading, F4).
  const outstanding = counts.queued + counts.running + counts.failing + counts.stopped + counts.awaiting;
  const acted = counts.retired + counts.retried;
  const last = counts.lastDoneAt ?? counts.lastAt;
  if (counts.jobs > 0 && outstanding === 0 && acted === 0 && last !== null) return [{ text: `${head}, all done; ${lastOn(last)}.`, tone: "plain" }];
  const spans: ConsoleSpan[] = [{ text: head, tone: "plain" }];
  const part = (said: readonly ConsoleSpan[], tone: LineTone) =>
    spans.push({ text: "; ", tone: "plain" }, ...said.map((span): ConsoleSpan => ("href" in span ? span : { text: span.text, tone })));
  const person = counts.stopped + counts.awaiting;
  if (person > 0) {
    const one =
      counts.oldest === null
        ? null
        : { jobId: counts.oldest.id, kind: counts.oldest.kind, standing: counts.oldest.standing, since: counts.oldest.since, on: null, operator: operator?.name ?? null };
    part([{ text: `${num(person)} ${person === 1 ? NEEDS_A_PERSON : NEEDS_A_PERSON.replace(/^needs/, "need")}: ` }, ...needsPersonSays(counts, one, now)], "amber");
  }
  if (counts.queued + counts.running + counts.failing > 0) {
    const moving = movingSays(counts, now, true);
    part([{ text: moving.says }], moving.overdue ? "amber" : "plain");
  }
  if (acted > 0) part([{ text: `${settledParts(counts)}${counts.lastDoneAt === null ? "" : `, ${lastOn(counts.lastDoneAt)}`}` }], "plain");
  else if (counts.done > 0 && counts.lastDoneAt !== null) part([{ text: `${num(counts.done)} done, ${lastOn(counts.lastDoneAt)}` }], "plain");
  spans.push({ text: ".", tone: "plain" });
  return spans;
}

/** A KIND IN WORDS (console chore 1, stop 3): `counter_update` → *counter update*; a word the table does not declare, as it is. */
export function jobKindWords(kind: string): string {
  return Object.hasOwn(JOBS_WORDS.kinds, kind) ? JOBS_WORDS.kinds[kind as ChainJobKind] : kind;
}

/**
 * AN OPERATOR'S JOBS CARD, ONE SENTENCE (console chore 1, stop 4; ruling 3.6;
 * the reading, F9): *68 jobs on 14 subjects, none open · the last at 2 Nov
 * 2026, 15:33:02 UTC* — *open* the Operators register's own count (queued,
 * running, failing); where a subject needs a person, said apart and amber:
 * *3 jobs on 2 subjects, none open · 1 stopped since 26 Sep 2026 · the last
 * at …*. The page draws *see the jobs* after it.
 */
export function operatorJobsLine(jobs: JobsHeadline): ToneLine[] {
  const { counts, oldest } = jobs;
  const open = counts.open === 0 ? OPERATOR_PAGE_WORDS.noneOpen : `${num(counts.open)} ${OPERATOR_PAGE_WORDS.open}`;
  const spans: ToneLine[] = [{ text: `${count(counts.jobs, "job")} on ${count(counts.subjects, "subject")}, ${open}`, tone: "plain" }];
  const person = [
    ...(counts.stoppedSubjects > 0 ? [`${num(counts.stoppedSubjects)} ${JOBS_WORDS.stoppedLink}`] : []),
    ...(counts.awaitingSubjects > 0 ? [`${num(counts.awaitingSubjects)} ${JOBS_WORDS.standings.awaiting}`] : []),
  ];
  if (person.length > 0) {
    spans.push({ text: " · ", tone: "plain" }, { text: `${person.join(", ")}${oldest === null ? "" : ` ${JOBS_WORDS.since} ${day(oldest.since)}`}`, tone: "amber" });
  }
  if (counts.lastAt !== null) spans.push({ text: ` · the last at ${clockSeconds(counts.lastAt)}`, tone: "plain" });
  return spans;
}

/** The jobs page's heading line where the jobs listed and the settlements they stand on differ: `3 jobs on 2 settlements`. */
export const jobsOnSettlements = (jobs: number, settlements: number): string => `${count(jobs, "job")} on ${count(settlements, "settlement")}`;

/** An asset's Tokenisation cell: the chain row's `burst_state` in the founder's words — *not started* where there is no row. */
export function tokenisationWords(burstState: string | null): string {
  if (burstState === null) return OPERATOR_PAGE_WORDS.notStarted;
  const words: Record<string, string> = OPERATOR_PAGE_WORDS.tokenisation;
  return Object.hasOwn(words, burstState) ? (words[burstState] as string) : burstState;
}

/** The platform card's last row: `⟨name⟩ · ⟨the by-line⟩ · ⟨the clock with seconds⟩`; none yet where there is none. */
export function lastCreatedWords(row: Pick<OperatorRow, "name" | "created" | "createdAt"> | null): string {
  if (row === null) return PLATFORM_WORDS.noneYet;
  return `${row.name} · ${createdBy(row.created)} · ${clockSeconds(row.createdAt)}`;
}

/** One gateway card, finished on the server: the instance and its rows. */
export interface GatewayCard {
  instance: string;
  rows: ToneRow[];
}

/**
 * THE GATEWAY'S CARD FOR ONE INSTANCE (R1b, stop 1; addendum 1, B): the
 * evidence page's own rows — read, not copied — and nothing above them: each
 * finding is amber in its own row, said once. The Desk's findings
 * (`serviceFindings`) stay the Desk's aside and its one line.
 */
export function gatewayCard(instance: GatewayInstance, now: Date): GatewayCard {
  return { instance: instance.instance, rows: [versionPairRow(instance), ...workerRows(instance, now)] };
}

/**
 * A CARD'S ROW, AS THE FOUNDER DREW THEM (R1b, stops 2 and 3): the label, the
 * number — tabular and bold, `—` where the row is not a count — and what it
 * says, muted; amber where a person is needed, the number with it; a link
 * after the words where the row has one. WHAT IT SAYS MAY CARRY ITS ACT INSIDE
 * IT (chain chore 5; addendum 1, F9): spans, a link among them — the jobs
 * page's first row's *Retry it, or Retire it*.
 */
export interface CardRow {
  label: string;
  number: string;
  amber: boolean;
  says: string | readonly ConsoleSpan[];
  link: { text: string; href: string } | null;
}

/** A card row with nothing amber and no link. */
const row = (label: string, number: string, says: string): CardRow => ({ label, number, amber: false, says, link: null });

/**
 * The soonest retry, from now: `next in 4 min 50 s`, or `next due now` once its clock has passed (addendum 1, H) —
 * or is less than a second away, which a duration in whole seconds would say as `next in 0 s` (the review).
 */
function nextRetryWords(next: Date, now: Date): string {
  return retryReached(next, now) ? "next due now" : `next in ${exactDuration(secondsSince(now, next))}`;
}

/**
 * THE QUEUE CARD'S SEVEN ROWS (R1b, stop 2; ruling 3; addendum 1, F, G, H;
 * console chore 1, addendum 3, A), as the founder drew them: queued, running,
 * failed — R1b's words, amber with its next retry where any is failing —
 * STOPPED beneath it, a row of its own: amber with the way to exactly their
 * list where any is, *nothing stopped* where none — awaiting a mediator (the
 * cases still with a person), the oldest queued's age and clock, and the
 * failures of the last 24 hours with the way to exactly their list.
 */
export function queueCard(queue: QueueAcross, now: Date): CardRow[] {
  const failing = queue.failed > 0;
  const stopped = queue.stopped > 0;
  return [
    row(QUEUE_WORDS.queued, num(queue.queued), QUEUE_WORDS.queuedSays),
    row(QUEUE_WORDS.running, num(queue.running), QUEUE_WORDS.runningSays),
    {
      label: QUEUE_WORDS.failed,
      number: num(queue.failed),
      amber: failing,
      says: failing && queue.nextRetryAt ? `${QUEUE_WORDS.failedSays} — ${nextRetryWords(queue.nextRetryAt, now)}` : QUEUE_WORDS.failedSays,
      link: null,
    },
    {
      label: QUEUE_WORDS.stopped,
      number: num(queue.stopped),
      amber: stopped,
      says: stopped ? QUEUE_WORDS.stoppedSays : QUEUE_WORDS.nothingStopped,
      // THE LIST IS THE NUMBER'S: the jobs page's stopped standing, the one predicate (`STOPPED`).
      link: stopped ? { text: QUEUE_WORDS.seeTheJobs, href: `${CONSOLE_PATHS.jobs}?view=jobs&state=stopped` } : null,
    },
    row(QUEUE_WORDS.awaiting, num(queue.awaitingMediator), QUEUE_WORDS.awaitingSays),
    row(
      QUEUE_WORDS.oldest,
      "—",
      queue.oldestQueuedAt === null
        ? QUEUE_WORDS.nothingQueued
        : `${exactDuration(secondsSince(queue.oldestQueuedAt, now))} ago, at ${clockSeconds(queue.oldestQueuedAt)}`,
    ),
    {
      ...row(QUEUE_WORDS.failures, num(queue.failuresLast24h), QUEUE_WORDS.failuresSays),
      // THE LIST IS THE NUMBER'S (addendum 1, G): the jobs page's fourth filter, the one predicate.
      link: queue.failuresLast24h > 0 ? { text: QUEUE_WORDS.seeTheJobs, href: `${CONSOLE_PATHS.jobs}?failures=24h` } : null,
    },
  ];
}

/**
 * THE PLATFORM CARD'S SIX ROWS (R1b, stop 3; addendum 1, I), as the founder
 * drew them — no *Seats* link: the seats' pages are R1c's (ruling 2).
 */
export function platformCard(home: ConsoleHome): CardRow[] {
  return [
    row(PLATFORM_WORDS.operators, num(home.operators), `${num(home.operatorsOnChain)} with something on chain`),
    row(PLATFORM_WORDS.assets, num(home.assets), `${num(home.onChain)} on chain`),
    row(PLATFORM_WORDS.marketplaces, num(home.marketplaces), ""),
    row(PLATFORM_WORDS.people, num(home.people), PLATFORM_WORDS.peopleSays),
    row(PLATFORM_WORDS.platformSeats, num(home.platformSeats), PLATFORM_WORDS.live),
    row(PLATFORM_WORDS.lastCreated, "—", lastCreatedWords(home.lastCreated)),
  ];
}
