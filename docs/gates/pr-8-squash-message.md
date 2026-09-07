**The squash message intended for merge commit 11914da.** The merge dialog pre-filled GitHub's default squash body — the branch's 39 commit messages concatenated — and that is what landed on main; only the title is from this message. Where the two differ, this text governs: in particular the cause of Ruling 34, which an earlier commit body on the branch stated differently. The Gate Record for Sitting Four is the comment above. The tree of 11914da is identical to the audited tip 89f3e9c (tree d9ce7063ddd9d6ef2b7a798359c743c11a00b6aa).

```

feat(chain): mediation checkpoint — external refusal and reject-and-revert, measured live (SPEC-0004 PR 8)

The chain slice for SPEC-0004's mediation checkpoint, gated live on
Polymesh testnet (runtime 8001000) across four sittings; Sitting Four
(4–7 Sep 2026, asset 34 ILYU25T4ET) passed clean on this tip.

What it does
- A gapless watcher harvests ConfidentialAssets settlement events for
  our assets and classifies them ours / external / foreign / undecided;
  an undecided read is kept and retried and never halts the cursor.
- An interpreter derives each settlement's domain state from the
  harvested events in chain order and raises the jobs the chain asks of
  us (ingest, mediate, revert); Finalized is resolved by history.
- The issuance panel lists settlements raised by others and refuses
  with one click: a REFUSE_SETTLEMENT verdict (allowed false,
  LEGS_NOT_YET_INGESTED) and a mediate job; a second click records
  nothing twice. Approve does not exist for a stranger.
- The investor sees plain words — Settling, Not completed, Returned —
  and no state literal reaches the browser.
- `sender-state` reads the sender's balance and outstanding-send
  counter, deriving by replay, read-only, when nothing is cached;
  `decrypt-balance` confirms the issuer's counter from the chain.
- Every tenant table is ENABLE + FORCE row security (migrations
  0034–0044); every gateway command runs bare, its .env loaded by
  Config::from_env alone.
- A test harness (stranger-*, sender-affirm, platform-reject) and the
  gate runbook that measured it.

Causes fixed on the branch, as measured
- R34: one failed live read of settlement_leg_count halted the cursor
  at block 25680560. Fixed by the undecided classification above; an
  earlier commit body on this branch stated a different cause, and
  this message supersedes it.
- R35: commands needed .env sourced by the caller. Config::from_env is
  the only loader now; six dry-runs ran bare at the gate's Part 0.
- R38: the reader could not establish a settlement's tenant before a
  job had acted on it. The settle job now names its settlement
  (chain_jobs.settlement_id); ingest, mediate and revert jobs still
  carry NULL there — a PR 9 item.
- R39: the reader wrote the cache while deriving. It derives read-only
  and says so ("provenance : derived by replay — not cached"); the
  tenant-context row count read 0 before the affirmation and 1 after.
- R37 + R40: Finalized-by-history knew one history. An unaffirmed
  rejection (status 03 with MediatorRejected in the same block) read
  as `reverted` and raised a revert for a stranger's leg; a rejected
  and fully reverted settlement stayed `rejected` forever, because the
  pallet never clears its Rejected path (a pallet bug, confirmed by
  the DART team and reported to their bug bounty). Now: that history
  reads `rejected`, terminal; a revert is raised only for an affirmed
  leg sent by a key we custody; `reverted` is derived from the leg's
  own SenderAffirmationReverted, with no status event required.

Measured live, Sitting Four
- A stranger's settlement in our asset (block 25748322): harvested as
  external, ingest deferred (unregistered party), refused on the panel,
  MediatorRejected at 25751327 with status 03 → record `rejected`,
  `reverted_at` NULL, no revert raised.
- Our settlement (25760240, 40 tokens): sender affirmed at 25760752
  (balance 1000/0 → 960/1), rejected at 25760861 with status 02
  (960/1, unchanged), reverted at 25761175 (1000/0, to the digit) →
  record `rejected` with exactly one revert job, then `reverted` with
  the leg's reverted_at set. Investor words: Settling, Returned; state
  literals on the investor page: 0.
- Platform nonce 125 → 136: eleven extrinsics, as planned; runtime
  8001000 unchanged across the sitting.

Known and deferred to PR 9
The ingest defers forever for a party the chain will never index (R36,
a third disposition is PR 9's first item); rejected_at / reverted_at
are the interpreter's clock, not the block's; the panel's "raised"
time is the row's created_at; zero-row applies go unreported;
SenderCounterUpdated is recorded but nothing produces it; receiver
affirm, claim and reverts; `settled` keyed on the receiver's claim.
The investor's "Not completed" was not observed in Sitting Four.

Signed-off-by: Martin Halford <martin@halford.it>
Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01DAkhgt5yZingPYmTwf9dP9
```
