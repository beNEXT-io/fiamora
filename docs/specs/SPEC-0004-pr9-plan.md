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
after this PR "which side withdrew" becomes unanswerable from the row. Split in 0045.

### F5 — `chain_settlements` has no `claimed_at`

The charter lists `claimed_at` among the chain-anchored timestamps. Only the leg has
one. The settlement needs its own for the panel and for *Settled*-at-claim. Added in
0045.

### F6 — `chain_events` has no `block_time`

Chain-anchored timestamps have nowhere to come from. Added in 0045; see Q3 for where
it is filled and what it costs.

### F7 — the deferral that must stay is not the one the charter asks about

The charter asks whether any case should still defer, and offers to delete the
deferral if none exists. There are **two** deferrals in `run_ingest_job`, and they
are different:

- **the harvest deferral** ([chain.rs:4218-4226](services/chain/gateway/src/chain.rs#L4218-L4226))
  — no `SettlementCreated` harvested yet, because the watcher has not reached the
  block. Real, ordinary, resolves in seconds. **Keep, untouched.**
- **the party deferral** ([chain.rs:4253-4262](services/chain/gateway/src/chain.rs#L4253-L4262))
  — `EncryptionKeyAccount` has no entry. Registration-in-flight is a real case (D3
  measured that `create_settlement` accepts a sender whose confidential account is
  unregistered), but it is **indistinguishable at the moment of reading** from a
  party who will never register. **Keep, but bound it**, then fall to `unindexed`.

So: the answer to the charter's question is that the deferral must not be deleted,
and the case it names is real but unbounded.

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
| **P1** | A settlement whose leg party the chain has never indexed reaches `done` in ONE drain, with `ingest_disposition = 'unindexed'`, no attempt handed back, and its legs recorded carrying the parties' ENCRYPTION keys with `*_key_kind = 'encryption'` | `tests/ingest_dispositions.rs` | v4 §4 |
| **P2** | A settlement already carrying a harvested `SettlementStatusUpdated 03` reaches `done` with `ingest_disposition = 'cleared'`, legs recorded from the harvest | `tests/ingest_dispositions.rs` | v4 §4 |
| **P3** | An ingest whose `SettlementCreated` is not yet harvested still DEFERS, and says so — the watcher-race deferral is untouched (F7) | `tests/ingest_dispositions.rs` | — |
| **P4** | The party deferral is BOUNDED: it defers while `attempts < INGEST_PARTY_ATTEMPTS` and then records `unindexed`. The bound is one named constant, printed in the deferral line | `tests/ingest_dispositions.rs` | v4 §4 |
| **P5** | A leg recorded with an unresolved party is distinguishable in SQL without decoding anything: `select ... where sender_key_kind = 'encryption'` | `tests/ingest_dispositions.rs` | — |
| **P6** | The panel's chip says the disposition's word — "party not indexed by the chain" / "settlement already closed on chain" — and stops saying "not read back yet" when nothing will ever be read back | `apps/web/src/app/signed-in/issuance/__tests__/ingested-words.test.tsx` | v4 §4 |
| **P7** | `run_mediate_job` still requires no recorded legs and reads the ciphertext live — R25/R29 stand, and this item bolts no chain-read precondition onto it | `tests/mediate_verdict_gate.rs` (existing, extended with a no-legs case) | v4 §3 |
| **P8** | The whole R36 arc: external harvest → row + ingest in one transaction → one drain to `done` → refuse on the panel → `03` → record `rejected`, terminal, queue empty | `tests/ingest_dispositions.rs` + live | v4 §4 |

### Item 2 — the docs side of the PR 8 merge

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P9** | The gate record, the intended squash message and runbook v3.0.6 are in the tree, verbatim, with the record's body byte-identical to the #123 comment | landed in `9b7dbc8`; re-asserted by `scripts/__tests__/dbml-parity.test.mjs`'s sibling checksum step | — |
| **P10** | CI regenerates the DBML from the latest snapshot and diffs it against the committed file; a drifted schema fails the build | `scripts/__tests__/dbml-parity.test.mjs`, wired into `.github/workflows/ci.yml` | — |
| **P11** | The parity guard normalises a single trailing newline on both sides before diffing (founder addition 3; see §7) | `scripts/__tests__/dbml-parity.test.mjs` — a mutation adding one trailing byte must NOT fail the guard, and a mutation changing a column MUST | — |
| **P12** | The guard greps the migrations for `ENABLE ROW LEVEL SECURITY`, `CREATE POLICY` and `GRANT`, and fails when a table appears in the SQL that the generator's hand-maintained `SECURITY` ledger does not know | same file; mutation = add a throwaway `CREATE POLICY` line and watch it go red | — |
| **P13** | The ten canon lines from the sitting are in `CLAUDE.md` as numbered rules | `CLAUDE.md`; no test — a rule file is read, not executed | — |
| **P14** | SPEC-0004 carries the PR-8 checkpoint amendment: the pallet's counting model, the four acts after the sender's affirmation, and the rule that *Settled* follows the claim | `docs/specs/SPEC-0004-chain-slice.md` | — |

### Item 3 — the approve side, the claim, and *Settled*

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P15** | Migration 0045 widens the job-kind CHECK to `affirm` and `counter_update`, and each lands **in the same commit as its runner** — no kind is claimable but not executable | `tests/drain_dispatch.rs` (existing; extended to assert every kind in the CHECK has a runner) | — |
| **P16** | `affirm` affirms EITHER side from `params.party` — the receiver's from `chain_investor_accounts`, the sender's from `chain_issuer_accounts` (Q1) — balance-bounded, and `ReceiverAffirmed` (0x09) / `SenderAffirmed` (0x08) sets the leg's status | `tests/approve_arc.rs` | v4 §2 |
| **P17** | A `mediate` job whose verdict is a GRANT signs `accept = true`; the `(tenant_id, verdict_id, verdict_allowed)` FK is what makes approving against a refusal unrepresentable, not a branch | `tests/mediate_verdict_gate.rs` | v4 §2 |
| **P18** | `pending_affirms = 0` → `SettlementStatusUpdated 01` leaves `domain_state = 'pending'`, and the investor still reads *Settling* (C38, C52) | `interpret.rs` unit test `executed_is_not_settled` | v4 §2 |
| **P19** | **`ReceiverClaimed` sets `domain_state = 'settled'`, `settled_at` and `claimed_at` on the settlement** — the investor's *Settled* follows delivery, not `03` (founder decision 1; F3) | `interpret.rs` unit test `settled_follows_the_claim`, red first | v4 §2 |
| **P20** | `counter_update` produces `SenderCounterUpdated` (0x0c); `pending_final = 0` → `03`; the Finalized branch then changes **nothing** — a settlement already `settled` is left alone | `interpret.rs` unit test `finalized_after_a_claim_changes_nothing` | v4 §2 |
| **P21** | The leg's `finalized` status gets its producers (Q5): `SenderCounterUpdated` → `sender_status = 'finalized'`; `ReceiverClaimed` → `receiver_status = 'finalized'`. The mediator has no finalized state and 0045 removes it from that CHECK alone | `interpret.rs` unit tests + 0045 | v4 §2 |
| **P22** | Receiver-side reverts: `ReceiverAffirmationReverted` (0x0e) writes `receiver_reverted_at`, and "ours" counts a leg whose sender **or** receiver is a key we custody | `tests/approve_arc.rs` | v4 §3 |
| **P23** | The (b) guard's docblock says exactly what the code checks — the contiguous suffix the cursor replays, not "any block" | `interpret.rs` doc + the existing different-block test | — |
| **P24** | A stranger's leg revert does not move OUR `domain_state` | `interpret.rs` unit test `a_strangers_revert_moves_nothing_of_ours` | v4 §3 |
| **P25** | Fixed histories replay identically in both orders: "a Finalized after a completed revert changes nothing"; "a rejection then a stranger's revert changes nothing of ours". Sitting Three's and Sitting Four's histories (8 events each) are fixtures, replayed and asserted to the row | `tests/fixed_histories.rs` | — |
| **P26** | **A mediator reject attempted after the settlement is `Executed` is refused by the pallet** (founder addition 2). Our record is unchanged; the pallet's error name and block are captured. The harness must bypass OUR preconditions so that what is measured is the chain's refusal, not our guard | `tests/approve_arc.rs` asserts the record is untouched; the refusal itself is live-only | v4 §2 |

### Item 4 — the chain-facing hygiene the upgrade needs

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P27** | Every `SETTLEMENT_KINDS` name exists in the vendored metadata's ConfidentialAssets event list; a rename is a refusal at boot, not a silent miss (F2) | `tests/event_roster.rs` | v4 §5 |
| **P28** | The test fixtures' variant numbers are pinned against the same metadata; a renumber fails the fixtures instead of passing them (F2) | `tests/event_roster.rs` | — |
| **P29** | Every command prints the runtime version (`state_getRuntimeVersion`) as its first line and refuses to start on a spec mismatch; the mismatch path has its own test | `tests/event_roster.rs` (`preflight_refuses_a_spec_mismatch`) | v4 §0 |
| **P30** | The watcher retries a node connect timeout with bounded backoff instead of exiting | `watcher.rs` unit test with an injected failing connector | v4 §5 |
| **P31** | Block fetches are batched; the measured per-block cost is printed so the next figure is a measurement and not a guess | — (a speed claim is measured, never asserted in the gate) | v4 §5 |
| **P32** | `interpret-once` prints `caught up` and exits 0 with nothing to do, so a hand loop stops by itself | `tests/drain_dispatch.rs` | v4 §6 |
| **P33** | `rejected_at`, `reverted_at`, `settled_at`, `claimed_at` carry the BLOCK's time, from `chain_events.block_time`; the panel's "raised" reads block time, zone-marked; a row with no block time falls back to `now()` and says so | `interpret.rs` unit test `timestamps_come_from_the_block` | v4 §2, §3 |
| **P34** | `chain_jobs.settlement_id` is set by ingest, mediate and revert as well as settle; the reader's lookup has more than one door | `tests/drain_dispatch.rs` | v4 §6 |
| **P35** | `sender-state` accepts a job id as well as a settlement id and says which table it looked in | `tests/tenant_context.rs` | v4 §2 |
| **P36** | A zero-row apply is REPORTED with the event that produced it; the interpreter's pass line names the settlements it touched | `interpret.rs` unit test `a_zero_row_apply_is_named` | v4 §6 |
| **P37** | The gateway prints the status byte in decimal beside the hex, because Studio renders `bytea` as base64 (`…CAI=` is 02, `…CAM=` is 03) | `interpret.rs` unit test on the rendering helper | v4 §3 |
| **P38** | Every drain runner's "included at" line carries block NUMBER and extrinsic, on the model of `sender-affirm` | `tests/drain_dispatch.rs` asserts the line's shape | v4 §2 |

### Item 5 — the web side and the harness

| # | Criterion | Proof | Live |
|---|---|---|---|
| **P39** | The investor's four words — *Settling*, *Not completed*, *Returned*, **Settled** — come from a server-computed map, and **zero** state literals appear in the page source. *Not completed* is witnessed, not assumed (it was not seen in Sitting Four) | `apps/web/src/modules/platform/__tests__/settlement-words.test.ts` + the negative sweep in `scripts/smoke.mjs` | v4 §2, §3 |
| **P40** | **The issuance panel shows the chain's status byte beside the record's word, and a quiet "cleared" mark when 03 arrives** — the second word lives only on the operator's surface (founder decision 1) | `apps/web/src/app/signed-in/issuance/__tests__/ingested-words.test.tsx`; the investor negative sweep proves the byte never crosses to `/m/[slug]/invest` | v4 §2 |
| **P41** | The sticky `?msg=` flash clears on the next navigation | `scripts/smoke.mjs` | — |
| **P42** | Two LIVE offerings with the same name are refused or disambiguated on the panel | `apps/web/src/modules/platform/__tests__/offerings.test.ts` | — |
| **P43** | The invite link is not a bare secret on the page: masked, or behind a copy control | `scripts/smoke.mjs` | — |
| **P44** | Smoke asserts no session value appears in a production page's source | `scripts/smoke.mjs` | — |
| **P45** | `chain_settlement_legs` declares its identity as a PRIMARY KEY, not a UNIQUE named `_pk` (Q4) | `apps/web/src/db/__tests__/issuance-schema.test.ts` | — |
| **P46** | `Config::from_env` is the only loader — the R35 invariant as a test, not a habit | `tests/tenant_context.rs` | — |
| **P47** | `pnpm gate chain` names its `db:replay` loudly before it runs | `scripts/__tests__/gate-boundary.test.mjs` | — |
| **P48** | The reader prints `provenance : cached` on the cached arm, as it already does on the derived arm | `tests/tenant_context.rs` | v4 §2 |
| **P49** | `missing_docs` is denied for the gateway crate — the lint that would have caught `cfcdc52` | `services/chain/gateway/src/lib.rs` + CI | — |

---

## 2 · Schema — migration 0045, in full

`apps/web/drizzle/0045_the_approve_side_and_the_ingest_disposition.sql`. Generated by
`pnpm db:generate` and then read line by line, per iron rule 7 — the SQL below is the
intent this plan is approved on, not a hand-edited artefact.

```sql
-- 0045 — the approve side, the ingest's disposition, and the chain's own clock.
--
-- Eighth and ninth job kinds; the ingest's terminal disposition; which kind of
-- key a leg column holds; reverts told apart by side; the settlement's claim
-- time; the block's time on the harvest; the legs table's declared identity.

-- 1 · THE EIGHTH AND NINTH WORDS. Each lands with its runner in the same commit
--     (P15), so no kind is claimable but not executable.
ALTER TABLE "chain_jobs" DROP CONSTRAINT "chain_jobs_kind_check";--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_kind_check" CHECK ("chain_jobs"."kind" in ('tokenize', 'provision_investor_account', 'settle', 'mediate', 'claim', 'revert', 'ingest', 'affirm', 'counter_update'));--> statement-breakpoint

-- 2 · THE INGEST'S DISPOSITION (R36). NULL until an ingest has run; then one of
--     three words, and the row can be queried for it without decoding anything.
ALTER TABLE "chain_settlements" ADD COLUMN "ingest_disposition" text;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_ingest_disposition_check" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."ingest_disposition" in ('recorded', 'unindexed', 'cleared'));--> statement-breakpoint
-- Only an EXTERNAL settlement is ingested; a platform one raised its own legs.
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_disposition_is_external" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."origin" = 'external');--> statement-breakpoint

-- 3 · WHICH KIND OF KEY THE COLUMN HOLDS. Both are 32 bytes, so the width CHECK
--     cannot tell them apart and a reader would have no way to know that a
--     party was recorded by the key the LEG carries rather than the key the
--     chain indexes. Default 'account' keeps every existing row true.
ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_sender_key_kind_check" CHECK ("chain_settlement_legs"."sender_key_kind" in ('account', 'encryption'));--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_receiver_key_kind_check" CHECK ("chain_settlement_legs"."receiver_key_kind" in ('account', 'encryption'));--> statement-breakpoint

-- 4 · REVERTS TOLD APART BY SIDE (F4). The old column could not carry two.
--     The backfill is exact: every revert measured to date is a SENDER revert
--     (Sitting Four, block 25761175), and there is no receiver-affirm producer
--     on this branch for one to have come from.
ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_reverted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_reverted_at" timestamp with time zone;--> statement-breakpoint
UPDATE "chain_settlement_legs" SET "sender_reverted_at" = "reverted_at" WHERE "reverted_at" is not null;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" DROP COLUMN "reverted_at";--> statement-breakpoint

-- 5 · THE SETTLEMENT'S CLAIM TIME (F5). The leg has one; the settlement did not,
--     and *Settled* is now keyed on the claim.
ALTER TABLE "chain_settlements" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint

-- 6 · THE BLOCK'S OWN CLOCK (F6). Nullable: rows harvested before this migration
--     have no block time and never will, so the interpreter falls back to now()
--     and PRINTS that it did.
ALTER TABLE "chain_events" ADD COLUMN "block_time" timestamp with time zone;--> statement-breakpoint

-- 7 · THE LEGS TABLE DECLARES ITS IDENTITY. It was a UNIQUE named "_pk", which
--     reads as a primary key in every tool and is not one. No FK references it,
--     so the swap is safe; both columns are already NOT NULL, so no rewrite.
--     `on conflict (settlement_id, leg_id)` keeps working — a PK is a unique index.
ALTER TABLE "chain_settlement_legs" DROP CONSTRAINT "chain_settlement_legs_pk";--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_pkey" PRIMARY KEY ("settlement_id","leg_id");--> statement-breakpoint

-- 8 · THE MEDIATOR HAS NO FINALIZED STATE (Q5). Sender and receiver keep theirs
--     and gain producers in this PR; the mediator's had none and never can.
ALTER TABLE "chain_settlement_legs" DROP CONSTRAINT "chain_settlement_legs_mediator_status_check";--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_mediator_status_check" CHECK ("chain_settlement_legs"."mediator_status" in ('pending', 'affirmed', 'rejected'));
```

**No RLS or policy change is needed and none is included.** The three tables touched
already carry `ENABLE` + `FORCE` with their own policies, and the grants are
TABLE-level (`GRANT SELECT, INSERT ON chain_events TO fiamora_chain`,
[0036:76-77](apps/web/drizzle/0036_watcher_harvest.sql#L76-L77)), so added columns inherit.
`security-substrate.test.ts`'s drift guard is the check on that claim, not this
sentence.

**Mutation obligations (rule 10, rule 15).** Each new CHECK gets an attempt-based
proof inside a rolled-back transaction, and re-running must leave **zero** rows.
The PK swap gets a duplicate-insert attempt. The `ingest_disposition` external-only
CHECK gets a planted platform-origin row that must be refused.

---

## 3 · Commit sequence

Small commits, each reviewable alone, each signed off. A behaviour change lands with
its red test **first** in the same commit. Grouped into the charter's four
checkpoints; the architect audits commits at each boundary and the build stops there.

### Checkpoint A — the migration and R36 (P1–P8, P45)

1. `feat(db): migration 0045 — the approve side's substrate` — the SQL above, the
   drizzle snapshot, and the constraint mutation proofs. No Rust.
2. `test(gateway): the ingest's dispositions, red` — `tests/ingest_dispositions.rs`
   asserting P1–P5 against the current runner, failing.
3. `feat(gateway): the ingest reaches a terminal disposition (R36)` — `unindexed`,
   `cleared`, the bounded party deferral, the encryption-key fallback.
4. `feat(web): the panel says the disposition's word` — P6, with the guard-visible
   render (rule 18: plant the state, render the thing).

### Checkpoint B — the approve side and the claim (P15–P26, P39, P40)

5. `test(gateway): settled follows the claim, red` — the P19 unit test against the
   current interpreter, failing.
6. `feat(gateway): ReceiverClaimed settles the settlement` — F3's change, plus
   `claimed_at` on the settlement.
7. `feat(gateway): the affirm runner, either side` — kind `affirm`, `params.party`,
   with `tests/approve_arc.rs`.
8. `feat(gateway): the mediator approves against a GRANT verdict` — the approve-side
   `mediate` arm; the FK is the gate.
9. `feat(gateway): the counter-update runner and the leg's finalized states` — kind
   `counter_update`, P20, P21.
10. `feat(gateway): receiver-side reverts and a receiver-side ours` — P22, the split
    revert columns in use.
11. `fix(gateway): the (b) guard's docblock says what it checks` — P23, docs only.
12. `test(gateway): the fixed histories, both orders` — P24, P25.
13. `feat(web): the investor's fourth word and the panel's status byte` — P39, P40,
    founder decision 1's two halves in one commit because they are one decision.

### Checkpoint C — the hygiene (P27–P38, P41–P44, P46–P48)

14. `feat(gateway): the event roster is asserted against the metadata` — P27, P28,
    with the boot refusal.
15. `feat(gateway): every command prints the runtime version` — P29.
16. `fix(gateway): the watcher retries a connect timeout` — P30, P31.
17. `feat(gateway): chain-anchored timestamps` — `block_time` filled at harvest, read
    at interpretation, P33.
18. `fix(gateway): every settlement-bearing job names its settlement` — P34.
19. `fix(gateway): the drains say where and what` — P32, P35, P36, P37, P38, P48.
20. `fix(web): the panel's and the smoke's small debts` — P41–P44, P46, P47.

### Checkpoint D — the docs and the guards (P9–P14, P49)

21. `test(ci): the DBML parity guard` — P10, P11, P12, mutation-proven red.
22. `docs(spec): the PR-8 checkpoint amendment` — P14.
23. `docs: canon from Sitting Four into CLAUDE.md` — P13.
24. `chore(gateway): deny missing_docs` — P49.
25. `docs(spec): dispose of Sitting Three's nine findings` — §8's remaining two
    recovered and answered.

---

## 4 · Harness — what Sitting Five needs that does not exist

Five gaps. Each is a command with its usage line, its expected FIRST line (always the
runtime version, per P29) and its expected LAST line. All are `--features harness`
where they submit something the product would not.

| Need | Command | First line | Last line |
|---|---|---|---|
| The receiver's affirmation from the investor's custody account | `chain-gateway drain-once <affirm-job-uuid>` | `runtime      : 8001000` | `affirm: receiver affirmed leg 0 — included at block <n>, extrinsic 0x…` |
| The receiver's claim | `chain-gateway drain-once <claim-job-uuid>` | `runtime      : 8001000` | `claim: leg 0 claimed — included at block <n>, extrinsic 0x…` |
| The sender's counter update | `chain-gateway drain-once <counter_update-job-uuid>` | `runtime      : 8001000` | `counter_update: leg 0 finalized — included at block <n>, extrinsic 0x…` |
| A SECOND stranger, so the panel is polycultural (rule 16) | `chain-gateway stranger-raise sitting5b <asset> <tokens>` | `runtime      : 8001000` | `stranger-raise: settlement 0x… created — included at block <n>, extrinsic 0x…` |
| A reject attempted AFTER Executed, bypassing our own preconditions (P26) | `chain-gateway mediator-reject <settlement> --force` | `runtime      : 8001000` | `mediator-reject: REFUSED BY THE PALLET — <error name> at block <n>` |

**`--force` is the point of the last one.** Without it we would measure our own guard
refusing, which proves nothing about the chain. The flag exists only under `harness`,
it is documented as measuring the pallet and not us, and the runbook step says so.

**The "cleared" case needs no new command** — it is produced by ORDER: refuse the
stranger's settlement first, let `03` land, and only then drain the ingest. The
runbook sequences it; the harness does not.

**Two harness debts carried from the charter** are in scope and named here so they are
not lost: `stranger-register` (unbuilt) and `stranger_keys`' stale advice. Both are
Checkpoint C, commit 20.

---

## 5 · The founder checkpoint for PR 9

**Drive by hand**, after Checkpoint B is audited and before the live gate:

1. `pnpm dev`, then open `http://localhost:3000/signed-in/issuance`.
2. Refuse the stranger's settlement (one click).
3. Open `http://localhost:3000/m/walkthrough/invest` in a second window.

**Expected observation**: the investor window shows **Settling** while the operator
window shows the record's word beside the chain's status byte; after the claim, the
investor window shows **Settled** and nothing else changes when `03` arrives later —
the operator window gains its quiet **cleared** mark at that moment and the investor
window does not move. That divergence between the two windows IS the checkpoint: it
is what founder decision 1 buys, and it is visible in one screen-pair.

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
as a finding rather than taken silently.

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
**Propose: `chain_events.block_time`, filled by the WATCHER at harvest.**
The alternative — reading at interpretation — puts a node dial inside the
interpreter, and the interpreter is the one component the gate exercises with no
chain at all (C54). That is decisive on its own. **Cost**: the watcher already holds
the block when it harvests, so the timestamp comes from the block it has rather than
a new round trip; the column is nullable and rows harvested before 0045 stay NULL
for ever, because a backfill would mean re-reading blocks from the node — a live act
that does not belong in a migration. The interpreter falls back to `now()` for those
and prints `clock : wall (no block time on this row)` so the fallback is never
silent.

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
still hold at `11914da`; recovering the remaining two is commit 25 of Checkpoint D,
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
| **S3-3** | `Cached.observed_block`'s *"None for rows written before provenance"* — `state_for` writes `None` for brand-new rows while holding the block | `prover_state.rs` | **Fix, Checkpoint C**, with commit 17 (chain-anchored timestamps), which is the commit that gives it a block to write |
| **S3-4** | `resolve_for_proof`'s *"It does not write the cache"* — it calls `state_for`, which does | [prover_state.rs:1025](services/chain/gateway/src/prover_state.rs#L1025) | **Fix, Checkpoint C — and check the severity first.** This is the one the summary flagged for a ruling-23 severity check: a reader that writes is a different object from a reader that does not, and if any caller depends on the doc's promise the fix is to the CODE, not the sentence. The commit states which it was |
| **S3-5** | `crate_state_advancing_apis`' *"found from the build's own dependency path"* — the path is computed then discarded (`let _ = root;`) | [prover_state.rs:945,952](services/chain/gateway/src/prover_state.rs#L945) | **Fix, Checkpoint D.** Either use the path or stop claiming it; a discarded computation with a sentence about it is dead code wearing a promise |
| **S3-6** | `history_for`'s scoping claim | `prover_state.rs` | **Fix, Checkpoint C.** The scope argument was added after the doc was written; the sentence describes the version without it |
| **S3-7** | `CacheMiss`'s *"one is a finding"* | `prover_state.rs` | **Defer to PR 10, with a reason.** It names a policy about what an operator should DO with a miss, and PR 10's vantage work is what decides that policy. Fixing the sentence now would pin a decision this PR has no basis to make |
| **S3-8** | *not named in the record I hold* | — | **Recover in commit 25** by re-running the sweep at `11914da`; disposed of in that commit's body |
| **S3-9** | *not named in the record I hold* | — | as S3-8 |

**And the standing debt this list belongs to**: `missing_docs` (P49) is what stops the
next one being written, and the doc-vs-code sweep is what finds the ones already
there. Neither is a substitute for the other.

---

## 9 · What this plan does not cover

Unchanged from the charter's **Out**: the external probe (PR 9a), the vantage table
and the decrypt-cost re-measure (PR 10), the holdings projection with restore-proven
durability (PR 11), managed-custody selection (slice 2, counsel-gated), and anything
touching the proof-server repository — EXPOSURE FROZEN; the public chain and pallet
sources remain fair game.

Sitting Five's runbook v4 is the architect's file and is not written here. §4's
commands and §5's checkpoint are this plan's contribution to it.
