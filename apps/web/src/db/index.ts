import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";
import { assertTenantId, assertUuid } from "./tenant-id";

export { InvalidTenantIdError, isTenantId, assertTenantId, assertUuid } from "./tenant-id";

/**
 * Runtime connections use APP_DATABASE_URL — the least-privilege, RLS-subject
 * `fiamora_app` role (ADR-0010). Migrations use MIGRATION_DATABASE_URL and the
 * owner role; that URL must never reach running application code.
 *
 * There is deliberately NO fallback to a bare DATABASE_URL. A fallback is
 * exactly how a mis-wired runtime silently reconnects as the owner and reopens
 * the hole ADR-0010 closes — so an unset variable is a startup failure, not a
 * degraded mode.
 *
 * Resolved lazily rather than at module load. `next build` collects
 * configuration for every route, which imports this module — so throwing at
 * import time made a database URL a *build* requirement, and building without a
 * database stopped working the moment a page first imported `platform`. The
 * guarantee that matters is unchanged: there is still no fallback, and the
 * first query without APP_DATABASE_URL fails loudly.
 */
function appDatabaseUrl(): string {
  const url = process.env.APP_DATABASE_URL;
  if (!url) {
    throw new Error(
      "APP_DATABASE_URL is not set. The runtime connects as the least-privilege " +
        "role (ADR-0010); there is no DATABASE_URL fallback. Run `pnpm db:migrate` " +
        "first in a fresh environment — it creates the fiamora_app role.",
    );
  }
  return url;
}

let pool_: Pool | undefined;

/** The only runtime Pool. Do not construct `new Pool()` anywhere else. */
function pool(): Pool {
  pool_ ??= new Pool({ connectionString: appDatabaseUrl() });
  return pool_;
}

/**
 * The runtime pool's counts, or null if it was never opened — read-only, and
 * it opens nothing. The test suite's setup reads it after every file (R-20,
 * gate chore 1): a client still checked out when a file ends is that file's
 * leak.
 */
export function poolCounts(): { total: number; idle: number; waiting: number } | null {
  if (!pool_) return null;
  return { total: pool_.totalCount, idle: pool_.idleCount, waiting: pool_.waitingCount };
}

let drizzle_: ReturnType<typeof drizzle<typeof schema>> | undefined;

/**
 * Ends the runtime pool, if one was ever opened, so a SCRIPT that imported a
 * module which queried through `db` can exit when its work is done rather than
 * when the pool's idle timeout lets it (F-C4: `platform-affirm.mts` lingered
 * ten seconds after its tick). Idempotent; a later query would reopen it. The
 * server never calls this — its pool lives as long as the process.
 */
export async function closeDatabase(): Promise<void> {
  const open = pool_;
  pool_ = undefined;
  drizzle_ = undefined;
  if (open) await open.end();
}

function database(): ReturnType<typeof drizzle<typeof schema>> {
  drizzle_ ??= drizzle(pool(), { schema });
  return drizzle_;
}

/**
 * Drizzle over the lazy pool: importing `db` costs nothing and needs no
 * environment, while the first actual query still resolves APP_DATABASE_URL or
 * throws.
 *
 * The property traps are not ceremony. `get` alone makes `db` unspyable —
 * `vi.spyOn` reads a property descriptor and defines a replacement, and without
 * the matching traps both hit the empty target and fail with "transaction does
 * not exist". The A4 test proves the tenant-id guard runs *before* any
 * transaction opens by asserting `db.transaction` was never called, so keeping
 * that assertable is worth eight lines.
 */
export const db = new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
  get: (_target, property) => Reflect.get(database(), property, database()),
  set: (_target, property, value) => Reflect.set(database(), property, value),
  has: (_target, property) => Reflect.has(database(), property),
  ownKeys: () => Reflect.ownKeys(database()),
  defineProperty: (_target, property, descriptor) =>
    Reflect.defineProperty(database(), property, descriptor),
  getOwnPropertyDescriptor: (_target, property) => {
    const descriptor = Reflect.getOwnPropertyDescriptor(database(), property);
    // A proxy may not report a non-configurable property that its target lacks.
    if (descriptor) descriptor.configurable = true;
    return descriptor;
  },
});

