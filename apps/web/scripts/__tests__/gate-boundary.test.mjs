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

/** One shell word-run per invocation: trim, collapse whitespace as the shell does. */
const norm = (s) => s.trim().replace(/\s+/g, " ");

/**
 * The cargo invocations of a `&&`-chained script, WHOLE (F7/F10, the PR 9
 * review). `cargo test` was a prefix of `cargo test --features harness --test
 * harness_reject`, so a substring check stayed green with the bare run deleted
 * — the crate's unit tests gone from the house chain while CI still ran them:
 * R46's split, under R46's own guard. Since gate chore 1 the pair is `cargo
 * test --features harness,namespace-check` (the one test build) and the same
 * with `--test namespace_clean` (its own step after the suite). Not a shell
 * parser: a quoted `&&` inside a step would mis-split, and that fails RED (a
 * step CI runs not found), never green.
 */
const cargoStepsOf = (script) =>
  script
    .split("&&")
    .map(norm)
    .filter((t) => t.startsWith("cargo "));

/** CI's cargo steps that `script` does not run, as whole invocations — `[]` is parity. */
const unmatched = (ciSteps, script) => {
  const local = new Set(cargoStepsOf(script));
  return ciSteps.map(norm).filter((step) => !local.has(step));
};

/** CI's cargo steps, read out of one job's block, as whole invocations. */
const ciCargoSteps = (job) =>
  [...job.matchAll(/^\s*-\s*run:\s*(cargo .+?)\s*$/gm)].map((m) => norm(m[1]));

const readWorkflow = () => readFileSync(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");

/**
 * One job's own block of the workflow: from its key to the next job key at the
 * same indentation. Sliced rather than searched whole so a step in some other
 * job cannot satisfy a check about this one.
 */
const jobBlock = (workflow, name) => {
  const start = workflow.indexOf(`\n  ${name}:`);
  expect(start, `the workflow must still define a ${name} job`).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[a-z][\w-]*:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
};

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
   * SPEC-0005 C1a — THE GATE PLANTS NO FIXTURE AND TAKES NO PICTURES.
   *
   * `fixture:desk` writes four people and a demo operator into whatever
   * database the shell names; `shots` signs them in and writes PNGs into the
   * tree. Both are a developer's acts on a developer's database. In the gate
   * the first would plant a demo in the database every proof is about, and the
   * second would make a verification run change the tree it verifies. Same
   * walk, same reason the walkthrough is kept out: read from package.json.
   */
  it("does not reach the desk's fixture or its screenshots", () => {
    const reached = chainReaches();
    for (const byHand of ["fixture:desk", "shots"]) {
      expect(
        scriptsOf("package.json")[byHand] && scriptsOf(path.join("apps", "web", "package.json"))[byHand],
        `${byHand} must exist in both package.json files — a guard naming a script nobody defines guards nothing`,
      ).toBeTruthy();
      expect(
        reached.has(byHand),
        `\`pnpm chain\` reaches ${byHand}, which is run by hand on a developer's own database`,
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
   * mechanism rather than a sentence. Compared as WHOLE invocations: a CI step
   * that is a prefix of a longer local step (or the reverse) is not the same
   * step.
   */
  it("runs every cargo step CI runs, read from the workflow itself", () => {
    const ciSteps = ciCargoSteps(jobBlock(readWorkflow(), "chain-gateway"));
    expect(
      ciSteps.length,
      "no cargo steps found in the chain-gateway job — the parse is wrong, and a guard " +
        "that finds nothing agrees with everything",
    ).toBeGreaterThan(0);

    const script = scriptsOf("package.json")["chain:rust"] ?? "";
    const localSteps = cargoStepsOf(script);
    expect(
      localSteps.length,
      "no cargo steps found in chain:rust — the split is wrong, and a guard that finds " +
        "nothing agrees with everything",
    ).toBeGreaterThan(0);
    expect(
      unmatched(ciSteps, script),
      `CI runs these in chain-gateway and \`pnpm chain:rust\` does not — its cargo steps are ` +
        localSteps.map((s) => `\`${s}\``).join(", ") +
        `. A local chain at exit 0 would say nothing about them — R46.`,
    ).toEqual([]);
    expect(chainReaches().has("chain:rust"), "`pnpm chain` must reach chain:rust").toBe(true);
  });

  it("compares whole invocations: chain:rust with only its main test build removed is reported as missing it — the namespace step is not the step", () => {
    // THE OTHER HALF (rule 20 — the pair that diverges). A substring check would
    // read the main invocation inside the namespace step, which begins with it,
    // and agree. The live script and the live workflow, with that mutation
    // applied IN MEMORY: the main run deleted, the namespace run kept — and the
    // decoy must be present, or a script with no namespace step would pass this
    // vacuously (rule 16). Gate chore 1 moved the pair (the order's §4.4).
    const MAIN = "cargo test --features harness,namespace-check";
    const ciSteps = ciCargoSteps(jobBlock(readWorkflow(), "chain-gateway"));
    const live = scriptsOf("package.json")["chain:rust"] ?? "";
    expect(cargoStepsOf(live), "the live script must carry the main test build").toContain(MAIN);
    expect(
      cargoStepsOf(live).some((s) => s !== MAIN && s.startsWith(`${MAIN} `)),
      "and a longer step that begins with it — the prefix pair a substring check could not tell apart",
    ).toBe(true);
    const mutated = live
      .split("&&")
      .filter((t) => norm(t) !== MAIN)
      .join("&&");
    expect(mutated, "the mutation removed exactly the main run").not.toBe(live);
    expect(unmatched(ciSteps, mutated), "CI's main test build is missing from the mutated script").toEqual([MAIN]);
    expect(unmatched(ciSteps, live), "and the live script runs them all").toEqual([]);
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
    const workflow = readWorkflow();
    for (const job of ["chain-gateway", "build-test"]) {
      expect(
        /^ {6}CHAIN_GATE:\s*"?1"?\s*$/m.test(jobBlock(workflow, job)),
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
    // 5(g): the replay is the chain's first database step and the one that
    // DROPS; under the gate it must require the shell's name too.
    expect(
      /CHAIN_GATE=1 pnpm db:replay\b/.test(root.chain ?? ""),
      "`pnpm chain` must run `pnpm db:replay` under CHAIN_GATE=1 — 5(g)'s refusal half",
    ).toBe(true);
  });

  /**
   * 5(g) — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME (PR 10, item 8).
   * Under the gate the name is REQUIRED, so CI — whose env is its shell — has
   * to name its database on both jobs, or every database step refuses. Read
   * from the workflow itself, and the name must be the one its URLs resolve to.
   */
  it("names the gate's database on both CI jobs, matching the URLs it sets", () => {
    const workflow = readWorkflow();
    for (const job of ["chain-gateway", "build-test"]) {
      const block = jobBlock(workflow, job);
      const named = block.match(/^ {6}CHAIN_GATE_DATABASE:\s*"?([\w-]+)"?\s*$/m);
      expect(named, `CI's ${job} job must name CHAIN_GATE_DATABASE — 5(g)`).toBeTruthy();
      for (const url of block.match(/postgres:\/\/\S+/g) ?? []) {
        expect(
          new URL(url).pathname.replace(/^\//, ""),
          `${job}: every database URL must resolve to the named database`,
        ).toBe(named[1]);
      }
    }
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
