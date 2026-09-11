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
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { databaseName, sourceOf, targetLine } from "../_gate-target.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPLAY = path.join(here, "..", "db-replay.mjs");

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
});
