# Sitting Five — Driver's Edition (v4.0.3-D)

**Derived from runbook v4.0.3** (`fiamora-s5-runbook-v4.0.3.md`, sha256 `e4520503dd9642940054c70e320201e9a6125617579a121704af87e30d71ac0a`; v4.0.2 amended mid-sitting at 0.8.1 on 10 Sep ~14:40 BST — 0.10 now runs BEFORE 0.8, on the reason the amendment log gives). The full runbook is the law; this sheet is the wheel. Same step numbers. Every command here appears in v4.0.3 — verbatim, or with only the placeholder inside `<…>` reworded (checked by script before delivery: v4.0.2-D 108 command mentions, 0 missing; v4.0.3-D re-checked with a narrower matcher — 59 command lines, 0 missing, every numbered step present); every numbered step of v4.0.3 is here. Where the two disagree, v4.0.3 wins and this sheet gets fixed.

**How we work.** One step per message. You run it, you paste the whole output (never trimmed, never summarised) with the clock time, I check it against v4.0.2 and say **✓ next** or **STOP**; you do not take the next step until I have. I keep the record. `▶` = what you run · `⇒` = what you should see · `✎` = what you paste or capture. Any line that is not the expected one, any exit code that is not the expected one, any word on a page that is not the expected word → stop, paste everything, wait. Never paste `.env` contents, seeds or keys; `emit-signer-json`'s output is fine (the address is public). Nothing piped, nothing truncated. Every drain by job id. `serve` stays off. Record queries run **after** the interpreter pass they follow, never before. If a drain dies on the connection (`REFUSING: could not connect …` / `Request timeout`), stop and paste it — I will give you rule 19's four steps at that moment.

**Terminals.** T1 = `~/Development/fiamora/services/chain` (gateway commands, nothing sourced) · T2 = the SQL console on the gate database (Drizzle Studio: one statement at a time, `[]` is an empty result, bytea shows as base64; reload it after 0.10) · T3 = `services/chain`, the watcher loop (1.6) · T4 = `apps/web` (`pnpm dev` from 2.1, the two scripts). Nonces below assume N = 165; every figure is checked, not assumed.

**Sizing note for 2.3:** the offering must hold BOTH this sitting's orders (leg₁ at 2.3 and a different leg₂ at 3.1) and both must clear the ruleset's £ minimum — e.g. an offering of 1,000 tokens with orders of 400 and 250.

---

## Part 0 — Preflight (yours alone; before the seal)

**0.1** ▶ `repo:sync`, then
```
git -C ~/Development/fiamora status
git -C ~/Development/fiamora log --oneline -1
git -C ~/Development/fiamora rev-parse HEAD 'HEAD^{tree}'
git -C ~/Development/fiamora diff --stat 3c261c4 HEAD
```
⇒ on `main`, clean · `c372aa1 SPEC-0004 PR 9 — the approve side, the claim, and Settled (#124)` · tree `dac2d4829156d70da30c9705c9af1708a18d033a` · the diff prints nothing. ✎ all four outputs.

**0.2** ▶
```
gh run view 34452357869
gh run list --branch main --limit 3
gh pr view 124 --json state,mergedAt,mergeCommit,title
git log -1 --format=%B c372aa1 | head -3
```
⇒ run 34452357869 success, both jobs · `main`'s run for c372aa1 green (wait if in progress; red → STOP) · `state: MERGED`, `mergedAt` 2026-09-10T09:26Z, `mergeCommit` c372aa1 · the body's first line is the PR title. ✎ whole.

**0.3** ▶ `ls ~/Development/fiamora/apps/web/drizzle/*.sql | wc -l` ⇒ **53**. Say (do not paste) that `.env` exists in `apps/web` and in `services/chain`. ✎ the number.

**0.4** ▶ T1: `cargo run -q --bin chain-gateway -- emit-signer-json` ⇒ `runtime      : 8001000` · `roster       : 10 of 10 present in metadata 8001000` · one JSON line ending `"nonce":165,"free_balance":"…"`. ✎ whole. (`unreadable` runtime line = the connection: run it again.)

**0.5** — reference only; nothing to run.

**0.6** — the 0.4 reading is N. ⇒ **165**. Anything else → STOP.

**0.7** ▶ T1, for `sitting5a` then `sitting5b`:
```
cargo run -q --features harness --bin chain-gateway -- stranger-keys sitting5a
cargo run -q --features harness --bin chain-gateway -- stranger-onboard sitting5a
cargo run -q --features harness --bin chain-gateway -- stranger-status sitting5a
```
⇒ keys: `address    : <SS58>` and `material   : … (0600, never printed)` · onboard: onboarded and funded · status: `DID        : 0x…  — the identity layer IS settled` · `conf acct  : UNREGISTERED — this is the state D3 asks about, and the state the raise will attempt from` · `READY: the stranger can sign. Proceed to the raise.` ✎ both addresses and both status outputs. **Do NOT raise.** (A tag used before refuses to overwrite — use a fresh tag and tell me.)

