# ADR-0016 — Eligibility is per-offering: the ruleset library, explicit selection at publish

**Status**: accepted · 2026-08-16 · revises the selection model SPEC-0002 delivered (B6/B8 semantics forward; the delivered spec stays as history) · decision 4 corrected 2026-08-17 at implementation
**Related**: ADR-0005 (verdicts/pin doctrine — untouched), ADR-0012 (offering = junction; pin at publish — untouched), ADR-0015 (`ruleset_version` stays a pinned-history value), ADR-0014 (the migration lands born-complete), ADR-0013 (visibility — unaffected), ADR-0009 (the per-offering entry this un-defers, registered and fired the same day), SPEC-0003 (builds on this model).

## Context

SPEC-0002's one-active-ruleset-per-tenant (B6) was demo scaffolding, never a
domain claim: the simplest activation mechanism that made the *pin*
demonstrable. The domain says eligibility attaches to the **distribution
event** — the offering — not to the operator and not to the asset. The same
instrument legitimately runs concurrent tranches under different investor
classes: an HNW-and-sophisticated round beside an approved retail round, each
under its own rules. PCP encodes this because NI 45-106 forces it to; the FCA
regime is no different. The founder stated the requirement on 16 Aug.

Our own principles convict the old mechanism independently: "whatever is
active at publish" is an **ambient default for the most policy-bearing field
in the product**, and policy-bearing fields are chosen, not inferred — the
rule the venue select established, applied to the field that needs it most.

What survives untouched: the per-offering pin (B7), content-idempotent
compilation (B5), version resolution — `(tenant_id, version)` names one
immutable definition forever — the replay/verdict doctrine (ADR-0005), and
ADR-0015's value-not-FK ruling. Only the *selection mechanism* changes.

## Decision

1. **Rulesets are a library.** A tenant accumulates compiled versions; none
   is globally "active". Publishing an offering **selects one explicitly**.
2. **Lifecycle**: `active boolean` → `status ∈ available | archived`
   (text + CHECK, house style). `available` = selectable for new publishes.
   `archived` = not selectable, but pinned history forever — version
   resolution is **never** filtered by status, so existing pins and replay
   are unaffected. Archiving is reversible (a shelf, not a bin). Compilation
   lands as `available`. Lifecycle transitions append events
   (`RulesetArchived` / `RulesetUnarchived`, deterministic references).
3. **`label`** (optional text) on each compiled version, canonicalised like
   other display strings, NOT unique — versions of one policy share a label
   naturally. The picker shows label + version + summary, because choosing
   between "2026-08-16.1" and "2026-08-16.2" is meaningless while choosing
   between "UK retail · £500–£100k" and "Professional only" is a decision.
   **Label is metadata, not identity: it is excluded from the
   content-idempotency equality set.** Same choices + different label →
   the existing version returns unchanged, label kept from first compile
   (relabelling is deferred). Stated explicitly because the `createAsset`
   comparison gap taught us that every column must be *dispositioned*
   against every get-or-create equality set — this one is dispositioned OUT.
4. **Selection at publish.** `publishOffering` takes an explicit ruleset
   version; validates it exists for the tenant and is `available`; pins it.
   No fallback, no "latest", no ambient default.

   *Corrected at implementation time (2026-08-17), replacing "status is
   validated inside the publish transaction":* `publishOffering` validates
   the selection through a `compliance` call that refuses unknown or
   archived, then pins inside `platform`'s own transaction. A literal
   same-transaction check would require `platform` to read another module's
   table (iron rule #5) or share a live handle across a module boundary
   (modules/README rule 3) — the two things that keep extraction mechanical.

   The render→submit gap is closed, which is the gap that can mislead a
   person. A residual window between compliance's check and platform's
   commit remains and is **accepted, not hidden**: it cannot produce an
   invalid state, because version resolution is never status-filtered — a
   pin landing beside a concurrent archive still names an immutable,
   replayable definition, and both acts appear in the event trail.

   Doctrine: **close the races that can corrupt; document the races that can
   only untidy.** No test pretends the window is closed — the refusal tests
   cover the closable gap, and the window itself is documented on
   `resolveForPublish`.
5. **The form** follows the honest-default rule: exactly one `available`
   version → preselected and visible; several → a refusing placeholder
   ("Select a ruleset…", `required` blocks the inattentive submit); zero →
   the empty state, styled after its sibling: "Compile a ruleset first —
   publishing needs rules to pin." The single ACTIVE card becomes a library
   list: each version with label, version, summary, status, and an
   archive/unarchive action.
6. **B6 and B8, revised forward.**
   - B6's partial unique index (`rulesets_one_active_per_tenant`) is dropped
     in the migration; its successor proofs: the `status` CHECK at the
     database, and "archived is not selectable" at the module layer —
     selection is an act, not a state, so the database cannot express it;
     the test does, including the render-vs-submit race above.
   - B8 becomes: publishing with **no selection**, an **unknown version**,
     or an **archived version** is refused — three typed refusals, each
     surfaced as a sentence.
7. **Migration** (born-complete, ADR-0014): rename/replace `active` with
   `status`, CHECK included; drop the partial index; **all existing rows map
   to `available`** — under the old model, non-active versions were merely
   superseded, not condemned; the issuer archives what they no longer want.
   Add `label` (nullable text). Dev/demo data only; replay from empty proves
   the chain.
8. **Demo script touch-up.** Beat 3's eligibility line becomes: "eligibility
   choices compiled into the ruleset library; publishing selects and pins
   one." Optional flourish recorded for the demo, not required for the beat:
   a second offering of the same asset under a different ruleset — two
   tranches, two investor classes, one screen — is regulation-as-
   configuration made visible, and it sets up beat 5 with two rulesets in
   play. Beat 5 is unchanged in substance: compile a stricter version,
   publish under it, and the same investor is admitted by one offering and
   refused by the other.

**Deferred (ADR-0009 style):**

- Named-policy grouping (a policy with a version lineage) → the `label` is
  the MVP of this; trigger: a tenant whose library outgrows flat labels.
- Relabelling a compiled version → with the library-management UX.
- **"Start from this version"** → with the same library-management UX. The
  compile form seeds from constants (an editor form seeds from the state it
  edits; a creator form seeds from a conservative canvas), which loses the
  convenience of tweaking an existing version into a new one. The no-JS shape
  is already known and needs no client JavaScript: a per-card link carrying
  the version as a query param, the form seeded server-side from it, and a
  provenance banner saying which version the values came from — so the seed is
  a stated choice rather than an ambient one.
- **Re-pinning a live offering's ruleset** → never casual: changing the
  rules of a live offering is a compliance event wanting its own ceremony —
  joins the parked eligibility-diff-confirmation entry; trigger: a real
  requirement to retire or upgrade rules mid-offering.
- The ADR-0009 "per-offering ruleset selection" entry is marked
  **un-deferred by this ADR** (registered and fired the same day — record
  it as the register working, not as churn).

## Consequences

- **Easier**: the model is domain-true — eligibility rides the distribution
  event; the demo gains its best regulation-as-configuration moment; the
  ambient default our own principles condemn is gone; ruleset reuse becomes
  the natural reading (a library IS reuse, with the pin keeping every past
  judgment immutable); SPEC-0003 builds on the final model rather than
  retrofitting it.
- **Harder**: one migration, a form rework (library list replaces the
  ACTIVE card), three refusal paths where one stood, and issuers must now
  *choose* their rules per offering — which is not a cost; it is the point.
