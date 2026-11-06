# ADR-0009 — Deferred, not rejected
**Status**: accepted · 2026-08-12

Deliberately deferred from the target architecture, with their triggers:

- D2 banking/client-money partner — trigger: phase 2 build start. Longest
  lead time; conversations begin before code does.
- D3 key custody layer (HSM vs MPC vendor; verify KMS ed25519 vs CloudHSM
  EdDSA) — trigger: first real custody key. Testnet env keys until then.
- D5 protobuf contracts — trigger: second consumer of any module interface.
- D6 venue mechanism (auctions vs quote board) — trigger: phase 3 scoping.
- D7 DSS vs partner — trigger: licensing decision ~Q1 2027.
- Ops console with SSO/roles — trigger: first non-founder operator.
- SQS/outbox, OpenTofu multi-env, OTel vendor — triggers per ADR-0002/0007.
- Multi-currency operations (ADR-0011, which records all three in full) — the
  FX subsystem, trigger: first cross-currency flow or first non-GBP offering;
  per-currency client-money accounts and CASS reconciliation, trigger: phase 2,
  when the platform holds client money; the currency allow-list expansion
  process, trigger: first customer demand for non-GBP settlement. Currency
  *correctness* is explicitly NOT deferred — it shipped with the registry,
  because retrofitting it once real amounts exist is data surgery.
- ~~A shared driver-error log helper~~ — **DONE** in the denomination
  micro-slice, 2026-08-16. Its escape hatch fired exactly as written: catching
  `OfferingCurrencyMismatchError` at publish put that slice inside one of the
  seven copies, so it was extracted there rather than waiting for the sweep.
  Now `logDriverError(module, operation, cause)` in `src/app/_lib/log.ts`, with
  the narrowing — and the two separate reasons `detail` and `message` are both
  excluded — stated once instead of seven times.
- ~~Thousands separators in `formatMoney`~~ — **DONE** in the denomination
  micro-slice, 2026-08-16. Grouped in `ledger`'s formatter where ADR-0011 puts
  all money formatting, and deliberately NOT in `toDecimalString`, which
  round-trips with `parseMoney` and pre-fills form fields — grouping there
  would make every pre-filled amount unparseable on resubmit. That asymmetry is
  now asserted directly rather than left as a comment. Superseded by the entry
  below, which is the same subject framed correctly.
- ~~Retrofit the ISO 4217 **shape** CHECK onto the four older currency
  columns~~ — **DONE** in the leftovers sweep, migration 0011.
  `offerings.currency`, `orders.currency`, `ledger_entries.currency` and
  `ledger_accounts.currency` (nullable, so with an explicit `is null or` arm)
  now match `assets.denomination_currency`, which was born constrained in 0010.

  Two consequences worth recording, because both changed the code rather than
  just the schema:

  - **`normaliseStoredCurrency` was retired with it.** Under the constraints,
    malformed-at-rest is unrepresentable, so `platform` compares
    `assets.denomination_currency` against `offerings.currency` directly.
    Defensive code that outlives its threat is not free: it tells the next
    reader the column can still hold a stray spelling, which is now false, and
    that is a worse lie than no comment at all.
  - **The tests that asserted tolerance now assert refusal.** They used to prove
    the normaliser forgave a stored `'gbp'`; they now prove the database refuses
    to store one. The property moved, so the tests moved with it rather than
    being deleted — "these two codes are directly comparable" is exactly what
    `publishOffering` now assumes.

  Guarded going forward by a drift-guard test over the catalogue rather than
  four per-column assertions: any column whose name contains `currency` and
  lacks a shape CHECK is named in the failure. A per-column test would have
  passed forever while the fifth currency column shipped unguarded.
- Locale-driven display formatting at the edge — the grouping that shipped
  above uses a comma for every currency, and that is an **en-GB operating
  default, not a property of the currency**. Grouping is reader-locale truth:
  a German reader writes `1.000.000,00` for USD, and an Indian reader groups
  any currency in lakhs and crores. So it does not belong in the currency
  registry beside the exponent — the exponent is a fact about the money, the
  separator is a fact about who is reading it. Per-currency grouping hints in
  the registry would be six speculative guesses that are still wrong for the
  first reader who is not British. What eventually belongs there is a locale
  parameter on the formatter, resolved at the edge from the request; the
  exponent stays in the registry regardless. Trigger: the first non-en-GB
  audience, or any i18n work.
