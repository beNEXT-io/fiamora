-- SPEC-0001 step 1 / ADR-0010 — the security substrate.
--
-- Everything that makes tenant isolation and append-only real lives here, in one
-- auditable place: the least-privilege runtime role, its grants, and RLS.
--
-- Why this is a custom migration rather than schema.ts: drizzle 0.44 can express
-- policies (pgPolicy) but not FORCE ROW LEVEL SECURITY, roles with attributes, or
-- grants. Splitting the posture across two files would make it harder to review
-- than to write, so schema.ts stays tables-only and this file owns security.
--
-- This migration runs as the owner/admin role (MIGRATION_DATABASE_URL). The
-- application never connects with that role — see ADR-0010.

--> statement-breakpoint
-- ---------------------------------------------------------------------------
-- 1. Runtime role.
--
-- NO PASSWORD IS SET HERE. Migrations run in every environment including
-- production; a credential in migration history is a committed secret (iron
-- rule 6). Each environment assigns the password out of band: docker-compose
-- init script locally, an ALTER ROLE step in CI, secrets manager when deployed.
--
-- NOBYPASSRLS and NOSUPERUSER are the whole point: superusers bypass RLS
-- unconditionally, so a privileged runtime role makes every policy below a
-- silent no-op.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fiamora_app') THEN
    CREATE ROLE fiamora_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  ELSE
    ALTER ROLE fiamora_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;
--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO fiamora_app;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 2. Least-privilege DML grants.
--
-- Granted explicitly per table rather than via ALTER DEFAULT PRIVILEGES: a new
-- table should require a deliberate decision about its privileges, not inherit
-- them silently. The substrate drift test enforces that nothing is forgotten.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  tenants,
  users,
  memberships,
  marketplaces,
  offerings,
  orders,
  ledger_accounts,
  rulesets,
  kyc_cases,
  chain_assets,
  chain_transactions
TO fiamora_app;
--> statement-breakpoint

-- Append-only (iron rule 3, ADR-0005). The absence of UPDATE/DELETE here IS the
-- enforcement — corrections are reversing entries, never mutations. ledger_entries
-- is included because double-entry postings are corrected the same way.
GRANT SELECT, INSERT ON events, verdicts, ledger_entries TO fiamora_app;
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 3. Row-level security.
--
-- ENABLE alone is not enough: the table owner bypasses RLS unless FORCE is set.
-- Both are applied to every table below.
--
-- current_setting('app.tenant_id', true) returns NULL when unset rather than
-- erroring, so a query without tenant context matches no rows instead of
-- reading globally.
--
-- The nullif(..., '') wrapper matters and was found by testing: clearing tenant
-- context with set_config('app.tenant_id', '', ...) leaves an EMPTY STRING, not
-- NULL, and ''::uuid raises "invalid input syntax for type uuid". That is
-- fail-closed (an error, not a global read), but it surfaces as a 500 rather
-- than a clean empty result. nullif maps '' back to NULL so both "never set"
-- and "explicitly cleared" behave identically: zero rows.
-- ---------------------------------------------------------------------------
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY memberships_tenant_isolation ON memberships
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE marketplaces ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE marketplaces FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY marketplaces_tenant_isolation ON marketplaces
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE offerings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE offerings FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY offerings_tenant_isolation ON offerings
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE orders FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY orders_tenant_isolation ON orders
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ledger_accounts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ledger_accounts_tenant_isolation ON ledger_accounts
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ledger_entries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ledger_entries_tenant_isolation ON ledger_entries
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE events FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY events_tenant_isolation ON events
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE rulesets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE rulesets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY rulesets_tenant_isolation ON rulesets
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE verdicts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE verdicts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY verdicts_tenant_isolation ON verdicts
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE kyc_cases ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE kyc_cases FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY kyc_cases_tenant_isolation ON kyc_cases
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE chain_assets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_assets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_assets_tenant_isolation ON chain_assets
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE chain_transactions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_transactions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_transactions_tenant_isolation ON chain_transactions
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

-- tenants has no tenant_id column — its own primary key IS the tenant
-- identifier, so the policy keys on id. Without this the tenant list would be
-- globally readable by the app role.
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenants_self_isolation ON tenants
  USING (id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 4. users is DELIBERATELY left without RLS.
--
-- It is the global identity table: email is unique across the platform, and
-- sign-in must look a user up by email BEFORE any tenant context exists
-- (getOrCreateUserFromOidc, A1). A tenant-scoped policy here would return zero
-- rows and break authentication, and a bypass path for that read would reopen
-- exactly the hole ADR-0010 closes.
--
-- Consequence, accepted for phase 0a: fiamora_app can enumerate user rows.
-- Tenant-scoped access to people is via memberships, which IS policied above.
-- Revisit when investor accounts arrive and the user table stops being small
-- and staff-only.
-- ---------------------------------------------------------------------------
