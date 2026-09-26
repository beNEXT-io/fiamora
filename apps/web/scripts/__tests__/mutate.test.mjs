/**
 * THE MUTATION HELPER PUTS THE BYTES BACK, OR SAYS STOP (rule 22; R39, PR 11).
 *
 * Why this exists: rule 22 was broken twice as prose — the second time a
 * `git checkout --` at the end of a mutation command took seven uncommitted
 * fixes with it. `scripts/mutate.mjs` is now the one way a mutation is applied
 * and undone, and this file is what proves it: a fixture mutated and restored
 * byte for byte (the assertion is `cmp`'s answer, not the helper's word); a
 * no-op mutation refused before the test command runs; a test command that
 * fails still restores; a restore whose witness is sabotaged — the scratch
 * copy altered under the run — makes the helper exit non-zero with the STOP
 * line, leave the copy in place, AND still put the file's own bytes back
 * (the restore is from memory; a helper that restored from the copy would
 * write the sabotage into the tree, and is red here); a signal mid-test
 * restores and stops the test's process group; a second run on a held file
 * is refused; a patch naming two files is refused before either is touched.
 *
 * Every fixture lives in a temp directory outside the tree, and the helper's
 * own scratch copies go to a second temp directory (TMPDIR) swept after each
 * test: nothing here touches a file the repository holds, and nothing is
 * left behind.
 */
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { filesInPatch, parseArgs, tail } from "../../../../scripts/mutate.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const HELPER = path.join(here, "..", "..", "..", "..", "scripts", "mutate.mjs");

// Bytes chosen to catch a normaliser: CRLF, a tab, UTF-8, a NUL, 0xff, and NO
// trailing newline — a restore that "looks right" in an editor is not the test.
const ORIGINAL = Buffer.concat([
  Buffer.from("alpha\r\n\tbeta — γάμμα\n"),
  Buffer.from([0x00, 0xff, 0x00]),
  Buffer.from("\nomega"),
]);

let dir;
let scratch;
let fixture;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "mutate-test-"));
  scratch = mkdtempSync(path.join(os.tmpdir(), "mutate-scratch-"));
  fixture = path.join(dir, "fixture.txt");
  writeFileSync(fixture, ORIGINAL);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
});

/** `cmp`'s verdict on the fixture against the bytes it started with. */
function cmpAgainstOriginal(file = fixture) {
  const witness = path.join(dir, "original.bytes");
  writeFileSync(witness, ORIGINAL);
  return spawnSync("cmp", [file, witness], { encoding: "utf8" });
}

const env = (extra = {}) => ({ ...process.env, TMPDIR: scratch, MUTATE_TAIL_LINES: "5", ...extra });

const run = (args, extra = {}) =>
  spawnSync("node", [HELPER, ...args], { cwd: dir, encoding: "utf8", env: env(extra) });

