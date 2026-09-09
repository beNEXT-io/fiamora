/**
 * THE GATE STAYS NETWORK-FREE — SPEC-0004 C54/C57, asserted rather than asked for.
 *
 * `pnpm chain` is the deterministic gate: it may not touch a node. Three scripts
 * in this repo deliberately do — `chain:capture:sidecar`, and now
 * `chain:walkthrough`, which mints on testnet and spends fees. Both are run by
 * hand, and "never in the gate" was a sentence in a comment.
 *
 * A sentence is not a mechanism. Someone chaining the walkthrough onto `chain`
 * for convenience would turn every verification run into a testnet spend and
 * make the gate depend on a reachable node — and nothing would have objected.
 *
 * READ FROM package.json, THE LIVE DEFINITION (rule 15). Not a copy of the
 * chain's steps maintained here: a mirror would agree with itself forever,
 * including about a step that had just been added.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..", "..");

const scriptsOf = (file) =>
  JSON.parse(readFileSync(path.join(repoRoot, file), "utf8")).scripts ?? {};

/** Every script `pnpm chain` reaches, followed through both package.json files. */
function chainReaches() {
  const root = scriptsOf("package.json");
  const web = scriptsOf(path.join("apps", "web", "package.json"));
  const seen = new Set();

  const walk = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const body = root[name] ?? web[name] ?? "";
    // `pnpm <name>` and `pnpm --filter web <name>` are the two shapes this repo
    // uses to chain one script to another.
    for (const [, called] of body.matchAll(/pnpm (?:--filter \S+ )?([a-z][\w:]*)/g)) {
      walk(called);
    }
  };

  walk("chain");
  return seen;
}

