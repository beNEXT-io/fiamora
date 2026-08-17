# SPEC-0002 — Offering builder: an asset's tokens, priced in pounds, gated by a versioned ruleset

**Status**: **delivered** · closed 2026-08-16 · approved 2026-08-15, revised against ADR-0012 · **Demo beat 3 ticked**; unblocks 5
**Related**: ADR-0005 (money/events/verdicts), ADR-0011 (multi-currency; amends 0005), ADR-0012 (issuance domain model), ADR-0004/ADR-0010 (tenancy, role separation), ADR-0002 (modular monolith), ADR-0003 (Rust later). **Iron rules**: #1 money, #2 tenancy, #3 append-only, #4 verdicts, #5 module boundaries.

## Problem

SPEC-0001 proved the rails. Step 1 of this slice put the first money on them — `ledger` now has a registry-driven money interface (PRs #26, #27). What is still missing is everything the money is *about*: `compliance` exports no functions at all, and there is no issuer, no instrument, and no offering.

ADR-0012 also changed the shape this slice builds into. The scaffold hung offerings off marketplaces with `total_tokens` inline and pointed `chain_assets` at an offering. That model has no answer to "who issued this?" or "what exactly is the instrument?" — the two questions the FCA analysis turns on. This spec now builds the asset-anchored model instead, while every affected table is still empty.

## In scope

- **Schema step first** (ADR-0012): `legal_entities` and `assets` created with RLS and grants in the same migration; `chain_assets` re-pointed to the asset; `offerings` gains `asset_id` and renames `total_tokens` → `tokens_offered`.
- **Create a LegalEntity** — the issuer of record: legal name, `entity_kind`, jurisdiction, registration ref. A **record only** (see non-goals).
- **Create an Asset** — one fungible class of security issued by exactly one LegalEntity: `instrument_type`, `total_supply` in token units.
- **Create an offering** on a marketplace: the junction of `asset_id` × `marketplace_id` × terms — name, `tokens_offered` (an allocation from supply), price **entered in pounds and stored in pence**, currency GBP.
- **Money in `ledger`** — ✅ delivered in step 1.
- **Eligibility choices compiled to a versioned ruleset** in `compliance`: allowed jurisdictions, investor categories, min/max investment. Rules as data (jsonb), not code.
- **Publish** an offering (draft → live), pinning the ruleset version it was published against.
- **Events**: `LegalEntityCreated`, `AssetCreated`, `OfferingCreated`, `OfferingPublished`, `RulesetCreated` via `ledger.recordEvent`.

## Non-goals (explicitly out — do not build)

Investor sign-up, KYC, orders, payments, ledger postings, chain settlement, portfolios. **`compliance.evaluate` itself** — beat 5 evaluates *against* the ruleset this slice produces; building both at once would design the evaluator before there is anything to evaluate. Ruleset authoring beyond a handful of fields. Fractional tokens. Editing or deleting a published offering. Secondary trading.

Newly out, from ADR-0012:

- **Verification execution.** A LegalEntity is created with `verification_status = 'unverified'` and **nothing in this slice transitions it**. Compliance owns verification truth; platform stores a projection of it. Building the KYB flow here would design the verification engine before there is anything to verify.
- **`asset_listings`.** Deferred with its trigger recorded in ADR-0012 — a tenant's second marketplace, or a secondary listing decoupled from offerings. Until then the offering's `marketplace_id` carries the venue edge.
- **Cap-table import** and **role-aware provisioning** — both deferred in ADR-0012.

**Multi-currency splits in two** (ADR-0011), and only one half is out:

- *Product* support — a currency picker, non-GBP offerings, FX — is **out**. Offerings are GBP; `isOfferable` returns GBP alone.
- *Correctness* is **required**, and delivered: scale comes from the currency registry, and the money tests run over a 0-dp and a 3-dp currency.

## Design decisions to resolve in the plan (surface, don't silently decide)

1. **Money never round-trips through a float.** `"12.50"` → `1250n` by string manipulation: validate, split, pad. `parseFloat("0.29") * 100` is `28.999…`, and that is the entire reason for iron rule #1. ✅ delivered.
1a. **The grammar is derived, not written down.** The fractional-digit limit comes from the currency's registry exponent (ADR-0011) — 2 for GBP, 3 for KWD, and a decimal point is itself invalid for a 0-digit currency like JPY. A literal `{1,2}` is the bug ADR-0011 exists to prevent. ✅ delivered.
2. **A ruleset version is immutable once minted.** `verdicts.ruleset_version` exists so a decision can be replayed years later (ADR-0005). Editing a definition an offering or verdict points at destroys that. Changing eligibility mints a **new version**; the old one stays.
3. **`offerings.ruleset_version` is a string, not a foreign key.** `platform` owns `offerings`, `compliance` owns `rulesets` (modules/README). A cross-module FK is exactly the coupling that makes extraction to a separate service expensive — the version is carried as a value, as it would be across an RPC.
4. **Publishing pins the version.** A live offering keeps the ruleset it was published against even after a newer one is activated, so beat 5's "flip a value live" is a deliberate act on a named version rather than a silent change under an existing offering.
5. **`asset_id` is a real FK; `ruleset_version` is not.** Both cross a boundary, but only one crosses a *module* boundary. `assets` and `offerings` are both `platform`-owned (ADR-0012, modules/README), so an FK is correct and the database enforces it. `rulesets` belongs to `compliance`, so that edge stays a value. The inconsistency is only apparent — the rule is about module ownership, not about foreign keys.
6. **`tokens_offered` is an allocation, not a definition.** `total_supply` on the Asset defines how much exists; each offering allocates part of it. "Percentage of the asset" is UX language — token quantity is the mechanical unit.
7. **The Σ invariant serialises on the asset row.** Σ `tokens_offered` across an asset's non-cancelled offerings ≤ `total_supply`, checked inside the transaction after `SELECT … FOR UPDATE` on the asset. Without the lock, two concurrent publishes both read the same sum and both pass. A cross-row SUM cannot be a CHECK constraint, so the lock is what makes the module-layer check honest.
8. **`verification_status`, not `kyb_status`.** `entity_kind` includes `natural_person`, whose path is KYC rather than KYB; funds need manager + fund docs. One column covers all three, and renaming it after compliance starts writing to it would not be free (ADR-0012 amended).
9. **`chain_assets.chain_ref`.** The table already carried an `asset_id` column holding the on-chain ticker. The new uuid FK takes `asset_id` — so `unique (asset_id, chain)` means "one chain token per Asset per chain", as ADR-0012 intends — and the ticker becomes `chain_ref`. Landing the constraint on the old column would have enforced something else entirely (ADR-0012 amended).

## Data / migrations

Migration **0007**, sequenced while `offerings`, `chain_assets`, `orders`, `rulesets` and `chain_transactions` are **empty** (verified before writing this revision). Order matters:

1. **Create `legal_entities`** (tenant-owned): `id`, `tenant_id`, `legal_name`, `entity_kind` ∈ company | fund | trust | partnership | public_body | natural_person, `jurisdiction`, `registration_ref`, `verification_status` (default `unverified`), `created_at`.
2. **Create `assets`**: `id`, `tenant_id`, `legal_entity_id` → `legal_entities.id`, `name`, `instrument_type` ∈ equity_share | bond_note | fund_unit | revenue_share | other, `total_supply` bigint, `created_at`. `check (total_supply > 0)`.
3. **Re-point `chain_assets`**: drop `offering_id`; rename `asset_id` (text ticker) → `chain_ref`; add `asset_id` uuid → `assets.id`; `unique (asset_id, chain)`.
4. **Alter `offerings`**: add `asset_id` uuid NOT NULL → `assets.id`; rename `total_tokens` → `tokens_offered`.
5. **Constraints carried over from the original spec**: `unique (tenant_id, version)` on `rulesets` — a version names one definition per tenant; `check (price_per_token_minor > 0)` and `check (tokens_offered > 0)` on `offerings` — a free or zero-supply offering is a data-entry error, and the database is the honest place to say so; a partial unique index enforcing **at most one active ruleset per tenant**.
6. **Security for the two new tables, in this same file** (ADR-0012 invariant 3, ADR-0010 discipline): `ENABLE` *and* `FORCE ROW LEVEL SECURITY` — the owner bypasses RLS without FORCE; a `<table>_tenant_isolation` policy comparing against `nullif(current_setting('app.tenant_id', true), '')::uuid` — without `nullif`, cleared context is an empty string and `''::uuid` raises rather than matching no rows; and `GRANT SELECT, INSERT, UPDATE, DELETE … TO fiamora_app`.

`schema.ts` stays tables-only and the security statements are hand-written into the generated migration before it is applied — the split that `apps/web/drizzle/0001_security_substrate.sql` documents, because drizzle 0.44 can express policies but not `FORCE` or grants. Extending a *generated but unapplied* migration is not editing migration history; ADR-0012 requires the table and its posture to land together.

**The pinned inventory moves by an exact, declared delta.** The previous revision of this spec said the drift guard's inventory "should be unchanged — if it is not, that is a finding". Two new tables make that instruction wrong, but the correction is to move the baseline by a *stated* amount, not to license editing the pin. Flipping it to "updating the pin is fine" would neuter the guard for precisely the slice that adds tables — any stray table could ride along unnoticed.

For this slice the expected delta to `expected` in `apps/web/src/db/__tests__/security-substrate.test.ts` is **exactly two rows**:

| table | policy | `polcmd` |
|---|---|---|
| `assets` | `assets_tenant_isolation` | `*` |
| `legal_entities` | `legal_entities_tenant_isolation` | `*` |

sorted into place — `assets` first, `legal_entities` between `ledger_entries` and `marketplaces`. **Any other difference is still a finding, not a test to update**: a third table, a renamed policy, a `polcmd` that is not `*`, or a widening. The principle is unchanged; only the baseline moves, and by a quantity written down in advance.

The `chain_assets` and `offerings` column changes touch no pin — the inventory query selects policies, not columns, and both tables already carry one.

Two guards need **no** edit, because they are computed rather than pinned: RLS enabled-and-forced, and at-least-one-policy, are both asserted over every table carrying a `tenant_id`. Both new tables fall under them the moment they exist, so a table that lands without RLS fails CI without anyone having to remember it. There is no grants *inventory* to extend either — grants are asserted negatively, on append-only tables only — which is why B12 below has to assert the new tables' grants explicitly rather than relying on a list.

### A second migration, at step 5a

B17's unique expression index on `assets` is the one piece of schema this slice adds outside step 2. It is deliberately **not** folded back into 0007/0008: those shipped before `createAsset` existed, migration history is audit evidence, and a constraint added because a domain rule was articulated later should be legible as exactly that rather than back-dated into the migration that created the table.

It adds no policy, so the pinned inventory is untouched; it is asserted with the other indexes in `issuance-schema.test.ts`.

## Module touchpoints

| Module | Gains | Notes |
|---|---|---|
| `ledger` | ✅ currency registry, `CurrencyCode`, `parseMoney`, `moneyFromMinorUnits`, `assertCurrency`, `toDecimalString`, `formatMoney`, `minorUnitExponent`, `isOfferable` | Delivered in step 1. Iron rule #1's "one rounding policy, in `ledger`", plus ADR-0011's one source of scale. Framework-free (ADR-0003). |
| `compliance` | `compileRuleset`, `activateRuleset`, `getActiveRuleset` | Its **first** exports. Owns `rulesets`. Framework-free. |
| `platform` | `createLegalEntity`, `createAsset`, `createOffering`, `publishOffering`, `listOfferings` | Owns `legal_entities`, `assets`, `offerings`. Calls the other two only via their `index.ts`. |
| `chain` | — | `chain_assets` is re-pointed by the migration; no `chain` code in this slice. |

## Acceptance criteria (all testable; failure cases mandatory)

**Delivered in step 1** — B1, B2, B3, B10 (PRs #26, #27). Restated so the slice's Definition of Done stays complete:

- **B1** ✅ `"12.50"` GBP stores exactly `1250n`; `"0.29"` stores `29n` — the float-rounding case, asserted explicitly. The same call site stores `"100"` JPY as `100n` and `"12.345"` KWD as `12345n`.
- **B2** ✅ Rejected as typed validation errors before any database round-trip, for every currency: `"12.5.0"`, `"1,250"`, `"-5"`, `"abc"`, `""`, `"1e3"`, >12 integer digits. Currency-dependent: `"12.345"` rejects for GBP and **accepts** for KWD; `"100.0"` rejects for JPY.
- **B3** ✅ No float touches money: `parseFloat`, `Number(`, `toFixed` and `Math.round` appear nowhere in `src` (one named exclusion for a session expiry), and `* 100` / `/ 100`, a literal `\d{1,2}` quantifier and literal padding widths appear nowhere outside the currency registry.
- **B10** ✅ `1250n` renders `£12.50`; the formatter round-trips with the parser for awkward values in all three currency shapes, and negatives lead with the sign in both spellings.

**Delivered in steps 2–6:**

- **B4** ✅ An offering is created as `status = 'draft'` against an existing `asset_id` and `marketplace_id`, scoped to its tenant; it appears in `listOfferings` for that tenant only, and a second tenant sees zero rows (RLS, asserted as `fiamora_app`).
- **B5** ✅ Eligibility choices compile to a ruleset with a deterministic version string; the same choices compiled twice produce one row, not two.
- **B6** ✅ Activating a ruleset deactivates the previous one, and **at most one is active per tenant** — proven by the unique index, not by application logic alone.
  - *Selection model revised by ADR-0016*: rulesets became a library and the one-active index was dropped. What is recorded here is what was delivered.
- **B7** ✅ A published offering keeps its pinned `ruleset_version` after a newer ruleset is activated.
- **B8** ✅ Publishing an offering with no active ruleset is refused with a typed domain error surfaced cleanly, not a 500.
  - *Selection model revised by ADR-0016*: one refusal became three — no selection, unknown version, archived version.
- **B9** ✅ `LegalEntityCreated`, `AssetCreated`, `OfferingCreated`, `OfferingPublished` and `RulesetCreated` each append exactly one event with a deterministic reference; a repeat call de-duplicates (the `recordEvent` idempotency contract).
- **B11** ✅ Module boundaries hold: `platform` imports `ledger`/`compliance` only via `index.ts`; neither `ledger` nor `compliance` imports Next.js or React; `fiamora-reviewer` passes.
  - `module-boundaries.test.ts` makes this mechanical for the **accidental** case — deep imports, relative smuggling, foreign tables, namespace schema imports, framework imports, and README drift, each proven against a planted violation.
  - **It is not a guarantee against a deliberate break, and says so in its own docblock.** `db.query.<table>` and raw SQL reach another module's tables with no import statement, so no import scan can see them. That remains reviewer-enforced until the structural fix lands (ADR-0009).
- **B12** ✅ *(new)* `legal_entities` and `assets` enter the substrate with the posture the 15 policies across 13 tables already there have, and it is proven **two ways, not one** — a pin says the posture is *declared*, a cross-tenant read says it is *enforced*:
  - **Declared** — the pinned policy inventory gains exactly the two rows named in Data/migrations, each `*` (ALL) and tenant-scoped, in sort position. Any other delta fails the slice.
  - **Enforced** — as `fiamora_app`, a cross-tenant read of `legal_entities` and `assets` returns **zero rows** where the owner role can see the seeded rows: the same class of proof PR1 set the standard with. Plus `has_table_privilege` reporting exactly `SELECT, INSERT, UPDATE, DELETE` on each — no more, no less, and no ownership.
  - Both from migration 0007, not a follow-up. Mutation-free (CLAUDE.md workflow 3): assert the privilege, never attempt the forbidden act.
- **B13** ✅ *(new)* Σ `tokens_offered` across an asset's **published** offerings — `live | paused | completed` — ≤ `total_supply`, refused with a typed error when exceeded. Enforced at `publishOffering`, inside the `SELECT … FOR UPDATE` transaction.
  - **Drafts are excluded deliberately.** An operator may sketch more than exists; publishing is where reality is enforced. Counting drafts would let a tenant's own unpublished sketches refuse a legitimate offering.
  - **`completed` contributes its full `tokens_offered`, deliberately conservative.** It becomes sold-not-offered once order data exists to say how much actually moved — next spec. Until then, over-counting refuses a legitimate offering where under-counting would permit an oversell, and that is the right way round.
  - **There is no `cancelled` status**, and none is added here: an enum value no code path can set is worse than none at all. It arrives with the cancel feature, together with its Σ exclusion (ADR-0009).
  - **The proof is the concurrent test.** Sequential tests prove arithmetic; only racing transactions prove the lock. Four publishes contend for one asset's supply and exactly one wins.
- **B14** ✅ *(new)* `chain_assets` references `assets`, not `offerings`: `offering_id` is gone, `unique (asset_id, chain)` holds, and the on-chain ticker lives in `chain_ref`.
- **B15** ✅ *(new)* A LegalEntity is a record only: created with `verification_status = 'unverified'`, and no code path in this slice transitions it. Asserted by test, because the tempting next step is to wire a status flip that would quietly become the verification engine.
- **B16** ✅ *(new)* One entity per registration: `legal_entities` refuses a duplicate `(tenant_id, jurisdiction, registration_ref)`, allows the same ref under a different jurisdiction — a company number is only unique within the register that issued it — and allows any number of natural persons, who have none. Scoped per tenant deliberately: two operators onboarding the same company is legitimate, and cross-tenant dedup would cut against the isolation model.
  - **The registration ref is canonicalised at the module boundary** before insert — whitespace **removed** (not merely collapsed) and upper-cased — so `"12345678"`, `" 12345678 "` and `"1234 5678"` are one entity rather than three. Punctuation is deliberately left alone: some registers use it meaningfully, and folding `"SC-123456"` into `"SC123456"` would merge references this platform has no authority to declare equal. The index only dedups exact strings, so without this the constraint is satisfied by spelling rather than by identity. A duplicate-spelling test proves it.
  - The index lands in **step 2**; the canonicaliser is **step 3** work, with `createLegalEntity`. Recorded here so step 3 cannot quietly skip it.
- **B17** ✅ *(step 5a, delivered)* **One issuer cannot hold two asset classes with the same display name.** This is a domain rule, not double-submit armour: an issuer with two "Ordinary Shares" makes the asset picker ambiguous, the cap table unreadable, and every statement that names an asset unciteable. Double-submit protection is a consequence, not the justification — which is what earns it a migration of its own.
  - **Shape**: an *additional* unique expression index on `(tenant_id, legal_entity_id, lower(name))`. The surrogate uuid primary key stays exactly as it is — this is never a composite PK. Case-insensitive by the same principle as B16's registration ref: canonicalise before you make something unique, or the constraint is satisfied by spelling. `"Ordinary Shares"` and `"ordinary shares"` are one asset class.
  - **Behaviour**: `createAsset` adopts the pattern approved for `createLegalEntity`. On collision, an identical payload after normalisation returns `{ assetId, created: false }` idempotently; a differing payload throws a typed `AssetNameTaken` carrying the existing id. Both branches tested, including case-variant names.
  - **Drift guard**: the pinned policy inventory does **not** change — it selects from `pg_policy`, and an index is not a policy. The new index is asserted alongside the others in `issuance-schema.test.ts`. Stated because "update the expected delta" is the natural assumption here and would send someone editing a list that has nothing to say about indexes.

## Testing plan

**Unit**: money (✅ done); ruleset compilation and version determinism; the Σ check's arithmetic in isolation.

**Integration (real Postgres as `fiamora_app`)**: tenant scoping of the two new tables and of offerings (B4, B12); the one-active-ruleset index (B6); the pinned version (B7); event idempotency (B9); the Σ invariant including the concurrent case (B13); the `chain_assets` shape (B14).

**Security tests stay mutation-free** (CLAUDE.md workflow 3): assert the privilege, never attempt the forbidden act — if the property regresses, the attempt *succeeds* and corrupts the thing under test. Prove they can fail before trusting them.

**Smoke**: extend the existing run — create an entity and asset, create an offering through the form, publish it, and assert the price renders as pounds on the page.

## Definition of Done

All B-criteria met and CI green; demo beat 3 runnable locally end to end; the money path has no float anywhere; `compliance` has a real interface for the first time; the new tables carry RLS and grants from their creating migration; spec updated if scope changed; `fiamora-reviewer` and founder review before merge.

## Step breakdown (one checkpoint per PR)

1. ✅ **Money in `ledger`** — the currency registry, parse, format, the full rejection table across three currency shapes, and the no-floats/no-literal-scale assertions. Delivered (PRs #26, #27).
2. **Schema (ADR-0012)** — migration 0007, `schema.ts` tables, the drift-guard inventory update, B12 and B14. No module code: the tables land correct before anything writes to them.
3. **`platform.createLegalEntity` / `createAsset`** + events + B15.
4. **Ruleset compilation in `compliance`** + B5, B6.
5. **`platform.createOffering` / `publishOffering`** + the Σ invariant (B13), pinning (B7), typed errors (B8), events (B9).
5a. ✅ **Asset name uniqueness** — migration 0009, `createAsset`'s conditional branch, and B17's tests. Numbered 5a rather than renumbering the rest, so existing references to "step 6" keep meaning the UI.
6. **UI**: entity → asset → ruleset → offering on the issuer's surface, price entered in pounds; published offerings listed **there**. **The public page never lists offerings — see ADR-0013.** Depended on 5a, now satisfied — a form is exactly where double-submits come from, and wiring one to a table with no natural key would have built the duplicate in.
7. **Tests, review pass, spec closeout.**

## Open questions for the founder

- **Which eligibility fields for the demo?** Proposed minimum: allowed jurisdictions (multi-select), investor category (retail / professional / elective professional), min and max investment per investor. Enough for beat 5 to flip a jurisdiction live and show a refusal with reason codes.
- **Version string format.** Proposed `YYYY-MM-DD.N` per tenant, matching the schema comment. Human-readable in a regulator conversation, which is where it will be read.
- **Does the demo need more than one asset per entity?** One entity with one asset is the shortest path through beat 3; a second asset would demonstrate the hierarchy ADR-0012 introduces, at the cost of a longer script.
