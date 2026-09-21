/**
 * Replays the database from migration `0000`.
 *
 * WHY THIS EXISTS AS A SCRIPT. "Replayed from 0000, exit codes checked" has been
 * the standard for every verification run in this repo, and it was a remembered
 * sequence of psql commands — which means the phrase in a PR body asserted
 * something no object could be pointed at. The verification chain (`pnpm chain`)
 * calls this, so "from 0000" is now run rather than recalled.
 *
 * WHAT IT DROPS, AND WHY BOTH. `public` holds the application's tables;
 * `drizzle` holds drizzle-kit's own ledger of which migrations have been
 * applied. Dropping only the first leaves the ledger claiming everything is
 * already applied, and the "replay" then applies nothing at all — a no-op that
 * looks exactly like a success.
 *
 * The runtime role is deliberately NOT dropped. It is cluster-level, migration
 * `0001` creates it behind an existence check, and its local password comes from
 * environment setup (`infra/db/init/01-app-role.sh`) rather than from migration
 * history, where a credential would be a committed secret (iron rule 6).
 *
 * ONE STATEMENT PER ROUND TRIP, so a failure is isolated and attributable to the
 * statement that caused it rather than to a batch. (Not the transaction-block
 * rule — that governs `DROP DATABASE`, and this drops schemas, which have no
 * such restriction.)
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";

import { sourceOf, targetLine, verdict } from "./_gate-target.mjs";

// READ BEFORE `.env` IS LOADED, so the source can be told: `loadEnvFile` sets
// only absent keys, so a value present here came from the shell (PR 9b, 5(g)).
const fromShell = process.env.MIGRATION_DATABASE_URL;
// AND THE SHELL'S NAME AND THE GATE FLAG, for the same reason (PR 10, item 8):
// only the shell can name the database this script may drop.
const named = process.env.CHAIN_GATE_DATABASE;
const underGate = process.env.CHAIN_GATE === "1" || Boolean(process.env.CI);
if (existsSync(".env")) process.loadEnvFile(".env");

const FORCE = process.argv.includes("--force");
// `--dry-run`: say what this run would do, and do nothing — no connection, no
// drop, no migrate. The refusal half is exercised through it without a database.
const DRY_RUN = process.argv.includes("--dry-run");
const url = process.env.MIGRATION_DATABASE_URL;

if (!url) {
  console.error(
    "\n✗ REPLAY REFUSED: MIGRATION_DATABASE_URL is not set. Migrations run as the " +
      "owner role (ADR-0010); there is no fallback.\n",
  );
  process.exit(1);
}

/*
 * THE REFUSAL RAIL.
 *
 * This script drops schemas on whatever its URL points at. Today that is always
 * a local container — and the day it is not is exactly the day nobody is
 * thinking about it. So the destination is checked rather than assumed, and the
 * refusal names the host it declined so the message is diagnosable rather than
 * merely obstructive.
 *
 * `--force` exists because a deliberate operator on a throwaway cloud cluster is
 * a real case; making them type it is the point.
 *
 * WHAT IT IS NOT. This reads the URL's hostname, so it is a guard against a
 * stale environment variable — not a proof about the destination. A port-forward
 * or SSH tunnel listening on localhost passes it while pointing anywhere at all.
 * Stated because a rail described as if it were a proof is worse than no rail:
 * it invites exactly the trust it cannot carry.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", ""]);
const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
const database = new URL(url).pathname.replace(/^\//, "") || "(default database)";

if (!LOCAL_HOSTS.has(host) && !FORCE) {
  console.error(
    `\n✗ REPLAY REFUSED: target host is \`${host}\`, which is not local.\n\n` +
      "  This script DROPS the `public` and `drizzle` schemas — every table and\n" +
      "  every row. It refuses a non-local target so that a stale environment\n" +
      "  variable cannot turn a routine verification run into an outage.\n\n" +
      "  If you genuinely mean it — a throwaway cluster you own — re-run with --force.\n",
  );
  process.exit(1);
}

/*
 * SAID BEFORE IT IS DONE (SPEC-0004 P47).
 *
 * The first line this script printed used to be "replayed: schemas dropped" —
 * after the fact. Under `pnpm gate chain` that made the destructive step the
 * one step that announced itself only once nothing could be undone. So the
 * intent is named here, before the connection is even opened: on STDERR, so a
 * `| tail` or a captured stdout cannot hide it, and naming the host and
 * database so a reader can tell which rows are about to go. The refusal rail
 * above still runs first — a non-local target is declined before this prints.
 * `gate-boundary.test.mjs` asserts the order against this file's source.
 */
// THE GATE SAYS WHICH DATABASE, AND FROM WHERE, before the step that cannot be
// undone announces itself. The name and the source — never the URL (5(g)).
const source = sourceOf(fromShell, url);
console.error(`\n  ${targetLine("gate", url, source)}`);

// THE REFUSAL, BEFORE THE DROP — the drop is the dangerous half (5(g), PR 10
// item 8). Under the gate the shell must have named this database; everywhere,
// a URL resolving to another database is declined here, before the connection.
const named_ok = verdict(named, url, source, underGate);
if (!named_ok.ok) {
  console.error(`\n✗ REPLAY REFUSED: ${named_ok.reason}\n`);
  process.exit(1);
}

if (DRY_RUN) {
  console.log(
    `  dry run: would drop schemas public and drizzle on ${host || "localhost"}/${database} ` +
      `and replay from 0000 — nothing done`,
  );
  process.exit(0);
}

console.error(
  `\n  db:replay — DROPPING schemas public and drizzle on ${host || "localhost"}/${database}, ` +
    `then replaying from 0000 — every local row goes\n`,
);

const client = new Client({ connectionString: url });
await client.connect();

try {
  for (const statement of [
    "drop schema if exists public cascade",
    "drop schema if exists drizzle cascade",
    "create schema public",
  ]) {
    await client.query(statement);
  }
  console.log(`  replayed: schemas dropped and recreated on ${host || "localhost"}`);
} finally {
  await client.end();
}

const migrate = spawnSync("pnpm", ["exec", "drizzle-kit", "migrate"], {
  cwd: path.resolve(import.meta.dirname, ".."),
  stdio: "inherit",
  env: process.env,
});

if (migrate.status !== 0) {
  console.error("\n✗ REPLAY FAILED: migrations did not apply cleanly.\n");
  process.exit(migrate.status ?? 1);
}

console.log("  replayed: migrations applied from 0000");
