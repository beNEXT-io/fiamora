/**
 * THE CONSOLE (SPEC-0005 R1a; the order's stop 4; addendum 1, C, J, K): the
 * platform's reads, admitted by the seat, never a tenant's — and the one act
 * the platform takes on an operator, making it.
 *
 * EVERY READ HERE RUNS UNDER `withUser` ALONE AND BINDS NO TENANT. Binding one
 * would make it a desk. A person who holds a live platform seat reads every
 * operator through 0065's console policies, each asking the one predicate
 * (`platform_seat_held()`); anyone else reads nothing — and is refused first,
 * here, in the one sentence, because a console that answered an empty list
 * would be a page that says nothing is there. What is the chain's is the
 * seam's to answer (`onChainByTenant`, `queueByTenant`, `serviceObservations`,
 * `queueAcrossOperators`); who made an operator is the ledger's
 * (`tenantCreations`). `platform` reads neither module's tables (rule 5).
 *
 * THE ONE WRITE IS `createOperator`, IN ONE TRANSACTION under the new
 * operator's own tenant — provisioning's bootstrap shape (SPEC-0001): the id
 * made first, the context set to it, the inserts inside — with its
 * `TenantCreated` written INSIDE that transaction through the ledger's
 * transaction-taking writer (`recordEventIn`). The register's R-1 is that gap
 * closed: the operator and the record of who made it land together or not at
 * all. It never touches another tenant, and it never reaches for the
 * migration role. Since 0066 the transaction names its DOOR as well
 * (`withTenantMade`): the database makes a tenant for the app only through a
 * platform seat acting or an operator invitation being redeemed (P-3).
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenantMade, withUser } from "@/db";
import { assets, legalEntities, marketplaces, memberships, operatorInvitations, platformSeats, seats, tenants, users } from "@/db/schema";
import { ChainSeam, JobActDoorRefusal } from "@/modules/chain";
import type { ChainHalfRead, GatewayInstance, JobCounts, JobRead, JobsFilter, QueueAcross } from "@/modules/chain";
import { type TenantCreation, recordEventIn, tenantCreations } from "@/modules/ledger";
import { REASON_FLOOR, RESERVED_SLUGS, SLUG_PATTERN, isUniqueViolation } from "./shared";

/** The console's one refusal: one sentence, the same status, whoever asks (the desk's `NO_SEAT_HERE` shape). */
export const NO_PLATFORM_SEAT = "You hold no platform seat.";

/**
 * Thrown when the person holds no live platform seat. Nothing about why — an
 * owner, a revoked seat and a stranger read the same sentence, as the desk's
 * one refusal does for a slug that is somebody else's or nobody's.
 */
export class ConsoleRefusal extends Error {
  readonly name = "ConsoleRefusal";
  constructor() {
    super(NO_PLATFORM_SEAT);
  }
}

/** Why `createOperator` made nothing — each a key the form page says a sentence for (`operator_<code>`). */
export const OPERATOR_REFUSALS = ["name_required", "slug_invalid", "slug_reserved", "slug_taken", "slug_invited", "email_invalid", "note_too_long"] as const;
export type OperatorRefusalCode = (typeof OPERATOR_REFUSALS)[number];

/** A refusal by name: nothing was written. */
export class OperatorRefusal extends Error {
  readonly name = "OperatorRefusal";
  readonly code: OperatorRefusalCode;
  constructor(code: OperatorRefusalCode) {
    super(`the operator was not created: ${code}`);
    this.code = code;
  }
}

/** A person's live platform seat. */
export interface ConsoleSeat {
  seatId: string;
  userId: string;
  grantedAt: Date;
}

/** A person as the console names them: their display name, else their address. */
export interface ConsolePerson {
  name: string | null;
  email: string;
}

/**
 * WHO CREATED AN OPERATOR, BY ITS `TenantCreated` (SPEC-0005 R1b, stop 4;
 * addendum 1, K) — told by the event's PAYLOAD, not by who owns it now: the
 * console's carries the slug, the owner's address and the note
 * (`createOperator`); sign-in's provisioning carried the name alone. A
 * sign-in's author is still an owner, or no longer one. No event: before the
 * console. `by` is null where the actor is in no `users` row.
 */
export type OperatorCreation =
  | { kind: "console"; by: ConsolePerson | null }
  /** R1c: made through an operator invitation — `by` the platform person who issued it. */
  | { kind: "invitation"; by: ConsolePerson | null }
  | { kind: "sign-in"; by: ConsolePerson | null; byOwner: boolean }
  | { kind: "none" };

/** One operator, as the console's Operators page reads it. */
export interface OperatorRow {
  tenantId: string;
  name: string;
  slug: string;
  createdAt: Date;
  /** The owner memberships' people, oldest first. */
  owners: ConsolePerson[];
  /** Who created it, from its `TenantCreated` and its payload (R1b, stop 4) — *before the console* where none exists. */
  created: OperatorCreation;
  assets: number;
  /** Of them, on chain — the settle interlock's predicate, the seam's to answer. */
  onChain: number;
  marketplaces: number;
  /** Distinct people with a membership or a live seat there. */
  people: number;
  /** Queued, running, and failed with a retry scheduled. */
  openJobs: number;
}

/**
 * What the console's home counts, in the request that draws it — the platform
 * card's six rows (R1b, stop 3; addendum 1, I): every figure the Operators
 * page reads, summed; the people distinct across operators, never a sum.
 */
export interface ConsoleHome {
  operators: number;
  /** Operators with at least one asset on chain. */
  operatorsOnChain: number;
  assets: number;
  /** Of them, on chain — the settle interlock's predicate. */
  onChain: number;
  marketplaces: number;
  /** Distinct people holding a membership or a live seat at any operator. */
  people: number;
  platformSeats: number;
  /** The newest operator by its own clock, or null where there is none. */
  lastCreated: OperatorRow | null;
}

/**
 * A JOB'S SUBJECT, NAMED (SPEC-0005 R1c, stop 1 (a); the reading, F6;
 * console chore 1, addendum 3, D): an asset by its name — a `tokenize`'s; a
 * settlement — every kind that serves one, `settle` once the worker made it —
 * by the name of the asset it names (0067), null where the console could not
 * read one; a `settle`'s order before then; a `provision_investor_account`'s
 * participation, which stays its first eight (the console does not read an
 * investor's records). The id is the seam's `subject`, the jobs page's
 * `?subject=`.
 */
export type JobSubject =
  | { kind: "asset"; id: string; name: string | null }
  | { kind: "settlement"; id: string; assetName: string | null }
  | { kind: "order"; id: string }
  | { kind: "participation"; id: string };

/**
 * A job as the console's pages draw it: the seam's row, its subject named — and, where a platform seat retried or
 * retired it (chain chore 5), the person who acted, named as the seats page names them.
 */
export type ConsoleJob = JobRead & { about: JobSubject; actor?: ConsolePerson | null };

/** An operator's own page (R1b, stop 5): its row, its assets with their chain halves, marketplaces, people and jobs. */
export interface OperatorPage {
  row: OperatorRow;
  /** Each asset by name, its issuer's name (R1c: 0066's console read on `legal_entities`), its supply and denomination, its chain half. */
  assets: { id: string; name: string; issuer: string | null; totalSupply: bigint; currency: string; chain: ChainHalfRead | null }[];
  marketplaces: { id: string; name: string; slug: string }[];
  /** Each person once — their membership's role where they hold one, and every live seat by asset and role. */
  people: { userId: string; person: ConsolePerson; membership: "owner" | "admin" | "member" | null; seats: { assetName: string; role: "issuer" | "mediator" | "auditor" }[] }[];
  /**
   * ITS JOBS, SUMMED (console chore 1, stop 4; ruling 3.6): the counts over its jobs and the oldest a person has to
   * answer, named — the Jobs card's one sentence and the *open jobs* key's number, one read (the reading, F9). The
   * jobs themselves are the jobs page's, filtered to it.
   */
  jobs: JobsHeadline;
}

