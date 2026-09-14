# Sitting Five, session 2 (the continuation) — driver's edition v4.0.4-D, Part 0′ and the boundary harvest

The architect, 12 September 2026, ~10:30 BST. This is the first half of the continuation's driver: Part 0′ (the sealed database carried forward to migration 0053 and read back; the first measurement on 8001010) and 1.6′ (the boundary harvest, which takes hours and should be running while Parts 3–7's edition is written). Parts 3–7 follow in the second half; they are runbook v4.0.3's Parts 3–7 with the amendments listed at the end of this file. The rules of the sitting are unchanged: one step per message; you run it, you paste the whole output with the clock time; I say **✓ next** or **STOP**; nothing piped, nothing truncated; every drain by job id; `serve` stays off; never paste `.env` contents, seeds or keys.

**The code under test is `feat/spec-0004-pr9b-runtime-boundary` at d141212** (E1 + E2, both audited and accepted; PR #125 Ready for review, not merged). **The database is the sealed `fiamora`** — asset 38, S1 settled and cleared, the sender at (800, 0), the strangers `sitting5a`/`sitting5b` onboarded and unregistered — carried forward by ONE migration (0053, three nullable columns on `chain_service_status`), never a replay. The insurance is the dump of 22:23 BST 11 Sep (150,344 B, `c9502f1d…05f2`); it is restored only on my ruling.

**Terminals.** T1 = `~/Development/fiamora/services/chain` (gateway commands, nothing sourced) · T2 = Drizzle Studio on `fiamora` (the owner role; one statement at a time; results do not refresh themselves — re-run before pasting; **restart it after 0.5′**) · T3 = `services/chain`, the watcher loop (1.6′) · T4 = `~/Development/fiamora` (the migration; then `pnpm dev` at 0.7′) · **T5 = `caffeinate -i`, started before 1.6′ and left running until the sitting closes** — the laptop must not sleep under the harvest again.

**Expected nonces from here (N = 165, as measured; 2.14's `--force` consumed 175):** the first read **178**; Part 3: settle 178 · affirm(sender) 179 · affirm(receiver) 180 · mediate 181 · revert(sender) 182 · revert(receiver) 183; Part 4: mediate 184 · mediate 185; 6.5 reads **186**. Every figure is checked, not assumed.

**Shell hygiene, the first thing in every terminal you open today** (T1, T3, T4): `env | grep -c -E 'DATABASE_URL|CHAIN_'` ⇒ **0**. CC's gate shells carried the four scratch URLs; yours must carry nothing. A count other than 0 → STOP (close the terminal, open a fresh one, run it again).

---

## Part 0′ — the tip, the migration, the state, the first measurement

**0.1′ The tip.** ▶ T4:
```
git status --porcelain; echo "porcelain end"; git branch --show-current; git rev-parse --short HEAD; git rev-parse --short origin/feat/spec-0004-pr9b-runtime-boundary; git rev-parse --short main
```
⇒ nothing before `porcelain end` · `feat/spec-0004-pr9b-runtime-boundary` · `d141212` · `d141212` · `c372aa1`. ✎ whole, with the clock. (A dirty tree or a different tip → STOP.)

**0.2′ CI and the PR.** ▶ T4: `gh run view 34682137712 --repo beNEXT-io/fiamora` ⇒ both jobs `✓` (`chain-gateway`, `build-test`) on `d141212`. Then `gh pr view 125 --repo beNEXT-io/fiamora --json isDraft,state,mergedAt,headRefOid,title` ⇒ `"isDraft": false` · `"state": "OPEN"` · `"mergedAt": null` · `"headRefOid": "d141212…"`. ✎ both outputs whole. (`isDraft: true` = Ready not yet pressed — press it, then re-run; `mergedAt` anything but `null` → STOP.)

**0.3′ The database before the migration** — ▶ T2, one statement at a time; ✎ each result:
1. `select count(*) from drizzle.__drizzle_migrations;` ⇒ **53**
2. `select id, last_finalized_block, updated_at from chain_watcher_cursor order by id;` ⇒ `interpreter · 25815201` · `watcher · 25815201` (updated 2026-09-11 ~11:14:56+00 for the watcher)
3. `select on_chain_asset_id, code, supply, burst_state, completed_at from chain_assets;` ⇒ one row: `38 · SY24S7D22F · 1000 · complete · 2026-09-10 14:21:01+00`
4. `select id, domain_state, settled_at, claimed_at, rejected_at, reverted_at, ingest_disposition from chain_settlements;` ⇒ one row: `fd7896d4-… · settled · 2026-09-10 20:40:18+00 · 2026-09-10 20:40:18+00 · null · null · null`
5. `select kind, state, count(*) from chain_jobs group by 1, 2 order by 1, 2;` ⇒ eight rows all `done`, one per job kind driven (tokenize 1, provision_investor_account 1, settle 1, affirm 2, mediate 1, claim 1, counter_update 1), no `queued`, no `failed`
6. `select instance, runtime_spec_version, dart_rev, heartbeat_at from chain_service_status order by instance;` ⇒ the rows the sitting left — expect `gateway-once` with `8001000` (written by 2.16's drain) and no `gateway` row (`serve` never ran). Record whatever is there; this is the "before" of item 4.
7. `select count(*) from chain_events;` and `select count(*) from chain_account_states;` ⇒ record both (the event rows the sitting harvested; the sender's one cache row).
Any value that is not the sitting's → STOP (the seal is in question; the dump decides).

**0.4′ Studio off, then the migration.** Stop Studio (T2, Ctrl-C) — it holds the schema. ▶ T4 (from `~/Development/fiamora`; `apps/web/.env` supplies the owner URL, exactly as the README's setup line runs it):
```
pnpm db:migrate; echo "exit $?"
```
⇒ drizzle-kit's own lines, ending `[✓] migrations applied successfully!` (or its equivalent — record whatever it prints) · `exit 0`. ✎ whole. Any error naming a URL, a role or a missing variable → STOP and paste it; do not retry with anything sourced.

**0.5′ The migration, read back.** Restart Studio (▶ T2: `pnpm db:studio` from the repo root, reload the page), then:
1. `select count(*) from drizzle.__drizzle_migrations;` ⇒ **54**
2. `select id, created_at from drizzle.__drizzle_migrations order by id desc limit 1;` ⇒ `54 · 1789163653650` (the journal's `when` for `0053_the_pair_carries_its_own_clock`; the ledger stores a hash and that clock, not the name)
3. `select column_name, data_type from information_schema.columns where table_name = 'chain_service_status' and column_name in ('vendored_spec_version','version_pair_at','version_pair_by') order by 1;` ⇒ exactly three rows: `vendored_spec_version · bigint` · `version_pair_at · timestamp with time zone` · `version_pair_by · text`
4. `select count(*) from chain_settlements;` ⇒ 1 · `select count(*) from chain_events;` ⇒ the 0.3′ figure (unchanged — the migration touched one table's shape and no row)
✎ all four.

**0.6′ The first measurement on the far side.** ▶ T1 (the first `cargo run` on the new tip compiles it — minutes; that is the build, not a hang):
```
cargo run -q --bin chain-gateway -- emit-signer-json; echo "exit $?"
```
⇒ on stderr **`runtime      : 8001010`** · **`roster       : 10 of 10 present in metadata 8001010`** · on stdout one JSON line `{"network":"polymesh-testnet","address":"5CtwY146CPvK3pGhZ2KawZ24DcPJiF1tXyuB4KBExKTKmvs2","nonce":178,"free_balance":"…"}` · `exit 0`. ✎ whole. (`unreadable` = the connection: run it again. A third prologue line `version pair : not recorded — …` → STOP and paste. A `REFUSING:` line → STOP: the chain has moved again.) **178 is the expected nonce; record whatever it says** — this read is P29 on 8001010 and the first thing the tree has said to the chain since the boundary.

**0.6a′ The pair, written.** ▶ T2: `select instance, runtime_spec_version, vendored_spec_version, dart_rev, version_pair_by, version_pair_at, heartbeat_at from chain_service_status order by instance;` ⇒ a **`gateway`** row now exists: `8001010 · 8001010 · bbfb31e3… · emit-signer-json · <just now> · 1970-01-01 00:00:00+00` (the epoch pulse — a hand command never fakes a worker); the `gateway-once` row unchanged. ✎ whole. (item 4's write, measured.)

**0.7′ The panel.** ▶ T4: `pnpm dev` (port 3000; the tree rebuilds `.next`). Sign in as `walkthrough-dcbd88ab@fiamora.test` (the code is in the dev server's console); open the issuance page (`/signed-in/issuance`). ⇒ the **Version pair** line reads **`spec 8001010 · vendored 8001010 · dart bbfb31e3 — by emit-signer-json at 2026-09-12T…Z`** (no `MISMATCH:`), and the worker's pulse line reads as stale/not alive (the epoch) — not as a live worker. ✎ the page as PDF (**Fiamoras515**) and the line typed out. (`Version pair not recorded` → STOP: the read still filters, or the write did not land.) **Stop `pnpm dev` after the capture** (T4, Ctrl-C); it is started again at 3.1.

**0.8′ The instruments on this database, three dry-runs** (T1; each with its exit code):
1. ▶ `cargo run -q --bin chain-gateway -- drain-once; echo "exit $?"` ⇒ the two prologue lines (8001010) · `nothing to drain : the queue is empty` · `exit 3`
2. ▶ `cargo run -q --bin chain-gateway -- requeue-due; echo "exit $?"` ⇒ `runtime      : vendored 8001010 (no node dialled)` · `roster …` · `nothing due` (as v4.0.3's 0.8 read it) · `exit 0`
3. ▶ `cargo run -q --bin chain-gateway -- interpret-once; echo "exit $?"` ⇒ `runtime      : vendored 8001010 (no node dialled)` · `roster …` · `caught up : cursor at block 25815201, nothing further harvested` · `exit 3`
✎ all three whole. A `drain-once` that finds a job → STOP (the queue was empty at 2.17; something wrote to the sealed database).

➡ **Paste Part 0′ notes.** I record; then 1.6′.

---

## 1.6′ — The boundary harvest (the continuation's first acceptance)

**Before the loop:** ▶ T5: `caffeinate -i` (leave it). ▶ T3: `env | grep -c -E 'DATABASE_URL|CHAIN_'` ⇒ 0.

**1.6′** ▶ T3, and leave it running (the same loop as 1.6, appending to the same log):
```
for i in $(seq 1 400); do cargo run -q --bin chain-gateway -- watch-once || break; done 2>&1 | tee -a watcher.log
```
⇒ the prologue **`runtime      : 8001010`** · **`roster       : 10 of 10 present in metadata 8001010`** · **`cursor  : block 25815201`** (not a cold start — the cursor is in the database) · then cycle lines of the new shape:
`watcher: blocks 25815202..25815451 (250 consumed) — harvested 0 (ours 0, external 0, undecided 0), foreign 0 dropped — <ms> ms, <ms> ms/block, <n> node reads, 0 time reads, connect <ms> ms, prologue <ms> ms`
— `node reads` now includes the window's two runtime reads and their two hash lookups; `connect` and `prologue` are 5(f)'s measurement (the prologue figure is the runtime read's dial, up to 20 s on a timeout).

**The crossing.** The cycle whose window holds 25816587/25816588 prints, **before its own cycle line**, exactly:
**`runtime boundary: 25816588 executed under 8001010; 25816587 and before under 8001000 — a proven-compatible prior spec, decoding with vendored 8001010`**
That line, once, is item 3's live acceptance. ✎ the prologue lines, the first cycle line, **the crossing line with the cycle line under it**, and the first cycle at head.

**What the gap should read.** Every cycle up to head `harvested 0` and `undecided 0` — nothing of ours happened after 25815201. **If any cycle reports `external N` with N > 0** (someone else's DART settlement on testnet inside the gap), do not stop the loop — but STOP the sitting's next step and paste those cycle lines: I rule on the rows before Part 3, because Part 3 and Part 4 count the queue. **`HALTED: …` (either text) → STOP, paste whole** — the loop ends itself on it. `watch: connect failed (attempt N of 5), retrying in Ns — …` is the retry: recorded, continued through; five in a row end the loop — start it again, it resumes from its cursor.

**How long.** The gap is 25815202 → head: the cursor stopped at 12:14 BST on the 11th, and testnet makes about 600 blocks an hour, so ~14,000 blocks by midday today and 600 more each hour; at the measured 0.4–0.65 s a block that is 1.5–2.5 hours, plus the prologue's dial per cycle. Leave it; read T3 now and then; paste the crossing when you see it. The 400-cycle budget covers it (≈ 56 windows of 250 to catch up, then 1–3 blocks a cycle at head).

**1.7′ The interpreter walks the gap** — only after T3 reports cycles of 1–3 blocks (at head). ▶ T1:
```
( while true; do cargo run -q --bin chain-gateway -- interpret-once; rc=$?; case $rc in 0) continue;; 3) break;; *) echo "STOP: interpret-once exited $rc"; exit $rc;; esac; done )
```
⇒ passes of `blocks A..B — 0 events: …` (250 blocks a pass; `0 events` throughout the gap unless externals were harvested — then `N recorded only` on the passes that hold them, which is what I rule on), ending `caught up : cursor at block <head>, nothing further harvested`. ✎ the first pass line, any pass whose events are not 0, and the caught-up line. Then ▶ T2: `select id, last_finalized_block from chain_watcher_cursor order by id;` ⇒ both at head (within a cycle of each other). ✎.

➡ **Paste 1.6′/1.7′ notes.** Then Part 3, from the second half of this edition.

---

## The amendments Parts 3–7 carry (v4.0.4, applied in the second half — for your reading now)

- 2.4's investor-page URL rule: the marketplace's slug as typed at 2.3 (`http://localhost:3000/m/walkthough79288055/invest`), never `walkthrough-<runid>`.
- The watcher's cycle line ends `…, connect <ms> ms, prologue <ms> ms` (5(f)); `node reads` carries the runtime reads.
- The panel's `Version pair` line reads `spec · vendored · dart — by <command> at <time>` after any hand command; `MISMATCH:` is a STOP.
- The status line renders the payload's final base64 group on both the interpreter and the harness (`…4AE=` / `…4AI=` / `…4AM=` for S1; S2's tails are S2's).
- 6.3's exit instrument is the single-command form (`interpret-once; echo "exit $?"` ⇒ 3), never the loop's subshell.
- 6.6: a changed spec under the sitting is a STOP on that tip, not a deviation — the spec check precedes the roster.
- 2.8's `replica:` line prints after `job done`; a drain that dies on the connection is rule 19 (read the row → read the nonce → wait out `next_attempt_at` → `requeue-due` → drain by id); a deferred job is already `queued`; a failed read is re-read.
- P29 is the version refusal; P30 is the retry.
- Studio results do not refresh themselves — re-run before pasting.
- The loop budget is 400 cycles; a restarted loop resumes from its cursor.
