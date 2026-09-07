# PR 8 (#123) — Live Gate Walkthrough Runbook — SITTING FOUR

**Runbook version:** v3.0.6 (fresh file, 4 Sep 2026; v3.0.1 adds the pallet team's answer to 4.7, v3.0.2 the runtime-version reads at 0.4 and 6.5, v3.0.3 the optional catch-up under `serve` after a pause, 1.6a; v3.0.4 corrects two measured sentences — the interpreter loop does not stop itself at 3.3/3.9.4, and 1.6a's `serve` speed; v3.0.5 the second pause: hand loops only from Part 3 on, and loop counts sized to the gap; v3.0.6 who keeps the Gate Record (7.1/7.2), 1.6a's speed sentence corrected again by measurement, 4.6b's page named, 4.6a.3's counts may share a window — see the Amendment log). Supersedes v2.5.2, which is Sitting Three's closed record and stays as history.
**Branch:** `feat/spec-0004-mediation-and-claim` at **`89f3e9c`** — the fix charter's tip: `c177996` (R35) · `614c1e9` (R38) · `cfcdc52` (R38 docs) · `b216509` (R39) · `89f3e9c` (R37 + R40). Each audited first-hand by the architect: PASS. CI green on `89f3e9c`, both jobs (run id recorded at 0.2).
**Operator:** Martin (driving) · **Adjudicator:** Architect (via chat, between parts)
**Mode:** STRICT — this gate strictly gates the merge. **Estimated sitting: 3–4 hours** (three proof-bearing runners at up to ~20 minutes each, plus the loops; the watcher runs continuously from Part 1, so the 2½-hour backfill of Sitting Three does not recur).
**Sitting status:** READY — **SITTING FOUR, full and fresh, from Part 0.** Sitting Three closed NOT CLEARED with six findings (Rulings 35–40) and the A1 arc measured to the digit; every finding but R36 is fixed on this tip, R36 is PR 9's by ruling. This sitting has two jobs: run the gate clean end to end, and prove each fix live in the exact position its finding was made. **What each commit must show, and where** (the live acceptances — a grep proof was accepted for the commit, not for the gate):

| commit | ruling | the live acceptance | step |
|---|---|---|---|
| `c177996` | 35 | `interpret-once` runs bare — no `.env` sourced in the shell, ever | 0.8 dry-run; every interpreter pass |
| `614c1e9` | 38 | `sender-state` finds a fresh settlement's tenant with **no verdict authored** | 2A.7, 4.2 |
| `b216509` | 39 | the reader **derives read-only** when the cache is Absent, prints its provenance, writes nothing; `decrypt-balance` prints the counter | 2A.7 (+ the count contrast at 4.3a), 1.5, 4.2 |
| `89f3e9c` | 37 | the stranger's refusal records **`rejected`**, terminal, `rejected_at` set, **no revert raised**, the "raises no revert" line printed | 3.9 |
| `89f3e9c` | 40 (c) | our affirmed rejection raises **exactly one** revert | 4.6a(iv) |
| `89f3e9c` | 40 (d) | the sender's revert carries the settlement to **`reverted`** with `reverted_at`; the investor reads **Returned** | 4.8a(iv), 5.2 |

**A1** (C41) is discharged formally here: R0 by the fixed reader (and `decrypt-balance` agreeing on both figures), R1–R3 by the reader from the cache. Four number-pairs, exact.

**Retired history, outside this sitting's scan window:** Sitting Three's asset 33 `WTZH5ZI7DN`, its settlements `0x98880aba…` / `0xc4b119bb…`, and the `sitting3` stranger; Sitting Two's asset 32 and the `sitting2` stranger. Permanent on-chain, never harvested here (a fresh database backfills only from this sitting's first evidence block).

**How every `chain-gateway …` command in this runbook is actually typed** — the binary is a cargo bin target in the chain workspace. From `~/Development/fiamora/services/chain`:

```
cargo run -q --bin chain-gateway -- <subcommand>
```

So `chain-gateway drain-once <id>` means `cargo run -q --bin chain-gateway -- drain-once <id>`; the `--` matters. The `.env` in `services/chain` is loaded by every command through `Config::from_env` — **do not `source` it in the shell this sitting**: leaving it unsourced is what makes Ruling 35's fix observable. If any command ever says `CHAIN_DATABASE_URL is not set`, that is a regression → STOP.

---

## The rules of the gate

1. **Nothing is improvised.** Every action is a script the repo provides or a step written here. If a step can't be done as written, that is a STOP, not a workaround.
2. **STOP means:** stop, record what you see (copy the output whole), paste it to the architect, and wait. An honest stop is a *pass of the process* even when it fails the gate.
3. **Record as you go.** The Gate Record is at the bottom. Ids, refs, nonces, blocks, the four readings. The record is the evidence; memory is not. A measurement carries a timestamp: write the clock time beside each act.
4. **Adjudication points.** At the end of each Part, paste your notes to the architect before starting the next.
5. **Testnet only.** Nothing here touches mainnet or real funds.
6. **THE GATE DATABASE IS SEALED FOR THE SITTING** (Ruling 33). From the sitting's first act (1.1) until the Gate Record closes: no `db:replay`, no `pnpm chain` / `pnpm gate chain` / `clean` / `test`, no harness fixture drives, no CC activity against the repo or its database — the branch is frozen at `89f3e9c`. A pre-commit gate that replays migrations destroys the sitting between parts.
7. **READ THE DATABASE BEFORE CONFIRMING THE RECORD** (Ruling 41). Confirming the Gate Record lifts the seal, and the next commit's quality gate replays the database from `0000`. Every value the record needs from the database is read and written into it first; the word "confirmed" comes last. The read-before-confirm list is in Part 7.
8. **NEVER PASTE A DEV SERVER'S PAGE SOURCE.** A `next dev` page carries the session cookie and its payload in the server-component debug stream. Word checks (5.3) are browser Find with counts reported, nothing more.
9. **NOTHING IS PIPED, NOTHING IS TRUNCATED.** Every loop prints every line; every count is one you saw. A drain from Part 3 on is **by job id** — the R36 ingest sits deferred in the queue for the whole sitting and a bare `drain-once` would claim it.
10. **EVERY INSTRUMENT IS DRY-RUN IN ITS GATE POSITION BEFORE THE SITTING** (0.8). Three of Sitting Three's findings were instruments that had never been run where the gate needed them.
11. **`serve` is OFF for the whole sitting.** The pipeline is hand-cranked: `watch-once` (harvest + classify) → `interpret-once` (harvest → record + jobs) → `drain-once <id>` (run a job). The watcher runs as a continuous hand loop in its own terminal from 1.6 onward (rule 11 is what makes the catch-ups minutes instead of hours).

---

## Part 0 — Preflight (the day before, not at the sitting)

