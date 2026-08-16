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
- A shared driver-error log helper — the `catch (cause) { const { name, code,
  constraint } = cause; console.error(…) }` block is copied seven times across
  five files. The narrowing exists so a driver error's bound values stay out of
  the log, and review found `message` had been leaking them: drizzle wraps every
  query error in `DrizzleQueryError`, whose message is `Failed query: <sql>
  params: <values>`. Fixing that meant editing five copies by hand, which is the
  argument — a safety fix applied five times is one that gets missed the sixth.
  One `logDriverError(module, operation, cause)` instead.
  **Scheduled: the leftovers sweep** — a small named PR after the denomination
  micro-slice, carrying this and anything else the SPEC-0002 closeout surfaced
  without a home. Not a trigger: a trigger waits for an event that may never
  come, and this one is already overdue. If the denomination slice ends up
  editing those catch blocks anyway — it will, to catch the new denomination
  mismatch error — do it there instead and strike this entry.
  (Not flagged during step 6; noticed at closeout.)
- Thousands separators in `formatMoney` — it renders `£100000.00` while token
  counts alongside it render `1,000,000` via `toLocaleString`. Inconsistent on a
  screen showing financial figures, and the offering page shows both on one
  line. Grouping is a formatter decision inside `ledger` (ADR-0011 puts all
  money formatting there), not something the UI may do for itself, and it must
  not change `toDecimalString`, which round-trips with `parseMoney`.
  **Scheduled: the denomination micro-slice** (ADR-0012 amendment 2026-08-16),
  which already reaches into the same two places — `ledger`'s formatter and the
  money label at the form edge — so this rides along rather than waiting for a
  screen to be misread. Flagged in PR #34 and nowhere durable until PR #38.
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