/**
 * A16 — fail closed at boot.
 *
 * Superusers bypass RLS unconditionally and table owners bypass it unless FORCE
 * is set, so connecting with a privileged role turns every policy into a silent
 * no-op: the app keeps working, the tests keep passing, and tenant isolation is
 * simply absent. There is no symptom to notice, which is why this is checked
 * rather than assumed.
 *
 * Called from instrumentation.ts at server start. Throwing here stops the
 * process — a mis-wired role must break loudly, not degrade quietly.
 */
export async function assertRuntimeRole(): Promise<void> {
  let rows: { current_user: string; rolsuper: boolean; rolbypassrls: boolean }[];
  try {
    ({ rows } = await pool().query<{
      current_user: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      `select current_user, rolsuper, rolbypassrls
         from pg_roles where rolname = current_user`,
    ));
  } catch (cause) {
    // Being unable to REACH the database is a different problem from being
    // wired to the wrong role, and it deserves a different message. Left
    // uncaught, a stopped container surfaces as an AggregateError with an EMPTY
    // message and a stack pointing into this function — which says nothing
    // about Postgres, nothing about docker, and nothing about what to do.
    throw new Error(unreachableDatabaseMessage(cause), { cause });
  }

  const role = rows[0];
  if (!role) {
    throw new Error(
      `Could not read role attributes for the current database user. ` +
        `Refusing to start rather than assume RLS is enforced (ADR-0010).`,
    );
  }

  if (role.rolsuper || role.rolbypassrls) {
    throw new Error(
      `Refusing to start: database role "${role.current_user}" is ` +
        `${role.rolsuper ? "a SUPERUSER" : "granted BYPASSRLS"}, so row-level ` +
        `security would not be enforced and tenant isolation would silently ` +
        `not apply (ADR-0010). Point APP_DATABASE_URL at fiamora_app.`,
    );
  }
}

/**
 * Says which of the two likely causes it is, and what to do about each.
 *
 * The distinction matters: a refused connection is almost always "the container
 * is not running", while a failed authentication is "the role has no password
 * in this environment" — and the fixes share nothing.
 */
function unreachableDatabaseMessage(cause: unknown): string {
  const code = (cause as { code?: unknown })?.code;
  const target = describeTarget();

  if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "ETIMEDOUT") {
    return (
      `Refusing to start: cannot reach the database at ${target} (${String(code)}).\n` +
      "  If this is local development, Postgres is probably not running — start it with " +
      "`pnpm db:up` (and check Docker itself is running, since a machine restart stops it)."
    );
  }

  if (code === "28P01" || code === "28000") {
    return (
      `Refusing to start: the database at ${target} rejected our credentials (${String(code)}).\n` +
      "  The fiamora_app role is created by migration 0001 with NO password — each environment " +
      "assigns one. Locally that is infra/db/init/01-app-role.sh; re-run `pnpm db:up` on a fresh " +
      "volume, or set the password by hand."
    );
  }

  return (
    `Refusing to start: the database at ${target} could not be queried ` +
    `(${String(code ?? "no error code")}). ADR-0010's role check cannot run, and starting ` +
    "without it would mean serving traffic with row-level security unverified."
  );
}

/** Host and database only. The URL carries a password. */
function describeTarget(): string {
  try {
    const url = new URL(appDatabaseUrl());
    return `${url.host}${url.pathname}`;
  } catch {
    return "APP_DATABASE_URL";
  }
}