/**
 * TWENTY-FIVE ROWS A PAGE BY DEFAULT (console chore 1, ruling 3.7) — the jobs
 * page's cut, in SQL. The page offers 25, 50 and 100 (`REGISTER_SIZES`, the
 * app's) and hands this module its choice; the module holds what it is handed
 * to a BOUND — a whole number from 1 to `CONSOLE_PAGE_MAX` — and never keeps a
 * second copy of the list (the reading's rule 9 note; addendum 1, J).
 */
export const CONSOLE_PAGE_SIZE = 25;
/** The most a console read cuts at once. */
export const CONSOLE_PAGE_MAX = 100;

/** A page size as this module takes it: the one asked for where it is a whole number within the bound, else the default. */
export function consolePageSize(size: number | undefined): number {
  return size !== undefined && Number.isInteger(size) && size >= 1 && size <= CONSOLE_PAGE_MAX ? size : CONSOLE_PAGE_SIZE;
}

/**
 * What the jobs page asks for (R1b, stop 6; addendum 1, G, N; R1c; console chore 1): a standing, a kind, an operator by
 * slug, the 24 hours' failures, a subject, a search, a page and its size.
 */
export interface JobsQuery {
  standing?: JobsFilter["standing"];
  kind?: string;
  operatorSlug?: string;
  failures24h?: boolean;
  /** A subject's id, as the Subject column links it (R1c). */
  subject?: string;
  /** THE SUBJECT SEARCH (addendum 1, D): a subject's id from its start, whatever its case, or part of an asset's name. */
  q?: string;
  page: number;
  /** Rows a page — 25, 50 or 100 as the page offers them; anything outside the bound the default (`consolePageSize`). */
  size?: number;
  /** First to last, oldest first — one subject's own jobs as a story (console chore 1, stop 2 (d)); else newest first. */
  firstToLast?: boolean;
}

/**
 * THE JOBS PAGE'S SENTENCE, ITS FACTS (console chore 1, stop 1 (c), 2 (a)): the
 * counts over the operator the address names — or every operator — and the
 * oldest subject a person has to answer, named: what it is, whose it is, how it
 * stands and since when.
 */
export interface JobsHeadline {
  counts: JobCounts;
  /**
   * Its KIND too (addendum 3, B): the first row's one-job forms say it — *an affirm on a settlement of …*. And its JOB'S
   * ID (chain chore 5): one stopped job's Retry and Retire are links by it (C-1).
   */
  oldest: { jobId: string; about: JobSubject; operator: { name: string; slug: string } | null; kind: string; standing: "awaiting" | "stopped"; since: Date } | null;
}

/** One subject as the subjects view draws it (console chore 1, stop 2 (c)): what it is, named; its operator; its steps first to last. */
export interface ConsoleSubject {
  tenantId: string;
  subject: string;
  about: JobSubject;
  operator: { name: string; slug: string } | null;
  steps: readonly JobRead[];
}

/** The subjects view's read (console chore 1, stop 1 (b)): a page of subjects, how many the view lists, the sentence's facts. */
export interface ConsoleSubjects {
  rows: ConsoleSubject[];
  /** The subjects the view lists in all — the attention set, or every one — under the search. */
  total: number;
  page: number;
  pageSize: number;
  operators: { name: string; slug: string }[];
  headline: JobsHeadline;
  /** The *Show* row's numbers: over the operator and the search. */
  shown: JobCounts;
}

/** One job with its operator named — null where the operator's row is gone — and its subject. */
export type ConsoleJobRow = ConsoleJob & { operator: { name: string; slug: string } | null };

/** The jobs page's read: its page of rows, how many matched, the page it is and its size, and every operator for the filter. */
export interface ConsoleJobs {
  rows: ConsoleJobRow[];
  total: number;
  /** How many distinct subjects the matched jobs are about — under *awaiting a mediator*, settlements (R1c, stop 1 (d)). */
  subjects: number;
  page: number;
  /** The cut the read made — the size asked for, held to the bound — said by the read, so the page's arithmetic never retypes it (rule 9). */
  pageSize: number;
  operators: { name: string; slug: string }[];
  /** The sentence's facts: over the operator alone (console chore 1, stop 2 (a)). */
  headline: JobsHeadline;
  /** The *Show* row's numbers: over the operator and the search — what each view's own link lists. */
  shown: JobCounts;
  /** The standing links' numbers: over everything the address carries but the standing itself (the reading, F6). */
  filtered: JobCounts;
}

/** The gateway as the home draws it: each continuous worker's report, and the queue across every operator. */
export interface ConsoleGateway {
  instances: GatewayInstance[];
  queue: QueueAcross;
}

/** What `createOperator` made. */
export interface OperatorMade {
  tenantId: string;
  name: string;
  slug: string;
  ownerUserId: string;
  ownerEmail: string;
  /** Whether the owner's user row was made here, or found by address. */
  ownerCreated: boolean;
}

const person = z.string().uuid();

/**
 * THE PERSON'S LIVE PLATFORM SEAT, or `ConsoleRefusal` — read under their own
 * context through 0065's self-read, which admits their rows and no one else's;
 * a revoked seat is not a seat (the filter here, as `listStanding`'s on seats).
 */
export async function resolveConsole(userId: string): Promise<ConsoleSeat> {
  const parsed = person.safeParse(userId);
  if (!parsed.success) throw new ConsoleRefusal();
  const [seat] = await withUser(parsed.data, (tx) =>
    tx
      .select({ seatId: platformSeats.id, userId: platformSeats.userId, grantedAt: platformSeats.grantedAt })
      .from(platformSeats)
      .where(and(eq(platformSeats.userId, parsed.data), isNull(platformSeats.revokedAt)))
      .limit(1),
  );
  if (!seat) throw new ConsoleRefusal();
  return seat;
}

/**
 * THE HOME'S PLATFORM CARD (R1b, stop 3; addendum 1, I): every figure the
 * Operators register reads, summed in the request that draws it — nothing
 * stored twice. The operators with something on chain; the assets and of them
 * on chain; the marketplaces; the PEOPLE DISTINCT across operators — a person
 * at two operators is one, never a sum of the rows; the live platform seats;
 * the newest operator by its own clock.
 */
