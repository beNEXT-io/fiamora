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
 */
import type { GatewayInstance, QueueAcross } from "@/modules/chain";
import type { ConsoleHome, OperatorCreation, OperatorRefusalCode, OperatorRow } from "@/modules/platform";
import { ON_CHAIN_WORDS, type StackedCell, type ToneRow, clock, num, serviceFindings, versionPairRow, workerRows } from "@/app/o/_components/words";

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
} as const;

/** An operator's own page in the console — never its desk (P-4). */
export const consoleOperatorPath = (slug: string): string => `${CONSOLE_PATHS.operators}/${encodeURIComponent(slug)}`;

export const CONSOLE_WORDS = {
  /** The menu's one section, and its three words. */
  section: "Console",
  home: "Home",
  operators: "Operators",
  jobs: "Jobs",
  newOperator: "New operator",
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

/** THE QUEUE CARD (R1b, stop 2; ruling 3): each row's label and what it says, as the founder drew them. */
export const QUEUE_WORDS = {
  queued: "queued",
  queuedSays: "waiting for the gateway",
  running: "running",
  runningSays: "being processed now",
  failed: "failed",
  failedSays: "will be retried automatically",
  awaiting: "awaiting a mediator",
  awaitingSays: "the gateway stepped aside for a person's decision",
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
} as const;

/** AN OPERATOR'S OWN PAGE (R1b, stop 5): its key table, its four sections, its sentences. */
export const OPERATOR_PAGE_WORDS = {
  keys: { name: "name", slug: "slug", created: "created", owners: "owner", people: "people", openJobs: "open jobs" },
  assets: "Assets",
  marketplaces: "Marketplaces",
  people: "People",
  jobs: "Jobs",
  assetColumns: ["Asset", "Supply", "Currency", "On chain"],
  marketplaceColumns: ["Marketplace", "Slug"],
  peopleColumns: ["Person", "Membership", "Seats"],
  entityGap: "entity names arrive with the custody page",
  notTokenised: "not tokenised",
  noAssets: "No assets.",
  noMarketplaces: "No marketplaces.",
  noPeople: "No people.",
  noJobs: "No jobs.",
  noOperator: "No operator has that address.",
} as const;

/** THE JOBS PAGE (R1b, stop 6; addendum 1, G, N): its filters, its columns, a job's standing in words. */
export const JOBS_WORDS = {
  title: "Jobs",
  state: "State:",
  kind: "Kind:",
  operator: "Operator:",
  everyKind: "every kind",
  everyOperator: "every operator",
  filter: "Filter",
  standings: {
    all: "all",
    queued: "queued",
    running: "running",
    failed: "failed, a retry scheduled",
    awaiting: "awaiting a mediator",
    done: "done",
    decided: "stepped aside — decided",
  },
  failures24h: "failures, last 24 h",
  columns: ["Operator", "Kind", "Reference", "State", "Attempts", "Last attempt", "Next attempt", "Error", "Created"],
  none: "No jobs.",
  earlier: "earlier",
  later: "later",
} as const;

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
  // The review pass (R1a): a form posted twice meets its own first post here, so the sentence points at the list
  // rather than saying nothing was created — the first post may have created it.
  operator_slug_taken: "That slug is taken — the Operators page shows who holds it; nothing new was created.",
  operator_email_invalid: "The owner's address is not an e-mail address; nothing was created.",
  operator_note_too_long: "The note is at most 200 characters; nothing was created.",
  // One transaction (R-1): a failure wrote nothing, so the sentence may say so.
  operator_failed: "The operator was not created — nothing was written; try again.",
} as const satisfies Record<`operator_${OperatorRefusalCode}` | "operator_failed", string>;
export type ConsoleMessage = keyof typeof CONSOLE_MESSAGES;

/** A `?msg=` the form page knows, or nothing — an own key, never one off the prototype. */
export function consoleMessageOf(value: string | string[] | undefined): ConsoleMessage | null {
  return typeof value === "string" && Object.hasOwn(CONSOLE_MESSAGES, value) ? (value as ConsoleMessage) : null;
}

