**PR 8 — `feat/spec-0004-mediation-and-claim` (#123). Audited tip `89f3e9c`; merged to `main` as `11914da`.**
**Verbatim copy of the Gate Record comment on #123 (sha256 `c8a8e36bb33ccbba159b8bc91b1d12137c920751a87a506bc63c94aa223f5991`, 18762 bytes) — everything below this line is unmodified.**

# PR 8 (#123) — Sitting Four — Gate Record

**Assembled by the architect from the operator's pasted outputs and PDF captures** (runbook v3.0.6 §7.1: the record is kept by the architect from the pastes; the operator's part is to paste every output whole, capture the pages, and cross-check this document against the database before it is confirmed). Every value below was read from a terminal, the database, the chain, or a page capture at the time stated; nothing is recalled. Where a value was never read it is marked **BLANK**. Clock times are BST (UTC+1) unless suffixed `+00`.

```
Date / operator:  4 Sep 2026 (Parts 0–2A) · 6 Sep (Part 3) · 7 Sep (Parts 4–6) / Martin     Sitting: FOUR     clock: local = UTC+1
Tip commit: 89f3e9c    CI: green (both jobs, run BLANK — reported, not read by the architect)    branch FROZEN from 1.1 to close
Testnet runtime spec version at 0.4: 8001000    at 6.5: 8001000 (state_getRuntimeVersion, 7 Sep ~17:xx)    (same? [x])
Panel version pair (chain read, 6 Sep 21:39 · 7 Sep 15:06 · 17:21): spec 8001000 · dart bbfb31e3
Every runner this sitting printed: "preflight ok — vendored 8001000 matches the chain"

Part 0 — opening nonce, MEASURED via emit-signer-json: 125 (expect 125)   signer: 5CtwY146CPvK3pGhZ2KawZ24DcPJiF1tXyuB4KBExKTKmvs2
         0.8 dry-runs (env | grep CHAIN_ empty — Commit 1 live): interpret-once bare [x]  sender-state nil [x]  sender-affirm nil (nonce unchanged) [x]
                       decrypt-balance nil [x]  drain-once bare [x]  platform-reject nil (no write) [x]
         0.9 reset done before 1.1: [x]   migrations ledger count: 45 (psql, 6 Sep) (expect 45)
         stranger tag: sitting4    SS58 (full): 5DJoBAKpnmQ3odtsfFzvy3vB9oJ1CXBY5tFL4icPbFpJaW7W
         stranger DID (settled): 0xc7656c2c1b6c6dc2a48da565542b8d3d4916014b715804cf43a9a253ea60f419    conf acct UNREGISTERED: [x]   (100,000 POLYX, nonce 0)

Part 1 — runId: C2B6C6E0    domain asset uuid / code: 27a1d771-8b81-4ee1-b1c2-f8effffef157 / ILYU25T4ET    on-chain id: 34 (expect 34)
         entity: Walkthrough Holdings C2B6C6E0 Ltd 20ee44b5-64ac-498e-9afd-88ddf6fb889c · tokenize job bb27ddd7-df09-468a-9607-01268ad93090 · chain_assets fd25c4a1-cae6-4f7d-9bba-1be6ebb221e9
         blocks: register_accounts 25721876 (18:21:18.594Z, 0x5ec14444…d89885) · create_asset 25721877 (18:21:30.787Z, 0xc212a108…34dbf3) · register_account_assets 25721879 (18:21:43.093Z, 0xc9297351…580b5b) · mint 25721883 (18:22:07.095Z, 0x0e3fd8c1…167eb3)
         nonces: 125–128 (expect 125–128)     issuer account 0x0676340d450eb442ba8a54001107138db5126df13d1bc3db65e8fa175bab45ba · encryption 0xb88f5adc…c93521 · seat 0 mediator+auditor 0x1415a951…dab003
         decrypt-balance: supply 1000 / totalSupply 1000 / confirmed 1000 (expect 1000); counter 0 (expect 0)     replica 97 → 98 leaves
         watcher started (1.6) at 4 Sep ~18:2x, cold cursor 25721876, head in 3 cycles; first cycle line: BLANK (verbatim not pasted)

Part 2 — external section empty-and-labelled: [x]  (Fiamora10, 4 Sep 19:57: "None awaiting a verdict" · "SETTLEMENTS — None. An accepted order raises one")
         issuer walkthrough-c2b6c6e0@fiamora.test · investor walkthrough-investor-c2b6c6e0@fiamora.test (KYC stamp providerRef cab259e4-2a32-4dbb-9abd-eadd3273d4d9 → {"ok":true,"stamped":1})
         ruleset "Uk professional - £500 to £100K" 2026-09-04.1 (GB, professional, £500–£100,000) · offering Series A £12.50 × 500 LIVE
         order id: 70381279-7ff1-4e1e-9aa5-eec8c2690207 (50 tokens, £625.00)    provision nonce 129 (job 19d59488-d34b-4747-9e98-4b8cb4988c9a, participation 6770406a-9746-4adf-8642-87d233929365, block 0xda9405ce…684b84)    settle nonce 130 (job 2436acfc-7504-4c56-9761-fb55349424a1)
         settlement id / ref / block: d4a59b00-ddb8-43d8-800e-02e92640aa9f / 0x68da75b92e7d9579e7c39e5e5ac9517d0afd0603cfb12809a61437cd8a190d5b / hash 0x962b3f31…0bf707, NUMBER BLANK (∈ 25722076..25722299 by the watcher line: "blocks 25722076..25722299 (224 consumed) — harvested 1 (ours 1, external 0, undecided 0), foreign 0 dropped")
         quiet drain witnessed: [x] ("no queued job to drain — nothing was enqueued")   panel: pending, no affirmations: [x] (Fiamora12, 6 Sep 15:31)   investor word: Settling [x] (Fiamora17/19/21, 7 Sep)
         2A.7 reader (4 Sep 20:05): found without a verdict [x]   provenance line (verbatim): provenance : derived by replay — not cached (1 recorded operation(s))
                      balance 1000 counter 0 freshness CURRENT (expect 1000 / 0 / CURRENT)     replica 98 leaves, root 25722269
                      tenant uuid: bfd27346-671a-42a3-88bf-47e297fb7cd7    chain_account_states count in tenant context: 0 (Studio, three statements, 4 Sep) → RETAKEN 0 in one psql transaction, 6 Sep (expect 0)

Part 3 — stranger raise (6 Sep, ~16:5x): ref (FULL) 0xee3031f4f198f72edcda2a96b624b5c406ff4f5f9f2f84e8a4ec8ffbe317bb08   extrinsic 0x3a8c870c8faa9314724616f362e320e9235839c542afc9b9f302c21df71c65c1   block 25748322 (event index 2; memo "fiamora")   stranger nonce 0 → 1
         watcher line carrying "external 1": watcher: blocks 25748299..25748548 (250 consumed) — harvested 1 (ours 0, external 1, undecided 0), foreign 0 dropped
         interpreter pass ("1 recorded only"): blocks 25748263..25748512 — 1 events, 0 applied, 0 deferred, 1 recorded only  (20:28:19 — the row's created_at 2026-09-06 19:28:19.600978+00)    external chain_settlements.id: 0e25073c-ff0d-4eb6-8789-888de5ac82a5
         ingest job id: e7a420e1-d0e4-420d-9bf5-be4bb4536583   deferred line (verbatim, ~20:52): waiting: leg 0's parties are not yet indexed by the chain — a settlement can reach us before `EncryptionKeyAccount` has both, which is early rather than wrong · job deferred — waiting for a precondition (R36)
         panel display for a legless settlement (Fiamora13, loaded 21:39:12): the ref in full · "raised 2026-09-06 19:28" · "Its legs have not been read back yet, so who is on them is not known." · button "Refuse this settlement" · no approve control
         double-click banner seen: [ yes ] — "That refusal was already recorded. The chain service will sign it — nothing was recorded twice." (Fiamora15, 21:54; Queued 2 before and after)
         first click (Fiamora14, 21:53): "Refusal recorded. The chain service will sign the rejection — this page shows its progress." · mark "Refusal recorded — awaiting the chain."
         verdict row: REFUSE_SETTLEMENT / false / NULL / NULL [x]   id 7a6a10b3-843d-4785-81b2-c5f9e0ffe31a   reason LEGS_NOT_YET_INGESTED (expect LEGS_NOT_YET_INGESTED)   context {legs [], allPartiesKnown false}   reference settlement.refused:0e25073c-…   created 2026-09-06 20:53:37.418435+00
         mediate job id 55aeed09-1932-4613-a9f9-5b172f393e28 → MediatorRejected at platform nonce 131 (131); extrinsic hash BLANK (the drain prints the block hash only)
                block 25751327   block hash (runner; Subscan link) 0x2491dd4fb3650eafa1447b6d0fa2587a2d3550663cf9d246ab07adf8815204dd   events order: Balances(Withdraw · ConfidentialAssets(SettlementStatusUpdated · ConfidentialAssets(MediatorRejected · Balances(Deposit · TransactionPayment(TransactionFeePaid · System(ExtrinsicSuccess   Subscan block time BLANK
         watcher line ("ours 2"): watcher: blocks 25751327..25751328 (2 consumed) — harvested 2 (ours 2, external 0, undecided 0), foreign 0 dropped   harvest status byte: 03 (decoded: 25751327:2 payload 0x46 0x10 + ref + 03; 25751327:3 MediatorRejected 0x46 0x0b + ref + 00 00) (expect 03)
         interpreter "raises no revert" line (verbatim): rejection at 25751327:3 raises no revert — no affirmed leg of this settlement is sent by a key we custody   pass counts: blocks 25751238..25751434 — 2 events, 1 applied, 0 deferred, 0 recorded only
         record: domain_state rejected (expect rejected)  rejected_at 2026-09-06 21:18:31.810954+00  reverted_at NULL (expect NULL)
         queue after: ingest e7a420e1… only (queued, next_attempt_at 2026-09-06 19:53:03.935891+00, last_error = the R36 text) (expect ingest only — NO revert) [x]

Part 4 — (7 Sep) order id 6f2b5cd1-0234-4468-aa50-2ece604d3c15 (40 tokens, £500.00; on a SECOND LIVE offering, Series A £12.50 × 250; same investor — no provision job)   settle job d9f80e38-d1ba-4a54-badf-d72448b282da → settlement id 342ce289-5fd7-4244-993d-1d5fc51b29be   ref 0x6c6eceecefffa47a7ab6c54b83f1ceca036c471741d891cd314591cd15d02a14   block 25760240 (hash 0x5dc02bb500fbff06fb19c7ec8de2af1faa9b2bf6f987fa795fb210896408728c)   nonce 132 (132)   row created_at 2026-09-07 12:27:04.640345+00
         R0 (baseline, ~14:04–14:14)  reader: balance 1000 counter 0 provenance "derived by replay — not cached (1 recorded operation(s))" freshness CURRENT (replica 98, root 25760561)
                           decrypt-balance: balance 1000 counter 0 (supply 1000 / totalSupply 1000 / confirmed 1000)        expect (1000, 0) on both [x]
         affirm (H2):      nonce 133 (133)   extrinsic 0xcd6aaf51e30bbff80a7512174a12fb8fcb5171f18e9718bbc9c500c2e48f656e   block 25760752 (0xd1eb4d61a959867c43d9f758d5bfac051dc496205d934dfc6ae1e4ef72a329c4)   events Balances(Withdraw · AccountStateLeafInserted · SenderAffirmed · Balances(Deposit · TransactionFeePaid · ExtrinsicSuccess — no SettlementStatusUpdated   clock ~14:17   prover state Replay(Absent); cache committed at block 25760752
         4.3a count in tenant context (psql, one transaction, ~14:23, taken after R1): 1 (expect 1; beside 2A.7's 0) [x]
         R1 (post-affirm, ~14:19)  balance 960 counter 1   debit = leg amount: [x]   (expect 1000 − 40, 1)   CURRENT, replica 99, no provenance line (cached arm)
         verdict (H3, 14:25:39):     id c8028057-ff84-4e91-9918-8bdaf6015e95   reason GATE_HARNESS_PLATFORM_REJECTION [x]   domainStateAtRejection "pending"   leg 0 sender 0x0676340d…ab45ba → receiver 0x996623857fdc1de2451e8fe89173961a83e33f3512a292a70e876aafef23312f   mediate job 18ca35cc-2774-4b55-a6ac-98ebc4c66e3d
         mediate (~14:30): nonce 134 (134)   extrinsic BLANK (block hash printed)   block 25760861   block hash 0x654f82820220f94eb6416cb3d51898adbceca44615a9e469f2cdd14ced05305e   events Withdraw · SettlementStatusUpdated · MediatorRejected · Deposit · TransactionFeePaid · ExtrinsicSuccess   replica 99 (unchanged)
         R2 (post-reject, ~14:31)  balance 960 counter 1   R2 = R1: [x]
         4.6a watcher lines: 25760185..25760434 (250 consumed) — harvested 1 (ours 1) · 25760752..25760753 (2 consumed) — harvested 1 (ours 1) · 25760861..25760862 (2 consumed) — harvested 2 (ours 2)
              harvest byte: 02 (decoded: 25760861:2 payload 0x46 0x10 + ref + 02; rows 25760240:2 Created, 25760752:3 SenderAffirmed, 25760861:3 MediatorRejected) (expect 02)   interpreter counts: 25760185..25760434 — 1 events, 0 applied, 0 deferred, 1 recorded only · 25760685..25760934 — 3 events, 3 applied, 0 deferred, 0 recorded only (affirmation + rejection in one window) · no "raises no revert" line   record: rejected [x] rejected_at 2026-09-07 13:54:37.325792+00
                revert job id 93eb1f61-708b-4d04-8cac-a819a6e610ca (exactly one) [x]
         4.6b investor word: NOT OBSERVED (expect Not completed) — the Issuance panel was captured instead (Fiamora18, 15:06: SETTLEMENTS "rejected · order 6f2b5cd1 · 0x6c6eceec…d02a14"); the 15:07 interpreter pass closed the window
         revert (~14:55–15:00): nonce 135 (135)   extrinsic BLANK (block hash printed)   block 25761175   block hash 0xa6d34bd5bf294761aad5418442b12bf83d24bf4cf07c9b592f90c065e869d09c   prover state from Cache
                           events Withdraw · AccountStateLeafInserted · SenderAffirmationReverted · Deposit · TransactionFeePaid · ExtrinsicSuccess (expect no SettlementStatusUpdated) [x]   domain_state straight after: rejected (rejected_at 13:54:37+00, reverted_at NULL)   replica 100
         R3 (post-revert, 15:03)  balance 1000 counter 0   R3 = R0: [x]   CURRENT, replica 100
         4.8a watcher: 25761150..25761218 (69 consumed) — harvested 1 (ours 1)   harvest rows: one — 25761175:3 SenderAffirmationReverted leg 0 (0x46 0x0d + ref + 00), no status row   interpreter counts (15:07): 25761103..25761234 — 1 events, 1 applied, 0 deferred, 0 recorded only
                record: domain_state reverted (expect reverted)  rejected_at 2026-09-07 13:54:37.325792+00  reverted_at 2026-09-07 14:09:24.485341+00 (expect set)
                leg: sender pending receiver pending mediator rejected claimed_at NULL reverted_at 2026-09-07 14:09:24.485341+00
                queue after: ingest e7a420e1… only (expect ingest only) [x]
         A1 DISCHARGED — (R0) 1000/0 → (R1) 960/1 → (R2) 960/1 → (R3) 1000/0   leg 40   [x]   blocks 25760240 · 25760752 · 25760861 · 25761175

Part 5 — 2A word: Settling (Settling)   Part-4 word: Returned (Returned)   no codes/identifiers: [x]  (Fiamora19 ~15:2x, Fiamora21 ~17:2x: "Accepted · Returned · 40 tokens · £500.00 · 2026-09-07" · "Accepted · Settling · 50 tokens · £625.00 · 2026-09-04"; also "Not eligible · 25 tokens · £312.50 · 2026-09-07" — the ruleset's £500 floor refusing a 25-token attempt)
         Find counts — investor page: reverted 0 rejected 0 (expect 0 / 0)
                       operator page: reverted 1 (expect 1) rejected 0 (record)   (Fiamora20, 17:21: SETTLEMENTS "reverted · order 6f2b5cd1 · 0x6c6eceec…d02a14")
         copy changes wanted: none raised (PR 9 list carries the R36 "not read back yet" sentence and the "raised" timestamp)

Part 6 — misattributed / total: 0 / 0 (expect 0 / 0, vacuous until PR 9)
         jobs table (verbatim): ingest queued 1 · mediate done 2 · provision_investor_account done 1 · revert done 1 · settle done 2 · tokenize done 1
         cursor at stop: BLANK (6.3 pending) ≥ revert block 25761175 [ ]
         closing nonce: 136 (expect 136)   delta 11 = 4 + 2 + 1 + 4 = 11 [x]   (emit-signer-json 15:12: address 5CtwY146…mvs2, free_balance 99921403368)

7.1 read-before-confirm list complete: [ ]  (the operator's cross-check of this record against the database — see the queries in the architect's note)

Stops / deviations (verbatim, with clock times):
  — No STOP was called in Sitting Four.
  — PAUSE 1: 4 Sep ~20:12 → 6 Sep 16:38. Hand watcher loop had stopped at cursor 25722826. Catch-up under 1.6a (v3.0.3): hand loop → 25723826; serve 16:58–17:20; hand loop 17:20–18:09 to 25733016; serve 18:09–19:59 (worker heartbeat last seen 19:58:55; serve's last cursor line BLANK); hand loop from ~20:00. serve's interpreter cursor stood at 25746762 when the hand interpreter loop took over — below the raise's 25748322 — so 3.2, 3.3 and 3.4 were hand acts.
  — PAUSE 2: 6 Sep ~22:40 → 7 Sep ~12:55. Hand loops only (1.6a condition 1 fails from 3.3 on). Hand watcher loop restarted ~13:15 from cursor 25751434, at head by ~14:17 (≈0.4 s/block all-in). Interrupted and restarted at 14:36 and ~15:01 (a 69-block cycle); no gap in the cursor.
  — 3.3 (6 Sep 20:26): the interpreter loop does not stop when caught up; Ctrl-C'd after the empty-window line (runbook v3.0.4).
  — 3.9.4 (6 Sep 22:18): "2 events, 1 applied" — one zero-row apply unreported by the interpreter (PR 9 nit); the criteria for the pass were the line and the record's shape, both met.
  — 4.1 (7 Sep ~12:5x): executed through a second LIVE offering (Series A £12.50 × 250) rather than 2A's; same investor and a different amount — the step's two requirements — met. A 25-token attempt was refused by the ruleset's £500 floor ("Not eligible", £312.50; no job). An invitation link was created and printed on the 12:55 panel capture: burned by rule, unused.
  — 4.2 (7 Sep ~13:38): sender-state first run with the settle JOB id → "Error: no chain job names settlement d9f80e38…" — accurate; rerun with the settlement id.
  — 4.6a.7: eleven interpreter passes (25752684 → 25755434) ran but were not pasted; expected 0 events (the empty overnight stretch) — operator to confirm from scrollback.
  — 4.6b (7 Sep 15:06): the investor's "Not completed" was not observed; the Issuance panel was captured instead. The word cannot be re-observed this sitting. Not a criterion of A1 or Commit 4.
  — Timestamps: rejected_at / reverted_at are the interpreter's clock, not the block's (known time-shape; PR 9 chain-anchoring). The panel's "raised 2026-09-06 19:28" is the row's created_at in UTC with the zone dropped (PR 9).
  — Record-keeping: the operator kept no running record; this document was assembled by the architect from the pastes and captures and is cross-checked at 7.1 before confirmation (runbook v3.0.6).

Blanks that stay blank (non-blocking): CI run id; 2A settle block number (Subscan 0x962b3f31…); serve's last cursor line (18:09–19:59, 6 Sep); Subscan block times; 1.6's first cycle line verbatim; the three drain runners' extrinsic hashes (they print the block hash only — PR 9); the eleven unpasted empty passes.
```

