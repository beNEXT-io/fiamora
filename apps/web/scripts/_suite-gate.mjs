/**
 * R-15 — THE TEST SUITE IS ALWAYS A GATE (gate chore 1, the order's §4.9 and
 * its addendum 1, ruling 1). Vitest's `globalSetup`: it runs once, in the main
 * process, before any file is collected.
 *
 * A bare `pnpm test` used to run against whatever `.env` named — the founder's
 * own database among them — planting every world's rows, and `reads.test.ts`
 * deleting `chain_service_status` wherever it ran. 5(g) refused a gate step
 * whose URL named a database the shell had not; off the gate it let an absent
 * name through. The suite takes no "off": it judges both URLs with `verdict`'s
 * `underGate` always true, so an absent name refuses as surely as a mismatch,
 * `CHAIN_GATE` set or not.
 *
 * THE ORDER OF READING IS THE POINT, as in db-replay.mjs: the URLs and the
 * name are read from the shell BEFORE `.env` loads (`process.loadEnvFile` sets
 * only absent keys), so the source can be told and a line in a file can never
 * name the database. One `verdict` (rule 9), told which variable it judges.
 *
 * THE REFUSAL is the reason, one sentence on stderr, flushed, then exit 1:
 * nothing collected, nothing connected, no URL printed.
 */
import { shellGateDatabaseThenEnv, sourceOf, verdict } from "./_gate-target.mjs";

const JUDGED = ["MIGRATION_DATABASE_URL", "APP_DATABASE_URL"];

export default async function suiteGate() {
  const fromShell = Object.fromEntries(JUDGED.map((variable) => [variable, process.env[variable]]));
  const named = shellGateDatabaseThenEnv();
  for (const variable of JUDGED) {
    const url = process.env[variable];
    // An unset URL names no database — judged as smoke.mjs judges one, never skipped.
    const judged = verdict(named, url ?? "postgres://unset/unset", sourceOf(fromShell[variable], url), true, variable);
    if (!judged.ok) {
      await new Promise((resolve) => process.stderr.write(`\n✗ ${judged.reason}\n\n`, resolve));
      process.exit(1);
    }
  }
}
