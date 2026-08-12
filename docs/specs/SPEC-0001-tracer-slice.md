# SPEC-0001 — Tracer slice: issuer sign-in → branded marketplace

**Status**: ready to plan · **Demo beats advanced**: 1, 2
**Related**: ADR-0002 (modular monolith), ADR-0004 (RLS tenancy), ADR-0005 (money/events/verdicts), ADR-0008 (Cognito OIDC). **Iron rules**: #2 tenancy, #3 append-only, #5 module boundaries, #6 verified identity.

## Problem

Nothing is wired end to end yet. This slice is the walking skeleton: it proves **auth + tenancy + row-level isolation + module boundaries + migrations + tests + CI** all work together, using the smallest real feature that touches all of them — an issuer signs in and stands up a branded marketplace that a visitor can see. Everything after this is a vertical slice on proven rails; this slice de-risks the rails themselves.

## In scope

- **Issuer sign-in** via Cognito **email magic link** (ADR-0008), consumed as a standard OIDC IdP behind the server/BFF boundary.
- **Tenant auto-provision** on first sign-in (idempotent), with the user as `owner` membership.
- **Marketplace create + read**: name, slug, branding (logo URL + primary colour). Nothing more.
- **Public marketplace page** at `/m/[slug]` rendering the branding for anonymous visitors.
- **Tenancy hardened** (the P0): `withTenant` parameter-bound + UUID-validated; RLS enabled and **FORCED** on every tenant-scoped table; append-only grants applied to `events` and `verdicts`.
- **Audit seed**: `TenantCreated` and `MarketplaceCreated` written to the append-only `events` table via `ledger.recordEvent` — this also proves the platform→ledger module boundary and the append-only grant.

## Non-goals (explicitly out — do not build)

Offerings, orders, KYC, payments, chain/token, investor accounts, distributions. **Passkeys** (fast-follow after magic link — ADR-0008). Custom domains / BYOD. Teams or roles beyond the single `owner`. Theming beyond logo + primary colour. i18n, notifications/email templates beyond the magic-link itself, dashboards, admin-UI polish. No projections/read-models over events yet — append only.

## Auth approach (from ADR-0008)