export async function readConsoleHome(viewerUserId: string): Promise<ConsoleHome> {
  const { userId } = await resolveConsole(viewerUserId);
  const [{ rows, people }, live] = await Promise.all([
    operatorsRead(userId),
    withUser(userId, (tx) => tx.select({ n: sql<number>`count(*)::int` }).from(platformSeats).where(isNull(platformSeats.revokedAt))),
  ]);
  const sum = (pick: (row: OperatorRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return {
    operators: rows.length,
    operatorsOnChain: rows.filter((row) => row.onChain > 0).length,
    assets: sum((row) => row.assets),
    onChain: sum((row) => row.onChain),
    marketplaces: sum((row) => row.marketplaces),
    people,
    platformSeats: live[0]?.n ?? 0,
    lastCreated: rows.at(-1) ?? null,
  };
}

/** The order a person's membership reads in, a seat-only person after every member. */
const MEMBERSHIP_ORDER = ["owner", "admin", "member"] as const;

/**
 * AN OPERATOR'S OWN PAGE, by its slug (R1b, stop 5; addendum 1, I) — or null
 * where no operator has it, a slug that is not one included. Read-only: the
 * console reads an operator, it never enters one (P-4). The row is the
 * register's own; then the operator's assets — name, supply, denomination —
 * with their chain halves from the seam (`chainHalvesOf`, never `platform`
 * reading `chain_assets`, rule 5); its marketplaces; its people, each once,
 * with their membership's role and every LIVE seat by asset and role; its
 * jobs SUMMED (console chore 1, stop 4) — the counts and the oldest a person
 * has to answer, the seam's to count. Every read under `withUser`
 * alone through 0065's and 0066's policies. THE ISSUER (R1c, stop 1 (c)):
 * each asset's legal entity's name, through 0066's console read on
 * `legal_entities` — the founder's column at R1b's walk.
 */
export async function readOperator(viewerUserId: string, slug: string): Promise<OperatorPage | null> {
  const { userId } = await resolveConsole(viewerUserId);
  if (!SLUG_PATTERN.test(slug)) return null;
  const row = (await operatorsRead(userId)).rows.find((candidate) => candidate.slug === slug);
  if (!row) return null;
  const seam = new ChainSeam();
  const [detail, halves, jobs] = await Promise.all([
    withUser(userId, async (tx) => ({
      assets: await tx
        .select({ id: assets.id, name: assets.name, issuer: legalEntities.legalName, totalSupply: assets.totalSupply, currency: assets.denominationCurrency })
        .from(assets)
        // The composite key the asset carries (ADR-0015): an entity of its own tenant. A left join, so an asset whose
        // entity the read could not see would still be listed — with no issuer — rather than vanish.
        .leftJoin(legalEntities, and(eq(legalEntities.tenantId, assets.tenantId), eq(legalEntities.id, assets.legalEntityId)))
        .where(eq(assets.tenantId, row.tenantId))
        .orderBy(asc(assets.name), asc(assets.id)),
      marketplaces: await tx
        .select({ id: marketplaces.id, name: marketplaces.name, slug: marketplaces.slug })
        .from(marketplaces)
        .where(eq(marketplaces.tenantId, row.tenantId))
        .orderBy(asc(marketplaces.name), asc(marketplaces.id)),
      memberships: await tx.select({ userId: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.tenantId, row.tenantId)),
      seats: await tx
        .select({ userId: seats.userId, assetId: seats.assetId, role: seats.role })
        .from(seats)
        .where(and(eq(seats.tenantId, row.tenantId), isNull(seats.revokedAt))),
    })),
    seam.chainHalvesOf(userId, row.tenantId),
    headlineOf(userId, seam, { tenantId: row.tenantId }, new Map([[row.tenantId, { name: row.name, slug: row.slug }]])),
  ]);

  const ids = [...new Set([...detail.memberships, ...detail.seats].map((entry) => entry.userId))];
  const found =
    ids.length === 0
      ? []
      : await withUser(userId, (tx) => tx.select({ id: users.id, name: users.displayName, email: users.email }).from(users).where(inArray(users.id, ids)));
  const assetName = new Map(detail.assets.map((asset) => [asset.id, asset.name] as const));
  const people = found
    .map((person) => {
      const membership = detail.memberships.find((entry) => entry.userId === person.id)?.role ?? null;
      const held = detail.seats
        .filter((seat) => seat.userId === person.id)
        .map((seat) => ({ assetName: assetName.get(seat.assetId) ?? "", role: seat.role }))
        .sort((a, b) => (a.assetName < b.assetName ? -1 : a.assetName > b.assetName ? 1 : a.role < b.role ? -1 : 1));
      return { userId: person.id, person: { name: person.name, email: person.email }, membership, seats: held };
    })
    .sort((a, b) => {
      const rank = (m: string | null) => (m === null ? MEMBERSHIP_ORDER.length : MEMBERSHIP_ORDER.indexOf(m as (typeof MEMBERSHIP_ORDER)[number]));
      const byRank = rank(a.membership) - rank(b.membership);
      if (byRank !== 0) return byRank;
      const [x, y] = [(a.person.name ?? a.person.email).toLowerCase(), (b.person.name ?? b.person.email).toLowerCase()];
      return x < y ? -1 : x > y ? 1 : 0;
    });

  return {
    row,
    assets: detail.assets.map((asset) => ({ ...asset, chain: halves.get(asset.id) ?? null })),
    marketplaces: detail.marketplaces,
    people,
    jobs,
  };
}

/**
 * EACH JOB'S SUBJECT, NAMED (R1c, stop 1 (a); console chore 1, addendum 3,
 * D): the seam says what a job is about by id, and which domain asset its
 * settlement names; this says what that id is — by the job's kind and whether
 * it names a settlement — and names a `tokenize`'s asset and a settlement's,
 * one read under `withUser` through 0065's console read on `assets`.
 * `platform` reads its own table; the chain's stay the seam's (rule 5).
 */
/** What names a subject: the settlement a job serves, its kind, its subject's id, and the asset its settlement names. */
type SubjectKey = Pick<JobRead, "settlementId" | "kind" | "subject" | "settlementAssetId">;

async function withSubjects<J extends SubjectKey>(userId: string, jobs: readonly J[]): Promise<(J & { about: JobSubject })[]> {
  const assetIds = [
    ...new Set(
      jobs.flatMap((job) => [
        ...(job.settlementId === null && job.kind === "tokenize" ? [job.subject] : []),
        ...(job.settlementAssetId === null ? [] : [job.settlementAssetId]),
      ]),
    ),
  ].filter((id) => person.safeParse(id).success);
  const named =
    assetIds.length === 0
      ? new Map<string, string>()
      : new Map(
          (await withUser(userId, (tx) => tx.select({ id: assets.id, name: assets.name }).from(assets).where(inArray(assets.id, assetIds)))).map(
            (asset) => [asset.id, asset.name] as const,
          ),
        );
  return jobs.map((job) => ({ ...job, about: subjectOf(job, named) }));
}

function subjectOf(job: SubjectKey, assetNames: ReadonlyMap<string, string>): JobSubject {
  // A SETTLEMENT BY THE ASSET IT NAMES (addendum 3, D) — its own column's, through the seam; null where none was read.
  const settlement = (id: string): JobSubject => ({
    kind: "settlement",
    id,
    assetName: job.settlementAssetId === null ? null : (assetNames.get(job.settlementAssetId) ?? null),
  });
  if (job.settlementId !== null) return settlement(job.settlementId);
  switch (job.kind) {
    case "tokenize":
      return { kind: "asset", id: job.subject, name: assetNames.get(job.subject) ?? null };
    case "settle":
      return { kind: "order", id: job.subject };
    case "provision_investor_account":
      return { kind: "participation", id: job.subject };
    default:
      // Every other kind keys on its settlement (`<settlement>` or `<settlement>:<…>`), and fills the column besides.
      return settlement(job.subject);
  }
}

/**
 * EACH ACT'S PERSON, NAMED (chain chore 5): the seam carries who acted on a job by id; this reads `users`, `platform`'s
 * own, under `withUser` — the address and the display name, as the seats page names a seat's people.
 */
async function withActors<J extends Pick<JobRead, "act">>(userId: string, jobs: readonly J[]): Promise<(J & { actor: ConsolePerson | null })[]> {
  const ids = [...new Set(jobs.flatMap((job) => (job.act === null ? [] : [job.act.byUserId])))];
  const people =
    ids.length === 0
      ? new Map<string, ConsolePerson>()
      : new Map(
          (await withUser(userId, (tx) => tx.select({ id: users.id, name: users.displayName, email: users.email }).from(users).where(inArray(users.id, ids)))).map(
            (found) => [found.id, { name: found.name, email: found.email }] as const,
          ),
        );
  return jobs.map((job) => ({ ...job, actor: job.act === null ? null : (people.get(job.act.byUserId) ?? { name: null, email: "—" }) }));
}

/** No jobs at all — the counts of an operator nobody holds, whose list is empty rather than every operator's. */
const NO_JOBS: JobCounts = {
  jobs: 0,
  queued: 0,
  running: 0,
  failing: 0,
  stopped: 0,
  awaiting: 0,
  retired: 0,
  retried: 0,
  done: 0,
  open: 0,
  failures24h: 0,
  subjects: 0,
  attentionSubjects: 0,
  awaitingSubjects: 0,
  stoppedSubjects: 0,
  personSubjects: 0,
  doneSubjects: 0,
  lastAt: null,
  lastDoneAt: null,
  nextRetryAt: null,
  oldest: null,
};

/** Where the jobs page reads: every operator, named; the one the address names (null where nobody holds it); the search. */
interface JobsScope {
  offered: { name: string; slug: string }[];
  named: Map<string, { name: string; slug: string }>;
  tenantId: string | null | undefined;
  search: { text: string; assetIds: string[] } | undefined;
}

/**
 * THE JOBS PAGE'S SCOPE (R1b, stop 6; console chore 1, addendum 1, D): every
 * operator for the filter; the one the address names — an operator nobody
 * holds matches nothing, never every job; and the search, its assets found by
 * NAME here, in `platform`'s own table under 0065's console read, so the seam
 * matches them by id and never reads `assets` (rule 5). The text at most two
 * hundred characters; `strpos`, so a `%` in it is a character, never a pattern.
 */
async function jobsScope(userId: string, operatorSlug: string | undefined, q: string | undefined): Promise<JobsScope> {
  return withUser(userId, async (tx) => {
    const operators = await tx.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants).orderBy(asc(tenants.name), asc(tenants.slug));
    const tenantId = operatorSlug === undefined ? undefined : (operators.find((operator) => operator.slug === operatorSlug)?.id ?? null);
    const text = (q ?? "").trim().slice(0, 200);
    const search =
      text === "" || tenantId === null
        ? undefined
        : {
            text,
            assetIds: (
              await tx
                .select({ id: assets.id })
                .from(assets)
                .where(and(sql`strpos(lower(${assets.name}), lower(${text})) > 0`, tenantId === undefined ? undefined : eq(assets.tenantId, tenantId)))
            ).map((row) => row.id),
          };
    return {
      offered: operators.map(({ name, slug }) => ({ name, slug })),
      named: new Map(operators.map((operator) => [operator.id, { name: operator.name, slug: operator.slug }] as const)),
      tenantId,
      search,
    };
  });
}

/** The sentence's facts (console chore 1, stop 1 (c)): the counts over the operator alone, and the oldest a person has to answer, named. */
async function headlineOf(userId: string, seam: ChainSeam, tenant: { tenantId?: string }, named: JobsScope["named"]): Promise<JobsHeadline> {
  const counts = await seam.jobCountsAcrossOperators(userId, tenant);
  if (counts.oldest === null) return { counts, oldest: null };
  const [oldest] = await withSubjects(userId, [counts.oldest]);
  return {
    counts,
    oldest: {
      jobId: counts.oldest.id,
      about: oldest!.about,
      operator: named.get(counts.oldest.tenantId) ?? null,
      kind: counts.oldest.kind,
      standing: counts.oldest.standing,
      since: counts.oldest.since,
    },
  };
}

/**
 * THE JOBS PAGE'S READ (R1b, stop 6; addendum 1, G, N; console chore 1): every
 * operator's jobs, newest first, twenty-five a page by default, filtered by
 * standing, kind, operator, the 24 hours' failures, a subject or the search —
 * the seam's rows (`chain_jobs` is the chain module's table), the operators
 * named here; and beside the page, the counts the sentence, the *Show* row and
 * the standing links say, each over its own scope. An operator nobody holds
 * matches nothing, never every job; a page past the last is the last.
 */
export async function listJobs(viewerUserId: string, query: JobsQuery): Promise<ConsoleJobs> {
  const { userId } = await resolveConsole(viewerUserId);
  const size = consolePageSize(query.size);
  const scope = await jobsScope(userId, query.operatorSlug, query.q);
  if (scope.tenantId === null) {
    return { rows: [], total: 0, subjects: 0, page: 1, pageSize: size, operators: scope.offered, headline: { counts: NO_JOBS, oldest: null }, shown: NO_JOBS, filtered: NO_JOBS };
  }
  const tenant = scope.tenantId === undefined ? {} : { tenantId: scope.tenantId };
  const searched = scope.search === undefined ? {} : { search: scope.search };
  const narrowed = { ...(query.kind ? { kind: query.kind } : {}), ...(query.subject !== undefined ? { subject: query.subject } : {}) };
  const filter: JobsFilter = {
    ...(query.standing ? { standing: query.standing } : {}),
    ...tenant,
    ...(query.failures24h ? { failures24h: true } : {}),
    ...searched,
    ...narrowed,
  };
  const seam = new ChainSeam();
  const read = async (page: number) =>
    seam.jobsAcrossOperators(userId, filter, { limit: size, offset: (page - 1) * size, ...(query.firstToLast ? { oldestFirst: true } : {}) });
  let page = Math.max(1, query.page);
  let jobs = await read(page);
  const last = Math.max(1, Math.ceil(jobs.total / size));
  if (page > last) {
    page = last;
    jobs = await read(page);
  }
  const headline = await headlineOf(userId, seam, tenant, scope.named);
  const shown = scope.search === undefined ? headline.counts : await seam.jobCountsAcrossOperators(userId, { ...tenant, ...searched });
  const filtered = Object.keys(narrowed).length === 0 ? shown : await seam.jobCountsAcrossOperators(userId, { ...tenant, ...searched, ...narrowed });
  return {
    rows: (await withActors(userId, await withSubjects(userId, jobs.rows))).map((job) => ({ ...job, operator: scope.named.get(job.tenantId) ?? null })),
    total: jobs.total,
    subjects: jobs.subjects,
    page,
    pageSize: size,
    operators: scope.offered,
    headline,
    shown,
    filtered,
  };
}

/**
 * THE SUBJECTS VIEW'S READ (console chore 1, stop 1 (b), 2 (c)): a page of
 * the subjects every operator's jobs — or one operator's — stand on, the
 * attention set alone where `attention` asks for it, each with its steps first
 * to last and named as the Subject column names it; the worst first, then the
 * last clock. How many the view lists is the counts' own number, so the cut
 * line and the *Show* row are one count; a page past the last is the last.
 */
export async function listJobSubjects(
  viewerUserId: string,
  query: { operatorSlug?: string; q?: string; attention: boolean; page: number; size?: number },
): Promise<ConsoleSubjects> {
  const { userId } = await resolveConsole(viewerUserId);
  const size = consolePageSize(query.size);
  const scope = await jobsScope(userId, query.operatorSlug, query.q);
  if (scope.tenantId === null) {
    return { rows: [], total: 0, page: 1, pageSize: size, operators: scope.offered, headline: { counts: NO_JOBS, oldest: null }, shown: NO_JOBS };
  }
  const tenant = scope.tenantId === undefined ? {} : { tenantId: scope.tenantId };
  const searched = scope.search === undefined ? {} : { search: scope.search };
  const seam = new ChainSeam();
  const headline = await headlineOf(userId, seam, tenant, scope.named);
  const shown = scope.search === undefined ? headline.counts : await seam.jobCountsAcrossOperators(userId, { ...tenant, ...searched });
  const total = query.attention ? shown.attentionSubjects : shown.subjects;
  const page = Math.min(Math.max(1, query.page), Math.max(1, Math.ceil(total / size)));
  const read = await seam.subjectsAcrossOperators(userId, { ...tenant, ...searched, attention: query.attention }, { limit: size, offset: (page - 1) * size });
  // NAMED BY ITS FIRST STEP: every step of a subject names the same thing (`subjectOf`), the first as well as any.
  const firsts = await withSubjects(
    userId,
    read.rows.map((row) => row.steps[0] ?? { settlementId: null, kind: "", subject: row.subject, settlementAssetId: null }),
  );
  return {
    rows: read.rows.map((row, i) => ({
      tenantId: row.tenantId,
      subject: row.subject,
      about: firsts[i]!.about,
      operator: scope.named.get(row.tenantId) ?? null,
      steps: row.steps,
    })),
    total,
    page,
    pageSize: size,
    operators: scope.offered,
    headline,
    shown,
  };
}

/** One operator's custody as the console's page draws it (R1c, stop 2): its accounts registered and not, and the platform's seat on each asset. */
export interface CustodyOperator {
  tenantId: string;
  name: string;
  slug: string;
  /** Each legal entity's issuer account — the entity by name (0066's read on `legal_entities`), its key and label, when registered. */
  issuers: { entity: string | null; accountKey: string; label: string; registeredAt: Date | null }[];
  /** Each participation's investor account — the participation's id (console chore 1: the Holder), its key and label, when registered. */
  investors: { participation: string; accountKey: string; label: string; registeredAt: Date | null }[];
  /** Each asset under the platform's seat — the asset by name, its chain id, seat 0's roles and key. */
  platformSeats: { asset: string | null; onChainAssetId: number | null; isMediator: boolean; isAuditor: boolean; encryptionKey: string }[];
}

/** The custody page's read: every operator, in the register's order of name. */
export interface ConsoleCustody {
  operators: CustodyOperator[];
}

/**
 * CUSTODY, PER OPERATOR (SPEC-0005 R1c, stop 2; the brief's 2.3) — read-only:
 * the seam's rows (the accounts and seats are the chain module's tables,
 * rule 5), each operator, entity and asset named here from `platform`'s own,
 * under `withUser` alone through 0065's and 0066's console reads. Every
 * number the page shows is counted from these rows in the request that draws
 * it; nothing is stored twice. Every operator is listed, an operator with
 * nothing on chain among them.
 */
export async function readCustody(viewerUserId: string): Promise<ConsoleCustody> {
  const { userId } = await resolveConsole(viewerUserId);
  const [custody, named] = await Promise.all([
    new ChainSeam().custodyAcrossOperators(userId),
    withUser(userId, async (tx) => ({
      tenants: await tx.select({ id: tenants.id, name: tenants.name, slug: tenants.slug }).from(tenants).orderBy(asc(tenants.name), asc(tenants.slug)),
      entities: await tx.select({ id: legalEntities.id, name: legalEntities.legalName }).from(legalEntities),
      assets: await tx.select({ id: assets.id, name: assets.name }).from(assets),
    })),
  ]);
  const entity = new Map(named.entities.map((row) => [row.id, row.name] as const));
  const asset = new Map(named.assets.map((row) => [row.id, row.name] as const));
  return {
    operators: named.tenants.map((tenant) => ({
      tenantId: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      issuers: custody.issuers
        .filter((row) => row.tenantId === tenant.id)
        .map((row) => ({ entity: entity.get(row.legalEntityId) ?? null, accountKey: row.accountKey, label: row.label, registeredAt: row.registeredAt })),
      investors: custody.investors
        .filter((row) => row.tenantId === tenant.id)
        .map((row) => ({ participation: row.participationId, accountKey: row.accountKey, label: row.label, registeredAt: row.registeredAt })),
      platformSeats: custody.platformSeats
        .filter((row) => row.tenantId === tenant.id)
        .map((row) => ({
          asset: asset.get(row.assetId) ?? null,
          onChainAssetId: row.onChainAssetId,
          isMediator: row.isMediator,
          isAuditor: row.isAuditor,
          encryptionKey: row.encryptionKey,
        })),
    })),
  };
}

/* ─── A STOPPED JOB'S TWO ACTS (SPEC-0005 chain chore 5; 0069) ───────────────── */

/**
 * Why a job act changed nothing — each a key the console's pages say a sentence for (`job_act_<code>`):
 * `not_stopped` — the job is not stopped, or a person acted on it since its page was drawn (`acted` says which);
 * `reason` — under the seats' floor; `superseded` — retry alone: a newer job for the same work already stands
 * (addendum 1, C). A fault is the action's `job_act_failed`.
 */
export const JOB_ACT_REFUSALS = ["not_stopped", "reason", "superseded"] as const;
export type JobActRefusalCode = (typeof JOB_ACT_REFUSALS)[number];

/** A job act refused by name: nothing was changed. `acted`, on `not_stopped`, where an act already stands on the job. */
export class JobActRefusal extends Error {
  readonly name = "JobActRefusal";
  readonly code: JobActRefusalCode;
  readonly acted: boolean;
  constructor(code: JobActRefusalCode, acted = false) {
    super(`the job act changed nothing: ${code}`);
    this.code = code;
    this.acted = acted;
  }
}

/** A job act's request, held: an id that is a uuid, else `not_stopped`; a reason past the floor, trimmed, else `reason`. */
function jobActRequest(request: { jobId: string; reason: string }): { jobId: string; reason: string } {
  const jobId = person.safeParse(request.jobId);
  if (!jobId.success) throw new JobActRefusal("not_stopped");
  const reason = String(request.reason ?? "").trim();
  if (reason.length < REASON_FLOOR) throw new JobActRefusal("reason");
  return { jobId: jobId.data, reason };
}

/**
 * THE DOOR'S WORD AS THE MODULE'S REFUSAL: `already_acted` folded into `not_stopped` (addendum 1, F), the page saying
 * which; `no_seat` and `no_actor` — a seat revoked between this request's check and the door — the console's one
 * refusal. Anything else is a fault, rethrown as it came.
 */
function jobActRefusalOf(cause: unknown): unknown {
  if (!(cause instanceof JobActDoorRefusal)) return cause;
  switch (cause.word) {
    case "not_stopped":
      return new JobActRefusal("not_stopped");
    case "already_acted":
      return new JobActRefusal("not_stopped", true);
    case "superseded":
      return new JobActRefusal("superseded");
    case "reason":
      return new JobActRefusal("reason");
    default:
      return new ConsoleRefusal();
  }
}

/**
 * RETRY A STOPPED JOB (SPEC-0005 chain chore 5; the founder's ruling 5.2 (a)) — by a person who holds a live platform
 * seat, with a reason at the floor: the gateway runs the job again as a NEW row of the same kind and reference, with
 * a fresh count; the stopped one stays in the record as *retried*. The seam's door judges and writes (0069); this
 * module holds the request and names the refusal. Answers the new job's id.
 */
export async function retryJob(viewerUserId: string, request: { jobId: string; reason: string }): Promise<{ retriedAs: string }> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const asked = jobActRequest(request);
  try {
    return await new ChainSeam().retryStoppedJob(actor, asked);
  } catch (cause) {
    throw jobActRefusalOf(cause);
  }
}

