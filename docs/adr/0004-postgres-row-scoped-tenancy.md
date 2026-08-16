# ADR-0004 — Postgres with row-scoped tenancy (tenant_id + RLS)
**Status**: accepted · 2026-08-12 · amended 2026-08-16 by ADR-0015 (foreign keys, which this ADR never specified)

One Postgres database; every tenant-scoped table carries tenant_id with an
RLS policy checking current_setting('app.tenant_id'). App code uses the
withTenant executor exclusively. Chosen over schema-per-tenant for 0a
because it keeps local dev and migrations trivial; schema-per-tenant (or
database-per-tenant for flagship customers) remains open at scale — the
tenant_id discipline makes either migration mechanical. MongoDB rejected
outright: the reference platform (PCP) demonstrates the failure modes for
relational financial data.
