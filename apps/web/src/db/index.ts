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

let drizzle_: ReturnType<typeof drizzle<typeof schema>> | undefined;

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
  const { rows } = await pool().query<{
    current_user: string;
    rolsuper: boolean;
    rolbypassrls: boolean;
  }>(
    `select current_user, rolsuper, rolbypassrls
       from pg_roles where rolname = current_user`,
  );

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
 * The identity counterpart to `withTenant`: sets `app.user_id` so a user can
 * read their OWN membership rows before any tenant is known (migration 0004).
 *
 * This is what breaks the second chicken-and-egg. `memberships` is the
 * user→tenant index, but it is policied on `tenant_id`, so "which tenant does
 * this user belong to?" was unanswerable — the row holding the answer was
 * invisible without the answer.
 *
 * Deliberately narrow. The policy admits self-reads only; WITH CHECK stays
 * tenant-scoped, so this cannot be used to create a membership. Use it for
 * resolving identity, and `withTenant` for everything that touches tenant data.
 * The value comes from the session, never from request input (iron rule #2).
 */
export async function withUser<T>(
  userId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  const validUserId = assertUuid(userId, "User id");

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${validUserId}, true)`);
    return fn(tx);
  });
}