- **Provider**: Amazon Cognito user pool, **eu-west-2**. Magic link via Cognito custom-auth Lambda triggers, based on the AWS `amazon-cognito-passwordless-auth` sample.
- **Boundary**: the app depends on **standard OIDC**, not Cognito specifics. The Next.js server layer is the BFF for now: it verifies the Cognito OIDC tokens, issues an app session (httpOnly, Secure, SameSite cookie; short-lived), and injects identity + tenant context **server-side only**. Nothing downstream knows it's Cognito — that preserves the ADR-0008 fallback and the long-term swap.
- **Tenant context comes from the session/membership, never from request input** (iron rule #2/#6).
- **Fallback trigger (ADR-0008)**: if the magic-link custom-auth work exceeds ~2 days, switch this slice to **Auth0 EU** (standard OIDC, near-drop-in passwordless) and migrate later. Flag it in the plan rather than silently grinding.
- **Open decision for the plan**: local-dev auth. Prefer a **real Cognito dev user pool** (managed, cheap, truthful) with the OIDC-verify step abstracted so tests can stub it. Confirm in the plan; don't couple `pnpm test` to a live AWS call.

## Security requirements (P0 — this slice sets the tenancy foundation)

1. **`withTenant` binds, never interpolates.** Replace the string-built `set_config` with a bound parameter (`sql\`select set_config('app.tenant_id', ${tenantId}, true)\``) and **validate `tenantId` is a UUID at the boundary** before any DB call. The `true` third arg keeps it transaction-local.
2. **RLS enabled + `FORCE ROW LEVEL SECURITY`** on every tenant-scoped table, with policies of the form `current_setting('app.tenant_id', true)::uuid = tenant_id`. FORCE so even the table owner is subject to it.
3. **No tenant context ⇒ no rows.** With `app.tenant_id` unset, tenant-scoped selects return zero rows (never a silent global read).
4. **Isolation holds at the DB layer even if app code errs** — that's precisely what the RLS test proves (below), by talking to Postgres directly, not through the app.

## Data / migrations

- **First migration** creates `tenants`, `users`, `memberships`, `marketplaces`; enables + forces RLS and adds the tenant policies; applies **append-only grants** to `events` and `verdicts` (`REVOKE UPDATE, DELETE`), even though `verdicts` is unused this slice — the grant is the point.
- Global-unique constraint on `marketplaces.slug` (revisit when custom domains land).
- Slug is subdomain-safe: `^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`.

## Module touchpoints

- **platform**: gains `getOrCreateUserFromOidc`, `provisionTenantForUser` (idempotent), `createMarketplace`, `getMarketplaceBySlug`, `listMyMarketplaces` on its `index.ts`.
- **ledger**: gains `recordEvent(tenantId, stream, type, payload)` — the append-only writer. First real ledger-module code; called by platform to prove the boundary + remote-call shape.
- **compliance**, **chain**: untouched (interfaces only). If either gets imported, that's a scope error.

## Acceptance criteria (all testable; failure cases are mandatory, not optional)

**Auth & provisioning**
- **A1** A new issuer completes magic-link sign-in and lands authenticated; exactly one `users` row is created. Signing in again creates no duplicate (idempotent).
- **A2** First sign-in provisions exactly one `tenant` + one `owner` `membership`; repeat sign-in creates neither a second tenant nor membership (proven by test).
- **A3** The app session carries the user; tenant context is derived from the session/membership, and a forged tenant id in a request header/body/param is ignored.

**Tenancy & isolation (P0)**
- **A4** `withTenant` binds `tenant_id` as a parameter (no interpolation) and throws on a non-UUID `tenantId` **before** any DB round-trip (unit test asserts the throw).
- **A5** With `app.tenant_id` set to tenant B, a direct SQL select of tenant A's marketplace returns **zero rows** — test executes against real Postgres, not the app layer.
- **A6** With no `app.tenant_id` set, a tenant-scoped select returns zero rows (no accidental global read).

**Marketplace**
- **A7** An authenticated issuer creates a marketplace (name, slug, logo URL, primary colour) persisted scoped to their tenant; it appears in `listMyMarketplaces` for that tenant only.
- **A8** `/m/[slug]` renders the marketplace's logo + primary colour for an anonymous visitor; an unknown slug returns a clean 404 page, not an error.
- **A9** A duplicate slug is rejected with a **typed domain error surfaced as a 4xx** — no 500, no leaked Postgres constraint text.
- **A10** An invalid slug (uppercase, spaces, symbols) is rejected with a typed validation error.

**Audit**
- **A11** Creating a tenant and a marketplace each append one event (`TenantCreated`, `MarketplaceCreated`) via `ledger.recordEvent`; a direct `UPDATE`/`DELETE` on `events` fails (append-only grant test).

**Quality gates**
- **A12** `pnpm typecheck && pnpm lint && pnpm test` green in CI; new tests explicitly cover A4 (non-UUID), A5/A6 (isolation), A9 (dupe slug), A10 (bad slug), A2 (idempotency) — the failure paths, not just happy paths.
- **A13** Module boundaries hold: platform imports ledger only via `index.ts`; no cross-module table access; `fiamora-reviewer` passes.
- **A14** No secrets committed; all Cognito config via env; `.env.example` updated with the new keys (empty values).

## Testing plan

- **Unit**: `withTenant` param-binding + UUID rejection; slug validation; typed-error mapping.
- **Integration (real Postgres via docker compose)**: RLS cross-tenant isolation (A5/A6) — the headline test; append-only grant enforcement (A11); idempotent provisioning (A2). RLS cannot be exercised against a mock, so these run against a real DB.
- **Flow**: sign-in → create marketplace → view `/m/[slug]`, with the OIDC-verify step stubbed. Keep it light; the DB tests carry the security weight.

## Definition of Done

All ACs met and CI green; ADR-0008 committed; `withTenant` P0 closed; the RLS test proves isolation at the DB layer; demo beats 1–2 runnable locally; `.env.example` current; PR passes `fiamora-reviewer` and Martin's review before squash-merge. Update this spec if scope changed during the work.

## Suggested step breakdown (for Plan mode — one checkpoint per commit)

1. **Migration**: tables + RLS (enable + FORCE + policies) + append-only grants. Prove RLS with a raw-SQL test *first*.
2. **Harden `withTenant`** (bind + UUID validate) + unit tests — before anything builds on it.
3. **`ledger.recordEvent`** + append-only grant test.
4. **Cognito wiring**: dev user pool + magic-link custom auth; OIDC verify + app session in the server/BFF layer. (Watch the fallback trigger.)
5. **Tenant auto-provision** on first sign-in (idempotent) + owner membership + `TenantCreated` event.
6. **Marketplace create** (validation, typed errors, slug uniqueness) + `MarketplaceCreated` event.
7. **Public `/m/[slug]`** page rendering branding + 404.
8. **Isolation + idempotency + failure-case tests** (A2, A5, A6, A9, A10, A11).
9. **Review pass** (`/review` + `fiamora-reviewer`), open PR, CI green, merge.

## Open questions to resolve in the plan (surface, don't silently decide)

- Local-dev auth: real Cognito dev pool vs local OIDC mock (recommendation above — confirm).
- Session mechanism specifics: cookie attributes, lifetime, refresh handling.
- Confirm the Next.js server layer as the BFF boundary for this phase (route handlers / server actions inject tenant context server-side).