/**
 * Tenancy rule (ADR-0004): every query that touches tenant-scoped tables runs
 * inside `withTenant`, which sets the `app.tenant_id` GUC that RLS policies
 * check. Handlers receive a scoped executor — never the raw `db` — for
 * tenant-scoped work.
 *
 * Two independent defences (A4), because iron rule #2 makes this the single
 * path to every tenant-scoped query:
 *
 *  1. The id is validated as a UUID *before* the transaction opens, so a bad
 *     value costs no round-trip and never reaches the driver.
 *  2. The value is bound as a parameter, never interpolated. The previous
 *     implementation built the string and stripped single quotes, which is
 *     blocklisting — it leaves every other escape untried.
 *
 * `set_config`'s third argument stays `true`: transaction-local, so context
 * cannot leak to the next checkout of a pooled connection. That is also what
 * makes this usable for tenant bootstrap — see the bootstrap pattern in
 * SPEC-0001, where provisioning sets context to a generated id and inserts the
 * tenant row inside the same transaction.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  const validTenantId = assertTenantId(tenantId);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${validTenantId}, true)`);
    return fn(tx);
  });
}

/**
 * The door a new operator comes through (SPEC-0005 R1c, 0066's
 * `tenants_made_from_the_console`) — the only two there are:
 *
 *   `seat` — a person who holds a live platform seat is acting: the console's
 *     *New operator*. Sets `app.user_id`, which `platform_seat_held()` asks.
 *   `invitation` — an operator invitation is being redeemed: the invitee's
 *     sign-in. Sets `app.operator_invitation` (its id) and
 *     `app.invitation_token_hash` (the hash of the token the invitee holds),
 *     which `operator_invitation_admits(slug)` asks together.
 */
export type TenantDoor =
  | { readonly by: "seat"; readonly userId: string }
  | { readonly by: "invitation"; readonly invitationId: string; readonly tokenHash: string };

/**
 * MAKES AN OPERATOR'S TENANT, THROUGH ONE DOOR (SPEC-0005 R1c, 0066; P-3 at
 * the database) — `withTenant`'s bootstrap shape with the door the database
 * now asks for: `app.tenant_id` set to the new id, so 0001's
 * `tenants_self_isolation` admits the row, and the door's own settings, so the
 * restrictive `tenants_made_from_the_console` does. Without a door the app
 * makes no tenant at all; there is no third.
 *
 * NOT `withTenant` WITH AN OPTION: `withTenant` is the one path to every
 * tenant query (A4), and an actor one argument away there is an actor every
 * caller could pass. NOT `withUser` NESTED: it refuses a bound tenant
 * (`TenantContextLeakError`), and a nested transaction takes another
 * connection, which inherits nothing.
 *
 * THE ONE TRANSACTION WHERE TWO CONTEXTS STAND TOGETHER, and why that is not
 * the widening `withUser` exists to refuse ("never establish a broad context
 * in order to narrow it with policy", SPEC-0003 C1): with a seat held,
 * `platform_seat_held()` admits every operator's rows on the console's
 * tables, so a read here would see more than the new tenant. The callers'
 * bodies read `users` — global and unpolicied — and `operator_invitations`
 * alone: *New operator* asks whether a pending invitation holds the slug
 * (addendum 1, G), the redeem re-reads, locks and accepts its own invitation
 * by its token; and they write the new tenant's four rows. This docblock is
 * where that limit is said, and the console's own reads never come through
 * here. The id must name no tenant yet: an existing one is refused inside the
 * transaction (`TenantAlreadyMadeError`), so this door makes an operator and
 * never enters one (P-4).
 *
 * Every value is validated before the transaction opens (A4) and bound as a
 * parameter; every `set_config` is transaction-local, so nothing outlives the
 * transaction on a pooled connection.
 */
