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

## 5 · What this page does not do

It does not restore over `fiamora` (never — rule 24; a dump is the insurance, restored on a ruling into a named database). It does not backfill: a holdings row without a clock takes it from the harvest by migration 0055, once, at migrator privilege, and refuses rather than guesses. It does not recover a settlement the record lost — that is item 6's section, written with the recovery it performs.