/**
 * RETIRE A STOPPED JOB (chain chore 5; the founder's ruling 5.3 (a)) — the job set aside for good: the gateway never
 * runs it, it reads *retired*, never amber, and counts among the done. Nothing on chain changes.
 */
export async function retireJob(viewerUserId: string, request: { jobId: string; reason: string }): Promise<void> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const asked = jobActRequest(request);
  try {
    await new ChainSeam().retireStoppedJob(actor, asked);
  } catch (cause) {
    throw jobActRefusalOf(cause);
  }
}

/**
 * A STOPPED JOB AS ITS ACT'S PAGE DRAWS IT (chain chore 5): the job with its subject named as the jobs page names it,
 * its operator, and its subject's other steps first to last.
 */
export interface JobForAct {
  job: ConsoleJobRow;
  steps: ConsoleJob[];
}

/** The operator a job stands on, by its tenant — its name and slug, or null where nobody holds it. */
async function operatorOf(userId: string, tenantId: string): Promise<{ name: string; slug: string } | null> {
  const [operator] = await withUser(userId, (tx) => tx.select({ name: tenants.name, slug: tenants.slug }).from(tenants).where(eq(tenants.id, tenantId)).limit(1));
  return operator ?? null;
}

/**
 * ONE STOPPED JOB FOR ITS ACT'S PAGE (chain chore 5) — or null where no job has the id, the job is not stopped, or a
 * person acted on it (addendum 1, F): such a job has no act to take, and its page is the not-found's, *This job is not
 * stopped.* — the order's 4 (a), *the same page where the job was acted on since it was drawn*.
 */
