import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

export const db = drizzle(pool, { schema });

/**
 * Tenancy rule (ADR-0004): every query that touches tenant-scoped tables runs
 * inside `withTenant`, which sets the `app.tenant_id` GUC that RLS policies
 * check. Handlers receive a scoped executor — never the raw `db` — for
 * tenant-scoped work.
 */
export async function withTenant<T>(
  tenantId: string,
  fn: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(`select set_config('app.tenant_id', '${tenantId.replaceAll("'", "")}', true)`);
    return fn(tx);
  });
}
