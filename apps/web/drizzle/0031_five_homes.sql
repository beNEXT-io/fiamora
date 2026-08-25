CREATE TABLE "chain_asset_seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"chain_asset_id" uuid NOT NULL,
	"seat_index" smallint NOT NULL,
	"account_key" "bytea",
	"encryption_key" "bytea" NOT NULL,
	"is_mediator" boolean DEFAULT false NOT NULL,
	"is_auditor" boolean DEFAULT false NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_asset_seats_slot_key" UNIQUE("chain_asset_id","seat_index"),
	CONSTRAINT "chain_asset_seats_has_a_role" CHECK ("chain_asset_seats"."is_mediator" or "chain_asset_seats"."is_auditor")
);
--> statement-breakpoint
CREATE TABLE "chain_service_status" (
	"instance" text PRIMARY KEY NOT NULL,
	"runtime_spec_version" bigint,
	"dart_rev" text,
	"last_synced_block" bigint,
	"root_matches" boolean,
	"account_root_age_seconds" bigint,
	"asset_root_age_seconds" bigint,
	"heartbeat_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chain_assets" ADD COLUMN "chain_total_supply" bigint;--> statement-breakpoint
ALTER TABLE "chain_assets" ADD COLUMN "max_seats" smallint;--> statement-breakpoint
ALTER TABLE "chain_asset_seats" ADD CONSTRAINT "chain_asset_seats_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chain_asset_seats" ADD CONSTRAINT "chain_asset_seats_tenant_asset_fk" FOREIGN KEY ("tenant_id","chain_asset_id") REFERENCES "public"."chain_assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_asset_seats_tenant_idx" ON "chain_asset_seats" USING btree ("tenant_id");--> statement-breakpoint

-- ================================================================
-- POSTURE — and TWO CLASSES OF FACT, which is the point of this migration.
--
-- FOUND BY PR 5, filed as #108, ruled the same day. The panel specified five
-- fields the schema could not answer. One of them made the audit vacuous:
-- `chain_assets.supply` is the figure the OPERATOR REQUESTED, so rendering it as
-- the chain's answer would have produced an agreement indicator that agrees with
-- itself. An audit that cannot fail is not an audit.
--
-- ══ WHY `chain_service_status` UPDATES IN PLACE AND `chain_evidence` DOES NOT ══
--
-- They look similar — both written by the service, both about the chain — and
-- they are opposite kinds of thing.
--
--   `chain_evidence` is WHAT HAPPENED. A confirmed extrinsic is a historical
--   fact: it occurred in a block, at a time, and no later observation changes
--   it. A record of it that can be rewritten is not a record, which is why it is
--   append-only BY GRANT — no UPDATE, no DELETE, for anyone.
--
--   `chain_service_status` is WHAT I SEE NOW. The runtime the node runs, whether
--   the replica's root still matches, how old the roots are, when the worker
--   last drew breath. Yesterday's heartbeat has no value — keeping it would be
--   keeping a log of "the service was alive at 14:03", and an operator asking
--   "is it alive?" would have to read the log to find out. ONE ROW, OVERWRITTEN.
--
-- So the grants differ deliberately: the service holds UPDATE here and holds
-- none on evidence. If that ever inverts, one of the two tables has stopped
-- meaning what it says.
--
-- ══ NOT TENANT-SCOPED, AND WHY THAT IS THE HONEST SHAPE ══
--
-- `chain_service_status` carries no `tenant_id`, because nothing in it is a
-- tenant's fact. The runtime version, the curve-tree roots and the worker's
-- liveness are identical for every tenant; giving each a private copy would
-- present a global truth as a private one and make the service write N rows to
-- say one thing.
--
-- RLS is still ENABLED and FORCED — C22 holds — but the policies cannot key on a
-- tenant column that does not exist, so they are role-scoped instead. The drift
-- guard records that as a DELIBERATE widening rather than discovering it later.
--
-- `chain_asset_seats` IS tenant-scoped, because a seat belongs to an asset and
-- an asset belongs to a tenant. Same posture as its siblings.
-- ================================================================

-- ── chain_asset_seats: tenant-scoped, like every table about an asset ──
ALTER TABLE chain_asset_seats ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_asset_seats FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY chain_asset_seats_tenant_isolation ON chain_asset_seats
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

GRANT SELECT ON chain_asset_seats TO fiamora_app;--> statement-breakpoint
-- The seats are read back from the chain and can be re-read, so UPDATE is
-- permitted here — unlike evidence. A seat set that changed would itself be a
-- finding, and the panel is where it would show.
GRANT SELECT, INSERT, UPDATE ON chain_asset_seats TO fiamora_chain;--> statement-breakpoint

-- ── chain_service_status: role-scoped, because there is no tenant to scope to ──
ALTER TABLE chain_service_status ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_service_status FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- The app READS the service's self-report to render the panel. SELECT only —
-- it observes nothing itself and must never write what it did not see.
CREATE POLICY chain_service_status_app_read ON chain_service_status
  FOR SELECT
  TO fiamora_app
  USING (true);--> statement-breakpoint

-- The service writes its own report. FOR ALL, because "what I see now" is
-- maintained by overwriting.
CREATE POLICY chain_service_status_service_write ON chain_service_status
  FOR ALL
  TO fiamora_chain
  USING (true)
  WITH CHECK (true);--> statement-breakpoint

GRANT SELECT ON chain_service_status TO fiamora_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON chain_service_status TO fiamora_chain;