export async function readJobForAct(viewerUserId: string, jobId: string): Promise<JobForAct | null> {
  const { userId } = await resolveConsole(viewerUserId);
  const read = await new ChainSeam().jobForAct(userId, jobId);
  if (read === null || read.job.standing !== "stopped") return null;
  const [job] = await withSubjects(userId, [read.job]);
  return { job: { ...job!, operator: await operatorOf(userId, read.job.tenantId) }, steps: await withActors(userId, await withSubjects(userId, read.steps)) };
}

/**
 * WHAT A JOB ACT'S BANNER NAMES (chain chore 5; the order's 4 (b)): the subject and the operator of the job the
 * address carries — read by the act it claims, so an id is named only where that act stands. `retire`: the job by
 * its id, retired. `retry`: the NEW job by its id, a retried job's copy — some step of its subject retried AS it. A
 * stranger's id, or a job no such act made: null, and the page says nothing.
 */
export async function readJobActBanner(viewerUserId: string, act: "retry" | "retire", jobId: string): Promise<{ about: JobSubject; operator: { name: string; slug: string } | null } | null> {
  const { userId } = await resolveConsole(viewerUserId);
  const read = await new ChainSeam().jobForAct(userId, jobId);
  if (read === null) return null;
  const stands = act === "retire" ? read.job.standing === "retired" : read.steps.some((step) => step.act?.act === "retry" && step.act.retriedAs === jobId);
  if (!stands) return null;
  const [named] = await withSubjects(userId, [read.job]);
  return { about: named!.about, operator: await operatorOf(userId, read.job.tenantId) };
}

