CREATE TABLE "chain_account_states" (
	"tenant_id" uuid NOT NULL,
	"account_public_key" "bytea" NOT NULL,
	"chain_asset_id" uuid NOT NULL,
	"sealed_state" "bytea" NOT NULL,
	"observed_block" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_account_states_pk" PRIMARY KEY("chain_asset_id","account_public_key"),
	CONSTRAINT "chain_account_states_tenant_id_key" UNIQUE("tenant_id","chain_asset_id","account_public_key"),
	CONSTRAINT "chain_account_states_account_key_width" CHECK (octet_length("chain_account_states"."account_public_key") = 32)
);
--> statement-breakpoint
ALTER TABLE "chain_account_states" ADD CONSTRAINT "chain_account_states_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_account_states" ADD CONSTRAINT "chain_account_states_tenant_asset_fk" FOREIGN KEY ("tenant_id","chain_asset_id") REFERENCES "public"."chain_assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_account_states_tenant_idx" ON "chain_account_states" USING btree ("tenant_id");--> statement-breakpoint
-- ─────────────────────────────────────────────────────────────────────────────
-- THE PROVER'S PRIVATE STATE — ruling 23. RLS and grants, which drizzle cannot
-- express, appended here as every chain table since 0026 has done.
--
-- THE APP GETS NOTHING. Not INSERT, not UPDATE, and deliberately NOT SELECT.
--
-- Two classes of holdings fact live in this schema and the grants are what keep
-- them apart. PR 11's projection is what the world may observe; this is what the
-- service needs privately in order to act — the balance, the counter and the
-- commitment openings an affirmation proves membership with. A display surface
-- able to read this would make the private class public by accident.
--
-- SENSITIVE AT REST. `sealed_state` is ciphertext: encrypted at the application
-- layer under a key derived from the master seed with its own derivation label,
-- a domain distinct from every account and encryption key, and never stored.
-- What the seal buys is narrow and worth stating plainly — a database dump
-- reveals nothing the domain tables do not already say, because the amounts were
-- always in `orders`, `chain_settlement_legs` and the ledger. What becomes opaque
-- is the opening material. The at-rest posture for this table joins the
-- pre-deploy gate.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE chain_account_states ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_account_states FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_account_states_tenant_isolation ON chain_account_states
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON chain_account_states TO fiamora_chain;
