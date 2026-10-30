# The brief — chain chore 3: the halt on the desk, and the console louder (30 October 2026, 16:0x GMT)

**For the founder · from the architect · SPEC-0005 · Milestone 3 · written from the tree at `main` `3f866506ca424373dc09962e4d394aec3b4750f1` (chain chore 2 merged at 15:43) on your clone, and from your ruling of 16:0x this afternoon — *a very light touch, simple to implement way to know that something's happened with the serve process via the UI rather than having to interpret from the console … it would be good to make the console messages a little bit more obvious if there is a problem* · the founder's hour, then one order (decision 52)**

## 1 · The gap, in one paragraph

This morning the testnet's runtime moved under your running `serve`; the watcher halted after block 26,495,435 as it was built to, printed one banner and a retry line every so often, and the desk said nothing: the *On chain* card's head stayed grey because the pulse it reads was fresh, and the Audit tab's cursor stood still without saying so. The gateway did its job and the desk did not pass it on. Everything the card and the evidence page know about the service comes from **one row** — `chain_service_status`, instance `gateway`, rewritten by `serve` every cycle (`reconcile.rs` 237–263: the runtime, the dart rev, the replica's block, root-match, root ages; the pulse every 5 s by `record_heartbeat`, 328–337; the version pair at boot, 284–316) — and the desk reads it in one place, `observation()` (`seam.ts` 1504–1560), into `ServiceObservation` (`views.ts` 148–175), and turns it into sentences in one place, `onChainFindings` (`words.ts` 1819–1837: jobs failing, *no pulse for n min — is chain-gateway serve running?* past 120 s, a root that does not match, a root past its window). **The halt is the one thing `serve` knows about itself that it never writes to that row.** So the chore is three small pieces along one existing path, plus the console.

## 2 · What the chore does

**A · `serve` records the halt** — three nullable columns on `chain_service_status`: `watch_halted_at timestamptz`, `watch_halt_block bigint`, `watch_halt_text text`. Written at the moment the banner prints (`chain.rs` 2300–2305, where `watch_halt.halted(now)` first returns true) with the halt's clock, the cursor's block and `halt_line`'s own sentence (`watcher.rs` 1112–1118); **nulled** when the watch resumes (2274–2280) and by every full report while the watch is not halted (`record_status`), so the invariant is plain: *the three are non-null exactly while a running `serve` knows its watcher to be halted.* A `serve` that is not running leaves them as they were — which is right, because then the pulse is the first finding and says so. Migration **0062**, run by you on your database with `pnpm db:migrate` from the repo root before the walk; the Builder's gate replays `fiamora_scratch` as always. No new table, no new policy: the app already reads this row.

