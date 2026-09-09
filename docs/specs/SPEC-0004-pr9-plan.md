# SPEC-0004 PR 9 plan — the approve side, the claim, and the ingest's third disposition

**Status**: plan · 2026-09-08 · expanded from `SPEC-0004-pr9-charter.md` in Plan
mode, for the founder's approval before any code is written.
**Basis**: `main` = `11914daa172ea799f752ee4d0d346803ea5b52de` (PR 8, #123). Branch
`feat/spec-0004-pr9-approve-and-claim`, first commit `9b7dbc8` (the paperwork).
Migrations `0000`–`0044`; runtime spec `8001000`; DART pallet `0x46`; `dart bbfb31e3`.
**Precedence**: where this plan and the charter disagree, the charter wins and the
disagreement is recorded below as a finding rather than resolved silently. Where the
charter and SPEC-0004 disagree, the spec wins and the charter gets fixed.
**Criterion prefix**: **P** (PR 9), to avoid collision with SPEC-0004's C-series.
Each P traces to the C it serves where one exists.
**Revision**: r9, 9 September 2026. r2 carried **R42** (the producers), **R43** (a
migration lands with its code) and **R44** (block time only where it is needed); r3
the founder's commit-0 amendment; r4 **R45**; r5 the audit's three precision notes
and **R46** (the house chain runs CI's Rust steps). **r6 makes the plan of record say
what the tree does**: the three gaps the checkpoint-B report named, the 0050/0051/0052
renumbering, **R47** (a revert per side) and **R48** (the operator's byte on our
settlements). Where a row named a thing that has since moved, the row is visited
rather than left to be inferred. P1–P49 keep their numbers; the producers are P50–P58.
**r7 carries R50** — the fifth act: the receiver's account is registered for the asset
before its first proof (§1a's table, P16's precondition, §5's nonce), found live at the
checkpoint on `085f651` where an unregistered investor account halted wearing the
watcher's accusation. Checkpoint C opens with it as commit 16a.
**r8 is Checkpoint C's record**: each of 16–22 and 21b as landed, the proofs named by
the files that hold them (three rows had named files the tests do not live in), P31's
batching recorded as owed, P32's exit code as ruled (F-C2), P34's web half in 22, P46 and
the leg-count narrowing moved from 22 (web) to 21b (gateway), and the P16 nit
(`params.party`) corrected — the party has lived in the `domain_ref` since r2.
**r9 is Checkpoint D's record**: the six items the founder carried in from C, 22g
added from the 9 September drive, 23–27 as landed, the proofs by the files that hold
them, the missing_docs count as measured, the two ratifications, and §8's recovered
findings.

---

## 0 · Findings against the charter, before anything else

Eight things I checked in the code at `11914da` that the charter states differently
or does not state. Each is a proposal, not a change already made. Nothing here is
recalled; every one names its file and line.

### F1 — the `cleared` disposition rests on a premise the code contradicts

The charter says that once the pallet clears a refused settlement's storage, "an
ingest that runs after the refusal finds no legs to read at all."

`run_ingest_job` does not read pallet storage for legs. It reads the harvested
`SettlementCreated` payload out of `chain_events`
([chain.rs:4199-4214](services/chain/gateway/src/chain.rs#L4199-L4214)), decodes the
legs with `watcher::legs_of` and opens them locally with `try_open_leg`
([chain.rs:4234-4245](services/chain/gateway/src/chain.rs#L4234-L4245)). Its ONLY
chain read is `EncryptionKeyAccount` for a stranger's key
([chain.rs:4126-4132](services/chain/gateway/src/chain.rs#L4126-L4132)) — a
per-account index that settlement finalisation does not touch.

So storage clearing does not deny the ingest its legs, and the `cleared` case as the
charter describes it cannot arise in this runner.

**Proposal — keep both dispositions, re-base `cleared` on a fact that is true.**
`cleared` means *the settlement was already finalized when we recorded it*: a
`SettlementStatusUpdated 03` for this reference exists in `chain_events` at or before
the ingest's run. The legs are then recorded as history rather than as live state,
and nothing further will change them. Decided from our own harvest, so
`settlement_leg_count` is not probed at all — which satisfies the charter's "must
not be the only probe" by removing the probe rather than adding a second.

### F2 — the watcher does not hard-code event numbers in production

The charter asks for an event-roster assertion because "the watcher hard-codes
0x07–0x10 by number in two places". It does not. `SETTLEMENT_KINDS` is ten **names**
([watcher.rs:48-59](services/chain/gateway/src/watcher.rs#L48-L59)); the harvest
filter compares `record.event.as_name()` against them
([watcher.rs:191-192](services/chain/gateway/src/watcher.rs#L191-L192)); and
`coordinates_of` destructures the codegen'd typed enum
([watcher.rs:130-150](services/chain/gateway/src/watcher.rs#L130-L150)). The variant
numbers appear only inside `#[cfg(test)]`
([watcher.rs:978](services/chain/gateway/src/watcher.rs#L978),
[watcher.rs:1057-1063](services/chain/gateway/src/watcher.rs#L1057-L1063)).

This matters because the two real risks are the opposite way round:

- a **renamed** event silently stops matching `SETTLEMENT_KINDS` and is never
  harvested — production's exposure, and a name assertion catches it;
- a **renumbered** event is handled correctly by the typed decoder, but the test
  fixtures then build bytes for the wrong variant and go on passing — the tests'
  exposure, and only a number assertion catches that.

**Proposal**: assert names against the vendored metadata for production, and pin the
fixtures' numbers against the same metadata for the tests. Asserting numbers in
production would guard a risk that is not there and miss both that are.

### F3 — `Settled` is keyed on the chain's housekeeping today, not on the claim

`Transition::Claimed` writes the leg's `claimed_at` and appends the holdings deltas
([interpret.rs:690-760](services/chain/gateway/src/interpret.rs#L690-L760)). It never
writes `domain_state`. `settled` is written **only** in the Finalized (`03`) branch,
keyed on `claimed > 0`
([interpret.rs:837-846](services/chain/gateway/src/interpret.rs#L837-L846)).

So on the branch as merged, an investor cannot read *Settled* until `03` arrives —
the counter update's housekeeping, not the delivery. The founder's decision that
*Settled* follows `ReceiverClaimed` is therefore a **code change**, not a wording
change. The Finalized branch already tolerates it: its guard is
`domain_state <> 'settled'`, so a settlement already settled by the claim is left
alone when `03` lands.

### F4 — one `reverted_at` cannot carry two sides

`chain_settlement_legs.reverted_at` is a single column
([0026:94](apps/web/drizzle/0026_chain_slice_substrate.sql#L94)). The charter adds
receiver-side reverts. Both sides would write the same column, and the interpreter's
ruling-40(d) branch keys on `reverted_at is not null`
([interpret.rs:672-682](services/chain/gateway/src/interpret.rs#L672-L682)) — so
after this PR "which side withdrew" becomes unanswerable from the row. Split in **0050**,
with the old column dropped in **0051**.

### F5 — `chain_settlements` has no `claimed_at`

The charter lists `claimed_at` among the chain-anchored timestamps. Only the leg has
one. The settlement needs its own for the panel and for *Settled*-at-claim. Added in
**0047**.

### F6 — `chain_events` has no `block_time`

Chain-anchored timestamps have nowhere to come from. Added in **0052**; see Q3 for where
it is filled and what it costs.

### F7 — the deferral that must stay is not the one the charter asks about

The charter asks whether any case should still defer, and offers to delete the
deferral if none exists. There are **two** deferrals in `run_ingest_job`, and they
are different:

- **the harvest deferral** ([chain.rs:4218-4226](services/chain/gateway/src/chain.rs#L4218-L4226))
  — no `SettlementCreated` harvested yet. **The architect's precision, adopted: in
  the product this branch is UNREACHABLE BY CONSTRUCTION**, because the interpreter
  raises the ingest *from* the harvested event
  ([interpret.rs:244-252](services/chain/gateway/src/interpret.rs#L244-L252)) — the
  payload is in the table before the job exists. r1 called it "real, ordinary,
  resolves in seconds", which is a sentence bigger than the code: the species this
  branch has now produced five times. **Keep the guard** (a hand-raised job, a
  truncated harvest or a future producer could all reach it), **size the sentence**
  to "unreachable while the interpreter is the only producer", and **test the
  branch** so it is proven rather than assumed — `tests/ingest_dispositions.rs`
  drives it by raising the job with the harvest row deleted.
- **the party deferral** ([chain.rs:4253-4262](services/chain/gateway/src/chain.rs#L4253-L4262))
  — `EncryptionKeyAccount` has no entry. Registration-in-flight is a real case (D3
  measured that `create_settlement` accepts a sender whose confidential account is
  unregistered), but it is **indistinguishable at the moment of reading** from a
  party who will never register. **Keep, but bound it**, then fall to `unindexed`.

  **`INGEST_PARTY_ATTEMPTS = 3`, and the reason is the retry cadence, not a feel.**
  A deferral hands the attempt back and re-queues at +30 s, so three attempts spans
  roughly 60 s of chain time from the first read — about ten testnet blocks at 6 s.
  A registration in flight is a single extrinsic: if it has not been indexed ten
  blocks after we first looked, it is not in flight, it is absent. Three is also the
  smallest number that can distinguish "transient" from "never" at all — one cannot
  wait, two cannot show a trend — and every additional attempt buys 30 s of the
  same answer. The constant is named, printed in the deferral line
  (`waiting: … attempt 2 of 3`), and the number is a measurement to revisit at
  Sitting Five, not a constant to defend.

So: the answer to the charter's question is that the deferral must not be deleted,
and the case it names is real but unbounded.

### F9 — the bound has no counter to read (found while writing commit 0)

The founder's amendment requires `attempt n of 3` and a third-drain `unindexed`.
Neither is readable from `chain_jobs.attempts`, because **`defer` gives the attempt
back on purpose**: `claim` sets `attempts = attempts + 1`
([jobs.rs:109](services/chain/gateway/src/jobs.rs#L109)) and `defer` sets
`attempts = greatest(attempts - 1, 0)`
([jobs.rs:259](services/chain/gateway/src/jobs.rs#L259)), with a docblock that is
right about why — *"a wait was not an attempt at the work — leaving it counted would
burn the retry budget and lengthen the backoff of a job that has not failed at
anything"*. Net zero per deferral. Inside the runner `job.attempts` is therefore
**1 on every drain**, so the line would print `attempt 1 of 3` for ever and the bound
would never be reached.

**Proposal: `chain_jobs.deferrals`, incremented by `defer`.** A wait is not an
attempt — that property stays untouched — but a wait IS a wait, and nothing counted
them. One column, one line in `defer`, and the bound has a true source:

| drain | `deferrals` on entry | prints | outcome |
|---|---|---|---|
| 1 | 0 | `attempt 1 of 3` | defer, `deferrals` → 1 |
| 2 | 1 | `attempt 2 of 3` | defer, `deferrals` → 2 |
| 3 | 2 | — | `unindexed`, `done` |

Rejected alternatives: a counter in `chain_jobs.params` (that column is the job's
INPUT; a runner mutating its own input is what rots), and a non-decrementing
`defer` variant (`attempts` would then mean two different things depending on which
helper ran, and it drives the retry budget elsewhere — overloading it is worse than
a new column).

**It also pays for itself beyond R36**: a deferral count is the first honest input to
the stalledness condition SPEC-0004 asks for, and today a job that has waited two
hundred times is indistinguishable from one that has waited once.

**AND IT IS NOT THE COLUMN THE BOUND READS — R45(a), found at the audit.** `deferrals`
counts every wait, including waits caused by our own inability to ask. The bound is a
claim about the CHAIN, so it reads `absent_reads` (migration 0046): the strict subset
of waits in which the chain answered "I have no such account". Three refused sockets
are not a small amount of evidence that a party is unregistered; they are none of it,
and counting them recorded a false `unindexed` after ninety seconds of downtime.

**Scope**: the column joins **0045** (commit 1); `defer`'s increment lands in
**commit 3**, with the runner that reads it, so the behaviour and its only reader
arrive together.

### F8 — the brief's read-list names a file that does not exist

The kick-off brief names `services/chain/gateway/src/interpreter.rs`. The file is
[interpret.rs](services/chain/gateway/src/interpret.rs). Recorded so the read-list is
right next time; nothing follows from it.

---

## 1 · Acceptance criteria

In the charter's build order. Every criterion names the file that proves it. Live
criteria name the runbook v4 part that measures them; the runbook itself is the
architect's, so these are the measurements this plan asks it to carry.

### Item 1 — R36: the ingest reaches a terminal, honest disposition

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P1** | A settlement whose leg party the chain has never indexed reaches `done` with `ingest_disposition = 'unindexed'` on the **THIRD** drain — the first two hand their attempts back and print `attempt 1 of 3` and `attempt 2 of 3` — and its legs are then recorded carrying the parties' ENCRYPTION keys with `*_key_kind = 'encryption'`. Matches P4: the bound is the behaviour, not a fast path around it | `tests/ingest_dispositions.rs` | v4 §4 |
| **P2** | A settlement already carrying a harvested `SettlementStatusUpdated 03` reaches `done` with `ingest_disposition = 'cleared'`, legs recorded from the harvest | `tests/ingest_dispositions.rs` | v4 §4 |
| **P3** | An ingest whose `SettlementCreated` is not yet harvested still DEFERS, and says so — the watcher-race deferral is untouched (F7) | `tests/ingest_dispositions.rs` | — |
| **P4** | The party deferral is BOUNDED: it defers while `absent_reads + 1 < INGEST_PARTY_ATTEMPTS` and then records `unindexed`. The bound is one named constant, printed in the deferral line as `attempt n of 3`. **Read from `chain_jobs.absent_reads`** — not `attempts` (`defer` gives the attempt back by design, F9) and not `deferrals` (R45a: only the chain ANSWERING may advance it) | `tests/ingest_dispositions.rs` | v4 §4 |
| **P1a** | **A read we could not perform never advances the bound** (R45a). Three drains that could not ask leave the job queued, `absent_reads` at 0, no disposition, and `last_error` saying "could not ask". A node outage must never age into a false claim that a party is unknown to the chain. **N1**: a failure of OUR OWN key conversion ("the key did not decode") is classed `Unreadable` too, so it waits unboundedly where commit 3 halted the job — a deliberate CHOICE, not a consequence of the ruling, taken because `last_error` names it and the preflight's spec pin makes it practically unreachable; it is not a chain condition and R34's partition does not cover it. **N2**: a MIXED drain — one party `Absent`, another `Unreadable` — is a plain wait, and that drain's `Absent` answer is not counted; conservative on purpose, because the drain as a whole did not establish what it would need to. Nobody should "fix" it into counting | `tests/ingest_dispositions.rs` — `a_node_outage_never_spends_the_bound` | v4 §5 |
| **P2a** | **Finalized wins** (R45b). A harvested `03` records `cleared` on the FIRST drain regardless of party resolution — the settlement is history and waiting cannot change who is on it — while the legs' `*_key_kind` still say what each column holds. This is Sitting Five's cleared case: a stranger's settlement drained after the refusal. **N3**: the cleared path still RUNS the party lookups, because the legs' key kinds need them, so a stranger's dial still happens — with the node down the row carries the encryption key with `sender_key_kind = 'encryption'` and the disposition is `cleared` in one drain anyway, since the kind says what the COLUMN holds, not what the chain thinks | `tests/ingest_dispositions.rs` — `a_finalized_settlement_is_cleared_even_when_no_party_resolves` | v4 §4 |
| **P4a** | The ANSWERED-`Absent` path is driven WITHOUT a node, through a public `PartyIndex` the test implements. A branch reachable in a test only by pointing at a dead socket is a branch reached through the defect, not covered by the test | `tests/ingest_dispositions.rs` | — |
| **P5** | A leg recorded with an unresolved party is distinguishable in SQL without decoding anything: `select ... where sender_key_kind = 'encryption'` | `tests/ingest_dispositions.rs` | — |
| **P6** | The panel's chip says the disposition's word — "party not indexed by the chain" / "settlement already closed on chain" — and stops saying "not read back yet" when nothing will ever be read back | `apps/web/src/app/signed-in/issuance/__tests__/ingested-words.test.tsx` | v4 §4 |
| **P7** | `run_mediate_job` still requires no recorded legs and reads the ciphertext live — R25/R29 stand, and this item bolts no chain-read precondition onto it | `tests/mediate_verdict_gate.rs` (existing, extended with a no-legs case) | v4 §3 |
| **P8** | The whole R36 arc: external harvest → row + ingest in one transaction → **three drains** (two deferrals, then `done` with `unindexed`) → refuse on the panel → `03` → record `rejected`, terminal, queue empty. The runbook spaces the drains 30 s apart because `jobs::claim` honours `next_attempt_at`; a drain run sooner claims nothing and that is correct, not a fault | `tests/ingest_dispositions.rs` + live | v4 §4 |

### Item 2 — the docs side of the PR 8 merge

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P9** | The gate record, the intended squash message and runbook v3.0.6 are in the tree, verbatim, with the record's body byte-identical to the #123 comment | Landed in `9b7dbc8`, with the checksums verified at commit time and quoted in that commit's body — `tail -c 18762` of the record hashes to the architect's declared `c8a8e36…`. **No standing guard re-asserts it**; the earlier wording implied one, and `dbml-parity.test.mjs` is Checkpoint D · 23 and unbuilt | — |
| **P10** | CI regenerates the DBML from the latest snapshot and diffs it against the committed file; a drifted schema fails the build. The latest snapshot is read from the drizzle journal, and the basis label is read from the committed file's own header, which must name that snapshot and its sha256 | `apps/web/scripts/__tests__/dbml-parity.test.mjs` — runs wherever `pnpm test` runs, so in `pnpm chain` and in CI by construction; under the gate a missing `python3` FAILS it (R51) | — |
| **P11** | The parity guard normalises a single trailing newline on both sides before diffing (founder addition 3; see §7). The generator now emits NO trailing newline, so the committed copy and a fresh run agree byte for byte and one added byte still agrees | `apps/web/scripts/__tests__/dbml-parity.test.mjs` — proven both ways: one trailing byte appended, 3 passed; one column's type changed, red, naming the first differing line | — |
| **P12** | The guard greps the migrations for `ENABLE` / `FORCE ROW LEVEL SECURITY`, `CREATE POLICY`, `GRANT` and `REVOKE`, and fails when a table appears in the SQL that the generator's hand-maintained `SECURITY` ledger does not know. A table secured and later DROPped (`chain_transactions`, found on the guard's first run) is history, not posture, and is excluded by reading the same SQL | same file; the throwaway `CREATE POLICY … ON "throwaway_table"` mutation went red naming the table | — |
| **P13** | The ten canon lines from the sitting are in `CLAUDE.md` as numbered rules — landed as 21–30, with §7's trailing-newline rule as 31, each with the incident that produced it | `CLAUDE.md`; no test — a rule file is read, not executed | — |
| **P14** | SPEC-0004 carries the PR-8 checkpoint amendment: the pallet's counting model, the five acts after the sender's affirmation (R50 made the receiver's registration the fifth), and the rule that *Settled* follows the claim. **This REWRITES C38**, which today reads *"`settled` only after `ReceiverClaimed` carries the settlement to `Finalized`"* ([SPEC-0004:519-522](docs/specs/SPEC-0004-chain-slice.md#L519-L522)) — it ties `settled` to Finalized, which founder decision 1 unties. The amendment says: every leg of ours claimed ⇒ `settled`; Finalized is the chain's housekeeping and changes nothing (R42c) | `docs/specs/SPEC-0004-chain-slice.md`; the spec-citation sweep re-run over C38's dependants | — |

### Item 3 — the approve side, the claim, and *Settled*

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P15** | The job-kind CHECK widens **once per word, in the commit that carries that word's runner** — `affirm` in 0048 with commit 7, `counter_update` in 0049 with commit 9 (R43). At no commit is a kind claimable but not executable | `tests/drain_dispatch.rs` (existing; extended to assert every kind in the CHECK has a runner, so the property is checked at every commit rather than argued) | — |
| **P16** | `affirm` affirms EITHER side, the side read from the `domain_ref` (`<settlement>:sender` / `<settlement>:receiver`, §1a; r8 corrects a `params.party` this row had carried since r2) — the receiver's from `chain_investor_accounts`, the sender's from `chain_issuer_accounts` (Q1) — balance-bounded, and `ReceiverAffirmed` (0x09) / `SenderAffirmed` (0x08) sets the leg's status. **Precondition (R50)**: before the receiver's first proof, its account is registered for the asset — the chain is asked, `register_account_assets` is submitted on *NotRegistered* with its evidence recorded against the settlement, an *Unreadable* answer defers; the same helper guards `claim` and `revert :receiver`, and the sender's side is untouched. And the halt names it: an unregistered account halts as a precondition, never as a watcher finding | `tests/approve_arc.rs` (the three answers, each act, the sender untouched); `prover_state.rs` (the halt's two messages and the wait) | v4 §2; R50 |
| **P17** | A `mediate` job whose verdict is an **allowed `SETTLE`** signs `accept = true`; the `(tenant_id, verdict_id, verdict_allowed)` FK is what makes approving against a refusal unrepresentable, not a branch. **Not a GRANT** — the `GRANT_` family is 0043's unjudged, ruleset-free vocabulary (§1a(b)), and calling the approve-side letter one would be the vocabulary lying at its edges that 0043 exists to stop | `tests/mediate_verdict_gate.rs` | v4 §2 |
| **P18** | `pending_affirms = 0` → `SettlementStatusUpdated 01` leaves `domain_state = 'pending'`, and the investor still reads *Settling* (C38, C52) | `interpret.rs` unit test `executed_is_not_settled` | v4 §2 |
| **P19** | **`ReceiverClaimed` sets `domain_state = 'settled'`, `settled_at` and `claimed_at` on the settlement WHEN EVERY LEG OF OURS IS CLAIMED** — one claimed leg out of several is not delivery, and the watcher's own docblock already says so ([watcher.rs:45-47](services/chain/gateway/src/watcher.rs#L45-L47): *"settled is `ReceiverClaimed` on EVERY leg rather than one event"*). The investor's *Settled* follows delivery, not `03` (founder decision 1; F3; R42c) | `interpret.rs` unit tests `settled_follows_the_last_claim` and `one_claim_of_two_is_not_settled`, both red first | v4 §2 |
| **P20** | `counter_update` produces `SenderCounterUpdated` (0x0c); `pending_final = 0` → `03`; the Finalized branch then changes **nothing** — a settlement already `settled` is left alone | `interpret.rs` unit test `finalized_after_a_claim_changes_nothing`, which separates the two hypotheses IN TIME: the claim settles and stamps in one block, 03 arrives in the next and must move neither stamp. `finalized_after_a_claim_is_settled` beside it asserts the end state only, and an end state cannot tell "03 left it alone" from "03 settled it" | v4 §2 |
| **P21** | The leg's `finalized` status gets its producers (Q5): `SenderCounterUpdated` → `sender_status = 'finalized'`; `ReceiverClaimed` → `receiver_status = 'finalized'`. The mediator has no finalized state and **0049** removes it from that CHECK alone | `interpret.rs` unit tests `both_sides_of_a_leg_reach_finalized` and `the_mediator_has_no_finalized_state` (the second asserts against the DATABASE, not the enum) + **0049** | v4 §2 |
| **P22** | Receiver-side reverts, end to end (R47). PRODUCER: the mediator branch raises one `revert` per affirmed side of ours — `<settlement>:sender` and/or `<settlement>:receiver`, asserted by domain_ref rather than by "any revert". RUNNER: it parses that side, reverts the sender through the EXISTING path (whose `Unbuilt` halt stays — an investor sender still has none) and the receiver through `ReceiverRevertAffirmationProof`, with `is_issuer` taken from the table the key was found in, never from the side. INTERPRETER: `ReceiverAffirmationReverted` (0x0e) writes `receiver_reverted_at`, and "ours" counts a leg whose sender **or** receiver is a key we custody | `interpret.rs` tests — `both_sides_affirmed_raises_a_revert_for_each`, `a_rejection_after_our_receiver_affirmed_raises_a_revert`, `a_receivers_revert_lands_on_the_receivers_side`; `tests/approve_arc.rs` for the runner's side-parse | v4 §3 |
| **P23** | The (b) guard's docblock says exactly what the code checks — the contiguous suffix the cursor replays, not "any block" | `interpret.rs` doc + the existing different-block test | — |
| **P24** | A stranger's leg revert does not move OUR `domain_state` | `interpret.rs` unit test `a_strangers_revert_moves_nothing_of_ours` | v4 §3 |
| **P25** | Fixed histories replay identically in both orders: "a Finalized after a completed revert changes nothing"; "a rejection then a stranger's revert changes nothing of ours". The suffix the cursor replays is what is re-run, not a single block | `interpret.rs` tests — `a_finalized_after_a_completed_revert_changes_nothing` and `a_strangers_revert_moves_nothing_of_ours`. Not a `tests/fixed_histories.rs`: they need the interpreter's own fixture, and a second file would have been a second copy of it | — |
| **P26** | **A mediator reject attempted after the settlement is `Executed` is refused by the pallet** (founder addition 2). Our record is unchanged; the pallet's error name and block are captured. The harness must bypass OUR preconditions so that what is measured is the chain's refusal, not our guard | **Landed in 21b**: `mediator-reject <settlement> --force` behind `--features harness`. Offline (`tests/harness_reject.rs`, run under the feature by CI and `chain:rust`): an Executed settlement is refused by OUR guard before any dial without `--force`; with it the act reaches the submit path and fails at the dead socket; a pending settlement is refused either way and told the product path. The refusal line and whether a refused reject consumes a nonce are the LIVE measurement — `burst::submit` prints both shapes | v4 §2 |

### Item 4 — the chain-facing hygiene the upgrade needs

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P27** | Every `SETTLEMENT_KINDS` name exists in the vendored metadata's ConfidentialAssets event list; a rename is a refusal at boot, not a silent miss (F2) | `tests/event_roster.rs` | v4 §5 |
| **P28** | The test fixtures' variant numbers are pinned against the same metadata; a renumber fails the fixtures instead of passing them (F2) | `tests/event_roster.rs` | — |
| **P29** | Every command prints the runtime version (`state_getRuntimeVersion`) as its first line and refuses to start on a spec mismatch; the mismatch path has its own test. **An UNREADABLE runtime is a line, not a refusal** (ruling 45's discipline): the node-outage drill drains against a dead socket and expects the job to say "could not ask". Commands that dial nothing print the vendored spec | `tests/event_roster.rs` (`preflight_refuses_a_spec_mismatch`); `tests/boot_prologue.rs` (the command table against `main.rs`'s arms, the offline set, and the BINARY itself: first line, stderr for the two JSON emitters, the usage path) | v4 §0 |
| **P30** | The watcher retries a node connect timeout with bounded backoff instead of exiting | `watcher.rs` unit test with an injected failing connector | v4 §5 |
| **P31** | ~~Block fetches are batched;~~ the measured per-block cost is printed so the next figure is a measurement and not a guess. **The figure INCLUDES the block-time read** (R44) — a cost measured without the read it now carries is the wrong number. **Landed in 18/19**: the cycle line ends `— <ms> ms, <ms>/block, <n> node reads, <n> time reads`, counted by the loop as it makes them. **OWED — batching**: `chain_getBlockHash`'s list form needs jsonrpsee's param types, which the gateway does not depend on directly; pulling the dependency in silently is not this checkpoint's to do | `watcher.rs` (`a_scan_over_a_fake_chain_counts_its_reads` — the report's count against the fake chain's own tally); the figure itself is measured live | v4 §5 |
| **P32** | `interpret-once` prints `caught up : cursor at block N, nothing further harvested` and **exits 3** when the interpreter's cursor is AT the watcher's (F-C2: the predicate is the early return `from > harvested_to`, never the event count — an empty window with more harvested ahead prints its window and exits 0). `drain-once` on an empty queue takes the same code (`nothing to drain : the queue is empty`); a failed job stays 1. The runbook's loop runs in a subshell with the code captured | `interpret.rs` (`an_empty_window_with_more_ahead_is_not_caught_up`, pure); `chain.rs` (the exit-code table) | v4 §6 |
| **P33** | `rejected_at`, `reverted_at`, `settled_at`, `claimed_at` carry the BLOCK's time, from `chain_events.block_time`; the panel's "raised" reads block time, zone-marked; a row with no block time falls back to `now()` and says so | `interpret.rs` unit test `timestamps_come_from_the_block` | v4 §2, §3 |
| **P33a** | **The watcher reads block time ONLY for blocks that keep at least one event** (R44). A block scanned and discarded costs no extra read, and a test asserts the read count against a scan over mostly-empty blocks | `watcher.rs` unit test `empty_blocks_cost_no_time_read` | v4 §5 |
| **P34** | `chain_jobs.settlement_id` is set by ingest, mediate and revert as well as settle; the reader's lookup has more than one door. Landed: the ingest raise (20, gateway), `mediate` (22, the seam's enqueue — the web half); revert, affirm, claim and counter_update already wrote it; settle back-fills when it runs (ruling 38) | `interpret.rs` (`the_ingest_raise_names_its_settlement` — the interpreter handed only the harvest; in the crate because the seat's pair is `pub(crate)`, C8); `apps/web/scripts/__tests__/platform-affirm.test.mjs` (mediate's column set); the reader's second door is P35's | v4 §6 |
| **P35** | `sender-state` accepts a job id as well as a settlement id and says which table it looked in | `tests/tenant_context.rs` | v4 §2 |
| **P36** | A zero-row apply is REPORTED with the event that produced it (`applied 0 rows for <kind> at B:I — nothing matched`; `apply_one` distinguishes "matched no row" from "nothing to write"); the interpreter's pass line names the settlements it touched (`… recorded only — settlements: <ids>`), one `pass_line()` for `interpret-once` and `serve` | `interpret.rs` (`a_zero_row_apply_is_named`, `the_pass_line_names_the_settlements_it_touched`) | v4 §6 |
| **P37** | The gateway prints the status byte in decimal beside the hex, because Studio renders `bytea` as base64 (`…CAI=` is 02, `…CAM=` is 03) | `interpret.rs` unit test on the rendering helper | v4 §3 |
| **P38** | Every drain runner's "included at" line carries block NUMBER and extrinsic, on the model of `sender-affirm` — one `Evidence::included_at()` for all nine sites; a header read that failed says `included (block number not read)` rather than fabricating block 0. `ingest` submits nothing and has no such line | `burst.rs` (`the_inclusion_line_carries_block_and_extrinsic_or_says_what_it_lacks`) | v4 §2 |

### Item 5 — the web side and the harness

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P39** | The investor's four words — *Settling*, *Not completed*, *Returned*, **Settled** — come from a server-computed map, and no word IS its own domain state. *Not completed* is witnessed, not assumed (it was not seen in Sitting Four) | `settlement-verdict.test.ts` (not a separate `settlement-words.test.ts` — the letter and the word are one subject). **The smoke's negative sweep over the rendered page moves to C · 22**, with the other web debts | v4 §2, §3 |
| **P40** | **The issuance panel shows the chain's status byte beside the record's word, and a quiet "cleared" mark when 03 arrives** — the second word lives only on the operator's surface (founder decision 1) | `apps/web/src/app/signed-in/issuance/__tests__/ingested-words.test.tsx`; the investor negative sweep proves the byte never crosses to `/m/[slug]/invest` | v4 §2 |
| **P41** | The sticky `?msg=` flash clears on the next navigation | `scripts/smoke.mjs` | — |
| **P42** | Two LIVE offerings with the same name are refused or disambiguated on the panel | `apps/web/src/modules/platform/__tests__/offerings.test.ts` | — |
| **P43** | The invite link is not a bare secret on the page: masked, or behind a copy control | `scripts/smoke.mjs` | — |
| **P44** | Smoke asserts no session value appears in a production page's source | `scripts/smoke.mjs` | — |
| **P45** | `chain_settlement_legs` declares its identity as a PRIMARY KEY, not a UNIQUE named `_pk` (Q4) | `apps/web/src/db/__tests__/issuance-schema.test.ts` | — |
| **P46** | `Config::from_env` is the only loader — the R35 invariant as a test, not a habit. Landed in **21b** (gateway), not 22 (web) as the table said | `tests/tenant_context.rs` (`config_from_env_is_the_only_loader` — every source file's production text scanned for `dotenvy::` and the database-URL read) | — |
| **P47** | `pnpm gate chain` names its `db:replay` loudly before it runs — `db-replay.mjs` prints `db:replay — DROPPING schemas public and drizzle on <host>/<database>, then replaying from 0000 — every local row goes` on stderr before connecting | `apps/web/scripts/__tests__/gate-boundary.test.mjs` (order and stream, against the live source) | — |
| **P47a** | **The house chain runs every cargo step CI runs, in CI's order** (R46): `cargo fmt --check` → `cargo clippy --all-targets -- -D warnings` → `cargo test`, from `services/chain`, as `chain:rust` inside `pnpm chain`. The guard reads the cargo steps out of the WORKFLOW and checks them against the SCRIPT — both sides asked for themselves, so a step added to CI fails the guard until the local gate gains it. Mutation-proved from both directions | `scripts/__tests__/gate-boundary.test.mjs` | — |
| **P48** | The reader prints `provenance : cached (observed at block N)` on the cached arm, as it already does on the derived arm | `prover_state.rs` (`a_reader_derives_a_state_with_a_recorded_mint`, beside §6a's recorded-mint twin, which is the same commit's other arm) | v4 §2 |
| **P49** | `missing_docs` is denied for the gateway crate — the lint that would have caught `cfcdc52`. Measured before a line was written: **182** items, 9 in the generated module and 173 ours at 158 sites, 126 of them struct fields. The shape that follows from that size: deny at the root, the generated module allowed whole, each existing site allow-listed with a dated marker, and a list that can only shrink | `services/chain/gateway/src/lib.rs`; `tests/missing_docs_ratchet.rs` — a bare allow refused, one marker too many red, the deny lowered red, and a new undocumented item does not compile | — |

---

## 1a · Producers — who raises which job, on which event (R42)

**r1's defect, owned.** r1 specified runners and no producers. At `11914da` the
interpreter raises exactly two kinds — `ingest`
([interpret.rs:244-252](services/chain/gateway/src/interpret.rs#L244-L252)) and
`revert` ([interpret.rs:608-616](services/chain/gateway/src/interpret.rs#L608-L616))
— so every runner r1 planned would have been a hand that nothing ever called, and
Sitting Five would have driven the happy path entirely by `drain-once` on jobs an
operator enqueued by hand. That is a harness pretending to be a product.

### (a) The custody acts — raised by the INTERPRETER, platform-origin only

Custody acts are ours to perform because we hold the keys; nothing about them is a
policy question, so they belong where the chain's own events are read.

| Event | Raises | `domain_ref` | Why there |
|---|---|---|---|
| `SettlementCreated` | `affirm` (sender) | `<settlement>:sender` | The settlement exists and our sender must affirm it |
| `SenderAffirmed` on a leg of ours | `affirm` (receiver) | `<settlement>:receiver` | Our receiver's affirmation completes our side |
| `SettlementStatusUpdated 01` (Executed) | `claim` (receiver) | `<settlement>` | C37 — the platform drives the receiver claim |
| `SettlementStatusUpdated 01` (Executed) | `counter_update` (sender) | `<settlement>` | The sender's finalisation, the fourth act |
| *(no event — the first receiver-side act)* | `register_account_assets`, performed INSIDE `affirm :receiver`, `claim` and `revert :receiver` before their proof | *(the enclosing act's)* | **The fifth act (R50)**: the receiver's account is registered for the asset before its first proof. Not a job of its own — one shared helper, asked of the chain (`AccountAssetRegistrations`), submitted only on *NotRegistered*, waited on *Unreadable* (R45), never on the sender's side, which the burst registers |

**Idempotent exactly as `ingest` and `revert` are**, and in their exact words —
`on conflict (kind, domain_ref) where state <> 'failed' do nothing`
([interpret.rs:245-247](services/chain/gateway/src/interpret.rs#L245-L247),
[:608-610](services/chain/gateway/src/interpret.rs#L608-L610)). The `where` clause is
not decoration: 0032 made a FAILED job release the idempotency key, so a producer
that omitted it could never re-raise an obligation whose first attempt failed.
Re-interpreting a block raises nothing further (P54) — C24's idempotency, the same
shape [interpret.rs:577-583](services/chain/gateway/src/interpret.rs#L577-L583)
already reasons about.

**The `domain_ref` discriminator, and why it is needed.** `chain_jobs` keys
idempotency on `UNIQUE(kind, domain_ref)`
([0026:77](apps/web/drizzle/0026_chain_slice_substrate.sql#L77)). Under Q1's single
`affirm` kind, the sender's and the receiver's obligations would collide on one
settlement id and the second would silently do nothing. So **the party lives in the
`domain_ref`, not in `params`** — `<settlement-uuid>:sender`. One home for the fact:
a `params.party` beside a `domain_ref` that already says it is two sources of truth
for one thing, and that is what rots. The shape is already anticipated —
`tenant_of_settlement` matches `domain_ref like $1::text || ':%'`
([chain.rs](services/chain/gateway/src/chain.rs)) — so the reader needs no change.

`claim` and `counter_update` key on the bare settlement id because there is exactly
one of each per leg and **the slice is constrained to one leg**. A multi-leg slice
must move both to `<settlement>:<leg_id>`; that is named here as a future migration
rather than discovered later.

**Order is our choice, not the chain's.** We raise the receiver's affirm only once
`SenderAffirmed` is seen, to keep one obligation of ours in flight at a time. The
chain does not care: C39 says affirmations are unordered, and P51's test drives a
receiver-first history to prove the interpreter reads it correctly either way.

**Nothing is raised for an external settlement.** A stranger's settlement gets no
custody act from us — we hold none of its keys. That negative is P53, and it is the
same lesson ruling 40(c) taught on the revert side, where an unconditional raise
produced a job with nothing to do.

### (b) The approve-side `mediate` — a POLICY act, and it stays in the APP

The mediator's approval answers *may this investor receive this delivery?* That is a
rules question, and two things put it on the app side rather than the sidecar:

- **ADR-0020 Decision §2** — the affirmation submitter reads only PERSISTED verdicts;
  it never judges.
- **C21** — the chain service's role has no grant on `verdicts` at all. The sidecar
  is structurally incapable of authoring one, which is the property that makes §2
  true by schema rather than by discipline.

So the settlement-time verdict is a **run of the same rules engine** (C35), judged
under the offering's pinned ruleset, with:

| Field | Value |
|---|---|
| `action` | **`SETTLE`** — see below |
| `subject_id` | the investor |
| `ruleset_version` | the offering's pinned version, **NOT NULL** |
| `allowed` | true or false, with reasons either way |

**Naming the action: `SETTLE`, joining `RULESET_JUDGED_ACTIONS`.** It is neither of
the other two families, and the DDL already knows the difference. `REFUSE_SETTLEMENT`
is the stranger's letter — no subject, no ruleset, never allowed (0043). The `GRANT_`
family is platform gating, no ruleset. A settlement-time judgement is neither: it has
a defendant and it is judged under a rulebook. `SETTLE` sits beside `INVEST`, `SELL`
and `WITHDRAW` in [compliance/index.ts:58](apps/web/src/modules/compliance/index.ts#L58),
which is exactly ADR-0020's "the verdict runs twice" made legible — `INVEST` at order
time, `SETTLE` at settlement time.

**It needs no new CHECK, and that is the point (P56).** There is no enumerated CHECK
on `verdicts.action`; the two that exist are the 0043 biconditionals. `SETTLE` matches
neither `GRANT\_%` nor `REFUSE_SETTLEMENT`, so those CHECKs *already* force a non-null
`ruleset_version` and a non-null `subject_id` on it. A malformed settlement-time
verdict is refused by the database without a line of new DDL — the vocabulary was
built to hold this.

**Built as the approve twin of `platform-reject.mts`.** One script,
`apps/web/scripts/platform-affirm.mts`, that RUNS the rules and writes whichever
letter they say — an allowed `SETTLE` or a refusal — through the same public seams
(`compliance.evaluate`, `recordVerdict`, `seam.mediate`), widening nothing. The 0040
key `(tenant_id, verdict_id, verdict_allowed)` is what lets the runner sign
`accept = true`, and a refusal simply cannot produce an approving signature because
the FK will not carry it.

**Invoked by hand in Sitting Five. Automatic scheduling is DEFERRED to the deploy
slice, and here is the reason, written down as the ruling asks:** an automatic
settlement-time verdict needs something to run it on a schedule, and this repo has no
scheduler — the extraction trigger in ADR-0002/0009 is explicit that a background
workload outliving request/response gets a Postgres job table first and real
infrastructure only when volume demands it. Building a scheduler to run one verdict
would be bolting infrastructure on ahead of its trigger. The hand act is honest for a
sitting, and it exercises the identical code path the scheduler will later call.

### (c) The criteria

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P50** | `SettlementCreated` on a PLATFORM-origin settlement raises exactly one `affirm` job at `<settlement>:sender` | `interpret.rs` tests — `the_interpreter_raises_the_custody_acts`. Not a `tests/producers.rs`: the producers ARE the interpreter, and its fixture already holds the harvest, the cursor and the legs | v4 §2 |
| **P51** | `SenderAffirmed` on a leg of ours raises `affirm` at `<settlement>:receiver`; a receiver-first history is still interpreted correctly (C39) | `interpret.rs` tests — same test | v4 §2 |
| **P52** | `SettlementStatusUpdated 01` raises one `claim` and one `counter_update` (C37) | `interpret.rs` tests — same test | v4 §2 |
| **P53** | An EXTERNAL settlement raises NO custody act — the negative, driven with a stranger's full history | `interpret.rs` tests — `an_external_settlement_raises_no_custody_act` | v4 §3 |
| **P54** | Re-interpreting any of those blocks raises zero additional jobs; the queue count is asserted before and after. **And a FAILED obligation can be raised again** — carried by 0032's PARTIAL unique index, not by the producer's `on conflict` predicate, which two mutations proved inert | `interpret.rs` tests — same test, plus `a_failed_custody_act_is_raised_again`, mutation-proved against the INDEX | — |
| **P55** | The settlement-time verdict is a `SETTLE` run of the rules engine under the offering's pinned ruleset, subject = the investor, `ruleset_version` set, and one judgment per settlement | `settlement-verdict.test.ts` — `judgeSettlement` driven end to end against a real pinned ruleset: allowed for GB, REFUSED for a jurisdiction the ruleset excludes (a real engine outcome, not a flag), and convergent on a second run. Mutation-proved twice: recording `allowed: true` unconditionally, and recording a version other than the offering's. **The `mediate` ENQUEUE is the script's, not `judgeSettlement`'s, and is covered by P57** | v4 §2 |
| **P56** | A malformed settlement-time verdict is refused by the DATABASE — 0043's CHECKs bind `SETTLE` to a non-null ruleset and subject with no new DDL. Mutation-proved by attempting all three malformed shapes inside a rolled-back transaction (rule 10) | same file | — |
| **P57** | `scripts/platform-affirm.mts` runs the rules and writes whichever letter they say, through the same public seams; `refuseIngestedSettlement` is untouched and stays external-only | **Landed in 22** — `apps/web/scripts/__tests__/platform-affirm.test.mjs` drives the script as a process: an external settlement exits 1 naming the refusal; a platform settlement records one SETTLE verdict and one `mediate` job with its settlement named. (Earlier r6 text follows.) The row named `apps/web/scripts/__tests__/platform-affirm.test.mjs` and that file was never written; the script is landed, so this is a debt rather than future work. What IS proven today: the judgment half by P55, and the seam it raises through by `mediate_verdict_gate`'s existing gate tests. What is not: that the SCRIPT composes them, and that it refuses an external settlement | v4 §2 |
| **P58** | Automatic scheduling is deferred to the deploy slice with its reason recorded in ADR-0009's register — a tracked home with a vehicle, not a PR body (workflow rule 6) | `docs/adr/0009-deferred-decisions-register.md` | — |

---

## 2 · Schema — eight migrations, each landing with its code (R43)

**r1's defect, owned.** r1 put the whole schema in one migration at Checkpoint A.
That contradicts its own P15 ("each lands in the same commit as its runner") and it
does not build: 0045 dropped `chain_settlement_legs.reverted_at` in commit 1 while
`interpret.rs` still writes it at
[:641](services/chain/gateway/src/interpret.rs#L641) and reads it at
[:680](services/chain/gateway/src/interpret.rs#L680) until commit 10. Checkpoint A
would have been red on `cargo test` and every commit between 1 and 10 broken.

**One precision on the ruling, which does not change it.** The ruling names lines
641, 675 and 680. Line 675 is `chain_settlements.reverted_at`
([interpret.rs:673-676](services/chain/gateway/src/interpret.rs#L673-L676)) — the
SETTLEMENT's column, which no migration here drops; it survives untouched. The two
that break are **641** (the leg's, written) and **680** (the leg's, read in the
`exists` sub-select). The ruling stands as issued; the fix is the same.

**The rule adopted**: a migration lands in the commit that needs it, numbered in
commit order, and **every commit builds and passes its own tests**. Checkpoints are
green as wholes, not merely at their last commit.

| Migration | Commit | Carries |
|---|---|---|
| `0045_the_ingest_names_its_disposition` | A · 1 | disposition column + CHECKs; the legs' key kinds; **`chain_jobs.deferrals`** (F9); the legs' PK |
| `0046_only_the_chains_answer_advances_the_bound` | A · 3b | `chain_jobs.absent_reads` + its two CHECKs (R45a) |
| `0047_the_settlement_names_its_claim` | B · 6 | `chain_settlements.claimed_at` |
| `0048_the_eighth_job_kind` | B · 7 | kind CHECK += `affirm` |
| `0049_the_ninth_job_kind` | B · 9 | kind CHECK += `counter_update`; mediator status CHECK loses `finalized` |
| `0050_reverts_told_apart_by_side` | B · 10 | `sender_reverted_at`, `receiver_reverted_at`, and the backfill |
| `0051_the_old_revert_column_goes` | B · 10 | drops `reverted_at` |
| `0052_the_block_brings_its_own_clock` | C · 19 | `chain_events.block_time` |

The SQL below is the intent this plan is approved on. Each file is produced by
`pnpm db:generate` and then read line by line, per iron rule 7 — never hand-written
into the history.

### 0045 — with Checkpoint A commit 1

```sql
-- THE INGEST'S DISPOSITION (R36). NULL until an ingest has run; then one of three
-- words, queryable without decoding anything.
ALTER TABLE "chain_settlements" ADD COLUMN "ingest_disposition" text;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_ingest_disposition_check" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."ingest_disposition" in ('recorded', 'unindexed', 'cleared'));--> statement-breakpoint
-- Only an EXTERNAL settlement is ingested; a platform one raised its own legs.
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_disposition_is_external" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."origin" = 'external');--> statement-breakpoint

-- WHICH KIND OF KEY THE COLUMN HOLDS. Both are 32 bytes, so the width CHECK cannot
-- tell them apart and a reader would have no way to know a party was recorded by
-- the key the LEG carries rather than the key the chain indexes. Default 'account'
-- keeps every existing row true.
ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_sender_key_kind_check" CHECK ("chain_settlement_legs"."sender_key_kind" in ('account', 'encryption'));--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_receiver_key_kind_check" CHECK ("chain_settlement_legs"."receiver_key_kind" in ('account', 'encryption'));--> statement-breakpoint

-- THE COUNTER THE BOUND READS (F9). `defer` gives the ATTEMPT back on purpose and
-- must go on doing so; but nothing counted the WAITS, and R36's bound needs a number
-- that grows. Incremented by `defer` from commit 3.
ALTER TABLE "chain_jobs" ADD COLUMN "deferrals" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_deferrals_nonnegative" CHECK ("chain_jobs"."deferrals" >= 0);--> statement-breakpoint

-- THE LEGS TABLE DECLARES ITS IDENTITY. It was a UNIQUE named "_pk", which reads as
-- a primary key in every tool and is not one. No FK references it, both columns are
-- already NOT NULL, and `on conflict (settlement_id, leg_id)` keeps working because
-- a PK is a unique index.
ALTER TABLE "chain_settlement_legs" DROP CONSTRAINT "chain_settlement_legs_pk";--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_pkey" PRIMARY KEY ("settlement_id","leg_id");
```

### 0046 — with Checkpoint A commit 3b (only the chain's answer advances the bound)

```sql
-- THE COUNTER THE BOUND ACTUALLY READS (R45a). `deferrals` counts every wait,
-- including waits caused by our own inability to ask. "Not indexed by the
-- chain" is a claim ABOUT THE CHAIN, so it may only be advanced by the chain
-- answering — a strict subset, hence the second CHECK.
ALTER TABLE "chain_jobs" ADD COLUMN "absent_reads" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_absent_reads_nonnegative" CHECK ("chain_jobs"."absent_reads" >= 0);--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_absent_reads_within_deferrals" CHECK ("chain_jobs"."absent_reads" <= "chain_jobs"."deferrals");
```

### 0047 — with Checkpoint B commit 6 (`ReceiverClaimed` settles)

```sql
-- THE SETTLEMENT'S CLAIM TIME. The leg has one; the settlement did not, and
-- *Settled* is now keyed on the claim.
ALTER TABLE "chain_settlements" ADD COLUMN "claimed_at" timestamp with time zone;
```

### 0048 — with Checkpoint B commit 7 (the `affirm` runner)

```sql
ALTER TABLE "chain_jobs" DROP CONSTRAINT "chain_jobs_kind_check";--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_kind_check" CHECK ("chain_jobs"."kind" in ('tokenize', 'provision_investor_account', 'settle', 'mediate', 'claim', 'revert', 'ingest', 'affirm'));
```

### 0049 — with Checkpoint B commit 9 (the `counter_update` runner)

```sql
ALTER TABLE "chain_jobs" DROP CONSTRAINT "chain_jobs_kind_check";--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_kind_check" CHECK ("chain_jobs"."kind" in ('tokenize', 'provision_investor_account', 'settle', 'mediate', 'claim', 'revert', 'ingest', 'affirm', 'counter_update'));--> statement-breakpoint

-- THE MEDIATOR HAS NO FINALIZED STATE (Q5). Sender and receiver keep theirs and gain
-- producers in this same commit; the mediator's had none and never can — the pallet
-- does not finalise a mediator's affirmation separately.
ALTER TABLE "chain_settlement_legs" DROP CONSTRAINT "chain_settlement_legs_mediator_status_check";--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_mediator_status_check" CHECK ("chain_settlement_legs"."mediator_status" in ('pending', 'affirmed', 'rejected'));
```

### 0050 and 0051 — with Checkpoint B commit 10 (receiver-side reverts)

**TWO MIGRATIONS, NOT ONE, and the reason is the tool.** Dropping `reverted_at` in
the same generation that adds the two side columns makes `drizzle-kit` ask whether
that is a RENAME, and the prompt needs a TTY it does not have here. Splitting it is
also the safer order and what a careful migration does anyway: 0050 adds and
backfills, 0051 drops. Everything after shifts by one.

**0050** — add and backfill:

```sql
-- REVERTS TOLD APART BY SIDE (F4). The old column could not carry two.
-- The backfill is exact: every revert measured to date is a SENDER revert (Sitting
-- Four, block 25761175), and there is no receiver-affirm producer before commit 7
-- for one to have come from.
ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_reverted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_reverted_at" timestamp with time zone;--> statement-breakpoint
UPDATE "chain_settlement_legs" SET "sender_reverted_at" = "reverted_at" WHERE "reverted_at" is not null;
```

**0051** — and only then drop, which is why they are two:

```sql
ALTER TABLE "chain_settlement_legs" DROP COLUMN "reverted_at";
```

**This is the commit that also rewrites [interpret.rs:641](services/chain/gateway/src/interpret.rs#L641)
and [:680](services/chain/gateway/src/interpret.rs#L680)** — the write becomes
`{party}_reverted_at` and the read becomes
`coalesce(l.sender_reverted_at, l.receiver_reverted_at) is not null`. Migration and
code in one commit is the whole point of R43.

### 0052 — with Checkpoint C commit 19 (chain-anchored timestamps)

```sql
-- THE BLOCK'S OWN CLOCK (F6). Nullable: rows harvested before this migration have no
-- block time and never will, so the interpreter falls back to now() and PRINTS that
-- it did.
ALTER TABLE "chain_events" ADD COLUMN "block_time" timestamp with time zone;
```

**No RLS or policy change is needed and none is included.** The three tables touched
already carry `ENABLE` + `FORCE` with their own policies, and the grants are
TABLE-level (`GRANT SELECT, INSERT ON chain_events TO fiamora_chain`,
[0036:76-77](apps/web/drizzle/0036_watcher_harvest.sql#L76-L77)), so added columns
inherit. `security-substrate.test.ts`'s drift guard is the check on that claim, not
this sentence.

**Mutation obligations (rule 10, rule 15).** Each new CHECK gets an attempt-based
proof inside a rolled-back transaction, and re-running must leave **zero** rows. The
PK swap gets a duplicate-insert attempt. The `ingest_disposition` external-only CHECK
gets a planted platform-origin row that must be refused. Each proof lands in the same
commit as its migration.

## 3 · Commit sequence

Small commits, each reviewable alone, each signed off. A behaviour change lands with
its red test **first** in the same commit; **a migration lands with the code that
needs it** (R43); **every commit builds and passes its own tests**. Grouped into the
charter's four checkpoints; the architect audits commits at each boundary and the
build stops there.

### Checkpoint A — the migration and R36 (P1–P8, P45)

| # | Commit | Carries |
|---|---|---|
| 1 | `feat(db): 0045 — the ingest names its disposition` | 0045 + its mutation proofs, including `chain_jobs.deferrals` (F9). No Rust |
| 2 | `test(gateway): the ingest's dispositions, red` | `tests/ingest_dispositions.rs`, P1–P5 failing |
| 3 | `feat(gateway): the ingest reaches a terminal disposition (R36)` | `unindexed`, `cleared`, the bounded party deferral, `defer` incrementing `deferrals` (F9), the encryption-key fallback, the unreachable-branch test (F7) |
| 4 | `feat(web): the panel says the disposition's word` | P6, with the state planted so the guard can see the form (rule 18) |
| 3b | `fix(gateway): only the chain's answer advances the bound` | **0046** + the three-way `PartyLookup`, the `PartyIndex` seam, R45(b)'s precedence, P1a and P2a. Landed AFTER commit 4 in history because the audit found it there; numbered 3b because it belongs to commit 3's work |

### Checkpoint B — the approve side, the claim and the producers (P15–P26, P39, P40, P50–P58)

| # | Commit | Carries |
|---|---|---|
| 4b | `build(gate): the house chain runs CI's Rust steps` | **R46** — `chain:rust`, the workflow-vs-script parity guard (P47a), r5, and the canon candidate for D |
| 5 | `test(gateway): settled follows the last claim, red` | P19's two unit tests against the current interpreter, failing |
| 6 | `feat(gateway): ReceiverClaimed settles when every leg of ours is claimed` | **0047** + F3's change (R42c) |
| 7 | `feat(gateway): the affirm runner, either side` | **0048** + the runner + `tests/approve_arc.rs` |
| 8 | `test(gateway): the approve side against an allowed SETTLE verdict` | **NO RUNNER CHANGE WAS NEEDED** — `accept` is derived from the linked outcome (ruling 26), so the runner that signs a rejection signs an approval, and PR 8 already proved the FK refuses a mismatched claim. What was missing was a test that the approve half is reachable with the letter PR 9 introduces, and that mediation still needs no recorded legs (P7) |
| 9 | `feat(gateway): the claim and counter-update runners, and finalized's producers` | **0049** + BOTH runners + P20, P21. **The CLAIM runner had no commit anywhere in this plan** — a gap, filled here, because `claim` and `counter_update` are one shape (`custody_act`) and P52 raises both |
| 10 | `feat(gateway): receiver-side reverts and a receiver-side ours` | **0050 + 0051** (split for the TTY reason above) + the rewrite of `interpret.rs` 641/680 + P22 + C4 note 2 |
| 10b | `fix(gateway): a revert per side` | **R47** — `revert` keyed `<settlement>:sender` / `:receiver` as `affirm` is; one raised per affirmed side of ours; the runner parses the side and reverts the receiver through `ReceiverRevertAffirmationProof`. No migration: `domain_ref` is text. **Landed second-to-last in checkpoint B, six commits after this position, because the audit found it there; numbered 10b because it belongs to commit 10's work** — the same shape as 3b |
| 11 | `docs(gateway): the same-block guard says what it checks — and cfcdc52, again` | P23 — and a self-report: commit 6 inserted `our_legs` between the ruling-40(a) docblock and its function, reassigning fourteen lines of doc to a function they were not written about. The same defect as `cfcdc52`, in the same file, three weeks on |
| 12 | `fix(gateway): a stranger's revert moves nothing of ours` | P24, P25 — and the test found a LIVE defect: ruling 34b's carried note (d). The (d) branch asked only whether SOME leg carried a revert, so on a settlement none of whose legs we hold a stranger's withdrawal promoted our record `rejected → reverted`. `our_reverted_legs` is the missing half |
| 13 | `feat(gateway): the interpreter raises the custody acts` | **R42(a)** — P50–P54. After the runners exist, so no kind is ever raised before it is executable |
| 14 | `feat(web): the settlement-time verdict and the approve twin` | **R42(b)** — `SETTLE`, `platform-affirm.mts`, P55–P58 |
| 15 | `feat(web): the investor's fourth word and the panel's status byte` | P39, P40 on the INGESTED section |
| 15b | `feat(web): the operator's byte and mark on OUR settlements` | **R48** — the same read and the same component (one home, not a copy) beside our settlement's word in `chain-panel.tsx`; `chainStatus` on `SettlementSummary`; a words test for that section; the investor negative sweep untouched |

### Checkpoint C — the hygiene (P27–P38, P41–P44, P46–P48)

| # | Commit | Carries |
|---|---|---|
| 16a | `feat(gateway): the receiver's account is registered for the asset before its first proof` | **R50** — the fifth act inside `affirm :receiver`, `claim` and `revert :receiver`; the halt's named precondition; the three-answer probe seam and its tests. FIRST in C, because the founder's checkpoint resumes on it |
| 16 | `feat(gateway): the event roster is asserted against the metadata` | P27, P28 and the boot refusal |
| 17 | `feat(gateway): every command prints the runtime version` | P29 |
| 18 | `fix(gateway): the watcher retries a connect timeout` | P30, P31 |
| 19 | `feat(gateway): chain-anchored timestamps` | **0052** + block time read only for kept-event blocks (P33, P33a, R44) |
| 20 | `fix(gateway): every settlement-bearing job names its settlement` | P34 |
| 21 | `fix(gateway): the drains say where and what` | P32 (exit 3, F-C2), P35, P36, P37, P38, P48, **R49** (the sender revert folds), and §6a's reader test with a recorded mint |
| 21b | `feat(gateway): the harness measures the pallet` | **P26**'s `mediator-reject <settlement> --force` behind `--features harness`, with its offline tests run under the feature by CI and `chain:rust`; `stranger-register <tag> <on-chain-asset-id>` (the act `stranger-raise`'s refusal has named since PR 8); `stranger-keys`' advice corrected to the runbook's order; **P46**; the `settlement_leg_count` probe narrowed to a liveness answer (§6a) — zero legs no longer read as `Foreign` |
| 22 | `fix(web): the panel's and the smoke's small debts` | P41–P44, P47, P57's owed test, **P34's web half** (`mediate` names its settlement), F-C1's word, the §6a web items (the walkthrough's step-5 text; the panel's root-age clock), and **P39's smoke sweep** — the NEGATIVE assertion over the rendered investor page, moved here from B because it belongs with the smoke's other work. The `no-client-js` guard is NARROWED, not deleted: two client components ride as enhancements (P41's flash clearer, P43's copy control), each named in the guard with its no-JS story, neither owning a form — a decision for the founder to ratify |

### Checkpoint D — the docs and the guards (P9–P14, P49)

| # | Commit | Carries |
|---|---|---|
| 22b | `fix(web): P42's words say what its rule does` | F-C3 — the rule stays PUBLISHED; banner, error message and describe title carry it; the docblock says why completed is in; a sixth case, mutation-proven |
| 22c | `fix(web): platform-affirm ends when its tick prints` | F-C4 — `closeDatabase()` in `db/index.ts`, called in the script's `finally`; measured 10,611 / 10,575 ms before and 565 / 588 ms after, asserted under an 8 s bound |
| 22d | `chore: ignore the per-machine settings file and the drive's logs` | `.claude/settings.local.json`; `services/chain/*.log`, the watcher's tee from a hand drive |
| 22e | `test: under the gate, a skipped test is a failed test` | **R51** — `tests/common/gate.rs`, one text, zero bytes in the production crate; `CHAIN_GATE=1` on both sides, cargo and vitest alike; the parity guard learns the variable; the custody-posture tests fail rather than skip under the gate and CI provisions the file they read; the scratch-database recipe in `services/chain/README.md` |
| 22f | `docs(adr): the deferred register after Checkpoint C` | eight entries with triggers, the last the founder's own from the drive |
| 22g | `fix(gateway): the interpreter accounts for every event, and a runner names the read that failed` | **F-D2** (the pass line's buckets sum to the event count, a raise is a bucket, `accounted()` enforced in code), **F-D3** (Finalized on a settled settlement writes nothing and raises no alarm), every runner read named with "no extrinsic was submitted", `requeue-due`, export-observer's §6a sentence |
| 23 | `test(ci): the DBML parity guard` | P10, P11, P12, mutation-proven red; the DBML regenerated at 0052 (it stood at 0044's); the generator emits no trailing newline; a table secured and later dropped is history, not posture |
| 24 | `docs(spec): the PR-8 checkpoint amendment` | P14, including **the rewrite of C38** (R42c), the counting model and the five acts; the citation sweep found one stale citer (`schema.ts`) and fixed it |
| 25 | `docs: canon from Sitting Four into CLAUDE.md` | P13, §7's rule — landed as rules 21–31, the ten the founder named plus §7's, each with its incident. The three candidates below were the seed: **R46's — LOCAL GREEN IS NOT CI GREEN UNTIL THE TWO RUN THE SAME STEPS** (`pnpm chain` exited 0 for a whole checkpoint while CI failed at its first step, because the house chain ran no Rust step at all; every local report was true and silent about the half that broke); **NEVER `git checkout -- <path>` ON A FILE WITH UNCOMMITTED WORK** — stash it or diff it to a scratch file first, because it reverts to HEAD and takes everything uncommitted with it; and **A GUARD THAT COMPARES TWO LIVE SOURCES EARNS ITS KEEP ON DAY ONE** — the kind-parity guard caught the replay's duplicate on its first run |
| 26 | `chore(gateway): deny missing_docs` | P49 — measured first: **182** undocumented items (9 generated, 173 ours at 158 sites). The larger shape followed: deny at the root, the generated module allowed whole, every existing site allow-listed with a dated marker, `tests/missing_docs_ratchet.rs` so the list can only shrink, and an ADR-0009 entry naming the debt |
| 27 | `docs(spec): dispose of Sitting Three's remaining two findings` | S3-8 and S3-9, recovered by re-running the sweep at the tip and dated against `11914da`. Sixteen doc sentences were wrong: five already false at Sitting Three, eleven written by this PR's own commits. §8 carries the disposition |

**Commits this plan did not schedule, and why they exist.** Each is separate so an
audit can judge it apart from the ruling's own work.

| Commit | Why |
|---|---|
| `test(gateway): the decoy precondition asserts polyculture, not heap order` (A) | A pre-existing heap-order flake, measured on both sides of the change before being called pre-existing |
| `test(gateway): the carried mediate_verdict_gate flake, diagnosed and fixed` (B) | The architect's carried watch since PR 8. Same species as the one above — an unordered `limit 1` asserted to return a named row. Rule 9's second site, so the shape is named in the comment |
| `fix(chain): the status read returns rows, and no Number() on the money path` (B) | Two guards caught commit 15's seam read: `tx.execute` returns a driver result, and `money-boundary` bans `Number(` across all of `src`. Removed rather than excluded |
| `style(gateway): cargo fmt (checkpoint A's CI, red on formatting alone)` (A, `1e897de`) | Checkpoint A's first CI run failed at `cargo fmt --check`, the FIRST step of the chain-gateway job, and never reached clippy or the tests. Formatting only; it is what R46 exists to prevent recurring |

**And the branch's own paperwork**, which precedes checkpoint A and belongs to no
checkpoint: `docs(chain): land PR 8's paperwork and the PR 9 charter` (step 1 of the
kick-off brief), then this plan and its revisions — `the PR 9 plan`, `r2`, `r3`, and
the r5 line inside 4b. Recorded so that every commit on the branch appears somewhere
in this document, which is the property r6 is for.

**Numbering against the ruling.** R43 named "block_time with commit 17" against r1's
sequence. Adding the two producer commits (13, 14) at the end of Checkpoint B pushes
Checkpoint C down by two, so block time is **commit 19**. Commits 6, 7, 9 and 10 keep
the positions the ruling gave them.

## 4 · Harness — what Sitting Five needs that does not exist

**R42 shrinks this list.** r1 listed the three custody acts as harness gaps needing
hand-enqueued jobs. With the interpreter raising them (§1a), they are not gaps: the
runbook runs `interpret-once`, reads the queue, and drains what the chain's own
events put there. That is the product's path, and driving it is the point of a gate.

So the sequence for the approve arc needs **no new command at all** — it is:

```
chain-gateway watch-once          # harvest
chain-gateway interpret-once      # raises affirm(sender)
chain-gateway drain-once          # submits it
chain-gateway watch-once          # harvests SenderAffirmed
chain-gateway interpret-once      # raises affirm(receiver)
chain-gateway drain-once          # …and so on to 01, claim, counter_update, 03
```

Every one of those lines already exists. What does not exist is **three** things.

| Need | Command | First line | Last line |
|---|---|---|---|
| The settlement-time verdict, run by hand (R42b) | `npx tsx apps/web/scripts/platform-affirm.mts <settlement-uuid>` | `── settlement-time verdict ────────` | `✓ SETTLE <outcome> — verdict <uuid>, mediate job <uuid> queued.` |
| A SECOND stranger, so the panel is polycultural (rule 16) | `chain-gateway stranger-raise sitting5b <asset> <tokens>` | `runtime      : 8001000` | `stranger-raise: settlement 0x… created — included at block <n>, extrinsic 0x…` |
| A reject attempted AFTER Executed, bypassing our own preconditions (P26) | `chain-gateway mediator-reject <settlement> --force` | `runtime      : 8001000` | `mediator-reject: REFUSED BY THE PALLET — <error name> at block <n>` |

**`--force` is the point of the last one.** Without it we would measure our own guard
refusing, which proves nothing about the chain. It exists only under
`--features harness`, it is in no release binary, and **its runbook step says in the
step text that it measures the pallet, not us** — because a `--force` that bypasses
our preconditions and then fails could otherwise be read as our guard working, the
exact inversion the criterion exists to catch.

**`platform-affirm.mts` prints no runtime line** and says so in its own docblock,
because it is app-side and dials no node — P29 binds the GATEWAY's commands, and
claiming a runtime version from a process that never asked one would be a worse lie
than the missing line. An earlier revision of this table invented one for it; the two
lines above are the ones it actually prints.

**The "cleared" case needs no new command** — it is produced by ORDER: refuse the
stranger's settlement first, let `03` land, and only then drain the ingest. The
runbook sequences it; the harness does not.

**Two harness debts carried from the charter** are in scope and named here so they are
not lost: `stranger-register` (unbuilt) and `stranger_keys`' stale advice. Both are
Checkpoint C, commit 22.

---

## 5 · The founder checkpoint for PR 9

**Drive by hand**, after Checkpoint B is audited and before the live gate:

1. `pnpm dev`, then open `http://localhost:3000/signed-in/issuance`.
2. Refuse the stranger's settlement (one click).
3. Open `http://localhost:3000/m/walkthrough/invest` in a second window.

**The fifth act, at the drain (R50).** The first `affirm :receiver` drained for an
investor account prints, before anything about a proof:
`registering: account 0x… for asset <n> — register_account_assets has never been
submitted for it`, then `registered: 0x… for asset <n> — included at block <b>,
extrinsic 0x…`. That is ONE extrinsic on the platform signer's nonce — the same
signer as every act — so the nonce moves one more than the acts alone would move
it, and the settlement's evidence gains a `register_account_assets` row before its
`receiver_affirmation` row. A second receiver-side act on the same account and
asset prints neither line: the chain says *Registered*, and nothing is submitted.
A drain against an unreachable node prints `waiting: could not ask whether account
0x… is registered for asset <n> — …; the act waits rather than guessing` and defers.

**Expected observation**: the investor window shows **Settling** while the operator
window shows the record's word beside the chain's status byte; after the claim, the
investor window shows **Settled** and nothing else changes when `03` arrives later —
the operator window gains its quiet **cleared** mark at that moment and the investor
window does not move. That divergence between the two windows IS the checkpoint: it
is what founder decision 1 buys, and it is visible in one screen-pair. And the reason
the checkpoint is driven by hand at all, in one sentence: **the first live proof of a
new side finds the act the design forgot** — the receiver's first affirmation found
`register_account_assets` (ruling 50), and no offline test could have, because the
test would have been written by the same hand that forgot it.

---

## 6 · Open questions, each with my proposed answer

**Q1 — does the issuer's own affirmation become a job, or stay the harness act?**
**Propose: one job kind `affirm`, carrying `params.party` ∈ {`sender`, `receiver`}.**
The charter says the issuer's affirmation is "the platform's custody act, not an
operator's click" — and if it stays a harness act, the only code path that ever
affirms a sender is one the product does not use, which is the shape rule 3 warns
about. `sender-affirm` survives as a THIN driver that enqueues the job and drains it,
so the runbook keeps its one-line act while the code under it is production's.
*Deviation from the charter*, which names `affirm` as the receiver's alone; recorded
as a finding rather than taken silently. **Accepted at r1's audit**, and §1a settles
the consequence the acceptance implied: the party lives in the `domain_ref`, because
the idempotency key is `(kind, domain_ref)` and one kind for two obligations would
otherwise collide on one settlement.

**Q2 — how is the disposition represented?**
**Propose: a column, `chain_settlements.ingest_disposition`, CHECK'd to three words.**
The panel must filter on it (`where ingest_disposition = 'unindexed'`), a typed note
in `chain_jobs.params` is the job's INPUT rather than the settlement's fact, and jobs
are swept while settlements are durable. The panel's query:
```sql
select id, settlement_ref, ingest_disposition, domain_state
  from chain_settlements
 where origin = 'external' and verdict_id is null
 order by created_at desc;
```
Per-party unindexedness rides on the legs' `*_key_kind` columns rather than a second
disposition, because it is a property of the leg, not of the ingest.

**Q3 — where does block time come from?**
**Propose: `chain_events.block_time`, filled by the WATCHER at harvest, and read only
for blocks that keep at least one event.**
The alternative — reading at interpretation — puts a node dial inside the
interpreter, and the interpreter is the one component the gate exercises with no
chain at all (C54). That is decisive on its own.

**Cost, corrected under R44.** r1 said "the watcher already holds the block, so the
timestamp comes free". **That is wrong and I had not read `scan_once` closely
enough.** It fetches `get_block_hash(number)`
([watcher.rs:646](services/chain/gateway/src/watcher.rs#L646)) and then
`block_events(Some(hash))` ([watcher.rs:664](services/chain/gateway/src/watcher.rs#L664))
— the events, never the block body. So block time is **one more node read**, not a
free field: `Timestamp::Now` at the block hash, or the block's own inherent.

The read is therefore taken **only for blocks with kept events** (P33a). Sitting
Four's scans were overwhelmingly empty blocks, so scoping it to kept-event blocks is
the difference between one extra read per settlement and one per block — and the
per-block cost figure (P31) must be re-measured WITH the read, because a figure taken
without it is the wrong number.

The column is nullable and rows harvested before 0052 stay NULL for ever: a backfill
would mean re-reading blocks from the node, a live act that does not belong in a
migration. The interpreter falls back to `now()` for those and prints
`clock : wall (no block time on this row)`, so the fallback is never silent.

**Q4 — the `chain_settlement_legs` primary-key nit: promote, rename or remove?**
**Propose: promote to a real PRIMARY KEY.** `(settlement_id, leg_id)` IS the leg's
identity; renaming the constraint to `_unique` would leave a table with no declared
identity and merely stop the name lying. Verified safe: no FK references the pair,
both columns are already NOT NULL, and `on conflict (settlement_id, leg_id)` in the
ingest keeps working because a PK is a unique index.

**Q5 — the `finalized` leg status: producer, or removed?**
**Propose: split — producers for sender and receiver, removal for the mediator.**
The chain does finalise a leg per side (`SenderCounterUpdated`, `ReceiverClaimed`,
each taking one off `pending_final`), so two of the three have a natural producer and
the information is real. The mediator's has none and cannot: the pallet never
finalises a mediator's affirmation separately. Removing all three would discard what
the chain publishes; keeping all three would leave one word with no act behind it.

**Q6 — anything in the charter I believe is wrong or under-specified.**
F1, F2 and F7 in §0 are the three, and each carries a proposal. F3–F6 are gaps rather
than errors. None of them changes the charter's shape; F1 and F2 change what two
items actually build.

---

## 6a · The charter items this plan does not carry as criteria, disposed

The architect's precision note asks for these to be named rather than left to be
noticed. Fix, defer with a reason, or refuse with a reason — nothing is silently
dropped, and nothing is parked in a PR body (workflow rule 6).

| Charter item | Disposition | Reason |
|---|---|---|
| The walkthrough's step-5 decrypt text | **Fixed**, Checkpoint C commit 22 | It is the last thing a person reads before doing the one half only a person can do. Wrong text there costs an operator's attention at the worst moment, and it is a string |
| The `settlement_leg_count` accessor probe, narrowed | **Fixed**, Checkpoint C commit 21b (gateway, not 22) | **Correcting my own first instinct**: F1 shows the INGEST never probes it, and I nearly refused this on that basis. It is live in the classifier at [watcher.rs:850](services/chain/gateway/src/watcher.rs#L850) — a different caller, still there, and R34's halt came through it. Narrowed means: the probe answers "is this settlement still live" and nothing else, and its failure stays `Undecided` rather than a halt |
| The live-arm regression test (`classify_by_key` with `api: Some`) | **Defer to PR 9a**, tracked in ADR-0009 | The live arm needs something that can stand in for a node. PR 9a builds the external probe, which is the first object in this codebase that can be that stand-in. Writing a mock now would be building 9a's machinery inside 9 to test one branch |
| A reader test with a recorded mint | **Fixed**, Checkpoint C commit 21 | It is the empty-history case's twin and belongs beside `provenance : cached` (P48), which is the same commit |
| Runbook 6.1 live once a claim exists | **Fix**, Checkpoint B | The claim exists from commit 6; 6.1 becomes drivable at that point and the runbook step is written against it. Not a code criterion — a runbook consequence, recorded so it is not forgotten when v4 is written |
| `serve` heartbeat vs hand sittings | **Defer to the deploy slice**, tracked in ADR-0009 | `serve` is OFF for sittings by standing ruling, and a heartbeat's value is entirely about an unattended worker. Building it now would add a surface no sitting exercises — and an unexercised surface is what the walkthrough boundary exists to keep out |
| The panel's root-age clock question | **Fixed**, Checkpoint C commit 22 | It is a displayed number whose meaning is ambiguous, and C31 makes root age a thing the panel is supposed to render honestly. Ambiguity in a rendered number is the cheapest kind of wrong to fix and the most expensive to misread |
| C4 note 2 — the residual `reverted_at` on the different-block correction | **Fix**, Checkpoint B commit 10 | Commit 10 is the commit that splits `reverted_at` in two. The residual is exactly the thing the split has to decide, so fixing it anywhere else would mean touching the column twice |

**And the `--force` reject (P26) stays behind `--features harness`.** It is not built
into any release binary, and its runbook step will say in the step text that **it
measures the pallet, not us** — because a `--force` that bypasses our preconditions
and then fails could otherwise be read as our guard working, which is the exact
inversion the criterion exists to prevent.

**Ratified by the founder at Checkpoint D, 9 September 2026.** The `no-client-js`
guard narrowed to admit two enhancement components (P41's flash clearer, P43's copy
control), each named in the guard with its no-JS story and neither owning a form; and
`tsx` as a web devDependency. Both stand as built; no commit follows.

**Owed to runbook v4** (Sitting Five's, a fresh file): the operator's rule *a query
result carries its own clock* — the founder's line from the drive, which belongs
beside the read-the-row step and not in `CLAUDE.md`.

## 7 · Rules adopted into this plan

**A guard that compares a fetched body against a file normalises the trailing
newline** (founder addition 3). `gh ... --json body -q .body` appends one byte that
the stored body does not contain — measured twice on #123 (18763 against 18762 for
the gate record; 5046 against 5045 for the squash message). A guard that diffs raw
bytes reports a difference that is the tool's, not the content's, and the reflex fix
is to "correct" the file. Every such guard strips at most one trailing `\n` from both
sides before comparing, and its mutation test proves BOTH halves: adding a trailing
byte must not fail it, and changing a column must. **The DBML parity guard (P10–P12)
is the first guard this rule binds**, and the rule goes into `CLAUDE.md` in
Checkpoint D.

---

## 8 · Sitting Three's close-out findings, disposed

**A count I did not see, stated as such.** The charter calls for "the nine findings
recorded at Sitting Three's close-out … imported by name". The record I hold from
that close-out names **seven** of them by name and states the count as nine. I am
not going to invent two to reach the number. The seven are below, each verified to
still hold at `11914da`; recovering the remaining two is commit 27 of Checkpoint D,
by the method that produced them — a doc-vs-code sweep over `interpret.rs` and
`prover_state.rs`, which is deterministic and cheap to repeat.

All seven are the same species: **a doc sentence bigger than the code beneath it.**
That is the species that has now fired four times on this branch, and the canon it
produced — *a defensive clause without its own red test is decoration*; *a claim in a
commit body is sized to what was tested* — applies to doc comments exactly as it does
to commit bodies.

| # | Finding | Verified at `11914da` | Disposition |
|---|---|---|---|
| **S3-1** | `transition_for`'s doc: *"a kind that reaches here without an arm does not compile"* — it matches on `&str` with `_ => return None`; nothing is compiler-checked | [interpret.rs:89-90](services/chain/gateway/src/interpret.rs#L89-L90) vs [:96,:124](services/chain/gateway/src/interpret.rs#L96) | **Fix, Checkpoint B.** This PR adds two arms to that very table, so the sentence is about to be relied on while false. Replace with what `every_kind_is_interpreted` actually guarantees — a RUNTIME assertion over `SETTLEMENT_KINDS`, run in the gate |
| **S3-2** | `Operation`'s doc: certain variants *"this slice's flows do not produce"* — the R2 arc now produces them | `prover_state.rs` | **Fix, Checkpoint B.** PR 9 adds the receiver's affirm and claim, which produces MORE of them; the sentence gets further from true in this PR if left |
| **S3-3** | `Cached.observed_block`'s *"None for rows written before provenance"* — `state_for` writes `None` for brand-new rows while holding the block | `prover_state.rs` | **Fix, Checkpoint C**, with commit 19 (chain-anchored timestamps), which is the commit that gives it a block to write |
| **S3-4** | `resolve_for_proof`'s *"It does not write the cache"* — it calls `state_for`, which does | [prover_state.rs:1025](services/chain/gateway/src/prover_state.rs#L1025) | **Fix, Checkpoint C — and check the severity first.** This is the one the summary flagged for a ruling-23 severity check: a reader that writes is a different object from a reader that does not, and if any caller depends on the doc's promise the fix is to the CODE, not the sentence. The commit states which it was |
| **S3-5** | `crate_state_advancing_apis`' *"found from the build's own dependency path"* — the path is computed then discarded (`let _ = root;`) | [prover_state.rs:945,952](services/chain/gateway/src/prover_state.rs#L945) | **Fix, Checkpoint D.** Either use the path or stop claiming it; a discarded computation with a sentence about it is dead code wearing a promise |
| **S3-6** | `history_for`'s scoping claim | `prover_state.rs` | **Fix, Checkpoint C.** The scope argument was added after the doc was written; the sentence describes the version without it |
| **S3-7** | `CacheMiss`'s *"one is a finding"* | `prover_state.rs` | **Defer to PR 10, with a reason.** It names a policy about what an operator should DO with a miss, and PR 10's vantage work is what decides that policy. Fixing the sentence now would pin a decision this PR has no basis to make |
| **S3-8** | `interpret.rs`'s module header: holdings deltas *"carry the harvest's `(block_number, event_index)` and a unique index makes the second insert nothing"* — the index is on that pair **and the account**, and one claim appends TWO rows at the same coordinates (sender `-amount`, receiver `+amount`) | [interpret.rs:19-21](services/chain/gateway/src/interpret.rs#L19-L21) vs the `on conflict` at [:1200-1210](services/chain/gateway/src/interpret.rs#L1200-L1210) and `chain_holdings_events_coordinates_key` in [0038](apps/web/drizzle/0038_interpreter_substrate.sql#L3) | **Fixed, commit 27.** The strongest of the recovered set: a reader who believed the sentence would write a two-column key, the receiver's delta would collide with the sender's and be swallowed, and every claim would move tokens ONE WAY ONLY. The doc was one column short of the code that saves it |
| **S3-9** | `Transition`'s own doc: *"One arm per kind, and the compiler requires every kind to have one"* — S3-1's exact sentence, in a second place | [interpret.rs:132-133](services/chain/gateway/src/interpret.rs#L132-L133) vs [`transition_for`'s `_ => return None`](services/chain/gateway/src/interpret.rs#L231) | **Fixed, commit 27.** S3-1's fix landed on `transition_for`'s docblock and left the twin standing sixty lines above it — so the false sentence was still the first thing a reader of the type met. **The twin is the lesson**: a doc-vs-code finding names a SENTENCE, and the same claim is usually written twice |

**The sweep found more than two, and that is the report.** Re-run at Checkpoint D's
tip over both files, top to bottom, the sweep produced fourteen candidates; each was
read against the code before it was called a finding (rule 12), and each finding was
then DATED against `11914da` — because a finding of Sitting Three's has to have been
false at Sitting Three. Sixteen doc sentences were wrong at the tip:

- **Five were already false at `11914da`** — S3-8 and S3-9 above, plus three more:
  the header's *"an event with no arm is RECORDED and not interpreted"* (an arm-less
  kind is a HALT; `RecordedOnly` is the recorded-and-counted one); `history_for`'s
  *"an assembly that could not attribute what it found returns an ERROR"* (only a
  payload that fails to DECODE errors; legs that open to other parties are correctly
  skipped); and the prover test module's census of itself, *"Four tests, ruled by
  name"*, over sixteen — a count that said four through twelve of them. **So the
  record's nine was itself short**: the sweep that produced the original list would
  have produced at least ten, and naming exactly two recovers a number, not a truth.
  S3-8 and S3-9 are the two strongest of the five, named by the method the plan
  committed to rather than by a record anyone holds.
- **Eleven were made by THIS PR's own commits** — the species firing forwards rather
  than backwards. `our_affirmed_legs` kept a whole `# Sender side only, in this PR`
  section four lines above the inline comment retracting it (ruling 42 widened the
  query in this PR; the docblock still promised the widening as future work).
  `Transition::RecordedOnly` still said *"not yet interpreted"* after ruling 42(a)
  gave it a raise. The block-clock sentences (P33) claimed *every* `_at`, while the
  projection's `observed_at` is the ingestion clock and stays `now()` by design.
  `HarvestRow` still called itself an *"anonymous five-tuple"* under a second line
  listing the sixth element. A ten-line `RULING 37 — HISTORY 2` docblock sat on top
  of `an_empty_window_with_more_ahead_is_not_caught_up`, a database-free `window()`
  test, orphaned there when F-C2's test was inserted — while its real subject three
  hundred lines below had no doc at all. `prover_state`'s `── ENUMERATED, NOT YET
  FOLDED ──` banner stood over the two reverts that fold (rulings 47 and 49). And
  ruling 50's two WAIT probes falsified three sentences that said a surviving
  mismatch is *"never a retry"*.
- **One candidate was verified and REJECTED**: *"Three refusals live in this module
  and they blame three different parties"* ([prover_state.rs:2377](services/chain/gateway/src/prover_state.rs#L2377))
  reads as a count of five refusals and is not — it is a claim about BLAME, and the
  two WAITs blame nobody by design. The sentence stands; the comment it annotates
  gained one parenthesis saying where the WAITs went.

**What the dating is worth.** A sweep can recover the species; it cannot recover the
record. Five findings at `11914da` fit two slots, so S3-8 and S3-9 are an
identification by method, stated as such — and the other three are disposed of in the
same commit, which is what actually matters. Fixing all sixteen costs the same as
fixing two.

**And the standing debt this list belongs to**: `missing_docs` (P49) is what stops the
next one being written, and the doc-vs-code sweep is what finds the ones already
there. Neither is a substitute for the other — and the eleven above prove the second
half: every one of them was written by a commit that also wrote its own passing test,
because a doc sentence has no test to go red.

---

## 9 · What this plan does not cover

Unchanged from the charter's **Out**: the external probe (PR 9a), the vantage table
and the decrypt-cost re-measure (PR 10), the holdings projection with restore-proven
durability (PR 11), managed-custody selection (slice 2, counsel-gated), and anything
touching the proof-server repository — EXPOSURE FROZEN; the public chain and pallet
sources remain fair game.

Sitting Five's runbook v4 is the architect's file and is not written here. §4's
commands and §5's checkpoint are this plan's contribution to it.
