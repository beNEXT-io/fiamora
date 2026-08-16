# ADR-0012 — Issuance domain model: LegalEntity → Asset → Offering, two axes

**Status**: accepted · 2026-08-14 · amended 2026-08-16 (denomination currency)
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

## Amendment (2026-08-16) — Denomination currency; value stays off the Asset

**Context.** Step 6's ruleset form pinned £ at the edge, which raised the
question of where currency truly lives. PCP answers it by putting value on
the share class (price = value ÷ supply), which fixes currency at definition
— but only works because PCP assumes one offering per class and a mutable
valuation. Finance answers differently: instruments are *denominated* — UK
shares carry a sterling nominal value by law, a bond is a GBP or EUR
instrument intrinsically, funds issue per-currency unit classes — but an
instrument's "total value" is not an attribute of the instrument. Value is
one of three other things: implied value (price × supply, derived per
offering), legal nominal capital, or a dated appraisal. Storing an appraisal
on the Asset would mean mutating a record referenced by `chain_assets`,
prior offerings, and persisted verdicts every time an opinion changes, and
it collides with Asset:Offering = 1:N, where price belongs to the offering
event — a £12.50 Series A and a £15.00 follow-on are the same instrument at
two moments of price discovery.

**Decision.**

1. **`assets.denomination_currency`** — `char(3)`, NOT NULL, DB default
   `'GBP'` (operating default per ADR-0011; validated against the currency
   registry at the edge; the registry is fiat-only, so this is never a
   token or crypto code). Chosen by the issuer when the asset is defined.
   Per-instrument, not per-issuer or per-jurisdiction: a UK entity may
   issue a USD bond. Immutable once set — redenomination is a corporate
   action, out of scope.
2. **New invariant (ADR-0012 invariant 4): every Offering prices in its
   Asset's denomination currency.** Enforced in `publishOffering` beside
   the Σ-supply check, typed conflict on mismatch, tested. Combined with
   ADR-0011's per-currency ledger balance, the chain becomes
   single-currency **by construction** — asset → offering → ruleset limits
   → entry group — and FX stays exactly where ADR-0011 deferred it.
3. **Total value / valuation stays off the Asset.** Implied value is
   derived per offering; nominal/par value is deferred to instrument-type
   detail; a valuation is dated, sourced evidence and belongs with offering
   disclosure (or a future valuations record), never with instrument
   identity.
4. **PCP's ergonomics survive as a calculator.** The offering form may
   derive price from valuation ÷ supply (or valuation × percentage
   offered); it stores the mechanical units — price, quantity, currency —
   and may record the stated valuation as offering metadata. Same principle
   as "percentage of the asset is UX language": valuation-driven pricing is
   UX language; price × quantity is the mechanical unit.
5. **Money labels at the form edge render from the registry** (formatting
   hint for the relevant currency — today the asset's denomination,
   defaulting GBP), never a literal glyph in JSX.

**Deferred (ADR-0009 style):**

- Ruleset-limit currency selection, the asset denomination picker, and the
  offering/ruleset currency-match guard → first non-GBP offerable currency
  (alongside ADR-0011's FX triggers).

  The picker is named explicitly because "chosen by the issuer" above states
  where authority lives in the *model*; the choosing *UI* arrives with this
  trigger. Shipping it sooner would let an issuer record an asset denominated
  in a currency the platform cannot settle, whose offerings could therefore
  never be published — a dead end the model permits and the screen should not
  offer. Until then the column defaults GBP and the form says so.

  When that work lands, **the offering form derives its price currency from
  the selected asset**, so a mismatch stays unreachable for a human and the
  publish guard becomes what it should be: a backstop against the asset
  changing under a waiting draft, rather than the only thing standing between
  an issuer and an unpublishable offering.
- Nominal/par value per instrument type (equity par, bond face) → the FCA
  instrument-detail work / cap-table feature.
- Redenomination of an existing asset → corporate-actions work, if ever.
- Valuations as dated, sourced evidence records → disclosure/cap-table
  work.
- Per-jurisdiction local-currency limits (regime packs) →
  regulation-as-configuration growth, per ADR-0011.

**Consequences and sequencing.** Easier: currency mismatches across the
chain become unrepresentable rather than merely checked; future currency
work has a single anchor; the offering form can offer PCP's flow without
PCP's mutation problem. Harder: one more column and one more publish guard
— and the migration should land now, while `assets` holds demo data only.
Land as its own micro-slice after SPEC-0002 closes (not inside step 7):
migration (add column, NOT NULL DEFAULT 'GBP'), the publish guard with its
typed error and tests — including a mismatch attempt via an owner-level
write, since the UI cannot yet express a mismatch — and the form edge
rendering its default from the registry. RLS and grants are unchanged:
existing table, ADR-0010 posture inherited.

**Also carried by this micro-slice** (added 2026-08-16, after the amendment
above was written): thousands separators in `ledger`'s `formatMoney` — it
renders `£100000.00` beside token counts rendering `1,000,000`. The slice
already reaches into the formatter and the money label at the form edge, which
is exactly where that fix belongs, so it rides along rather than waiting for a
figure to be misread. It must not change `toDecimalString`, which round-trips
with `parseMoney`. See ADR-0009.