**B · The desk reads it.** `ServiceObservation` gains the three fields; `onChainFindings` gains one finding, after the pulse's: **`the watcher halted ⟨age⟩ ago at block N — chain-derived state is stale; the fix is the gateway's README (vendor-metadata)`**, amber, from the same row the pulse comes from. That one sentence then appears everywhere the findings already appear, with no new plumbing: the *On chain* card's head on every asset's Overview (`onChainAside`), the in-flight aside, and — new, the thing you asked for — **the Desk**. The Desk page (`desk/page.tsx`) gets one amber line between its heading and *Awaiting you*, for the operator's owner or an admin only (`holdsOperator`): **`The chain gateway needs a person — ⟨the findings, joined by ·⟩`**, read by `serviceHealth(tenantId)` once per render — the read the card already makes — and rendered only when there is a finding; silent otherwise, as rule 7 of §2a requires. It is not a card and not a form; it is a sentence in the place every operator lands. For a mediator or an auditor the Desk stays as it is — their card already goes amber on their asset's Overview. The evidence page's *Keys, seats and service health* card gets a **`watcher`** row: `halted at block N since ⟨ISO clock⟩ — ⟨halt text⟩`, or `running`. The Audit tab's Cap table head, `at block N — the cursor`, adds `· the watcher halted ⟨age⟩ ago` in amber while halted, so the cursor's stillness says why.

**C · The console louder.** The banner stays once (R-8's reason holds: a halt that floods the log is a halt nobody reads), but while the watch is halted **every periodic line `serve` prints carries the state in front** — `HALTED 2 h 13 min · replica: 180 leaves, root at block …` — so a glance at any line says it, and the banner is **repeated once an hour** with the fix. The `watch halted n min ago — trying again` and `the watch resumed` lines stay as they are. Nothing about *what* the watcher does changes; only what it says.

## 3 · What rides along, and what does not

Three small register items ride, because each is a few lines beside code this chore already opens, and each has waited since October's first week; two larger ones do not.

- **R-23** (9 Oct): a `chain_jobs` row left `running` by a dead process has no reclaim at `serve`'s start. **In:** at start, before the first lap, every `running` row of this instance's is returned to `queued` with its attempt noted — one statement, one line printed per row, one test. A dead process's row is the only way a row is `running` when `serve` starts, since one `serve` runs.
- **R-45** (28 Oct): `setExceptionStatus` refuses only `no-such-exception` and `already`, not an act the status does not admit; the page's gate is the only guard. **In:** the platform reads `ACTS_BY_STATUS` — the one list the table and the pages already read — and refuses with a key of its own, `not-admitted`; the page's words for it already exist as the gate's sentence.
- **R-42** (28 Oct): *complete the decision* on a lost event writes the event and answers `nothing-owed`, silent about what it did. **In:** `completeDecision`'s result carries the event it wrote, and `ACT_MESSAGES` gains `completed-event` — *the decision's ⟨event⟩ was recorded*.
- **The bracketed event names** (your eye, chain chore 1): the evidence page's burst lines read `Balances(Withdraw, ConfidentialAssets(AccountRegistered, …` because `event_names` (`finality.rs` 266–280) takes the first token of each record's debug text up to a comma or a space — `Balances(Withdraw` with its bracket never closed. **In:** the name becomes `Balances.Withdraw` for every new row; the rows already recorded keep their text, because evidence is what was written, and the page shows both forms as they are.
- **R-14 and R-16 — out, to chain chore 4.** `settle_verdict` refusing `rejected` before a birth, and `mediation_due` yielding to a person's decision or hold, change what the interpreter does with the fixture's cases; each needs its own decoys and a walk of its own. They moved to this chore's vehicle cell today; the order moves them on to chain chore 4 in the same breath, with a line in the version note. R-39 stays where it is (the Tokenize window, one lap wide).

## 4 · What it does not touch

The mediation, settlement and audit pages beyond the one Audit head aside; the attestation file; the gateway's drain, interpreter and watcher logic (only what `serve` writes and prints); the proof server, frozen; your `.env`, `watcher.log` and `services/chain/.local/`; the sandbox trial; email, push or any channel beyond the UI — **later**, your word.

## 5 · The Builder and Rust — the one new rule this chore needs

Chain chore 2 was built without the Builder running `cargo` because the only Rust was one constant and a comment, and CI proved it. This chore writes Rust the Builder must test as it goes — the halt record, the start-of-serve reclaim, the console lines, the event names — and a ten-to-twenty-minute CI round per attempt is the wrong gate for that. The right one is `cargo test` in a target directory of its own, so your binary is never touched: **`cargo test --features harness,namespace-check --target-dir target-builder`** from `services/chain`, with `target-builder/` added to `.gitignore` at commit 0. `cargo test` builds the crate's binaries too, which is exactly why it must not share `target/` with your `chain-gateway`. The first run is cold — about three minutes, as yours was at 13:40 — and warm after. The allow rule for it is **`Bash(cargo test:*)`** in your `settings.local.json`'s allow list, beside the `ask` for `cargo *` that stays (so `cargo build --bin` and `cargo run` still prompt, and the Builder never runs them). The alternative — CI as the only Rust gate — works and is slower by an hour or two; §9's ruling.

## 6 · Your hands, at the walk

Two things, both yours by the standing rule: **`pnpm db:migrate`** from the repo root (0062, additive, three nullable columns — nothing to back up, nothing replayed) and **`cargo build --bin chain-gateway`** from `services/chain` then `./target/debug/chain-gateway serve` — the gateway crate changed, so the binary must. Your dev server after. Then five readings:

1. **The Desk as yourself, `serve` running:** no amber line — the page as today. The *On chain* card grey.
2. **Stop `serve` (`Ctrl-C`); reload the Desk after two minutes:** the amber line **`The chain gateway needs a person — no pulse for 2 min — is chain-gateway serve running?`** — the real pulse path, nothing planted; the card amber with the same words; as Priya, no line on her Desk, the card amber on her Overview.
3. **Start `serve` again; reload within a minute:** the line gone, the card grey. The start prints the reclaim's line or `nothing to reclaim` (R-23).
4. **The evidence page's new `watcher` row** reading `running`, and the Audit tab's cursor head without the aside.
5. **The halt path, which the testnet cannot produce today** (its runtime is the one you vendored): the chain pictures the Builder takes against a planted halt row — the Desk's line, the card's head, the evidence row, the Audit head — and the gateway's unit tests for the record, the nulling and the `HALTED` prefix. You read the pictures and the test names in the body; nothing to click. The console's hourly banner is a test too.

No desk act. Nothing of yours is written beyond the migration.

## 7 · The charter at 0.2.26

The version note's entry; the status line through chain chore 2 (`3f86650`); §3.9's On chain words gaining the watcher's finding and the Desk's line; §16 Now — chain chore 3 in progress, desk chore 9 next; §17 **R-46 closed** in its second half (the row's status cell: *the second half closed — chain chore 3: the halt recorded beside the heartbeat, read by the Desk, the card, the evidence page and the Audit head; the operator told on the Desk; email later*), **R-23, R-42, R-45 closed**, R-14 and R-16 → chain chore 4; the Desk's line as a rule-7 exception named in §2a's note (silence in the normal state, one sentence when a person is needed).

## 8 · Size and clock

About six commits: 0 the migration, the schema, the `.gitignore` line and the decoys red; 1 `serve` records the halt and reclaims at start, the console lines, the event names (Rust, with its tests); 2 the observation, the findings sentence, the Desk's line, the evidence row, the Audit aside (words first, their table); 3 R-42 and R-45 in the platform; 4 the smoke, the pictures with the planted halt; 5 the charter at 0.2.26, the brief filed, the body. Roughly +500 −60 lines across both languages, the Rust a quarter of it. CI's Rust job runs. From your rulings: the Builder's reading, one addendum, the build this evening — four to five hours of Builder time by the loop's record — your migration, rebuild and the five readings tomorrow morning, about twenty minutes; the press after.

## 9 · Rulings asked

**9.1 The telling.** The Desk's one amber line for the operator's owner or an admin, from the same findings the card reads; no email, no other channel, this chore. **Recommended: yes** — your word of 16:0x, written down.

**9.2 The record.** Three nullable columns on `chain_service_status`, migration 0062 run by you before the walk; the invariant of §2A. **Recommended: yes.** (The alternative — the desk reading the watcher's own cursor row — fails on the policy of 0057, which keeps the app's read to the interpreter's row.)

**9.3 The console.** The `HALTED ⟨age⟩ ·` prefix on every periodic line while halted; the banner once an hour; the retry and resume lines unchanged. **Recommended: yes.**

**9.4 The riders.** R-23, R-42, R-45 and the event names in; R-14 and R-16 to chain chore 4. **Recommended: as written** — the alternative, the notification alone, is a half-day chore and leaves four small things waiting a fourth week.

**9.5 The Builder and `cargo test`.** `Bash(cargo test:*)` added to your allow list; the Builder runs it with `--target-dir target-builder` only, never `cargo build --bin`, never `cargo run`. **Recommended: yes.** The alternative is CI as the only Rust gate.

**9.6 The walk.** The pulse path live by stopping and starting your own `serve`; the halt path by pictures and tests. **Recommended: as written** — the only honest way to walk a halt the chain will not give us today.

**9.7 The clock.** Your hour on this, the order tonight, the build this evening under the disk loop, your migration and the walk tomorrow morning. **Recommended: yes** — or the order tomorrow morning and the whole thing in the day, if you would rather not have the Builder working while you sleep.

*— the architect, 30 October 2026, 16:0x GMT*
