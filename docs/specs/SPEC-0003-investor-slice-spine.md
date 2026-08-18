# SPEC-0003 — The investor slice (domain spine, for CC to expand)

**Status**: spine · 2026-08-16 · **corrected 2026-08-18 at expansion time — see
the correction block at the end; the body above is the spine as approved and is
left unedited** · founder-approved direction; CC expands into
full acceptance criteria in Plan mode; founder approves the expanded spec
before code (the ADR-0012 → SPEC-0002 flow, repeated).
**Related**: ADR-0013 (visibility — this spec builds its read path), ADR-0016
(eligibility per offering — evaluation reads the pin), ADR-0014/0015 (five
tables return born complete), ADR-0005 (verdict shape), ADR-0008 (auth: runs
on the stub OIDC seam; Cognito 4b is separate), ADR-0012 (the venue axis this
spec extends to people), demo script beats 4–5.

## Problem

Beats 1–3 built the issuer's half: entity, asset, ruleset library, offering,
live on a venue. Nothing can yet *invest*. The investor's half is the gate:
invitation, identity, verification, visibility, and an investment judged by
the pinned ruleset — with the verdict trail that is the product's proof.

## The spine, in one paragraph

An operator **invites** an investor (email) to one **marketplace**. The
investor follows the link, signs in (stub OIDC), and role-aware provisioning
creates **no tenant** — it creates a **participation**: the investor's
relationship with that venue. Verification runs through a **seam** (stub
provider now; Sumsub is an adapter later, exactly as Cognito is to the OIDC
seam). A verified, categorised participation makes the venue's live offerings
**visible** (ADR-0013's read path — the first non-brand thing an
authenticated non-staff eye can see). The investor submits an investment;
`compliance.evaluate` judges it against the offering's **pinned** ruleset;
the **verdict** is persisted with its full inputs; an admitted investment
becomes an **order** with balanced **ledger entries**. Flip the rules,
publish a stricter tranche, and the same investor is refused — beat 5.

## Language (extending the two axes to people)

- **Participation** (new table `participations`): a user's relationship with
  one marketplace — the venue axis applied to people. Staff belong to
  operators (`memberships`, exists); **investors belong to venues**. One user
  may hold participations in many marketplaces — one human, one identity,
  N venue relationships, KYC once per platform requirement, never per venue
  (ADR-0012 invariant 2's spirit). Carries: status
  (`invited | active | suspended`), the categorisation snapshot below, and
  provenance (invited_by, invitation linkage).
- **Categorisation** lives on the participation, not the user: investor
  category (`retail | high_net_worth | sophisticated | professional`) is a
  per-venue-relationship fact in FCA terms (COBS categorisation), captured at
  onboarding by self-declaration in the demo. Jurisdiction is snapshotted
  onto the participation from verification. These two are what
  `compliance.evaluate` reads.
- **Invitation** (new table `invitations`): tenant-scoped, marketplace-bound,
  email-addressed, tokened, expiring, single-use. An invitation is a
  financial-promotion-safe door: ADR-0013's lawful route is invitation +
  certification, so this table is the compliance surface, not just plumbing.

## Returning tables (born complete — ADR-0014/0015 discipline)

`kyc_cases`, `verdicts`, `orders`, `ledger_accounts`, `ledger_entries` — each
in the same migration as its first writer, with RLS ENABLE+FORCE, grants
(append-only for verdicts; INSERT-only posture per ADR-0005), tenant FK,
composite same-tenant keys on real edges, CHECKs (currency shape on money
columns), and posture tests. Shapes are re-decided with context:

- **orders**: statuses are the *demo-honest* set — `submitted | refused |
  accepted` — nothing more. Payments do not exist yet (D2); `awaiting_payment
  / paid / settled` were the old guess and stay out until the payment feature
  brings them (the cancelled-enum principle). `verdict_id` is an **FK** now
  (ADR-0015's default at recreation: verdicts are append-only, the reference
  can never dangle). Composite same-tenant FK to offerings.
- **verdicts**: the ADR-0005 shape verbatim — subject, action, allowed,
  reasons, ruleset_version, full context snapshot. Every evaluate persists
  one, allowed or not. Refusals are first-class evidence.
- **kyc_cases**: user-anchored, provider_ref only, no PII documents. Status
  transitions append events and arrive webhook-shaped (the stub simulates
  the callback so a future vendor adapter changes the provider, not the
  flow — no vendor is assumed).
- **ledger**: minimal honest chart — per-offering inventory account,
  per-participation commitment account. An accepted order posts one balanced
  group: tokens committed from offering inventory to the investor. No fiat
  moves in this slice (no banking); money columns exist and are exercised in
  test-mode amounts, single-currency per group (ADR-0011), currency = the
  offering's (= asset's denomination, by construction).

