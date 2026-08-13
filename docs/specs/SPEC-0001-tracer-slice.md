# SPEC-0001 — Tracer slice: issuer sign-in → branded marketplace

**Status**: **delivered** (PRs #10–#17), with one item deferred — see *Closeout* below · **Demo beats advanced**: 1, 2
**Related**: ADR-0002 (modular monolith), ADR-0004 (RLS tenancy), ADR-0005 (money/events/verdicts), ADR-0008 (Cognito OIDC), ADR-0010 (DB role separation). **Iron rules**: #2 tenancy, #3 append-only, #5 module boundaries, #6 verified identity.

## Problem

Nothing is wired end to end yet. This slice is the walking skeleton: it proves **auth + tenancy + row-level isolation + module boundaries + migrations + tests + CI** all work together, using the smallest real feature that touches all of them — an issuer signs in and stands up a branded marketplace that a visitor can see. Everything after this is a vertical slice on proven rails; this slice de-risks the rails themselves.

## In scope

- **Issuer sign-in** via Cognito **passwordless email one-time code** (ADR-0008, amended during step 4b), consumed behind the server/BFF boundary.
- **Tenant auto-provision** on first sign-in (idempotent), with the user as `owner` membership.
- **Marketplace create + read**: name, slug, branding (logo URL + primary colour). Nothing more.
- **Public marketplace page** at `/m/[slug]` rendering the branding for anonymous visitors.
- **Tenancy hardened** (the P0): `withTenant` parameter-bound + UUID-validated; RLS enabled and **FORCED** on every tenant-scoped table; **least-privilege runtime role** (ADR-0010); append-only grants on `events` and `verdicts`.
- **Audit seed**: `TenantCreated` and `MarketplaceCreated` written to the append-only `events` table via `ledger.recordEvent` — this also proves the platform→ledger module boundary and the append-only grant.

## Non-goals (explicitly out — do not build)

Offerings, orders, KYC, payments, chain/token, investor accounts, distributions. **Passkeys** (fast-follow — ADR-0008; native in Cognito, so cheap once the pool exists). Custom domains / BYOD. Teams or roles beyond the single `owner`. Theming beyond logo + primary colour. i18n, notifications/email templates beyond the sign-in code itself, dashboards, admin-UI polish. No projections/read-models over events yet — append only.

## Auth approach (from ADR-0008)

- **Provider**: Amazon Cognito user pool, **eu-west-2**. Magic link via Cognito custom-auth Lambda triggers, based on the AWS `amazon-cognito-passwordless-auth` sample.
- **Seam first (see step 4)**: the app depends on an internal **OIDC-verify/session seam (interface)**, never on Cognito specifics. The Next.js server layer is the BFF for now: it verifies OIDC tokens through the seam, issues an app session (httpOnly, Secure, SameSite cookie; short-lived), and injects identity + tenant context **server-side only**.
- **Tenant context comes from the session/membership, never from request input** (iron rule #2/#6).
- **Fallback trigger (ADR-0008)**: if the passwordless work exceeds ~2 days, switch this slice to **Auth0 EU** (standard OIDC, near-drop-in passwordless) and migrate later. Because callers depend only on the seam, this is a provider swap, not a rewrite. Treat it as a real stop-and-ask checkpoint (step 4), not a footnote. **Choosing native email OTP over magic links is what keeps this unspent** — the Lambda work was the thing the tripwire was measuring.

## Security requirements (P0 — this slice sets the tenancy foundation)

1. **`withTenant` binds, never interpolates.** Replace the string-built `set_config` with a bound parameter (`sql\`select set_config('app.tenant_id', ${tenantId}, true)\``) and **validate `tenantId` is a UUID at the boundary** before any DB call. The `true` third arg keeps it transaction-local.
2. **RLS enabled + `FORCE ROW LEVEL SECURITY`** on every tenant-scoped table, with policies of the form `current_setting('app.tenant_id', true)::uuid = tenant_id`.
3. **No tenant context ⇒ no rows.** With `app.tenant_id` unset, tenant-scoped selects return zero rows (never a silent global read).
4. **Isolation holds at the DB layer even if app code errs** — proven by the RLS test talking to Postgres directly, not through the app.
5. **Runtime connects as a least-privilege, RLS-subject role (ADR-0010).** The app *and the integration tests* connect as **`fiamora_app`** (`NOSUPERUSER`, `NOBYPASSRLS`, not the table owner); migrations run as the admin/owner role. This is not optional polish: **superusers bypass RLS and owners bypass it without FORCE, so connecting as the default `fiamora`/CI superuser makes RLS a silent no-op and A4–A6 meaningless.** Append-only tables are enforced by granting `fiamora_app` `SELECT, INSERT` only on `events`/`verdicts`.

## Data / migrations

- **First migration** creates `tenants`, `users`, `memberships`, `marketplaces`; enables + forces RLS and adds the tenant policies.
- **Role separation (ADR-0010)**: migrations run as the owner/admin role; create the `fiamora_app` runtime role; grant it least-privilege DML — including `SELECT, INSERT` **only** on `events`/`verdicts` (that grant *is* the append-only enforcement).
- **Two connection strings, distinct names (ADR-0010)**: runtime + tests read `APP_DATABASE_URL` (as `fiamora_app`); migrations and `drizzle.config.ts` read `MIGRATION_DATABASE_URL` (owner/admin). No bare `DATABASE_URL` either path can fall back to; `db/index.ts` throws if `APP_DATABASE_URL` is unset and constructs the only runtime `Pool` (no ad-hoc `new Pool()` elsewhere).
- **Fail-closed at boot**: the runtime asserts its role is not a superuser and lacks `BYPASSRLS`, and refuses to start otherwise (A16) — a silent RLS bypass becomes a refuse-to-start.
- Global-unique constraint on `marketplaces.slug` (revisit when custom domains land).
- Slug is subdomain-safe: `^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`.

## Tenant bootstrap: provisioning the first tenant under RLS (step 5)

The shipped `tenants` policy is `FOR ALL` with a `WITH CHECK`, so **INSERT is
policy-checked like everything else**. Provisioning a tenant on first sign-in is
therefore a chicken-and-egg: the row that establishes the tenant is written when
`app.tenant_id` is still unset, and `WITH CHECK (id = nullif(current_setting('app.tenant_id', true), '')::uuid)`
evaluates to NULL and refuses it. Verified against the substrate:

```
insert into tenants (name, slug) values ('Naive Co','naive-co');
ERROR:  new row violates row-level security policy for table "tenants"
```

**The pattern, which stays entirely within `fiamora_app`:**

1. The **application generates the tenant UUID** (`crypto.randomUUID()`), rather
   than letting the database default it — the id must be known *before* the insert,
   because it is what tenant context gets set to.
2. Open a transaction and `set_config('app.tenant_id', <generated id>, true)` —
   transaction-local, which is exactly what `withTenant` already does. So
   `provisionTenantForUser` is `withTenant(newTenantId, tx => …)`; no new primitive.
3. Insert `tenants` with that explicit id, then `memberships` with it as
   `tenant_id`. Both satisfy `WITH CHECK` because context now matches.
4. The `users` row is written outside tenant scope (`users` has no RLS —
   deliberate, since sign-in resolves a user by email before any tenant exists).

Confirmed working end to end as `fiamora_app`, with isolation still holding after
commit.

**The wrong fix — do not take it.** If this surfaces as a check violation during
implementation, the tempting shortcut is to run provisioning on the admin/migration
connection. That silently undoes ADR-0010: the admin role is the table owner and a
superuser, so *every* policy stops applying for the whole of that code path, not
just the insert. It would also defeat A16, which only inspects the runtime role.
`MIGRATION_DATABASE_URL` must never be read by application code. If provisioning
appears to need it, the bootstrap pattern above is the answer, not the connection.

**A17** Tenant provisioning runs wholly as `fiamora_app`: a test asserts a tenant
and its owner membership are created through the runtime connection with no
tenant context beforehand, and that application code never opens a connection
from `MIGRATION_DATABASE_URL`.

## Public reads under RLS: the anonymous marketplace page (step 7)

The third context problem in this slice, after the bootstrap above and the
membership self-read (migration 0004). `/m/[slug]` has **no session**, so no
user, so no membership, so no tenant — and `marketplaces` is policied on
`tenant_id`. The slug→tenant mapping lives inside the row that cannot be read.

**Rejected — make marketplaces publicly readable** (`USING (… OR true)`, or a
`published` flag branch). It would mean a query with *no* tenant context returns
rows, which destroys **A6** — the property that makes every future forgotten
`withTenant` fail closed instead of reading across tenants.

**Rejected — a `SECURITY DEFINER` resolver.** Bypasses RLS by construction,
needs its `search_path` pinned and its own audit story, and adds a privilege
class the codebase does not otherwise have.

**The pattern** (migration 0005): a third transaction-local GUC,
`app.public_slug`, set by `withPublicSlug`, and a policy that admits a row only
when the caller has already named its slug:

```sql
CREATE POLICY marketplaces_public_read ON marketplaces
  FOR SELECT
  USING (slug = nullif(current_setting('app.public_slug', true), ''));
```

`FOR SELECT`, not `FOR ALL` — `USING` governs `DELETE` too, and `DELETE` has no
`WITH CHECK`, so a `FOR ALL` widening would let an anonymous page delete the row
it renders. **Migration 0004 had exactly that shape**, and 0005 corrects it:
`memberships` keeps a `FOR ALL` tenant policy and gains a separate `FOR SELECT`
self-read. Confirmed against Postgres 16 — one row deleted under the old shape,
zero under the new one.

The widening is bounded by knowing the slug, so it cannot enumerate, cannot
reach another table, and returns nothing when unset. Each of those is a test in
`db/__tests__/tenant-isolation.test.ts`, and each was proven to fail against a
deliberately weakened policy before being trusted.

## Module touchpoints

- **platform**: gains `getOrCreateUserFromOidc`, `provisionTenantForUser` (idempotent), `createMarketplace`, `getPublicMarketplace`, `listMarketplaces` on its `index.ts`.
- **ledger**: gains `recordEvent(tenantId, stream, type, payload)` — the append-only writer. First real ledger-module code; called by platform to prove the boundary + remote-call shape.
- **compliance**, **chain**: untouched (interfaces only). If either gets imported, that's a scope error.

## Acceptance criteria (all testable; failure cases are mandatory, not optional)

**Auth & provisioning**
- **A1** A new issuer completes passwordless sign-in and lands authenticated; exactly one `users` row is created. Signing in again creates no duplicate (idempotent).
  - **Amended during step 4b.** This said "magic-link sign-in". Cognito supports **email one-time codes natively**; magic links are not native and need three custom-auth Lambdas plus KMS and SES — the work ADR-0008's ~2-day tripwire exists to avoid. The residency decision that actually drove ADR-0008 is unaffected, and passkeys remain native for the fast-follow. What is given up is cross-browser sign-in: a code must be typed into the browser that asked for it.
  - The seam changed shape with it: `startSignIn` returns an **opaque continuation** that `completeSignIn` must be given back, because the provider's first call returns a session its second call requires. A stateless `redeem(token)` could not express that. The continuation never reaches the browser in readable form — it is held in an encrypted, short-lived cookie.
- **A2** First sign-in provisions exactly one `tenant` + one `owner` `membership`; repeat sign-in creates neither a second tenant nor membership (proven by test). Uses the tenant bootstrap pattern above — app-generated UUID, context set in-transaction, entirely as `fiamora_app` (A17).
- **A3** The app session carries the user; tenant context is derived from the session/membership, and a forged tenant id in a request header/body/param is ignored.

**Tenancy & isolation (P0)**
- **A4** `withTenant` binds `tenant_id` as a parameter (no interpolation) and throws on a non-UUID `tenantId` **before** any DB round-trip (unit test asserts the throw).
- **A5** With `app.tenant_id` set to tenant B, a direct SQL select of tenant A's marketplace returns **zero rows** — test executes against real Postgres **as `fiamora_app`**, not the app layer, not a superuser.
- **A6** With **no session GUC set at all** — no `app.tenant_id`, no `app.user_id`, no `app.public_slug` — a tenant-scoped select returns zero rows (no accidental global read).
  - **Amended during step 7.** The original wording named only `app.tenant_id`, and became literally false once migrations 0004 and 0005 introduced the other two: with `app.public_slug` set and no tenant context, a select on `marketplaces` returns the named row in full. The control the criterion exists to describe is unchanged — *nothing is readable without context* — but an auditor reads the criterion, not the intent, so it is restated as the conjunction.
  - **The enumerated exceptions, and there are exactly two.** Both are `FOR SELECT` only, both are keyed on a value the caller must already know, and both are pinned by an inventory test in `security-substrate.test.ts` that fails if any policy on a tenant-scoped table is added, renamed or widened:
    - `memberships_self_read` (0004, corrected in 0006) — a user reads their own membership rows via `app.user_id`.
    - `marketplaces_public_read` (0005) — an anonymous visitor reads the one marketplace whose slug they named via `app.public_slug`.
- **A15** The application's runtime connection uses `fiamora_app` (`NOSUPERUSER`, `NOBYPASSRLS`, non-owner); a test confirms this role **cannot** bypass RLS and **cannot** `UPDATE`/`DELETE` `events` (ADR-0010).
- **A16** The runtime **refuses to start** if its database role is a superuser or has `BYPASSRLS` (checked at boot against `pg_roles`); runtime and migration connections use **distinct env vars** (`APP_DATABASE_URL`, `MIGRATION_DATABASE_URL`) with no shared `DATABASE_URL` fallback (ADR-0010 — fail-closed, so a mis-wired role stops the app rather than silently bypassing RLS).

**Marketplace**
- **A7** An authenticated issuer creates a marketplace (name, slug, logo URL, primary colour) persisted scoped to their tenant; it appears in `listMarketplaces` for that tenant only.
- **A8** `/m/[slug]` renders the marketplace's logo + primary colour for an anonymous visitor; an unknown slug returns a clean 404 page, not an error.
- **A9** A duplicate slug is rejected with a **typed domain error** (`SlugTakenError`) — no 500, no leaked Postgres constraint text on any surface.
  - **Amended during step 6.** The create surface is a server action, not a JSON route (see the step 6 note below), so the user-facing outcome is a **303 back to the form with a clean banner** rather than a literal 4xx status. The requirement the "4xx" stood for — a typed domain error, no crash, nothing from Postgres — is unchanged and is what the tests assert.
  - A slug held by **another tenant** is refused with `SlugTakenError`. A slug the **caller's own tenant** already holds returns the existing marketplace with `created: false`, which the UI surfaces as its own "you already have one of those" banner. That asymmetry is deliberate: the event is appended in `recordEvent`'s own transaction, so the idempotent path is what lets a retry after a crash repair a missing `MarketplaceCreated`.
  - The duplicate is detected by catching the unique violation, **not** by a pre-flight lookup. Under RLS a slug held by another tenant reads back as zero rows, so a pre-check reports it free and the insert fails anyway.
- **A10** An invalid slug (uppercase, spaces, symbols, leading/trailing hyphen, over 63 chars) is rejected with a typed validation error, as are a non-https logo URL and a primary colour that is not an exact six-digit hex literal (both are rendered into a public page).

**Audit**
- **A11** Creating a tenant and a marketplace each append one event (`TenantCreated`, `MarketplaceCreated`) via `ledger.recordEvent`; a direct `UPDATE`/`DELETE` on `events` as `fiamora_app` fails (append-only grant test).

**Quality gates**
- **A12** `pnpm typecheck && pnpm lint && pnpm test` green in CI — **CI now runs a Postgres service** with an admin URL (migrate) and an app URL (run/test as `fiamora_app`), and `--passWithNoTests` is removed once the first real test lands. New tests explicitly cover A4 (non-UUID), A5/A6 (isolation), A9 (dupe slug), A10 (bad slug), A2 (idempotency) — the failure paths, not just happy paths.
- **A13** Module boundaries hold: platform imports ledger only via `index.ts`; no cross-module table access; `fiamora-reviewer` passes.
- **A14** No secrets committed; all Cognito config via env; `.env.example` updated at empty values with the new keys — including the two distinct database URLs, `APP_DATABASE_URL` (runtime + tests, as `fiamora_app`) and `MIGRATION_DATABASE_URL` (migrations, as owner/admin), with no bare `DATABASE_URL` fallback.

## Testing plan

- **Unit**: `withTenant` param-binding + UUID rejection; slug validation; typed-error mapping.
- **Integration (real Postgres via docker compose, connecting as `fiamora_app`)**: RLS cross-tenant isolation (A5/A6) — the headline test; role-cannot-bypass + append-only grant (A15/A11); idempotent provisioning (A2). RLS cannot be exercised against a mock or as a superuser, so these run against a real DB as the restricted role.
- **Flow**: sign-in → create marketplace → view `/m/[slug]`, with the OIDC seam stubbed (the local stub is the first seam implementation — step 4). Keep it light; the DB tests carry the security weight.

## Closeout

Delivered across PRs #10–#17. Demo beats 1 and 2 run live, and `pnpm smoke`
drives both in CI on every push — sign in, create a marketplace, then fetch
`/m/<slug>` with no cookie at all.

**Every acceptance criterion is met and tested** (164 tests), with one exception
and two amendments, all recorded above rather than quietly absorbed:

- **A9/A10 amended** (step 6): the "4xx" is realised as a 303 with a clean
  banner, because the create surface is a server action rather than a JSON
  route. The requirement it stood for — typed domain error, no 500, nothing
  from Postgres — is unchanged.
- **A6 amended** (step 7): it named only `app.tenant_id`, which became literally
  false once `app.user_id` and `app.public_slug` existed. Restated as the
  conjunction, with exactly two enumerated `FOR SELECT` exceptions.

**Deferred — step 4b, Cognito behind the seam.** The OIDC seam, the session
layer and a local stub provider all shipped in #11; what has *not* been built is
the Cognito implementation behind the seam. It is blocked on AWS access (SSO
token expired, and `infra/` carries no CDK yet), not on design. Because callers
depend only on the seam and never on provider specifics — enforced by
`auth/__tests__/seam-boundary.test.ts` — this remains a provider swap rather
than a rewrite, and **the ADR-0008 ~2-day tripwire has not started**: no
magic-link custom-auth work has been attempted. When it does start, the
tripwire applies from that point, and exceeding it means switching to Auth0 EU
rather than pushing on.

Phase 0a is non-custodial throughout: test-mode only, no client money, no
production keys.

**Known gaps, deliberately not in this slice** (each needs its own change, and
none blocks the demo):

- No rate limiting on the sign-in server actions in `app/sign-in/page.tsx`.
  Burning the attempt on a wrong guess caps a guesser at one try per code, but
  nothing caps *attempts*: automated start-and-guess cycles are bounded only by
  10^6, and each one mails the victim. This is the next PR.
- No Content-Security-Policy anywhere. `/m/[slug]` is the first page to load a
  tenant-supplied remote image, so that host sees every visitor's IP and
  user-agent.
- Nothing enforces the Node version. The repo needs ≥22.12 for `require(esm)`
  and `.nvmrc` says 24, but a shell that resolves an older 22.x fails to load
  the vitest config with an error that names neither cause nor fix.

## Definition of Done

All ACs met and CI green (with the Postgres service and role split); ADR-0008 and ADR-0010 committed; `withTenant` P0 closed; the RLS test proves isolation at the DB layer as `fiamora_app`; demo beats 1–2 runnable locally; `.env.example` current; PR passes `fiamora-reviewer` and Martin's review before squash-merge. Update this spec if scope changed during the work.

## Suggested step breakdown (for Plan mode — one checkpoint per commit)

1. **Migration + DB roles + CI database.** Create tables; enable + FORCE RLS + policies; create the `fiamora_app` least-privilege role (ADR-0010) with append-only grants on `events`/`verdicts`; add a Postgres service to CI with `MIGRATION_DATABASE_URL` (migrate, owner/admin) and `APP_DATABASE_URL` (run/test, `fiamora_app`); add the boot-time role assertion (A16); drop `--passWithNoTests` when the first real test lands. Prove RLS with a raw-SQL test connecting **as `fiamora_app`** first — before anything is built on it.
2. **Harden `withTenant`** (bind + UUID validate) + unit tests — before anything builds on it.
3. **`ledger.recordEvent`** + append-only grant test.
4. **Auth — seam first, then Cognito.** Define the OIDC-verify/session **seam (interface)** first, then implement behind it: a **local stub** as the first implementation (this resolves the dev-auth question — tests stub the seam, no AWS), then **Cognito** (dev user pool + magic-link custom auth). **Time-box the magic-link work; if it exceeds the ADR-0008 tripwire (~2 days), halt and surface the switch-to-Auth0-EU decision to Martin** rather than pushing on. Callers depend only on the seam, never Cognito specifics.
5. **Tenant auto-provision** on first sign-in (idempotent) + owner membership + `TenantCreated` event. **Follow the bootstrap pattern below — the first tenant INSERT has no tenant context yet and will be refused.**
6. **Marketplace create** (validation, typed errors, slug uniqueness) + `MarketplaceCreated` event. **Server action, not a JSON route** — the form works without client JavaScript and phase 0a has no API consumer to justify one. `pnpm smoke` drives the no-JS form path, because nothing else reaches a server action.
7. **Public `/m/[slug]`** page rendering branding + 404. **An anonymous visitor has no session, so no membership, so no tenant context — and `marketplaces` is RLS'd on `tenant_id`.** Resolve it the way step 5's bootstrap and migration 0004's self-read were resolved, with a narrow transaction-local GUC, and keep the widening to `FOR SELECT`; do not weaken A6.
8. **Isolation + idempotency + failure-case tests** (A2, A5, A6, A9, A10, A11, A15).
9. **Review pass** (`/review` + `fiamora-reviewer`), open PR, CI green, merge.

## Open questions to resolve in the plan (surface, don't silently decide)

- **Local-dev auth — RESOLVED**: local stub as the first implementation of the OIDC seam (step 4); `pnpm test` never calls AWS.
- Session mechanism specifics: cookie attributes, lifetime, refresh handling.
- Confirm the Next.js server layer as the BFF boundary for this phase (route handlers / server actions inject tenant context server-side).