/* ─── THE PLATFORM SEATS (SPEC-0005 R1c, stop 3; the brief's 2.1) ─────────────── */

/** Why a seat act wrote nothing — each a key the console's pages say a sentence for (`platform_seat_<code>`). */
export const PLATFORM_SEAT_REFUSALS = ["email_invalid", "reason_too_short", "already_seated", "not_live", "own_seat"] as const;
export type PlatformSeatRefusalCode = (typeof PLATFORM_SEAT_REFUSALS)[number];

/** A seat act refused by name: nothing was written. */
export class PlatformSeatRefusal extends Error {
  readonly name = "PlatformSeatRefusal";
  readonly code: PlatformSeatRefusalCode;
  constructor(code: PlatformSeatRefusalCode) {
    super(`the platform seat act wrote nothing: ${code}`);
    this.code = code;
  }
}

/** One platform seat, as the seats page draws it — its person, its grant, and its revocation where it has one. */
export interface PlatformSeatRow {
  seatId: string;
  userId: string;
  person: ConsolePerson;
  /** Who granted it; null for the bootstrap's — `pnpm console:seat`, nobody inside. */
  grantedBy: ConsolePerson | null;
  grantedAt: Date;
  note: string;
  revokedBy: ConsolePerson | null;
  revokedAt: Date | null;
  revokeNote: string | null;
  /** The reader's own seat — which no page revokes (`own_seat`). */
  yours: boolean;
}

/**
 * EVERY PLATFORM SEAT, LIVE AND REVOKED (R1c, stop 3; the brief's 2.3): the
 * person, who granted it and when, the note; who revoked it, when, the
 * reason — LIVE FIRST, NEWEST FIRST, then the revoked, newest revocation
 * first. Under `withUser` alone through 0065's console read; the people by
 * name from `users` (global, unpolicied).
 */
export async function listPlatformSeats(viewerUserId: string): Promise<PlatformSeatRow[]> {
  const { userId } = await resolveConsole(viewerUserId);
  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        seatId: platformSeats.id,
        userId: platformSeats.userId,
        grantedBy: platformSeats.grantedBy,
        grantedAt: platformSeats.grantedAt,
        note: platformSeats.note,
        revokedBy: platformSeats.revokedBy,
        revokedAt: platformSeats.revokedAt,
        revokeNote: platformSeats.revokeNote,
      })
      .from(platformSeats),
  );
  const ids = [...new Set(rows.flatMap((row) => [row.userId, row.grantedBy, row.revokedBy]).filter((id): id is string => id !== null))];
  const people =
    ids.length === 0
      ? new Map<string, ConsolePerson>()
      : new Map(
          (await withUser(userId, (tx) => tx.select({ id: users.id, name: users.displayName, email: users.email }).from(users).where(inArray(users.id, ids)))).map(
            (person) => [person.id, { name: person.name, email: person.email }] as const,
          ),
        );
  const nobody: ConsolePerson = { name: null, email: "—" };
  const of = (id: string | null) => (id === null ? null : (people.get(id) ?? nobody));
  const clock = (row: (typeof rows)[number]) => (row.revokedAt ?? row.grantedAt).getTime();
  return rows
    .sort((a, b) => (a.revokedAt === null) !== (b.revokedAt === null) ? (a.revokedAt === null ? -1 : 1) : clock(b) - clock(a) || (a.seatId < b.seatId ? -1 : 1))
    .map((row) => ({
      seatId: row.seatId,
      userId: row.userId,
      person: of(row.userId) ?? nobody,
      grantedBy: of(row.grantedBy),
      grantedAt: row.grantedAt,
      note: row.note,
      revokedBy: of(row.revokedBy),
      revokedAt: row.revokedAt,
      revokeNote: row.revokeNote,
      yours: row.userId === userId,
    }));
}

/** A reason past the floor, trimmed — or the act's refusal (R1c: one floor for both acts, `REASON_FLOOR`). */
function seatReasonOf(reason: string): string {
  const trimmed = String(reason ?? "").trim();
  if (trimmed.length < REASON_FLOOR) throw new PlatformSeatRefusal("reason_too_short");
  return trimmed;
}

/**
 * GRANTS A PLATFORM SEAT (R1c, stop 3; the brief's 2.1) — by a person who
 * holds a live one, to an address, with a reason at the floor. The user row is
 * made by address where there is none — lower-cased, no identity, as a seat
 * invitation's acceptance and `pnpm console:seat` make one — then the seat,
 * in one transaction under `withUser`: 0065's grant policy holds its granter
 * to the session's person, its clock to the transaction's, and the seat born
 * live. Refusals by name, each writing nothing: `email_invalid`,
 * `reason_too_short`, and `already_seated` — the live seat's own unique, the
 * database's answer. No event: a seat's record is its row; there is no tenant
 * for an event to belong to (the brief's 2.1).
 */
