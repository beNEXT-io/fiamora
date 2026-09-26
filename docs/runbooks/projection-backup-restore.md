# The projection's backup, restore and rebuild — the procedure (C46, C47; ADR-0018)

The projection — `chain_holdings_events` — is the register of holdings (ADR-0018): append-only, the sum over it is who holds what, and losing it loses that knowledge while the value sits safe but illegible on chain. Custody-grade durability is therefore the projection's duty, and C46 says how it is proven: **a backup, and a restore actually performed**, the restored projection's derived holdings compared to the pre-backup values. This page is that procedure — the one a person runs — and the rebuild behind it (1(c)): the projection re-derived from the harvest we already hold, which is C47 performed.

Every command below is one the house has run (Sitting Five's dumps, Sitting Seven's, PR 11's G0.3 rehearsal); the numbers in the examples are Sitting Seven's, read from `docs/gates/pr-10-sitting-7-record.md` and PR 11's G0 report. Nothing here writes to the live database except the migration a sitting runs at its Part 0.

## Roles — who runs what

| act | role | why |
|---|---|---|
| the backup (`pg_dump`) | **the owner, `fiamora`** — the instance superuser | RLS is bypassed, so the dump is complete; `fiamora_app` sees one tenant's rows under a context and none without, `fiamora_chain` sees the chain tables only — a dump by either would be a partial that reads as whole (ADR-0010's principle: the owner runs what must see everything, and no application code runs as it) |
| the restore (`pg_restore`) | **the owner** | the same reason; it creates schemas, tables, policies and grants as the dump holds them — the restore carries the posture (G0.3: grants `fiamora_app SELECT · fiamora_chain INSERT,SELECT` on the projection, twenty chain policies, intact) |
| the derived read (`holdings-read`) | **`fiamora_chain`**, through the four URLs | it reads under each tenant's context, as the service does — a print, never a write |
| the rebuild's two statements | **the owner**, on the restored copy only | `fiamora_chain` holds no DELETE on any chain table (C19, C21) and never will; the gateway carries no DELETE and must not grow one — the emptying is a person's act, here, and nowhere in the code |

## 1 · The backup

From the host, the database as it stands, custom format, named by sitting and date, then its size and sum on the record:

```sh
docker exec fiamora-postgres-1 pg_dump -U fiamora -Fc fiamora > ~/Documents/NewCoUK/fiamora-sitting<N>-<closed|sealed>-<yyyymmdd>.dump
ls -l ~/Documents/NewCoUK/fiamora-sitting<N>-<closed|sealed>-<yyyymmdd>.dump
shasum -a 256 ~/Documents/NewCoUK/fiamora-sitting<N>-<closed|sealed>-<yyyymmdd>.dump
```

The server is the container, reached over TCP — a local-socket `pg_dump` fails with `connection to server on socket "/tmp/.s.PGSQL.5432" failed` (Sitting Five's first attempt). The file begins `PGDMP`. Sitting Seven's: `fiamora-sitting7-closed-20260921.dump`, 169,994 B, sha256 `2d3c805dbb437264adac09a9a389bc22f2d4b2a4ff11def7b56d993a7a54acde` (record 7.2, the dump of 12:10 BST).

**Before the dump, the print it will be compared to** — the derived read on the live database, pasted whole (§3).

## 2 · The restore — into a named database that is not `fiamora`

A restore never targets the live database (rule 24; `db:replay` refuses a non-local target and `pnpm chain` refuses a database the shell did not name). The target is a scratch database in the same cluster — `fiamora_scratch` for a rehearsal, `fiamora_restore_<yyyymmdd>` at a sitting — which inherits the cluster's two runtime roles and their passwords.

```sh
# the sum, by name, before the file is touched
shasum -a 256 ~/Documents/NewCoUK/fiamora-sitting<N>-closed-<yyyymmdd>.dump

# the target, empty (a rehearsal reuses fiamora_scratch; a sitting creates its own)
docker exec fiamora-postgres-1 psql -U fiamora -d postgres -c 'create database fiamora_restore_<yyyymmdd>'
#   — or, on a scratch database that already exists:
docker exec fiamora-postgres-1 psql -U fiamora -d fiamora_scratch -c 'drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;'

# the restore, over stdin
docker exec -i fiamora-postgres-1 pg_restore -U fiamora -d <named database> < ~/Documents/NewCoUK/fiamora-sitting<N>-closed-<yyyymmdd>.dump
echo "pg_restore exit $?"
```

`pg_restore` takes no `--no-owner=<value>` (the option has no argument); with none of `--clean`, `--no-owner` or `--role` the objects are created as the dump holds them, owned by `fiamora`, their grants and policies with them. Read back at once: the migration ledger (`select count(*) from drizzle.__drizzle_migrations`), the census (`settlements · evidence · events · jobs_done · jobs_other`, the 0.4.3 statement), and `select count(*) as rows, count(block_time) as with_block_time from chain_holdings_events` — aliased, Studio keys two `count` columns alike (v5.0.1, amendment 1).

## 3 · The derived read, on both — equal line for line

The four URLs on the shell, pointed at the named database, and `CHAIN_GATE_DATABASE` naming it (`services/chain/README.md`, the scratch recipe); then, from `services/chain`:

```sh
./target/debug/chain-gateway holdings-read
```

One line per `(asset, account)`: the asset, the account and its custody label, `Σdelta`, the rows, the last `(block, index)` summed; for the asset's issuer the mint record and the holding it composes with the stream (`mint <supply> (mint_asset final at <block>) · holds <n>` — ruling 28: the mint is a record, not a row of the stream, so an issuer's `Σdelta` is the net delivered out); then the summary. On Sitting Seven's dump restored into `fiamora_scratch` (G0.3, 21 September):