- [ ] **0.1** Terminal at the repo root. Confirm the branch and tip:
  ```
  git -C ~/Development/fiamora status
  git -C ~/Development/fiamora log --oneline -1
  ```
  Expect: clean tree, **`89f3e9c`**. Anything else → STOP. (A stray untracked `.claude/settings.local.json` is editor state, not branch content.)
- [ ] **0.2** Confirm CI is green on `89f3e9c` on the PR page, both jobs; **write the run id into the record.**
- [ ] **0.3** `.env` present in `apps/web` and in `services/chain` (existence and shape only — never its contents); testnet RPC reachable. Database: `select count(*) from drizzle.__drizzle_migrations;` — after 0.9 it must say **45** (migrations `0000_blue_dormammu` … `0044_the_settle_job_names_its_settlement`, all applied). Before 0.9 the database holds whatever Commit 4's quality gate left (it replayed the schema and ran tests) — that is expected and irrelevant; 0.9 replaces it.
- [ ] **0.4** Browser: only **Subscan** is staged in advance — `https://polymesh-testnet.subscan.io`. The script's app (port 3410) and your own (port 3000) come alive during the sitting. **(v3.0.2) Record the testnet's runtime spec version into the record** (Subscan's runtime page, or the node's `state_getRuntimeVersion`) — the DART team will fix the rejected-settlement finalization before mainnet, and a testnet upgrade can land any day; the sitting must know which runtime it measured. 6.5 reads it again.
- [ ] **0.5** **What the instruments do on this tip** (verified in the audits, not recalled):
  - **`sender-state <chain_settlements.id>`** — finds the settlement's tenant through `chain_jobs.settlement_id` (Commit 2: the settle drain records it — no verdict, no mediate, no ingest needed). Per leg: leg amount, sender key, balance, counter with the gloss *outstanding sends not yet claimed or reverted*, a `pending` line, a freshness verdict. When the prover cache is Absent it **derives the state read-only by replaying the recorded operations and prints `provenance : derived by replay — not cached (N recorded operation(s))`** (Commit 3); when the cache exists it reads it and prints **no provenance line** (a PR 9 nit, expected). Requires `CHAIN_DATABASE_URL`, `CHAIN_MASTER_SEED`, a reachable node; `serve` off.
  - **`decrypt-balance <domain-asset-uuid>`** — read-only chain reconstruction; prints supply asked, chain `totalSupply`, the confirmed balance, **and now `issuer counter (confirmed): N`** (Commit 3).
  - **`interpret-once`** — loads `.env` itself like every sibling (Commit 1). Reads the kept harvest from the interpreter's cursor to the watcher's, 250 blocks a pass; prints an empty window as `N+1..N` (cosmetic, PR 9).
  - **`watch-once`** — harvests each block's settlement events and classifies them (ours / external / foreign dropped / undecided kept); one line per cycle; ~90 s process start-up plus ~0.25 s per block.
  - **`drain-once <job-uuid>`** — runs that job. **`sender-affirm <chain_settlements.id>`** — H2: submits the sender affirmation, waits for inclusion, then commits the cache (Ruling 23's order). **`emit-signer-json`** — the platform signer's address, free balance and next nonce. **`platform-reject.mts <chain_settlements.id>`** (from `apps/web`, `npx tsx scripts/platform-reject.mts …`) — H3: writes the R31 refusal letter for a platform settlement and raises its mediate job.
  - **The interpreter on this tip (Commit 4):** a `SettlementStatusUpdated 03` resolves against its whole block — with a `MediatorRejected` in the same block it records `rejected` (terminal, `rejected_at` set) and raises nothing; the mediator branch overrides anything but `settled`; a revert job is raised **only** when a leg whose sender key is in this tenant's custody tables is affirmed, and prints `rejection at B:I raises no revert — no affirmed leg of this settlement is sent by a key we custody` when it is not; a `SenderAffirmationReverted` puts the leg back to `pending` with `reverted_at`, and carries the settlement to `reverted` (with `reverted_at`) when it is `rejected` and no leg of ours is still affirmed and some leg carries `reverted_at`.
- [ ] **0.6** **Measure** the platform signer's opening nonce — never carry a figure from memory. From `services/chain`:
  ```
  cargo run -q --bin chain-gateway -- emit-signer-json
  ```
  Expect the next nonce to read **125** — Sitting Three closed at 125 (114 + 11), and nothing has signed since (the fix charter's gates run database tests; Commit 1's live acceptance connected and signed nothing). **Any other figure → STOP**: a stray extrinsic was signed between sittings and Part 6's reconciliation would be built on sand. Record it as Sitting Four's opening; 6.4 reconciles against *this* number.
- [ ] **0.7** **The stranger, ready before the sitting** (H1 setup; a founder/CC bench act). All commands are `--features harness` and print to the bench, not to chat; the seed lives in a `0600` file under `services/chain/.local/`, is never printed or pasted, and burns with its DID after the gate.
  - **The tag for this sitting is `sitting4`** — a fresh stranger with a fresh DID. `sitting3` is retired with Sitting Three.
  - `cargo run -q --features harness --bin chain-gateway -- stranger-keys sitting4` — prints the address only (ignore the stale trailing advice about faucets/uuids/`stranger-register`; PR 9).
  - `cargo run -q --features harness --bin chain-gateway -- stranger-onboard sitting4` — onboards **and funds** it as the stranger (Ruling 32a; no faucet act).
  - `cargo run -q --features harness --bin chain-gateway -- stranger-status sitting4` — expect **DID settled** and **conf acct UNREGISTERED** (D3's case, the one R36 follows from). **Record the full SS58 address and the DID now, into the record** — Sitting Three's record has a blank here because they were read from a terminal that was later lost.
  - **Do NOT raise yet** — 3.1 raises against this sitting's asset.
- [ ] **0.8** **Preflight dry-runs — every hand instrument in its gate position, read-only, before the reset.** From `services/chain`, in a fresh shell with **nothing sourced** (`env | grep CHAIN_` must print nothing). Each must load its own environment, reach the database or node, and refuse for the *right* reason. Paste the whole output of each.
  1. `cargo run -q --bin chain-gateway -- interpret-once` — expect it to connect and report nothing to interpret (a `cursor: none` / `0..0`-shaped line), exit 0. **`CHAIN_DATABASE_URL is not set` → STOP (Ruling 35 regressed).**
  2. `cargo run -q --bin chain-gateway -- sender-state 00000000-0000-0000-0000-000000000000` — expect a refusal that names the settlement as unknown / not ours (it reached the database). A refusal about the environment, a panic, or anything about keys → STOP.
  3. `cargo run -q --bin chain-gateway -- sender-affirm 00000000-0000-0000-0000-000000000000` — expect the same refusal shape, **before** any key derivation or signing; then confirm with `emit-signer-json` that the next nonce is still the 0.6 figure.
  4. `cargo run -q --bin chain-gateway -- decrypt-balance 00000000-0000-0000-0000-000000000000` — expect a refusal naming the asset as unknown.
  5. `cargo run -q --bin chain-gateway -- drain-once` — expect "nothing to drain" (or the equivalent), exit 0, no job claimed.
  6. From `apps/web`: `npx tsx scripts/platform-reject.mts 00000000-0000-0000-0000-000000000000` — expect a refusal naming the settlement; then `select count(*) from verdicts;` and `select count(*) from chain_jobs where kind = 'mediate';` — if either grew, the script writes before it checks: STOP and paste (and 0.9's replay will clean it).
  `watch-once` is not dry-run here: its cold cursor would anchor at today's head, and it has 88 clean cycles from Sitting Three behind it.
- [ ] **0.9** **The fresh start — the last act before the sitting, and the only reset this gate permits.** From `apps/web`:
  ```
  pnpm db:replay
  ```
  Drops and replays the schema from `0000`. Legitimate **here and only here**; from 1.1 onward it is forbidden until the Gate Record closes (a false start — a 1.1 begun out of order — is the one case where a reset is allowed after it, because no evidence exists yet). Afterwards confirm: `select count(*) from drizzle.__drizzle_migrations;` → **45** (write it into the record now — rule 7), `public` schema empty, 0.3's RPC check still holds. **Do not run `pnpm chain` or `pnpm gate chain`** — their second step is this same replay, and that is what broke Sitting One and wiped Sitting Three's database after the fact.

---

## Part 1 — The narrative from nothing (the executable script)

The repo's own acceptance narrative: a **new** legal entity and a **new** asset through the real forms, tokenized (four extrinsics), the investor provisioned, settled — asserting the chain's silence before tokenization by the signer's own nonce.

- [ ] **1.1** From `apps/web`: `pnpm chain:walkthrough` — **the sitting's first act; rule 6 binds from here.** Its opening banner must show the 0.6 nonce (**125**).
- [ ] **1.2** Follow its prompts. **When step 5 tells you to import the observer keys into `testnet-confidential.polymesh.live` — do NOT.** That UI cannot decrypt an imported key's balance for an asset minted elsewhere (stale text, PR 9). The decrypt check is 1.5.
- [ ] **1.3** Its assertions fail the run loudly. **Any failure → STOP, paste the output.**
- [ ] **1.4** Record: domain asset uuid + code + on-chain asset id (expect **34**), the four block numbers, nonces **125–128**, the runId.
- [ ] **1.5** **The decrypt check — the CLI, not the UI.** Get the *domain asset* uuid (the walkthrough prints the `chain_assets` row id, a different uuid):
  ```sql
  select asset_id from chain_assets where code = '<CODE FROM 1.4>';
  ```
  ```
  cargo run -q --bin chain-gateway -- decrypt-balance <asset_id-uuid>
  ```
  Expect the three supply figures to agree at **1000**, and the new line **`issuer counter (confirmed): 0`** (Commit 3's print, first live reading — nothing has affirmed). Record both. Read-only; safe under the seal.
- [ ] **1.6** **Start the watcher, and leave it running.** Open a **third terminal** at `services/chain` (nothing sourced) and run:
  ```
  for i in $(seq 1 400); do cargo run -q --bin chain-gateway -- watch-once || break; done
  ```
  Its cold cursor anchors at this sitting's first `chain_evidence` block (1.4's `register_accounts`), a few hundred blocks behind head at most; it reaches head in a handful of cycles and then idles at 1–2 blocks per cycle (~95 s each — the start-up cost). Each cycle prints one line of the shape `watcher: blocks A..B (N consumed) — harvested H (ours X, external Y, undecided Z), foreign F dropped` and a cursor line. **Rules for this terminal:** it stays running through every part and every STOP that is not about the watcher itself; at each part boundary you read it and record any cycle whose `harvested` is non-zero, with its line; `undecided` must be 0 in every cycle and `Error` anywhere is a STOP (the loop breaks on it — notice the silence). If the loop ever finishes its 400 cycles, start it again. Part 1's burst carries no settlement events, so its blocks harvest 0 — expected.

- [ ] **1.6a** **(v3.0.3, OPTIONAL) Catch-up under `serve` after a pause.** If the sitting pauses long enough for the watcher to fall thousands of blocks behind (a laptop asleep overnight; the hand loop costs ~2½ minutes per 250 blocks, so 25,000 blocks is four hours), the empty stretch may be walked by `chain-gateway serve`, which runs the same watch cycle in one process. **Measured 6 Sep (v3.0.4): ~0.5 s a block under `serve`. Measured 7 Sep (v3.0.6): the hand loop walked ~9,300 blocks in about an hour — ~0.4 s a block all-in, with no material per-cycle start-up** (v3.0.4's "~90 s of start-up per cycle" was wrong too). So `serve` is no faster than the hand loop; 1.6a is a convenience (one process, no loop to mind), not a speed-up, and from 3.3 on it is unavailable anyway (condition 1). Conditions, all of them:
  1. **The queue is empty** — `select count(*) from chain_jobs where state <> 'done';` → 0 (psql or Studio; a plain SELECT). `serve` also runs the worker, and a queued job would be claimed by it instead of by hand. From Part 3 on the R36 ingest sits in the queue, so this step is available only BEFORE 3.3 has raised it.
  2. **No hand act in flight**, and the hand watcher loop is **stopped first** (Ctrl-C in its terminal) — two watchers must never run at once on one cursor.
  3. **Stop short of anything the sitting must harvest by hand.** Watch `serve`'s cycle lines and Ctrl-C it as soon as its cursor passes a point at least **1,000 blocks BEFORE the next block the record needs** (Part 3: the raise's block from 3.1). The last stretch, and the cycle that carries the event, are then walked by the hand loop restarted as in 1.6, so 3.2's `external 1` line, 3.3's interpreter pass and 3.4's drain remain hand acts with their own outputs.
  4. **Record** the start and stop clock times, `serve`'s first and last cursor lines, and every cycle line with a non-zero harvest (expect none on an empty stretch); `undecided` must be 0 throughout and an `Error` is a STOP as in 1.6. The worker heartbeat `serve` writes is cosmetic; note it so 6.2's panel reading is not a surprise.
  Everything else in the runbook is unchanged: `serve` here is a faster wheel on the same watcher, not a change of instrument, and it never performs a numbered step.

**Green looks like:** the script completes; a brand-new asset with its four extrinsics; nonces 125–128; `decrypt-balance` confirms 1000 / counter 0; the watcher is at head.

➡ *Paste Part 1 notes.*

---

## Part 2 — The platform settlement, and the first reader baseline (Rulings 38, 39 live)

**Scope (Ruling 32, standing):** this gate's approve arc ends at the settlement **raised and pending** — no affirmations of any kind; there is no approve-side mediate producer on this branch (2B void). The mediator's signature (C50) is observed on the refusal side, Parts 3 and 4. "Settled" and "tokens delivered" are PR 9's gate.

- [ ] **2A.1** The script's app (3410) exited with the script. Start your own: `pnpm dev` (port 3000; same database; `serve` still off everywhere).
- [ ] **2A.2** Sign in as the **script's tenancy address**: `walkthrough-<runId>@fiamora.test`, lowercased, this sitting's runId; the code prints in the dev server's console. Any other address = a fresh empty tenancy.
- [ ] **2A.3** Open this sitting's asset's issuance panel and record the **external section**: expected *empty, and labelled* (capture before Part 3 creates your stranger).
- [ ] **2A.4** Drive the platform settlement: offering on the walkthrough asset → ruleset → publish → invite an investor (fresh stub address) → accept → invest → order **Accepted**. Record the order id and amount.
- [ ] **2A.5** `cargo run -q --bin chain-gateway -- drain-once`, repeatedly: a `provision_investor_account` job (nonce **129**), then a `settle` job (nonce **130**). **Record every drain's full output** — the settle drain prints the settlement's `chain_settlements.id`, its ref and block: write all three down now.
- [ ] **2A.6** One more drain — expect nothing to drain; record it. Panel: the settlement **pending**, no affirmation rows, `Queued 0`. Investor view: **Settling**.
- [ ] **2A.7** **The reader on a fresh settlement — Rulings 38 and 39, live.** Nothing has affirmed; no verdict exists; the prover cache is empty. From `services/chain`:
  ```
  cargo run -q --bin chain-gateway -- sender-state <2A settlement chain_settlements.id>
  ```
  Expect, and record verbatim: the settlement **found** (its tenant established with no verdict, no mediate, no ingest job — Ruling 38's fix; a `no chain job names settlement` refusal here is a STOP); for its one leg, **`provenance : derived by replay — not cached (1 recorded operation(s))`** (the mint is the one operation — Ruling 39's fix), **balance 1000, counter 0** (gloss *outstanding sends not yet claimed or reverted*), `pending: none`, **CURRENT**. Then prove it wrote nothing — from `psql` (one transaction; Drizzle Studio does not keep the setting across statements):
  ```sql
  select tenant_id from chain_settlements where id = '<2A settlement id>';   -- copy the uuid
  begin;
  select set_config('app.tenant_id', '<that tenant uuid>', true);
  select count(*) from chain_account_states;
  rollback;
  ```
  Expect **0**. (The table is FORCE-RLS: an un-contexted count reads 0 whatever the truth — Commit 3's own lesson — which is why the same query is run again at 4.3a, where it must read 1. A zero is only evidence beside that one.)

➡ *STOP here and paste 2A's notes: the drains, the reader's output whole, the count.* The sitting resumes at Part 3 after adjudication.

---

## Part 3 — The stranger's settlement and the refusal panel (Rulings 34, 36, 37 live)

The external arc end to end: a settlement *someone else* raises in our asset → the watcher classifies it from its harvest → the interpreter records it and raises the ingest → the ingest defers (R36, by ruling) → the panel lists it legless → you refuse it → the chain finalises with the rejection in one extrinsic → **the record says `rejected`, terminal, and raises no revert** (Commit 4, the R37 fix — this Part's live acceptance).

- [ ] **3.1** Raise the stranger's settlement in **this sitting's** asset (on-chain id from 1.4):
  ```
  cargo run -q --features harness --bin chain-gateway -- stranger-raise sitting4 <on-chain-asset-id> <tokens>
  ```
  Expect `✓ THE CHAIN ACCEPTED IT`, a settlement ref, extrinsic hash, block; the act's reminder that no `chain_settlements` row was written. **Write the ref IN FULL and the block into the record now** (rule 7 — Sitting Three's record has a blank here). The stranger pays from its own nonce (0 → 1); the platform signer does not move. A refusal → STOP.
- [ ] **3.2** **Wait for the watcher terminal** (1.6) to print the cycle covering 3.1's block: expect **`external 1`** in that line and `undecided 0` — that line IS Ruling 34 passing live. Record the line. (Give the raise ~30 s to finalize; near head a cycle is ~95 s.) Any cycle with `undecided > 0` or an `Error` → STOP.
- [ ] **3.3** **Interpret, bare** — from the main `services/chain` shell, nothing sourced:
  ```
  for i in $(seq 1 20); do cargo run -q --bin chain-gateway -- interpret-once || break; done
  ```
  The loop walks the interpreter's cursor from Part 1's first evidence block to the watcher's cursor, 250 blocks a pass (an `Error` is a STOP). **It does not stop by itself when caught up (v3.0.4, measured):** `interpret-once` exits 0 on an empty window, so the loop runs its full count, printing the cosmetic empty-window `N+1..N` line every pass — once that line appears, **Ctrl-C the loop**. Record the pass that carries the stranger's creation: expect **`1 recorded only`** — the external `chain_settlements` row and its **ingest** job land in one transaction. Verify:
  ```sql
  select id, origin, domain_state, verdict_id, rejected_at, reverted_at from chain_settlements order by created_at desc limit 3;
  select id, kind, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
  ```
  Expect the new row `origin = 'external'`, `pending`, verdict NULL; the queue: exactly one `ingest`, queued. **Write the external row's id into the record now.**
- [ ] **3.4** Drain the ingest **by id**: `cargo run -q --bin chain-gateway -- drain-once <ingest-uuid>`. **Ruling 36, expected:** `waiting: leg 0's parties are not yet indexed by the chain …` and `job deferred` — for an unregistered sender that wait never ends. Record the line and the id; leave it deferred (it re-queues every 30 s, harmless; never drain bare from here on — rule 9). No legs will exist for this settlement.
- [ ] **3.5** Open the issuance panel. The settlement appears under **awaiting a verdict**, legless (the list's legs join is LEFT). Record exactly what the panel shows for a settlement with no legs — that display is R36 evidence for PR 9.
- [ ] **3.6** Open the panel in a **second tab** (the stale-form check).
- [ ] **3.7** Click **Refuse** once. Expect the form replaced by the mark — *"refusal recorded — awaiting the chain."* The row stays until the chain has signed.
- [ ] **3.8** In the second tab, click Refuse again. Expect the banner *"That refusal was already recorded. The chain service will sign it — nothing was recorded twice."* **Record yes/no in the record now.** Then the verdict row (Ruling 31 in life):
  ```sql
  select * from verdicts where action = 'REFUSE_SETTLEMENT' order by created_at desc limit 1;
  ```
  Expect exactly `action REFUSE_SETTLEMENT · allowed false · subject_id NULL · ruleset_version NULL`, with `LEGS_NOT_YET_INGESTED` in its reasons (R36 — true but incomplete; PR 9). Any other shape → STOP.
- [ ] **3.9** **The refusal on chain, and the record's word for it — Commit 4's first live acceptance.**
  1. List the queue (`select id, kind, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;`) — expect the deferred ingest and one queued `mediate`. Drain the mediate **by id**: `cargo run -q --bin chain-gateway -- drain-once <mediate-uuid>`. It reads the stranger's leg ciphertext live from the chain and affirms with `accept = false` at platform nonce **131**; up to ~20 minutes to inclusion. **If the live read errors → STOP** (Ruling 34's open probe answered live, merge-blocking). Record the extrinsic hash it prints, then the block number **and the block hash from Subscan** into the record. Expected events in order: `SettlementStatusUpdated` → `MediatorRejected`. The row leaves the awaiting list.
  2. Watcher terminal: the cycle covering that block must read **`ours 2`** (both events, classified by the ref we now hold). Record the line.
  3. The harvest — the chain's own answer, read before the interpreter acts on it:
     ```sql
     select block_number, event_index, kind, settlement_ref, leg_id, payload from chain_events where block_number >= <3.1's block> order by block_number, event_index;
     ```
     Expect three rows for the stranger's ref: `SettlementCreated` @3.1's block, then `SettlementStatusUpdated` and `MediatorRejected` @the rejection block. **The status payload's last byte must be `03`** (Finalized at once: nothing affirmed, nothing to unwind — the measured contract). Record the byte. `02` here would be a changed chain → STOP.
  4. Interpret: `for i in $(seq 1 20); do cargo run -q --bin chain-gateway -- interpret-once || break; done` (Ctrl-C it once the empty-window `N+1..N` line appears, as at 3.3). In the pass that carries the rejection block, expect the line **`rejection at <block>:<index> raises no revert — no affirmed leg of this settlement is sent by a key we custody`** — Commit 4's clause (c), said not silent. Record the pass's counts.
  5. The record:
     ```sql
     select id, origin, domain_state, rejected_at, reverted_at from chain_settlements where origin = 'external';
     select id, kind, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
     ```
     **Expect `rejected`, `rejected_at` set, `reverted_at` NULL, and the queue holding ONLY the deferred ingest — no revert job for this settlement.** That is Rulings 37 and 40(c) fixed, live. **`reverted` with `rejected_at` NULL → the fix failed live → STOP.** A revert job present → clause (c) failed live → STOP.

**STOP if:** the panel empties before the chain signs; the verdict row carries a subject or a version; anything signs without the verdict; the refusal reaches an investor surface in operator vocabulary.

➡ *Paste Part 3 notes.*

---

## Part 4 — Reject-and-revert, measured at four points (C40/C41 — A1 is discharged here)

A platform settlement whose sender really affirms (value really encumbered), then rejected, then reverted — balance **and counter** measured at four points by the fixed reader. **The chain's accounting** (from the crate, seen live in Sitting Three): the sender's affirmation debits the balance immediately and increments the outstanding-send counter; the revert is its exact inverse; the mediator's rejection touches no account. So the arc is *debited at the affirmation → unchanged at the rejection → restored at the revert*, and the middle reading proves the negative that matters.

Reading rules: each reading is one `sender-state <part-4 settlement id>`. **STALE** means the figures are not current — let the watcher pass the relevant block, run the interpreter loop, drain the named Part-4 job by id, read again: the only case where a reading is retaken. A reading taken between a proof being built and its inclusion shows the provisional successor on the `pending` line — expect it. **Every drain by id** (the R36 ingest is in the queue all sitting).

- [ ] **4.1** Create a fresh platform settlement on the Part-1 asset: a second order **by the same investor** (so no provision job — the nonce plan below assumes it; if you use a new investor, add one provision extrinsic to the plan and say so), a different amount from 2A's (Sitting Three used 101 against 100). Accept it; drain the settle **by id** (list the queue first): nonce **132**. Record the settlement id, ref, block, amount, and the clock time.
- [ ] **4.2** **READING 0 — the baseline, formal this time** (Rulings 38 and 39 fixed): `cargo run -q --bin chain-gateway -- sender-state <part-4 settlement id>`. Expect: found without a verdict; **`provenance : derived by replay — not cached (1 recorded operation(s))`** (still the mint alone — 2A's settlement was never affirmed); **balance 1000, counter 0**, CURRENT. Cross-check with the other instrument: `cargo run -q --bin chain-gateway -- decrypt-balance <domain-asset-uuid>` → balance **1000**, **`issuer counter (confirmed): 0`**. Two instruments, two figures each, agreeing: **R0 = (1000, 0)**.
- [ ] **4.3** Sender-affirm our leg (H2; the affirm runner is PR 9's): `cargo run -q --bin chain-gateway -- sender-affirm <part-4 settlement id>` — platform nonce **133**; it submits, waits for inclusion, then commits the cache. Record the extrinsic, block, events (expect `AccountStateLeafInserted`, `SenderAffirmed`, no status event), and the clock time.
- [ ] **4.3a** **The count contrast** — the same `psql` transaction as 2A.7 (tenant context set, `select count(*) from chain_account_states;`): expect **1** now. This is what makes 2A.7's zero evidence rather than a blind read. Record both numbers side by side.
- [ ] **4.4** **READING 1 — post-affirmation:** expect **balance 1000 − leg amount, counter 1**, CURRENT, read from the cache (no provenance line is printed on the cached arm — expected; PR 9 nit). The debit must equal the leg amount to the digit.
- [ ] **4.5** **The rejected verdict — H3, in its designed position** (after the affirmation; Sitting Three's 4.1a remedy is not needed on this tip). From `apps/web`: `npx tsx scripts/platform-reject.mts <part-4 settlement id>` — writes the R31 letter and raises the mediate. Then:
  1. Verdict row: `select * from verdicts order by created_at desc limit 1;` — expect `REFUSE_SETTLEMENT · false · NULL · NULL`, reasons `[GATE_HARNESS_PLATFORM_REJECTION]` (harness-only; from a production path it would be a finding), context carrying `domainStateAtRejection: pending`.
  2. Queue: expect the deferred ingest and one queued `mediate` — nothing else. Drain the mediate **by id**: platform nonce **134**, up to ~20 minutes. Record the extrinsic hash, and from Subscan the block number and hash. Expected events: `SettlementStatusUpdated` → `MediatorRejected`.
- [ ] **4.6** **READING 2 — post-rejection:** expect **identical to R1**, both figures. Any movement → STOP.
- [ ] **4.6a** **The record follows the chain — Commit 4's clause (c), the positive case.**
  1. Watcher terminal: the cycles covering 4.1's block (`ours 1`), 4.3's block (`ours 1`) and 4.5's block (`ours 2`). Record the lines.
  2. The harvest, before the interpreter: `select block_number, event_index, kind, settlement_ref, leg_id, payload from chain_events where block_number >= <4.1's block> order by block_number, event_index;` — expect four rows for the Part-4 ref: `SettlementCreated`, `SenderAffirmed`, `SettlementStatusUpdated` with last byte **`02`** (Rejected — a leg was affirmed), `MediatorRejected`. Record the byte.
  3. Interpret: `for i in $(seq 1 60); do cargo run -q --bin chain-gateway -- interpret-once || break; done` (v3.0.5: the count is the operator's — at least the gap between the interpreter's cursor and the watcher's, divided by 250, plus two; after the overnight pause the gap is thousands of blocks; Ctrl-C after the empty-window line as at 3.3) — the creation pass `1 recorded only`, the affirmation `1 applied`, the rejection `2 events, 2 applied`, and **no "raises no revert" line for this settlement** (a leg of ours is affirmed). (v3.0.6: when the interpreter runs after the acts rather than between them, the affirmation and the rejection may fall in one 250-block window and print as a single `3 events, 3 applied` line — the sums are the expectation, not the number of passes; Sitting Four measured it so.) Paste every pass.
  4. The record:
     ```sql
     select domain_state, rejected_at, reverted_at from chain_settlements where id = '<part-4 settlement id>';
     select id, kind, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
     ```
     Expect **`rejected`, `rejected_at` set, `reverted_at` NULL, and exactly ONE new `revert` job queued** (beside the deferred ingest). Zero reverts, or two → STOP. Record the revert's id.
- [ ] **4.6b** **Part 5.2's first word, in its only window.** Open the **investor's** page — `http://localhost:3000/m/walkthrough/invest`, the page with "Your orders", NOT the Issuance panel — and read the Part-4 order's line: expect **Not completed** — no grounds, codes or chain identifiers. Record it (screenshot/PDF). This word exists only while the record says `rejected`: from 4.6a.8 until 4.8a's interpreter pass turns it `reverted`. (v3.0.6: Sitting Four captured the Issuance panel here by mistake and the word went unobserved.)
- [ ] **4.7** Drain the revert **by id**: `cargo run -q --bin chain-gateway -- drain-once <revert-uuid>` — prover state **from cache**, the reversing send at platform nonce **135**, up to ~20 minutes. Record the extrinsic hash, and from Subscan the block number and hash. Expected events: `AccountStateLeafInserted`, `SenderAffirmationReverted`, **no `SettlementStatusUpdated`** — the measured history, and since 4 Sep the pallet's own account of itself (v3.0.1: the DART team confirmed that after the last affirmed leg of a Rejected settlement is reverted the pallet keeps Rejected as its terminal state, emits nothing, and leaves the legs in storage). If a status event IS present, record its byte and continue — the interpreter is indifferent to a Finalized after a completed revert. Straight after: `select domain_state, rejected_at, reverted_at from chain_settlements where id = '<part-4 settlement id>';` — expect still `rejected` (the runner leaves the transition to the interpreter, as in Sitting Three).
- [ ] **4.8** **READING 3 — post-revert:** expect **identical to R0: balance 1000, counter 0**, CURRENT, one more leaf in the replica. Exact equality; a partial restoration is the AMOUNT−1 harm live → STOP.
- [ ] **4.8a** **The record turns `reverted` — Commit 4's clause (d), live.**
  1. Watcher terminal: the cycle covering 4.7's block, `ours 1`. Record it.
  2. Harvest: `select block_number, event_index, kind, settlement_ref, leg_id, payload from chain_events where block_number >= <4.7's block> order by block_number, event_index;` — expect exactly one row for the Part-4 ref, `SenderAffirmationReverted`, leg 0 (a status row too if the chain sent one — record it).
  3. Interpret: the 20-pass loop; the pass carrying 4.7's block counts `1 events, 1 applied`.
  4. The record:
     ```sql
     select domain_state, rejected_at, reverted_at from chain_settlements where id = '<part-4 settlement id>';
     select leg_id, sender_status, receiver_status, mediator_status, claimed_at, reverted_at from chain_settlement_legs where settlement_id = '<part-4 settlement id>';
     select id, kind, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
     ```
     **Expect `reverted`, `rejected_at` still set (its Sitting-Three time-shape: the interpreter's clock), `reverted_at` set**; the leg `sender_status = pending`, `mediator_status = rejected`, `reverted_at` set, `claimed_at` NULL; the queue holding only the deferred ingest. **Still `rejected` with `reverted_at` NULL → Ruling 40's fix failed live → STOP.**
- [ ] **4.9** If R1 = R0 − leg amount with counter +1, R2 = R1, R3 = R0: **A1 is discharged, formally.** Write the four number-pairs, the leg amount, the settlement id and ref, and the four block numbers into the Gate Record.

➡ *Paste Part 4 notes — all four number-pairs.*

---

## Part 5 — The investor's words (C52)

- [ ] **5.1** Open the investor-facing view of: (a) the 2A order, (b) the Part-4 order.
- [ ] **5.2** Plain words only: the 2A settlement reads **Settling**; the Part-4 settlement read **Not completed** at 4.6b and now reads **Returned** (Commit 4 live on the investor's screen — this is the word Sitting Three could not reach). No grounds, no codes, no chain identifiers, anywhere. Record it (screenshot/PDF). (**Settled** and "tokens delivered" are PR 9's.)
- [ ] **5.3** **Find-and-count only (rule 8).** On the investor page, browser Find for `reverted` and for `rejected`: report the two counts — expect **0 and 0** (the words arrive as a server-computed map; the state literal never reaches the investor's browser). On the operator (issuance) page, Find the same two words and report the counts — expect `reverted` **1** (the Part-4 settlement's SETTLEMENTS chip) and record whatever `rejected` reads (the stranger's settlement may or may not sit in that block — the count is the record, not a pass/fail). Operator-facing literals are acceptable; a founder copy note may still want a word.
- [ ] **5.4** **Founder copy pass:** any wording change goes into the record as a follow-up, not a live edit.

➡ *Paste Part 5 notes.*

---

## Part 6 — Hygiene and the closing sweep

- [ ] **6.1** Rider-19's misattribution query:
  ```sql
  select count(*) filter (where h.chain_asset_id is distinct from cs.chain_asset_id) as misattributed, count(*) as total
    from chain_holdings_events h join chain_settlements cs on cs.id = h.settlement_id;
  ```
  Expect **0 / 0 — vacuous on this tip** and correctly so: holdings rows are written only by the interpreter's Claimed branch, and nothing settles before PR 9's claim runner. Record both numbers; the check goes live in PR 9's gate.
- [ ] **6.2** Jobs: `select kind, state, count(*) from chain_jobs group by 1, 2 order by 1, 2;` — expect **tokenize 1 done · provision_investor_account 1 done · settle 2 done · mediate 2 done · revert 1 done · ingest 1 queued** (the R36 deferred, with its `last_error`), and nothing else. A second revert, a queued revert, or any `failed` row → account for it or STOP.
- [ ] **6.3** Watcher cursor past 4.7's block — read from the watcher terminal's last cursor line, then stop that loop (Ctrl-C).
- [ ] **6.4** Closing platform nonce: `cargo run -q --bin chain-gateway -- emit-signer-json`. Expect the next nonce **136**: opening **125** + Part 1's 4 (125–128) + 2A's 2 (129 provision, 130 settle) + Part 3's 1 (131 mediate) + Part 4's 4 (132 settle, 133 affirm, 134 mediate, 135 revert) = 11. The stranger's extrinsics rode its own nonce. The chain's figure must match the record's count to the digit.
- [ ] **6.5** **(v3.0.2)** Read the testnet runtime spec version again, the same way as 0.4, and write it beside the opening one. **If it changed during the sitting, that is a deviation for the record, not a STOP** — the chain changed under the gate; the architect decides at Part 7 which parts stand and which are re-run (a runtime upgrade can reorder the pallet's event indices, which the watcher maps by number — a changed roster would show as `undecided`/foreign counts moving, or kinds that make no sense for their payloads).

➡ *Paste Part 6 notes.*

---

## Part 7 — Verdict

**7.0 Who keeps the record (v3.0.6).** In practice the architect keeps the Gate Record, from the operator's pastes and captures, step by step as they arrive — that is what the adjudication log is. The operator's part is to paste every output whole (never trimmed, never summarised), capture every page named, and at 7.1 cross-check the architect's assembled record against the database before it is confirmed. A record assembled from pastes is a record of values read; a record assembled from memory is not a record. Sitting Four ran this way in fact; this clause says so.

**7.1 Read before you confirm (rule 7).** Before the record is pasted as complete, check every one of these is written from the database or the terminal, in full: the ledger count (45); the stranger's SS58 and DID; the external settlement's ref in full and its `chain_settlements.id`; every job id named (ingest, both mediates, the revert, the settle drains); every settlement id and ref; every block number and the three Subscan block hashes (3.9, 4.5, 4.7); `rejected_at` / `reverted_at` for both the stranger's and the Part-4 settlement; the leg row of 4.8a; the tenant uuid used at 2A.7/4.3a; 6.2's table. The database is not evidence after confirmation.

**7.2 Paste the completed Gate Record to the architect.** Clean → **"cleared for merge"** with the squash message (the architect's) → Martin merges #123 → `repo:sync` → post-merge chores (DBML regen through 0044, the Arc and lifecycle artifacts, then the PR 9 charter, R36 first). Anything not clean → findings, a fix charter, and the affected parts re-run. The gate never argues with a number.

**7.3 Closing hygiene:** sign out of both browser sessions (issuer and investor) — nothing was pasted this sitting, so nothing is burned, but the tokens are localhost-only and this costs nothing. The `sitting4` seed file and DID burn as 0.7 said.

---

## Amendment log (mid-sitting changes go here, one line each, and the affected step is edited in place)

- v3.0 — 4 Sep 2026: fresh file for Sitting Four on `89f3e9c`.
- v3.0.1 — 4 Sep 2026, before the sitting: the DART team's answer to the pallet question (Lovesh Harchandani, 07:12): after the last affirmed leg of a Rejected settlement is reverted, the pallet keeps **Rejected as its terminal state**, emits no event, and does not clean up the legs; a cleanup (`check_for_finalization` considering `Rejected` as well as `Executed`) is under consideration. 4.7's and 4.8a's expectations are unchanged — now confirmed by the pallet's authors, not only measured once. Commit 4's design does not depend on the answer: `reverted` is derived from the leg's `reverted_at`, and a future `03` after a completed revert is a no-op in the Finalized branch. A test for that future history is on PR 9's list.
- v3.0.2 — 4 Sep 2026, before the sitting: the DART team's further details (Robert G.): the issue is reported to their bug bounty and **will be fixed before mainnet**; by design Rejected and Executed are both *finalizing* states — the chain clears a settlement's storage once every party that affirmed has finalized its part (receivers claim / senders update their counter on the Executed path; senders and receivers revert on the Rejected path; `pending_final` counts down from the affirmation count) — and the bug is that the clearing check today looks only at Executed. Nothing in Parts 1–6 changes for today's testnet. If the fix reaches testnet before or during the sitting, 4.7 may carry a `SettlementStatusUpdated 03` after the revert and 4.8a's harvest two rows instead of one: record what is there and continue — the interpreter is indifferent, the record must still read `reverted`. Hence 0.4/6.5: the runtime version is part of the record. PR 9's charter gains the sender's counter-update runner (`SenderCounterUpdated` is recorded by the interpreter but produced by nothing), receiver-side reverts, and the decision of what the record's `settled` keys on (the claim, or the chain's clearing).
- v3.0.3 — 6 Sep 2026, mid-sitting between 3.1 and 3.2: the sitting paused from 4 Sep ~20:12 to 6 Sep 16:38; the hand watcher loop had stopped at cursor 25722826 and the chain had moved ~25,000 blocks. 1.6a added as an OPTIONAL catch-up under `serve` with four conditions (queue empty; hand loop stopped first; stop at least 1,000 blocks short of the next block the record needs, then the hand loop finishes; recorded). Nothing else changes; the hand loop remains the default.
- v3.0.4 — 6 Sep 2026, mid-sitting after 3.3: two sentences measured false and corrected in place, no step changed. (i) 3.3 and 3.9.4 said the interpreter loop "stops when caught up"; it does not — `interpret-once` exits 0 on an empty window, so the loop runs its full count and the operator Ctrl-Cs it once the `N+1..N` line appears (harmless: idle passes). (ii) 1.6a said `serve` walks ~0.25 s a block; measured on 6 Sep's catch-up it is ~0.5 s a block against the hand loop's ~0.4 s plus ~90 s start-up per cycle — the per-block chain read dominates. The 6 Sep catch-up under 1.6a: `serve` never crossed the raise's block — its interpreter cursor stood at 25746762 when the hand interpreter loop took over, the hand watcher loop's cycle 25748299..25748548 carried the `external 1` harvest (3.2), and the hand interpreter pass 25748263..25748512 carried the `1 recorded only` record (3.3) — so 3.2, 3.3 and 3.4 are hand acts, as the conditions require. Condition 3's 1,000-block margin is confirmed from `serve`'s LAST cursor line in the 18:09–19:59 log, which goes into the Gate Record under 1.6a.4 with the start/stop clock times (a record blank until it is written; the adjudicator has not seen that line and does not assert the margin; the stop time 19:58:55 BST is the panel's last worker heartbeat).
- v3.0.6 — 7 Sep 2026, at 7.1: (i) 7.0 added — the architect keeps the Gate Record from the pastes; the operator pastes whole, captures pages, and cross-checks at 7.1 (the operator kept no running record in Sitting Four; the architect's log was the record, and is now the assembled document). (ii) 1.6a's speed sentence corrected by the 7 Sep measurement: the hand loop ≈ 0.4 s a block all-in; `serve` no faster. (iii) 4.6b names the investor's page and the window (from 4.6a.8 to 4.8a's interpreter pass); the word went unobserved in Sitting Four. (iv) 4.6a.3: the affirmation and rejection may share one interpreter window (`3 events, 3 applied`). (v) For the next sitting's fresh file: the watcher terminal's output should be tee'd to a file (`… | tee -a watcher.log`) — scrollback nearly lost 4.1's line; and 1.6 should say that Ctrl-C and restart is harmless but every stop must be followed by a restart.
- v3.0.5 — 7 Sep 2026, mid-sitting between Part 3 (cleared 6 Sep ~22:40) and 4.1: a second pause, 6 Sep ~22:40 → 7 Sep ~12:55. No step changes. (i) 1.6a is NOT available for this catch-up — its condition 1 fails by design from 3.3 on (the R36 ingest sits in the queue; from 4.1 a settle job joins it, and `serve`'s worker would claim both) — so the hand watcher loop of 1.6 is restarted and walks the gap while 4.1–4.5 proceed; 4.6a's watcher lines need it past 4.5's block. (ii) Loop counts are the operator's, sized to the gap (blocks ÷ 250 + 2): 4.6a.3 now says `seq 1 60`; the watcher loop's 400 stands (it may have run out overnight — 1.6 already says start it again). (iii) 4.1 was executed through a second LIVE offering (Series A, £12.50 × 250) rather than 2A's — the step's requirements are the same investor and a different amount, both met (40 tokens, £500.00); recorded, not amended. A 25-token attempt refused by the ruleset's £500 floor ("Not eligible", £312.50) is an extra observation for the record; it raised no job. (iv) An invitation link was created and printed to the 12:55 panel capture; by the standing rule that token is burned — unused, and not to be used.

---

## Gate Record (fill in as you go — every value read, none recalled)

```
Date / operator:  ______ / Martin           Sitting: FOUR        clock: local = UTC+1
Tip commit: 89f3e9c    CI: green (both jobs, run ______)    branch FROZEN from 1.1 to close
Testnet runtime spec version at 0.4: ______    at 6.5: ______    (same? [ ])

Part 0 — opening nonce, MEASURED via emit-signer-json: ______ (expect 125)   signer: ______
         0.8 dry-runs: interpret-once bare [ ]  sender-state nil [ ]  sender-affirm nil (nonce unchanged) [ ]
                       decrypt-balance nil [ ]  drain-once bare [ ]  platform-reject nil (no write) [ ]
         0.9 reset done before 1.1: [ ]   migrations ledger count: ______ (expect 45)
         stranger tag: sitting4    SS58 (full): ______________________________________________
         stranger DID (settled): ______________________________    conf acct UNREGISTERED: [ ]

Part 1 — runId: ______    domain asset uuid / code: ______ / ______    on-chain id: ______ (expect 34)
         blocks: register_accounts ______ · create_asset ______ · register_account_assets ______ · mint ______
         nonces: ______–______ (expect 125–128)
         decrypt-balance: supply ______ / totalSupply ______ / confirmed ______ (expect 1000); counter ______ (expect 0)
         watcher started (1.6) at ______; first cycle line: ______

Part 2 — external section empty-and-labelled: [ ]
         order id: ______ (______ tokens)    provision nonce ______ (129)    settle nonce ______ (130)
         settlement id / ref / block: ______ / ______ / ______
         quiet drain witnessed: [ ]   panel: pending, no affirmations: [ ]   investor word: Settling [ ]
         2A.7 reader: found without a verdict [ ]   provenance line (verbatim): ______
                      balance ______ counter ______ freshness ______ (expect 1000 / 0 / CURRENT)
                      tenant uuid: ______    chain_account_states count in tenant context: ______ (expect 0)

Part 3 — stranger raise: ref (FULL) ______________________________________________   block ______
         watcher line carrying "external 1": ______
         interpreter pass ("1 recorded only"): ______    external chain_settlements.id: ______
         ingest job id: ______   deferred line (verbatim): ______ (R36)
         panel display for a legless settlement: ______
         double-click banner seen: [ yes / no ]
         verdict row: REFUSE_SETTLEMENT / false / NULL / NULL [ ]   id ______   reason ______ (expect LEGS_NOT_YET_INGESTED)
         mediate job id ______ → MediatorRejected at platform nonce ______ (131); extrinsic ______
                block ______   block hash (Subscan) ______   events order: ______
         watcher line ("ours 2"): ______   harvest status byte: ______ (expect 03)
         interpreter "raises no revert" line (verbatim): ______
         record: domain_state ______ (expect rejected)  rejected_at ______  reverted_at ______ (expect NULL)
         queue after: ______ (expect ingest only — NO revert)

Part 4 — order id ______ (______ tokens)   settle job ______ → settlement id ______   ref ______   block ______   nonce ______ (132)
         R0 (baseline)     reader: balance ______ counter ______ provenance ______ freshness ______
                           decrypt-balance: balance ______ counter ______        expect (1000, 0) on both
         affirm (H2):      nonce ______ (133)   extrinsic ______   block ______   events ______   clock ______
         4.3a count in tenant context: ______ (expect 1; beside 2A.7's 0)
         R1 (post-affirm)  balance ______ counter ______   debit = leg amount: [ ]   (expect 1000 − leg, 1)
         verdict (H3):     id ______   reason GATE_HARNESS_PLATFORM_REJECTION [ ]   mediate job ______
         mediate:          nonce ______ (134)   extrinsic ______   block ______   block hash ______   events ______
         R2 (post-reject)  balance ______ counter ______   R2 = R1: [ ]
         4.6a harvest byte: ______ (expect 02)   interpreter counts: ______   record: rejected [ ] rejected_at ______
                revert job id ______ (exactly one) [ ]
         4.6b investor word: ______ (expect Not completed)
         revert:           nonce ______ (135)   extrinsic ______   block ______   block hash ______
                           events ______ (expect no SettlementStatusUpdated)   domain_state straight after: ______
         R3 (post-revert)  balance ______ counter ______   R3 = R0: [ ]
         4.8a harvest rows: ______   interpreter counts: ______
                record: domain_state ______ (expect reverted)  rejected_at ______  reverted_at ______ (expect set)
                leg: sender ______ receiver ______ mediator ______ claimed_at ______ reverted_at ______
                queue after: ______ (expect ingest only)
         A1 DISCHARGED — (R0) ______ → (R1) ______ → (R2) ______ → (R3) ______   leg ______   [ ]

Part 5 — 2A word: ______ (Settling)   Part-4 word: ______ (Returned)   no codes/identifiers: [ ]
         Find counts — investor page: reverted ______ rejected ______ (expect 0 / 0)
                       operator page: reverted ______ (expect 1) rejected ______ (record)
         copy changes wanted: ______

Part 6 — misattributed / total: ______ / ______ (expect 0 / 0, vacuous until PR 9)
         jobs table (verbatim): ______
         cursor at stop: ______ ≥ revert block ______ [ ]
         closing nonce: ______ (expect 136)   delta ______ = 4 + 2 + 1 + 4 = 11 [ ]

7.1 read-before-confirm list complete: [ ]

Stops / deviations (verbatim, with clock times):
  ______

VERDICT: ______
```
