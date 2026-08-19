CREATE TABLE "kyc_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"provider_ref_hash" text NOT NULL,
	"jurisdiction" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kyc_cases_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "kyc_cases_status_check" CHECK ("kyc_cases"."status" in ('open', 'approved', 'rejected')),
	CONSTRAINT "kyc_cases_jurisdiction_shape" CHECK ("kyc_cases"."jurisdiction" is null or "kyc_cases"."jurisdiction" ~ '^[A-Z]{2}$')
);
--> statement-breakpoint
CREATE TABLE "verdicts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"action" text NOT NULL,
	"allowed" boolean NOT NULL,
	"reasons" jsonb NOT NULL,
	"ruleset_version" text,
	"context" jsonb NOT NULL,
	"reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verdicts_grant_has_no_ruleset" CHECK (("verdicts"."action" like 'GRANT\_%') = ("verdicts"."ruleset_version" is null))
);
--> statement-breakpoint
ALTER TABLE "participations" DROP CONSTRAINT "participations_status_check";--> statement-breakpoint
ALTER TABLE "participations" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kyc_cases" ADD CONSTRAINT "kyc_cases_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_cases" ADD CONSTRAINT "kyc_cases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_subject_id_users_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "kyc_cases_tenant_idx" ON "kyc_cases" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_cases_provider_ref_hash_key" ON "kyc_cases" USING btree ("provider_ref_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "kyc_cases_one_open_per_user" ON "kyc_cases" USING btree ("tenant_id","user_id") WHERE status = 'open';--> statement-breakpoint
CREATE INDEX "verdicts_tenant_subject_idx" ON "verdicts" USING btree ("tenant_id","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "verdicts_tenant_reference_key" ON "verdicts" USING btree ("tenant_id","reference");--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_jurisdiction_shape" CHECK ("participations"."jurisdiction" is null or "participations"."jurisdiction" ~ '^[A-Z]{2}$');--> statement-breakpoint

-- ================================================================
-- SPEC-0003 step 3 — posture. Born complete (ADR-0014/0015).
--
-- drizzle 0.44 expresses neither FORCE ROW LEVEL SECURITY, nor grants, nor
-- policies (see 0001), so the half that actually enforces anything is written
-- here, in the SAME migration that creates the tables.
--
-- FOUR POLICIES, and the count is declared before the code was written (B13's
-- precedent). Two are the usual tenant isolation. The other two are narrow
-- reads, and each exists for a caller who by construction has no tenant:
--
--   kyc_cases_provider_ref_read  a verification webhook — no session at all
--   kyc_cases_self_read          an investor, who never has a tenant (invariant 1)
--
-- THE WEBHOOK CHOREOGRAPHY, which is migration 0016's, repeated because it is
-- the same problem wearing different clothes:
--
--   1. The webhook presents a provider reference. `withProviderRef` sets
--      `app.provider_ref_hash` and reads exactly one case row — no tenant
--      context, FOR SELECT only, cannot enumerate.
--   2. That row NAMES its tenant. Only then does the server open
--      `withTenant(case.tenant_id)` to write the transition and the stamp.
--
-- A webhook body is the least trustworthy input in the system: anyone can POST
-- one. So a `tenant_id` field in it would be a forgery surface, and there is
-- deliberately no parameter to forge — the tenant is derived from the row the
-- reference proved.
--
-- NO WRITE POLICY IS ADDED FOR EITHER NARROW READ. Migration 0006 exists
-- because a FOR ALL policy keyed on a GUC let that GUC authorise a DELETE:
-- `USING` governs DELETE and there is no `WITH CHECK` to fall back on. Every
-- write here goes through tenant context.
-- ================================================================

ALTER TABLE kyc_cases ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE kyc_cases FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY kyc_cases_tenant_isolation ON kyc_cases
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- Keyed on the HASH, not the reference — the secret never enters a database
-- session, so it cannot surface in pg_stat_activity or a statement log.
-- Compared as text: an unexpected value simply matches no rows.
CREATE POLICY kyc_cases_provider_ref_read ON kyc_cases
  FOR SELECT TO fiamora_app
  USING (provider_ref_hash = nullif(current_setting('app.provider_ref_hash', true), ''));--> statement-breakpoint

-- The investor's own case, in migration 0006's shape exactly — the same shape
-- `participations_self_read` uses, and for the same reason: an investor has no
-- tenant, so their reads run under `withUser` ALONE. Establishing tenant context
-- and then narrowing it with policy is the C1 mistake (permissive policies OR,
-- so the broad context wins). Narrow the context; do not broaden and filter.
CREATE POLICY kyc_cases_self_read ON kyc_cases
  FOR SELECT TO fiamora_app
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE verdicts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE verdicts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY verdicts_tenant_isolation ON verdicts
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- APPEND-ONLY BY GRANT (iron rule 3, ADR-0010). `verdicts` gets SELECT and
-- INSERT and nothing else: the absence of UPDATE and DELETE is what enforces
-- the rule, not a policy and not a convention. A correction is a new verdict.
--
-- `kyc_cases` DOES get UPDATE, and that is not an exception to the rule: a case
-- is workflow state that transitions open → decided, while a verdict is the
-- record of a judgment, which never changes because the judgment never
-- un-happens. Different things, different postures.
GRANT SELECT, INSERT, UPDATE ON kyc_cases TO fiamora_app;--> statement-breakpoint
GRANT SELECT, INSERT ON verdicts TO fiamora_app;