describe("scripts/mutate.mjs", () => {
  it("mutates, runs the test, and restores the bytes exactly — cmp's answer, not the helper's", () => {
    const marker = path.join(dir, "test-ran");
    const r = run([
      fixture, "--sed", "s/alpha/ALPHA/",
      "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, require('fs').readFileSync(process.env.MUTATE_FILE)); process.exit(0)`,
    ]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    // THE ASSERTION IS cmp's.
    const cmp = cmpAgainstOriginal();
    expect(cmp.status, `cmp said: ${cmp.stdout}${cmp.stderr}`).toBe(0);
    // The test saw the MUTATED bytes: the mutation was really applied.
    expect(readFileSync(marker).toString("latin1")).toContain("ALPHA");
    expect(readFileSync(marker).toString("latin1")).not.toContain("alpha");
    // The diff was printed before the run, quotable.
    expect(r.stdout).toContain("-alpha");
    expect(r.stdout).toContain("+ALPHA");
    expect(r.stdout.indexOf("+ALPHA")).toBeLessThan(r.stdout.indexOf("running (in"));
    expect(r.stdout).toContain("test exit 0");
    expect(r.stdout).toMatch(/restored — cmp agrees with .*fixture\.txt\..*\.keep/);
    // The scratch copy is outside the fixture's directory and still there.
    const saved = r.stdout.match(/saved at \S+ to (\S+\.keep)/)?.[1];
    expect(saved, r.stdout).toBeTruthy();
    expect(saved.startsWith(dir)).toBe(false);
    expect(existsSync(saved)).toBe(true);
    expect(Buffer.compare(readFileSync(saved), ORIGINAL)).toBe(0);
  });

  it("refuses a mutation that changes nothing, before the test command runs", () => {
    const marker = path.join(dir, "test-ran");
    const r = run([
      fixture, "--sed", "s/nothing-here/x/",
      "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`,
    ]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(3);
    expect(r.stderr).toContain("REFUSED");
    expect(r.stderr).toContain("changed nothing");
    expect(existsSync(marker), "the test command must not have run").toBe(false);
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("a test command that fails is reported, not propagated — and the bytes still come back", () => {
    const r = run([
      fixture, "--sed", "s/omega/OMEGA/",
      "--", "node", "-e", "console.log('line one'); console.error('the red, as printed'); process.exit(7)",
    ]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(r.stdout).toContain("test exit 7");
    // The tail carries the test's own words.
    const tailStart = r.stdout.indexOf("the tail");
    expect(tailStart).toBeGreaterThan(-1);
    expect(r.stdout.slice(tailStart)).toContain("the red, as printed");
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("a restore whose witness was altered under it says STOP, exits non-zero, leaves the copy — and the file's own bytes are back", () => {
    // The test command is the saboteur: it appends a byte to the scratch copy
    // the helper named in MUTATE_SAVED. The file is written back FROM MEMORY;
    // cmp against the altered witness then disagrees, and the helper must not
    // claim a restore it cannot prove — while the file itself must hold the
    // original bytes. A helper that restored FROM the copy would put the
    // sabotage into the tree; cmp's answer below is what makes that red.
    const r = run([
      fixture, "--sed", "s/beta/BETA/",
      "--", "node", "-e", "require('fs').appendFileSync(process.env.MUTATE_SAVED, 'x'); process.exit(0)",
    ]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).not.toBe(0);
    expect(r.stderr).toMatch(/^STOP: .*fixture\.txt is not the bytes saved at \S+ — restore by hand from \S+\.keep$/m);
    const saved = r.stderr.match(/restore by hand from (\S+\.keep)/)?.[1];
    expect(saved, r.stderr).toBeTruthy();
    expect(existsSync(saved), "the scratch copy is left in place").toBe(true);
    expect(r.stdout).not.toContain("restored — cmp agrees");
    const cmp = cmpAgainstOriginal();
    expect(cmp.status, `the file's own bytes must be the originals; cmp said: ${cmp.stdout}${cmp.stderr}`).toBe(0);
    expect(r.stderr).toContain("the scratch copy is what changed");
  });

  it("a witness deleted under the run still prints the STOP line, not a stack trace", () => {
    const r = run([
      fixture, "--sed", "s/beta/BETA/",
      "--", "node", "-e", "require('fs').rmSync(process.env.MUTATE_SAVED); process.exit(0)",
    ]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/^STOP: .*fixture\.txt is not the bytes saved at/m);
    expect(r.stderr).not.toMatch(/at restore|ENOENT.*\n\s+at /);
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("a signal mid-test restores the bytes, proves them, and stops the test's process group", async () => {
    const pidfile = path.join(dir, "test.pid");
    const child = spawn(
      "node",
      [
        HELPER, fixture, "--sed", "s/alpha/ALPHA/",
        "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(pidfile)}, String(process.pid)); setTimeout(() => {}, 60_000)`,
      ],
      { cwd: dir, env: env(), stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    // Wait for the test command to be running (it writes its pid), then signal.
    const deadline = Date.now() + 10_000;
    while (!existsSync(pidfile) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    expect(existsSync(pidfile), out).toBe(true);
    const testPid = parseInt(readFileSync(pidfile, "utf8"), 10);
    child.kill("SIGTERM");
    const status = await new Promise((resolve) => child.on("exit", (code) => resolve(code)));
    expect(status, out).toBe(0);
    expect(out).toContain("received SIGTERM");
    expect(out).toMatch(/restored — cmp agrees/);
    expect(cmpAgainstOriginal().status).toBe(0);
    // The test's process is gone: signal 0 asks without acting.
    await new Promise((r) => setTimeout(r, 200));
    expect(() => process.kill(testPid, 0), "the test command must not outlive the helper").toThrow();
  });

  it("refuses a second run on a file another run holds — it would save the first run's mutated bytes", () => {
    // The first run's test command IS the second run, on the same file; its
    // exit code and words are written to a file for the assertion.
    const report = path.join(dir, "second.txt");
    const second = `const r = require('child_process').spawnSync('node', [${JSON.stringify(HELPER)}, ${JSON.stringify(fixture)}, '--sed', 's/omega/OMEGA/', '--', 'node', '-e', 'process.exit(0)'], { encoding: 'utf8', env: process.env });
      require('fs').writeFileSync(${JSON.stringify(report)}, r.status + '\\n' + r.stderr + r.stdout);`;
    const r = run([fixture, "--sed", "s/alpha/ALPHA/", "--", "node", "-e", second]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    const [status, ...rest] = readFileSync(report, "utf8").split("\n");
    expect(status).toBe("3");
    expect(rest.join("\n")).toMatch(/REFUSED — .*held by another mutate run \(pid \d+, since \S+\)/);
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("takes one file per call and needs a test command", () => {
    expect(parseArgs(["a.rs", "--sed", "s/x/y/", "b.rs", "--", "true"]).error).toMatch(/one file per call/);
    expect(parseArgs(["a.rs", "--sed", "s/x/y/"]).error).toMatch(/--/);
    expect(parseArgs(["a.rs", "--sed", "s/x/y/", "--"]).error).toMatch(/no test command/);
    expect(parseArgs(["a.rs", "--edit", "x", "--", "true"]).error).toMatch(/--sed|--patch/);
    expect(parseArgs(["a.rs", "--sed", "s/x/y/", "--", "CHAIN_GATE=1", "cargo", "test"]).error).toMatch(/environment assignment/);
    expect(parseArgs(["a.rs", "--patch", "p.diff", "--", "cargo", "test"])).toEqual({
      file: "a.rs",
      mutation: { kind: "patch", value: "p.diff" },
      command: ["cargo", "test"],
    });
    expect(run(["nope.txt", "--sed", "s/a/b/", "--", "true"]).status).toBe(2);
    expect(run([fixture, "--sed", "s/alpha/b/", "--", "CHAIN_GATE=1", "true"]).status).toBe(2);
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("applies a unified diff with --patch, and the bytes still come back", () => {
    const patched = Buffer.from(ORIGINAL.toString("latin1").replace("omega", "OMEGA"), "latin1");
    const after = path.join(dir, "after.txt");
    writeFileSync(after, patched);
    const diff = spawnSync("diff", ["-u", "-a", fixture, after], { encoding: "latin1", env: { ...process.env, LC_ALL: "C" } });
    const patchFile = path.join(dir, "change.patch");
    writeFileSync(patchFile, Buffer.from(diff.stdout, "latin1"));
    const r = run([
      fixture, "--patch", patchFile,
      "--", "node", "-e", "process.exit(require('fs').readFileSync(process.env.MUTATE_FILE,'latin1').includes('OMEGA') ? 5 : 9)",
    ]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(r.stdout, "the test saw the patched bytes").toContain("test exit 5");
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("refuses a patch that names two files before either is touched — one file per call", () => {
    const other = path.join(dir, "other.txt");
    writeFileSync(other, "keep me\n");
    const twoFiles = [
      `--- fixture.txt\n+++ fixture.txt\n@@ -1,1 +1,1 @@\n-alpha\r\n+ALPHA\r\n`,
      `--- other.txt\n+++ other.txt\n@@ -1 +1 @@\n-keep me\n+CHANGED\n`,
    ].join("");
    const patchFile = path.join(dir, "two.patch");
    writeFileSync(patchFile, twoFiles);
    expect(filesInPatch(twoFiles)).toBe(2);
    expect(filesInPatch("--- a\n+++ b\n@@ -1 +1 @@\n-x\n+--- not a header, a removed line\n")).toBe(1);
    const marker = path.join(dir, "test-ran");
    const r = run([fixture, "--patch", patchFile, "--", "node", "-e", `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran')`]);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(3);
    expect(r.stderr).toMatch(/names 2 file\(s\); one file per call/);
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(other, "utf8"), "the second file is never touched").toBe("keep me\n");
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("a file it cannot write is a refusal, not a green run", () => {
    chmodSync(fixture, 0o444);
    const r = run([fixture, "--sed", "s/alpha/ALPHA/", "--", "node", "-e", "process.exit(0)"]);
    chmodSync(fixture, 0o644);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(3);
    expect(r.stderr).toMatch(/REFUSED — could not write the mutation/);
    expect(r.stdout).not.toContain("test exit");
    expect(cmpAgainstOriginal().status).toBe(0);
  });

  it("the tail is the last lines, as printed", () => {
    expect(tail("a\nb\nc\nd\n", 2)).toBe("c\nd");
    expect(tail("a\nb", 5)).toBe("a\nb");
  });

  it("never calls git — the source, and the process tree under a git that would tell", () => {
    // THE SOURCE, comments stripped (the header NAMES the checkout it exists to
    // prevent): every literal spawn is one of the four tools; the one
    // non-literal spawn is the test command itself; no code line names git.
    const code = readFileSync(HELPER, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    const spawns = [...code.matchAll(/spawn(?:Sync)?\(\s*([^,)]+)/g)].map((m) => m[1].trim());
    const literal = spawns.filter((s) => /^"[^"]+"$/.test(s)).map((s) => s.slice(1, -1));
    const dynamic = spawns.filter((s) => !/^"[^"]+"$/.test(s));
    expect(literal.sort()).toEqual(["cmp", "diff", "patch", "sed"]);
    expect(dynamic, "the only non-literal spawn is the test command").toEqual(["command[0]"]);
    expect(code).not.toMatch(/\bgit\b/);
    // THE THING ITSELF: a `git` first on PATH that records every invocation.
    // A whole run — mutate, test, restore — must leave that record empty.
    const bin = path.join(dir, "bin");
    const record = path.join(dir, "git-was-called");
    spawnSync("mkdir", ["-p", bin]);
    writeFileSync(path.join(bin, "git"), `#!/bin/sh\necho "$@" >> ${JSON.stringify(record)}\nexit 0\n`);
    chmodSync(path.join(bin, "git"), 0o755);
    const r = run([fixture, "--sed", "s/alpha/ALPHA/", "--", "node", "-e", "process.exit(1)"], {
      PATH: `${bin}:${process.env.PATH}`,
    });
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
    expect(existsSync(record), `git was called: ${existsSync(record) ? readFileSync(record, "utf8") : ""}`).toBe(false);
    expect(cmpAgainstOriginal().status).toBe(0);
  });
});
