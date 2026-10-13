/**
 * THE DBML PARITY GUARD — SPEC-0004 PR 9, P10, P11, P12 (Checkpoint D · 23).
 *
 * `docs/schema/fiamora-schema.dbml` is GENERATED from the latest drizzle
 * snapshot by `docs/schema/gen_dbml.py`; a schema that moved without the
 * document moving is a document that lies. So this regenerates and diffs.
 *
 * READ FROM THE LIVE TREE (rule 15): the latest snapshot is whichever the
 * drizzle journal names last; the basis label is read out of the committed
 * file's own header (it is provenance, not schema) and must name that snapshot
 * and its real sha256; the security ledger is parsed out of the generator's
 * source and checked against every security statement in the migration SQL.
 *
 * P11 — ONE TRAILING NEWLINE IS NORMALISED ON BOTH SIDES before the diff: a
 * file's trailing newline is not content (founder addition 3, plan §7). This
 * guard compares two files — the generator's output and the committed one — so
 * the normalisation stands on its own ground; rule 31, said right by gate
 * chore 1, governs a body FETCHED from the API, which is read JSON-decoded and
 * compared as stored. Its mutation proves BOTH halves: one trailing byte must
 * not fail it, and a changed column must.
 *
 * R51 — the generator needs Python. Under the gate (`CHAIN_GATE=1` or `CI`) a
 * missing `python3` FAILS this test; off the gate it skips and says so.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..", "..");
const DRIZZLE = path.join(repoRoot, "apps", "web", "drizzle");
const GENERATOR = path.join(repoRoot, "docs", "schema", "gen_dbml.py");
const COMMITTED = path.join(repoRoot, "docs", "schema", "fiamora-schema.dbml");

const UNDER_GATE = process.env.CHAIN_GATE === "1" || Boolean(process.env.CI);

/** The latest snapshot, as the journal names it — never a hardcoded number. */
function latestSnapshot() {
  const journal = JSON.parse(readFileSync(path.join(DRIZZLE, "meta", "_journal.json"), "utf8"));
  const last = journal.entries.at(-1);
  const name = `${String(last.idx).padStart(4, "0")}_snapshot.json`;
  const file = path.join(DRIZZLE, "meta", name);
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  return { name, file, sha256 };
}

/** P11: at most one trailing newline stripped from each side. */
const normalised = (text) => text.replace(/\n$/, "");

function python() {
  const probe = spawnSync("python3", ["--version"], { encoding: "utf8" });
  return probe.status === 0;
}

/** Runs the generator with the committed file's own basis label. */
function regenerate(basis) {
  const snap = latestSnapshot();
  const run = spawnSync("python3", [GENERATOR, snap.file, basis], { encoding: "utf8", maxBuffer: 1 << 24 });
  expect(run.status, `gen_dbml.py failed: ${run.stderr}`).toBe(0);
  return run.stdout;
}

describe("SPEC-0004 P10–P12: the DBML is the schema", () => {
  const committed = readFileSync(COMMITTED, "utf8");
  const basisLine = committed.split("\n").find((l) => l.startsWith("// Basis: "));
  const basis = basisLine?.slice("// Basis: ".length) ?? "";

  it("names the latest snapshot and its real sha256 in its basis line", () => {
    const snap = latestSnapshot();
    expect(basisLine, "the committed file must carry a `// Basis:` header").toBeTruthy();
    expect(basis, `the basis must name the latest snapshot, ${snap.name}`).toContain(snap.name);
    expect(basis, "and that snapshot's sha256 — provenance that can be checked").toContain(snap.sha256);
  });

  const generatorPresent = python();
  const guarded = generatorPresent ? it : UNDER_GATE ? it : it.skip;

  guarded("regenerates from the latest snapshot to the committed bytes, one trailing newline aside", () => {
    if (!generatorPresent) {
      throw new Error(
        "R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST: python3 is not on PATH and " +
          "CHAIN_GATE=1 (or CI) is set. The DBML guard needs the generator; install python3 " +
          "on this runner (CI's ubuntu image carries it) or run off the gate.",
      );
    }
    const fresh = regenerate(basis);
    const a = normalised(fresh);
    const b = normalised(committed);
    if (a !== b) {
      const fa = a.split("\n");
      const fb = b.split("\n");
      const first = fa.findIndex((line, i) => line !== fb[i]);
      throw new Error(
        `docs/schema/fiamora-schema.dbml is not what the latest snapshot generates — first ` +
          `difference at line ${first + 1}:\n  generated: ${fa[first]}\n  committed: ${fb[first]}\n` +
          `Regenerate with:\n  python3 docs/schema/gen_dbml.py apps/web/drizzle/meta/${latestSnapshot().name} ` +
          `"<basis naming the snapshot and its sha256>" > docs/schema/fiamora-schema.dbml`,
      );
    }
  });

  /**
   * P12 — THE LEDGER KNOWS EVERY TABLE THE MIGRATIONS SECURE. Drizzle cannot
   * express RLS, policies or grants, so the generator carries them in a
   * hand-maintained ledger; a table that gains a policy in SQL and no ledger
   * entry would be documented as unsecured. Both sides are live: the SQL is
   * grepped, the ledger is parsed out of the generator's source.
   */
  it("has a ledger entry for every table the migrations enable RLS on, create a policy on, or grant on", () => {
    const source = readFileSync(GENERATOR, "utf8");
    const ledger = new Set([...source.matchAll(/^\s*"(\w+)":\s*dict\(/gm)].map((m) => m[1]));
    expect(ledger.size, "the ledger parse found nothing — the generator's shape changed").toBeGreaterThan(10);

    const secured = new Map();
    // A TABLE SECURED AND LATER DROPPED is history, not posture: the ledger
    // describes the schema as built, and `chain_transactions` (0026 → dropped)
    // is exactly that — found by this check's first run.
    const dropped = new Set();
    for (const file of readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = readFileSync(path.join(DRIZZLE, file), "utf8");
      for (const m of sql.matchAll(/DROP TABLE\s+(?:IF EXISTS\s+)?"?(\w+)"?/g)) dropped.add(m[1]);
    }
    for (const file of readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = readFileSync(path.join(DRIZZLE, file), "utf8");
      const patterns = [
        /ALTER TABLE\s+"?(\w+)"?\s+(?:ENABLE|FORCE)\s+ROW LEVEL SECURITY/g,
        /CREATE POLICY\s+"?\w+"?\s+ON\s+"?(\w+)"?/g,
        /(?:GRANT|REVOKE)\s+[^;]*?\s+ON\s+(?!ALL\b)(?:TABLE\s+)?"?(\w+)"?\s+(?:TO|FROM)\s/g,
      ];
      for (const pattern of patterns) {
        for (const m of sql.matchAll(pattern)) {
          if (!secured.has(m[1])) secured.set(m[1], file);
        }
      }
    }
    expect(secured.size, "no security statements found in any migration — the grep is wrong").toBeGreaterThan(10);
    expect(dropped.size, "no DROP TABLE anywhere — chain_transactions was dropped in this history").toBeGreaterThan(0);
    const unknown = [...secured].filter(([table]) => !ledger.has(table) && !dropped.has(table));
    expect(
      unknown,
      `tables the migrations secure and the generator's SECURITY ledger does not know (table, first migration)`,
    ).toEqual([]);
  });
});
