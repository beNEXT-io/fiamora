# ADR-0013 — Offering visibility: default-deny; promotion is a compliance gate

**Status**: accepted · 2026-08-15 · **amended 2026-08-19 — see the note at the end on decision 2's three transitions**
**Related**: ADR-0004 (tenancy/RLS, fail-closed), ADR-0005 (verdicts), ADR-0009 (deferred-register style), ADR-0012 (two axes — viewing is venue-axis participation), SPEC-0002 step 6 (the question that surfaced this), the licensing roadmap (authorisation timeline).

## Context

SPEC-0002 step 6 raised the question of whether the public marketplace page
should list live offerings, via a proposed `offerings_public_read` policy.
The idea did not come from the reference platform — it grew in a
documentation vacuum. No ADR or spec stated who may see an offering; the
scaffold's one anonymous-read policy (`marketplaces_public_read`, migration
0005) established that public read policies exist here; and the consumer-web
prior that "marketplace" means storefront filled in the rest.

The reference platform is unambiguous the other way. PCP investors are
invited to a marketplace and see offerings only after KYC/AML clears; its
hardcoded NI 45-106 logic is the fingerprint of private-placement regimes,
where general solicitation is prohibited. Offering visibility there is a
granted privilege, never a default.

UK law makes this a constraint, not a preference. Showing deals to anonymous
visitors is a financial promotion (s21 FSMA). Pre-authorisation, Fiamora
cannot lawfully make or approve such promotions at all; the lawful MVP routes
are the FPO exemptions (certified high-net-worth, self-certified
sophisticated, investment professionals) — which are invitation-and-
certification shaped by construction. Even post-authorisation, the FCA's
high-risk-investment rules (COBS 4.12A/4.12B: investor categorisation,
personalised risk warnings, cooling-off, appropriateness) put a mandatory
journey between a stranger and a deal page. Meanwhile the ambition is global
(the ADR-0011 pattern), and regimes differ — some permit public deal teasers
behind self-certification journeys, others prohibit them — so visibility is
regime-dependent, which is exactly what regulation-as-configuration is for.
(Statutory references here are engineering constraints pending counsel
review, not legal advice.)

## Decision

1. **Default-deny, structurally.** `offerings`, `assets`, and
   `legal_entities` are never anonymously readable. No public `FOR SELECT`
   policy on these tables will exist in any migration.
   `marketplaces_public_read` remains the only anonymous read surface and
   stays brand-level: venue name, slug, branding — no offering-derived data,
   not even counts ("3 live deals" is deal-flow promotion).
2. **Visibility is compliance-gated state, evaluated at transitions.** The
   grants that make an investor eligible to view — invitation accepted,
   verification cleared, membership activated — go through
   `compliance.evaluate` and persist verdicts (ADR-0005). The read path then
   filters on that persisted eligibility state. Gate at state transitions,
   not per page render: the audit trail records *why* a viewer can see,
   without a verdict per SELECT.
3. **The investor read path is authenticated, membership-scoped, and
   verification-gated.** Its RLS `SELECT` policy will be membership-shaped
   and lands with the investor slice, where a real screen drives its exact
   shape (per the step 6 decision: issuer-side only for now).
4. **Public promotion, if it ever exists, is an engine capability per
   regime.** A marketplace in a regime that permits public teasers gets it
   as a product feature: ruleset/regime configuration plus the required
   promotion journey (categorisation, risk warnings, cooling-off, an
   s21-compliant approval trail), specified in its own ADR and spec. It is
   never a Postgres policy toggle.
5. **The chain is public; our surfaces are not.** The on-chain token's
   existence on Polymesh is public by nature of the chain (ADR-0006); the
   platform's surfaces do not link anonymous visitors to offering data.
   Issuers who consider a ticker or asset name itself sensitive handle that
   as issuer guidance (generic tickers), not schema.

**Invariants:**

1. No anonymous-read policy on `offerings`, `assets`, or `legal_entities`,
   ever, in any migration. The drift guard's pinned `pg_policy` inventory
   enforces this structurally — a rogue policy is a test failure — and any
   policy diff is reviewed against this ADR. The pin now carries regulatory
   weight, not just hygiene.
2. The public marketplace surface carries no offering-derived data.
3. Investor visibility requires authenticated identity + marketplace
   membership + cleared verification, with each granting transition
   verdict-logged.

**Deferred (ADR-0009 style):**

- Membership-scoped investor `SELECT` policy → the investor slice.
- Public teaser/promotion journeys → trigger: first marketplace in a regime
  that permits them plus a commercial case; requires the compliant journey
  and approval trail above, in its own ADR and spec.
- Sitemaps, feeds, and unauthenticated API responses carry no offering
  data; revisit only under the same trigger.

## Consequences

- **Easier**: a whole family of future guesses is foreclosed — public
  search, SEO, open API reads all inherit this answer; the anonymous policy
  inventory stays minimal and auditable; the FCA conversation gets a
  written, structurally enforced visibility rule; and the demo gains its
  best moment — the anonymous visitor sees nothing, the invited and
  verified investor sees the deal, and the verdict that let them through is
  sitting in the audit trail. The gate is the product.
- **Harder**: operators cannot run "look at our live deals" marketing
  pages — they market the venue and run an invitation funnel instead; the
  investor slice must build the membership-scoped read path before any
  investor sees anything (no shortcut demo page); and CC holds one more ADR
  as binding context.

---

## Amendment, 2026-08-19 — decision 2's three transitions are two writes

Recorded here rather than only in SPEC-0003, because **this ADR owns the
transition list**: a reader who has only this document must not go hunting for a
third verdict kind that rightly does not exist.

Decision 2 names three grants — *invitation accepted, verification cleared,
membership activated*. Two of them are **one write** in the shipped code.
`redeemInvitation` creates the participation directly in its granted state;
there is no `invited → active` transition, because nothing ever wrote the
intermediate value and nothing read it. Accepting the invitation IS the
activation. The column that implied otherwise was removed in SPEC-0003 step 3
under ADR-0014's rule, and returns with the operator's suspend/reinstate
feature, which is what will define what a participation's status means.

So the verdicts are two, not three:

| Transition | Verdict |
|---|---|
| invitation accepted **+** membership activated | one `GRANT_PARTICIPATION` |
| verification cleared **or refused** | one `GRANT_VERIFICATION` |

The `GRANT_PARTICIPATION` context snapshot carries what acceptance contributed —
the invitation, its sender, the venue — so the single row answers both names'
questions from itself rather than requiring a second verdict with identical
inputs.

**"Membership activated" means the INVESTOR axis**, i.e. what became
`participations`. Settled on this ADR's own text: its Related header binds it to
"ADR-0012 (two axes — viewing is venue-axis participation)"; decision 2
introduces the list as "the grants that make **an investor** eligible to view";
invariant 3 says "**marketplace** membership", and `memberships` is tenant-scoped
with no marketplace column, no invitation, no verification and no activation.
This ADR predates the word `participations` by three days, so "membership" was
the only noun available. **No staff-axis treatment is implied**, and none is
proposed.

**Invariant 3 is now met, including for refusals.** A rejection persists a
`GRANT_VERIFICATION` verdict with `allowed = false`: the case event proves what
the provider said, and the verdict proves the platform withheld the grant on it.
Two different facts, and the trail must not have a hole exactly where the story
is "we refused".