- Module-boundary enforcement that a determined developer cannot walk around —
  a per-module schema-scoped db executor (so `db.query.offerings` simply does
  not exist inside `ledger`), plus module-graph analysis for the import side
  (eslint-plugin-boundaries or dependency-cruiser). `module-boundaries.test.ts`
  reads import statements, which catches the accidental break and nothing more:
  `db` is built as `drizzle(pool(), { schema })` with the whole schema
  attached, so another module's table is reachable with no import at all, and
  raw `sql` names tables as text. Found by adversarially probing the guard —
  it stayed green with a planted cross-module read. Trigger: the first
  extraction of `ledger` or `compliance` to a service (ADR-0003), when the
  boundary stops being advisory; or sooner if a real violation ships.
- ~~Per-offering ruleset selection~~ — **UN-DEFERRED by ADR-0016**, registered
  and fired the same day (2026-08-16). SPEC-0002 shipped one active ruleset per
  tenant and publishing took whatever was active; the domain says eligibility
  attaches to the distribution event, because the same instrument legitimately
  runs concurrent tranches under different investor classes.

  Recorded rather than quietly skipped, because an entry that is deferred and
  un-deferred within a day is the register working, not churn: it was written
  down as a known simplification at the moment the simplification was made, and
  it is what made the revision a decision rather than a discovery. The trigger
  fired immediately — that is the system doing its job at speed, and a register
  that only ever holds long-dated items is one nobody is writing to honestly.

- Operator KYC review surface — the regulated human at the operator visually
  verifies the vendor's result data and **confirms** it, and that confirmation
  is itself an auditable act: it appends an event, because a person accepting
  a machine's verdict is the moment responsibility transfers, and an
  unrecorded acceptance is a hole in exactly the CDD trail the operator has to
  be able to show. SPEC-0003 ships the seam and the case lifecycle; the review
  screen waits for a vendor, because what a reviewer looks AT is vendor-shaped.

  Design questions parked with it rather than guessed at now: view-through to
  the vendor via `provider_ref` versus a stored structured result summary (the
  first keeps us thin and couples the screen to vendor availability; the second
  is faster and durable but starts holding verification data we would then owe
  a retention policy); MLR customer-due-diligence record-keeping and retention
  periods; and vendor-exit export, so a change of provider is a migration
  rather than a loss.

  Added 2026-08-19, from PR #58's review: **what a provider CHANGING a decision
  means.** Step 3 converges on the settled outcome — a delivery contradicting a
  decided case writes nothing — because a stale redelivery must not be treated
  as authority over an answer the provider already gave. A genuine reversal is a
  different thing, and it is out of contract here: whether it opens a new case,
  supersedes the old one, or revokes standing already granted is a question the
  adapter must answer deliberately rather than inherit from today's
  convergence.

  **Documents and media stay with the vendor, always** — no identity document
  image ever lands in this database, whichever way the questions above are
  answered. Trigger: the vendor adapter slice, or the KYC ADR written at vendor
  selection, whichever comes first.
- Investor categorisation: split the flat set into `client_category` ×
  `certification` — SPEC-0003 ships ONE five-value list (`retail`,
  `high_net_worth`, `sophisticated`, `elective_professional`, `professional`)
  owned by `compliance`, and that is a deliberate MVP conflation of two
  different regulatory axes. `retail` / `elective_professional` /
  `professional` are **COBS client categorisation**; `high_net_worth` and
  `sophisticated` are **promotion certifications that in law overlay retail
  rather than sibling it** — a certified high-net-worth investor is a retail
  client carrying an exemption, not a fourth kind of client. The engine treats
  all five as opaque tags, which is honest for a demo and wrong for a filing.
  Trigger: first real venue configuration, or FCA application prep.
