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
 * migration role.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant, withUser } from "@/db";
import { assets, marketplaces, memberships, platformSeats, seats, tenants, users } from "@/db/schema";
import { ChainSeam } from "@/modules/chain";
import type { ChainHalfRead, GatewayInstance, JobRead, JobsFilter, QueueAcross } from "@/modules/chain";
import { type TenantCreation, recordEventIn, tenantCreations } from "@/modules/ledger";
import { SLUG_PATTERN, isUniqueViolation } from "./shared";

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
export const OPERATOR_REFUSALS = ["name_required", "slug_invalid", "slug_taken", "email_invalid", "note_too_long"] as const;
export type OperatorRefusalCode = (typeof OPERATOR_REFUSALS)[number];

/** A refusal by name: nothing was written. */
export class OperatorRefusal extends Error {
  readonly name = "OperatorRefusal";
  readonly code: OperatorRefusalCode;
  constructor(code: OperatorRefusalCode) {
    super(`the operator was not made: ${code}`);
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
  /** Who created it (R1b, stop 4). */
  created: OperatorCreation;
  /** Who made it, from its `TenantCreated` — null where none exists: *before the console*. */
  madeBy: ConsolePerson | null;
  madeAt: Date | null;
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

/** An operator's own page (R1b, stop 5): its row, its assets with their chain halves, marketplaces, people and jobs. */
export interface OperatorPage {
  row: OperatorRow;
  /** Each asset by name, its supply and denomination, its chain half — no entity's name until R1c's console read on `legal_entities`. */
  assets: { id: string; name: string; totalSupply: bigint; currency: string; chain: ChainHalfRead | null }[];
  marketplaces: { id: string; name: string; slug: string }[];
  /** Each person once — their membership's role where they hold one, and every live seat by asset and role. */
  people: { userId: string; person: ConsolePerson; membership: "owner" | "admin" | "member" | null; seats: { assetName: string; role: "issuer" | "mediator" | "auditor" }[] }[];
  /** Its jobs, newest first — the jobs page's rows, read by the seam. */
  jobs: JobRead[];
}

/** A hundred rows a page — the jobs page's cut, in SQL (R1b, stop 6; addendum 1, N). */
export const CONSOLE_PAGE_SIZE = 100;

/** What the jobs page asks for (R1b, stop 6; addendum 1, G, N): a standing, a kind, an operator by slug, the 24 hours' failures, a page. */
export interface JobsQuery {
  standing?: JobsFilter["standing"];
  kind?: string;
  operatorSlug?: string;
  failures24h?: boolean;
  page: number;
}

/** One job with its operator named — null where the operator's row is gone. */
export type ConsoleJobRow = JobRead & { operator: { name: string; slug: string } | null };

/** The jobs page's read: its page of rows, how many matched, the page it is, and every operator for the filter. */
export interface ConsoleJobs {
  rows: ConsoleJobRow[];
  total: number;
  page: number;
  operators: { name: string; slug: string }[];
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

/** AN OPERATOR'S OWN PAGE, by its slug (R1b, stop 5) — or null where no operator has it. Read-only; it never enters the operator. */
export async function readOperator(viewerUserId: string, slug: string): Promise<OperatorPage | null> {
  void viewerUserId;
  void slug;
  throw new Error("R1b, COMMIT 0: readOperator is commit 2's");
}

/** THE JOBS PAGE'S READ (R1b, stop 6): every operator's jobs, newest first, filtered, a hundred a page — the seam's rows, the operators named here. */
export async function listJobs(viewerUserId: string, query: JobsQuery): Promise<ConsoleJobs> {
  void viewerUserId;
  void query;
  throw new Error("R1b, COMMIT 0: listJobs is commit 2's");
}

/** THE HOME'S GATEWAY: each continuous worker, ordered by instance, and the queue's five numbers across every operator. */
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
        madeBy: by,
        madeAt: creation?.at ?? null,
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
 * two is the window every desk act has.
 */
export async function createOperator(
  request: { name: string; slug: string; ownerEmail: string; note?: string | null },
  actorUserId: string,
): Promise<OperatorMade> {
  const { userId: actor } = await resolveConsole(actorUserId);
  const name = String(request.name ?? "").trim();
  if (name.length < 1 || name.length > 120) throw new OperatorRefusal("name_required");
  const slug = String(request.slug ?? "");
  if (!SLUG_PATTERN.test(slug)) throw new OperatorRefusal("slug_invalid");
  const ownerEmail = String(request.ownerEmail ?? "").trim().toLowerCase();
  if (!ADDRESS.safeParse(ownerEmail).success) throw new OperatorRefusal("email_invalid");
  const note = String(request.note ?? "").trim();
  if (note.length > 200) throw new OperatorRefusal("note_too_long");

  const tenantId = randomUUID();
  try {
    return await withTenant(tenantId, async (tx) => {
      const inserted = await tx.insert(users).values({ email: ownerEmail }).onConflictDoNothing({ target: users.email }).returning({ id: users.id });
      const ownerUserId = inserted[0]?.id ?? (await tx.select({ id: users.id }).from(users).where(eq(users.email, ownerEmail)).limit(1))[0]?.id;
      if (!ownerUserId) throw new Error(`the owner's user row for ${ownerEmail} could not be read back`);
      await tx.insert(tenants).values({ id: tenantId, name, slug });
      await tx.insert(memberships).values({ tenantId, userId: ownerUserId, role: "owner" });
      await recordEventIn(tx, {
        tenantId,
        stream: `tenant:${tenantId}`,
        type: "TenantCreated",
        payload: { name, slug, ownerEmail, note: note === "" ? null : note },
        actorUserId: actor,
        reference: `tenant.created:${tenantId}`,
      });
      return { tenantId, name, slug, ownerUserId, ownerEmail, ownerCreated: inserted.length === 1 };
    });
  } catch (cause) {
    if (isUniqueViolation(cause, "tenants_slug_unique")) throw new OperatorRefusal("slug_taken");
    throw cause;
  }
}
