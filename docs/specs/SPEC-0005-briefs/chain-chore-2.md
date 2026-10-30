# The brief — chain chore 2: the runtime boundary, metadata 8001030 (30 October 2026, 10:4x GMT)

**For the founder · from the architect · SPEC-0005 · Milestone 3 · written from the tree at `main` `809fc86e2880db798805c62f05114bfdf69cb7a5` (desk chore 8c merged at 10:36) on your clone, and from what the walk of 8c found this morning · a small chore with your hand in it, because it is your binary · the founder's hour, then one order (decision 52)**

## 1 · What happened, and why the gateway is right

The Polymesh testnet moved its runtime from spec **8001020** to **8001030** at **block 26,495,436, 08:57:42 UTC this morning** — Subscan's block pages read for this brief: 26,495,435 (08:57:36) is the last block under 8001020, 26,495,436 the first under 8001030. That is why the projection's cursor stopped at exactly **26,495,435**, the last block it could decode, while the chain's head and the replica's synced block went on, and the evidence page's version pair turned to *MISMATCH: spec 8001030 · vendored 8001020 · dart 76f766f7 — by serve at 2026-10-13T16:23:58Z* — the node's half refreshed by the heartbeat, the vendored half and the clock from `serve`'s start on 13 October.

Three things in the gateway did what they were built to do, and none of them is a fault:

1. **The watcher halted at the boundary.** The bindings are generated from one vendored metadata, and a block executed under a runtime that is neither the vendored spec nor a *proven-compatible* prior spec halts the scan before the block is read (`watcher.rs`; `metadata.rs`'s `COMPATIBLE_PRIOR_SPECS`, today `[8001000, 8001010]`). So the cursor stood at 26,495,435 while the pulse — which only pings — and the replica root — which reads storage — carried on. That is the stall I pointed at during the walk, and the block numbers agree to the block.
2. **The prologue refused the restart.** Every node-dialling command opens by comparing the node's spec with the vendored record (`metadata/polymesh.meta.json`: `8001020`, `polymesh_testnet`, transaction version 8, 498,888 bytes) and refuses a disagreement (P29, PR 9b): *REFUSING: node runtime 8001030 (polymesh_testnet), vendored metadata 8001020 — regenerate with vendor-metadata*. Signing against stale metadata fails on chain as `BadProof`, which reads as a zero-knowledge failure; refusing is the difference between a clear message and a day on the wrong hypothesis. Your `serve` (pid 45966) had been up since 13 October and never submitted after the upgrade, so nothing failed on chain.
3. **The one exempt command is the fix.** `vendor-metadata` fetches the node's metadata and writes the blob and its sidecar record; it is exempt from both gates because it is what refreshes them. PR 11 did exactly this on 21 September for 8001010 → 8001020, moving the old pair under `metadata/prior/` byte-identical as the fixture the cross-spec equality test loads.

Since 10:20, with `serve` down by your hand, every Overview's On chain card reads amber — *no pulse for n min — is chain-gateway serve running?* — which is true.

## 2 · What this chore does

Three parts, each in the hands that own it:

- **Your hand** vendors 8001030 and rebuilds your binary — the Builder never builds it, and `cargo` stays prompted in its settings.
- **The Builder** lists 8001020 as a proven-compatible prior spec, raises the register row, brings the README's recipe up to date, and commits the two files you vendored.
- **CI's Rust job** proves the claim the list makes — that the ten roster events are laid out identically in 8001020 and 8001030 — by `tests/event_roster.rs`, which is red for a listed spec without its fixture or without equality and names the event that moved.

Then `serve` starts, its first line `runtime      : 8001030`, the watcher resumes at 26,495,436 decoding the blocks before the boundary with the proven prior and the blocks from it with the vendored spec, and the card goes grey.

## 3 · The recipe, in order

The Builder cuts `chain/metadata-8001030` from `809fc86` and lands nothing until you have vendored. Then, at your terminal in `~/Development/fiamora/services/chain`, one command per line:

```
cp gateway/metadata/polymesh.meta      gateway/metadata/prior/polymesh-8001020.meta
cp gateway/metadata/polymesh.meta.json gateway/metadata/prior/polymesh-8001020.meta.json
cargo run --bin chain-gateway -- vendor-metadata
```

The copies first, because `vendor-metadata` overwrites the pair in place, and the prior fixture must be the 8001020 bytes exactly (the test binds a prior to its record, not its filename). The command prints the spec, the transaction version and the byte count and says *COMMIT BOTH FILES*; paste its output to the Builder and to me. **Commit 0, the Builder's:** the four files — the new pair and the prior pair — with the sidecar's facts in the message. **Commit 1, the Builder's:** `COMPATIBLE_PRIOR_SPECS` gains `8_001_020` with its doc line in the shape of the two before it (*8001020 — testnet v8.1.2's metadata as PR 11 vendored it on 21 September 2026, 498,888 bytes, the file this tree carried until chain chore 2 vendored 8001030 on 30 October 2026, moved under `prior/` byte-identical*); the README's paragraph at lines 85–92 brought to 8001030 with the new byte count and transaction version; the charter to 0.2.25 with **R-46** raised and closed in one row (§7); the status line through 8c. CI runs the Rust job because `services/chain/**` changed; `cargo test` runs `event_roster.rs` among the rest.

