# ADR-0012 — Issuance domain model: LegalEntity → Asset → Offering, two axes

**Status**: accepted · 2026-08-14 · amended 2026-08-15 (two column names; invariant 1's range — see Amendments)
**Related**: ADR-0004 (tenancy/RLS), ADR-0010 (role separation — new tables inherit it), ADR-0011 (money), SPEC-0002 (implements this), Cowork artifact `fiamora-schema-spec0002` (ER diagram of this decision).

## Context

SPEC-0002's offering work was drafted against the scaffold's placeholder shape:
offerings hang directly off marketplaces with `total_tokens` inline, no
company/asset level exists, and `chain_assets` references an *offering*. The
reference platform (PCP) models the fuller hierarchy — marketplace → company →
share class → offering — but scopes the company *inside* the marketplace, an
artifact of its database-per-marketplace physics. PCP's own code carries the
scars of that scoping: its KYC service bolts a `subdomains[]` array onto
applicants to share identity across marketplaces, and answering "is this party
known anywhere?" requires a scan across all databases. Fiamora's substrate
(single database, tenant-scoped RLS) does not force that constraint, and the
offerings table is still empty — this is the cheapest moment the hierarchy
will ever be to introduce.

## Decision

**Two axes, meeting at the Offering.**

- **Ownership/identity axis (anchored to the tenant)**: which legal persons
  exist, their verification, and what they have issued.
  Identity anchors to the owning principal — the same principle as
  users-global-with-per-tenant-memberships. One KYB per legal entity, ever.
- **Venue/participation axis (anchored to the marketplace)**: where assets are
  offered and traded, under venue rules. Venue-specific vetting, when needed,
  is a *listing approval status*, never a second copy of identity.

**Entities and language (ubiquitous language — use these words everywhere):**

- **Tenant = Operator**: the platform customer operating one or more
  marketplaces. Stop calling tenants "issuers" in docs and code comments.
- **LegalEntity** (new table `legal_entities`, tenant-owned): the **issuer of
  record** for its Assets. `entity_kind` ∈ company | fund | trust |
  partnership | public_body | natural_person — the kind drives the
  verification path (KYB for organisations, KYC for natural persons,
  manager + fund docs for funds). Carries legal name, jurisdiction,
  registration ref. `kyb_status` is a **projection** of compliance-module
  state — compliance owns verification truth; platform displays it.
  Verification execution is *not* part of the schema change.
- **Asset** (new table `assets`): **one fungible class of security** issued by
  exactly one LegalEntity. `instrument_type` (equity_share | bond_note |
  fund_unit | revenue_share | other) is load-bearing — the compliance engine
  and the FCA analysis key off it. `total_supply` in token units (bigint).
  What is tokenised is the *security issued by the entity*, never the
  physical object it relates to. Ordinaries + a bond = two Assets.
- **Offering** (changed): the junction of the two axes — *what* (`asset_id`,
  new FK) × *where* (`marketplace_id`, kept) × *terms* (`tokens_offered` —
  renamed from `total_tokens`, an allocation from supply, not a definition of
  it; price in minor units + currency per ADR-0011; `ruleset_version`).
  Asset:Offering = 1:N, parallel or sequential. "Percentage of the asset" is
  UX language; token quantity is the mechanical unit.
- **chain_assets** (changed): re-pointed from `offering_id` to `asset_id` —
  the on-chain token belongs to the Asset and outlives any single offering.
  Unique (asset_id, chain).

**Invariants:**

1. Σ `tokens_offered` across an asset's non-cancelled offerings ≤
   `total_supply` (PCP's treasury-sufficiency rule, kept; enforced in the
   module layer and tested).
2. One KYB per LegalEntity, ever. Cross-venue presence never duplicates
   identity.
3. Every new table ships RLS ENABLE + FORCE + `fiamora_app` least-privilege
   grants **in the same migration that creates it** (ADR-0010 discipline; the
   reviewer checks this).

**Deferred (ADR-0009 style):**

- `asset_listings` (asset_id × marketplace_id, with per-venue
  `approval_status`) → trigger: a tenant's second marketplace, or secondary
  listing decoupled from offerings. Until then the offering's
  `marketplace_id` carries the venue edge.
- Cap-table import (PCP's `allocatedShareClassOwners` equivalent) → with the
  cap-table feature; holdings are ledger-derived.
- Role-aware provisioning: issuer sign-up provisions a tenant; investor
  sign-up joins a marketplace and must NOT create a tenant → with the
  investor slice (PR13's provision-on-first-sign-in is issuer-only behaviour
  by accident today).

## Consequences

- **Easier**: no duplicate KYB or entity records across venues; the on-chain
  token has one home; multiple offerings per asset work naturally; secondary
  trading later anchors to the Asset, which is where it belongs; the FCA
  "what exactly is the instrument?" question has a first-class answer.
- **Harder**: two new tables and two changed ones in SPEC-0002's schema step;
  the marketplace-first issuer UX must be composed in the UI rather than
  mirrored by the storage shape (UI flow ≠ data ownership).
- Migration sequencing while tables are empty: create `legal_entities` +
  `assets` → re-point `chain_assets` → alter `offerings` (add `asset_id`,
  rename `total_tokens` → `tokens_offered`). All cheap now; surgery after
  the first real offering exists.

## Amendments

**2026-08-15 — two column names, found while revising SPEC-0002 against this
ADR.** The decision above is unchanged; only its spelling is.

1. **`chain_assets.chain_ref`.** This ADR says re-point `offering_id` →
   `asset_id` with `unique (asset_id, chain)`. But `chain_assets` *already* had
   an `asset_id` column — `text not null`, holding the on-chain identifier /
   ticker. Taken literally the change either collides or lands the unique
   constraint on the ticker, which enforces something else entirely and leaves
   "one chain token per Asset per chain" unenforced. So: the new uuid FK takes
   `asset_id` as intended here, and the existing ticker column is renamed
   `chain_ref`. Free at 0 rows; the constraint then means what this ADR says.
2. **`legal_entities.verification_status`, not `kyb_status`.** `entity_kind`
   includes `natural_person`, whose path is KYC rather than KYB, and funds need
   manager + fund docs — all three of which this ADR already describes the kind
   as driving. One column covering all three is right; renaming it once
   compliance writes to it would not be free.

**2026-08-15 — invariant 1's range, settled while planning SPEC-0002 step 5.**
This one is semantics, not spelling.

Invariant 1 above says Σ `tokens_offered` across an asset's **non-cancelled**
offerings. There is no `cancelled` status: `offerings.status` is
`draft | live | paused | completed`. Read literally, "non-cancelled" therefore
means *all* offerings including drafts — which would let a tenant's own
unpublished sketches refuse a legitimate offering.

The sum ranges over **published** offerings — `live | paused | completed` —
enforced at `publishOffering` inside a `SELECT … FOR UPDATE` on the asset row,
since a cross-row SUM cannot be a CHECK constraint and without the lock two
concurrent publishes both read the same total and both commit.

`completed` contributing its full `tokens_offered` is deliberately conservative:
it becomes sold-not-offered once order data exists to say how much actually
moved. Until then, over-counting refuses a legitimate offering where
under-counting would permit an oversell, and that is the right way round.

Cancelling is deferred, with its status value and its Σ exclusion landing
together (ADR-0009) — an enum value no code path can set is worse than none.
