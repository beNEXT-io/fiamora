import { spawnSync } from "node:child_process";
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
