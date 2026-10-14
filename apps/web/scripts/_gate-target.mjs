/**
 * THE GATE SAYS WHICH DATABASE IT IS ABOUT TO TOUCH — by name and by source,
 * never by URL.
 *
 * Register item 5(g) of Sitting Five (PR 9b, the architect's §6): with both
 * database URLs present in `.env`, a scratch run that forgot to override them
 * fell through to the shared database SILENTLY, and nothing on the terminal
 * said which database the gate had chosen. The founder's sealed checkpoint
 * database was one forgotten variable away from a replay. So the gate's first
 * database step prints, before it touches anything:
 *
 *     gate database : fiamora_scratch (from the shell)
 *
 * The name, and where the URL came from. Never the URL — it carries a password,
 * and this line lands in every gate log and every pasted report.
 *
 * `process.loadEnvFile` sets only ABSENT keys (measured on Node 24, see the
 * README's scratch-database recipe), so a value that was present BEFORE the
 * load came from the shell; one that appeared only after it came from `.env`.
 * That distinction is the whole point of the line: "from the shell" is the
 * recipe working, "from .env" is the fall-through the seal forbids.
 *
 * Refusing the fall-through (rather than saying it) is PR 10's.
 */

import { existsSync } from "node:fs";

/** The database a URL points at — its path segment, and nothing else. */
export function databaseName(url) {
  const pathname = new URL(url).pathname.replace(/^\//, "");
  return pathname || "(default database)";
}

/**
 * Where a variable came from. `shellValue` is the reading taken BEFORE `.env`
 * was loaded; `loadedValue` the reading after. An empty string in the shell is
 * treated as unset, which is what `loadEnvFile` does too.
 */
export function sourceOf(shellValue, loadedValue) {
  if (shellValue) return "from the shell";
  if (loadedValue) return "from .env";
  return "unset";
}

/** The line itself: `<step> database : <name> (<source>)`. */
export function targetLine(step, url, source) {
  return `${step} database : ${databaseName(url)} (${source})`;
}

/**
 * 5(g) — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME (PR 10, item 8).
 * `expected` is CHAIN_GATE_DATABASE as the SHELL set it; `url` is the step's
 * URL and `source` where it came from. Under the gate the name is required
 * and must equal the URL's database; off the gate a mismatch refuses too, and
 * an absence keeps the print. The reason names the rule, both names and the
 * source — never the URL, which carries a password.
 *
 * `variable` is the URL's own name, said in the mismatch sentence (gate chore
 * 1, addendum 1, ruling 1): the test suite judges two URLs, and a refusal that
 * named the other one would be right about the act and wrong about the cause.
 * It defaults to `MIGRATION_DATABASE_URL`, so every caller before it reads as
 * it did. The absent-name sentence gains a clause when no gate flag is set —
 * the suite's case, which passes `underGate` true whatever the shell says
 * (R-15): the test suite is always a gate, and has no "off" to run.
 */
export function verdict(expected, url, source, underGate, variable = "MIGRATION_DATABASE_URL") {
  const name = (expected ?? "").trim();
  if (!name) {
    if (!underGate) return { ok: true };
    const flagged = process.env.CHAIN_GATE === "1" || Boolean(process.env.CI);
    return {
      ok: false,
      reason: flagged
        ? "R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME. CHAIN_GATE=1 (or CI) is set " +
          "and CHAIN_GATE_DATABASE is not: name the database the gate may touch " +
          "(CHAIN_GATE_DATABASE=fiamora_scratch, see services/chain/README.md, the scratch-database " +
          "recipe), or run off the gate."
        : "R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME. CHAIN_GATE is not set, but " +
          "the test suite is always a gate (R-15), and CHAIN_GATE_DATABASE is not set: name the " +
          "database the suite may touch (CHAIN_GATE_DATABASE=fiamora_scratch with the scratch URLs, " +
          "see services/chain/README.md, the scratch-database recipe). Nothing ran.",
    };
  }
  const resolved = databaseName(url);
  if (resolved === name) return { ok: true };
  return {
    ok: false,
    reason:
      `R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME. The shell named ` +
      `CHAIN_GATE_DATABASE=${name}, but ${variable} resolves to ${resolved} (${source}). ` +
      `Nothing was touched. Set the URLs to ${name} (services/chain/README.md, the scratch-database ` +
      `recipe) or name the database you mean.`,
  };
}


/**
 * THE SHELL'S NAME FOR THE GATE'S DATABASE, TAKEN BEFORE `.env` LOADS (5(g);
 * W2 addendum 2, #4). `process.loadEnvFile` sets only absent keys, so what
 * `CHAIN_GATE_DATABASE` holds before the load is the shell's — and a line in
 * a file must never be able to name a database for a sweep or a plant. Reads
 * the shell's value, THEN loads the file, and returns the shell's value or
 * undefined. `db-replay.mjs` and the fixture take it this way inline; smoke
 * takes it through here, so the order is one definition a test can run.
 */
export function shellGateDatabaseThenEnv(file = ".env") {
  const named = process.env.CHAIN_GATE_DATABASE;
  if (existsSync(file)) process.loadEnvFile(file);
  return named;
}
