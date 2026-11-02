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
import type { GatewayInstance, QueueAcross } from "@/modules/chain";
import { recordEventIn, tenantCreations } from "@/modules/ledger";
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

/** One operator, as the console's Operators page reads it. */
export interface OperatorRow {
  tenantId: string;
  name: string;
  slug: string;
  createdAt: Date;
  /** The owner memberships' people, oldest first. */
  owners: ConsolePerson[];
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

/** What the console's home counts, in the request that draws it. */
export interface ConsoleHome {
  operators: number;
  platformSeats: number;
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

/** THE HOME'S TWO COUNTS: every operator, and the live platform seats — counted in the request that draws them. */
export async function readConsoleHome(viewerUserId: string): Promise<ConsoleHome> {
  const { userId } = await resolveConsole(viewerUserId);
  return withUser(userId, async (tx) => {
    const [operators] = await tx.select({ n: sql<number>`count(*)::int` }).from(tenants);
    const [live] = await tx.select({ n: sql<number>`count(*)::int` }).from(platformSeats).where(isNull(platformSeats.revokedAt));
    return { operators: operators?.n ?? 0, platformSeats: live?.n ?? 0 };
  });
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
 * name, slug, its owners, who made it and when — its `TenantCreated`, or
 * *before the console* where none exists — its assets and how many are on
 * chain, its marketplaces, its people (distinct, by a membership or a LIVE
 * seat), its open jobs. One read of each table under the person's own context;
 * every number counted in the request.
 */
export async function listOperators(viewerUserId: string): Promise<OperatorRow[]> {
  const { userId } = await resolveConsole(viewerUserId);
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

  return [...rows.tenants]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
    .map((tenant) => {
      const creation = made.get(tenant.id) ?? null;
      const owners = rows.memberships
        .filter((row) => row.tenantId === tenant.id && row.role === "owner")
        .flatMap((row) => {
          const found = people.get(row.userId);
          return found ? [found] : [];
        });
      return {
        tenantId: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        createdAt: tenant.createdAt,
        owners,
        madeBy: creation?.actorUserId ? (people.get(creation.actorUserId) ?? null) : null,
        madeAt: creation?.at ?? null,
        assets: count(rows.assets, tenant.id),
        onChain: onChain.get(tenant.id) ?? 0,
        marketplaces: count(rows.marketplaces, tenant.id),
        people: new Set([...rows.memberships, ...rows.seats].filter((row) => row.tenantId === tenant.id).map((row) => row.userId)).size,
        openJobs: open.get(tenant.id) ?? 0,
      };
    });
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
