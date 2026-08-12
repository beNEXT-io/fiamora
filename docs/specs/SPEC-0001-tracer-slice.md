# SPEC-0001 — Tracer slice: tenant → branded marketplace

**Status**: ready · **Demo steps advanced**: 1, 2

## Problem
Nothing exists yet. The tracer slice proves the skeleton end to end: auth,
tenancy, RLS, module boundaries, migrations, tests, CI — with the smallest
real feature: an issuer creates a branded marketplace and sees it live.

## Scope
- Managed OIDC sign-in (magic link) for issuers; session carries userId.
- Create tenant on first sign-in (owner membership).
- Create marketplace: name, slug, branding (logo URL, primary colour).
- Public marketplace page at `/m/[slug]` rendering the branding.
- `withTenant` + RLS proven by a test that shows tenant B cannot read
  tenant A's marketplace through the app path.

## Non-goals
Offerings, KYC, payments, chain, custom domains, investor accounts, theming
beyond logo + colour, any admin UI polish.

## Module touchpoints
- `platform`: gains `createTenantForUser`, `createMarketplace`,
  `getMarketplaceBySlug` in its public interface.
- `ledger` / `compliance` / `chain`: untouched (interfaces only).

## Data
Tables already in schema.ts: tenants, users, memberships, marketplaces.
First migration generates them + RLS policies + append-only grants for
events/verdicts (even though unused yet — the grants are the point).

## Acceptance criteria
1. New user signs in via OIDC → tenant + owner membership created exactly
   once (idempotent on repeat sign-in).
2. Marketplace created with valid slug appears at `/m/[slug]` with branding.
3. Duplicate slug rejected with a typed error, not a 500.
4. Cross-tenant read attempt returns not-found (RLS test proves it at the
   DB level, not just the app level).
5. CI green: typecheck, lint, tests, gitleaks.

## Demo impact
Steps 1 and 2 of docs/demo-script.md run live.
