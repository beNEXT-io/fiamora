# ADR-0010 — Database role separation (least-privilege, RLS-subject app role)

**Status**: accepted · 2026-08-12
**Related**: ADR-0004 (RLS tenancy), ADR-0005 (append-only events/verdicts), iron rules #2 (tenancy), #3 (append-only).

## Context

Row-level security is our tenant-isolation mechanism (ADR-0004). But Postgres exempts privileged roles from RLS: **superusers bypass RLS always, and a table's owner bypasses it unless `FORCE ROW LEVEL SECURITY` is set.** The default role created by the local docker-compose (`fiamora`) and by the CI `postgres` image is a **superuser**. If the application — or the isolation tests — connect as that role, RLS is silently a no-op: cross-tenant isolation is not actually enforced, and any test that claims to prove it is meaningless (a false pass, or a confusing false fail).

This must be settled once, as a standing posture, not per slice — every future slice and the eventual Rust services inherit it.

## Decision

Separate database roles by duty, in every environment (local, CI, deployed):

- **Admin / migration role** (the table owner) runs DDL and defines RLS policies. Used only by `drizzle-kit` migrations, never by running application code.
- **Runtime application role `fiamora_app`** — `LOGIN`, `NOSUPERUSER`, `NOBYPASSRLS`, and **not** the table owner — is the **only** role the application and the integration tests connect as. It holds least-privilege grants: `SELECT/INSERT/UPDATE/DELETE` on mutable tables as needed, and **`SELECT, INSERT` only** on append-only tables (`events`, `verdicts`). That grant *is* how the append-only rule (ADR-0005 / iron rule #3) is enforced at the database layer.
- **`FORCE ROW LEVEL SECURITY`** stays on all tenant-scoped tables as defence-in-depth (covers any future case where the app role coincides with an owner).
- Every environment wires **two connection strings**: an admin URL for migrations, an app URL for the running app and the tests.

## Consequences

- **Easier**: RLS is genuinely enforced and genuinely testable; append-only is enforced by grant rather than convention; least privilege shrinks the blast radius of any app-layer compromise — the posture the target architecture and an FCA reviewer will expect.
- **Harder**: two roles and two connection strings to manage per environment; migrations and runtime use different credentials; secrets management carries both.
- **Trigger**: when the Rust financial core is extracted (ADR-0003), it gets its own least-privilege role against the ledger database on this same principle. Application code uses a superuser in **no** environment, ever.