export async function withTenantMade<T>(
  tenantId: string,
  door: TenantDoor,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  const validTenantId = assertTenantId(tenantId);
  const settings: [string, string][] =
    door.by === "seat"
      ? [["app.user_id", assertUuid(door.userId, "User id")]]
      : door.by === "invitation"
        ? [
            ["app.operator_invitation", assertUuid(door.invitationId, "Operator invitation id")],
            ["app.invitation_token_hash", assertTokenHash(door.tokenHash)],
          ]
        : unknownDoor(door);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${validTenantId}, true)`);
    for (const [name, value] of settings) await tx.execute(sql`select set_config(${name}, ${value}, true)`);
    // A TENANT MADE, NEVER ONE ENTERED (the review pass; P-4): the id must name no tenant yet. Under either door an
    // existing row is visible here — the seat's console read, the bound tenant's own isolation — so an operator passed
    // to this door is refused before the body runs, and the console never acts inside one through it.
    const existing = await tx.execute(sql`select 1 from tenants where id = ${validTenantId}`);
    if (existing.rows.length > 0) throw new TenantAlreadyMadeError(validTenantId);
    return fn(tx);
  });
}

/** `withTenantMade` was handed the id of a tenant that exists — it makes one; it never enters one. */
export class TenantAlreadyMadeError extends Error {
  readonly name = "TenantAlreadyMadeError";
  constructor(tenantId: string) {
    super(`withTenantMade: tenant ${tenantId} exists already — this door makes a tenant, it never enters one (P-4)`);
  }
}

/** A door the type does not name opens nothing — refused before any transaction. */
function unknownDoor(door: never): never {
  throw new Error(`withTenantMade: no such door ${JSON.stringify((door as { by?: unknown }).by)}`);
}

/**
 * The identity counterpart to `withTenant`: sets `app.user_id` so a user can
 * read their OWN membership rows before any tenant is known (migration 0004).
 *
 * This is what breaks the second chicken-and-egg. `memberships` is the
 * user→tenant index, but it is policied on `tenant_id`, so "which tenant does
 * this user belong to?" was unanswerable — the row holding the answer was
 * invisible without the answer.
 *
 * Deliberately narrow, and narrower since 0006: the self-read is now its own
 * FOR SELECT policy, so `app.user_id` cannot authorise an INSERT, UPDATE or
 * DELETE. Under 0004's FOR ALL shape it could — `USING` governs DELETE, which
 * has no `WITH CHECK` to fall back on, so a session could delete the very
 * membership row the GUC was meant only to reveal.
 *
 * Use it for resolving identity, and `withTenant` for everything that touches
 * tenant data. The value comes from the session, never from request input
 * (iron rule #2).
 */
export async function withUser<T>(
  userId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  const validUserId = assertUuid(userId, "User id");

  return db.transaction(async (tx) => {
    /*
     * NEVER ESTABLISH A BROAD CONTEXT IN ORDER TO NARROW IT WITH POLICY.
     * NARROW THE CONTEXT. (SPEC-0003 C1, founder ruling 1.)
     *
     * Permissive policies are OR'd, so a tenant context left set alongside
     * `app.user_id` does not restrict this read — it WIDENS it, to everything
     * that tenant can see. The self-read policies this executor exists for
     * would then be decoration, and the widening would be invisible: more rows
     * come back, nothing errors, and the page looks right.
     *
     * IT CANNOT FIRE TODAY, and that is stated rather than dressed up. Two facts
     * keep tenant context out of this connection, and both were probed rather
     * than assumed: `withTenant` sets its GUC transaction-locally, so it cannot
     * outlive its own transaction; and a nested `db.transaction` takes a
     * DIFFERENT pooled connection, so it inherits nothing. (An earlier draft of
     * this comment claimed nesting shared a connection via SAVEPOINT. It does
     * not — the probe returned an empty setting.)
     *
     * It is kept because every one of those facts is a property of the current
     * driver and pool, not of this function: a session-scoped `set_config`, a
     * pooling change, a role default, or a move to one connection per request
     * would each make it reachable. When that happens the failure is a widened
     * read that returns MORE rows and errors nowhere — so the assertion turns a
     * silent change in what investors can see into an immediate crash.
     *
     * The test proves it fires by setting a session default on the role, which
     * is what such a connection actually looks like.
     */
    const [context] = (
      await tx.execute(
        sql`select nullif(current_setting('app.tenant_id', true), '') as tenant_id`,
      )
    ).rows as { tenant_id: string | null }[];

    if (context?.tenant_id) {
      throw new TenantContextLeakError(context.tenant_id);
    }

    await tx.execute(sql`select set_config('app.user_id', ${validUserId}, true)`);
    return fn(tx);
  });
}

/**
 * Thrown when `withUser` finds tenant context already established.
 *
 * Loud rather than defensive: the read would still have returned rows — more of
 * them — so silently proceeding is the failure mode this exists to prevent.
 */
export class TenantContextLeakError extends Error {
  readonly name = "TenantContextLeakError";
  constructor(tenantId: string) {
    // The tenant id is not a secret and naming it is what makes the error
    // diagnosable: it says WHICH context leaked in, which is the first question.
    super(
      `withUser ran with app.tenant_id already set (${tenantId}). Investor reads run ` +
        "under withUser ALONE — a tenant context here widens the read instead of " +
        "narrowing it, because permissive policies are OR'd.",
    );
  }
}

/**
 * The anonymous counterpart: sets `app.public_slug` so a visitor with no
 * session can read the ONE marketplace they named (migration 0005).
 *
 * This is the third chicken-and-egg. `/m/[slug]` has no session, so no user, so
 * no membership, so no tenant — and the slug→tenant mapping lives inside the
 * row that tenant context would be needed to read.
 *
 * Deliberately the narrowest of the three:
 *
 *  - the policy it activates is FOR SELECT, so this cannot update or delete;
 *  - it admits exactly the row whose slug the caller already supplied, so it
 *    cannot enumerate and cannot reach any other table;
 *  - unset, it matches nothing, so A6 ("no context, no rows") still holds —
 *    though A6's WORDING had to be amended, because it named only
 *    `app.tenant_id` and this is a third GUC that can produce rows without it.
 *
 * The guard here is weaker than `withTenant`'s on purpose. A tenant id is cast
 * to uuid inside the policy, so a non-UUID fails deep in Postgres — hence A4's
 * pre-flight throw. A slug is compared as text: an unexpected value simply
 * matches no rows. The value is bound as a parameter either way. What is
 * rejected below is nonsense, not injection, and the domain rule for slugs
 * stays where it belongs, in `platform`.
 */
export async function withPublicSlug<T>(
  slug: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > 64) {
    throw new InvalidPublicSlugError(slug);
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.public_slug', ${slug}, true)`);
    return fn(tx);
  });
}