**0.10** — **runs BEFORE 0.8 (v4.0.3).** Stop `pnpm dev` first (T4, Ctrl-C; not needed again until 2.1). ▶ T4: `pnpm db:replay` ⇒ first line `db:replay — DROPPING schemas public and drizzle on localhost/fiamora, then replaying from 0000 — every local row goes`, then 0000 … 0052. **Reload T2** (the schema was dropped and rebuilt), then one at a time: `select count(*) from drizzle.__drizzle_migrations;` ⇒ **53** · `select count(*) from chain_assets;` ⇒ 0 · `select count(*) from chain_events;` ⇒ 0 · `select count(*) from chain_watcher_cursor;` ⇒ 0. ✎ the first line, the last lines, the four counts.

**0.8** dry-runs — **after 0.10**, on the replayed database. Fresh T1 shell, nothing sourced (`env | grep CHAIN_` prints nothing); after each command run `echo $?` and paste the number. (An offline command's first line is `runtime      : vendored 8001000 (no node dialled)` — expected.)
1. ▶ `cargo run -q --bin chain-gateway -- interpret-once` ⇒ `cursor  : none — starts at the harvest's beginning` · `blocks 0..0 — 0 events: 0 applied, 0 raised, 0 deferred, 0 recorded only, 0 nothing to write, 0 matched nothing — settlements: none` · `cursor  : still none`, **exit 0** (no harvest yet, so no caught-up line — that arm is 2.6's). A `cursor  : block N` or any non-zero count → STOP (the replay did not happen).
2. ▶ `cargo run -q --bin chain-gateway -- sender-state 00000000-0000-0000-0000-000000000000` ⇒ `no chain job names settlement 00000000-0000-0000-0000-000000000000, so its tenant cannot be established — these commands act on a settlement that has been acted on`, exit 1.
3. ▶ `cargo run -q --bin chain-gateway -- decrypt-balance 00000000-0000-0000-0000-000000000000` ⇒ `no tokenize job for asset 00000000-0000-0000-0000-000000000000 — has it been tokenized?`, exit 1.
4. ▶ `cargo run -q --bin chain-gateway -- drain-once` ⇒ `nothing to drain : the queue is empty`, **exit 3** (the only bare drain of the sitting; the queue was proved empty by the replay). Then ▶ `cargo run -q --bin chain-gateway -- requeue-due` ⇒ `nothing due`, exit 0.
5. ▶ T2 first: `select count(*) from verdicts;` and `select count(*) from chain_jobs where kind = 'mediate';` — then T4: `npx tsx scripts/platform-reject.mts 00000000-0000-0000-0000-000000000000` and `npx tsx scripts/platform-affirm.mts 00000000-0000-0000-0000-000000000000` ⇒ each `no settlement 00000000-0000-0000-0000-000000000000`, exit 1, no runtime line — then the two counts again ⇒ unchanged.
6. ▶ `cargo run -q --features harness --bin chain-gateway -- mediator-reject 00000000-0000-0000-0000-000000000000 --force` ⇒ the same `no chain job names settlement …` refusal, exit 1; then `emit-signer-json` ⇒ still 165.
7. ▶ `cargo run -q --features harness --bin chain-gateway -- stranger-status sitting5a` and `… sitting5b` ⇒ as at 0.7.
✎ all seven, whole, with their exit codes.

**0.9** ▶ GitHub: *Settings → General → Pull Requests → Allow squash merging → Default commit message* ⇒ "Pull request title and description". ✎ verbatim.

**0.11** — with 0.10, 0.8 and 0.9 done. ▶ write to CC: **"The database is mine."** ✎ CC's reply verbatim, with the time. From here until I say the record is closed: no CC, no replay, no gate runs, no commits.

---

## Part 1 — The walkthrough (nonces 165–168; asset 38 expected)

**1.1** ▶ T4: `pnpm chain:walkthrough` ⇒ opening nonce 165; `✓ <act> was chain-silent — nonce held at 165, no chain rows written` before the burst. ✎ the output as it comes, with the clock time.

**1.2** follow its prompts. ⇒ `5 · the balance check — yours to perform`, then the export. Do nothing at any hosted UI. ✎ the step-5 line and the export's closing line (never the exported material).

**1.3** any assertion failure → STOP, paste it.

**1.4** ✎ domain asset uuid · code · on-chain id (expect **38**; another number is recorded, not a stop) · the four block numbers · nonces 165–168 · the runId (eight upper-case characters from `Walkthrough Holdings <runId> Ltd`).

**1.5** ▶ T2: `select asset_id from chain_assets where code = '<CODE FROM 1.4>';` then T1: `cargo run -q --bin chain-gateway -- decrypt-balance <asset_id-uuid>` ⇒ `balance 1000: CONFIRMED by the chain's committed account state` · `domain supply (asked for)     : 1000` · `chain totalSupply (reported)  : 1000` · `issuer counter (confirmed)    : 0` · `issuer balance (confirmed)    : 1000`. ✎ whole.

**1.6** ▶ T3, and leave it running for the whole sitting:
```
for i in $(seq 1 400); do cargo run -q --bin chain-gateway -- watch-once || break; done 2>&1 | tee -a watcher.log
```
⇒ `runtime      : 8001000` · `roster       : 10 of 10 present in metadata 8001000` · `cursor  : none — this is a cold start` · cycle lines `watcher: blocks A..B (N consumed) — harvested 0 (ours 0, external 0, undecided 0), foreign 0 dropped — … ms, … ms/block, … node reads, 0 time reads` until it reaches head. ✎ the two prologue lines and the first cycle line. Any `Error` line other than `watch: connect failed (attempt N of 5), retrying in Ns — …` → STOP. If the loop ever ends, start it again.

**1.6a** (optional) — a catch-up under `serve` after a long pause exists in the runbook under four conditions; not without me saying so.

➡ **Paste Part 1 notes.**

---

## Part 2 — The approve arc (nonces: provision 169 · settle 170 · affirm(sender) 171 · fifth act 172 · affirm(receiver) 173 · mediate 174 · `--force` 175 if consumed · claim 176 · counter update 177)

**2.1** ▶ T4: `pnpm dev`. Sign in as `walkthrough-<runId lowercased>@fiamora.test` (the code is in the dev server's console). ✎ the address you used.

**2.2** ▶ open the asset's issuance panel ⇒ "Settlements raised by others — None awaiting a verdict"; SETTLEMENTS "None. An accepted order raises one". ✎ capture.

**2.3** ▶ ruleset → offering (sized for both orders) → publish → invite (use **Copy link**) → accept → invest → order **Accepted**. ✎ order id + amount (**leg₁**). Then T2:
```sql
select id, kind, domain_ref, settlement_id, state, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
```
⇒ two rows, `queued`, `settlement_id` NULL: `provision_investor_account`, `settle`. Then T1, in this order:
```
cargo run -q --bin chain-gateway -- drain-once <provision job id>
cargo run -q --bin chain-gateway -- drain-once <settle job id>
```
⇒ provision: `submit register_accounts: nonce 169 — …` · `registered — included at block N, extrinsic 0x…` · `job done`. Settle: `chain_settlements <uuid> — order <uuid>` · `submit create_settlement: nonce 170 — …` · `ref 0x<64 hex>` · `create_settlement — included at block N, extrinsic 0x…` · `✓ settlement <id> pending — ref 0x…` · `job done`. ✎ both drains whole, with clock times.

**2.4** ▶ T1: `cargo run -q --bin chain-gateway -- sender-state <settlement id>` ⇒ `looked in  : chain_settlements — settlement <id>` · `provenance : derived by replay — not cached (1 recorded operation(s))` · `balance    : 1000` · `counter    : 0  (outstanding sends not yet claimed or reverted)` · `freshness  : CURRENT — …` → **R0 = (1000, 0)**. Investor page `http://localhost:3000/m/walkthrough-<runId lowercased>/invest` ⇒ **Settling** (✎ capture + the address bar's URL). Panel ⇒ the settlement line reads `pending` with no chain suffix (✎ capture).

**2.5** ▶ T3: the cycle covering the settle block ⇒ `harvested 1 (ours 1, …)`, `1 time reads`. ✎ the line. Then T2:
```sql
select block_number, event_index, kind, block_time from chain_events where settlement_ref = '<ref>' order by block_number, event_index;
```
⇒ one row, `ConfidentialAssets.SettlementCreated`, `block_time` not null. ✎.

**2.6** ▶ T1, the loop (this exact line, every time the sheet says "loop"):
```
( while true; do cargo run -q --bin chain-gateway -- interpret-once; rc=$?; case $rc in 0) continue;; 3) break;; *) echo "STOP: interpret-once exited $rc"; exit $rc;; esac; done )
```
⇒ a pass with `clock : block N (…)` and `blocks A..B — 1 events: 0 applied, 1 raised, 0 deferred, 0 recorded only, 0 nothing to write, 0 matched nothing — settlements: <settlement id>` · then `caught up : cursor at block N, nothing further harvested` and the loop ends. Then T2 (the queue query from 2.3) ⇒ exactly one row: `affirm`, `<settlement id>:sender`, `settlement_id` set, `queued`. ✎ the passes and the queue; write the affirm job id down.

**2.7** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <affirm(sender) job id>` ⇒ `▶ affirm job <id> (attempt 1)` · `submit sender_affirmation: nonce 171 — …` · events `AccountStateLeafInserted`, `SenderAffirmed` · `affirm: Sender affirmed leg 0 — included at block N, extrinsic 0x…` · `job done`. ✎ whole + clock. Then ▶ `cargo run -q --bin chain-gateway -- sender-state <that affirm JOB id>` ⇒ `looked in  : chain_jobs — job <id> names settlement <id>` · `provenance : cached (observed at block N)` · balance 1000 − leg₁ · counter 1 → **R1**. Then T2, in one go:
```sql
select tenant_id from chain_settlements where id = '<settlement id>';   -- copy the uuid
begin;
select set_config('app.tenant_id', '<that tenant uuid>', true);
select count(*) from chain_account_states;
rollback;
```
⇒ **1**. ✎ all of it.

**2.8** ▶ T3 ⇒ `ours 1`, `1 time reads` (✎ line). Loop ⇒ `1 events: 1 applied, 0 raised, … — settlements: <id>`. Queue ⇒ exactly one `affirm`, `<settlement id>:receiver`. ✎ + the job id. Investor page still **Settling**.

**2.9** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <affirm(receiver) job id>` ⇒ **two signatures**: `registering: account 0x… for asset 38 — register_account_assets has never been submitted for it` · `submit register_account_assets: nonce 172 — …` · `registered: 0x… for asset 38 — included at block B, extrinsic 0x…` · then `submit receiver_affirmation: nonce 173 — …` · events `AccountStateLeafInserted`, `ReceiverAffirmed` · `affirm: Receiver affirmed leg 0 — included at block N, extrinsic 0x…` · `job done`. ✎ whole + clock (both blocks, both extrinsics).

**2.10** ▶ T3 ⇒ `ours 1` for the affirm's block (the registration is not counted). Loop ⇒ `1 events: 1 applied …`. T2: `select count(*) from chain_jobs where state <> 'done';` ⇒ **0**. ✎.

**2.11** ▶ T4: `npx tsx scripts/platform-affirm.mts <settlement id>` ⇒ `── settlement-time verdict ────────` · `decision   : allowed` · `verdict    : <uuid>` · `mediate job: <uuid>` · `✓ SETTLE approved — verdict <uuid>, mediate job <uuid> queued.` Then T2:
```sql
select id, action, allowed, subject_id, ruleset_version, reasons from verdicts order by created_at desc limit 1;
select id, kind, domain_ref, settlement_id, state from chain_jobs where state <> 'done' order by created_at;
```
⇒ `SETTLE · true · subject set · ruleset_version set`; exactly one `mediate` with `settlement_id`. ✎ whole. Investor still **Settling**.

**2.12** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <mediate job id>` ⇒ `mediate: verdict <uuid> (…) linked to settlement <id>; affirming with accept=true` · `submit mediator_affirmation: nonce 174 — …` · events **`SettlementStatusUpdated` then `MediatorAffirmed`** · `mediator affirmation — included at block N, extrinsic 0x…` · `job done`. ✎ whole + the block's hash from Subscan.

**2.13** ▶ T3 ⇒ `ours 2`, `1 time reads` (✎). T2:
```sql
select block_number, event_index, kind, leg_id, payload, block_time from chain_events where settlement_ref = '<ref>' order by block_number, event_index;
```
⇒ the status payload's last byte `01`, its index below the mediator's. Loop ⇒ `status : 01 (0x01, base64 …) — settlement <id> at B:I` · `2 events: 1 applied, 1 raised, 0 deferred, 0 recorded only, 0 nothing to write, 0 matched nothing — settlements: <id>`. Queue ⇒ exactly two: `claim` and `counter_update` (✎ both ids). Only now:
```sql
select domain_state, settled_at, claimed_at from chain_settlements where id = '<settlement id>';
select leg_id, sender_status, receiver_status, mediator_status, claimed_at from chain_settlement_legs where settlement_id = '<settlement id>';
```
⇒ `pending`, NULL, NULL · leg `affirmed / affirmed / affirmed`. `sender-state <settlement id>` ⇒ **= R1**. Investor **Settling** (capture); panel `pending · chain: executed`, no mark (capture). ✎ all.

**2.14** ▶ `emit-signer-json` ⇒ 175. Then WITHOUT force: `cargo run -q --features harness --bin chain-gateway -- mediator-reject <settlement id>` ⇒ `record     : status : 01 (0x01, base64 …) — settlement <id> at B:I` · `REFUSING: settlement <id> is Executed on our record — a mediator reject after execution is refused by the pallet; pass --force to measure that refusal. This guard is OURS; what --force measures is the chain's.` (exit 1; nonce still 175). Then:
```
cargo run -q --features harness --bin chain-gateway -- mediator-reject <settlement id> --force
```
⇒ `force      : yes — our guard is bypassed; the pallet answers` · `submit mediator_affirmation: nonce 175 — …` · then **`THE PALLET'S ANSWER (see the two shapes above): <error>`** and `record     : unchanged — no verdict, no link, no evidence written`. (`THE PALLET ACCEPTED IT — …` → STOP.) Then `emit-signer-json` ⇒ 176 (consumed) or 175 (not) — **this decides every nonce after it**. T2: `select domain_state, verdict_id from chain_settlements where id = '<settlement id>';` ⇒ `pending`, the 2.11 verdict; `select count(*) from verdicts;` unchanged. ✎ everything verbatim.

**2.15** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <claim job id>` ⇒ `submit receiver_claim: nonce 176 — …` (175 if nothing was consumed) · events `AccountStateLeafInserted`, `ReceiverClaimed` · `claim: leg 0 claimed — included at block N, extrinsic 0x…` · `job done`. ✎ whole + clock. T3 ⇒ `ours 1` (✎); T2: the harvest query ⇒ the `ReceiverClaimed` row — **write its `block_time` down**. Loop ⇒ `1 events: 1 applied …`. Only now:
```sql
select domain_state, settled_at, claimed_at from chain_settlements where id = '<settlement id>';
select leg_id, sender_status, receiver_status, mediator_status, claimed_at from chain_settlement_legs where settlement_id = '<settlement id>';
select delta, block_number, event_index, observed_at, encode(account_public_key, 'hex') as account from chain_holdings_events where settlement_id = '<settlement id>' order by delta;
```
⇒ **`settled`**, `settled_at` = `claimed_at` = that block time · leg receiver `finalized`, `claimed_at` set · **two** holdings rows (`−leg₁`, `+leg₁`). Investor page **Settled** (✎ capture + clock); panel `settled · chain: executed`, no mark (✎ capture). `sender-state <settlement id>` ⇒ **= R1**.

**2.16** ✎ first write down `settled_at` and `claimed_at` to the microsecond. ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <counter_update job id>` ⇒ `submit sender_update_counter: nonce 177 — …` (or 176) · events `SettlementStatusUpdated`, `AccountStateLeafInserted`, `SenderCounterUpdated` · `counter_update: leg 0 finalized — included at block N, extrinsic 0x…` · `job done`. T3 ⇒ `ours 2` (✎). Loop ⇒ `status : 03 (0x03, base64 …) — settlement <id> at B:I` · `2 events: 1 applied, 0 raised, 0 deferred, 0 recorded only, 1 nothing to write, 0 matched nothing — settlements: <id>` (no `applied 0 rows …` line). Then:
```sql
select domain_state, settled_at, claimed_at from chain_settlements where id = '<settlement id>';
select leg_id, sender_status, receiver_status, mediator_status from chain_settlement_legs where settlement_id = '<settlement id>';
```
⇒ `settled`, both stamps **identical** to what you wrote down · leg `finalized / finalized / affirmed`. Investor **Settled**, unchanged (✎ capture); panel `settled · chain: finalized · cleared` (✎ capture). `sender-state <settlement id>` ⇒ balance 1000 − leg₁, counter **0** → **R4**. `decrypt-balance <domain-asset-uuid>` ⇒ still `balance 1000: CONFIRMED …`, counter 0 (a mint audit — record as printed).

**2.17** ▶ T2: `select count(*) from chain_jobs where state <> 'done';` ⇒ 0. Then
```sql
select count(*) filter (where h.chain_asset_id is distinct from cs.chain_asset_id) as misattributed, count(*) as total
  from chain_holdings_events h join chain_settlements cs on cs.id = h.settlement_id;
```
⇒ **0 / 2**. ✎.

➡ **Paste Part 2 notes** (every drain, every pass line, the five readings, the captures, 2.14's answer). Natural pause.

---

## Part 3 — The refusal arc, both sides affirmed (nonces: settle 178 · affirm(sender) 179 · affirm(receiver) 180 · mediate 181 · revert(sender) 182 · revert(receiver) 183 — each one lower if 2.14 consumed nothing)

**3.1** ▶ a second order by the same investor, a **different amount** (leg₂ ≠ leg₁), on the same offering if it holds both — otherwise a second offering under a **new name**. Accept. Queue ⇒ one `settle`. Drain by id ⇒ nonce 178; ✎ settlement id, FULL ref, block, extrinsic. `sender-state <settlement id>` ⇒ (1000 − leg₁, 0), `provenance : cached (observed at block …)` → **R0′**. Investor page ⇒ **Settling** for this order, **Settled** still for Part 2's (✎ capture).

**3.2** ▶ T3 `ours 1` → loop (`1 raised … settlements: <id>`) → queue: `affirm` `:sender` → drain (nonce 179) → `sender-state` ⇒ (1000 − leg₁ − leg₂, 1) → **R1′** → T3 `ours 1` → loop (`1 applied`) → queue: `affirm` `:receiver` → drain (nonce 180 — **one** signature, no `registering:` line; if one prints → STOP) → T3 `ours 1` → loop (`1 applied`) → leg `affirmed / affirmed / pending`, `select count(*) from chain_jobs where state <> 'done';` ⇒ 0. ✎ every line, id, block, extrinsic, clock.

**3.3** ▶ T4: `npx tsx scripts/platform-reject.mts <settlement id>` ⇒ `── platform rejection (TEST-HARNESS ACT) ────────` … `verdict    : <uuid>` · `mediate job: <uuid>` · `✓ recorded and raised. Drain it with (serve must be OFF):`. T2: `select id, action, allowed, subject_id, ruleset_version, reasons, context from verdicts order by created_at desc limit 1;` ⇒ `REFUSE_SETTLEMENT · false · NULL · NULL`, reasons `[GATE_HARNESS_PLATFORM_REJECTION]`. Queue ⇒ one `mediate` → drain ⇒ `mediate: verdict <uuid> (Rejected) linked to settlement <id>; affirming with accept=false` · `submit mediator_affirmation: nonce 181 — …` · events `SettlementStatusUpdated` then `MediatorRejected` · `mediator affirmation — included at …`. ✎ + Subscan hash. `sender-state` ⇒ **= R1′** (R2′).

**3.4** ▶ T3 ⇒ `ours 2` (✎). T2: the harvest query for this ref ⇒ five rows, the status byte `02`. Loop ⇒ `status : 02 (0x02, base64 …) — …` · `2 events: 2 applied, 0 raised, 0 deferred, 0 recorded only, 0 nothing to write, 0 matched nothing — settlements: <id>` · no "raises no revert" line. Only now:
```sql
select domain_state, rejected_at, reverted_at from chain_settlements where id = '<settlement id>';
select leg_id, sender_status, receiver_status, mediator_status, sender_reverted_at, receiver_reverted_at from chain_settlement_legs where settlement_id = '<settlement id>';
select id, kind, domain_ref, settlement_id, state from chain_jobs where state <> 'done' order by created_at;
```
⇒ `rejected`, `rejected_at` set, `reverted_at` NULL · leg `affirmed / affirmed / rejected`, both revert times NULL · **exactly two** `revert` jobs: `<id>:sender` and `<id>:receiver`. ✎; write both ids down, which is which.

**3.5** ▶ investor page ⇒ **Not completed** (✎ capture + clock); panel `rejected · chain: rejected`, no mark (✎ capture).

**3.6** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <revert :sender id>` ⇒ `revert: leg 0 Sender prover state resolved from Cache` · `submit sender_revert_affirmation: nonce 182 — …` · events `AccountStateLeafInserted`, `SenderAffirmationReverted` · `revert: leg 0 Sender reverted — included at block N, extrinsic 0x…`. ✎ + Subscan hash. `sender-state` ⇒ (1000 − leg₁, 0) → **R3′**. T3 `ours 1` → loop (`1 applied`) → the first two 3.4 queries ⇒ still `rejected`; leg sender `pending`, `sender_reverted_at` set, receiver still `affirmed`. Investor still **Not completed** (✎ capture).

**3.7** ▶ T1: `cargo run -q --bin chain-gateway -- drain-once <revert :receiver id>` ⇒ `revert: leg 0 Receiver prover state resolved from Cache` · `submit receiver_revert_affirmation: nonce 183 — …` · events `AccountStateLeafInserted`, `ReceiverAffirmationReverted`, no status event · `revert: leg 0 Receiver reverted — included at …`. ✎. `sender-state` ⇒ **= R3′**. T3 `ours 1` → loop (`1 applied`) → then:
```sql
select domain_state, rejected_at, reverted_at from chain_settlements where id = '<settlement id>';
select leg_id, sender_status, receiver_status, mediator_status, sender_reverted_at, receiver_reverted_at, claimed_at from chain_settlement_legs where settlement_id = '<settlement id>';
select id, kind, state from chain_jobs where state <> 'done';
```
⇒ **`reverted`**, `reverted_at` set, `rejected_at` unchanged · leg `pending / pending / rejected`, both revert times set · queue empty. Investor page **Returned** (✎ capture + clock); panel `reverted · chain: rejected` (✎ capture).

**3.8** ✎ the five pairs: R0′ → R1′ → R2′ → R3′ → R3″, both leg amounts.

➡ **Paste Part 3 notes.**

---

## Part 4 — Two strangers, R36's two dispositions (mediates 184 and 185; the strangers' extrinsics ride their own nonces)

**4.1** ▶ T1: `cargo run -q --features harness --bin chain-gateway -- stranger-raise sitting5a <on-chain-asset-id from 1.4> <tokens>` ⇒ `── the stranger raises (HARNESS, D3) ────────────` … `✓ THE CHAIN ACCEPTED IT — D3's answer is YES` · `ref       : 0x<64 hex>` · `extrinsic : 0x…` · `block     : N (0x…)` · `No chain_settlements row was written. …` (`✗ THE CHAIN REFUSED IT` → STOP). ✎ whole; the ref IN FULL. T3 ⇒ `external 1`, `undecided 0` (✎). Loop ⇒ `1 events: 0 applied, 0 raised, 0 deferred, 1 recorded only, 0 nothing to write, 0 matched nothing — settlements: none`. Then:
```sql
select id, origin, domain_state, ingest_disposition, verdict_id from chain_settlements where origin = 'external' order by created_at desc limit 1;
select id, kind, domain_ref, settlement_id, state, deferrals, absent_reads, next_attempt_at, last_error from chain_jobs where state <> 'done' order by created_at;
```
⇒ `external · pending · NULL · NULL` · the queue: **one** `ingest`, `deferrals 0`, `absent_reads 0`, nothing else. ✎; write the row id and the ingest id down.

**4.2** ▶ panel, before any drain ⇒ under *Settlements raised by others*: "Its legs have not been read back yet, so who is on them is not known." (✎ capture).

**4.3** ▶ three drains, each only after `next_attempt_at` has passed (a deferral sets it 30 s ahead):
```
cargo run -q --bin chain-gateway -- drain-once <ingest id>
```
after each:
```sql
select state, attempts, deferrals, absent_reads, next_attempt_at, last_error from chain_jobs where id = '<ingest id>';
select ingest_disposition from chain_settlements where id = '<external row id>';
```
⇒ drain 1: `waiting: leg 0's sender is not indexed by the chain — attempt 1 of 3; …` · `job deferred — waiting for a precondition` · row `queued · deferrals 1 · absent_reads 1`, disposition NULL. Drain 2: `attempt 2 of 3` · `deferrals 2 · absent_reads 2`. Drain 3: `ingest: leg 0's sender is not indexed by the chain after 3 answers from the chain — recording what it published` · `ingest: settlement <id> unindexed with 1 leg(s)` · `job done` · row `done` · disposition **`unindexed`**. (A `could not ask; the bound is not spent` line = the connection, not a count: paste it, wait, drain again.) Then:
```sql
select leg_id, amount, sender_key_kind, receiver_key_kind, sender_status, receiver_status, mediator_status from chain_settlement_legs where settlement_id = '<external row id>';
```
⇒ one leg, `encryption` / `encryption`, `pending / pending / pending`. ✎ all three drains and the rows. `done` on drain 1 or 2 → STOP.

**4.4** ▶ reload the panel ⇒ "A party is not indexed by the chain, and will not be. Recorded from what the chain published." with the stranger's side as *not one of ours* (✎ capture).

**4.5** ▶ open the panel in a second tab. Tab 1: **Refuse** ⇒ "Refusal recorded — awaiting the chain." Tab 2: Refuse again ⇒ "That refusal was already recorded. The chain service will sign it — nothing was recorded twice." (✎ yes/no). T2: `select id, action, allowed, subject_id, ruleset_version, reasons from verdicts where action = 'REFUSE_SETTLEMENT' order by created_at desc limit 1;` ⇒ `REFUSE_SETTLEMENT · false · NULL · NULL`, reasons `[UNKNOWN_COUNTERPARTY]`. Queue ⇒ one `mediate` → drain ⇒ `submit mediator_affirmation: nonce 184 — …` · events `SettlementStatusUpdated` then `MediatorRejected` · the byte **`03`** (✎ + Subscan hash). T3 ⇒ `ours 2` (✎). Loop ⇒ `status : 03 …` · `rejection at B:I raises no revert — no affirmed leg of this settlement is on a side we custody` · `2 events: 2 applied …`. T2: `select domain_state, rejected_at, reverted_at, ingest_disposition from chain_settlements where id = '<external row id>';` ⇒ `rejected`, set, NULL, still `unindexed`; queue empty. Panel ⇒ `rejected · chain: finalized · cleared` (✎ capture).

**4.6** ▶ `stranger-raise sitting5b <on-chain-asset-id> <tokens>` ⇒ as 4.1 (✎ FULL ref, block, hash, extrinsic). T3 ⇒ `external 1`. Loop ⇒ `1 recorded only … settlements: none`. Queue ⇒ one `ingest` — **DO NOT DRAIN IT** (✎ row id, ingest id). Panel ⇒ the legless sentence again. **Refuse** once ⇒ verdict `REFUSE_SETTLEMENT · false · NULL · NULL`, reasons `[LEGS_NOT_YET_INGESTED]`. Queue ⇒ the `ingest` **and** one `mediate` → drain the **mediate** ⇒ nonce 185, events `03` then `MediatorRejected` (✎ + hash). T3 `ours 2` → loop (`status : 03 …`, "raises no revert", `2 applied`) → `chain_settlements` ⇒ `rejected`, `rejected_at` set, disposition **NULL**; queue ⇒ the `ingest` alone. **Now** ▶ `cargo run -q --bin chain-gateway -- drain-once <ingest id>` **once** ⇒ no `waiting:` line · `ingest: settlement <id> cleared with 1 leg(s)` · `job done` · row `done · deferrals 0 · absent_reads 0` · disposition **`cleared`** · leg `encryption` / `encryption`. Panel ⇒ "Already closed on chain when it was read. Recorded from the harvest as history." beside `rejected · chain: finalized · cleared` (✎ capture). Any deferral here → STOP.

➡ **Paste Part 4 notes.**

---

## Part 5 — Read from `watcher.log` (nothing driven)

**5.1** ✎ the roster line from 1.6 (`roster       : 10 of 10 present in metadata 8001000`).
**5.2** ▶ `grep -n "connect failed" watcher.log` ⇒ the retry line(s) with their cycles, or nothing → write "not exercised — the unit test stands".
**5.3** ✎ one cycle's cost tail that harvested nothing and one that harvested something; plus your own arithmetic over ≥ 250 blocks between two cursor lines with no proof-bearing act in between: blocks ÷ seconds, and its inverse.
**5.4** ▶ `grep -o "[0-9]* time reads" watcher.log | awk '{s+=$1} END {print s}'` and T2 `select count(distinct block_number) from chain_events;` ⇒ equal.
**5.5** ✎ "not driven — `a_node_outage_never_spends_the_bound` stands".

➡ **Paste Part 5 notes.**

---

## Part 6 — The closing reads

**6.1** ▶ the 2.17 misattribution query ⇒ **0 / 2**.
**6.2** ▶
```sql
select kind, state, count(*) from chain_jobs group by 1, 2 order by 1, 2;
select kind, count(*) filter (where settlement_id is null) as unnamed, count(*) as total from chain_jobs group by 1 order by 1;
```
⇒ all `done`: tokenize 1 · provision_investor_account 1 · settle 2 · affirm 4 · mediate 4 · claim 1 · counter_update 1 · revert 2 · ingest 2 · `unnamed` 0 for every settlement-bearing kind.
**6.3** ▶ T1: `cargo run -q --bin chain-gateway -- interpret-once; echo "exit $?"` ⇒ `caught up : cursor at block N, nothing further harvested` · `exit 3`.
**6.4** ▶ T3: read the last cursor line (≥ 5b's mediate block), Ctrl-C the loop, `wc -l watcher.log`. ✎ both.
**6.5** ▶ `cargo run -q --bin chain-gateway -- emit-signer-json` ⇒ `"nonce":186` (185 if 2.14 consumed nothing).
**6.6** ✎ the runtime line of any command ⇒ 8001000, same as 0.4.
**6.7** ▶
```sql
select s.id, s.settled_at, s.claimed_at, e.block_number, e.block_time
  from chain_settlements s join chain_events e on e.settlement_ref = s.settlement_ref and e.kind = 'ConfidentialAssets.ReceiverClaimed'
 where s.id = '<Part 2 settlement id>';
select s.id, s.rejected_at, e.block_number, e.block_time
  from chain_settlements s join chain_events e on e.settlement_ref = s.settlement_ref and e.kind = 'ConfidentialAssets.MediatorRejected'
 where s.rejected_at is not null order by e.block_number;
select s.id, s.reverted_at, max(e.block_time) as last_revert_time
  from chain_settlements s join chain_events e on e.settlement_ref = s.settlement_ref and e.kind in ('ConfidentialAssets.SenderAffirmationReverted','ConfidentialAssets.ReceiverAffirmationReverted')
 where s.id = '<Part 3 settlement id>' group by 1, 2;
```
⇒ every written time equals its block's time; three `rejected_at` rows. ✎ whole.

➡ **Paste Part 6 notes.**

---

## Part 7 — Verdict

**7.1** I read the assembled record back to you; you check every value against the database while the seal still holds; nothing is confirmed until then.
**7.2** Clean ⇒ I say **"PR 9 accepted on `main`"** → CC posts the record on #124 from the file with its checksum (reads the comment back) → the post-merge chores. Not clean ⇒ findings, a fix charter, **PR 9b before 9a**. Then you write **"the database is yours"** and CC answers **"The database is mine."** — both pasted.
**7.3** ▶ sign out of both browser sessions; burn `sitting5a`, `sitting5b` and the exported observer material.

---

*Derived 10 Sep 2026 from runbook v4.0.2. Sixty-three numbered acts. The nonce plan assumes N = 165 and the `--force` reject consuming a nonce; 2.14 decides, and I re-cut the plan there if it does not.*
