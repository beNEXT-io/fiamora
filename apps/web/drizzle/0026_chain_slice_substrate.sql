CREATE TABLE "chain_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"on_chain_asset_id" bigint,
	"code" text NOT NULL,
	"decimals" smallint DEFAULT 0 NOT NULL,
	"supply" bigint NOT NULL,
	"burst_state" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "chain_assets_asset_key" UNIQUE("asset_id"),
	CONSTRAINT "chain_assets_code_key" UNIQUE("code"),
	CONSTRAINT "chain_assets_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "chain_assets_decimals_zero" CHECK ("chain_assets"."decimals" = 0),
	CONSTRAINT "chain_assets_supply_within_ceiling" CHECK ("chain_assets"."supply" > 0 and "chain_assets"."supply" <= 100000000),
	CONSTRAINT "chain_assets_burst_state_check" CHECK ("chain_assets"."burst_state" in ('pending', 'registering', 'creating', 'minting', 'complete', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "chain_holdings_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"chain_asset_id" uuid NOT NULL,
	"account_public_key" "bytea" NOT NULL,
	"delta" bigint NOT NULL,
	"settlement_id" uuid,
	"block_number" bigint NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_holdings_events_account_key_width" CHECK (octet_length("chain_holdings_events"."account_public_key") = 32),
	CONSTRAINT "chain_holdings_events_delta_nonzero" CHECK ("chain_holdings_events"."delta" <> 0)
);
--> statement-breakpoint
CREATE TABLE "chain_investor_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"participation_id" uuid NOT NULL,
	"account_public_key" "bytea" NOT NULL,
	"encryption_public_key" "bytea" NOT NULL,
	"derivation_label" text NOT NULL,
	"registered_at" timestamp with time zone,
	"registration_extrinsic" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_investor_accounts_participation_key" UNIQUE("participation_id"),
	CONSTRAINT "chain_investor_accounts_account_key" UNIQUE("account_public_key"),
	CONSTRAINT "chain_investor_accounts_account_key_width" CHECK (octet_length("chain_investor_accounts"."account_public_key") = 32),
	CONSTRAINT "chain_investor_accounts_enc_key_width" CHECK (octet_length("chain_investor_accounts"."encryption_public_key") = 32)
);
--> statement-breakpoint
CREATE TABLE "chain_issuer_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"legal_entity_id" uuid NOT NULL,
	"account_public_key" "bytea" NOT NULL,
	"encryption_public_key" "bytea" NOT NULL,
	"derivation_label" text NOT NULL,
	"registered_at" timestamp with time zone,
	"registration_extrinsic" "bytea",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_issuer_accounts_entity_key" UNIQUE("legal_entity_id"),
	CONSTRAINT "chain_issuer_accounts_account_key" UNIQUE("account_public_key"),
	CONSTRAINT "chain_issuer_accounts_account_key_width" CHECK (octet_length("chain_issuer_accounts"."account_public_key") = 32),
	CONSTRAINT "chain_issuer_accounts_enc_key_width" CHECK (octet_length("chain_issuer_accounts"."encryption_public_key") = 32)
);
--> statement-breakpoint
CREATE TABLE "chain_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"domain_ref" text NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"next_attempt_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_jobs_idempotency_key" UNIQUE("kind","domain_ref"),
	CONSTRAINT "chain_jobs_kind_check" CHECK ("chain_jobs"."kind" in ('tokenize', 'provision_investor_account', 'settle', 'mediate', 'claim', 'revert')),
	CONSTRAINT "chain_jobs_state_check" CHECK ("chain_jobs"."state" in ('queued', 'running', 'done', 'failed')),
	CONSTRAINT "chain_jobs_attempts_nonnegative" CHECK ("chain_jobs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "chain_settlement_legs" (
	"tenant_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"leg_id" smallint NOT NULL,
	"sender_account_key" "bytea" NOT NULL,
	"receiver_account_key" "bytea" NOT NULL,
	"amount" bigint NOT NULL,
	"sender_status" text DEFAULT 'pending' NOT NULL,
	"receiver_status" text DEFAULT 'pending' NOT NULL,
	"mediator_status" text DEFAULT 'pending' NOT NULL,
	"claimed_at" timestamp with time zone,
	"reverted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_settlement_legs_pk" UNIQUE("settlement_id","leg_id"),
	CONSTRAINT "chain_settlement_legs_amount_positive" CHECK ("chain_settlement_legs"."amount" > 0),
	CONSTRAINT "chain_settlement_legs_sender_status_check" CHECK ("chain_settlement_legs"."sender_status" in ('pending', 'affirmed', 'rejected', 'finalized')),
	CONSTRAINT "chain_settlement_legs_receiver_status_check" CHECK ("chain_settlement_legs"."receiver_status" in ('pending', 'affirmed', 'rejected', 'finalized')),
	CONSTRAINT "chain_settlement_legs_mediator_status_check" CHECK ("chain_settlement_legs"."mediator_status" in ('pending', 'affirmed', 'rejected', 'finalized')),
	CONSTRAINT "chain_settlement_legs_sender_key_width" CHECK (octet_length("chain_settlement_legs"."sender_account_key") = 32),
	CONSTRAINT "chain_settlement_legs_receiver_key_width" CHECK (octet_length("chain_settlement_legs"."receiver_account_key") = 32)
);
--> statement-breakpoint
CREATE TABLE "chain_settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"origin" text NOT NULL,
	"order_id" uuid,
	"settlement_ref" "bytea",
	"domain_state" text DEFAULT 'pending' NOT NULL,
	"verdict_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"settled_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"reverted_at" timestamp with time zone,
	CONSTRAINT "chain_settlements_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "chain_settlements_origin_check" CHECK ("chain_settlements"."origin" in ('platform', 'external')),
	CONSTRAINT "chain_settlements_domain_state_check" CHECK ("chain_settlements"."domain_state" in ('pending', 'settled', 'rejected', 'reverted')),
	CONSTRAINT "chain_settlements_origin_order_biconditional" CHECK (("chain_settlements"."origin" = 'platform') = ("chain_settlements"."order_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "chain_assets" ADD CONSTRAINT "chain_assets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_assets" ADD CONSTRAINT "chain_assets_tenant_asset_fk" FOREIGN KEY ("tenant_id","asset_id") REFERENCES "public"."assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_holdings_events" ADD CONSTRAINT "chain_holdings_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_holdings_events" ADD CONSTRAINT "chain_holdings_events_tenant_asset_fk" FOREIGN KEY ("tenant_id","chain_asset_id") REFERENCES "public"."chain_assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_holdings_events" ADD CONSTRAINT "chain_holdings_events_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_investor_accounts" ADD CONSTRAINT "chain_investor_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_investor_accounts" ADD CONSTRAINT "chain_investor_accounts_tenant_participation_fk" FOREIGN KEY ("tenant_id","participation_id") REFERENCES "public"."participations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_issuer_accounts" ADD CONSTRAINT "chain_issuer_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_issuer_accounts" ADD CONSTRAINT "chain_issuer_accounts_tenant_entity_fk" FOREIGN KEY ("tenant_id","legal_entity_id") REFERENCES "public"."legal_entities"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_tenant_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_tenant_verdict_fk" FOREIGN KEY ("tenant_id","verdict_id") REFERENCES "public"."verdicts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_assets_tenant_idx" ON "chain_assets" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_assets_on_chain_id_key" ON "chain_assets" USING btree ("on_chain_asset_id") WHERE "chain_assets"."on_chain_asset_id" is not null;--> statement-breakpoint
CREATE INDEX "chain_holdings_events_tenant_idx" ON "chain_holdings_events" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_holdings_events_account_idx" ON "chain_holdings_events" USING btree ("chain_asset_id","account_public_key");--> statement-breakpoint
CREATE INDEX "chain_investor_accounts_tenant_idx" ON "chain_investor_accounts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_issuer_accounts_tenant_idx" ON "chain_issuer_accounts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_jobs_tenant_idx" ON "chain_jobs" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_jobs_state_idx" ON "chain_jobs" USING btree ("state","next_attempt_at");--> statement-breakpoint
CREATE INDEX "chain_settlement_legs_tenant_idx" ON "chain_settlement_legs" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_settlements_tenant_idx" ON "chain_settlements" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "chain_settlements_state_idx" ON "chain_settlements" USING btree ("domain_state");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_settlements_order_key" ON "chain_settlements" USING btree ("order_id") WHERE "chain_settlements"."order_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "chain_settlements_ref_key" ON "chain_settlements" USING btree ("settlement_ref") WHERE "chain_settlements"."settlement_ref" is not null;--> statement-breakpoint
-- ================================================================
-- SPEC-0004 PR 1 — posture. Born complete (ADR-0014/0015).
--
-- drizzle expresses neither FORCE ROW LEVEL SECURITY, nor grants, nor
-- policies, nor roles (see 0001), so the half that actually enforces
-- anything is written here, in the SAME migration that creates the tables.
--
-- THREE THINGS THIS FILE DOES, and the order matters:
--   1. RLS ENABLE + FORCE and a tenant-isolation policy on all seven tables.
--   2. A NEW DATABASE ROLE for the chain service (ADR-0010's discipline
--      applied a second time), with the grant matrix SPEC-0004 C21 rules.
--   3. The app role's grants, which are narrower here than anywhere else:
--      SELECT only. The app renders the panel; it does not write chain facts.
--
-- WHY A SECOND ROLE AT ALL. ADR-0010 separated migration from runtime because
-- one credential that can do everything is one compromise away from doing
-- everything. The chain service is a SEPARATE PROCESS holding chain keys
-- (ADR-0017/0019), and giving it `fiamora_app`'s credential would hand the
-- sidecar every table in SPEC-0003 — orders, verdicts, participations — none
-- of which it has any business touching. So it gets its own role whose reach
-- is exactly the chain tables, and the drift guard reads the live catalogue to
-- keep it that way.
-- ================================================================

-- ---------------------------------------------------------------
-- 1. The runtime role for the chain service.
--
-- NOSUPERUSER NOBYPASSRLS, like `fiamora_app` and for the same reason: this
-- role is subject to the policies below, not exempt from them. No password —
-- credentials are environment setup (infra/db/init locally, a secrets manager
-- deployed), never migration history (iron rule 6).
-- ---------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fiamora_chain') THEN
    CREATE ROLE fiamora_chain LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;--> statement-breakpoint

GRANT USAGE ON SCHEMA public TO fiamora_chain;--> statement-breakpoint

-- ---------------------------------------------------------------
-- 2. RLS on every new table: ENABLE *and* FORCE.
--
-- ENABLE alone leaves the table owner exempt, which is exactly the writer a
-- migration or a fixture runs as — so FORCE is what makes the policy mean
-- something for every writer that is not superuser.
--
-- Every policy compares against nullif(current_setting(...), '')::uuid: without
-- the nullif, cleared context is an empty string and ''::uuid RAISES rather
-- than matching no rows.
-- ---------------------------------------------------------------
ALTER TABLE chain_assets ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_assets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_assets_tenant_isolation ON chain_assets
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_issuer_accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_issuer_accounts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_issuer_accounts_tenant_isolation ON chain_issuer_accounts
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_investor_accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_investor_accounts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_investor_accounts_tenant_isolation ON chain_investor_accounts
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_settlements ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_settlements FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_settlements_tenant_isolation ON chain_settlements
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_settlement_legs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_settlement_legs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_settlement_legs_tenant_isolation ON chain_settlement_legs
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_holdings_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_holdings_events FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_holdings_events_tenant_isolation ON chain_holdings_events
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE chain_jobs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_jobs FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_jobs_tenant_isolation ON chain_jobs
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- ---------------------------------------------------------------
-- 3. The grant matrix, exactly as SPEC-0004 C21 rules it.
--
-- THE APP READS, THE SERVICE WRITES. The watcher is the only writer of
-- chain-derived rows (C23), and this is where that stops being a convention
-- and becomes a privilege: `fiamora_app` gets SELECT and nothing else on all
-- seven tables. It renders the chain panel and the investor holdings line; it
-- has no business writing a fact the chain is the source of.
-- ---------------------------------------------------------------
GRANT SELECT ON
  chain_assets, chain_issuer_accounts, chain_investor_accounts,
  chain_settlements, chain_settlement_legs, chain_holdings_events, chain_jobs
  TO fiamora_app;--> statement-breakpoint

-- The chain service: INSERT everywhere it writes, UPDATE only on the
-- reconciliation tables that are NOT append-only.
GRANT SELECT, INSERT ON
  chain_assets, chain_issuer_accounts, chain_investor_accounts,
  chain_settlements, chain_settlement_legs, chain_jobs
  TO fiamora_chain;--> statement-breakpoint

GRANT UPDATE ON
  chain_assets, chain_issuer_accounts, chain_investor_accounts,
  chain_settlements, chain_settlement_legs, chain_jobs
  TO fiamora_chain;--> statement-breakpoint

-- APPEND-ONLY, and the grant is the enforcement (iron rule 3, the events and
-- verdicts posture). SELECT and INSERT only: a holdings correction is a
-- compensating row, never an UPDATE of the row that was wrong.
GRANT SELECT, INSERT ON chain_holdings_events TO fiamora_chain;--> statement-breakpoint

-- Sequences: none of these tables use one (all keys are uuid defaults), so
-- there is deliberately no sequence grant. Stated rather than omitted, because
-- an absent grant that nobody decided is the kind of thing that gets added
-- later "to make something work".
