CREATE TABLE "chain_evidence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"chain_asset_id" uuid,
	"settlement_id" uuid,
	"step" text NOT NULL,
	"extrinsic_hash" "bytea",
	"block_number" bigint NOT NULL,
	"block_hash" "bytea" NOT NULL,
	"events" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_evidence_exactly_one_anchor" CHECK (("chain_evidence"."chain_asset_id" is not null)::int + ("chain_evidence"."settlement_id" is not null)::int = 1)
);
--> statement-breakpoint
ALTER TABLE "chain_evidence" ADD CONSTRAINT "chain_evidence_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_evidence" ADD CONSTRAINT "chain_evidence_tenant_asset_fk" FOREIGN KEY ("tenant_id","chain_asset_id") REFERENCES "public"."chain_assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_evidence" ADD CONSTRAINT "chain_evidence_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_evidence_tenant_idx" ON "chain_evidence" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_evidence_asset_idx" ON "chain_evidence" USING btree ("chain_asset_id");--> statement-breakpoint
CREATE INDEX "chain_evidence_settlement_idx" ON "chain_evidence" USING btree ("settlement_id");--> statement-breakpoint

-- ================================================================
-- POSTURE — born complete (ADR-0014/0015), and append-only by grant.
--
-- FOUND BY PR 4b, THE FIRST CODE TO CAPTURE EVIDENCE. SPEC-0004 C14 asks that
-- every extrinsic's evidence be written "as each confirms, so the panel fills
-- link by link" — and there was nowhere to put it. Across all seven tables the
-- only evidence-shaped columns were:
--
--     chain_issuer_accounts.registration_extrinsic    bytea
--     chain_investor_accounts.registration_extrinsic  bytea
--     chain_holdings_events.block_number              bigint
--     chain_holdings_events.observed_at               timestamptz
--
-- which covers the account step and the mint's effect, and leaves create_asset's
-- extrinsic, EVERY block hash, and the matched events with no home at all. The
-- block hash is the one that matters most in practice: it is what a subscan link
-- is built from, and "fills link by link" is C14's stated purpose.
--
-- PR 1 was not at fault — it built `chain_assets` exactly as the spec's own
-- table shape specifies. The spec's CRITERIA and its TABLE SHAPES disagreed with
-- each other, and the shapes lost (issue #104, ruled 25 Aug).
--
-- EVIDENCE IS IMMUTABLE, and the grant is what says so rather than a comment:
-- SELECT and INSERT for the service, SELECT for the app, and UPDATE and DELETE
-- for nobody at all — not even the owner's runtime roles. Iron rule 3's posture,
-- applied to the one table whose entire value is that it cannot be rewritten.
-- ================================================================
ALTER TABLE chain_evidence ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_evidence FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_evidence_tenant_isolation ON chain_evidence
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- The app renders the panel's evidence lines; it writes none of them (C23).
GRANT SELECT ON chain_evidence TO fiamora_app;--> statement-breakpoint

-- The service notarises. INSERT, never UPDATE — a correction to evidence is a
-- new row saying what was later observed, never a rewrite of what was recorded.
GRANT SELECT, INSERT ON chain_evidence TO fiamora_chain;