```
── holdings, derived ─────────────────────────────
asset 38 (SY24S7D22F) · 0x89b0abbf…d31d (issuer 071d3e6d-065f-435c-aefe-fcb4b9ee0f78) · Σdelta −200 · 1 row · last 25806759:3 · mint 1000 (mint_asset final at 25803083) · holds 800
asset 38 (SY24S7D22F) · 0xde9c03aa…dc36 (investor 5a02ce19-e190-4797-87fe-f22a7d7cbdd2) · Σdelta +200 · 1 row · last 25806759:3
asset 39 (2NXMB23WRO) · 0x0ccbf530…fd0b (issuer a638b1ea-d950-4bcd-8f82-84f30b85c76f) · Σdelta −100 · 1 row · last 25909866:3 · mint 1000 (mint_asset final at 25897529) · holds 900
asset 39 (2NXMB23WRO) · 0xd2638e1c…ad2f (investor 2cf695c9-e06c-4bb1-a9c9-7b9695b1cf0d) · Σdelta +100 · 1 row · last 25909866:3
4 rows summed · 2 with block_time · sums by asset: 38 → 0, 39 → 0
```

**The acceptance (C46):** the print on the live database before the dump and the print on the restored database, pasted side by side, **equal line for line**. A difference is a finding, named line by line.

## 4 · The rebuild from the harvest — the restore that matters when the disk is gone

`chain_events` is the harvest: the chain's word, append-only, kept verbatim, and every transition the interpreter makes is idempotent by construction — leg statuses are assignments, timestamps `coalesce`, holdings rows carry the harvest's `(block_number, event_index)` under a unique index (0038) and are written `on conflict … do nothing`. So the projection is rebuildable from the harvest without a node. **On the restored copy, as the owner, and only there:**

```sql
delete from chain_holdings_events;
delete from chain_watcher_cursor where id = 'interpreter';
```

The second statement is how the interpreter's cursor is "set back to the first harvested block": the gateway cannot move it backwards (`advance` is `greatest()`, by design), and with no row the interpreter cold-starts at `min(block_number)` of `chain_events` — the harvest's own beginning. Then, with the four URLs on the shell:

```sh
./target/debug/chain-gateway interpret-once --until-caught-up
```

One process, the baby-steps table once, every pass line printed as the hand loop prints it, the epilogue once at the end, `passes  : N`, exit 3 (on the hand loop each pass is a process paying the table: hours, not minutes — F-11-r1-10). Then `holdings-read` again — **equal to §3's print** — then the same command once more **without** emptying: every claim block's line reads `holdings : 0 row(s) written, N refused (already present)` and the print is unchanged. That is C47 live: re-interpreting a block changes nothing.