/** Thrown when a public slug is not a plausible identifier. Typed so callers can 404 rather than 500. */
export class InvalidPublicSlugError extends Error {
  readonly name = "InvalidPublicSlugError";
  constructor(received: unknown) {
    // Does not echo the value: it is attacker-controlled and this reaches logs.
    super(`Public slug must be a string of 1–64 characters (received ${typeof received}).`);
  }
}

/**
 * The invitee's counterpart: sets `app.invitation_token_hash` so someone with
 * no session, no membership and no tenant can read the ONE invitation they hold
 * a token for (SPEC-0003 B3, migration 0016).
 *
 * This is the fourth chicken-and-egg, and the sharpest. An invitation is
 * tenant-scoped, but its reader is by definition outside every tenant — the row
 * that would tell you which tenant is the row you need tenant context to read.
 * An email-keyed lookup cannot help: it would have to cross tenants, which
 * `fiamora_app` cannot do and should not be able to.
 *
 * IT CARRIES THE HASH, NOT THE TOKEN. The caller hashes what the invitee
 * presented and passes that. A GUC is visible in `pg_stat_activity` and in any
 * statement log, so putting the raw token there would leak a working credential
 * into exactly the places operators look when debugging. The database stores
 * only the hash too, so a dump yields nothing usable.
 *
 * Narrowest of the four executors, on the same reasoning as `withPublicSlug`:
 *
 *  - the policy it activates is FOR SELECT, so this cannot write;
 *  - it admits exactly the row whose token the caller already holds, so it
 *    cannot enumerate and reaches no other table;
 *  - unset, it matches nothing, so "no context, no rows" still holds.
 *
 * Holding a token is not authorisation to JOIN — it is authorisation to READ
 * the invitation. Redemption additionally requires the signed-in email to match
 * the invited one (B2a), which is what makes an emailed link safe to send at
 * all: forwarded or leaked, it admits nobody it was not addressed to.
 */
