# Gate chore 2 — the cache key that never moved (14 October 2026, 19:2x BST, version 1)

**For the founder's approval, then the Builder · from the architect · SPEC-0005 · Milestone 3 · on `main` at `9753581` (gate chore 1 merged) · a chore, not an increment: one line in a workflow, and the measurement gate chore 1 was owed**

## Where it comes from

Gate chore 1 optimised the gateway's dependencies and promised a faster Rust job once the cache was warm. The warm rerun of `main`'s run 38592579848 was the judge, and it judged: `chain-gateway` 1,996 s, clippy 695 s, `cargo test` 1,178 s — the same as cold, 785 s slower than the pre-chore baseline. The cache's own log says why, on both attempts: *Cache hit for `v0-rust-chain-gateway-Linux-x64-7d9baf81-3164fe0a`, ~925 MB, full match: true* … 612 `Compiling` lines … *Cache up-to-date*, nothing saved. That key is the one from before the chore. The action lists what it hashes into it — *Lockfiles considered: `services/chain/Cargo.lock`, `services/chain/gateway/Cargo.toml`, `services/chain/rust-toolchain.toml`* — the member crate's manifest, the lockfile, the toolchain. Not `services/chain/Cargo.toml`, the workspace root, which is the only manifest a `[profile]` may live in and the only file the chore changed in the crate. So the key never moved; every run since — three on the PR, two on `main` — restored 925 MB of dependencies built the old way, could reuse none of them under the new profile, compiled every crate again, and then, believing the cache current, saved nothing. The optimised build has never been cached once. It will stay that way until a dependency or the toolchain changes by accident; that is not a plan.

The brief for gate chore 1 said the branch runs would be cold and the merge run would save — the first half was right, the second assumed the key would follow the profile. It does not, and this brief owns that.

## One sentence

The Rust cache key follows the workspace root manifest, so a profile change re-keys the cache; the next `main` run saves the optimised dependencies once, and the rerun after it is the warm measurement gate chore 1 never got.

## What changes, and the number it is judged by

**One line in `.github/workflows/ci.yml`**, on the `Swatinem/rust-cache@v2` step:

```
key: root-${{ hashFiles('services/chain/Cargo.toml') }}
```

The action's `key` input is added to the key alongside the job name and its own hashes; GitHub's `hashFiles` is the root manifest's content hash, so any future profile change moves the key by itself — nobody has to remember. The comment above the step says what the action hashes and does not, with the run and the line that measured it. Nothing else changes: `workspaces`, `save-if` (restore everywhere, save from `main`), make room, the filter, the pins — all as gate chore 1 left them.

**Judged by, in order, on `main` after the press:**

1. **The merge run** (cold, one last time): the cache step says *No cache found* — the added key sits inside the prefix too, so not even the old 925 MB matches, and nothing is restored; 612 `Compiling` lines, as before; and at the end the post step **saves** — *Cache saved with key …* and its size, which the PR body records. The post step takes real seconds, not zero.
2. **The rerun** (`gh run rerun <that id>`): *full match: true* on the new key; a handful of `Compiling` lines, not 612; clippy near the old 59 s; `cargo test` the crate's own compile plus the four binaries running at about 65 / 11 / 9 / 9 s. The job total against the baseline's 1,211 s is the number gate chore 1 is finally judged by — in the records as measured, whatever it is.
3. **The next PR** restores the saved cache too (the key is the same on a branch with the same root manifest), so PR runs that wake the Rust job are warm from then on.

## What is out

Everything else. R-28's list (a lint warning exits 0; the two smokes as parallel jobs; dorny's Node 20; `appPool()` unregistered) waits. Make-room's directory choice waits. No source changes; no test changes; nothing under `apps/web`. The Builder runs no cargo at all for this chore — there is nothing to build locally, and `serve` stays the founder's one signer.

## The paperwork that rides in the commit

The charter: **R-29**, raised 14 Oct from run 38592579848's log — *the Rust cache key hashes the member manifests, the lockfile and the toolchain file, not the workspace root manifest where the profile lives; gate chore 1's profile never re-keyed the cache, so its optimised build was never saved* — **closed — gate chore 2** with the key line and the two measurements; the 0.2.14 entry gains a line (0.2.15 if the Builder prefers a clean version; either is fine). This brief filed at `docs/specs/SPEC-0005-briefs/gate-chore-2.md` byte for byte. The PR body: the diff, the cache's lines from the merge run and the rerun side by side, the two timing tables in the same columns as gate chore 1's.

## What the Builder writes first — red

Nothing can be red locally: a workflow line has no test. The red is the measurement already taken — the two attempts' *Cache up-to-date* and 612 `Compiling` lines, quoted in the commit message — and the green is step 1's *Cache saved* and step 2's warm numbers, read from the logs after the press.

## The loop

Branch `spec-0005/gate-chore-2` from `main` at `9753581`. One commit, conventional, signed off, the two trailers. Draft PR; its own CI run is cold and both jobs run (the filter sees `ci.yml`); that run is not the measurement and is not a finding. The founder's walk is a reading of one line and one comment, then the press. The measurement comes after the press — the merge run, then the rerun — and the Builder reads both logs and writes the numbers into the records; the squash body carries the cold-save line, and the warm figure goes into the decisions record and the roadmap when it lands, since a merged body cannot wait for it.

**One caution.** The merge run will still take its 33 minutes, and the rerun must be requested after it finishes — the save happens in the post step at the very end. Rerunning early measures nothing.

## Size

Three lines of workflow, a comment, a charter row, a brief filed — under an hour of the Builder's time, and two `main` runs to prove it. If the rerun is not warm after this, the next question is the cache's size or its contents, and that is a different brief.

*— the architect, 14 October 2026, 19:2x BST*
