import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";
import * as schema from "./schema";
import { assertTenantId } from "./tenant-id";

export { InvalidTenantIdError, isTenantId, assertTenantId } from "./tenant-id";

/**
 * Runtime connections use APP_DATABASE_URL — the least-privilege, RLS-subject
 * `fiamora_app` role (ADR-0010). Migrations use MIGRATION_DATABASE_URL and the
 * owner role; that URL must never reach running application code.
 *
 * There is deliberately NO fallback to a bare DATABASE_URL. A fallback is
 * exactly how a mis-wired runtime silently reconnects as the owner and reopens
 * the hole ADR-0010 closes — so an unset variable is a startup failure, not a
 * degraded mode.
 */
const appDatabaseUrl = process.env.APP_DATABASE_URL;
if (!appDatabaseUrl) {
  throw new Error(
    "APP_DATABASE_URL is not set. The runtime connects as the least-privilege " +
      "role (ADR-0010); there is no DATABASE_URL fallback. Run `pnpm db:migrate` " +
      "first in a fresh environment — it creates the fiamora_app role.",
  );
}

/** The only runtime Pool. Do not construct `new Pool()` anywhere else. */
const pool = new Pool({ connectionString: appDatabaseUrl });

export const db = drizzle(pool, { schema });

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
  const { rows } = await pool.query<{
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
