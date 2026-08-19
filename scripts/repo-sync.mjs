#!/usr/bin/env node
/**
 * `pnpm repo:sync` — put the working copy back on a current `main`, and delete
 * the branches that merged.
 *
 * WHY THIS EXISTS
 *
 * Local `main` drifted behind origin across three merges in a row, and the cost
 * is not the drift itself — it is what the drift makes you believe. Reviewing a
 * fix against a stale `main` shows the fix absent, which reads as "it didn't
 * land" rather than "you are looking at last week". That false alarm has now
 * been raised more than once. A branch cut from a stale `main` then inherits
 * the staleness, and the first sign is a conflict that looks like content
 * colliding with itself (workflow rule 8).
 *
 * `git branch --merged` IS BLIND HERE, and that is the whole reason this script
 * exists rather than a one-line alias. We squash-merge: GitHub replays the
 * branch as a single new commit with a new hash, so the branch's own commits
 * are nowhere in `main`'s ancestry. Git cannot prove the branch merged, will
 * never list it under `--merged`, and `git branch -d` will always refuse it.
 * The proof has to come from outside git.
 *
 * The signal we use instead is a GONE UPSTREAM. It depends on a repository
 * setting — GitHub's "automatically delete head branches" — which deletes the
 * head branch when its PR merges. `git fetch --prune` then drops the stale
 * remote-tracking ref, and the local branch reports `[gone]`. So `[gone]` means
 * "the remote branch this tracked was deleted", and with that setting on, the
 * thing that deletes it is a merge. IF THAT SETTING IS EVER TURNED OFF, THIS
 * SCRIPT STOPS FINDING ANYTHING — it does not start deleting the wrong things,
 * which is the failure direction to prefer.
 *
 * `-D` IS THEREFORE REQUIRED, and it discards git's own safety check along with
 * the refusal. One hazard survives that we cannot gate on: a branch whose PR
 * merged and which then received a further local commit still reports `[gone]`,
 * and `-D` throws that commit away. There is no check that separates it from a
 * cleanly merged branch — `origin/main..branch` lists every squashed commit as
 * "missing" too, which is the same blindness in a different hat. So the script
 * discloses instead of gating: every deletion prints the sha it was at, and the
 * summary says how to put one back. The reflog holds it for 90 days.
 *
 * Deliberately dependency-free: node built-ins only.
 */

import { execFileSync } from "node:child_process";

const log = (message) => console.log(`  ${message}`);

function fail(message, detail) {
  console.error(`\n✗ REPO SYNC REFUSED: ${message}\n`);
  if (detail) console.error(`${detail}\n`);
  process.exit(1);
}

/**
 * Runs git and returns stdout. Throws (with stderr attached) on non-zero.
 *
 * Trailing whitespace only. A blanket `.trim()` ate the leading space of
 * `status --porcelain`'s first line — its status column is two characters wide
 * and unstaged edits use the first as a blank — so the refusal listed one file
 * misaligned against the rest. Cosmetic, and it only appeared by running it.
 *
 * Stderr is CAPTURED, not inherited. `execFileSync` passes a child's stderr
 * through to the parent unless stdio says otherwise, and git narrates itself
 * there — "Switched to branch 'main'", the fetch banner — which duplicated the
 * lines below it and buried the summary. Captured, it is still available on the
 * thrown error, which is exactly where the fast-forward refusal needs it.
 */
function git(...args) {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).replace(/\s+$/, "");
  } catch (cause) {
    cause.stderr = String(cause.stderr ?? "").trim();
    throw cause;
  }
}

// Run from the repo root whatever directory invoked us, so `pnpm repo:sync`
// and a direct `node scripts/repo-sync.mjs` from a subdirectory behave alike.
let root;
try {
  root = git("rev-parse", "--show-toplevel");
} catch {
  fail("not inside a git repository");
}
process.chdir(root);

// 1 · A dirty tree stops everything, before any branch is touched.
//
// Checking out `main` from a feature branch carries modified files across, and
// a later `-D` cannot distinguish work-in-progress from litter. The refusal is
// the whole safety story, so it runs first and it does not offer to stash:
// stashing is a second place for work to go missing quietly.
const dirty = git("status", "--porcelain");
if (dirty) {
  fail(
    "the working tree is not clean — commit or stash first, then run again",
    dirty
      .split("\n")
      .map((line) => `    ${line}`)
      .join("\n"),
  );
}

// 2 · Get onto a current `main`.
const startedOn = git("rev-parse", "--abbrev-ref", "HEAD");
if (startedOn !== "main") {
  git("checkout", "main");
  log(`switched from ${startedOn} to main`);
}

git("fetch", "origin", "--prune");
log("fetched origin, pruned stale remote-tracking refs");

// `--ff-only` rather than a merge, on purpose. If local `main` has commits
// origin does not, something manual happened — a commit made on `main` by
// mistake, an aborted rebase, a force-push upstream. A script cannot know which,
// and every way of guessing writes history somebody has to unpick. So it stops.
try {
  git("pull", "--ff-only", "origin", "main");
} catch (cause) {
  fail(
    "local main cannot fast-forward to origin/main — it has diverged",
    [
      `${cause.stderr}`,
      "",
      "    Something manual happened to main. This script will not guess which,",
      "    because every repair it could pick rewrites history somebody else may",
      "    already have. Inspect it yourself:",
      "",
      "        git log --oneline --graph origin/main...main",
      "",
      "    Commits on local main only are the ones to rescue.",
    ].join("\n"),
  );
}

// 3 · Delete the branches whose upstream is gone.
const current = git("rev-parse", "--abbrev-ref", "HEAD");
const gone = git("for-each-ref", "--format=%(refname:short)\t%(upstream:track)", "refs/heads/")
  .split("\n")
  .filter(Boolean)
  .map((line) => line.split("\t"))
  // An EMPTY track field means no upstream at all — a branch never pushed, or
  // one whose PR is still open. Neither is ours to delete; only `[gone]` is.
  .filter(([, track]) => track === "[gone]")
  .map(([name]) => name)
  .filter((name) => name !== "main" && name !== current);

const pruned = [];
for (const branch of gone) {
  const sha = git("rev-parse", "--short", branch);
  git("branch", "-D", branch);
  pruned.push({ branch, sha });
  log(`pruned ${branch} (was ${sha})`);
}

// 4 · One line, so the common case is readable at a glance.
const head = git("rev-parse", "--short", "HEAD");
const plural = pruned.length === 1 ? "branch" : "branches";
console.log(`\n✓ main at ${head} · ${pruned.length} ${plural} pruned\n`);

if (pruned.length > 0) {
  console.log("  Deleted with -D, which git cannot prove was safe. To restore one:\n");
  for (const { branch, sha } of pruned) console.log(`      git branch ${branch} ${sha}`);
  console.log("");
}
