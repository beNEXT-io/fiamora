# ADR-0005 — Money as bigint minor units; append-only events; logged verdicts
**Status**: accepted · 2026-08-12 · amended by ADR-0011 (multi-currency)

Money: bigint minor units + ISO 4217 currency, everywhere, including UI form
handling (parse at the edge, once). Ledger entries are balanced double-entry
legs grouped by entry_group_id with caller idempotency references.
events and verdicts tables are INSERT-only (UPDATE/DELETE revoked in the
migration); corrections are reversing entries. Every investor-facing gate
goes through compliance.evaluate and persists a verdict with its full input
context and ruleset version — the audit trail is a feature, demoed in
demo-script step 5.

Multi-currency: the currency code on every amount is load-bearing, not
decoration — currency semantics (registry-driven minor-unit exponents, the
single-currency-per-transaction invariant, FX, and GBP as operating default
rather than code assumption) are governed by ADR-0011.