const STUB = (what: string): never => {
  throw new Error(`R1b, COMMIT 0: ${what}`);
};

/** The Operators register's banner after a create (R1b, stop 7). */
export function operatorCreatedBanner(name: string, ownerEmail: string): string {
  void name;
  void ownerEmail;
  return STUB("operatorCreatedBanner is commit 2's");
}

/** A person as the console names them: the display name, else the address. */
export function personWords(person: { name: string | null; email: string }): string {
  return person.name ?? person.email;
}

/** THE CREATED BY-LINE (R1b, stop 4; addendum 1, K): four forms, by the event's payload. */
export function createdBy(created: OperatorCreation): string {
  void created;
  return STUB("createdBy is commit 2's");
}

/** The by-line as the CSV writes it (addendum 1, M): the address, never the display name. */
export function createdByForFile(created: OperatorCreation): string {
  void created;
  return STUB("createdByForFile is commit 2's");
}

/** The register's Created cell: the clock, then who beneath it — or *before the console* alone. */
export function createdCell(row: Pick<OperatorRow, "created" | "createdAt">): StackedCell {
  void row;
  return STUB("createdCell is commit 2's");
}

/** The platform card's last row: `⟨name⟩ · ⟨the by-line⟩ · ⟨the clock with seconds⟩`. */
export function lastCreatedWords(row: Pick<OperatorRow, "name" | "created" | "createdAt"> | null): string {
  void row;
  return STUB("lastCreatedWords is commit 1's");
}

/** The R1a Made cell — the register's Created cell replaces it at commit 2. */
export function madeCell(row: Pick<OperatorRow, "madeBy" | "madeAt">): string {
  if (row.madeBy === null || row.madeAt === null) return CREATED_WORDS.beforeConsole;
  return `made by ${personWords(row.madeBy)} · ${clock(row.madeAt)}`;
}

/** The R1a Assets cell — the register's two columns replace it at commit 2. */
export function assetsCell(row: Pick<OperatorRow, "assets" | "onChain">): string {
  return row.onChain > 0 ? `${num(row.assets)} · ${num(row.onChain)} on chain` : num(row.assets);
}

/** One gateway card, finished on the server: the instance and its rows. */
export interface GatewayCard {
  instance: string;
  /** R1b, COMMIT 0: the R1a findings list, drawn above the rows until commit 1 takes it away (addendum 1, B). */
  findings: string[];
  rows: ToneRow[];
}

/** THE GATEWAY'S CARD FOR ONE INSTANCE: the evidence page's own rows — read, not copied. */
export function gatewayCard(instance: GatewayInstance, now: Date): GatewayCard {
  // R1b, COMMIT 0: the R1a card — its findings above its rows.
  return { instance: instance.instance, findings: serviceFindings(instance, now), rows: [versionPairRow(instance), ...workerRows(instance, now)] };
}

/**
 * A CARD'S ROW, AS THE FOUNDER DREW THEM (R1b, stops 2 and 3): the label, the
 * number — tabular and bold, `—` where the row is not a count — and what it
 * says, muted; amber where a person is needed, the number with it; a link
 * after the words where the row has one.
 */
export interface CardRow {
  label: string;
  number: string;
  amber: boolean;
  says: string;
  link: { text: string; href: string } | null;
}

/** THE QUEUE CARD'S SIX ROWS (R1b, stop 2; addendum 1, G, H). */
export function queueCard(queue: QueueAcross, now: Date): CardRow[] {
  void queue;
  void now;
  return STUB("queueCard is commit 1's");
}

/** THE PLATFORM CARD'S SIX ROWS (R1b, stop 3; addendum 1, I). */
export function platformCard(home: ConsoleHome): CardRow[] {
  void home;
  return STUB("platformCard is commit 1's");
}
