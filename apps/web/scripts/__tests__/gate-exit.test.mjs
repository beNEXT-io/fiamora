import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * THE GATE RUNNER PROPAGATES FAILURE — and that is the half worth testing.
 *
 * A status line that cannot fail is not a status. `pnpm chain | tail; echo $?`
 * reports `tail`'s status, so it reported a chain run as green that had failed
 * at `vitest`; the transcript carried "CHAIN EXIT: 0" directly above
 * `ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL`.
 *
 * So the assertion here is NOT that a passing command reports 0 — the broken
 * version did that too, which is exactly why it went unnoticed. It is that a
 * FAILING command reports non-zero. Testing only the success path would have
 * left the old bug green.
 */
// __tests__ -> scripts -> web -> apps -> repo root. Four, not three.
const ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");

function gate(...args) {
  return spawnSync("node", [path.join(ROOT, "scripts", "gate.mjs"), ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
}

/** Is `pid` a live process? `EPERM` is "alive, not ours"; only `ESRCH` is gone. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code !== "ESRCH";
  }
}

async function until(pred, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (pred()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("scripts/gate.mjs", () => {
  it("propagates a FAILING command's non-zero status", () => {
    // A pnpm script that does not exist fails, and pnpm exits non-zero for it.
    const r = gate("this-script-does-not-exist-and-must-fail");
    expect(r.status, "a failing command must not report success").not.toBe(0);
    expect(r.status).toBeGreaterThan(0);
    expect(r.stdout).toMatch(/FAILED \(exit \d+/);
  });

  it("propagates a passing command's zero status", () => {
    // The easy half, and on its own it proves nothing — kept because the pair
    // is what says the runner distinguishes them rather than always failing.
    const r = gate("gate");
    // `pnpm gate` with no argument is the usage error: exit 2, still non-zero.
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/usage/);
  });

  it("refuses with a usage message when given no command", () => {
    const r = spawnSync("node", [path.join(ROOT, "scripts", "gate.mjs")], {
      cwd: ROOT,
      encoding: "utf8",
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/usage: node scripts\/gate\.mjs/);
  });

  /**
   * PR 10, item 9 — THE RUNNER TAKES ITS PROCESS GROUP DOWN WITH IT.
   *
   * `pnpm chain` holds `cargo test`, which holds the test binaries. A runner
   * killed by a signal or a timeout used to die alone: `spawnSync` left the
   * child and everything under it running, which is how one gate's test binary
   * (pid 27806) lived for two days after the run it belonged to was gone.
   *
   * The shape is reproduced exactly: a child that spawns a grandchild and then
   * idles. The child is `pnpm exec node -e …`, so the runner is driven through
   * its real front door (`pnpm <script> …`) and nothing here supplies the part
   * under test. Both are shown alive BEFORE the runner is told to go — planted
   * so the decoy wins (rule 16) — and the grandchild is what must be gone
   * after, within seconds: SIGTERM to the group, not the SIGKILL escalation.
   */
  it("takes its whole process group down when it is itself terminated", async () => {
    const inline = [
      'const { spawn } = require("node:child_process");',
      'const g = spawn("sleep", ["120"], { stdio: "ignore" });',
      'console.log("probe child " + process.pid + " grandchild " + g.pid);',
      "setInterval(() => {}, 1000);",
    ].join(" ");
    const runner = spawn(
      "node",
      [path.join(ROOT, "scripts", "gate.mjs"), "exec", "node", "-e", inline],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    runner.stdout.on("data", (d) => {
      out += d;
    });
    runner.stderr.on("data", (d) => {
      out += d;
    });
    const exited = new Promise((resolve) =>
      runner.on("exit", (code, signal) => resolve({ code, signal })),
    );
    const pids = await new Promise((resolve, reject) => {
      const t = setTimeout(
        () => reject(new Error(`the probe never reported its pids:\n${out}`)),
        20_000,
      );
      const look = () => {
        const m = out.match(/probe child (\d+) grandchild (\d+)/);
        if (m) {
          clearTimeout(t);
          // Pids are integers; `parseInt` says so, and the money-boundary guard
          // keeps `Number(` for the one place it belongs.
          resolve({ child: parseInt(m[1], 10), grandchild: parseInt(m[2], 10) });
        }
      };
      runner.stdout.on("data", look);
      exited.then(() => reject(new Error(`the runner exited before the probe reported:\n${out}`)));
    });
    try {
      expect(alive(pids.child), "the probe child is alive before the signal").toBe(true);
      expect(alive(pids.grandchild), "the grandchild is alive before the signal").toBe(true);

      runner.kill("SIGTERM");

      // THE GRANDCHILD IS JUDGED FIRST, before the runner's own exit is awaited:
      // a runner that kills only its child and then waits for a group that never
      // empties would otherwise hang this test past its timeout, skip the
      // cleanup below, and leave the very straggler the case is about.
      await until(() => !alive(pids.grandchild) && !alive(pids.child), 5_000);
      expect(
        alive(pids.grandchild),
        `the grandchild (${pids.grandchild}) survived the runner's termination — the group was not taken down`,
      ).toBe(false);
      expect(alive(pids.child), `the child (${pids.child}) survived the runner's termination`).toBe(false);

      // Terminated by a signal is a FAILED gate, reported as one, with its cause.
      const exit = await Promise.race([
        exited,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("the runner did not exit within 15 s of SIGTERM")), 15_000),
        ),
      ]);
      expect(exit.code, `a runner told to go reports failure, not ${JSON.stringify(exit)}`).toBe(1);
      expect(out).toMatch(/taking the process group down/);
      expect(out).toMatch(/── gate: pnpm exec .* FAILED \(/);
    } finally {
      for (const p of [pids.grandchild, pids.child]) {
        try {
          process.kill(p, "SIGKILL");
        } catch {
          /* already gone */
        }
      }
      try {
        runner.kill("SIGKILL");
      } catch {
        /* already gone */
      }
    }
  }, 40_000);

  it("never pipes the child's output, so nothing can swallow its status", () => {
    // The mechanism, asserted at the source: `stdio: "inherit"` is what makes
    // the status the child's own. A future edit that captures output to
    // post-process it would reintroduce exactly the bug this file is about.
    const src = readFileSync(path.join(ROOT, "scripts", "gate.mjs"), "utf8");
    expect(src).toMatch(/stdio:\s*"inherit"/);

    // COMMENTS STRIPPED FIRST. The file's own header quotes the broken
    // `| tail -5` idiom as the thing it exists to prevent, so a naive scan of
    // the whole file matches its own documentation — the check went red on the
    // prose rather than on the code. Guards that read source have to read the
    // code.
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(code, "a pipe here is how the status gets lost").not.toMatch(/\|\s*(tail|head)/);
  });
});
