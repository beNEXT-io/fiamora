#!/usr/bin/env node
/**
 * RUNS A GATE COMMAND AND REPORTS ITS TRUE EXIT STATUS.
 *
 * # Why this exists
 *
 * `pnpm chain 2>&1 | tail -5; echo "exit: $?"` reports the exit status of
 * `tail`, which is 0 whether the chain passed or failed. It was used to report a
 * chain run as green that had in fact failed at `vitest`, and the transcript
 * carried "CHAIN EXIT: 0" above the words `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`.
 * A status line that cannot fail is not a status.
 *
 * The shell fixes are `set -o pipefail` or `${PIPESTATUS[0]}`, and both are one
 * forgotten word away from the same bug — which is the argument for a script
 * rather than a habit. This one never pipes: the child inherits stdio, so the
 * output is whatever the command printed, and the status is the command's own.
 *
 * # Use
 *
 *   node scripts/gate.mjs chain          # or any pnpm script name
 *   pnpm gate chain
 *
 * Exits with the child's code, so it composes with anything that checks one.
 */
import { spawnSync } from "node:child_process";

const [, , script, ...rest] = process.argv;
if (!script) {
  console.error("usage: node scripts/gate.mjs <pnpm-script> [args...]");
  process.exit(2);
}

// `stdio: "inherit"` is the whole mechanism: nothing is captured, so nothing can
// swallow a status on the way back.
const run = spawnSync("pnpm", [script, ...rest], { stdio: "inherit", shell: false });

// A command killed by a signal has no exit code. Reported as a failure rather
// than as `null`, which would compare falsy and read as success.
const code = run.status ?? (run.signal ? 1 : 1);
const outcome = code === 0 ? "PASSED" : `FAILED (exit ${code}${run.signal ? `, signal ${run.signal}` : ""})`;
console.log(`\n── gate: pnpm ${[script, ...rest].join(" ")} ${outcome} ──`);
process.exit(code);