export async function withInvitationToken<T>(
  tokenHash: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  const validTokenHash = assertTokenHash(tokenHash);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.invitation_token_hash', ${validTokenHash}, true)`);
    return fn(tx);
  });
}

/**
 * A token's hash as `app.invitation_token_hash` carries it: SHA-256 hex. Compared
 * as text by the policies, so an unexpected value would match no rows rather
 * than fail deep in Postgres — the same guard shape as a slug. What is
 * rejected here is nonsense, not injection: the value is bound either way.
 * One text for `withInvitationToken` and `withTenantMade`'s invitation door.
 */
function assertTokenHash(tokenHash: string): string {
  if (typeof tokenHash !== "string" || !/^[0-9a-f]{64}$/.test(tokenHash)) {
    throw new InvalidInvitationTokenError(tokenHash);
  }
  return tokenHash;
}

/** Thrown when a token hash is not a SHA-256 hex digest. Typed so callers can 404. */
export class InvalidInvitationTokenError extends Error {
  readonly name = "InvalidInvitationTokenError";
  constructor(received: unknown) {
    // Never echoes the value: it derives from a credential and this reaches logs.
    super(`Invitation token hash must be 64 hex characters (received ${typeof received}).`);
  }
}

/**
 * Reads exactly one KYC case, by the hash of the provider reference (SPEC-0003
 * step 3).
 *
 * THE FIFTH CHICKEN-AND-EGG, and structurally the invitation one again. A
 * verification webhook arrives with no session at all — no user, no membership,
 * no tenant — and the row that would tell it which tenant is the row it needs
 * tenant context to read. So the same choreography answers it:
 *
 *   1. the caller presents a provider ref; this admits exactly its case row;
 *   2. that row NAMES its tenant;
 *   3. only then is `withTenant` opened to write.
 *
 * Tenant context is established because the reference proved which tenant, never
 * from anything the caller said. A webhook body is the least trustworthy input
 * in the system — anyone can POST one — so a `tenant_id` field in it would be a
 * forgery surface, and there is deliberately no parameter here to forge.
 *
 * It carries the HASH, for `withInvitationToken`'s reason: a GUC is visible in
 * `pg_stat_activity` and any statement log, and the stored column is a hash too,
 * so neither a session dump nor a table dump yields a usable reference.
 *
 * FOR SELECT only. It cannot write, cannot enumerate, and unset matches nothing.
 */
export async function withProviderRef<T>(
  providerRefHash: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  if (typeof providerRefHash !== "string" || !/^[0-9a-f]{64}$/.test(providerRefHash)) {
    throw new InvalidProviderRefError(providerRefHash);
  }

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.provider_ref_hash', ${providerRefHash}, true)`);
    return fn(tx);
  });
}

/** Thrown when a provider-ref hash is not a SHA-256 hex digest. */
export class InvalidProviderRefError extends Error {
  readonly name = "InvalidProviderRefError";
  constructor(received: unknown) {
    // Never echoes the value, for `InvalidInvitationTokenError`'s reason.
    super(`Provider ref hash must be 64 hex characters (received ${typeof received}).`);
  }
}