**Your rebuild and the walk,** once CI is green and before the press: from `services/chain`, `cargo build --bin chain-gateway` (the `cargo run` above built the binary *before* the files changed, so the binary in `target/debug/` still carries 8001020 until you build again — `include_bytes!` makes cargo rebuild it), then `./target/debug/chain-gateway serve`. The walk is five readings: the prologue's first line `runtime      : 8001030`; the On chain card grey again within a minute of the pulse; the evidence page's pair line `spec 8001030 · vendored 8001030 · dart 76f766f7 — by serve at 2026-10-30T…`; the projection's cursor past 26,495,435 and moving; and `serve`'s own output naming the boundary — *runtime boundary: 26495436 executed under 8001030; 26495435 and before under 8001020 — a proven-compatible prior spec*. Then the press as always, the tag `chain-chore-2-walked`. Your binary's new identity (inode, mtime, size) goes in the record; every later chore reads that one.

## 4 · What it does not touch

The web app and the desk — nothing under `apps/`, no migration, no words; the chain layer's code beyond the one constant and its comment; R-42 (*complete the decision* on a lost event), R-45 (`setExceptionStatus`'s narrow refusal) and the gateway's bracketed event names — those are **chain chore 3**, not this one (§6.3); the proof server, frozen as ever.

## 5 · The one stop

If `event_roster.rs` is red on CI — one of the ten roster events laid out differently in 8001030 — then 8001020 cannot be listed as compatible and the watcher cannot decode the pre-boundary blocks with the new bindings. The Builder stops at commit 0's sha and reports which event moved; I rule by addendum. (The likeliest ruling then: a short list of the changed events and the bindings for both specs — PR 9b foresaw it; a day, not an hour.) It is unlikely — a `+10` on the spec is the shape of a patch release — but the release is not yet on GitHub (the releases page still ends at v8.1.2, spec 8001020, of 22 September), so there are no notes to read, and the test is what knows.

## 6 · Rulings asked

**6.1 The shape.** Two commits on one branch; your hand for the vendoring and the build, the Builder's for the list, the register and the docs, CI's for the proof. **Recommended: yes.** (The alternative — you do the whole thing yourself, no Builder — is also sound; the Builder's part is forty lines and the paperwork, and it keeps the record in one hand.)

**6.2 The register.** One row, **R-46**, raised at 8c's walk and closed by this chore, carrying the story: a testnet runtime upgrade under a running `serve` halts the projection at the boundary and refuses the next start until the metadata is re-vendored; the recipe is §3, in the README. **Recommended: yes**, so the next upgrade is a ten-minute errand that the page itself announces.

**6.3 R-42 and R-45.** Fold them in, or leave them to chain chore 3? **Recommended: leave them.** This chore is the gateway coming back; mixing in two behaviour changes would put code of the Builder's between you and your `serve`.

**6.4 The walk.** The five readings of §3 and nothing else; no desk click. **Recommended: as written.**

## 7 · The charter at 0.2.25

The version note's entry; the status line through desk chore 8c (`809fc86`); §16 Now — chain chore 2 in progress, desk chore 9 next; §17 **R-46** — *30 Oct 2026, desk chore 8c's walk* — the testnet's runtime 8001030 from block 26,495,436 at 08:57:42 UTC, the pair line's *MISMATCH*, the watcher's halt after 26,495,435, the prologue's refusal at 10:20; closed — chain chore 2, metadata 8001030 vendored, 8001020 proven prior. R-42, R-43, R-45 untouched.

## 8 · Size and clock

Two commits; about +40 −10 lines of Rust comment, constant and README, the charter's lines, and four metadata files (two new, two moved — about 500 kB a pair). CI's Rust job is the long pole (eight to twenty minutes, by its cache). From your rulings to `serve` running again: about ninety minutes, most of it CI and the Builder's reading. Your dev server can stay stopped throughout.

*— the architect, 30 October 2026, 10:4x GMT*
