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

  it("still reaches the steps it is made of, so the walk is not vacuously empty", () => {
    // THE OTHER HALF. A `chainReaches` that returned an empty set would pass the
    // test above for every script forever — the shape of a guard that agrees
    // with itself. This asserts the walk actually resolves the chain's own steps.
    const reached = chainReaches();
    for (const step of ["typecheck", "lint", "test", "smoke", "smoke:webkit", "db:replay"]) {
      expect(reached.has(step), `the walk did not find \`${step}\` — it is not resolving`).toBe(true);
    }
  });
});
