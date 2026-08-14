# SPEC-0002 — Offering builder: price in pounds, stored in pence, gated by a versioned ruleset

**Status**: draft, for founder review · **Demo beats advanced**: 3 (and unblocks 5)
**Related**: ADR-0005 (money/events/verdicts), ADR-0011 (multi-currency; amends 0005), ADR-0002 (modular monolith), ADR-0003 (Rust later). **Iron rules**: #1 money, #2 tenancy, #3 append-only, #4 verdicts, #5 module boundaries.

## Problem

SPEC-0001 proved the rails: auth, tenancy, RLS, module boundaries, migrations, CI. Nothing has ridden them yet. `compliance` and `chain` export **nothing at all**, and `ledger` exports only `recordEvent` — so the two modules that will be rewritten in Rust (ADR-0003) have no interface to rewrite.

This slice is the first to touch **money** and the first to touch **compliance**. It is where iron rules #1 and #4 stop being aspirations.

## In scope

- **Create an offering** on a marketplace: name, total tokens, price **entered in pounds and stored in pence**, currency GBP.
- **Money parsing and formatting in `ledger`** — the one place iron rule #1 permits a rounding policy, and (ADR-0011) the one place minor-unit scale is known. String-based; `parseFloat` appears nowhere.
- **Eligibility choices compiled to a versioned ruleset** in `compliance`: allowed jurisdictions, investor categories, min/max investment. Rules as data (jsonb), not code.
- **Publish** an offering (draft → live), pinning the ruleset version it was published against.
- **Events**: `OfferingCreated`, `OfferingPublished`, `RulesetCreated` via `ledger.recordEvent`.

## Non-goals (explicitly out — do not build)

Investor sign-up, KYC, orders, payments, ledger postings, chain settlement, portfolios. **`compliance.evaluate` itself** — beat 5 evaluates *against* the ruleset this slice produces; building both at once would design the evaluator before there is anything to evaluate. Ruleset authoring beyond a handful of fields. Fractional tokens. Editing or deleting a published offering. Secondary trading.

**Multi-currency splits in two** (ADR-0011), and only one half is out:

- *Product* support — a currency picker, non-GBP offerings, FX conversion — is **out**. Offerings are GBP; `isOfferable` returns GBP alone.
- *Correctness* is **required**. Minor-unit scale comes from the currency registry, never a literal, and the money tests run over a 0-dp and a 3-dp currency. This costs a day now and is data surgery later, which is the same argument as the events idempotency key.

## Design decisions to resolve in the plan (surface, don't silently decide)

1. **Money never round-trips through a float.** `"12.50"` → `1250n` by string manipulation: validate, split, pad. `parseFloat("0.29") * 100` is `28.999…`, and that is the entire reason for iron rule #1.
1a. **The grammar is derived, not written down.** The fractional-digit limit comes from the currency's registry exponent (ADR-0011) — `^\d{1,12}(\.\d{1,N})?$` where N is 2 for GBP, 3 for KWD, and where a decimal point is itself invalid for a 0-digit currency like JPY. A literal `{1,2}` here is the bug ADR-0011 exists to prevent.
2. **A ruleset version is immutable once minted.** `verdicts.ruleset_version` exists so a decision can be replayed years later (ADR-0005). Editing a definition an offering or verdict points at destroys that. Changing eligibility mints a **new version**; the old one stays.
3. **`offerings.ruleset_version` is a string, not a foreign key.** `platform` owns `offerings`, `compliance` owns `rulesets` (modules/README). A cross-module FK is exactly the coupling that makes extraction to a separate service expensive — the version is carried as a value, as it would be across an RPC.
4. **Publishing pins the version.** A live offering keeps the ruleset it was published against even after a newer one is activated, so beat 5's "flip a value live" is a deliberate act on a named version rather than a silent change under an existing offering.

## Data / migrations

`offerings` and `rulesets` already exist with RLS forced and policies from migration 0001. The migration adds:

- `unique (tenant_id, version)` on `rulesets` — a version names one definition per tenant.
- `check (price_per_token_minor > 0)` and `check (total_tokens > 0)` on `offerings` — a free or zero-supply offering is a data-entry error, and the database is the honest place to say so.
- Partial unique index enforcing **at most one active ruleset per tenant**.

No new tables. No new policy shapes, so the drift guard's pinned inventory should be unchanged — if it is not, that is a finding, not a test to update.

## Module touchpoints

