#!/usr/bin/env node
/**
 * APPLIES ONE MUTATION TO ONE FILE, RUNS A TEST, AND PUTS THE BYTES BACK — THE
 * ONE WAY A MUTATION IS UNDONE (rule 22; R39, PR 11).
 *
 * # Why this exists
 *
 * Rule 22 was prose — "stash, or copy to a scratch file, first" — and was
 * broken twice as prose. The second time, 22 September 2026, a
 * `git checkout -- <file>` at the end of a mutation command took seven
 * uncommitted fixes with it. A rule that has to be remembered at the end of a
 * command that has already done its job is the rule that gets forgotten; a
 * script that cannot end without restoring is not.
 *
 * # What it does, in order
 *
 *   1. Saves the file's CURRENT bytes — dirty or clean, that is the point — to
 *      a scratch path outside the tree, and says where. One run per file at a
 *      time: a second run on a file another run holds is refused, because it
 *      would save the first run's MUTATED bytes as its original.
 *   2. Applies the mutation (`--sed` or `--patch`) and REFUSES one that changes
 *      nothing: a no-op mutation proves no guard, so the refusal is part of
 *      "red first". The diff of what was mutated is printed before the run, so
 *      a report quotes it rather than describes it.
 *   3. Runs the test command and reports its exit code and its tail verbatim.
 *      Red is the expected answer and is not this script's failure.
 *   4. In a `finally` — also on SIGINT, SIGTERM and SIGHUP — writes the saved
 *      bytes back and proves them back with `cmp` against the scratch copy.
 *      Exit 0 ONLY then. A mismatch prints
 *        STOP: <file> is not the bytes saved at <time> — restore by hand from <scratch path>
 *      and exits non-zero with the scratch copy left where it is.
 *
 * It never calls `git`: not for the restore, not for anything.
 *
 * # Use
 *
 *   node scripts/mutate.mjs <file> --sed '<expr>'        -- <test command…>
 *   node scripts/mutate.mjs <file> --patch <patch-file>  -- <test command…>
 *
 * THE TEST COMMAND RUNS IN THE CALLER'S DIRECTORY, so run from the directory
 * the test needs and name the file relative to it — for the crate, from
 * `services/chain`:
 *
 *   node ../../scripts/mutate.mjs gateway/src/watcher.rs \
 *     --sed 's/coalesce(chain_total_supply, supply)/supply/' \
 *     -- cargo test --lib -- the_catalogue_reads_each_supply
 *
 * The command is spawned WITHOUT a shell: the first word is the program. An
 * environment assignment there (`-- CHAIN_GATE=1 cargo …`) is refused; write
 * `-- env CHAIN_GATE=1 cargo …`, or name the scratch helper as the program
 * (`-- zsh path/to/with-scratch.sh caffeinate -i cargo test …`). A pipe or a
 * `&&` needs `-- zsh -c '…'`.
 *
 * `--sed` takes one `sed -e` expression, applied to the bytes in the C locale
 * (byte for byte; a file with a NUL or a non-UTF-8 byte is fine). A mutation
 * that spans lines is a `--patch`: copy the file outside the tree, edit the
 * copy, `LC_ALL=C diff -u -a <file> <copy> > x.patch`, and pass that. The
 * patch must carry ONE file's diff — one file per call; a second file is a
 * second call — and it is applied to the NAMED file whatever its headers say.
 *
 * The test command runs with the caller's environment plus `MUTATE_SAVED`
 * (the scratch copy's path) and `MUTATE_FILE` (the file's absolute path). The
 * scratch copy stays on disk after a clean run too — it is the record of what
 * was mutated, and `os.tmpdir()` is cleared by the machine, not by this
 * script. `MUTATE_TAIL_LINES` (default 40) is how much of the test's output
 * the tail repeats; a `left:`/`right:` that pretty-prints a long struct may
 * need more.
 *
 * Exit codes: 0 restored and proven; 1 STOP (the bytes are not back); 2 usage;
 * 3 refused — a no-op, a failed `sed`/`patch`, a held file, an unwritable
 * file, or a test command that could not start — the file untouched or proven
 * back, and NO red measured. The test command's exit code is REPORTED, on its
 * own line, and never becomes this script's.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TAIL_LINES = Number(process.env.MUTATE_TAIL_LINES ?? 40);
const GROUP_KILL_AFTER_MS = 5_000;

const USAGE =
  "usage: node scripts/mutate.mjs <file> (--sed '<expr>' | --patch <patch-file>) -- <test command…>";

/** Parses argv into { file, mutation, command } or { error }. Pure; tested. */
export function parseArgs(argv) {
  const sep = argv.indexOf("--");
  if (sep === -1) return { error: "no `--` before the test command" };
  const [file, flag, value, ...extra] = argv.slice(0, sep);
  const command = argv.slice(sep + 1);
  if (!file) return { error: "no file" };
  if (flag !== "--sed" && flag !== "--patch") return { error: "the mutation is --sed '<expr>' or --patch <patch-file>" };
  if (value === undefined) return { error: `${flag} needs a value` };
  if (extra.length) return { error: `one file per call — a second file is a second call (${extra.join(" ")})` };
  if (!command.length) return { error: "no test command after `--`" };
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(command[0])) {
    return { error: `${command[0]} is an environment assignment, not a program — the command runs without a shell; write \`env ${command[0]} …\`` };
  }
  return { file, mutation: { kind: flag.slice(2), value }, command };
}