Two words on what the walk prints: a pass with a claim in it prints `holdings : N row(s) written, M refused (already present)` under its pass line; a pass without one prints no such line. The seven-bucket pass line reads the same on a rebuild as on the first interpretation — a replayed claim's leg assignment still matches a row, so it counts as `applied` — which is why the `holdings :` line exists.

**A rebuild copies the harvest's clock and no more.** Each rebuilt row's `block_time` is the harvest row's at the same coordinates; where the harvest carries none, the rebuilt row carries none, and the `N with block_time` count says so (G1's walk on scratch: `6 rows summed · 4 with block_time` — the two unclocked rows were re-derived from a test fixture's unclocked harvest rows, which only a scratch database holds). A rebuild is faithful to the harvest it is given, residue included.

## 5 · Recovering a settlement the record lost — asset 36 (PR 11, item 6; R2)

Sitting Five's database was replayed under a checkpoint (`docs/gates/pr-9-sitting-5-record.md`, the 16a entry): asset 36's rows, the investor account, settlement `616752de-1288-41fe-8343-9dbef4171216` and the halted job went with it, while on chain the settlement stands **Pending with the sender's 400 encumbered** — created at nonce 145 (block 25777867/8), the sender (our issuer) affirmed at nonce 146 (block 25777977), the receiver never affirmed. The chain keeps state across upgrades (Polymesh, 21 Sep 2026), so the encumbrance is still there to release. The pallet allows the sender's revert of a Pending settlement, and that one act rejects and finalizes it in the same call — the 400 back, one nonce, no mediator, no receiver. The source is the pallet itself, read at the running runtime's tag (`PolymeshAssociation/Polymesh` `v8.1.2` = `d44a84c`, `pallets/confidential-assets/src/settlement.rs`, 21,441 bytes, byte-identical to `v8.1.1`'s — the architect's reading in Sitting Seven's record :235): `sender_revert_affirmation` (:390) admits `Rejected || Pending`; `party_finalizes(Sender)` (:403 → :230) takes the leg Affirmed → Finalized and the settlement's pending finalizations 1 → 0 (:183–193, the receiver never affirmed so never counted); `reject(0)` (:418 → :515) finds no pending finalization and calls `finalize()` (:532 → :554), which prunes the legs and sets `Finalized` (:593) — **one `SettlementStatusUpdated { Finalized }`, the `03`, and no `Rejected` event on this path** (the `02` is set only while a finalization is still pending, :525–527). The pinned dart crate's *test model* (`tests/common/mod.rs:1531`) refuses a sender revert unless Rejected — a mock, not the pallet. The tree holds no block of this shape: the sitting measures it. This section is that recovery, in the order the tree needs: **the keys proven, the rows planted, the history harvested, the state read, then the act.**

**What the record proves and what it cannot.** From the record (`:49–58`, the FC-2/FC-3 pastes) and the chain: the entity `Walkthrough Holdings 5AFF1677 Ltd` `c1f4c190-1db3-43db-9204-b534f9bb2f9a`; `chain_assets` `016933ea-8f91-4398-af23-46adb272b0db`, code `MGE5UWAYV2`, on-chain **36**, supply 1000, minted at nonce 143 in block **25777565**; the settlement `616752de-…`, reference `0x88ddc76c5b75e921823440242b670b29cb1eb3eb2aa3c792b7531d8b24743cff`, one leg of **400**, sender `0x412bc4c0b4e25350281ffc0f3035e58a643d5b47a1fc5ba570a8845c1c59088f`, the receiver the investor provisioned at nonce 144 for participation `45b4535d-518a-4bbe-9be6-34c7d42efdb1`; the `settle` job `a1793764-22c3-4dfc-a50b-43be46082802` (domain_ref the order `b295f985-88fb-4c48-9298-2b1e072b5251`) and the `affirm` job `7a01ab08-bdae-4220-97ff-e1d020244cb8` (`616752de-…:receiver`) that halted. It cannot prove the tenant, the order or the participation as rows — those uuids are in the record and nowhere on chain — so a **recovery tenancy** stands in for the tenant, the settlement is planted with **`origin = 'external'` and no order** as *the representable stand-in — "no order of ours survives", not "raised by a stranger"* (the CHECK `chain_settlements_origin_order_biconditional` leaves no other shape without a migration; a `recovered` origin is a register line for the closeout), and the receiver's key comes from the derivation, not a row.