- Operator participant management — suspending a participation and revoking an
  invitation. SPEC-0003 deliberately ships neither value (the cancelled-enum
  principle: no flow in that slice sets them, and a value nothing can set reads
  as an unimplemented feature). The feature is what defines what suspension
  *means* — whether a suspended participant loses visibility, keeps past
  orders, or needs re-verification — and those answers belong with the screen
  that performs it. Trigger: the first operator request to remove someone's
  access.
- Invitation alias matching — SPEC-0003 binds redemption to the invited email,
  because an unbound token is a bearer credential and the invitation is the s21
  door. The cost is the invitee whose sign-in address differs from the invited
  one, handled today by re-inviting. Trigger: re-invitation proving a real
  operational burden rather than a rare one.

- Cancel an offering — the `cancelled` status value and its exclusion from the
  supply sum land **together with the feature**, not before it. SPEC-0002 step 5
  enforces Σ `tokens_offered` over `live | paused | completed`; adding a fourth
  status now would put a value in the enum that no code path could set, which
  reads as an unimplemented feature rather than a deliberate omission. Trigger:
  the first requirement to withdraw a published offering.
- Browser-engine coverage beyond the one WebKit measurement — trigger: a second
  browser-specific defect, or the first non-Chromium/WebKit support commitment.

  The `pnpm smoke:webkit` check exists because a real defect reached a real
  Safari: `Secure` cookies are refused over plain http, so sign-in appeared to
  succeed and bounced back with nothing in the logs. It is worth keeping. But it
  was never written down anywhere — no ADR, no register entry — so there was no
  scheduled moment at which anyone would ask whether it still earned its place,
  and it quietly grew to **40–313 seconds per run, up to 63% of CI wall-clock**,
  ~98% of that `apt` re-downloading 114 MB of identical packages. It had gone
  red **zero times in 32 runs**.

  Resolved 2026-08-18 by separating two risks that the single check conflated:

  - **Regression** — *our* code stops issuing the hardened cookie. A property of
    what the server sends, so it now runs on every PR via `pnpm smoke:https` and
    `auth/__tests__/cookie.test.ts`, for all three cookies, in seconds.
    *Amended 2026-11-05 (gate chore 4, SPEC-0005 R-61):* `pnpm smoke:https` left
    CI, whose runner cannot hold the smoke's walk. It runs on the walked head,
    among the Builder's three smokes before each PR body. `cookie.test.ts` still
    runs on every PR, but it proves the helpers, not what a running server sends.
    *Amended 2026-11-05 (gate chore 5, SPEC-0005 R-61):* `pnpm smoke:https` is
    back in CI's `build-test`, on every push, on the organisation's 16 GB runner
    (`ubuntu-24.04-16gb`), and still among the Builder's three smokes on the
    walked head. And the discovery run below has been weekly (Monday 03:17 UTC)
    and never on a pull request since 19 August 2026 (#65, #67) — not *nightly
    and on PRs touching auth, cookies or the routes that set them*, as it reads.
  - **Discovery** — *Apple* changes the policy and the branch stops being
    justified. Moves on Safari's release cadence, not ours, so it runs nightly
    and on PRs touching auth, cookies or the routes that set them.

  The general lesson, which is the reason this entry exists at all: **a check
  that no change of ours can make fail is a measurement, not a test.** Both are
  worth having; only one belongs on the critical path of every push. When a
  guard cannot be made to fail by any edit (CLAUDE.md workflow rule 3), that is
  not an argument to delete it — it is an argument that its frequency should
  match what it observes.

- Versioned platform-policy pin for grant verdicts — trigger: an auditor asks
  which version of our logic judged a grant.

  `GRANT_*` verdicts carry `ruleset_version = NULL` (ADR-0005's 2026-08-19
  amendment), because a grant is judged by platform gating rules and not by a
  tenant's compiled ruleset. The context snapshot and the reason codes carry
  the evidence today, which is honest and sufficient for replay. What they
  cannot answer is *which version of the platform's own rules applied* — and
  that answer is not a constant someone bumps by hand. A version nobody
  remembers to increment is worse than no version, because it looks like an
  answer. When the question is real, the pin is derived from something real.

- Operator participant management, second entry — restoring
  `participations.status`. SPEC-0003 step 3 removed the **column**, not merely
  a value: nothing wrote `invited`, because redemption creates a participation
  already granted, and nothing read the column at all — which is what ADR-0014
  prunes. It returns with suspend/reinstate, the feature that will define what
  a participation's status *means*. Standing is not a status in the meantime;
  it is `participations.verified_at`, which has a writer. Trigger: unchanged —
  the first operator request to remove someone's access.

- Verification reconciliation detector — trigger: before the verification path
  serves a real (non-stub) provider.

  A sweep for verdicts older than some interval with no matching participation
  stamp, and for stamps with no verdict. Verdict-first ordering means a crash
  between the two commits leaves a judgment nobody acted on, which is inert and
  recoverable by redelivery — but "recoverable" is a property of the code, and
  the tests only prove the code cannot PRODUCE the bad states. Nothing yet
  proves production data never drifted into one by a route nobody modelled: a
  restore from backup, a manual fix, a partial migration. A detector is the only
  thing that can answer that, and it answers it about the data rather than about
  the source. It belongs before a real provider, because that is when the
  ordering guarantee starts protecting something a regulator would ask about.

- Verdict/outcome coupling on order resume — trigger: the slice that lands
  **decision reversal or verification expiry**, whichever comes first.

  `submitOrder` recomputes its evaluation on a resume while `recordVerdict`
  dedupes to the ORIGINAL verdict. Today the two cannot disagree — no reversal
  mechanism exists, verification does not lapse, definitions are pinned and
  immutable (ADR-0016), and the resumed terms are read from the order row rather
  than the request. Each of those is load-bearing, and none of them is obviously
  load-bearing to someone adding a lapse mechanism.

  When they can disagree, a resumed transition stamps a verdict that does not
  explain the outcome recorded beside it — the one thing a verdict exists to do,
  and a failure that leaves both rows individually well-formed. Recorded here
  rather than left as a comment alone so the obligation is inherited with the
  feature that creates it. The site says the same thing where the code is.

- Order/posting reconciliation detector — trigger: before the ledger backs
  anything a person can withdraw, and in any case before the Cognito deploy
  slice.

  `submitOrder` writes the order and then posts to the ledger, across two
  transactions that cannot be joined (modules/README rule 3). The ordering is
  chosen so the survivable failure is the one that happens: an accepted order
  whose posting has not landed is a recorded sale awaiting its money movement,
  completable by retrying a call that is idempotent on its reference. The
  reverse — a balanced group with no order — is money in the books for a sale
  that did not occur, and the ordering makes it unreachable.

  What the tests prove is that the CODE cannot produce the bad state. Nothing
  proves production data never drifted into one by a route nobody modelled: a
  restore from backup, a manual fix, a partial migration. A sweep for accepted
  orders with no ledger group, and for groups whose `external_ref` names no
  order, is the only thing that answers that — and it answers it about the data
  rather than about the source. Sibling to the verification detector above, and
  for the same reason: "recoverable" is a property of the code until something
  checks the rows.

- Module-scope server actions — the closure trap's cause-level fix. Inline
  `"use server"` functions in components are where every capture has happened:
  a module-scope action *cannot* close over a render value, because the compiler
  forces explicit arguments — the "read what the closure captures" discipline
  becomes unnecessary rather than remembered. Deferred because four working call
  sites exist, the migration touches every form, and #62's symptom sweep (every
  rendered form carries `$ACTION_ID_…`) holds the line meanwhile. Unlike capture
  analysis, the cause-level rule is soundly scannable — an inline directive is
  syntax, not scope — so the migration lands with a mechanical guard, not
  advice. **Trigger: the #62 sweep fires once** (a fifth capture reached a
  branch), **or the RSC-payload investigation (issue #61) implicates
  inline-action closures** — in which case this is the fix, not a refactor, and
  it lands with that spike.

- Magic-link sign-in — trigger: a real need to sign in on a different device or
  browser from the one that asked. Deferred during SPEC-0001 step 4b in favour
  of Cognito's **native** email one-time code, which needs no Lambda triggers;
  magic links need three, plus KMS and SES (ADR-0008 amendment). The seam
  already models "start, then complete with an opaque continuation", so reviving
  this is a provider change, not an interface change.

- The verification chain flips to `--start` — `pnpm chain` boots `next dev` at
  every smoke, so the artifact it verifies is not the artifact that ships. The
  readiness gate added by #77 PR A is MITIGATED-not-killed for exactly this
  reason: under a dev server a first-compile restart is harness noise, while
  under a production build the same answer-then-drop would be the app failing,
  and the chain should go red on it. Booked rather than built because the
  production-mode smoke does not work yet (issue #60 — `--start` returns 500 on
  `/sign-in`, pre-existing), so flipping the chain today would only make it red
  for a reason unrelated to determinism. **Trigger: the deploy slice**, whose
  inheritance list this joins beside the production-mode smoke and CSP —
  building `next build` and running the smokes in start mode is one change once
  #60 is fixed, not a rewrite.

- Postgres backing for the curve-tree replica — ADR-0017 decision 2 specified it;
  SPEC-0004 PR 3 built the tracer's replica **in memory** and the amendment of
  2026-08-24 ruled that acceptable. The reasoning is that the replica is
  *rederivable* — every leaf comes from chain storage — so its safety property is
  the root-equality check (SPEC-0004 C44), not durability, and custody-grade
  durability is the **projection's** duty (ADR-0018), not the replica's.
  Persistence buys a faster start and introduces a failure mode memory does not
  have: a stored tree that is confidently wrong across restarts. **Trigger:
  account-tree resync at startup becomes slow enough to matter** — the tracer
  rebuilds 40 leaves in under a second, and the cost is linear in a tree that
  only grows — **or a requirement appears to start without a reachable node**, at
  which point rebuilding from chain state is not available and the replica must
  come from somewhere. **Until then**: in-memory, resynced at start, root-checked
  before use — where the state lives, how it is rebuilt, and what gates its use,
  which is the safety argument in the order it holds.

- Automatic scheduling of the settlement-time verdict — SPEC-0004 PR 9 built the
  judgment (`platform.judgeSettlement`, ADR-0020's second run) and drives it by
  hand from `scripts/platform-affirm.mts`. An automatic one needs something to
  run it on a schedule, and this repo has no scheduler. ADR-0002/0009's own
  extraction trigger is explicit: a background workload that outlives
  request/response gets a Postgres job table first, and real infrastructure only
  when volume demands it — so building a scheduler to run a single verdict would
  be bolting infrastructure on ahead of its trigger. The hand act is honest for
  a sitting and exercises the identical code path the scheduler will later call,
  which is what makes the deferral cheap to reverse. **Trigger: the deploy slice,
  or a second caller needing the judgment run unattended.** **Until then**: the
  hand act, named as one in its own output.

- P43/P44's sweeps never run on a production build — the invite-link mask and
  the no-session-value sweep are asserted under `next dev` only, because
  `--start` cannot serve a page (issue #60: the stub identity provider refuses
  to construct in production). Under dev, React Flight serialises the request's
  cookie jar and Server Component props into the page, and the sweeps carve
  exactly those rows out. The RESIDUAL that carve would hide on a production
  build: an entries-shaped `[name,{name,value}]` prop of our own making would
  look like Flight's debug row and be excused. **Trigger: #60 fixed, or the
  deploy slice's production-mode smoke** — run both sweeps under `--start` with
  no carve, and delete the carve.

- Four web tests assert table-wide counts — `invitations` B2a and "stores only a
  hash", `orders` C4, `settlement-refusal`'s cross-tenant case count whole
  tables (`count(*)`, `rows[0]`) and fail on any residue another suite leaves
  in a shared database. Green in the gate because `db:replay` empties it first;
  red outside it whenever the gateway's fixtures have run. **Trigger: the
  scratch-database recipe becoming the standing way to gate (R51 makes it
  honest), or a second suite on one database** — scope each count to its own
  tenant or fixture.

- The gateway tests' residue in the shared development database — the
  interpreter's, prover-state's, gate and arm fixtures (`interp-*`, `cache-23-*`,
  `gate-25-*`, `arm-40-*` tenants) sweep at START, not at end, and leave their
  rows behind by design (a sweep at the end hides the evidence a failed test
  needs). Harmless under the gate; the cause of the four failures above outside
  it. **Trigger: the same as the entry above** — end-of-test sweeps behind a
  flag, or one database per suite.

- Next 15.5 dev Flight publishes the cookie jar and Server Component props —
  measured on 8 Sep 2026: `6b:["fiamora_session",{"name":"fiamora_session",
  "value":"eyJ…"}]` beside `webpack-internal:///(rsc)/…` frames, and a SERVER
  component's `issuedLink` prop in its debug row. Rule 19 (the payload is part
  of the page) is stricter under dev than it reads. Handled by masking at the
  root and carving the debug rows in the sweeps. **Trigger: the Next upgrade
  that changes Flight's debug serialisation, or the production-mode smoke** —
  re-measure, and re-derive the carve or delete it.

- P31's batching of the block-hash fetch — the per-block cost is measured and
  printed (`… ms/block, N node reads, N time reads`), which was the half that
  makes the next figure a measurement; the fetch is still one `chain_getBlockHash`
  per block. The list form of that RPC needs jsonrpsee's param types, which the
  gateway does not depend on directly, and pulling the dependency in silently
  was not Checkpoint C's to do. **Trigger: a printed per-block figure that
  makes the watcher lag the chain at 250 blocks a cycle** — add the dependency
  deliberately, batch the hashes, and re-measure.

- A cold-start backfill across a runtime boundary — the watcher's backfill
  starts at our first recorded activity and walks forward through blocks the
  vendored metadata may not describe if a runtime upgrade sits between. The
  roster and runtime prologues refuse a MISMATCHED node, not a mismatched
  block: events before the upgrade are decoded with the bindings of after.
  **Trigger: the first runtime upgrade after this service has history on
  chain** — pin the metadata per block range, or halt the backfill at the
  boundary and say so.
  **Closed — PR 9b (#125, `883845c`, 14 September 2026), extended at PR 11,
  G2 (`20b3b8c`, 21 September 2026).** The trigger fired: testnet moved from
  8001000 to 8001010 with this service's history on chain. PR 9b built both
  halves the entry offered — a window is planned against its boundaries
  before any block is read (`watcher::plan_window`), a prior spec is decoded
  only if it is on the proven list, each entry backed by its vendored fixture
  (`metadata::COMPATIBLE_PRIOR_SPECS`), and the scan halts before a block
  executed under a spec that is neither — and the boundary was first crossed
  live at Sitting Five's continuation (`runtime boundary: 25816588 executed
  under 8001010; 25816587 and before under 8001000`,
  `docs/gates/pr-9-sitting-5-record.md:563`). PR 11's G2 vendored 8001020 and
  kept 8001010 as a prior fixture; at Sitting Eight the watcher harvested
  blocks 25777867..25777977, executed under 8001000, with 8001020 vendored
  (`docs/gates/pr-11-sitting-8-record.md:82`, step 4.3). The pairing entry
  below stays open: its trigger is every upgrade.

- A database loss with a settlement in flight — Checkpoint C's gate replayed
  the founder's checkpoint database while asset 36's settlement
  `0x88ddc76c…3cff` was Pending with 400 tokens encumbered; the chain still
  holds the encumbrance and no record of ours names it. Recovery — rebuilding
  the settlement row and its legs from the harvest, and driving the revert —
  is PR 11's. **Trigger: PR 11** (the hand-drive rule now seals the database
  and the tree while a drive is in flight, so the loss does not recur by the
  same road).
  **Closed — PR 11 (#128), discharged at Sitting Eight, item 6 (26 September
  2026).** The procedure is `docs/runbooks/projection-backup-restore.md` §5.
  Live, the settlement's rows were planted from the page's statements,
  `harvest-range` read the one old window of the chain below the cursor
  (25777867..25777977, two events of ours, the cursor untouched), the
  sender's state derived by replay read (600, 1), `sender-withdraw` signed at
  nonce 212 against a settlement the chain held Pending, and the balance read
  (1000, 0) — the 400 tokens released
  (`docs/gates/pr-11-sitting-8-record.md:82–88`, steps 4.3–4.6; the summary
  at `:138`). One finding, F-S8-1: the page planted no `chain_total_supply`,
  fixed in the closeout's commit (`51d9310`). What the recovery left open is
  the `recovered` origin, on the register in
  `docs/specs/SPEC-0004-closeout.md`.

- The Checkpoint C drive found no defect in the acts (147 → 165 on 9 Sep 2026,
  every extrinsic landed). What it found was the INTERPRETER'S ACCOUNTING — a
  pass line whose buckets did not sum to its events, and a zero-row alarm on
  every finalized settlement — and the RUNNERS' NAMING: a chain read that
  timed out said only `Jsonrpsee error: Request timeout`. Both are Checkpoint
  D's 22g, not deferred; recorded here so the observation has a home the
  commit message is not.

- The gateway's documentation debt under `deny(missing_docs)` (P49, Checkpoint
  D · 26) — measured before a line was written: 182 undocumented public items,
  9 of them the generated `polymesh` module's (allowed as a module), 173 ours
  across 14 files at 158 sites (126 struct fields, 25 variants, 8 methods, 6
  constants, 5 associated functions, 5 functions, 2 enums, 2 structs, 1 type
  alias; burst.rs 32, chain.rs 22, watcher.rs 22, reconcile.rs 19,
  prover_state.rs 18, interpret.rs 13, metadata.rs 10, replica.rs 9, jobs.rs 5,
  boot.rs 4, and one each in config.rs, db.rs, identity.rs, keys.rs). Too many
  to document in one commit with docs that say what each thing IS, so the lint
  is denied and each existing item carries a dated allow marker;
  `tests/missing_docs_ratchet.rs` holds the count per file to a table that can
  only go down, and a filler doc ("The foo.") is forbidden by rule. **Trigger:
  every commit that touches one of these files documents the items it touches
  and deletes their markers**; the register entry closes when the table is all
  zeros.

- The live-arm regression test of the watcher's external classifier —
  `classify_by_key` with `api: Some` (`services/chain/gateway/src/watcher.rs`,
  the arm that reads `settlement_leg_count` and live `SettlementLegs` for an
  unmatched event carrying no legs). The `None` arm is tested — it proves a
  `SettlementCreated` classifies from its harvested payload and never dials;
  the `Some` arm is not. PR 9's plan deferred it "to PR 9a, tracked in
  ADR-0009" (`docs/specs/SPEC-0004-pr9-plan.md`), expecting 9a's probe to be
  the first object that could stand in for a node — and no entry was written
  here (found at PR 9a's charter). Still deferred, and why: the probe became
  the harness's `stranger-raise`, which dials the real chain and cannot be a
  CI fixture; a stand-in is a recorded `Api` for those two reads — a trait
  over them, a signature change through the watcher and its callers — which
  is a watcher change, and PR 9a's charter forbids one. **Vehicle: PR 10**
  (ruled at PR 9a's plan): PR 10 instruments the tier-2 live reads to
  re-measure the external-cycle cost (48–51 s against 3–8 s at Sitting Five,
  paste 94 — a figure itself to be re-measured on a quiet machine, F-9a-F1-2),
  and the trait that instruments those reads is the object this test needs.
  **Trigger: PR 10, when the external classification path is instrumented.**
  **Closed — PR 10, G2 (16 Sep 2026).** The trigger fired: the tier-2 cost is
  on the cycle line (`tier2 <ms> (<n> legs tried, <k> live reads)`), the two
  reads were folded into the recorded-reads seam (`ChainReads::
  settlement_leg_count` and `settlement_leg`, read at the finalized head), and
  `classify_by_key` takes `Option<&impl ChainReads>` where it took
  `Option<&Api>`. The `Some` arm is tested through `RecordedReads` in
  `watcher::tests::the_live_arm_classifies_through_recorded_reads`: stranger
  B's settlement (reference `0x0dab77…c113`, the two fixtures' one) with the
  leg count and leg 0 recorded as the finalized chain answered at head
  #25882434 (`0x7d7e876f…ae40`, 2026-09-16T07:15:01Z) — none, the pallet
  having pruned them at finalization — classifies `Undecided` naming that
  cause; a recorded leg count of one with a leg encrypted for the test seat
  classifies `External`; an unreadable count and an unreadable leg each
  classify `Undecided` naming the read; and the instrument counts every live
  read. No node is dialled by any of it.

- The proof-crate pairing is stated, not asserted — the deployed runtime pins
  `polymesh-dart` at `c9dc01d` (v8.1.0 `6041f9f8…1b95`, v8.1.1
  `356b7fe8…9d3e`, read through `gh api` on 16 September 2026) and the
  gateway pins `bbfb31e3`, that commit plus one manifest-only commit
  (`services/chain/README.md`, the build-recipe paragraph). Proofs built here
  were accepted at nonces 165–177 on runtime 8001000 and the pin did not move
  at 8001010: a pairing measured, not a coincidence. Nothing in the tree
  reads the runtime's pin back — no test, no fixture, no prologue line — so
  the day the runtime moves its `polymesh-dart` and ours does not, the first
  sign is `InvalidProof` on a live act (SPIKE-0001 paid for exactly that at
  `main @ 175cbcf`). **Trigger: the next runtime upgrade** — its
  `vendor-metadata` commit states the `polymesh-dart` pin it read from the
  release's `Cargo.lock` beside the spec version it vendored, and the pairing
  is re-stated or the gateway's pin moves with it before any act is raised
  on the new runtime. **Fired — 21 September 2026 (PR 11, G2):** testnet
  moved to 8001020 (v8.1.2, tag commit `d44a84c1…3a1d`, `polymesh-dart` at
  `9df3109` on `dart-v0.1.0`, read from its `Cargo.lock`); 8001020 vendored,
  8001010 kept as a prior fixture, the ten roster kinds laid out identically
  across 8001000, 8001010 and 8001020 by test, the eight recorded real blocks
  decoding under the new bindings; the pairing re-stated in the README with
  v8.1.2's row; the gateway's pin moves to `76f766f` at G3's first commit
  (R1), before any act on the new runtime. The entry stays: its trigger is
  every upgrade, not this one.
- 5(f), the prologue's dial — the two figures the cost line could not show
  before PR 9b (`connect <ms>, prologue <ms>`), and an optimisation deferred
  to PR 10 "on the measured number" (`docs/gates/pr-9b-body.md:85–87`).
  **Closed — PR 10, G0 (15 September 2026), by the number.** Ten plain cycles
  on a quiet machine: connect 2,370–3,037 ms, prologue 2,538–3,089 ms with one
  7,909 ms outlier — about 5.5 s of a cycle of 88–121 s. Ruled DROPPED at G0:
  a dial skipped when the pair is fresh would save ~5.5 s of a ~100 s cycle,
  and the +23–43 s the register had attributed to the same neighbourhood was
  the baby-steps table (F-10-G0-1, discharged at G2: the table is built once
  per process at boot, on its own line, 1.2 s release / 26 s debug). The
  figures live in `docs/gates/pr-10-decrypt-curve.md`'s companion — the G0
  report — and on every cycle line since.
- Transaction-taking writers across a module boundary — the ledger's
  `recordEventIn` (SPEC-0005 R1a: `TenantCreated` in `createOperator`'s
  transaction; since R1c in the operator invitation's redeem too, through the
  one maker both callers share) and the chain seam's `ChainSeam.layHand`
  (chain chore 4: a person's hand in the desk act's transaction). Each takes
  the caller's transaction handle so an act and its record land together or
  not at all, and each bends the remote-call shape of
  `apps/web/src/modules/README.md` rule 3 to do it — a transaction handle
  crosses no network. Each docblock says what it becomes at its module's
  extraction: an outbox row the act writes in its own transaction, drained
  into the Rust service (ADR-0002, ADR-0007). **Trigger: the first module
  extracted** — that extraction turns its writer into the outbox row, and this
  entry then names whichever is left. Registered 6 November 2026 (SPEC-0005
  R1c, stop 7).

When a trigger fires, write the ADR that un-defers it and update CLAUDE.md.
