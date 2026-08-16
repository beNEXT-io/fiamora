# ADR-0015 — Referential integrity under RLS: FKs everywhere, composite same-tenant keys, values only for pinned history

**Status**: accepted · 2026-08-16 · amends ADR-0004 (which specified the column-plus-policy discipline and was silent on foreign keys)
**Related**: ADR-0004 (tenancy/RLS), ADR-0010 (roles — the bypass paths this ADR guards), ADR-0012 (the edges being constrained), ADR-0014 ("born complete" includes these constraints), ADR-0003 (extraction, the only place FKs are ever dropped).

## Context

`tenant_id` appears on every scoped table with no foreign key — a scaffold
convention with no recorded decision behind it (verified: no ADR or schema
comment argues FKs away). Under RLS the absence is worse than in an ordinary
schema. App-role writes don't need the FK: the `WITH CHECK` policy already
pins `tenant_id` to the session GUC. But the writers RLS does **not** police
— the BYPASSRLS role the tests use, superuser fixes, migration seeds, or a
session bug that sets the GUC to a well-formed-but-nonexistent uuid
(`withTenant` validates format, not existence) — can write a row that is not
merely orphaned but **invisible**: no tenant context will ever match it. The
FK is the only layer that can refuse that write, and it guards precisely the
paths RLS cannot.

Separately, single-column FKs prove *existence*, not *co-tenancy*: nothing in
the database stops `offerings.asset_id` referencing another tenant's asset —
today that is module-layer behaviour (the code looks the parent up under its
own tenant context first). House doctrine says convert behaviour into
constraint where the database can express it. And cross-module reference
style was ad hoc — `ruleset_version` deliberately a value, while other edges
were FKs — with no written rule.

## Decision

1. **Every `tenant_id` gains `REFERENCES tenants (id)`** (ON DELETE NO
   ACTION — tenants are never hard-deleted in a regulated platform). The
   FK-checks-bypass-RLS existence-oracle objection is moot from app paths:
   `WITH CHECK` refuses a foreign tenant id before any FK could be probed.
2. **Composite same-tenant keys on security-relevant edges.** Parents gain
   `UNIQUE (tenant_id, id)`; children reference
   `(tenant_id, parent_id) → parent (tenant_id, id)`, making a cross-tenant
   reference unrepresentable rather than merely unreached. Post-prune edges:
   `assets → legal_entities`, `offerings → assets`,
   `offerings → marketplaces`. Recreated tables adopt the same at birth
   (`orders → offerings`, `ledger_entries → ledger_accounts`,
   `chain_assets → assets`). Edges to `users` stay single-column — `users`
   is global identity and carries no `tenant_id` by design.
3. **The value-not-FK rule, written down**: inside the shared database,
   references are foreign keys. A reference stays a value only for **pinned
   history** — a snapshot meant to be replayed against an immutable version
   regardless of what happens to its source — with the reason stated on the
   column. `offerings.ruleset_version` is the canonical case and keeps it.
   `orders.verdict_id` is decided at recreation: the default under this rule
   is an FK (verdicts are append-only, so the reference can never dangle);
   if SPEC-0003 finds a reason otherwise, it goes on the column.
   Extraction (ADR-0003) drops FKs at its boundary in the extraction
   migration, when extraction actually happens — never speculatively before.
4. **Proofs are constraint proofs, not behaviour proofs.** Owner/BYPASSRLS
   level: an insert with a nonexistent `tenant_id` is refused; an offering
   referencing another tenant's asset is refused (the composite key's reason
   to exist). Both bypass the module layer deliberately — the same standard
   as B6 and the denomination mismatch test.
5. **Pin the class.** The drift guard gains an FK-catalogue assertion
   beside the policy inventory — the same instinct as the currency-CHECK
   catalogue guard: a future table missing its tenant FK is a test failure,
   not a review hope.
6. **One migration, post-prune**, on near-empty tables; `ADD CONSTRAINT`
   validates immediately, which is fine at this scale — assert zero
   violating rows first, as the CHECK retrofit did.

## Consequences

- **Easier**: the invisible-row class is dead; cross-tenant references are
  unrepresentable on the edges that matter; the ER diagram's edges are real;
  ADR-0014's "born complete" has a precise meaning for every future table;
  reviewers stop having to remember — the catalogue guard remembers.
- **Harder**: parents carry one extra unique index `(tenant_id, id)`;
  composite FKs are wordier in drizzle; inserts pay a lookup into a tiny,
  cache-hot `tenants` table. All trivial at any scale this platform will
  see before extraction.
