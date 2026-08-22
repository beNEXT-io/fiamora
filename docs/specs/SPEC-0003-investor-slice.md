# SPEC-0003 — The investor slice: invitation, identity, verification, visibility, verdict

**Status**: **Complete** · 2026-08-22 · closed out in `SPEC-0003-closeout.md`,
which carries the criteria-to-evidence table, the corrections of record, and the
milestone chain the completion rests on. Tagged `spec-0003-complete`.
**Related**: the spine (`SPEC-0003-investor-slice-spine.md`, with its correction block),
ADR-0005 (verdict shape), ADR-0008 (auth seam; Cognito decided and shipped), ADR-0011
(money/currency), ADR-0012 (the two axes), ADR-0013 (visibility), ADR-0014/0015 (born
complete, referential integrity), ADR-0016 (eligibility per offering). Demo beats 4–5.

## Context

Beats 1–3 built the issuer's half. Nothing can invest. This slice is the investor's
half — invitation, identity, verification, visibility, and an investment judged by the
offering's **pinned** ruleset, with the verdict trail as the product's proof.

Written against the spine **as corrected**. An adversarial audit of the spine against
CLAUDE.md, the ADRs, the demo script and the live schema produced 28 candidate
collisions; **4 survived** verification. The correction block committed at
`9fead37` folded in candidates before verification finished and overstates — it is
amended alongside this spec (see *Correction-block amendment* below).

## The four confirmed collisions, and how this spec answers them

**C1 — [blocking] The proposed read path widened access instead of narrowing it.**
Every policy on `offerings`/`assets`/`legal_entities`/`rulesets` is `PERMISSIVE`,
`FOR ALL`, on `tenant_id = app.tenant_id`, and Postgres **ORs** permissive policies.
Establishing the venue's tenant context for an investor grants the whole tenant —
drafts included — before any new policy is consulted; a second permissive policy can
only widen. → **Investor reads run under `withUser` alone.**

> **Principle (goes in the executor docblock):** never establish a broad context in
> order to narrow it with policy. **Narrow the context.**

**C2 — [blocking] The investor-category vocabulary cannot match any ruleset.**
`INVESTOR_CATEGORIES` is enforced by a zod enum at the write boundary
(`compliance/index.ts:140`) and rendered as exactly three checkboxes in the compile
form. A participation stamped `high_net_worth` or `sophisticated` matches nothing
compilable, so evaluate would refuse every such investor — while beat 5 depends on
refusals being *true*. Dropping `elective_professional` would strand compiled
`rulesets.definition` rows that ADR-0016 requires to stay replayable.
→ **One five-value vocabulary, owned by `compliance`, and the fix is STRUCTURAL
rather than tested.** A single exported `INVESTOR_CATEGORIES` is imported by the
participation schema and by the compile form's options; neither restates it. Drift
becomes *unrepresentable* instead of *asserted*, which matters because the list is
currently hand-copied at four sites — CLAUDE.md workflow rule 9 (*a fix applied by hand in more than two places is automatically a flagged item*) territory, and a test that
compares two copies still leaves two copies.

**C3 — [material] There is no dual-GUC precedent.** Migration 0006 **dropped** 0004's
combined policy as a security defect (its `FOR ALL` shape let `app.user_id` authorise a
DELETE) and split it in two. No executor sets both GUCs in one transaction. The real
precedent is 0006's narrow `FOR SELECT`-only `app.user_id` policy — which is what C1
follows.

**C4 — [minor] `orders.submitted` needs an explicit disposition.** Split verdict on
whether invariant 4 forbids it. Resolved by stating it: `submitted` **is** the birth
state, written before evaluate, with `verdict_id` null — which is what invariant 4's
"never null on `refused | accepted`" already implies. Insert-then-transition is the
house pattern (`offerings` does it) and `orders` is not append-only.

## Founder rulings carried in