export async function grantPlatformSeat(
  viewerUserId: string,
  request: { email: string; reason: string },
): Promise<{ seatId: string; email: string; userCreated: boolean }> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const email = String(request.email ?? "").trim().toLowerCase();
  if (!ADDRESS.safeParse(email).success) throw new PlatformSeatRefusal("email_invalid");
  const note = seatReasonOf(request.reason);
  try {
    return await withUser(actor, async (tx) => {
      const inserted = await tx.insert(users).values({ email }).onConflictDoNothing({ target: users.email }).returning({ id: users.id });
      const holder = inserted[0]?.id ?? (await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1))[0]?.id;
      if (!holder) throw new Error(`the user row for ${email} could not be read back`);
      const [seat] = await tx.insert(platformSeats).values({ userId: holder, grantedBy: actor, note }).returning({ id: platformSeats.id });
      if (!seat) throw new Error("the platform seat could not be read back");
      return { seatId: seat.id, email, userCreated: inserted.length === 1 };
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "platform_seats_live_key")) throw new PlatformSeatRefusal("already_seated");
    throw cause;
  }
}

/**
 * REVOKES A PLATFORM SEAT (R1c, stop 3; the brief's 2.1) — by a person who
 * holds a live one, with a reason at the floor: who, when, why, written on
 * the row in one UPDATE under 0065's revoke policy, which reaches a LIVE seat
 * alone and holds the revoker to the session's person and the clock to the
 * transaction's. Refusals by name: `reason_too_short`; `not_live` — a seat
 * revoked already, or an id that names no seat, the same answer; and
 * `own_seat` — a person may not revoke their own seat from a page: another
 * person who holds a seat revokes it, so no one ends the last seat by a slip
 * of their own. The check is the app's, not the database's: two holders
 * revoking each other at the same instant could still leave none, and then
 * `pnpm console:seat` grants again from outside (the review pass).
 */
export async function revokePlatformSeat(viewerUserId: string, request: { seatId: string; reason: string }): Promise<void> {
  const { userId: actor } = await resolveConsole(viewerUserId);
  const seatId = person.safeParse(request.seatId);
  if (!seatId.success) throw new PlatformSeatRefusal("not_live");
  const reason = seatReasonOf(request.reason);
  await withUser(actor, async (tx) => {
    const [seat] = await tx
      .select({ userId: platformSeats.userId })
      .from(platformSeats)
      .where(and(eq(platformSeats.id, seatId.data), isNull(platformSeats.revokedAt)))
      .limit(1);
    if (!seat) throw new PlatformSeatRefusal("not_live");
    if (seat.userId === actor) throw new PlatformSeatRefusal("own_seat");
    const revoked = await tx
      .update(platformSeats)
      .set({ revokedAt: sql`now()`, revokedBy: actor, revokeNote: reason })
      .where(and(eq(platformSeats.id, seatId.data), isNull(platformSeats.revokedAt)))
      .returning({ id: platformSeats.id });
    if (revoked.length !== 1) throw new PlatformSeatRefusal("not_live");
  });
}

/** One platform seat by its id, for its revoke page — or null where no seat has it. */
export async function readPlatformSeat(viewerUserId: string, seatId: string): Promise<PlatformSeatRow | null> {
  if (!person.safeParse(seatId).success) {
    await resolveConsole(viewerUserId);
    return null;
  }
  return (await listPlatformSeats(viewerUserId)).find((row) => row.seatId === seatId) ?? null;
}

/** THE HOME'S GATEWAY: each continuous worker, ordered by instance, and the queue across every operator — the card's six rows' facts. */
export async function readConsoleGateway(viewerUserId: string): Promise<ConsoleGateway> {
  const { userId } = await resolveConsole(viewerUserId);
  const seam = new ChainSeam();
  const [instances, queue] = await Promise.all([seam.serviceObservations(), seam.queueAcrossOperators(userId)]);
  return { instances, queue };
}

/**
 * EVERY OPERATOR, OLDEST FIRST (the Desk's convention, never by name or id):
 * name, slug, its owners, who created it and when — its `TenantCreated`, told
 * by its payload, or *before the console* where none exists — its assets and
 * how many are on chain, its marketplaces, its people (distinct, by a
 * membership or a LIVE seat), its open jobs. One read of each table under the
 * person's own context; every number counted in the request. The register
 * sorts its own view (R1b, stop 4).
 */
export async function listOperators(viewerUserId: string): Promise<OperatorRow[]> {
  const { userId } = await resolveConsole(viewerUserId);
  return (await operatorsRead(userId)).rows;
}

/**
 * THE ONE READ BEHIND THE REGISTER AND THE PLATFORM CARD (R1b; rule 9): the
 * rows, and the people distinct across every operator — the union of the
 * membership and live-seat user ids the rows already read. Asked only after
 * `resolveConsole`; a person with no seat would read nothing here, never a
 * widened answer.
 */
async function operatorsRead(userId: string): Promise<{ rows: OperatorRow[]; people: number }> {
  const seam = new ChainSeam();
  const [rows, creations, onChain, open] = await Promise.all([
    withUser(userId, async (tx) => ({
      tenants: await tx.select({ id: tenants.id, name: tenants.name, slug: tenants.slug, createdAt: tenants.createdAt }).from(tenants),
      memberships: await tx
        .select({ tenantId: memberships.tenantId, userId: memberships.userId, role: memberships.role, createdAt: memberships.createdAt })
        .from(memberships)
        .orderBy(asc(memberships.createdAt), asc(memberships.id)),
      seats: await tx.select({ tenantId: seats.tenantId, userId: seats.userId }).from(seats).where(isNull(seats.revokedAt)),
      assets: await tx.select({ tenantId: assets.tenantId }).from(assets),
      marketplaces: await tx.select({ tenantId: marketplaces.tenantId }).from(marketplaces),
    })),
    tenantCreations(userId),
    seam.onChainByTenant(userId),
    seam.queueByTenant(userId),
  ]);

  const made = new Map(creations.map((creation) => [creation.tenantId, creation] as const));
  const named = new Set<string>([
    ...rows.memberships.filter((row) => row.role === "owner").map((row) => row.userId),
    ...creations.flatMap((creation) => (creation.actorUserId ? [creation.actorUserId] : [])),
  ]);
  const people = new Map<string, ConsolePerson>();
  if (named.size > 0) {
    // `users` is global and unpolicied (0001 §4): a plain read, as `displayNameOf`'s is.
    const found = await withUser(userId, (tx) =>
      tx.select({ id: users.id, name: users.displayName, email: users.email }).from(users).where(inArray(users.id, [...named])),
    );
    for (const row of found) people.set(row.id, { name: row.name, email: row.email });
  }
  const count = (list: readonly { tenantId: string }[], tenantId: string) => list.filter((row) => row.tenantId === tenantId).length;

  const operatorRows = [...rows.tenants]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
    .map((tenant): OperatorRow => {
      const creation = made.get(tenant.id) ?? null;
      const ownerIds = rows.memberships.filter((row) => row.tenantId === tenant.id && row.role === "owner").map((row) => row.userId);
      const owners = ownerIds.flatMap((id) => {
        const found = people.get(id);
        return found ? [found] : [];
      });
      const by = creation?.actorUserId ? (people.get(creation.actorUserId) ?? null) : null;
      return {
        tenantId: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        createdAt: tenant.createdAt,
        owners,
        created: createdOf(creation, by, ownerIds),
        assets: count(rows.assets, tenant.id),
        onChain: onChain.get(tenant.id) ?? 0,
        marketplaces: count(rows.marketplaces, tenant.id),
        people: new Set([...rows.memberships, ...rows.seats].filter((row) => row.tenantId === tenant.id).map((row) => row.userId)).size,
        openJobs: open.get(tenant.id) ?? 0,
      };
    });
  return { rows: operatorRows, people: new Set([...rows.memberships, ...rows.seats].map((row) => row.userId)).size };
}