## Flows (each step appends events; references deterministic)

1. **Invite**: operator creates invitation (venue page or issuance surface).
   `InvitationCreated`. Email delivery is out of scope (demo shows the link).
2. **Join**: invitee follows link → stub OIDC sign-in → **role-aware
   provisioning**: the invitation token, not the email domain, decides the
   path — investors never provision a tenant (closes PR13's issuer-only
   assumption). Participation created `invited` → categorisation
   self-declaration → `active` pending verification.
   `ParticipationCreated/Activated`.
3. **Verify**: seam starts a kyc_case; stub provider approves/rejects via
   simulated webhook; participation snapshots jurisdiction on approval.
   `VerificationApproved/Rejected`.
4. **See**: the investor marketplace page (`/m/<slug>` signed-in view) lists
   the venue's **live** offerings — the ADR-0013 read path. Anonymous still
   sees brand only; a participant without verification sees a
   "verification pending" state, not offerings. RLS mechanics: investor
   requests run under the marketplace's tenant context plus the
   `app.user_id` GUC (the 0004 memberships policy set the dual-GUC
   precedent); new SELECT policies grant offerings/assets reads only where
   an active, verified participation of the current user exists,
   same-tenant. Exact policy shape is CC's to derive from the real screen —
   ADR-0013 planned exactly this.
