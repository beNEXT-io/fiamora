# ADR-0005 — Money as bigint minor units; append-only events; logged verdicts
**Status**: accepted · 2026-08-12 · amended by ADR-0011 (multi-currency) · **amended 2026-08-19 (grant verdicts carry no ruleset version)**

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

---

## Amendment, 2026-08-19 — grants carry no ruleset version

This ADR requires a verdict to persist "its full input context and ruleset
version". SPEC-0003 step 3 introduces verdicts for which the second half has no
honest answer, so the shape is amended rather than satisfied by inventing one.

**Two families, one table.** Ruleset-judged actions (`VIEW_OFFERING`, `INVEST`,
…) are measured against a tenant's compiled ruleset and pin its version, exactly
as before. **Grant actions (`GRANT_*`) are measured against the platform's own
gating rules** — was the invitation still valid, did verification clear — and a
tenant's compiled ruleset has no opinion on either. Their `ruleset_version` is
**NULL**, and the full-context snapshot plus the reason codes carry the evidence.

Pinning some ambient "current policy" version would put a number in the audit
trail that answers no question anyone will ask, which is worse than recording
that there was no ruleset.

**Enforced as a biconditional, in both layers.** In SQL:

```sql
CHECK ((action LIKE 'GRANT\_%') = (ruleset_version IS NULL))
```

and mirrored at the module boundary as a discriminated union on action kind, so
the compiler refuses a grant carrying a version and refuses a ruleset-judged
action missing one. `=` rather than an implication deliberately: a one-way check
would let the second case through, and a verdict that cannot say what it was
judged against is not evidence of anything.

**The CHECK keys on the prefix, never an enumerated list of action names.** The
database constrains the FORM; the registry in `compliance` constrains the
MEANING. A new grant action must not require a migration to become expressible.

**Deferred, with a trigger** (ADR-0009): a *versioned platform-policy* pin, so a
grant could name the logic version that judged it. The trigger is an auditor
asking which version judged a grant — at which point we pin something real,
rather than a hand-bumped constant nobody remembers to bump.