/**
 * WHO CREATED AN OPERATOR (R1b, stop 4; addendum 1, K): no event, none; the
 * console's door, its actor; sign-in's, its actor and whether they still own
 * the operator — the event says which door, the memberships say who owns it
 * now.
 */
function createdOf(creation: TenantCreation | null, by: ConsolePerson | null, ownerIds: readonly string[]): OperatorCreation {
  if (creation === null) return { kind: "none" };
  if (creation.origin === "console") return { kind: "console", by };
  if (creation.origin === "invitation") return { kind: "invitation", by };
  return { kind: "sign-in", by, byOwner: creation.actorUserId !== null && ownerIds.includes(creation.actorUserId) };
}

/** The address as the module checks one: zod's. */
const ADDRESS = z.string().email();

/**
 * MAKES AN OPERATOR — by a person who holds a live platform seat, and nowhere
 * else (the charter's P-3; R1a). Refusals by name, each writing nothing: a
 * name trimmed to 1–120 characters, a slug by `SLUG_PATTERN` (validated as the
 * join route validates one, never parsed), the owner's address, a note of at
 * most 200 after trimming; a slug someone holds is the database's answer, the
 * unique on `tenants.slug` caught by name. A person may own several operators.
 *
 * ONE TRANSACTION, IN THIS ORDER: the owner's user row BY ADDRESS if there is
 * none — lower-cased, no identity (sign-in matches by address and records no
 * subject on a row that exists, addendum 1, J) — the tenant, the owner
 * membership, and the `TenantCreated` (stream `tenant:<id>`, actor the
 * platform person, reference `tenant.created:<id>`, payload the name, the
 * slug, the owner's address and the note). A fault anywhere leaves none of
 * them (`console-atomic.test.ts`).
 *
 * THE SEAT IS ASKED FIRST, in a transaction of its own — the desk's shape
 * (`resolveDesk`, then the act under `withTenant`): a seat revoked between the
 * two is the window every desk act has — and since 0066 the database asks
 * again, at the insert: the transaction opens THE SEAT DOOR
 * (`withTenantMade`'s `app.user_id`), so a seat revoked in that window is
 * refused by `tenants_made_from_the_console` itself.
 */
export async function createOperator(
  request: { name: string; slug: string; ownerEmail: string; note?: string | null },
  actorUserId: string,
): Promise<OperatorMade> {
  const { userId: actor } = await resolveConsole(actorUserId);
  const fields = operatorFieldsOf(request);
  const tenantId = randomUUID();
  try {
    return await withTenantMade(tenantId, { by: "seat", userId: actor }, async (tx) => {
      // A SLUG A PENDING INVITATION HOLDS (addendum 1, G): refused here, the invitations page named — made now, the
      // invitee's link would fail `slug_taken`. One in date only: an expired pending row holds nothing (ruling 3). Read
      // under the seat door's `app.user_id`, which 0066's console read admits.
      const [invited] = await tx
        .select({ id: operatorInvitations.id })
        .from(operatorInvitations)
        .where(and(eq(operatorInvitations.slug, fields.slug), eq(operatorInvitations.state, "pending"), sql`${operatorInvitations.expiresAt} > now()`))
        .limit(1);
      if (invited) throw new OperatorRefusal("slug_invited");
      return writeOperator(tx, tenantId, fields, actor);
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "tenants_slug_unique")) throw new OperatorRefusal("slug_taken");
    throw cause;
  }
}

/** An operator's four fields as the console takes them — trimmed, the address lower-cased, each judged by `operatorFieldsOf`. */
export interface OperatorFields {
  name: string;
  slug: string;
  ownerEmail: string;
  /** Trimmed; `""` where none was given — the event records it as null. */
  note: string;
}

/**
 * THE NEW OPERATOR FORM'S RULES, ONCE (SPEC-0005 R1c, stop 4: the invitation's
 * four fields "validated as `createOperator` validates them"). Refusals by
 * name, each before anything is read or written: a name trimmed to 1–120
 * characters, a slug by `SLUG_PATTERN` (validated, never parsed) and not one
 * the routes reserve (`RESERVED_SLUGS`, stop 8: `slug_reserved`), the owner's
 * address, a note of at most 200 after trimming.
 */
export function operatorFieldsOf(request: { name: string; slug: string; ownerEmail: string; note?: string | null }): OperatorFields {
  const name = String(request.name ?? "").trim();
  if (name.length < 1 || name.length > 120) throw new OperatorRefusal("name_required");
  const slug = String(request.slug ?? "");
  if (!SLUG_PATTERN.test(slug)) throw new OperatorRefusal("slug_invalid");
  if (RESERVED_SLUGS.includes(slug)) throw new OperatorRefusal("slug_reserved");
  const ownerEmail = String(request.ownerEmail ?? "").trim().toLowerCase();
  if (!ADDRESS.safeParse(ownerEmail).success) throw new OperatorRefusal("email_invalid");
  const note = String(request.note ?? "").trim();
  if (note.length > 200) throw new OperatorRefusal("note_too_long");
  return { name, slug, ownerEmail, note };
}

/** The executor `withTenantMade` hands its callback. */
type MadeTx = Parameters<Parameters<typeof withTenantMade>[2]>[0];

/**
 * THE ONE MAKER OF AN OPERATOR (SPEC-0005 R1c, stop 4: "one maker, two
 * callers, each naming its door") — `createOperator` through the seat door,
 * the invitation's redeem through the invitation door; the door is the
 * caller's transaction's, this writes the same four rows either way, in this
 * order: the owner's user row BY ADDRESS if there is none — lower-cased, no
 * identity (sign-in matches by address and records no subject on a row that
 * exists, addendum 1, J) — the tenant, the owner membership, and the
 * `TenantCreated` (stream `tenant:<id>`, actor the platform person,
 * reference `tenant.created:<id>`, payload the name, the slug, the owner's
 * address and the note — and, through an invitation, its id). It reads
 * nothing but `users` (`withTenantMade`'s limit). A fault anywhere leaves none
 * of them (`console-atomic.test.ts`).
 */
export async function writeOperator(
  tx: MadeTx,
  tenantId: string,
  fields: OperatorFields,
  actor: string,
  through: { invitationId: string } | null = null,
): Promise<OperatorMade> {
  const { name, slug, ownerEmail, note } = fields;
  const inserted = await tx.insert(users).values({ email: ownerEmail }).onConflictDoNothing({ target: users.email }).returning({ id: users.id });
  const ownerUserId = inserted[0]?.id ?? (await tx.select({ id: users.id }).from(users).where(eq(users.email, ownerEmail)).limit(1))[0]?.id;
  if (!ownerUserId) throw new Error(`the owner's user row for ${ownerEmail} could not be read back`);
  await tx.insert(tenants).values({ id: tenantId, name, slug });
  await tx.insert(memberships).values({ tenantId, userId: ownerUserId, role: "owner" });
  await recordEventIn(tx, {
    tenantId,
    stream: `tenant:${tenantId}`,
    type: "TenantCreated",
    payload: { name, slug, ownerEmail, note: note === "" ? null : note, ...(through ? { invitationId: through.invitationId } : {}) },
    actorUserId: actor,
    reference: `tenant.created:${tenantId}`,
  });
  return { tenantId, name, slug, ownerUserId, ownerEmail, ownerCreated: inserted.length === 1 };
}
