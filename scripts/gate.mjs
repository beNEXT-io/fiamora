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
 * # The process group (PR 10, item 9)
 *
 * `pnpm chain` holds `cargo test`, which holds the test binaries. The runner
 * used to be a `spawnSync`, and a runner killed by a signal or a timeout died
 * alone: everything under it kept running, which is how one gate's test binary
 * (pid 27806) lived for two days after the run it belonged to was gone.
 *
 * The child is now spawned `detached`, in its own session and process group,
 * and the runner is the group's keeper: on SIGTERM, SIGINT or SIGHUP, and on
 * `GATE_TIMEOUT_MS` elapsing, it sends SIGTERM to the whole group, waits for it
 * to empty, and sends SIGKILL to whatever is still there after ten seconds. A
 * gate terminated that way is reported FAILED, with the cause on the line.
 * SIGKILL to the runner itself cannot be handled, and leaves the group as the
 * old runner always did.
 *
 * # Use
 *
 *   node scripts/gate.mjs chain          # or any pnpm script name
 *   pnpm gate chain
 *   GATE_TIMEOUT_MS=3600000 pnpm gate chain
 *
 * Exits with the child's code, so it composes with anything that checks one.
 */
import { spawn } from "node:child_process";

const [, , script, ...rest] = process.argv;
if (!script) {
  console.error("usage: node scripts/gate.mjs <pnpm-script> [args...]");
  process.exit(2);
}

const KILL_AFTER_MS = 10_000;
const POLL_MS = 100;

// THE SHELL'S `CHAIN_GATE_DATABASE` PASSES THROUGH, never defaulted (R-15, gate
// chore 1): the child inherits this process's environment as it stands, and
// nothing here names a database — the test suite refuses one the shell did not.
//
// `stdio: "inherit"` is the whole mechanism: nothing is captured, so nothing can
// swallow a status on the way back. `detached: true` is the other half: the
// child leads its own process group, so the whole tree under it can be
// addressed as one — `kill(-pid)` — when the runner has to take it down.
const child = spawn("pnpm", [script, ...rest], {
  stdio: "inherit",
  shell: false,
  detached: true,
});

/** Does any process remain in the child's group? Signal 0 asks without acting. */
function groupAlive() {
  try {
    process.kill(-child.pid, 0);
    return true;
  } catch (e) {
    return e.code !== "ESRCH";
  }
}

function signalGroup(signal) {
  try {
    process.kill(-child.pid, signal);
  } catch {
    /* the group is already gone */
  }
}

/** The cause of a take-down, once one has begun; null on the ordinary path. */
let takingDown = null;

function takeDown(cause) {
  if (takingDown) return;
  takingDown = cause;
  console.error(
    `\n── gate: ${cause} — taking the process group down (SIGTERM, then SIGKILL after ${KILL_AFTER_MS / 1000} s) ──`,
  );
  signalGroup("SIGTERM");
}

for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(signal, () => takeDown(`runner received ${signal}`));
}

const timeoutMs = Number(process.env.GATE_TIMEOUT_MS ?? 0);
if (timeoutMs > 0) {
  setTimeout(() => takeDown(`GATE_TIMEOUT_MS=${timeoutMs} elapsed`), timeoutMs).unref();
}

child.on("error", (e) => {
  console.error(`\n── gate: could not start pnpm ${script}: ${e.message} ──`);
  process.exit(1);
});

child.on("exit", async (status, signal) => {
  // The child is gone; on a take-down the rest of its group may not be yet.
  // Wait for the group to empty, escalating to SIGKILL at the deadline, so the
  // runner's own exit is the last event and not the first.
  if (takingDown) {
    const deadline = Date.now() + KILL_AFTER_MS;
    while (groupAlive() && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, POLL_MS));
    }
    if (groupAlive()) {
      console.error(`── gate: the process group is still up after ${KILL_AFTER_MS / 1000} s — SIGKILL ──`);
      signalGroup("SIGKILL");
      // Bounded, like the first wait: a runner that cannot end is the failure
      // this file exists to end. What SIGKILL could not clear is named and left.
      const last = Date.now() + KILL_AFTER_MS;
      while (groupAlive() && Date.now() < last) {
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
      if (groupAlive()) {
        console.error(`── gate: process group ${child.pid} still present after SIGKILL — exiting anyway ──`);
      }
    }
  }

  // A command killed by a signal has no exit code. Reported as a failure rather
  // than as `null`, which would compare falsy and read as success. A take-down
  // is a failure whatever the child managed to exit with.
  const code = takingDown ? 1 : (status ?? 1);
  const detail = [
    `exit ${code}`,
    signal ? `signal ${signal}` : null,
    takingDown,
  ]
    .filter(Boolean)
    .join(", ");
  const outcome = code === 0 ? "PASSED" : `FAILED (${detail})`;
  console.log(`\n── gate: pnpm ${[script, ...rest].join(" ")} ${outcome} ──`);
  process.exit(code);
});
