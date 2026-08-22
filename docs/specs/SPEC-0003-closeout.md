# SPEC-0003 — Closeout (Phase B)

**Status: SPEC-0003 COMPLETE** on the merge of this record.
**Milestone evidence**: one full chain — `pnpm chain` on merged `main` at
`b5af566`, exit 0 in 97 seconds: schemas dropped and replayed from `0000`,
typecheck, lint, 675 tests across 37 files, `smoke`, `smoke:https`,
`smoke:webkit`. Zero re-runs. Zero unexplained output lines — every
non-green-looking line accounted for in #77's closing comment, which cites
this run. The instrument itself was made trustworthy first (#85, #86); the
green above is the first chain whose green was *designed* to mean something.

A disambiguation this file needs once: **criterion B17** below (every
evaluate persists a verdict) is unrelated to **the B17 timeout** in the
flake record — same label, different registers. Written here so no future
reader merges them.

## Criteria → evidence

Steps landed as: step 1 `evaluate` #50 · step 2 #52 · step 3 #58 · step 4
#63 · step 5 #71 · step 6 #72 · remediation and hardening #73–#86.

Every row below was filled by grep against `main` at `b5af566` at drafting
time. Where a criterion claims more than its test proves, the row says so
instead of rounding up.

| Criterion | Proven by (test file · test name) |
|---|---|
| **B1** one IdP identity, one user | `platform/__tests__/invitations.test.ts` · *B1: one IdP identity, one user* → "resolves the same email twice to ONE user"; "refuses a second user carrying the same (issuer, subject)" |
| **B2 / B2a / B2b** the door refuses and discriminates | same file · *B2 / B2a / B2b: the door refuses, and discriminates* → "redeems once, and refuses the second attempt"; "refuses an expired invitation, computed at redemption (B2b)"; "refuses a redemption by a different address, and creates nothing (B2a)"; "admits the invited address (B2a's other half)"; "refuses a token redeemed against another venue"; "matches the address case-insensitively"; "is idempotent for the SAME user re-submitting" |
| **B3** invitee reads own invitation, no tenant | same file · *B3: the invitee reads exactly their own invitation, with no tenant* → "admits exactly one row under the token GUC, as fiamora_app"; "shows nothing with no context at all" |
| **B4** participation, never a tenant | same file · *B4: the invitation path creates a participation, never a tenant* → "leaves the tenant count unchanged"; "the ISSUER path still does provision one — both routes explicit"; "permits redemption AFTER a cold sign-in provisioned a tenant" |
| **B5** one identity, N venues | same file · *B5: one identity, N venue relationships* → "holds participations in two marketplaces at once"; "lets a participant read their own participations under withUser alone" |
| **B5a** categorisation declared, not assumed | same file · *B5a: categorisation is declared, not assumed* → "starts null and takes the declared value"; "appends CategorisationDeclared, and de-duplicates a repeat"; "refuses a category outside compliance's vocabulary" |
| **B5b** undeclared category is its own code | `compliance/__tests__/evaluate.test.ts` · *B19 / B5b: the three category outcomes are three distinct codes* → "undeclared: the investor has not said what they are"; "keeps all three apart, so no two can be conflated" |
| **B6** verification seam names no vendor | `compliance/__tests__/verification-seam.test.ts` · *B6: the verification seam names no vendor* → "has no candidate vendor name anywhere in src"; **"lists names to forbid, so the scan above is not vacuous"**; "exposes no vendor-shaped field on its own contract"; "stores no identity document or media field" |
| **B7** outcome applied through our own contract | `platform/__tests__/verification.test.ts` · *B7: the outcome is applied through our own contract* → "approval stamps verified_at AND jurisdiction, and records an allowing verdict"; "rejection grants nothing AND still records a refusing verdict"; "is idempotent on redelivery"; "a CONTRADICTING redelivery changes nothing"; "HEALS a crash between the transition and everything after it"; "REFUSES an approval that names no jurisdiction, and moves nothing" |
| **B8** KYC once per operator, never per venue | same file · *B8: KYC once per operator, never per venue* → "serves two venues of ONE tenant from a single open case"; "lets a SECOND tenant open its own case for the same person"; "REFUSES a second OPEN case within one tenant". Cross-tenant negative also held by *standing crosses venues but never tenants* → "THE CROSS-TENANT NEGATIVE: approved at X is NOT verified at Y" |
| **B9** reads under `withUser` alone | `platform/__tests__/read-path.test.ts` · *B9: investor reads run under withUser ALONE* → "REFUSES to run with tenant context already established"; "runs normally when no tenant context is set". *(The refusal's condition is now produced in-session on a pool the test owns — #85 replaced the cluster-level `ALTER ROLE` that used to build it.)* |
| **B10** negative space | same file · *B10: negative space, as fiamora_app* → "shows no draft or paused offering"; "shows no legal_entities"; "shows no rulesets"; "shows no asset that no live offering reaches" |
| **B11** what a participant sees | same file · *B11: what a participant sees* → "shows the venue's live offerings and nothing from another venue or tenant"; "hides a LIVE offering that pinned no ruleset"; "shows an UNVERIFIED participant zero offering rows — at the database"; "shows a stranger nothing, even with a session". Eligibility half: *an ineligible offering is INVISIBLE, not greyed* (3 tests) |
| **B12** public route, zero offering bytes | `scripts/smoke.mjs:1623` — asserted **under the verified participant's session**, which is the case the criterion turns on. ⚠️ **Weaker than the criterion reads**: the second half — "structurally true because `/m/<slug>` has no code path to offering data" — is carried by a comment in `app/m/[slug]/page.tsx:74`, not by a guard. True today by inspection; nothing fails if a future edit adds such a path, short of the smoke assertion catching the bytes |
| **B13** drift guard's pinned inventory | `db/__tests__/security-substrate.test.ts` · *drift guard: every tenant-scoped table stays protected* → "pins every policy in the catalogue, in full"; "permits exactly the widenings on the allowlist, and keeps them SELECT-only" |
| **B14** determinism | `compliance/__tests__/evaluate.test.ts` · *B14: determinism* → "returns identical results for identical input, every time"; "accumulates every failing ground, in a fixed order"; "orders reasons by the declared order, not by the order checks run"; "never reports the same reason twice" |
| **B15** replay against the named version | `platform/__tests__/orders.test.ts` · *B15: a verdict replays against the version it names* → "reproduces the decision even after that ruleset is ARCHIVED" |
| **B16** registry-driven money, every shape | `compliance/__tests__/evaluate.test.ts` · *B16: money comparison is registry-driven, in every currency shape* → per-shape blocks (GBP 2-dp, JPY 0-dp, KWD 3-dp) each asserting "refuses one minor unit below the minimum" / "admits exactly the minimum" / "admits exactly the maximum" / "refuses one minor unit above the maximum"; plus "refuses a mismatched currency rather than converting it"; "does not compare amounts at all once the currencies disagree" |
| **B17** every evaluate persists a verdict | `platform/__tests__/orders.test.ts` · *B17: every evaluate persists a verdict — refusals included* → "refuses an ineligible investor, and the refusal has a verdict row"; "moves no money for a refusal". Also *unfilled: eligible, but the book was full* → "carries an ALLOWED verdict and moves no money" |
| **B18** | **Struck by founder ruling** — see the amendment note below. No evidence row, deliberately |
| **B19** two category refusals kept apart | `compliance/__tests__/evaluate.test.ts` · *B19 / B5b* → "not permitted: they said, and this deal excludes it"; "unknown to the ruleset: a vocabulary regression, which is a BUG"; "keeps all three apart, so no two can be conflated" |
| **B19a** one category vocabulary | `modules/__tests__/investor-categories.test.ts` · *B19a: one investor-category vocabulary* → "declares the category values only inside compliance"; "still exports the five the flattened vocabulary needs" |
| **B20** verdict biconditional on orders | `platform/__tests__/orders.test.ts` · *C4: the verdict biconditional* → "REFUSES an accepted order whose verdict is removed"; "REFUSES a submitted order that carries a verdict — the direction an implication would allow" |
| **B21** supply invariant held by a lock | same file · *B21: the supply invariant is held by a lock, not a constraint* → "serialises concurrent investments, so exactly one wins" (the four-racer, with an external lock barrier after the first version was found vacuous); "accepts an investment that fills the book exactly" |
| **B22** one balanced ledger group, money only | same file → "records an order, its verdict, one balanced ledger group, and an event"; `ledger/__tests__/post.test.ts` → "writes one balanced group, two legs, sharing a group id"; "REFUSES an unbalanced group, and writes nothing"; "reads a balance back: debits positive, credits negative". ⚠️ **Weaker than the criterion reads**: "account kinds name no token concept" is held by the *names chosen* (`offering_subscription`, `participant_commitment`) and by review — no test bans token language in a ledger account kind. A future kind called `token_holding` would pass every test here |
| **B23** idempotent on the caller's key | `platform/__tests__/orders.test.ts` · *B23: idempotent on the caller's key* → "returns the existing order and its outcome for a repeated key"; "treats a DIFFERENT key as a second, legitimate investment" |
| **B24** nothing Cognito-specific; stub throughout | `auth/__tests__/seam-boundary.test.ts` · *auth seam boundary* → "nothing outside src/auth imports a provider implementation"; "no provider name appears outside src/auth"; "the seam exposes no provider-specific types". ⚠️ **Weaker than the criterion reads**: that is the *structural* half. "Tests on the stub provider throughout" is a harness **configuration** — `AUTH_PROVIDER: "stub"` set at `scripts/smoke.mjs:126` and `smoke-webkit.mjs:311`, and `vi.stubEnv` in two auth tests — not an assertion. Nothing fails if a future run is pointed at a real provider; it would simply be testing something else |
| **B25** rule-10 rollback, zero residue | `db/__tests__/security-substrate.test.ts` · *A8: no verified standing without a jurisdiction* → **"leaves NOTHING behind — the rule-10 assertion, not a hope"**. The census pattern it establishes is reused by the currency and jurisdiction drift guards → "leaves no currency column without a shape check"; "leaves no jurisdiction column without a shape check" |
| **B26** smoke drives beats 4–5, twice, cleanly | `scripts/smoke.mjs:1561` · *B26 / demo beat 5: the refusal, and its evidence* — the full journey (invite → join → verify → see → invest → second tranche under a stricter ruleset → refusal), with `assertNoServerErrors` over the whole run and `sweepFixtures` proving the cleanup. The **"twice, cleanly"** half is discharged by the chain rather than by one script run: `pnpm chain` runs `smoke` then `smoke:https` back to back against the same database, both green, each reporting `swept 67, 0 remain` |

**Amendments that are part of the criteria's truth**: B18 was amended by
founder ruling (2026-08-20): reads judge on pinned definitions and persist
nothing; verdict persistence belongs to ACTIONS, and B18's intent — standing
explainable after the fact — is served by the INVEST verdict row plus B20.
B26 was reconciled the same way during Phase A: the spec text now describes
what was actually built, with the reasoning preserved rather than rewritten.

## Corrections of record (rule 6 — said once, here)

- **A17 — REFUTED, with evidence** (#80): recorded as a refutation, not a
  quiet closure.
- **A9 — consequence corrected** (#81): the grammar/ceiling divergence was
  real; the harm was latent, not live — unreachable through the app as
  built. Closed anyway at the seam (`assertRepresentable` in
  `canonicalLimit`). The rule-12 near-miss is part of the record: refuting a
  finding's consequence or its proposed guard is not refuting the finding —
  three verdicts, kept separate.
- **#77 — premise corrected**: filed as a parallel-test race; the mechanism
  was a cluster-persistent role default with a self-removing trigger
  (`fileParallelism: false` since #7 — there was never a race). Its closure
  event fired on #86's merge reference one second before the chain ran; the
  evidence lives in the closing comment. State correct, event early, noted
  here so no reader is confused.
- **Process disclosure** (#85 body): a load experiment left orphaned CPU
  burners running for ~2 hours; every measurement from that window was
  re-taken. Disclosed rather than dropped.
- **Migration 0001's `chain_*` GRANT lines**: history, and history is
  append-only here. The tables were pruned by ADR-0014 and return with the
  chain slice. Not an error to fix; a fact to know.
- **#49 citations, post-#51 renumber** — *the drift*: SPEC-0003 cites
  CLAUDE.md workflow rules by number, and #51 inserted a rule, so every
  citation after the insertion point risked naming the wrong rule.
  *The resolution*: corrected during the remediation and **re-verified for
  this record** against the live numbering — all five hold. `rule 10` is the
  rollback rule, cited by B25; `rule 9` is the three-copies rule, cited
  twice; `rule 6` is the closeout sweep; `rule 3` is *prove they can fail*.
  (`modules/README rule 3` is a different document and was never in scope.)
  Named by rule rather than by line number on purpose: line numbers rot, and
  this document's own drafting proved it — the status-line edit two
  paragraphs of work ago shifted every one of them by two.
- **Closure-trap count** — *the drift*: the framework-traps note in
  CLAUDE.md asserts a tally ("**Three occurrences, so rule 9 has fired**":
  the `shelver` factory #48, and twice in SPEC-0003 step 2 #52), and a tally
  written once decays silently as new occurrences land.
  *The resolution*: **checked, and the count is right — no edit needed.**
  `git log -S"Three occurrences" -- CLAUDE.md` returns exactly one commit
  (#53) and no revision since, and the PR record carries no fourth: of the
  five PRs that touch this area, only #52 and #76 mention the trap, and
  #76's two are **not** further occurrences — its own body classifies them
  as *"a form missing a hidden input"* and *"a redirect losing a query
  parameter"*, different mechanisms from closing over a render value.
  Stated as verified-and-unchanged rather than silently dropped, because
  the sweep asked and a check that found nothing is still a result.
- **webkit.yml citation**: closed by #85 — the "local pre-PR chain" it
  gestured at now exists (`pnpm chain`) and is named.

## Dispositions (record-only, each with an owner)

- **`orders.decided_at`** carries no CHECK binding it to the decided state.
  Reach measured: one conditional render on the order detail page; zero
  present-tense reachability. The one-line CHECK is cheap; its rule-10
  proof needs the five-entity orders fixture, which had no home in this
  slice. **Build home: the next slice that touches the orders schema.**
- **`memberships.role`** has no domain CHECK; written once, always
  `'owner'`, read for no decision. **ADR-0010 owns the domain** — the belt
  is built when the domain is real, not before.
- **Minor-unit source scan — why not**: the A9 refutation, verbatim in
  #81's PR body: the scan cannot distinguish money-digit bounds from
  column-width bounds without a named-file exclusion — the hand-maintained
  mirror rule 15 forbids.
- **The wall-clock-deadline family** — the B17 timeout (1-of-10, never
  reproduced), the four-racer's 300 ms barrier, and the orphan-load
  timeouts — one family, one promotion rule: any recurrence in a chain or
  loop promotes it to a finding with data attached.
- **Ledger account kinds carry no guard** (from B22 above): the "money
  only, no token concept" property is held by naming and review. **Build
  home: the chain slice**, which is where token-denominated concepts
  actually arrive and where a guard would first earn its keep.
- **#68 — closed on this record.** Verified at drafting: created
  2026-08-19T22:13:09Z, `updatedAt` identical, zero comments, zero timeline
  events — nothing has touched it since filing, and neither anomaly
  recurred across the 10× loop, three chains, or any run since. Its own
  disposition said to close it here.
  Worth recording rather than closing silently: #68's anomaly 1 (fixture
  rows surviving a `finally` sweep) named as context *"an `ALTER ROLE`
  (cluster-wide, not database-scoped)"* run that same day, and #77 later
  proved that a leaked role default is exactly a cross-run contaminant of
  that shape. That is a **plausible retrospective explanation, not a proven
  one** — nobody sampled `pg_db_role_setting` at the time, which is the same
  gap #77's own sufficiency claim records. It is noted so a third occurrence
  is read against a named mechanism rather than against a blank.

## Deliberately open — booked with triggers, not drifting

- **Boot gate: MITIGATED, not killed.** The chain boots `next dev`; a
  first-compile restart remains possible. `fetch failed` recurring in any
  chain reopens mechanism (b).
- **ADR-0009: the chain flips to `--start`** — trigger: the deploy slice
  (evidence attached there: #60, `--start` 500s on `/sign-in`,
  pre-existing).
- **The pre-deploy gate** (travels with the Cognito/deploy slice): #74's
  parser-based stripper; the three-seam adversarial re-review (cookies,
  RLS, guard integrity — including the redesigned error net, the
  verification-seam third exclusion, and the jurisdiction census); the
  `console.error`-outside-the-emitter ban scan (#86's coverage is measured
  today, guarded then).
- **Cognito/deploy slice inheritance**: A13 (AUTH_URL vs origin), #60,
  production smoke, CSP (deploy gate), `.next/standalone`, RSC gate,
  engine-CI, the #61 canary.

## The tag

On this record's merge: an annotated tag `spec-0003-complete` at the merge
commit. SPEC-0003's status line points here.
