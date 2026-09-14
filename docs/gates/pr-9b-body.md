**SPEC-0004 PR 9b — the runtime boundary.** The testnet upgraded under a
hand-driven checkpoint, and the tree did what it was built to do: every
command the prologue classes as dialling refused at boot, naming both specs
and the fix. This PR is that fix, done as prescribed, and the harvest that
crosses the boundary it left; then the closeout of PR 9's post-merge review
and the register of the sitting that was suspended at it. No act runner's
body changes: `settle`, `affirm`, `mediate`, `claim`, `counter_update`,
`revert` and `ingest` are untouched, and the shared replay they call gains
one arm — an added case, not a rewrite of the measured path — which is what
lets Parts 0–2 of the suspended sitting stand and Parts 3–7 run on this tip.

## What happened

Sitting Five opened on 10 September on `main` at `c372aa1`, PR 9's merge, and
measured Parts 0–2 clean against runtime 8001000 — nonces 165 to 177, asset
38, one settlement affirmed, mediated, claimed and finalised. At 14:37 BST on
11 September the Polymesh testnet upgraded to v8.1.1, runtime 8001010. On the
far side, `watch-once` and `emit-signer-json` refused at boot with the
P29-refusal, `REFUSING: node runtime 8001010 (polymesh_testnet), vendored
metadata 8001000 (polymesh_testnet) — regenerate with vendor-metadata`; the
interpreter, which dials nothing, was unaffected. The prescribed fix is a
change to the tree, so the sitting was suspended with the watcher's cursor at
25815201, the gap from there through the boundary unharvested, and the
continuation chartered on this branch's tip.

## The boundary, read and proven

Read first, as the charter required: v8.1.1 changed nothing in the
ConfidentialAssets pallet. Its source diff between v8.1.0 (`6041f9f`, spec
8001000) and v8.1.1 (`356b7fe`, spec 8001010) is empty; the deployed metadata
at block 25816586 is byte-identical to the file this tree carried; the live
8001010 metadata's pallet 70 — twenty-six events, twenty-one calls, the
forty-six-variant error enum, and the ten roster events with their whole type
closure — is deep-equal to it; both runtimes pin `polymesh-dart` at `c9dc01d`,
and the gateway's `bbfb31e` is that commit plus one manifest-only change; the
on-chain `:code` hash at 25816587 matches the release's WASM. What did change
— events, calls and storage appended to Asset and Nft, errors and call shapes
elsewhere, the transaction-payment extension's metadata shape, `NFTApi` v4 —
sits outside everything the gateway decodes or submits. Metadata only, then;
and the tree carries the proof rather than the claim.

**The boundary, named.** `state_getRuntimeVersion(hash)` reports the state
after a block, and a block is executed by the runtime of its parent's state:
25816587 is the last block executed under 8001000 and carries the new code
in its post-state; 25816588 is the first block executed under 8001010.

## What the PR does — checkpoint E1

- **Metadata 8001010 vendored**, both files, with the deployed runtime's
  provenance in the commit; the spec it replaced kept under `metadata/prior/`
  as a fixture nothing at boot or codegen reads. The proof-crate pairing —
  the runtime's `c9dc01d` against our `bbfb31e` — stated in the README, and
  a register note that no instrument asserts it when the runtime's pin moves.
- **The roster's ten events proven identical across 8001000 and 8001010**, in
  the tree: `COMPATIBLE_PRIOR_SPECS` is proven, not declared — one entry per
  prior spec, each backed by its metadata under `prior/` and by an equality
  test that renders every event's layout structurally, so a registry that
  renumbers cannot hide or invent a change; a listed spec without its file or
  without equality is red. Six of the sitting's own blocks, their
  `System.Events` bytes read once from the node's historical state with their
  provenance, decode with the new bindings into exactly the events the sitting
  recorded.
- **The watcher crosses a runtime boundary or halts before it.** Before any
  block is read, a window's first and last executing specs are read; a
  difference is searched to the block, and the loop re-plans from each
  boundary found — two upgrades in one window are two crossings, each at its
  own first block. A spec that is neither vendored nor proven halts the scan
  before the block, `HALTED: block N executed under runtime S — neither
  vendored V nor a proven-compatible prior spec; fix: vendor-metadata against
  S, prove the roster's layouts, commit both`, with the cursor on the block
  before and a non-zero exit. A proven crossing prints one line, `runtime
  boundary: 25816588 executed under 8001010; 25816587 and before under
  8001000 — a proven-compatible prior spec, decoding with vendored 8001010`,
  which is the continuation's 1.6 acceptance. The reads count on the cost
  line; a failed read fails the plan and nothing is consumed.