**(0) The keys, proven offline before any act** (R2 (i)) — the label the record names derives the sender account the record holds, byte for byte, and the participation's label derives the receiver:

```sh
./target/debug/chain-gateway key-of issuer/c1f4c190-1db3-43db-9204-b534f9bb2f9a
#   account    : 0x412bc4c0b4e25350281ffc0f3035e58a643d5b47a1fc5ba570a8845c1c59088f   ← the record's sender
#   encryption : 0x5526830a94c4255f8c9d96ba5f639d763e2ef99ae834ee887b4dc9a47bc1e230   ← the record's issuer encryption key
./target/debug/chain-gateway key-of investor/45b4535d-518a-4bbe-9be6-34c7d42efdb1
#   account    : 0x1cdcda34b701f1557b96cb77a649d85691e4bc91bf2ab65fbf9fdd83ba03aa03   ← the receiver, derived (nonce 144's AccountRegistered)
```

**(1) The rows, planted by the owner** — every row with its source; the statements are this page's, never typed fresh at the sitting (R2 (ii)). Block hashes are read from the finalized chain by number (`chain_getBlockHash`); the mint's evidence row is what `mint-audit`, `evidence-sweep` and `sender-state`'s opening read (the supply is gated by it — `prover_state::opening_for`).

```sql
-- the recovery tenancy (a stand-in: the tenant's own uuid is not in the record)
insert into tenants (id, name, slug)
values ('a5537036-0000-4000-8000-000000000036', 'Recovery — asset 36', 'recovery-asset-36');
-- the legal entity WITH ITS RECORDED UUID, so the label derives the key (record :49; key-of above)
insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
values ('c1f4c190-1db3-43db-9204-b534f9bb2f9a', 'a5537036-0000-4000-8000-000000000036',
        'Walkthrough Holdings 5AFF1677 Ltd', 'company', 'GB', 'recovery-asset-36');
-- the domain asset (its uuid is not in the record — a fresh one; the name is the record's)
insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
values ('a5537036-0000-4000-8000-000000000001', 'a5537036-0000-4000-8000-000000000036',
        'c1f4c190-1db3-43db-9204-b534f9bb2f9a', 'Walkthrough Ordinaries 5AFF1677', 'equity_share', 1000);
-- chain_assets WITH ITS RECORDED UUID (record :49: 016933ea…, MGE5UWAYV2, asset 36, supply 1000)
insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, supply, burst_state, completed_at, chain_total_supply)
values ('016933ea-8f91-4398-af23-46adb272b0db', 'a5537036-0000-4000-8000-000000000036',
        'a5537036-0000-4000-8000-000000000001', 36, 'MGE5UWAYV2', 1000, 'complete', '2026-09-08T18:17:25Z', 1000);
-- the tokenize job WITH ITS RECORDED UUID (record :49: ace7cd74…), naming the entity (C21)
insert into chain_jobs (id, tenant_id, kind, domain_ref, state, params, attempts)
values ('ace7cd74-9d5b-4163-abd6-307b73808d5b', 'a5537036-0000-4000-8000-000000000036', 'tokenize',
        'a5537036-0000-4000-8000-000000000001', 'done',
        '{"legalEntityId": "c1f4c190-1db3-43db-9204-b534f9bb2f9a", "supply": 1000}'::jsonb, 1);
-- the mint's evidence at block 25777565 (record :50; the hash by number from the chain)
insert into chain_evidence (tenant_id, chain_asset_id, step, block_number, block_hash, events, observed_at)
values ('a5537036-0000-4000-8000-000000000036', '016933ea-8f91-4398-af23-46adb272b0db', 'mint_asset', 25777565,
        decode('7c8ffec970565ee11153ce7a305e69016b233deb42699df29325a2fd9d1d9608', 'hex'),
        'ConfidentialAssets(AssetMinted', '2026-09-08T18:17:25Z');
-- the issuer's custody row: the label, both public keys (key-of above)
insert into chain_issuer_accounts (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label, registered_at)
values ('a5537036-0000-4000-8000-000000000036', 'c1f4c190-1db3-43db-9204-b534f9bb2f9a',
        decode('412bc4c0b4e25350281ffc0f3035e58a643d5b47a1fc5ba570a8845c1c59088f', 'hex'),
        decode('5526830a94c4255f8c9d96ba5f639d763e2ef99ae834ee887b4dc9a47bc1e230', 'hex'),
        'issuer/c1f4c190-1db3-43db-9204-b534f9bb2f9a', '2026-09-08T18:16:42Z');
-- our seat on the asset: index 0, mediator and auditor (create_asset's shape); the encryption key is the platform tier-0 seat's (key-of platform/tier0-mediator-auditor)
insert into chain_asset_seats (tenant_id, chain_asset_id, seat_index, encryption_key, is_mediator, is_auditor, observed_at)
values ('a5537036-0000-4000-8000-000000000036', '016933ea-8f91-4398-af23-46adb272b0db', 0,
        decode('1415a9512066121dd4e112314708d2be2a5abdedab8c299cd9efc741fddab003', 'hex'), true, true, '2026-09-08T18:16:48Z');
-- THE SETTLEMENT, WITH ITS RECORDED UUID (R2 (i)): external and orderless — the representable stand-in
insert into chain_settlements (id, tenant_id, origin, order_id, settlement_ref, domain_state, chain_asset_id)
values ('616752de-1288-41fe-8343-9dbef4171216', 'a5537036-0000-4000-8000-000000000036', 'external', null,
        decode('88ddc76c5b75e921823440242b670b29cb1eb3eb2aa3c792b7531d8b24743cff', 'hex'), 'pending',
        '016933ea-8f91-4398-af23-46adb272b0db');
-- leg 0: the sender (record :52, FC-2.4), the receiver derived, 400, the sender affirmed at 25777977 (record :54, FC-3.1 DRAIN DONE)
insert into chain_settlement_legs (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount, sender_status)
values ('a5537036-0000-4000-8000-000000000036', '616752de-1288-41fe-8343-9dbef4171216', 0,
        decode('412bc4c0b4e25350281ffc0f3035e58a643d5b47a1fc5ba570a8845c1c59088f', 'hex'),
        decode('1cdcda34b701f1557b96cb77a649d85691e4bc91bf2ab65fbf9fdd83ba03aa03', 'hex'), 400, 'affirmed');
-- the two jobs the record holds, so the settlement has a tenant door (locate_settlement reads chain_jobs).
-- The record names two uuids for asset 36's one order (:50 the panel's fb562d9d…, :51 the drain paste's b295f985…);
-- the job's own paste is planted, and nothing reads domain_ref back (no FK; the idempotency key is (kind, domain_ref)).
insert into chain_jobs (id, tenant_id, kind, domain_ref, state, settlement_id, attempts)
values ('a1793764-22c3-4dfc-a50b-43be46082802', 'a5537036-0000-4000-8000-000000000036', 'settle',
        'b295f985-88fb-4c48-9298-2b1e072b5251', 'done', '616752de-1288-41fe-8343-9dbef4171216', 1),
       ('7a01ab08-bdae-4220-97ff-e1d020244cb8', 'a5537036-0000-4000-8000-000000000036', 'affirm',
        '616752de-1288-41fe-8343-9dbef4171216:receiver', 'failed', '616752de-1288-41fe-8343-9dbef4171216', 1);
```