## Live acceptances, as measured

| Fix / ruling | Where it was found (S3) | Where it passed live (S4) |
|---|---|---|
| Commit 1 (R35) — bare commands | 3.3 needed `.env` sourced | 0.8 six dry-runs bare; every command bare all sitting |
| Commit 2 (R38) — reader finds a settlement never acted on | reader needed a verdict/job first | 2A.7 and 4.2: found with no verdict |
| Commit 3 (R39) — reader derives read-only | reader wrote the cache | 2A.7 count 0 → 4.3a count 1 after the affirmation → still 1 after the cached read |
| Ruling 34 — gapless, never-halting cursor | wedge at 25680560 (S2) | 3.2 `external 1`, 3.9.2 `ours 2`, 4.6a `ours 1 / 1 / 2`; undecided 0 throughout |
| Ruling 36 — ingest defers for an unregistered party | as designed | 3.4 attempt 1, deferred; still queued at 6.2 |
| Commit 4 (a) — an unaffirmed rejection's `03` reads `rejected` | record said `reverted` (R37) | 3.9.5 `rejected`, `reverted_at` NULL |
| Commit 4 (c) — a revert only for a leg we custody | a revert raised for the stranger's leg | 3.9.4 "raises no revert"; 4.6a exactly one revert for ours |
| Commit 4 (d) — `reverted` from the leg's own event | stuck at `rejected` forever (R40, a pallet bug) | 4.8a `reverted`, `reverted_at` set, leg `reverted_at` set |
| A1 — value restored to the digit | — | R0 1000/0 · R1 960/1 · R2 960/1 · R3 1000/0 |
| C52 — the investor's words | "Returned" unreachable (S3) | Settling · Returned; 0/0 literals on the investor page |
| Nonce continuity | — | 125 → 136 = 11 platform extrinsics, as planned |
| Runtime | — | 8001000 at 0.4 and 6.5; unchanged |
