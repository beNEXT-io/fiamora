# PR 10 — the vantage table, measured: what each key opens at Pending, Executed and Finalized (C53; A2 discharged)

Written from `docs/gates/pr-10-sitting-7-record.md` (Sitting Seven's gate record, 163,139 B, sha256 `25ebe2df82486435ea4a750deeee6e64c0d0ac3a80defa637d524cb0dd30073b`), the sitting that ran runbook v5.0 (`docs/gates/pr-10-runbook-v5.md`, 155,654 B, sha256 `53577273407fd14765ef5ab89a5ef82b0673040a94d18e846ed9ab8cb9db74db`) on `9e60ac5`, 17–18 September 2026, under the debug profile. Every value on this page is one the record reads; each is cited to the record's step. Where the record marks a runbook sentence as falsified by the measurement (its Amendment log), this page follows the measurement.

## What was measured, and on what

| what | value |
|---|---|
| the settlement | S3, `40baeb46-0968-403e-adb9-7baeddf9bc31`, ref `0x0fb1582b41ff29404c2588d6b2d40dfac80029d9eac466d63bba2736d0dc6f5a` — order `d31fd04c-12d7-4c97-8d8e-a793d8e07ef4`, one leg of **100 tokens**, asset **39** (`2NXMB23WRO`), created at block 25901296 (nonce 191, 2026-09-17 15:48:36 UTC; the block hash `0x9f27edad…` equal on the runner and on Subscan) (record 2.3) |
| the reader | `chain-gateway vantage-read <settlement-id>` (`src/vantage.rs`, `chain::vantage_read`), once per state, at the finalized head of the moment: the state, then one line per key — no write of any kind |
| the three keys held | **sender** — the issuer's account (`issuer a638b1ea-d950-4bcd-8f82-84f30b85c76f`); **receiver** — the investor's (`investor 2cf695c9-e06c-4bb1-a9c9-7b9695b1cf0d`); **seat** — the platform's tier-0 seat, index 0 (mediator and auditor) |
| the control | a fourth key, `a key we do not hold` |
| the three states | Pending (record **2.4a**), Executed (**2.12a**), Finalized (**2.16.5**) — the acts between them: sender affirm (nonce 192, block 25904703), the fifth act and the receiver affirm (193, 194; 25905126, 25905136), the mediator's affirm (195, 25905358 — `SettlementStatusUpdated` = `01`), the claim (196, 25909866) and the counter update (197, 25910350 — `03`) (record 2.7–2.16) |

## The table

Rows are the chain's states; columns are the keys. Each cell carries the block it was read at, the source of the ciphertext, and the answer as the command printed it. **At Finalized the column head is "from the creation's ciphertext, re-read — the storage is cleared"**: the pallet's `finalize()` pruned `SettlementLegs` on this runtime, and every key opened the bytes the settle published at `25901296:2` (the harvested `SettlementCreated`), the same amount and the same asset (record 2.16.5).

| state (read at) | source | sender (issuer `a638b1ea…`) | receiver (investor `2cf695c9…`) | seat (platform tier-0, index 0) | control (a key we do not hold) |
|---|---|---|---|---|---|
| **Pending** — 2.4a, 16:57 BST 17 Sep; head finalized #25901379 `0x8471e29f…`; the domain's word `pending` | `SettlementLegs` storage at the finalized head #25901379 | `decrypts as sender · amount 100 · asset 39` | `decrypts as receiver · amount 100 · asset 39` | `decrypts as mediator 0 · amount 100 · asset 39` | `does not decrypt (no answer within 10 s — a key that is not a recipient's has no bounded refusal in polymesh-dart bbfb31e; the seat's own key answers in ms)` |
| **Executed** — 2.12a, 23:50–23:52 BST 17 Sep; head finalized #25905398 `0x0a3325402ee03ed60c125e01c89ff368ae16a0250b04330ba18a463db7d48c64`; the domain's word `pending` | `storage SettlementLegs at block 25905398` — the storage still holds the leg | `decrypts as sender · amount 100 · asset 39` | `decrypts as receiver · amount 100 · asset 39` | `decrypts as mediator 0 · amount 100 · asset 39` | the same line: `does not decrypt (no answer within 10 s — …)` |
| **Finalized** — 2.16.5, 08:35–08:37 BST 18 Sep; head finalized #25910496 `0x0b3f3f9c86093dcebef532f71397a6210329f2e072bd433bc190b3f5b26cbc96`; the domain's word `settled` | **from the creation's ciphertext, re-read — the storage is cleared**: `storage cleared · from the harvested SettlementCreated at 25901296:2`, on every key line | `decrypts as sender · amount 100 · asset 39` | `decrypts as receiver · amount 100 · asset 39` | `decrypts as mediator 0 · amount 100 · asset 39` | the same line: `does not decrypt (no answer within 10 s — …)` |

Every read exited 0. Nine cells: the three keys we hold open the leg at every state, at the same amount and the same asset, resolved from the leg row's own keys through the custody labels. Three controls: the fourth key gets no answer within the bound at every state. (The record's 2.4a transcript carries the head and the state; the per-key `storage … at block` phrase the command prints is quoted at 2.12a and 2.16.5. The runbook had predicted the Finalized annotation on the state line; the tip prints `state : Finalized` plain and the `storage cleared · from the harvested SettlementCreated …` phrase on each key line, and this page follows the shape as printed — the record's v5.0.1 amendment at 2.16.5.)

The domain's own word beside each read is the interpreter's, not the chain's: `pending` at Executed (the mediator's `01` not yet applied when the read was taken — 2.13's work) and `settled` at Finalized (the claim settled the domain at 2.15; the `03` changed nothing, 2.16.2). The control's mechanism is not this page's: the measurement is the ten-second bound spent, and what spends it is PR 11's question (record 7.2, item (6): the is-party check on the public crate's API).

## The spike's reading beside it

`docs/spikes/SPIKE-0001-confidential-assets.md`, lines 450–462 as they stand at `9e60ac5`, is the spike's reading of who decrypts a leg. The lines are the tail of Q4's table of the chain's own constants —

| constant | value |
|---|---|
| `maxAssetDataLength` | 8192 |
| `maxSettlementMemoLength` | 256 |
| `maxBatchedProofs` | 10 |
| `minCurveTreeRootUpdateInterval` | 600000 ms (10 min) |
| `maxAssetCurveTreeRootAge` | 86400000 ms (24 h) |
| `maxAccountCurveTreeRootAge` | 172800000 ms (48 h) |

— and the paragraph under it:

> Auditors and mediators are **both optional individually**, but the error `NoAuditorsOrMediators` enforces at least one of the two. A further constraint from the protocol docs: *"if there is even 1 mediator ... there must be at least 1 encryption key available so mediators can decrypt what they are affirming"* — which means **Fiamora being both auditor and mediator is the natural configuration**, not a doubling-up.

Cell by cell, whether the measurement agrees:

- **The seat's column** — the spike's one prediction: a mediator decrypts what it is affirming, through the asset's encryption key, and Fiamora holds both seats in one. **Agrees, at all three states**: the seat opens the leg as `mediator 0` at Pending, Executed and Finalized (2.4a, 2.12a, 2.16.5). The asset carries one seat — the stranger's raise at 4.1 read `seats 1 read from chain — 1 mediator, 1 auditor`; the panel shows `Seat 0 mediator + auditor · Free seats 1 of 2` (2.1–2.2) — the "both in one" configuration the spike named.
- **The sender's and the receiver's columns** — the lines say nothing of the parties' own keys. The measurement fills them: the sender opens the leg as `sender` and the receiver as `receiver`, at all three states, at the same amount and asset the seat reads. No disagreement — the spike made no claim here.
- **Per state** — the lines are stateless: they do not say at which of the chain's states a key opens the leg. The spike named the states themselves at Q5 (lines 492–493: `Pending → Executed → Finalized`, `Rejected` beside), which are the rows here. The measurement: the same three answers at every state.
- **The Finalized fall-back** — the spike did not anticipate it, and could not have: its "06 both decrypt vantages" did not run (line 26, `NOT RUN`), so it never saw a `Finalized` settlement. The measurement is that `finalize()` prunes `SettlementLegs` on this runtime and the keys read the creation's ciphertext from the harvest instead (2.16.5). A measurement the spike could not have made.
- **The control** — the lines make no claim about a key that is not a party's. The measurement: no answer within 10 s, at every state.

So the spike's reading is confirmed where it reached, and it reached one of the three columns. The spike itself said what it owed: "**the per-state vantage table** (what sender, receiver and mediator/auditor can decrypt at Pending, Executed and Finalized)" as the tracer's first deliverable (lines 1083–1084). This page is that table.

## The finality lag, beside the curve

The curve (`docs/gates/pr-10-decrypt-curve.md`, sha256 `c149a0d022a7ac14bacfab6fd71541cd2649ce569bf77b131d51a5ba82bc16b4`, read at that sum by the sitting at step 0.3) puts one decryption of a leg at the ceiling at about a millisecond under release and eleven under debug (its 10⁸ rows: 0.918 ms and 11.370 ms, mediator median). The sitting measured the other cost of an act — the wait for finality — for every act of the two arcs:

| what | value | record |
|---|---|---|
| S3's settle | block 25901296 made `2026-09-17 15:48:36+00`, recorded final at `15:48:49.942858+00` — **`lag_seconds 13.942858`** | 2.5 |
| the thirteen acts with a settlement event in their block (S3's six, S4's six, the stranger's one; the fifth act's `register_account_assets` has no settlement event and does not join) | every lag positive, in a tight band: **smallest 13.668 s** (S4's `create_settlement`, 25911308), **largest 14.634 s** (S3's `receiver_claim`, 25909866), the other eleven 13.75–14.57 s | 6.6 (5) |
| the shape | all ~2.3 blocks of GRANDPA finality, none under the 6 s floor, consistent with 2.5's 13.94 s | 6.6 |

Beside the curve: the finality wait is ~14 s per act, uniform across the sitting — four orders of magnitude above the decrypt at the ceiling. The burst's four acts ran three blocks apart, "the proofs and the finality wait together ~18 s each" (1.1). Under the hand cadence of the debug profile the other fixed cost was the per-process baby-steps table, read 25,990–27,467 ms on the decrypting commands of Parts 0 and 2 (0.8, 2.4, 2.12a), with two larger readings, 37,450 ms (4.4) and 48,674 ms (2.7) — the same build behind the 28.5–34 s `prologue` figure on the hand `watch-once` cycles (0.12, 1.6, 5.3). None of those is the decrypt; the decrypt is the millisecond the curve shows.

## The refusal arc's readings — the vantage table's other lifecycle

S4, `73b732ce-cf8b-448c-80c5-748e929a0b9a`, ref `0x5f463b8d5a6e08848245f50b73f99ba485eadea29132aefea01359c9a7603b15` — order `1458ff3c-00b7-4b54-b180-e342f523a483`, one leg of **137 tokens** (£1,712.50 = 137 × £12.50), the same investor, the same asset 39. The sender's state read as (balance, counter) after each act (record 3.8):

| reading | after | (balance, counter) | identity |
|---|---|---|---|
| **R0′** | the settle, nonce 198, block 25911308 | **(900, 0)** | 900, not 1000: S3's 100 had settled |
| **R1′** | affirm(sender), nonce 199, block 25911554 | **(763, 1)** | = R0′ − 137, counter +1 |
| **R2′** | mediate(reject), nonce 201, block 25911848 | **(763, 1)** | = R1′ — the rejection touched no account state |
| **R3′** | revert(sender), nonce 202, block 25912697 | **(900, 0)** | = R0′ — the exact inverse of the affirm |
| **R3″** | revert(receiver), nonce 203, block 25912934 | **(900, 0)** | = R3′ — the receiver's revert touched the receiver's account; the sender's provenance still pinned at 25912697 |

Closed to the digit, both sides, every act final: the six blocks 25911308 `0x693500a1…`, 25911554 `0xadbce2d1…`, 25911690 `0x23c1ec44…` (the receiver's affirm, nonce 200), 25911848 `0xacba96e9…`, 25912697 `0xdeaf2ff6…`, 25912934 `0x85519e6e…` (record 3.8). The approve arc's own readings on S3 were R1 = R2 = R3 = (900, 1) and R4 = (900, 0) — the send outstanding through affirm, mediate and claim, closed by the counter update (Part 2's close).

## What this page discharges

- **A2** (`SPEC-0004-chain-slice.md`, the named assumption): the per-state vantage table is measured, not read — nine cells and three controls, on a real settlement at every one of the chain's three states. Discharged by this page.
- **C53**: produced and filed, from the record's 2.4a, 2.12a and 2.16.5.
- Not this page's: F-S7-2 (the epilogue's `early, not yet replayed` count — fixed on this branch in its own commit, the one after this page's) and F-S7-3 (the Refused line's hash after a correction — PR 11) are the record's findings, ruled there.
