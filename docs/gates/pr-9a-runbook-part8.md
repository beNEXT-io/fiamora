# Sitting Six — PR 9a's gate (runbook v4.0.4, Part 8)

From the architect. Monday 14 September 2026, 18:46 BST. **Read-only.** About an hour of the founder's. No chain act is raised; nothing is drained, harvested or interpreted; the platform signer's nonce is read once at the close and is expected to be **186**, as it was at Sitting Five's close. The gate precedes the merge: #126 is merged only after the architect writes **"cleared for merge"** on the pastes.

**What it measures.** PR 9a's checkpoint as the spec names it (`SPEC-0004-chain-slice.md`, PR 9a): the panel showing *"unauthorized settlement attempted — refused"* with a link to our reject — read on the branch tip `05c5d3d` against the database `fiamora` as it stands, whose two refused strangers from Sitting Five (12 September) are the fixture. The expected values below were read from that database by CC on 14 September (F1's Q2) and agree with the frozen record in every figure.

**How to report.** Every step's output pasted whole, never trimmed; every capture named **Fiamora-s6-NN**; `TZ=Europe/London date` at the start and the end. A difference from an expectation is a **STOP**: paste what you see and wait for the ruling; nothing is retried without one. Standing rules hold: never paste a secret; `.env` files are checked for existence and shape only; `serve` stays OFF.

---

## 8.0 Prologue — T1, in `~/Development/fiamora`