`chain_total_supply` is planted too — `1000`, the chain's reported total supply, the value the burst's read-back holds on a live record: without it `mint-audit` reads "the chain's reported total supply: not recorded" and refuses to agree on two figures — as designed (F-S8-1, Sitting Eight 4.7).

**(2) The history, harvested below the cursor** — tier 1 matches the planted reference, tier 2's catalogue holds asset 36 (that is why the rows come first: F-11-G3-2), the cursor's `last_finalized_block` untouched by construction:

```sh
./target/debug/chain-gateway harvest-range 25777867 25777977    # 111 blocks; ~1 min at the hand cadence
#   watcher: blocks 25777867..25777977 (111 consumed) — harvested 2 (ours 2, …)   ← SettlementCreated, SenderAffirmed
```

**(3) The state, read** — the prover state by replay: the mint's opening (the planted record), the harvested affirmation; verified against the chain's leaves and nullifiers:

```sh
./target/debug/chain-gateway sender-state 616752de-1288-41fe-8343-9dbef4171216
#   balance 600 · counter 1 · CURRENT                                            ← READING 1 of Sitting Five, rebuilt
```

**On scratch, this is the rehearsal (R2 (iii)) — run twice on 22 September 2026**, each time from Sitting Seven's dump (169,994 bytes, `2d3c805d…acde`) restored into `fiamora_scratch` and migrated to ledger 56 (cursors interpreter 25952339, watcher 25952376), the eleven statements above — twelve rows — applied verbatim as the owner (`BEGIN`, ten `INSERT 0 1`, one `INSERT 0 2`, `COMMIT`; the first draft of this sentence said twelve statements, and the G3 review counted), then the two commands under the debug binary, the chain read at the finalized head, the writes to scratch alone. The first run (12:46–12:57 UTC) read the same figures as the second; its cost line printed `connect 0 ms, prologue 0 ms` for a connect that had timed out once at 20 s and retried — figures never taken — and the G3 review caught it, so the second run (14:29–14:33 UTC, the gate's replay having emptied scratch in between) is the one pasted. On both, the prologue's runtime read timed out (`runtime : unreadable — no response … within 20s; the command decides what an unreachable node means`) and the command's own dial retried and connected — a slow node is a retry, not a halt; the window's executing spec is read once the dial lands (the boundary plan: a proven prior spec decodes under the vendored 8001020, an unproven one halts before the first block), and `sender-state`'s `preflight ok — vendored 8001020 matches the chain` is the pair checked on the connect the prologue could not make:

