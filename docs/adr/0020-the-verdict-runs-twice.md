# ADR-0020 — The verdict runs twice: mediation is the enforcement

**Status**: accepted · 2026-08-23 — decision 4 **confirmed by founder ruling,
2026-08-23** (SPEC-0004 ruling R2); the ADR is now accepted in full
**Related**: ADR-0005 (verdict doctrine — promoted, not changed), ADR-0017
(the submitter this gates), ADR-0019 (the one mediator key), SPIKE-0001
Q10(c) (the measured basis)

## Context

The chain enforces exactly one thing: **the mediator's signature**. The
confidential pallet has zero ComplianceManager integration — no claims,
conditions, venues, or trusted issuers, and not one compliance-shaped error.
The claim layer has been quiet since the v8 cutover (zero `ClaimAdded`
since block 25,000,000; new DIDs carry no CDD claim). Chain identity is
singular, global, and folded into the account cryptography itself.

So the founder's per-tenant-KYC mechanism survives in its strongest
reading, and gets heavier: Fiamora's persisted verdict is not a compliance
layer *over* chain enforcement — it **is** the enforcement, re-expressed as
a signature. Iron rule 4 (the persisted verdict is the only thing between
an ineligible investor and a settled trade) is promoted from principle to
literal mechanism.

Scope facts that bind the design: mediator assignment is per-asset and
**global** — one key gates every settlement of that asset for every holder
on the network, including counterparties Fiamora never onboarded; at most
2 mediators per asset forecloses per-tenant mediator keys; and affirmations
are unordered — the sender is typically debited before the mediator looks,
so mediation gates a settlement **completing**, not value leaving an
account.

## Decision

1. **The verdict runs twice.** Once at order time, in-app (exists —
   `submitOrder`, verdict-first). Once at settlement time, as the mediator.
   Same engine, same persistence, two enforcement points.
2. **The affirmation submitter reads only persisted verdicts.** No verdict
   row → no mediator signature, structurally — the `submitOrder` posture
   applied to the chain service: the sidecar receives a verdict reference,
   never a policy question.
3. **One global Fiamora mediator key** (ADR-0019 Tier-0). Mediator identity
   is platform infrastructure, not a per-tenant artefact.
4. **Confirmed by founder ruling, 2026-08-23 (R2)**: settlements involving
   counterparties with no Fiamora standing are **refused by default** — the
   mediator affirms only legs whose parties resolve to participations with
   the required standing under the asset's tenant. And because a refusal
   that leaves a balance locked is not a refusal, **every Fiamora rejection
   is followed by the platform driving the sender's revert affirmation** —
   the cleanup obligation is ours even when the refused sender is a
   stranger who found the asset on chain.
5. **Mediation is not a pre-trade gate and is never treated as one.** The
   app's pre-trade gate remains the order-time verdict; reconciliation
   treats any not-yet-affirmed settlement as pending, never settled.

## Consequences

- The mediator affirmation renders the verdict on-chain: the operator
  evidence chain gains a settlement → verdict link, and rule 12's
  separation is unchanged — grounds and codes on the operator surface,
  plain words on the investor surface.
- The refusal cycle is an owned state machine (rejected → revert driven →
  reverted), with the sender's encumbrance release captured as evidence —
  the tracer's milestone-2 refusal arc.
- The per-state decrypt vantage table (what the mediator/auditor can read
  at Pending, Executed, Finalized) is the verdict engine's input contract
  at settlement time; producing it is the tracer's first deliverable, and
  until then this ADR's decision 2 rests on a named assumption (SPEC-0004).