- [ ] **8.0a** `TZ=Europe/London date` — paste.
- [ ] **8.0b** `git status --short --branch` and `git rev-parse HEAD` — expect the branch line `## feat/spec-0004-pr9a-external-probe...origin/feat/spec-0004-pr9a-external-probe` with nothing under it, and **`05c5d3d1232cf2453039d78e58192f45497709d9`**. Any other tip, or any file listed → STOP.
- [ ] **8.0c** The stray-binary check (F-9a-F1-2's prologue line, first use): `pgrep -fl 'fiamora_chain_gateway-|cargo test|chain-gateway serve' || echo "no stray processes"` — expect the echo. Anything listed → STOP; paste the line (the pid and the command are what I need — nothing is killed until ruled).
- [ ] **8.0d** The database the app will read: `grep -o -E 'fiamora(_scratch)?' apps/web/.env | sort | uniq -c` — expect `fiamora` counted and **no `fiamora_scratch`** (names only; never paste the URLs). `ls apps/web/drizzle/*.sql | wc -l` — expect **54** (9b's 0053 is the last; 9a adds none).

## 8.1 The app — T2, in `apps/web`

- [ ] **8.1** `pnpm dev` — wait for the `Ready` line and `Local: http://localhost:3000`; paste both. Nothing else runs: no loop, no `drain-once`, no `interpret-once`, no Studio writes.

## 8.2 The operator's panel — the browser

- [ ] **8.2a** Sign in as the issuer (the operator account of 12 September) and open **`http://localhost:3000/signed-in/issuance`**. Read the address bar into the record.
- [ ] **8.2b** Capture **Fiamora-s6-01** — the whole *Settlements raised by others* area. Expect, in this order: the queue's own sentence **`None awaiting a verdict.`**; then the sub-heading **`Refused`** and the sentence *Settlements raised by others that you refused, and what the chain did with the refusal.*; then **two lines, A above B** (raise order), each reading:

  **A** · `unauthorized settlement attempted — refused` · `0xea2601eb…cce673` · `asset SY24S7D22F · on-chain 38` · `raised 2026-09-12 17:31 UTC` · `leg 0 · 7 tokens` · `grounds: UNKNOWN_COUNTERPARTY` · `rejected on chain · open on subscan`

  **B** · `unauthorized settlement attempted — refused` · `0x0dab77b6…4dc113` · `asset SY24S7D22F · on-chain 38` · `raised 2026-09-12 18:23 UTC` · `leg 0 · 11 tokens` · `grounds: LEGS_NOT_YET_INGESTED` · `rejected on chain · open on subscan`

  The spec's spelling (*unauthorized*) is the spelling. A third line, a missing line, a dash, a tick, a zero, the words `reject submitted`, `not yet harvested`, `not recorded` or `not readable`, a bare `rejected` where a sentence should be → **STOP**.
- [ ] **8.2c** In the same capture or **Fiamora-s6-02**: the SETTLEMENTS section unchanged from Sitting Five's close — `settled · chain: finalized · cleared order 9df13dc9 0xe20e7fae…5d01e0` and `reverted · chain: rejected order 35328a28 0x73957e5c…21ce0b`, no mark. The `Version pair` line still reads the last dialling command of 12 September (`… by watch-once at 2026-09-12T19:20:40Z` or later — record what it says; not a STOP); the heartbeat line reads STALE with an age since 1970 — expected until PR 10 renders "never"; not a STOP.

## 8.3 The explorer — our reject, on the independent witness

- [ ] **8.3a** On line A, right-click `open on subscan` → *Copy link* → paste the href into the record. Expect exactly **`https://polymesh-testnet.subscan.io/block/0x8267fc5d3b152d84a891ae7c0ab21d6f8b89d050c0eeb8b7dafb73d0ab37d884`**. Then click it → capture **Fiamora-s6-03**: the block page, expect block **25833034**, 12 Sep 2026 18:01:06 UTC (the block number is the check; whether subscan lists our `0x9ee7bbaf…7275` extrinsic under the confidential-assets pallet is recorded either way, not judged).
- [ ] **8.3b** The same on line B → the href **`https://polymesh-testnet.subscan.io/block/0xeb2290995047c0983fd13c807904e16330d7f0d6f43ca4607af91473c43b531a`** → capture **Fiamora-s6-04**: block **25833460**, 18:44:24 UTC.
- A different block number for either hash → **STOP** (that would be a finding against the stored hash, not a fix). Subscan slow or down → record it, try once more after a minute; the two hrefs are the evidence regardless.

## 8.4 The architect's statements — T3, Drizzle Studio (`pnpm db:studio` from `apps/web`, the owner role) or `psql`; one statement at a time; re-run before pasting; nothing written

- [ ] **8.4a** `select id, origin, domain_state, rejected_at, ingest_disposition, verdict_id from chain_settlements where origin = 'external' order by created_at;` — expect exactly two rows: **a56256cc-d5cc-4fe3-814c-f957d6ce3d54** · external · rejected · `2026-09-12 18:01:06+00` · unindexed · **9611c282-7d92-4e5e-a8c5-45822a0c7aeb**; **f1dd7592-b2a2-4245-ae3d-64e15e7b6163** · external · rejected · `2026-09-12 18:44:24.001+00` · cleared · **854e55ee-9ea8-40ee-9300-f452d228869d**.
- [ ] **8.4b** `select settlement_id, block_number, encode(block_hash, 'hex') as block_hash, encode(extrinsic_hash, 'hex') as extrinsic_hash, observed_at from chain_evidence where step = 'mediator_affirmation' and settlement_id in ('a56256cc-d5cc-4fe3-814c-f957d6ce3d54', 'f1dd7592-b2a2-4245-ae3d-64e15e7b6163') order by block_number;` — expect two rows: **25833034** · `8267fc5d3b152d84a891ae7c0ab21d6f8b89d050c0eeb8b7dafb73d0ab37d884` · `9ee7bbaf55df743cec32811dfe036997e2f1e061c3659f5a79a4ed39e6ca7275` · `2026-09-12 18:01:07.218827+00`; **25833460** · `eb2290995047c0983fd13c807904e16330d7f0d6f43ca4607af91473c43b531a` · `71cb7af0c682ab335cc228e0b6b0314d053f4ba181cacf4dd31aa4d6d6b02901` · `2026-09-12 18:44:24.635359+00`. The two block hashes must be the two hrefs of 8.3, byte for byte.
- [ ] **8.4c** The census, to show nothing moved since the close: `select (select count(*) from chain_settlements) as settlements, (select count(*) from chain_evidence) as evidence, (select count(*) from chain_events) as events, (select count(*) from chain_jobs where state = 'done') as jobs_done, (select count(*) from chain_jobs where state <> 'done') as jobs_other;` — expect **4 · 19 · 21 · 18 · 0**.

## 8.5 The nonce, once — T1, in `services/chain`

- [ ] **8.5** `cargo run -q --bin chain-gateway -- emit-signer-json` — the one dialling command of the sitting; it reads the node and writes the version pair onto the `gateway` row (a hand-drive write to `chain_service_status`, allowed and expected; nothing else). Expect the prologue's `runtime      : 8001010` and `roster       : 10 of 10 present in metadata 8001010`, then **`"nonce":186`** and the free balance **99,885,212,027** — the same two figures as Sitting Five's close (record line 685). A different nonce → **STOP**: something signed since the 12th, and the sitting turns into a reading of what.

## 8.6 Close

- [ ] **8.6a** Sign out of the issuance session; Ctrl-C `pnpm dev` in T2; `TZ=Europe/London date` — paste.
- [ ] **8.6b** Paste everything not yet pasted. The architect keeps `fiamora-s6-gate-record.md` from the pastes and rules; **"cleared for merge"** is the next thing that happens, or a STOP's ruling is.

## Then — the merge, the founder's press, with D-M2's guard

On #126: *Squash and merge* → **read the dialog's own message-source dropdown and set it to "Pull request title and description"** → check the pre-filled box begins with the PR body's first heading and not with a list of nine commit subjects → confirm. Then `pnpm repo:sync`. CC reports the squash hash, that its tree equals `05c5d3d`'s (`git rev-parse 05c5d3d^{tree}`), and CI on `main`. Then PR 10's charter.