describe("SPEC-0004 C54/C57: the deterministic gate", () => {
  it("does not reach any script that touches a node", () => {
    const reached = chainReaches();
    // NAMED BY WHAT THEY DO, and both are asserted so this cannot pass because
    // one of them was renamed out of existence.
    for (const network of ["chain:walkthrough", "chain:capture:sidecar"]) {
      expect(
        scriptsOf("package.json")[network] ?? scriptsOf(path.join("apps", "web", "package.json"))[network],
        `${network} must exist — this guard is worthless if it names a script nobody defines`,
      ).toBeTruthy();
      expect(
        reached.has(network),
        `\`pnpm chain\` reaches ${network}, which dials a node. The gate is network-free (C54) ` +
          `and the walkthrough mints on testnet — putting it in the gate makes every ` +
          `verification run a chain spend.`,
      ).toBe(false);
    }
  });

  /**
   * R46 — LOCAL GREEN IS NOT CI GREEN UNTIL THE TWO RUN THE SAME STEPS.
   *
   * `pnpm chain` exited 0 for a whole checkpoint while CI's chain-gateway job
   * failed at its FIRST step, because the house chain ran no Rust step at all.
   * Every local report was true and said nothing about the half that broke.
   *
   * NOT A MIRROR (rule 15). Both sides are asked for themselves: the cargo steps
   * are read out of the workflow YAML that GitHub actually runs, and checked
   * against the script `pnpm chain` actually calls. A step added to CI fails
   * this until the local gate gains it — which is the property, stated as a
   * mechanism rather than a sentence.
   */
  it("runs every cargo step CI runs, read from the workflow itself", () => {
    const workflow = readFileSync(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");
    // The chain-gateway job's own block: from its key to the next job key at the
    // same indentation. Sliced rather than searched whole so a cargo step in
    // some other job cannot satisfy this.
    const start = workflow.indexOf("\n  chain-gateway:");
    expect(start, "the workflow must still define a chain-gateway job").toBeGreaterThan(-1);
    const rest = workflow.slice(start + 1);
    const nextJob = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
    const job = nextJob === -1 ? rest : rest.slice(0, nextJob + 1);

    const ciSteps = [...job.matchAll(/^\s*-\s*run:\s*(cargo .+?)\s*$/gm)].map((m) => m[1]);
    expect(
      ciSteps.length,
      "no cargo steps found in the chain-gateway job — the parse is wrong, and a guard " +
        "that finds nothing agrees with everything",
    ).toBeGreaterThan(0);

    const local = scriptsOf("package.json")["chain:rust"] ?? "";
    for (const step of ciSteps) {
      expect(
        local.includes(step),
        `CI runs \`${step}\` in chain-gateway and \`pnpm chain:rust\` does not. ` +
          `A local chain at exit 0 would say nothing about it — R46.`,
      ).toBe(true);
    }
    expect(chainReaches().has("chain:rust"), "`pnpm chain` must reach chain:rust").toBe(true);
  });

  /**
   * P47 — `db:replay` NAMES WHAT IT IS ABOUT TO DO BEFORE IT DOES IT.
   *
   * The script's first line of output used to be "replayed: schemas dropped and
   * recreated" — printed AFTER the drop. Under `pnpm gate chain` that is the
   * first thing a reader sees about the second step, and by then every local
   * row is gone. The announcement now precedes the drop, on stderr (so a
   * `| tail` on stdout cannot hide it), and names the host and database.
   *
   * READ FROM THE LIVE SCRIPT (rule 15), comments stripped first: the file's own
   * docblock describes the drop, and a scan that read prose would be satisfied
   * by the sentence explaining the bug. Source position stands in for execution
   * order because the script is straight-line — there is no function a later
   * caller could hoist the print into.
   */
  it("db:replay announces the drop on stderr, naming the host, BEFORE the first drop statement", () => {
    const src = readFileSync(path.join(repoRoot, "apps", "web", "scripts", "db-replay.mjs"), "utf8");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

    const drop = code.indexOf('"drop schema if exists public cascade"');
    expect(drop, "the drop statement must still be in the script — the guard is about its order").toBeGreaterThan(-1);

    // One console.error statement whose text says DROPPING. `console.log` would
    // not match: the announcement has to be on the stream `| tail` cannot swallow.
    const announcement = code.search(/console\.error\([^;]*DROPPING/);
    expect(announcement, "no console.error announcing DROPPING — the replay is silent until it is done").toBeGreaterThan(-1);
    expect(announcement, "the announcement comes AFTER the drop — it has to precede it").toBeLessThan(drop);

    const statement = code.slice(announcement, code.indexOf(";", announcement));
    expect(statement, "the announcement must name the host it is about to drop on").toMatch(/\$\{host/);
    expect(statement, "and the database").toMatch(/\$\{database/);
  });

  /**
   * R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST, and the gate is a
   * VARIABLE both sides set. `CHAIN_GATE=1` turns a database-backed test's
   * skip into a refusal (services/chain/gateway/tests/common/gate.rs) and the
   * custody-posture tests' skip into a failure. A gate that set it on one side
   * only would be R46's split again: local green saying nothing about CI, or
   * the reverse. Both sides are read for themselves.
   */
  it("sets CHAIN_GATE=1 on both sides, for cargo and for vitest alike", () => {
    const workflow = readFileSync(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");
    const jobBlock = (name) => {
      const start = workflow.indexOf(`\n  ${name}:`);
      expect(start, `the workflow must still define a ${name} job`).toBeGreaterThan(-1);
      const rest = workflow.slice(start + 1);
      const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
      return next === -1 ? rest : rest.slice(0, next + 1);
    };
    for (const job of ["chain-gateway", "build-test"]) {
      expect(
        /^ {6}CHAIN_GATE:\s*"?1"?\s*$/m.test(jobBlock(job)),
        `CI's ${job} job must set CHAIN_GATE=1 in its env — R51`,
      ).toBe(true);
    }
    const root = scriptsOf("package.json");
    const rust = root["chain:rust"] ?? "";
    expect(
      rust.indexOf("CHAIN_GATE=1"),
      "`pnpm chain:rust` must export CHAIN_GATE=1 before its first cargo step — R51",
    ).toBeGreaterThan(-1);
    expect(rust.indexOf("CHAIN_GATE=1")).toBeLessThan(rust.indexOf("cargo "));
    expect(
      /CHAIN_GATE=1 pnpm test\b/.test(root.chain ?? ""),
      "`pnpm chain` must run `pnpm test` under CHAIN_GATE=1 — R51's web half",
    ).toBe(true);
  });

  it("still reaches the steps it is made of, so the walk is not vacuously empty", () => {
    // THE OTHER HALF. A `chainReaches` that returned an empty set would pass the
    // test above for every script forever — the shape of a guard that agrees
    // with itself. This asserts the walk actually resolves the chain's own steps.
    const reached = chainReaches();
    for (const step of ["typecheck", "lint", "test", "chain:rust", "smoke", "smoke:webkit", "db:replay"]) {
      expect(reached.has(step), `the walk did not find \`${step}\` — it is not resolving`).toBe(true);
    }
  });
});