| Module | Gains | Notes |
|---|---|---|
| `ledger` | currency registry, `CurrencyCode`, `parseMoney`, `moneyFromMinorUnits`, `assertCurrency`, `toDecimalString`, `formatMoney`, `minorUnitExponent`, `isOfferable` | Iron rule #1's "one rounding policy, in `ledger`", plus ADR-0011's one source of scale. `Money.currency` is a `CurrencyCode`, so the two constructors are the only ways in. Framework-free (ADR-0003). |
| `compliance` | `compileRuleset`, `activateRuleset`, `getActiveRuleset` | Its **first** exports. Owns `rulesets`. Framework-free. |
| `platform` | `createOffering`, `publishOffering`, `listOfferings` | Owns `offerings`. Calls the other two only via their `index.ts`. |
| `chain` | — | Untouched. |

## Acceptance criteria (all testable; failure cases mandatory)

- **B1** `"12.50"` GBP stores exactly `1250n`. `"0.29"` stores `29n` — the float-rounding case, asserted explicitly. The same call site stores `"100"` JPY as `100n` (not `10000n`) and `"12.345"` KWD as `12345n`.
- **B2** Rejected as typed validation errors, before any database round-trip: `"12.5.0"`, `"1,250"`, `"-5"`, `"abc"`, `""`, `"1e3"`, and a value exceeding 12 integer digits — for every currency. Currency-dependent: `"12.345"` rejects for GBP and **accepts** for KWD; `"100.0"` rejects for JPY, where a decimal point is malformed rather than merely over-precise.
- **B3** No float ever touches money: a test asserts `parseFloat`, `Number(` and `toFixed` appear nowhere in `ledger`'s money path or in `platform`'s offering path, and that `* 100` / `/ 100` appears nowhere outside the currency registry (ADR-0011 §1). Filesystem assertions, like `seam-boundary.test.ts`; both must be shown to fail before they are trusted.
- **B4** An offering is created with `status = 'draft'`, scoped to its tenant; it appears in `listOfferings` for that tenant only, and a second tenant sees zero rows (RLS, asserted as `fiamora_app`).
- **B5** Eligibility choices compile to a ruleset with a deterministic version string; the same choices compiled twice produce one row, not two.
- **B6** Activating a ruleset deactivates the previous one, and **at most one is active per tenant** — proven by the unique index, not by application logic alone.
- **B7** A published offering keeps its pinned `ruleset_version` after a newer ruleset is activated.
- **B8** Publishing an offering with no active ruleset is refused with a typed domain error surfaced cleanly, not a 500.
- **B9** `OfferingCreated`, `OfferingPublished` and `RulesetCreated` each append exactly one event with a deterministic reference; a repeat call de-duplicates (the `recordEvent` idempotency contract).
- **B10** Money is displayed as it was entered — `1250n` renders `£12.50` — and the formatter round-trips with the parser for a table of awkward values (`0.01`, `0.99`, `1000000.00`), in each of the three currency shapes: `100n` JPY renders `¥100` with no decimal point, `1n` KWD renders `KWD 0.001`.
- **B11** Module boundaries hold: `platform` imports `ledger`/`compliance` only via `index.ts`; neither `ledger` nor `compliance` imports Next.js or React; `fiamora-reviewer` passes.

## Testing plan

**Unit**: money parsing and formatting, including every rejection in B2 and the round-trip table in B10 — each run over GBP (2 minor-unit digits), JPY (0) and KWD (3), so a registry lookup is distinguishable from a hardcoded 2; ruleset compilation and version determinism. **Integration (real Postgres as `fiamora_app`)**: tenant scoping of offerings (B4), the one-active-ruleset index (B6), the pinned version (B7), event idempotency (B9). **Smoke**: extend the existing run — create an offering through the form, publish it, and assert the price renders as pounds on the page.

## Definition of Done

All B-criteria met and CI green; demo beat 3 runnable locally end to end; the money path has no float anywhere; `compliance` has a real interface for the first time; spec updated if scope changed; `fiamora-reviewer` and founder review before merge.

## Suggested step breakdown (one checkpoint per PR)

1. **Money in `ledger`** — the currency registry, parse, format, the full rejection table across all three currency shapes, and the no-floats/no-literal-scale assertions. Nothing else depends on anything else here, and it is the highest-risk correctness in the slice.
2. **Ruleset compilation in `compliance`** + migration (unique version, one-active index) + tests.
3. **`platform.createOffering` / `publishOffering`** + events + typed errors.
4. **UI**: offering form on the marketplace surface, price entered in pounds; published offerings listed.
5. **Tests, review pass, spec closeout.**

## Open questions for the founder

- **Which eligibility fields for the demo?** Proposed minimum: allowed jurisdictions (multi-select), investor category (retail / professional / elective professional), min and max investment per investor. Enough for beat 5 to flip a jurisdiction live and show a refusal with reason codes.
- **Version string format.** Proposed `YYYY-MM-DD.N` per tenant, matching the schema comment. Human-readable in a regulator conversation, which is where it will be read.
- **Does an offering belong to a marketplace or a tenant?** The schema says both (`marketplace_id` and `tenant_id`). Assumed: created within one marketplace, which is what the demo shows.
