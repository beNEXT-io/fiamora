/**
 * R-15 — THE TEST SUITE IS ALWAYS A GATE (gate chore 1, the order's §4.9;
 * decoys (i) and (ii)).
 *
 * A bare `pnpm test` used to run against whatever `.env` named — the founder's
 * own database included — planting every world's rows there, and
 * `reads.test.ts` ran `delete from chain_service_status` wherever it ran. 5(g)
 * already refused a gate step whose URL named a database the shell did not; it
 * let an ABSENT name through off the gate. For the suite the name is required
 * everywhere: a `globalSetup` judges both URLs before any file runs, as if
 * `CHAIN_GATE` were always set.
 *
 * DRIVEN AS A PERSON WOULD DRIVE IT: a child `vitest run` of the suite's own
 * config — its own `globalSetup`, its own `.env` load — aimed at one small file
 * that writes to the database, with the shell's name taken away (i) or the
 * URLs pointed somewhere else (ii). The harness supplies the environment a
 * person might have, never the refusal.
 *
 * NEVER `fiamora` (the order's §4.9; rule 3): both decoys derive their URLs
 * from the database this suite was itself named for — the Builder's scratch
 * locally, CI's own in CI — and refuse to run against `fiamora` outside CI,
 * because if the refusal regressed the child would plant into whatever it was
 * given. Rule 10: (i) counts rows before and after, and the counts must agree.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(here, "..", "..");
const VITEST = path.join(WEB, "node_modules", "vitest", "vitest.mjs");
/** The one file the child is aimed at: small, and it writes (it plants two tenants and sweeps them). */
const TARGET = "src/db/__tests__/with-tenant.test.ts";
const NOWHERE = "fiamora_nowhere";

const NAMED = process.env.CHAIN_GATE_DATABASE;
const MIGRATION = process.env.MIGRATION_DATABASE_URL;
const APP = process.env.APP_DATABASE_URL;

/** The parent's environment for the child, less what names the gate and what marks a vitest worker. */
function childEnv(overrides) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    // A BARE SHELL: no gate flag of either kind — `CI` too, which the runner sets and a person's shell does not.
    if (key.startsWith("VITEST") || key === "CHAIN_GATE" || key === "CI" || key === "CHAIN_GATE_DATABASE") continue;
    env[key] = value;
  }
  // NO COLOUR: the checks below read the child's text, and a colour code inside "Test Files" would hide it.
  return { ...env, NO_COLOR: "1", FORCE_COLOR: "0", ...overrides };
}

/** One child run of the suite's own config, aimed at TARGET. */
function runSuite(env) {
  const run = spawnSync(process.execPath, [VITEST, "run", TARGET], { cwd: WEB, env, encoding: "utf8", timeout: 120_000 });
  return { code: run.status, out: `${run.stdout ?? ""}\n${run.stderr ?? ""}` };
}

/** A URL pointed at another database: same host, same role, another name. */
function withDatabase(url, name) {
  const next = new URL(url);
  next.pathname = `/${name}`;
  return next.toString();
}

let owner;
/** The rows a planting run would leave: tenants and users, counted whole. */
async function counts() {
  const { rows } = await owner.query(
    "select (select count(*) from tenants)::int as tenants, (select count(*) from users)::int as users",
  );
  return rows[0];
}

describe("R-15 — the test suite is always a gate: a database the shell did not name refuses before any file runs", () => {
  beforeAll(() => {
    expect(NAMED, "this suite runs under a named database — the decoys derive theirs from it").toBeTruthy();
    expect(
      NAMED === "fiamora" && !process.env.CI,
      "the decoys never run against fiamora outside CI — a regressed refusal would plant into it",
    ).toBe(false);
    for (const url of [MIGRATION, APP]) {
      expect(new URL(url).pathname.replace(/^\//, ""), "both URLs name the database the shell named").toBe(NAMED);
    }
    owner = new pg.Pool({ connectionString: MIGRATION });
  });

  afterAll(async () => {
    await owner?.end();
  });

  it(
    "(i) refuses a run whose shell names no database — CHAIN_GATE unset as well — in one sentence, and nothing runs or is written",
    async () => {
      const before = await counts();
      const { code, out } = runSuite(childEnv({}));
      expect(code, out).not.toBe(0);
      expect(out).toContain("NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME");
      expect(out).toContain("the test suite is always a gate");
      expect(out, "no file ran").not.toMatch(/Test Files\s+\d/);
      expect(out, "the sentence names no URL").not.toContain("postgres://");
      expect(await counts(), "rule 10: the run wrote nothing").toEqual(before);
    },
    120_000,
  );

  it(
    "(ii) refuses a mismatch — the shell names the gate's database, the URLs name another — and attempts no connection",
    () => {
      const { code, out } = runSuite(
        childEnv({
          CHAIN_GATE_DATABASE: NAMED,
          MIGRATION_DATABASE_URL: withDatabase(MIGRATION, NOWHERE),
          APP_DATABASE_URL: withDatabase(APP, NOWHERE),
        }),
      );
      expect(code, out).not.toBe(0);
      expect(out).toContain(`CHAIN_GATE_DATABASE=${NAMED}`);
      expect(out).toContain(`resolves to ${NOWHERE}`);
      expect(out, "no connection was attempted").not.toContain(`database "${NOWHERE}" does not exist`);
      expect(out, "no file ran").not.toMatch(/Test Files\s+\d/);
      expect(out, "the sentence names no URL").not.toContain("postgres://");
    },
    120_000,
  );
});
