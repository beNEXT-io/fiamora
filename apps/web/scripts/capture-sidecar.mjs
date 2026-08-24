/**
 * Captures the REAL sidecar's shapes as C55 fixtures.
 *
 * `pnpm chain:capture:sidecar` — run by hand, never in the gate.
 *
 * This is the half of C55 that PR 2 could not discharge. Its fixtures were all
 * captured from the mock, so the mock was its own only witness — the mirror
 * iron rule 15 exists to prevent. This runs the actual Rust process and writes
 * down what it produced.
 *
 * IT SHELLS OUT TO CARGO AND TALKS TO A NODE, which is exactly why it is a
 * script and not a test: the deterministic gate stays network-free (C54). What
 * lands in `fixtures/` is committed, and the gate replays it.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..");
const fixtures = path.join(here, "..", "src", "modules", "chain", "__tests__", "fixtures");

console.log("running the sidecar — this needs a reachable node\n");

const raw = execFileSync(
  "cargo",
  ["run", "-q", "--bin", "chain-gateway", "--", "emit-health-json"],
  { cwd: path.join(repoRoot, "services", "chain"), encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
);

const response = JSON.parse(raw);

// The same `Capture` shape `captureContract` produces, so both provenances are
// comparable field by field. Written by the capture, never by hand — a
// hand-authored file called a capture is the thing C55 forbids.
const capture = {
  provenance: "sidecar",
  interaction: "health",
  request: null,
  response,
};

const file = path.join(fixtures, "sidecar.health.json");
writeFileSync(file, `${JSON.stringify(capture, null, 2)}\n`);
console.log(`✓ captured ${path.relative(repoRoot, file)} (provenance: sidecar)`);
console.log("  the C55 census in contract.test.ts now has two witnesses for `health`");
