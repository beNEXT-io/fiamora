/**
 * THE GATE SAYS WHICH DATABASE IT IS ABOUT TO TOUCH — by name and by source,
 * never by URL (PR 9b, the architect's §6 on register item 5(g)).
 *
 * Why this exists: with both database URLs present in a `.env`, a scratch run
 * that forgot to override them fell through to the shared database SILENTLY —
 * the founder's sealed checkpoint database was one forgotten variable away from
 * a replay, and nothing printed which database the gate had chosen. So the
 * gate's first database step now says, before it touches anything, the NAME of
 * the database and WHERE the URL came from — the shell, or the `.env` file.
 * The URL itself carries a password and never prints.
 *
 * The guard against the fall-through itself (refusing, not just saying) is PR
 * 10's; this commit is the print line, and this file proves its shape.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import { spawnSync } from "node:child_process";

import { databaseName, sourceOf, targetLine, verdict } from "../_gate-target.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPLAY = path.join(here, "..", "db-replay.mjs");
const SMOKE = path.join(here, "..", "smoke.mjs");
const GATE_TARGET = pathToFileURL(path.join(here, "..", "_gate-target.mjs")).href;

const URL_WITH_SECRET = "postgres://fiamora:hunter2@localhost:5432/fiamora_scratch?sslmode=disable";

describe("the gate's database print line", () => {
  it("names the database and the source, never the URL", () => {
    const line = targetLine("gate", URL_WITH_SECRET, "from the shell");
    expect(line).toBe("gate database : fiamora_scratch (from the shell)");
    // THE NEGATIVE HALF IS THE POINT: a line that leaked the URL would put the
    // password in every gate log and every pasted report.
    expect(line).not.toContain("hunter2");
    expect(line).not.toContain("localhost");
    expect(line).not.toContain("postgres://");
  });

  it("reads the name from the URL's path alone", () => {
    expect(databaseName("postgres://u:p@h:1/fiamora")).toBe("fiamora");
    expect(databaseName("postgres://u:p@h:1/fiamora?x=1")).toBe("fiamora");
    expect(databaseName("postgres://u:p@h:1")).toBe("(default database)");
  });

  it("says the shell when the shell set it, and .env only when the shell did not", () => {
    // `process.loadEnvFile` sets only ABSENT keys, so a value present before the
    // load came from the shell — that is the distinction the seal depends on.
    expect(sourceOf("postgres://shell", "postgres://shell")).toBe("from the shell");
    expect(sourceOf(undefined, "postgres://env")).toBe("from .env");
    expect(sourceOf("", "postgres://env")).toBe("from .env");
    expect(sourceOf(undefined, undefined)).toBe("unset");
  });

  it("is printed by db:replay before the DROPPING announcement", () => {
    // The order guard, on the source, the way gate-boundary.test.mjs guards
    // the DROPPING line itself: the name must be on the terminal before the
    // step that cannot be undone announces itself.
    const src = readFileSync(REPLAY, "utf8");
    const target = src.search(/targetLine\(\s*"gate"/);
    const dropping = src.search(/console\.error\([^;]*DROPPING/);
    expect(target, "db:replay must print the gate's target line").toBeGreaterThan(-1);
    expect(dropping).toBeGreaterThan(-1);
    expect(target, "the target line comes before the DROPPING announcement").toBeLessThan(dropping);
    // And the shell reading is taken BEFORE the .env load, or the source is a lie.
    const shellRead = src.search(/process\.env\.MIGRATION_DATABASE_URL/);
    const envLoad = src.search(/process\.loadEnvFile/);
    expect(shellRead, "the shell value is read before .env is loaded").toBeLessThan(envLoad);
  });

  /**
   * 5(g) — THE REFUSAL HALF (PR 10, item 8). `CHAIN_GATE_DATABASE=<name>` on
   * the shell is compared with the migration URL's database BEFORE the DROP,
   * because the drop is the dangerous half. Under the gate the name is
   * required; a mismatch refuses everywhere; absence off the gate keeps the
   * print. `--dry-run` says what the replay would do and does nothing: no
   * connection, no drop, no migrate.
   */
  it("verdict: the shell's name must match the URL's database", () => {
    const scratch = "postgres://fiamora:hunter2@localhost:5432/fiamora_scratch";
    expect(verdict("fiamora_scratch", scratch, "from the shell", true)).toEqual({ ok: true });
    const missing = verdict(undefined, scratch, "from the shell", true);
    expect(missing.ok).toBe(false);
    expect(missing.reason).toMatch(/^R51/);
    expect(missing.reason).toContain("CHAIN_GATE_DATABASE");
    const mismatch = verdict("fiamora_scratch", "postgres://fiamora:hunter2@localhost:5432/fiamora", "from .env", true);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reason).toContain("fiamora_scratch");
    expect(mismatch.reason).toContain("fiamora (from .env)");
    expect(mismatch.reason).not.toContain("hunter2");
    // Off the gate: a mismatch still refuses; an absence keeps today's print.
    expect(verdict("fiamora_scratch", "postgres://fiamora:x@localhost:5432/fiamora", "from .env", false).ok).toBe(false);
    expect(verdict(undefined, "postgres://fiamora:x@localhost:5432/fiamora", "from .env", false)).toEqual({ ok: true });
  });

  /**
   * GATE CHORE 1, ADDENDUM 1, RULING 1 — THE MISMATCH SENTENCE NAMES THE
   * VARIABLE IT JUDGED. The suite judges two URLs; a sentence that named
   * `MIGRATION_DATABASE_URL` when the app URL was the one that missed would
   * refuse correctly and lie about why. The variable is read back out of the
   * reason: the fifth argument's, and the default for every existing caller.
   */
  it("verdict: the mismatch sentence names the variable judged — the fifth argument, MIGRATION_DATABASE_URL by default", () => {
    const other = "postgres://fiamora:hunter2@localhost:5432/fiamora_other";
    const app = verdict("fiamora_scratch", other, "from the shell", true, "APP_DATABASE_URL");
    expect(app.ok).toBe(false);
    expect(app.reason).toContain("APP_DATABASE_URL resolves to fiamora_other (from the shell)");
    expect(app.reason).not.toContain("MIGRATION_DATABASE_URL");
    expect(app.reason).not.toContain("hunter2");
    const byDefault = verdict("fiamora_scratch", other, "from the shell", true);
    expect(byDefault.reason).toContain("MIGRATION_DATABASE_URL resolves to fiamora_other (from the shell)");
  });

  /**
   * R-15 — THE SUITE IS ALWAYS A GATE (§4.9). The absent-name sentence gains
   * its clause when no gate flag is set — the suite's case, where `underGate`
   * is true whatever the shell says — and reads exactly as before when one is.
   */
  it("verdict: an absent name with no gate flag says the test suite is always a gate; with a flag, the sentence is today's", () => {
    const scratch = "postgres://fiamora:hunter2@localhost:5432/fiamora_scratch";
    const saved = { CHAIN_GATE: process.env.CHAIN_GATE, CI: process.env.CI };
    try {
      delete process.env.CHAIN_GATE;
      delete process.env.CI;
      const suite = verdict(undefined, scratch, "from the shell", true);
      expect(suite.ok).toBe(false);
      expect(suite.reason).toMatch(/^R51/);
      expect(suite.reason).toContain("the test suite is always a gate");
      expect(suite.reason).not.toContain("or run off the gate");
      process.env.CHAIN_GATE = "1";
      const gate = verdict(undefined, scratch, "from the shell", true);
      expect(gate.reason).toContain("CHAIN_GATE=1 (or CI) is set");
      expect(gate.reason).not.toContain("the test suite is always a gate");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  const dryRun = (env) =>
    spawnSync("node", [REPLAY, "--dry-run"], {
      cwd: path.join(here, "..", ".."),
      encoding: "utf8",
      // PORT 1: nothing listens there. A dry run that connected would fail
      // loudly here, so a clean exit is proof that it did not.
      env: { ...process.env, MIGRATION_DATABASE_URL: "postgres://fiamora:x@localhost:1/fiamora_scratch", CHAIN_GATE: "1", ...env },
    });

  it("db:replay --dry-run refuses a database the shell did not name, before any DROP", () => {
    const r = dryRun({ CHAIN_GATE_DATABASE: "fiamora" });
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/REPLAY REFUSED/);
    expect(r.stderr).toContain("fiamora_scratch");
    expect(r.stderr).not.toMatch(/DROPPING/);
  });

  it("db:replay --dry-run under the gate requires the name", () => {
    const r = dryRun({ CHAIN_GATE_DATABASE: "" });
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/REPLAY REFUSED/);
    expect(r.stderr).toContain("CHAIN_GATE_DATABASE");
  });

  it("db:replay --dry-run with the right name prints the target and does nothing", () => {
    const r = dryRun({ CHAIN_GATE_DATABASE: "fiamora_scratch" });
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(r.stderr).toContain("gate database : fiamora_scratch (from the shell)");
    expect(r.stdout + r.stderr).toMatch(/dry run/);
    expect(r.stderr).not.toMatch(/DROPPING/);
  });

  /**
   * W2 ADDENDUM 2, #4 — THE SHELL NAMES THE GATE'S DATABASE, READ BEFORE `.env`.
   * Smoke plants an on-chain id and holds the cursor only on the database the
   * shell names as the gate's; a `CHAIN_GATE_DATABASE=` line in a `.env` must
   * never stand in for the shell (`services/chain/README.md`: "set on the shell
   * and nowhere else"). The helper is run as smoke runs it, in a directory
   * whose `.env` names a database — and the shell's value, or none, decides.
   */
  it("shellGateDatabaseThenEnv: a .env naming CHAIN_GATE_DATABASE is loaded, and ignored — the shell's value, or none, decides", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "w2-gate-target-"));
    try {
      writeFileSync(path.join(dir, ".env"), "CHAIN_GATE_DATABASE=fiamora\n");
      const run = (env) => {
        const r = spawnSync(
          "node",
          [
            "--input-type=module",
            "-e",
            `import { shellGateDatabaseThenEnv } from ${JSON.stringify(GATE_TARGET)}; const named = shellGateDatabaseThenEnv(); console.log(JSON.stringify({ named: named ?? null, loaded: process.env.CHAIN_GATE_DATABASE ?? null }));`,
          ],
          { cwd: dir, encoding: "utf8", env },
        );
        expect(r.status, r.stderr).toBe(0);
        return JSON.parse(r.stdout);
      };
      const bare = { PATH: process.env.PATH };
      // THE FILE IS LOADED — and names nothing for the gate.
      expect(run(bare)).toEqual({ named: null, loaded: "fiamora" });
      // THE SHELL'S NAME WINS, as `loadEnvFile` leaves a present key alone.
      expect(run({ ...bare, CHAIN_GATE_DATABASE: "fiamora_scratch" })).toEqual({ named: "fiamora_scratch", loaded: "fiamora_scratch" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("smoke takes CHAIN_GATE_DATABASE only through shellGateDatabaseThenEnv — no read of its own, no .env load of its own (addendum 2, #4)", () => {
    // READ FROM THE LIVE SCRIPT (rule 15), comments stripped first: smoke's own prose names the variable.
    const code = readFileSync(SMOKE, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(code, "smoke takes the shell's name through the helper").toMatch(/shellGateDatabaseThenEnv\(\)/);
    expect(code, "no read of the variable after .env could have set it").not.toMatch(/process\.env\.CHAIN_GATE_DATABASE/);
    expect(code, "no .env load but the helper's").not.toMatch(/process\.loadEnvFile/);
    // AND THE HELPER IS CALLED BEFORE SMOKE READS ANY DATABASE URL — the order the shell's reading depends on.
    expect(code.search(/shellGateDatabaseThenEnv\(\)/)).toBeLessThan(code.search(/process\.env\.MIGRATION_DATABASE_URL/));
  });
});