- **The version pair under a hand drive.** Every command the prologue classes
  as dialling writes the pair on boot — the node's spec, the vendored spec,
  the dart rev, its own name and the pair's own clock — onto the continuous
  row, before the P29-refusal decides, so a refused command has recorded the
  mismatch it refused on; the heartbeat is the epoch on insert and untouched
  on conflict, so a hand command never fakes a worker's pulse. Migration 0053
  adds the three columns, nullable, and nothing else. The panel renders
  `spec · vendored · dart — by <command> at <time>`, and `MISMATCH:` when the
  specs differ.
- **The cost line names the connect and the prologue**, the two figures the
  register's 5(f) found invisible; the optimisation is PR 10's, on the
  measured number.
- **The gate says which database it is about to touch**, by name and source,
  never by URL, from both sides of the house — the print half of the
  scratch-database fall-through the sitting found; the refusal half is PR
  10's.

## What the PR does — checkpoint E2

The E1 audit's four findings first: a window with two upgrades planned only
one; the pair's writer hard-coded the instance name; the pair's warning came
before the runtime line; the Rust gate's line was captured by libtest. Then
PR 9's post-merge review — thirteen confirmed findings, twelve closed here
and the thirteenth deferred below with its reason — each closed one with a red
test first and, where it repairs a guard, the guard shown red:

- **F4** — the sender's counter update, producible since PR 9, had no replay
  fold arm, so an issuer's first cache miss after a settled settlement halted
  every later act. One arm through the crate's constructor; ruling 49's
  argument one operation along.
- **F1** — `judgeSettlement` reported a fresh evaluation nobody persisted on
  a converged run; it reports the verdict it names.
- **F3, F6, F7 with F10, F8, F9** — tests that could not fail, made able to:
  the mediator CHECK attempt inside a rolled-back transaction; the investor's
  four words read from the page's own map; CI's cargo steps compared as whole
  invocations, so a bare `cargo test` deleted is reported missing; the
  investor sweep over the Flight payload reassembled, proven on a word cut
  across two chunks and on the live page's regression; the panel's status
  byte and raised clock planted as the watcher stores them, with the decoys
  that make each clause load-bearing.
- **Four documents returned to their code** — the hand act's docblock that
  said no runner existed, three docblocks merged onto the harness door, the
  spec's leg table naming a dropped column and a removed word and its
  settlement table three columns short, and CLAUDE.md's eight-step chain
  list where the script runs nine.
- **The register's 5(c) and 5(d)** — the walkthrough gains a re-entry door
  from the persisted asset and stops citing #113 as unfixed; the harness
  renders the status byte as the interpreter does, by selecting the payload's
  final base64 group.

Deferred to PR 10 with their triggers: the claim runner's retry against a
finalized leg, the burst's step-3 idempotency and its lagging state word,
the holdings' block clock, the prologue's dial optimisation with the
constraint that a skipped dial never skips the version check, and the
scratch fall-through's refusal.

## Verification

Every gate ran against `fiamora_scratch`, never the sealed sitting database,
with all four URLs on the shell and the gate's first database line printed:
`gate database : fiamora_scratch (from the shell)`. E1's tip and E2's tip each
passed the whole chain — clean, replay from 0000, typecheck, lint, vitest
under `CHAIN_GATE=1`, fmt, clippy, cargo test, the harness tests, the three
smokes — and CI on both (runs 34653811468 and 34682137712, both jobs
success). Every guard introduced here was mutation-tested in its own commit
and the observed red is in the body; the two `✗ FIXTURE SWEEP FAILED` lines
in the vitest step are the sweep's own negative-path tests printing the
failure they provoke, not the smoke's sweep. Two commits are forward fixes of
my own errors and say so: a pure test committed with a red assertion, and a
helper that tripped rule 1's idiom guard.

## The continuation

Parts 3–7 of Sitting Five run on this tip from the sealed database after
`pnpm db:migrate` forward (0053 only), never a replay; the boundary harvest is
its 1.6, and its printed crossing line is the acceptance. "Ready for review"
is not "Merge": the gate precedes the merge.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