```
watcher: blocks 25777867..25777977 (111 consumed) — harvested 2 (ours 2, external 0, undecided 0), foreign 0 dropped — 58269 ms, 524 ms/block, 228 node reads, 2 time reads, tier2 0 ms (0 legs tried, 0 skipped foreign asset, 0 live reads, bound 10 s), connect 7623 ms, prologue 47763 ms
cursor  : block 25952376 (after — untouched by construction)
```

`prologue 47763 ms` is the 20 s runtime read that got no answer plus the 27.7 s baby-steps table, both paid before the window; `connect 7623 ms` spans the retries. `chain_events` then holds the two rows for the reference: `25777867:2 ConfidentialAssets.SettlementCreated`, `25777977:3 ConfidentialAssets.SenderAffirmed`. And the read:

```
replica: 138 leaves, root at block 25970096 · read at finalized #25970110 0x2e44b584…
provenance : derived by replay — not cached (2 recorded operation(s))
balance    : 600
counter    : 1  (outstanding sends not yet claimed or reverted)
pending    : none — the committed state is the whole story
freshness  : CURRENT — this state is the chain's, checked just now
```

(600, 1): Reading 1 of Sitting Five, rebuilt from the planted rows and the harvest with no cache to lean on — the page's statements are proven against the chain, not read off the record. **At the sitting** the same statements run on `fiamora`, then:

**(4) The act, by hand, one nonce** — refused unless the chain reads Pending at the finalized head and the sender's leg Affirmed:

```sh
./target/debug/chain-gateway sender-withdraw 616752de-1288-41fe-8343-9dbef4171216    # the plan's nonce 212 (Sitting Eight's runbook, 205–213); the sitting's emit-signer-json decides
```

**(5) The ending, folded** — the live watcher harvests `SenderAffirmationReverted` and the `03`; the interpreter's `Reverted` arm writes `sender_reverted_at`, its `03` arm promotes `pending → reverted` (the residual case). **(6) Read back:** `sender-state` → **balance 1000 · counter 0** — the 400 released. Whether the chain emits the `03` after a sender's revert of a Pending settlement is the sitting's measurement (the pallet's text says it does; the tree holds no such block yet).

**Cut line (ruled):** if the rebuild slips, `sender-withdraw` with the operations on its command line and no planted rows beyond the custody label — the read found the tenant door and the leg's amount still need rows, so the cut would take reference, asset and amount from the command line too; the rebuild's design goes to the closeout with the deploy slice's operations page as vehicle.

## 6 · What this page does not do

It does not restore over `fiamora` (never — rule 24; a dump is the insurance, restored on a ruling into a named database). It does not backfill: a holdings row without a clock takes it from the harvest by migration 0055, once, at migrator privilege, and refuses rather than guesses. It does not recover a settlement whose keys the record does not name — §5's first step is the proof that they derive.
