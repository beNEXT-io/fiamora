import { existsSync } from "node:fs";
import pg from "pg";
import type { Pool } from "pg";
import { afterAll } from "vitest";

/**
 * Load .env for local runs so the integration tests find APP_DATABASE_URL and
 * MIGRATION_DATABASE_URL. CI supplies both as workflow env instead, hence the
 * existsSync guard.
 *
 * process.loadEnvFile is Node's built-in (>= 22) — no dotenv dependency, and
 * `.nvmrc` already pins Node 24.
 */
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

/**
 * R-20 — WHAT THE SUITE CAN SEE AFTER EVERY FILE (gate chore 1, the order's
 * §4.10). Every file runs in its own process (vitest's `forks` pool,
 * isolated), so a client one file leaves open dies with it; a stall that
 * crosses files has to live on the server. Two instruments, neither changing
 * a timeout:
 *
 *  (a) IN THIS FILE'S PROCESS — the runtime pool's counts and every pool
 *      `ownerPool()` made. A client still checked out when the file ends is
 *      the file's own leak, and FAILS it by name; an owner pool left open
 *      (idle) is closed here.
 *  (b) ON THE SERVER — `pg_stat_activity` for the gate's database, less this
 *      process's backends (tagged by `application_name`, below) and the
 *      reading's own, and the locks not granted there. PRINTED under the
 *      file's name; never failing.
 *
 * Registered in the setup file, so with vitest's stacked hooks it runs after
 * the file's own `afterAll` has ended what it opened. IT IMPORTS NO APP MODULE
 * UP FRONT: a module the setup loads is cached before the file's own `vi.mock`
 * applies (boot-failures.test.ts mocks `pg` under `@/db`). The owner pools are
 * read from their process-global registry; `@/db` is imported inside the hook,
 * after the file has run.
 */
const TAG = `vitest:${process.pid}`;
// Every connection this file's process opens carries the tag (node-postgres
// reads PGAPPNAME as its default `application_name`), so the server read can
// tell this process's backends from anyone else's.
process.env.PGAPPNAME = TAG;

afterAll(async (file) => {
  const name = file.name;
  const { poolCounts } = await import("@/db");
  const app = poolCounts();
  const registry = (globalThis as Record<symbol, unknown>)[Symbol.for("fiamora.test.ownerPools")] as Set<Pool> | undefined;
  const open = [...(registry ?? [])].filter((pool) => !pool.ended);
  const appOut = app ? app.total - app.idle : 0;
  const ownerOut = open.reduce((n, pool) => n + (pool.totalCount - pool.idleCount), 0);

  let server = "server read failed";
  const details: string[] = [];
  const reader = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL, application_name: `${TAG}:r20` });
  try {
    await reader.connect();
    const backends = await reader.query(
      `select pid, coalesce(application_name, '') as app, coalesce(state, '') as state,
              coalesce(wait_event_type || ':' || wait_event, '') as waiting, left(coalesce(query, ''), 80) as query
         from pg_stat_activity
        where datname = current_database() and pid <> pg_backend_pid()
          and coalesce(application_name, '') not like $1`,
      [`${TAG}%`],
    );
    const locks = await reader.query(
      `select l.pid, l.locktype, l.mode, coalesce(l.relation::regclass::text, '') as relation
         from pg_locks l
        where not l.granted
          and (l.database is null or l.database = (select oid from pg_database where datname = current_database()))`,
    );
    server = `${backends.rowCount} other backend(s), ${locks.rowCount} ungranted lock(s)`;
    for (const b of backends.rows) details.push(`  backend ${b.pid} [${b.app}] ${b.state} ${b.waiting} — ${b.query}`);
    for (const l of locks.rows) details.push(`  waiting lock ${l.pid} ${l.locktype} ${l.mode} ${l.relation}`);
  } catch (e) {
    server = `server read failed: ${e instanceof Error ? e.message : String(e)}`;
  } finally {
    await reader.end().catch(() => {});
  }

  console.log(
    `R-20 · ${name} · pools: app ${appOut} out of ${app?.total ?? 0}, owner ${ownerOut} out across ${open.length} open · server: ${server}` +
      (details.length > 0 ? `\n${details.join("\n")}` : ""),
  );

  if (appOut + ownerOut > 0) {
    throw new Error(
      `R-20 — ${name} ends with ${appOut + ownerOut} checked-out database client(s) ` +
        `(app ${appOut}, owner ${ownerOut}): the file's own leak (gate chore 1, §4.10 (a)).`,
    );
  }
  // Idle and open: closed here, so the process can end and nothing is left to the server.
  await Promise.all(open.map((pool) => pool.end().catch(() => {})));
});
