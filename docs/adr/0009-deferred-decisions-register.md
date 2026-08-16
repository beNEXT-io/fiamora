# ADR-0009 — Deferred, not rejected
**Status**: accepted · 2026-08-12

Deliberately deferred from the target architecture, with their triggers:

- D2 banking/client-money partner — trigger: phase 2 build start. Longest
  lead time; conversations begin before code does.
- D3 key custody layer (HSM vs MPC vendor; verify KMS ed25519 vs CloudHSM
  EdDSA) — trigger: first real custody key. Testnet env keys until then.
- D5 protobuf contracts — trigger: second consumer of any module interface.
- D6 venue mechanism (auctions vs quote board) — trigger: phase 3 scoping.
- D7 DSS vs partner — trigger: licensing decision ~Q1 2027.
- Ops console with SSO/roles — trigger: first non-founder operator.
- SQS/outbox, OpenTofu multi-env, OTel vendor — triggers per ADR-0002/0007.
- Multi-currency operations (ADR-0011, which records all three in full) — the
  FX subsystem, trigger: first cross-currency flow or first non-GBP offering;
  per-currency client-money accounts and CASS reconciliation, trigger: phase 2,
  when the platform holds client money; the currency allow-list expansion
  process, trigger: first customer demand for non-GBP settlement. Currency
  *correctness* is explicitly NOT deferred — it shipped with the registry,
  because retrofitting it once real amounts exist is data surgery.
- ~~A shared driver-error log helper~~ — **DONE** in the denomination
  micro-slice, 2026-08-16. Its escape hatch fired exactly as written: catching
  `OfferingCurrencyMismatchError` at publish put that slice inside one of the
  seven copies, so it was extracted there rather than waiting for the sweep.
  Now `logDriverError(module, operation, cause)` in `src/app/_lib/log.ts`, with
  the narrowing — and the two separate reasons `detail` and `message` are both
  excluded — stated once instead of seven times.
- ~~Thousands separators in `formatMoney`~~ — **DONE** in the denomination
  micro-slice, 2026-08-16. Grouped in `ledger`'s formatter where ADR-0011 puts
  all money formatting, and deliberately NOT in `toDecimalString`, which
  round-trips with `parseMoney` and pre-fills form fields — grouping there
  would make every pre-filled amount unparseable on resubmit. That asymmetry is
  now asserted directly rather than left as a comment. Superseded by the entry
  below, which is the same subject framed correctly.
- Retrofit the ISO 4217 **shape** CHECK onto the four older currency columns —
  `offerings.currency`, `orders.currency`, `ledger_entries.currency` and
  `ledger_accounts.currency`. `assets.denomination_currency` was born with
  `CHECK (… ~ '^[A-Z]{3}$')` in migration 0010; the four that predate it are
  guarded only by application code, so `char(3)` will hold `'gbp'`, `'GB '` or
  `'x1!'` if anything ever writes one — and `platform`'s
  `normaliseStoredCurrency` is currently the ONLY thing standing between that
  and two spellings of one currency comparing as two currencies.

  It constrains the **shape**, never the set: `^[A-Z]{3}$` names no currency, so
  it adds no second copy of the registry (ADR-0011) to drift from. `'XYZ'` still
  passes the database and is still refused by `assertCurrency`, which keeps
  adding a currency an application decision rather than a migration. That
  division is why this is cheap enough to be one small sweep.

  `ledger_accounts.currency` is nullable, so its constraint reads
  `currency is null or currency ~ '^[A-Z]{3}$'` — the others are NOT NULL.
  Each needs its existing rows checked first: `ADD CONSTRAINT` validates
  immediately, so a single non-conforming row fails the migration. Trigger:
  **scheduled — the leftovers sweep**, the next small named PR. Not a trigger
  waiting on an event: the argument for doing it is already made, and every
  slice that adds a currency column without it widens the gap.
- Locale-driven display formatting at the edge — the grouping that shipped
  above uses a comma for every currency, and that is an **en-GB operating
  default, not a property of the currency**. Grouping is reader-locale truth:
  a German reader writes `1.000.000,00` for USD, and an Indian reader groups
  any currency in lakhs and crores. So it does not belong in the currency
  registry beside the exponent — the exponent is a fact about the money, the
  separator is a fact about who is reading it. Per-currency grouping hints in
  the registry would be six speculative guesses that are still wrong for the
  first reader who is not British. What eventually belongs there is a locale
  parameter on the formatter, resolved at the edge from the request; the
  exponent stays in the registry regardless. Trigger: the first non-en-GB
  audience, or any i18n work.
- Module-boundary enforcement that a determined developer cannot walk around —
  a per-module schema-scoped db executor (so `db.query.offerings` simply does
  not exist inside `ledger`), plus module-graph analysis for the import side
  (eslint-plugin-boundaries or dependency-cruiser). `module-boundaries.test.ts`
  reads import statements, which catches the accidental break and nothing more:
  `db` is built as `drizzle(pool(), { schema })` with the whole schema
  attached, so another module's table is reachable with no import at all, and
  raw `sql` names tables as text. Found by adversarially probing the guard —
  it stayed green with a planted cross-module read. Trigger: the first
  extraction of `ledger` or `compliance` to a service (ADR-0003), when the
  boundary stops being advisory; or sooner if a real violation ships.
- Cancel an offering — the `cancelled` status value and its exclusion from the
  supply sum land **together with the feature**, not before it. SPEC-0002 step 5
  enforces Σ `tokens_offered` over `live | paused | completed`; adding a fourth
  status now would put a value in the enum that no code path could set, which
  reads as an unimplemented feature rather than a deliberate omission. Trigger:
  the first requirement to withdraw a published offering.
- Magic-link sign-in — trigger: a real need to sign in on a different device or
  browser from the one that asked. Deferred during SPEC-0001 step 4b in favour
  of Cognito's **native** email one-time code, which needs no Lambda triggers;
  magic links need three, plus KMS and SES (ADR-0008 amendment). The seam
  already models "start, then complete with an opaque continuation", so reviving
  this is a provider change, not an interface change.

When a trigger fires, write the ADR that un-defers it and update CLAUDE.md.