| # | Ruling |
|---|---|
| 1 | `withUser`-only investor reads + two proofs (context asserts `app.tenant_id` unset; negative-space test) |
| 2 | Partial unique on `(oidc_issuer, oidc_subject)` now; **matching stays email**; re-key moves to the Cognito finishing slice — *reason: match-logic changes land where they can be proven against real tokens* |
| 3 | Participation activation is an evaluate transition persisting a `VIEW_OFFERING`-class verdict; reads filter persisted standing |
| 4 | Ledger posts **monetary consideration only**, offering-currency denominated; **tokens live on `orders`**; account kinds renamed so nothing implies token units |
| 5 | `compliance.evaluate` is its own step: deterministic reasons, replay test, registry-driven `Money` comparisons with 0-dp and 3-dp fixtures |
| — | Naming: **`participations`** |
| — | Categories: **union of five**, compliance-owned, with a register entry |
| — | Screens: **separate `/m/<slug>/invest`**; public route keeps *no code path* to offering data |

## Open questions — resolved

1. **`participations`** — founder ruling. Staff keep `memberships`.
2. **Categorisation fields.** `investor_category` (the five-value set) + `jurisdiction`
   (snapshotted from verification). Self-declaration gets its own event,
   `CategorisationDeclared` — it is a regulated assertion by the investor, and an
   evaluate input; an input to a verdict that has no event of its own is a hole in the
   audit trail beat 5 exists to show.
   **Register entry (founder's wording):** `retail`/`elective_professional`/
   `professional` are COBS client categorisation; `high_net_worth`/`sophisticated` are
   promotion certifications that **in law overlay retail rather than sibling it**. The
   flat set is a deliberate MVP conflation, treated as opaque tags by the engine.
   *Deferred: split into `client_category` × `certification` on the participation.
   Trigger: first real venue configuration, or FCA application prep.*
3. **Page composition** — separate gated surface, on three founder reasons:
   construction over behaviour for a regulatory invariant; cacheability aligned with
   sensitivity (brand page freely cacheable, gated route always-dynamic, a mixed route
   must never be cached — a cached verified render served anonymously is a leak RLS
   cannot stop); and the smoke keeps its **absolute** assertion of zero offering-derived
   bytes on the public route under any session. The public page gets a plain
   sign-in/enter **door — a link, never content**; invitation links land on the gated route.
4. **Order idempotency** — `order.submitted:<participationId>:<offeringId>:<clientRef>`,
   where `clientRef` is a caller-supplied opaque key, mirroring `recordEvent`'s contract.
   Rationale: without a caller key, a double-submit is indistinguishable from a genuine
   second investment in the same offering — which is legitimate. The key makes retry
   idempotent without making a real second order impossible.
5. **Invitation redemption is identity-bound** *(added at spec review — an undecided
   security question, not an implementation detail).*
   **Decision: redemption requires the signed-in email to match the invitation's**;
   a mismatch is a typed refusal, not a silent re-address.
   **Reasoning, recorded because either answer needed it:** the invitation is the s21
   door — ADR-0013's lawful route is invitation + certification, so the token is what
   makes a financial promotion lawful *to that person*. An unbound token is a bearer
   credential: forwarded, leaked from an inbox, or pasted into a group chat, it admits
   whoever opens it, and the promotion has then been made to someone the operator never
   assessed. Binding costs a real case — an invitee whose sign-in address differs from
   the invited one — and that case is handled by re-inviting, which is one operator
   action and leaves a record, rather than by widening the door.
   *Deferred with a trigger:* alias/secondary-address matching, if re-invitation proves
   a real operational burden.
6. **Re-key PR** — moot under ruling 2: the re-key leaves this slice entirely. The
   partial unique lands in step 2 with no sign-in behaviour change.

## Data / migrations — seven tables, born complete, each with its writer

ADR-0014's rule is *a table lands in the same slice as its first writer*, so there is
**no schema-first step**. Each table arrives in the migration of the step that writes it,
carrying RLS `ENABLE`+`FORCE`, least-privilege grants, tenant FK, composite same-tenant
keys on real edges, currency-shape CHECKs, and posture tests **in the creating migration**.

| Table | Lands in | Notes |
|---|---|---|
| `participations` | step 2 | `(tenant_id, marketplace_id, user_id)` unique; `status` = `invited \| active` (see below); `investor_category` **nullable**; `jurisdiction` nullable; provenance; `participations_self_read` FOR SELECT on `app.user_id` (the 0006 shape) |
| `invitations` | step 2 | tenant-scoped, marketplace-bound, tokened, single-use; `expires_at` timestamp, **no stored `expired` status**; `status` = `pending \| redeemed`; redemption reads via a narrow token GUC (`withPublicSlug`'s precedent), never a tenant context |
| `kyc_cases` | step 3 | **Tenant-scoped**, like every other scoped table. **One OPEN case per `(tenant_id, user_id)`**, partial unique — partial so closed and superseded cases accumulate as history rather than blocking a re-run — serving **all of that tenant's venues**; a second tenant onboarding the same person opens its own case. *Each regulated operator carries its own CDD obligations and must be able to discharge them: the platform **orchestrates** verification, it does not **own** it. On-chain, Fiamora is the trusted claim issuer for the assets it administers — per-asset compliance configuration, no network-level role — writing claims on the basis of the responsible operator's verification. This deliberately keeps the `legal_entities` isolation precedent rather than inventing a second, platform-global identity surface.* Provider ref only; no PII documents |
| `verdicts` | step 5 | ADR-0005 shape verbatim; INSERT-only by grant |
| `orders` | step 6 | `submitted \| refused \| accepted`; `verdict_id` FK; tokens live here; composite same-tenant FK to `offerings` |
| `ledger_accounts` | step 6 | kinds renamed away from token language: `offering_subscription`, `participant_commitment` |
| `ledger_entries` | step 6 | money only; INSERT-only; currency-shape CHECK |

`boolean` returns to `schema.ts`'s drizzle imports (removed when `rulesets.active` went).

### Guessed enum values, disposed explicitly

The spine named values no flow in this slice sets. **A value no code path can set reads
as an unimplemented feature rather than a deliberate omission** — the principle SPEC-0002
applied to `cancelled` and ADR-0016 applied again. Each is given a setter here or
deferred out; none ships unset.

| Value | Disposition |
|---|---|
| `participations.suspended` | **Deferred out.** Nothing in this slice suspends a participation — there is no operator surface for it and no flow that reaches it. It returns with the operator's participant-management feature, which is what will define what suspension *means* (does a suspended participant lose visibility, keep past orders, get re-verified?). Shipping the value now would answer none of that while implying all of it. |
| `invitations.revoked` | **Deferred out**, same test: no flow revokes. Its natural home is the same operator surface, alongside re-invitation. |
| `invitations.expired` **as a stored status** | **Not stored — computed.** A stored `expired` needs a writer, and the only writer is a scheduled job this slice does not have (and ADR-0009's extraction trigger says a background workload gets a Postgres job table first, not a cron). So expiry is `expires_at < now()`, evaluated at redemption. A stored flag that nothing sets would be permanently `false` and silently wrong. |

That leaves `participations.status` = `invited \| active` and `invitations.status` =
`pending \| redeemed` — every value with a writer in this slice.

## Acceptance criteria

**Identity and invitation (step 2)**

- **B1** A partial unique index on `(oidc_issuer, oidc_subject)` where both are present
  refuses a duplicate pair; **matching still resolves on email**, proven by a test that
  signs the same email in twice and gets one user.
- **B2** An invitation is single-use, expiring, marketplace-bound: redeeming twice
  refuses; an expired token refuses; a token for another venue refuses. Each is a typed
  error surfaced as a sentence.
- **B3** An invitee with no tenant context can read exactly their own invitation by
  token and nothing else — asserted as `fiamora_app`.
- **B2a** **Redemption is identity-bound**: an invitation issued to one email, redeemed
  by a session signed in as another, is refused with a typed error surfaced as a
  sentence — and creates no participation. The matching address succeeds. Both halves
  asserted, so the check is proven to discriminate rather than merely to refuse.
- **B2b** Expiry is **computed at redemption**, not stored: an invitation past
  `expires_at` refuses, and no column claims a status nothing writes (see the enum
  disposition).
- **B4** Following an invitation creates a **participation, never a tenant** —
  `tenants` row count is unchanged, asserted; the inverse of the issuer path, which is
  asserted alongside it so both provisioning routes are explicit (spine invariant 1).
- **B5** One user holds participations in two marketplaces simultaneously; one identity,
  two rows, no duplicate user (invariant 2).

- **B5a** **Categorisation is declared, not assumed.** `investor_category` is
  **null until declared**; declaring it appends a `CategorisationDeclared` event
  carrying the value and the declaring user; the value comes from the **single
  compliance-owned `INVESTOR_CATEGORIES`**, never a list restated at the form or in
  `platform` (the structural half of C2, asserted by B19a).
- **B5b** **Evaluate's behaviour on an undeclared category is typed and distinct.**
  A participation with `investor_category = null` produces a refusal whose reason code
  says *the category has not been declared* — distinguishable from B19's two reasons
  (*not permitted by this ruleset* and *unknown to this ruleset's vocabulary*). Three
  different causes, three different codes: "you have not told us what you are", "you
  told us and this deal excludes it", and "you told us something this ruleset has never
  heard of" send an operator to three different places, and the last is a bug.

**Verification (step 3)**

- **B6** The verification seam is vendor-neutral: a **B3-style source scan** asserts no
  candidate vendor name appears anywhere in `src` (invariant 8). The scan lists the
  names it forbids in one place, and is proven against a planted violation.
- **B7** A kyc_case transitions via a simulated webhook shaped as *our* contract, not a
  vendor's; approval snapshots jurisdiction onto the participation and appends
  `VerificationApproved`; rejection appends `VerificationRejected` and grants nothing.
- **B8** **KYC once per operator, never per venue.** One open case serves participations
  in two venues **of the same tenant** — no second verification is required or possible
  per venue. A **second tenant** onboarding the same person opens its **own** case, and
  the partial unique on `(tenant_id, user_id)` where the case is open permits exactly
  that while refusing a second open case within one operator.

**Visibility (step 4)**

- **B9** Investor reads run under **`withUser` alone**: the executor asserts
  `app.tenant_id` is unset, and fails loudly if it is not (ruling 1, proof one).
- **B10** **Negative space** (ruling 1, proof two): for an active, verified participant,
  `offerings` in `draft`/`paused`, `legal_entities`, `assets` not reachable through a
  live offering, and `rulesets` **all return zero rows** — asserted as `fiamora_app`.
- **B11** A verified participant sees the venue's **live** offerings and nothing from any
  other venue or tenant. An unverified participant sees a verification-pending state and
  zero offering rows. An anonymous visitor sees brand only.
- **B12** The **public route carries zero offering-derived bytes under any session** —
  including a signed-in, verified participant's session. Asserted in smoke as an
  absolute, and structurally true because `/m/<slug>` has no code path to offering data.
- **B13** The drift guard's pinned policy inventory grows by exactly the new SELECT
  policies, named in the test comment — ADR-0013 gives that list regulatory weight, so
  the delta is declared before the migration is written (the ADR-0014 precedent).

**Evaluation (step 5 — built with `evaluate`, step 1)**

- **B14** `compliance.evaluate` is deterministic: the same context and ruleset produce
  the same `allowed` and the same **ordered** reason codes, every time.
- **B15** **Replay**: a verdict's persisted context, replayed against the version it
  names, reproduces the original verdict — including when that ruleset has since been
  **archived** (ADR-0016: resolution is never status-filtered).
- **B16** Money comparisons are registry-driven: limit checks are exercised with **0-dp
  (JPY) and 3-dp (KWD) fixtures** as well as GBP, and a mixed-currency comparison is
  refused rather than coerced (ADR-0011).
- **B17** Every evaluate persists a verdict — **refusals included** — before any order
  state is written (invariant 4).
- **B18** ~~Participation activation persists a `VIEW_OFFERING`-class verdict; the read
  path filters on that persisted standing, not on participation status alone.~~
  **AMENDED, founder ruling 2026-08-20 (step 5).** Reads judge on pinned definitions at
  read time and persist nothing — the principle argued and settled in #63 — and a verdict
  row per render would be evidence spam rather than evidence. **Verdict persistence
  belongs to ACTIONS**: `INVEST`'s B17 row is where standing becomes evidence, and it
  carries the same subject facts an activation verdict would have. B18's intent —
  standing that can be explained after the fact — is served by that row plus the data
  property in B20. What the read path filters on is `participations.verified_at` and a
  live evaluation, which is what step 4 shipped and what this amendment makes the spec
  say.
- **B19a** No file outside `compliance` declares an investor-category list: a source
  scan asserts the literal values appear only in `compliance`, so the participation
  schema and the compile form can only be importing them (the structural half of C2).
- **B19** Reason codes distinguish *"category not permitted by this ruleset"* from
  *"category unknown to this ruleset's vocabulary"*, so a vocabulary regression surfaces
  as a bug rather than as a plausible refusal on the demo's closing slide.

**Investment (step 5)**

- **B20** An admitted investment becomes an `accepted` order with `verdict_id` non-null;
  a refused one becomes a `refused` order with `verdict_id` non-null. `submitted` is the
  birth state and is the only status on which `verdict_id` may be null (C4).
- **B21** Σ accepted tokens per offering ≤ `tokens_offered`, enforced under
  `SELECT … FOR UPDATE`, proven with the **four-racer** test: four concurrent
  investments for overlapping tokens, exactly one winner, and the offering is not
  oversold (the B13 pattern, one level down).
- **B22** An accepted order posts **one balanced ledger group**: debits equal credits,
  single-currency, currency equals the offering's. **Money only** — no leg carries a
  token count, and account kinds name no token concept (ruling 4).
- **B23** Order submission is idempotent on its caller key: the same key twice appends
  one order and one event; a *different* key for the same participation and offering
  creates a second, legitimate order.

**Cross-cutting**

- **B24** Nothing Cognito-specific appears in this slice; it develops and tests on the
  stub OIDC provider throughout (`AUTH_PROVIDER=stub`).
- **B25** Every constraint proof whose regression *writes* runs inside a transaction that
  always rolls back; re-running each mutation leaves **zero** rows (CLAUDE.md workflow rule 10, *attempt-based tests that write must roll back*).
- **B26** `pnpm smoke` drives beats 4–5 end to end: invite → join → verify → see →
  invest (admitted) → second tranche under a stricter ruleset → invest (refused) —
  **twice, cleanly**, cleaning up after itself, and asserting the server logged no errors
  across the run.

## Step breakdown (one checkpoint per PR)

1. **`compliance.evaluate`** — pure evaluation against a definition, no persistence.
   **B14, B16, B19, B19a, B5b.** First because everything downstream asserts against it,
   and it is the one step that adds no table.

   *B5b is listed here rather than with B5a, where it was first written: it describes
   evaluate's behaviour, so it is built with evaluate. B5a — the `CategorisationDeclared`
   event and the null-until-declared column — stays in step 2 with `participations`.*

   Includes the five-value vocabulary change. There are **two** non-test sites, not four:
   the constant, and the compile form's labelled list. The zod enum already *references*
   the constant rather than restating it. The form's options are **derived from the
   imported constant with labels generated from the value**, leaving zero category
   literals outside `compliance` — which is what makes B19a a real assertion rather than
   a formality (CLAUDE.md workflow rule 9, *a fix applied by hand in more than two
   places*).
2. **Invitation + join + participations** (+ the `(issuer, subject)` partial unique).
   B1–B5. Tables: `participations`, `invitations`.
3. **Verification seam + stub + webhook simulation.** B6–B8. Table: `kyc_cases`.
4. **Read path.** B9–B13. New SELECT policies; `/m/<slug>/invest`; the public route's
   door.
5. **Invest, including verdict persistence.** B15, B17, B20–B23. Tables: `orders`,
   `ledger_accounts`, `ledger_entries`.

   *Renumbered by founder ruling 2026-08-20 (Q8). This document had eight steps
   where the spine has seven, because verdict persistence and invest were listed
   separately — and they cannot be separated: a verdict with no action to attach to
   is the evidence spam B18's amendment rejects. Merging them makes the two
   documents agree and keeps every B-reference resolving.*
6. **Audit surface + beats 4–5 + extended smoke.** B26, demo script ticked.
7. **Closeout.** PR-body flag sweep (CLAUDE.md workflow rule 6, *closeout sweeps every PR body*), B-criteria final check, `/review`.

## Non-goals

Payments and banking (D2 — so demo beat 6 is **not** ticked by this slice), custody and
chain settlement, secondary transfers, cap-table import, invitation email delivery, live
vendor verification calls, per-venue re-KYC (never), public offering pages (never —
ADR-0013), and the identity re-key (Cognito finishing slice).

## Verification

```bash
pnpm typecheck && pnpm lint && pnpm test
pnpm db:up && pnpm db:migrate && pnpm smoke && pnpm smoke:webkit
```
Then rebuild from migration 0000 and re-run — seven tables and new policies.

Mutations that must fail (CLAUDE.md workflow rule 3, *prove they can fail before trusting them*):
- Give the investor executor a tenant context → B9 and B10 must both fail.
- Make an activation grant standing without a verdict → B18 fails.
- Drop the `FOR UPDATE` from the availability guard → the four-racer test oversells.
- Post a token count as a ledger leg → B22 fails.
- Add a vendor name to any file in `src` → B6 fails.

## Correction-block amendment (to land with this spec)

The block at `9fead37` is amended to match verification: **C1–C4 stand**; the items on
the ledger/tokens reading, the granting-transition verdict, the identity re-key
rationale, the evaluate call arity, beat 5's flip, `invitations`/`kyc_cases` tenancy and
the schema-first step are **withdrawn as collisions** and restated where they belong —
as founder decisions (rulings 3, 4) or as design questions this spec answers. The
`INVESTOR_CATEGORIES` item keeps its substance but drops the word *"disjoint"*, which was
wrong: `retail` and `professional` are shared.

---

## Step 3 amendments (2026-08-19)

*Recorded rather than silently reinterpreted — the ADR-0016 decision-4 pattern.*

**A1 · `participations.status` is removed, column and all.** It shipped in step 2
as `invited | active`. Nothing ever wrote `invited` — redemption inserts straight
at the granted state — and nothing read the column anywhere. A column with one
reachable value that nothing reads is what ADR-0014 prunes, so the value's
disposal took the column with it. It returns with operator suspend/reinstate,
which is what will define what its values mean. **Standing is
`participations.verified_at`**, which has a writer.

**A2 · `verdicts` lands in step 3, not step 5.** ADR-0013 requires every granting
transition to be verdict-logged, and step 3 ships the verification grant — so
under ADR-0014 the table arrives with its first writer. **Step 5 keeps its real
job: `orders.verdict_id` on the investment path.**

**A3 · Two granting transitions, not three.** `redeemInvitation` performs
ADR-0013's *invitation accepted* and *membership activated* as one write, so it
persists one `GRANT_PARTICIPATION`. Recorded as a dated note on ADR-0013 as well,
because that ADR owns the transition list.

**A4 · Rejection persists a verdict** (`GRANT_VERIFICATION`, `allowed = false`).
B7's original wording said rejection "grants nothing", which read as "records
nothing". The case event proves what the provider said; the verdict proves the
platform withheld the grant on it.

**A5 · `kyc_cases.status` is `open | approved | rejected`.** The pruned scaffold
guessed five. `not_started` is not a status but the absence of a row, which
investor-initiated verification makes true; `review` has no writer.

**A6 · Verification is investor-initiated.** Every real vendor flow is
subject-present, so a stub that auto-opened a case at redemption would teach a
contract no adapter could honour. B11 therefore has three states, and they read
off real data: **not started** = no case · **in progress** = a case at `open` ·
**verified** = `verified_at is not null`.

**A7 · One jurisdiction validator, compliance-owned.** The shape was written by
hand in three places, and they had already drifted — one trimmed before matching
and one did not, and nobody could say whether that was intent. A scan now catches
**every syntactic embodiment**, the HTML `pattern` attribute included: a scan
that saw only the zod literals would guard the instance rather than the class.

**A8 · Amendment 2's "one transaction" wording is superseded by founder ruling
(2026-08-19).** Recorded ownership puts `verdicts` in `compliance`, so a single
transaction spanning the verdict and the participation stamp would require
`platform` to write another module's table or share a live handle across a seam
that becomes a gRPC call at extraction — the two things ADR-0016 decision 4 and
modules/README rule 3 exist to prevent, and impossible in any case once
`compliance` is its own service.

The amendment's **substance** — no grant without its verdict — is delivered
instead as **verdict-first ordering** plus the **unexplained-standing property**:
the verdict is written before the grant, so a crash between them leaves a
judgment nobody acted on rather than standing nobody judged, and a test asserts
directly that no verified participation exists which no verdict accounts for.
That is the extraction-stable form of the same guarantee. Recorded here so the
wording correction is findable from the amendment record and not only from a
code comment.

### One defect found by this step's smoke, in step 2's code

**The invest page had been clearing the invite cookie during render**, which Next
refuses — so the first invitee to arrive holding a token got a 500. Unit tests
missed it because they call `redeemInvitation` directly; step 2's smoke missed it
because it asserted the sign-in fork without ever completing the join through the
page. Redemption now lives in a route handler, where cookie writes are allowed.

### A second defect, found in review of PR #58

**`applyCaseOutcome` keyed on the DELIVERED outcome, not the settled one.** A
case rejected and then redelivered as `"approved"` would have stamped
`verified_at` on every participation — standing that no allowing verdict
accounts for, with a null jurisdiction — while the verdict correctly deduped to
the refusing one. The mirror appended a `VerificationRejected` event to an
approved case's stream, because the event reference embedded the delivered
outcome and so missed the append-once guarantee.

`decideCase` knew the settled status on both branches and returned everything
except it. Everything downstream now keys on the settled status, and a delivery
that contradicts it converges: no transition, no verdict, no stamp, no event.
The original idempotency test only ever redelivered the same outcome, which is
why none of this was visible.

### A third defect, found in manual testing

**The issued invitation link travelled in the operator's URL.** `invite()`
redirected to `?msg=invite_created&link=<token>` and the copy box rendered from
that param, so a live invitation token landed in the operator's history, in the
access log and in every subsequent `Referer` — the dev server had captured it
three times in one walkthrough. It also had one flash slot, so drafting an
offering destroyed the operator's only chance to copy the link, and the box's
"cannot be retrieved" was false to the Back button.

It now travels in a short-TTL `__Host-` HttpOnly cookie, the fifth row of the
cookie table, so the redirect carries no trace of it.

**The generalisable lesson, which is why this is recorded rather than just
fixed: when a new pattern's docblock names the reason for its shape, sweep every
older site that reason condemns.** `verification-ref-cookie.ts` was written in
step 3 citing *"the invitation token's reason"* for being a cookie rather than a
URL — while the invitation token itself was still going by URL. The rule was
articulated and the site it was drawn from was never swept against it. Naming a
principle is not applying it.

### Audit-cadence note

**Bin C is for questions doctrine ANSWERS, never for code doctrine CONDEMNS.** A
rule is not its own enforcement: #56 changed what a cleanup claim must do; it did
not change the line that made the claim. Doctrine cited in a demotion has to
answer the finding's question — doctrine that condemns the finding's code
**confirms** it instead.

And the general form of what this step kept running into:

> **An invariant that holds by construction is exactly the kind that stops
> holding quietly.**
