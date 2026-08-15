-- SPEC-0002 step 2 / ADR-0012 — the issuance domain model, part 1 of 2 (expand).
--
-- Additive only: new tables, new columns. The superseded columns are dropped in
-- 0008 (contract). Split that way because drizzle-kit resolves an ambiguous
-- drop+add in the same table by asking, and it can only ask at an interactive
-- terminal — so a single migration could not be generated without one. Expand
-- then contract is the better shape anyway: each half is independently valid.
--
-- Security for the two new tables is at the FOOT OF THIS FILE, not a follow-up.
-- ADR-0012 invariant 3 requires a table and its posture to land together, and
-- drizzle 0.44 expresses neither FORCE ROW LEVEL SECURITY nor grants (see 0001).

-- ---------------------------------------------------------------------------
-- 0. Emptiness guard.
--
-- The ADD COLUMN ... NOT NULL statements below carry no default, which is valid
-- only while these tables are empty. They were verified empty when ADR-0012 was
-- timed, and that is the entire reason this change is cheap rather than data
-- surgery. If it is ever untrue, fail with a sentence that says so instead of a
-- constraint violation that does not.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM offerings) OR EXISTS (SELECT 1 FROM chain_assets) THEN
    RAISE EXCEPTION 'migration 0007 assumes offerings and chain_assets are empty (ADR-0012 was timed for that); they are not, so a backfill is needed before this can run';
  END IF;
END
$$;
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"legal_entity_id" uuid NOT NULL,
	"name" text NOT NULL,
	"instrument_type" text NOT NULL,
	"total_supply" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_instrument_type_check" CHECK ("assets"."instrument_type" in ('equity_share','bond_note','fund_unit','revenue_share','other')),
	CONSTRAINT "assets_total_supply_positive" CHECK ("assets"."total_supply" > 0)
);
--> statement-breakpoint
CREATE TABLE "legal_entities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"legal_name" text NOT NULL,
	"entity_kind" text NOT NULL,
	"jurisdiction" text NOT NULL,
	"registration_ref" text,
	"verification_status" text DEFAULT 'unverified' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_entities_entity_kind_check" CHECK ("legal_entities"."entity_kind" in ('company','fund','trust','partnership','public_body','natural_person')),
	CONSTRAINT "legal_entities_verification_status_check" CHECK ("legal_entities"."verification_status" in ('unverified','in_progress','verified','rejected'))
);
--> statement-breakpoint
ALTER TABLE "chain_assets" ADD COLUMN "chain_ref" text NOT NULL;--> statement-breakpoint
ALTER TABLE "offerings" ADD COLUMN "asset_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "offerings" ADD COLUMN "tokens_offered" bigint NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_legal_entity_id_legal_entities_id_fk" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_tenant_idx" ON "assets" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "assets_legal_entity_idx" ON "assets" USING btree ("legal_entity_id");--> statement-breakpoint
CREATE INDEX "legal_entities_tenant_idx" ON "legal_entities" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_entities_tenant_jurisdiction_registration_key" ON "legal_entities" USING btree ("tenant_id","jurisdiction","registration_ref") WHERE "legal_entities"."registration_ref" is not null;--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offerings_asset_idx" ON "offerings" USING btree ("asset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rulesets_tenant_version_key" ON "rulesets" USING btree ("tenant_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "rulesets_one_active_per_tenant" ON "rulesets" USING btree ("tenant_id") WHERE "rulesets"."active";--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_price_positive" CHECK ("offerings"."price_per_token_minor" > 0);--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_tokens_offered_positive" CHECK ("offerings"."tokens_offered" > 0);--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- Security posture for the two new tables (ADR-0010, ADR-0012 invariant 3).
--
-- ENABLE *and* FORCE: without FORCE the table owner bypasses RLS, and the role
-- running this migration IS the owner — so ENABLE alone would leave a policy
-- that looks present and protects nothing.
--
-- nullif(..., '') is not decoration. Clearing tenant context leaves an empty
-- string rather than NULL, and ''::uuid raises instead of matching no rows;
-- 0001 carries the note from when that was found by testing.
-- ---------------------------------------------------------------------------
ALTER TABLE legal_entities ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE legal_entities FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY legal_entities_tenant_isolation ON legal_entities
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE assets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE assets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY assets_tenant_isolation ON assets
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

-- Least-privilege DML, granted explicitly per table rather than through default
-- privileges: a new table should require a deliberate decision about what the
-- runtime role may do to it, not inherit one silently (0001).
GRANT SELECT, INSERT, UPDATE, DELETE ON legal_entities, assets TO fiamora_app;