5. **Invest**: investor submits amount (Money-shaped, offering's currency) →
   `compliance.evaluate({jurisdiction, category, amount, currency}, pinned
   ruleset)` → verdict persisted either way → refused: order `refused`,
   verdict linked, shown as a sentence → allowed: order `accepted` under a
   **per-offering availability guard** (Σ tokens accepted ≤ tokens_offered,
   `SELECT … FOR UPDATE`, the B13 pattern one level down — four-racer test
   required) + balanced ledger group + `OrderAccepted`.
6. **Prove** (beat 5): flip — a stricter ruleset version, a second tranche,
   or a category change — same investor, refusal, and the audit surface
   shows the verdict pair side by side: inputs, ruleset version, reasons.
   The trail is the demo's closing argument.

## Invariants (numbered for CC's criteria)

1. Investors never create tenants; invitation-path provisioning is proven by
   test (the inverse of PR13's issuer path, both now explicit).
2. One user = one identity; N participations; KYC cases anchor to the user,
   participations snapshot outcomes. No duplicate identity per venue, ever.
3. No offering/asset row reaches an anonymous or unverified reader — the
   ADR-0013 pin extends to the new policies; drift guard inventory grows
   deliberately.
4. Every evaluate persists a verdict, refusals included, before any order
   state is written; `orders.verdict_id` is never null on
   `refused | accepted`.
5. Σ accepted tokens per offering ≤ `tokens_offered`, enforced under row
   lock, proven concurrently (four racers, one winner — the house standard).
6. Ledger groups balance, single-currency, currency equals the offering's.
7. Identity re-key to `(oidc_issuer, oidc_subject)` lands in this spec —
   before real investors exist, exactly as recorded at the identity
   decision. Email remains the display/match hint, not the key.
8. **Vendor neutrality is a hard requirement, not a preference.** The KYC
   vendor is an open evaluation; nothing in this slice may name, import, or
   assume any candidate. The seam's contract is domain-defined — OUR case
   statuses, OUR webhook shape, an opaque `provider_ref` — and a future
   adapter translates vendor vocabulary to ours at the edge, never the
   reverse. Proven B3-style: a scan asserts no candidate vendor name
   appears anywhere in `src`. The stub is the reference implementation of
   the contract (the OIDC → Cognito precedent: provider change, not
   interface change).

## Seams and non-goals

- **Verification seam**: interface owned by `compliance`
  (start/complete/webhook), stub provider in-repo. The production vendor is
  an **open evaluation** (founder-led, in progress); whichever is chosen
  arrives as a later adapter slice — provider change, not interface change
  (invariant 8). The diligence questionnaire goes to every candidate in
  parallel; the KYC ADR lands when a vendor is chosen. Nothing in this
  slice waits on, or leans toward, that choice.
- **Auth**: stub OIDC throughout; Cognito 4b is its own slice and must
  precede any external-facing demo. Nothing here may depend on a Cognito
  specific.
- **Non-goals**: payments/banking (D2), custody/chain settlement (chain
  slice), secondary transfers, cap-table import, invitation email delivery,
  live vendor verification calls (vendor unchosen — evaluation in
  progress), per-venue re-KYC (never), public offering pages
  (never — ADR-0013).

## Steps (CC refines; slice discipline as SPEC-0002)

1. Schema: five returning tables + `invitations` + `participations`, born
   complete; drift-guard inventories updated deliberately.
2. Invitation + join + role-aware provisioning (+ re-key migration).
3. Verification seam + stub + webhook simulation.
4. Read path: policies + investor marketplace page (screens drive policy
   shape).
5. Invest: evaluate → verdict → order → ledger, with the concurrency proof.
6. Audit surface (verdict viewer) + demo beats 4–5 ticked + smoke extended
   end-to-end (invite → verify → invest → refuse, twice, clean).
7. Closeout: PR-body flag sweep (rule 6), B-criteria final check, /review.

## Open questions CC should resolve in Plan mode (not silently)

- `participations` naming — founder has veto (staff/memberships stay).
- Participation categorisation: exact field set and whether self-declaration
  needs its own auditable event (leaning yes: `CategorisationDeclared`).
- Investor-side page composition: extend `/m/<slug>` with signed-in state vs
  a separate `/m/<slug>/invest` surface.
- Order idempotency reference shape (caller key — the events discipline
  applied to orders).
- Whether step 2's re-key migration wants its own PR (it touches sign-in).

---

## Corrections at expansion time (2026-08-18)

*Recorded rather than silently reinterpreted — the ADR-0016 decision-4 pattern.*

**Amended the same day, after verification.** The first version of this block folded in
28 candidate findings from an adversarial audit **before that audit's verification pass
had finished**. Only **4 survived**. Folding unverified findings into a binding document
is the same error as trusting a check that has not run, and it cost the founder attention
on nine items that did not hold. The withdrawn items are listed below rather than deleted,
because a correction block that quietly shrinks is no better than one that overstates.

### Confirmed — these stand

**C1 · blocking · the investor read path widened access instead of narrowing it.**
The spine proposed *"the marketplace's tenant context plus the `app.user_id` GUC"* with
new SELECT policies to narrow. Every policy on `offerings`, `assets`, `legal_entities`
and `rulesets` is `PERMISSIVE` and `FOR ALL` on `tenant_id = app.tenant_id`, and
PostgreSQL **ORs** permissive policies — so the venue's tenant context alone admits every
row of that tenant, drafts included, before any new policy is consulted. A second
permissive policy can only widen.

**Resolution:** investor reads run under `withUser` **only** — `app.user_id` set,
`app.tenant_id` unset — with `FOR SELECT` policies in the 0006 shape carrying both the
reader gate (an active, verified participation) and the row gate (`status = 'live'`).
Proven twice: the executor asserts `app.tenant_id` is unset, and a **negative-space
test** shows drafts, legal entities and rulesets all return zero rows for a verified
participant.

> **Principle:** never establish a broad context in order to narrow it with policy.
> **Narrow the context.**

**C2 · blocking · the investor-category vocabulary cannot match any compiled ruleset.**
`INVESTOR_CATEGORIES` is enforced by a zod enum at the write boundary and rendered as
exactly three checkboxes in the compile form, so a participation stamped
`high_net_worth` or `sophisticated` matches nothing compilable — and beat 5 depends on
refusals being *true*. Dropping `elective_professional` would strand compiled
`rulesets.definition` rows ADR-0016 requires to stay replayable.

*(The first version of this item said the vocabularies were "disjoint". That was wrong —
`retail` and `professional` are shared verbatim. The substance survives on narrower
ground.)*

**Resolution:** one five-value set — `retail`, `high_net_worth`, `sophisticated`,
`elective_professional`, `professional` — owned by `compliance`, and made **structural**:
one exported constant, imported by the participation schema and the compile form, so
drift is unrepresentable rather than tested. Recorded in the register: the first, fourth
and fifth are COBS client categorisation; `high_net_worth` and `sophisticated` are
promotion certifications that **in law overlay retail rather than sibling it**. The flat
set is a deliberate MVP conflation, treated as opaque tags by the engine. *Deferred:
split into `client_category` × `certification`; trigger: first real venue configuration
or FCA application prep.*

**C3 · material · there is no dual-GUC precedent.** The spine cites *"the 0004
memberships policy set the dual-GUC precedent"*. Migration **0006 dropped that policy as
a security defect** — its `FOR ALL` shape let `app.user_id` authorise a DELETE — and
replaced it with two separate policies. No executor sets both GUCs in one transaction.
The real precedent is 0006's narrow `FOR SELECT`-only policy, which is what C1 follows.

**C4 · minor · `orders.submitted` needs an explicit disposition.** Verification split on
whether invariant 4 forbids it. Settled by stating it: `submitted` **is** the birth
state, written before evaluate with `verdict_id` null — which is exactly what "never null
on `refused | accepted`" implies. `orders` is not append-only and insert-then-transition
is the house pattern `offerings` already uses.

### Founder decisions taken at the same time — improvements, not corrections

These were raised as collisions and **refuted**. They stand as decisions on their own
merits, and are filed as such rather than as defects in the spine.

- **Ledger posts monetary consideration only**, offering-currency denominated; tokens
  live on `orders`; account kinds renamed so nothing implies token units. *(The spine's
  own sentence already said "money columns … currency = the offering's"; the token
  phrasing named what the group represents, not the unit in the amount column.)*
- **Participation activation is an evaluate transition** persisting a
  `VIEW_OFFERING`-class verdict, with reads filtering persisted standing. *(ADR-0013
  decision 2 requires this; the spine's flows omitted rather than contradicted it.)*
- **`compliance.evaluate` is its own step** — deterministic reasons, replay test,
  registry-driven `Money` comparisons with 0-dp and 3-dp fixtures. *(It does not exist
  yet; that is unscoped work, not a contradiction.)*
- **Identity:** a partial unique on `(oidc_issuer, oidc_subject)` lands here; matching
  stays on email; the re-key moves to the Cognito finishing slice — *because match-logic
  changes belong in the slice that can prove them against real tokens*. That slice is
  next, before any real investor.

### Withdrawn — raised, verified, did not hold

Beat 5's flip (the spine says "publish a stricter tranche", which `smoke.mjs` already
does on `main`); the evaluate call's arity (two-argument cross-module calls already
ship — rule 3's operative clause is "no shared mutable state"); tenant-scoping of
`invitations` and `kyc_cases` as impossibilities (both are answerable by the
`participations` self-read pattern and by anchoring, and the spec answers them); and the
claim that the spine's step 1 is schema-first in a way ADR-0014 forbids (the spec
distributes the tables to their writers regardless, which ADR-0014 requires on its own).

### Guessed enum values, disposed at spec review (2026-08-18)

The spine names `participations.status` as `invited | active | suspended` and describes
invitations as *"expiring"*. Applying the cancelled-enum principle the spine itself
invokes: `suspended` and a revoked-invitation value have **no setter in this slice** and
are deferred to operator participant management (registered in ADR-0009); `expired` is
**computed from `expires_at`, never stored**, because its only writer would be a
scheduled job this slice does not have. Shipping values nothing can set is the defect
that principle exists to prevent. Full disposition table in the spec.

### Superseded by a later founder ruling

**2026-08-18, founder ruling post-approval:** `kyc_cases` is **tenant-scoped**; *"once
per platform"* is superseded by **"once per operator, never per venue"** — see the spec's
`kyc_cases` row for the reasoning.

*(The spine's Language section at line 42 still reads "KYC once per platform
requirement"; its body is unedited by design, so the supersession is recorded here rather
than by rewriting what was approved.)*

### One factual correction to the spine's prose

*"Cognito 4b is its own slice"* is stale. ADR-0008 reads **"provider now decided"**, and
`auth/providers/cognito.ts` ships with real ID-token verification. This slice still
develops and tests on the stub — that part stands — but as a provider *selection*, not
pending work.