/** The last N lines of a text, as printed. Pure; tested. */
export function tail(text, lines = TAIL_LINES) {
  const all = text.replace(/\n$/, "").split("\n");
  return all.slice(Math.max(0, all.length - lines)).join("\n");
}

/** How many files a unified diff names — its `--- ` headers. Pure; tested. */
export function filesInPatch(patchText) {
  return (patchText.match(/^--- (?!$)/gm) ?? []).length;
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

// BYTES, NOT CHARACTERS: under a UTF-8 locale BSD sed refuses a byte that is
// not valid UTF-8 (`RE error: illegal byte sequence`), and a mutation helper
// that cannot touch a file with one such byte is not one. The tools run in the
// C locale; the file's bytes are the file's.
const BYTEWISE = { ...process.env, LC_ALL: "C" };

/** The mutated bytes, or a refusal — nothing under the tree is written here. */
function mutate(scratchBase, original, mutation) {
  if (mutation.kind === "sed") {
    const r = spawnSync("sed", ["-e", mutation.value], { input: original, env: BYTEWISE });
    if (r.status !== 0) return { error: `sed exited ${r.status}: ${r.stderr.toString().trim()}` };
    return { bytes: r.stdout };
  }
  let patchText;
  try {
    patchText = readFileSync(mutation.value, "latin1");
  } catch (e) {
    return { error: `could not read the patch file ${mutation.value}: ${e.message}` };
  }
  const files = filesInPatch(patchText);
  if (files !== 1) {
    return { error: `the patch names ${files} file(s); one file per call — a second file is a second call` };
  }
  // `patch <copy> <patch-file>` applies to the named copy whatever the patch's
  // headers say. It works on a private copy in scratch, with scratch as its
  // working directory, so nothing it might resolve by a header path lands in
  // the tree. Backups it may leave on a partial apply are swept.
  const scratchTarget = `${scratchBase}.mutating`;
  writeFileSync(scratchTarget, original);
  const r = spawnSync("patch", ["-s", "-N", "-r", "/dev/null", scratchTarget, path.resolve(mutation.value)], {
    encoding: "utf8",
    env: BYTEWISE,
    cwd: path.dirname(scratchBase),
  });
  const bytes = existsSync(scratchTarget) ? readFileSync(scratchTarget) : null;
  for (const stray of [scratchTarget, `${scratchTarget}.orig`, `${scratchTarget}.rej`]) rmSync(stray, { force: true });
  if (r.status !== 0 || !bytes) return { error: `patch exited ${r.status}: ${(r.stderr + r.stdout).trim()}` };
  return { bytes };
}

/** `cmp`'s answer — the proof is the tool's, not this script's word. */
function provenBack(file, savedPath) {
  const r = spawnSync("cmp", [file, savedPath], { encoding: "utf8", env: BYTEWISE });
  return { ok: r.status === 0, said: (r.stdout + r.stderr).trim() };
}

const shaOnDisk = (p) => {
  try {
    return sha(readFileSync(p));
  } catch {
    return "(missing)";
  }
};

/** Is a pid alive? Signal 0 asks without acting. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** The end: our own stdout flushed first, then the exit — whatever pipes a grandchild still holds. */
function end(code) {
  process.stdout.write("", () => process.exit(code));
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(`mutate: ${parsed.error}\n${USAGE}`);
    return 2;
  }
  const { file, mutation, command } = parsed;
  if (!existsSync(file)) {
    console.error(`mutate: ${file} does not exist\n${USAGE}`);
    return 2;
  }
  // THE REAL FILE: a symlink is followed once, here, so the mutation, the
  // restore and the proof all address the same bytes.
  const target = realpathSync(file);
  const mode = statSync(target).mode;

  // 1. THE SAVED BYTES — outside the tree, named by the file, the time and
  // this pid, so two runs never share a copy; and ONE RUN PER FILE, so a second
  // run cannot save the first run's mutated bytes as its original.
  const scratchDir = path.join(os.tmpdir(), "fiamora-mutate");
  mkdirSync(scratchDir, { recursive: true });
  const lockPath = path.join(scratchDir, `${sha(target).slice(0, 16)}.lock`);
  if (existsSync(lockPath)) {
    const [heldPid, heldAt] = readFileSync(lockPath, "utf8").trim().split(" ");
    if (alive(parseInt(heldPid, 10))) {
      console.error(`── mutate: REFUSED — ${file} is held by another mutate run (pid ${heldPid}, since ${heldAt}); one run per file at a time ──`);
      return 3;
    }
    // A dead holder: its lock is stale, and its scratch copy is still there.
  }
  const savedAt = new Date().toISOString();
  writeFileSync(lockPath, `${process.pid} ${savedAt}\n`);
  const original = readFileSync(target);
  const savedPath = path.join(
    scratchDir,
    `${path.basename(target)}.${savedAt.replace(/[:.]/g, "-")}.${process.pid}.keep`,
  );
  writeFileSync(savedPath, original);
  const savedSha = sha(original);
  console.log(`── mutate: ${file} — ${original.length} bytes, sha256 ${savedSha.slice(0, 16)}… saved at ${savedAt} to ${savedPath} ──`);

  // 2. THE MUTATION, IN MEMORY FIRST; a no-op is refused before the file is touched.
  const mutated = mutate(savedPath, original, mutation);
  if (mutated.error) {
    console.error(`── mutate: REFUSED — ${mutated.error}; ${file} untouched ──`);
    rmSync(lockPath, { force: true });
    return 3;
  }
  if (Buffer.compare(mutated.bytes, original) === 0) {
    console.error(
      `── mutate: REFUSED — the mutation changed nothing (${mutation.kind} ${JSON.stringify(mutation.value)}); a no-op proves no guard; ${file} untouched ──`,
    );
    rmSync(lockPath, { force: true });
    return 3;
  }

  let restored = null; // the proof's exit code once the restore has run
  let child = null;
  let testRan = false;
  const restore = () => {
    if (restored !== null) return restored;
    restored = 1;
    // The saved bytes, FROM MEMORY — the scratch copy is the witness, not the
    // source, so a copy altered under this run is caught by the cmp below and
    // never written into the tree.
    try {
      writeFileSync(target, original);
      chmodSync(target, mode);
    } catch (e) {
      console.error(`── mutate: could not write ${file} back: ${e.message} ──`);
    }
    const proof = provenBack(target, savedPath);
    const onDisk = shaOnDisk(target);
    if (proof.ok && onDisk === savedSha) {
      console.log(`── mutate: ${file} restored — cmp agrees with ${savedPath} ──`);
      rmSync(lockPath, { force: true });
      restored = 0;
      return 0;
    }
    // THE RULED LINE FIRST, then what the three sums say: when the file's own
    // sum is the saved one, the witness changed and the file did not.
    console.error(`STOP: ${file} is not the bytes saved at ${savedAt} — restore by hand from ${savedPath}`);
    console.error(
      `      cmp: ${proof.said || "agrees"} · saved sha256 ${savedSha} · the file now ${onDisk} · the scratch copy now ${shaOnDisk(savedPath)}` +
        (onDisk === savedSha ? " — the file's bytes ARE the saved ones; the scratch copy is what changed. Check it before copying from it." : ""),
    );
    return 1;
  };

  // The signal path: the test's group is stopped, the bytes go back, the
  // proof runs, and the exit is the proof's. Registered BEFORE the file is
  // written. A group that ignores SIGTERM is SIGKILLed at the deadline, as
  // gate.mjs does — a test binary must not outlive the run it belonged to.
  let signalled = null;
  const signalGroup = (signal) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      /* already gone */
    }
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      if (signalled) return;
      signalled = signal;
      console.error(`\n── mutate: received ${signal} — stopping the test and restoring ${file} ──`);
      signalGroup("SIGTERM");
      setTimeout(() => {
        signalGroup("SIGKILL");
        end(restore());
      }, GROUP_KILL_AFTER_MS).unref();
    });
  }

  // The finally below decides the exit, so nothing returns from inside the
  // try: a refusal is thrown and named, and the proof still runs.
  let code = 3;
  try {
    // The mutation, written once; a file that cannot be written is a refusal,
    // not a run.
    try {
      writeFileSync(target, mutated.bytes);
    } catch (e) {
      throw new Error(`REFUSED — could not write the mutation to ${file}: ${e.message}`);
    }
    // The diff, as printed, before the run: what was mutated, quotable.
    // `-a`: a NUL in the file does not turn the diff into "Binary files differ".
    const diff = spawnSync("diff", ["-u", "-a", "-L", `${file} (saved)`, "-L", `${file} (mutated)`, savedPath, target], {
      encoding: "utf8",
      env: BYTEWISE,
    });
    process.stdout.write(diff.stdout ?? "");
    if (diff.status === 2) console.error(`── mutate: diff could not compare: ${(diff.stderr ?? "").trim()} ──`);

    // 3. THE TEST, in its own process group so a signal reaches all of it; its
    // output is captured for the tail and echoed as it comes.
    if (signalled) throw new Error(`${signalled} before the test started`);
    console.log(`── mutate: running (in ${process.cwd()}) ${command.join(" ")} ──`);
    const chunks = [];
    const testExit = await new Promise((resolve) => {
      child = spawn(command[0], command.slice(1), {
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
        env: { ...process.env, MUTATE_SAVED: savedPath, MUTATE_FILE: target },
      });
      const collect = (stream, out) =>
        stream.on("data", (d) => {
          chunks.push(d);
          out.write(d);
        });
      collect(child.stdout, process.stdout);
      collect(child.stderr, process.stderr);
      child.on("error", (e) => resolve({ failedToStart: e.message }));
      // THE TAIL IS COMPLETE, AND THE HELPER STILL ENDS: the answer is given
      // at `close` (every pipe drained — the last chunk is in the tail), or
      // at a bounded grace after `exit` when a grandchild that inherited the
      // pipes is still holding them — a test that left a daemon behind must
      // not hold the exit code, which is the proof.
      let answer = null;
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        child.stdout.destroy();
        child.stderr.destroy();
        resolve(answer);
      };
      child.on("exit", (status, signal) => {
        testRan = true;
        answer = status ?? `signal ${signal}`;
        setTimeout(settle, 500).unref();
      });
      child.on("close", settle);
    });
    if (testExit && testExit.failedToStart) {
      throw new Error(`REFUSED — the test command could not start: ${testExit.failedToStart}; no red measured`);
    }
    const output = Buffer.concat(chunks).toString("utf8");
    console.log(`\n── mutate: test exit ${testExit} — the tail (last ${TAIL_LINES} lines): ──`);
    console.log(tail(output));
    code = 0;
  } catch (e) {
    console.error(`── mutate: ${e.message} ──`);
  } finally {
    // 4. THE BYTES BACK, PROVEN. Whatever happened above. A run in which no
    // test ran measured nothing: its exit is 3, not 0, even with the bytes
    // proven back — exit 0 means "mutated, tested, restored".
    const proof = restore();
    if (proof !== 0) code = proof;
    else if (!testRan) {
      console.error(`── mutate: no test ran — exit 3, the bytes proven back ──`);
      code = 3;
    }
  }
  return code;
}

// Importable for its pure parts (the test reads `parseArgs`, `tail` and
// `filesInPatch`); runs only as the entry point. `fileURLToPath`, not
// `URL.pathname`: a path with a space is percent-encoded there, and the
// comparison would fail silently — the helper would exit 0 having run nothing.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(end, (e) => {
    console.error(`── mutate: ${e.stack ?? e} ──`);
    end(1);
  });
}
