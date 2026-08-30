CREATE TABLE "chain_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"block_number" bigint NOT NULL,
	"event_index" integer NOT NULL,
	"kind" text NOT NULL,
	"settlement_ref" "bytea" NOT NULL,
	"leg_id" integer,
	"payload" "bytea" NOT NULL,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_events_settlement_ref_width" CHECK (octet_length("chain_events"."settlement_ref") = 32),
	CONSTRAINT "chain_events_leg_id_range" CHECK ("chain_events"."leg_id" is null or ("chain_events"."leg_id" >= 0 and "chain_events"."leg_id" < 256)),
	CONSTRAINT "chain_events_block_positive" CHECK ("chain_events"."block_number" >= 0 and "chain_events"."event_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "chain_watcher_cursor" (
	"id" text PRIMARY KEY NOT NULL,
	"last_finalized_block" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_watcher_cursor_singleton" CHECK ("chain_watcher_cursor"."id" = 'watcher'),
	CONSTRAINT "chain_watcher_cursor_block_positive" CHECK ("chain_watcher_cursor"."last_finalized_block" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "chain_events_block_position_key" ON "chain_events" USING btree ("block_number","event_index");--> statement-breakpoint
CREATE INDEX "chain_events_settlement_idx" ON "chain_events" USING btree ("settlement_ref","block_number","event_index");--> statement-breakpoint

-- ════════════════════════════════════════════════════════════════════════════
--  THE WATCHER'S HARVEST AND ITS CURSOR — SPEC-0004, per ruling 24
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY THESE TWO CARRY NO tenant_id, when iron rule 2 says every tenant-scoped
-- table must. They are not tenant-scoped, and the reason is structural before it
-- is philosophical.
--
-- Ruling 24 requires the cursor to advance IN THE SAME TRANSACTION as the
-- harvest rows it accounts for — the cursor commits with its harvest or neither
-- does, which is what makes "every event up to block N is consumed" a statement
-- instead of a hope. But one finalized block carries events belonging to several
-- tenants, and `withTenant` pins a transaction to exactly one. A tenant-scoped
-- harvest therefore CANNOT be written atomically with its cursor. The property
-- and the scoping are mutually exclusive, and the property is the one ruling 23's
-- halt depends on.
--
-- And there is nothing here to scope. Block number, event index, event name,
-- settlement reference, SCALE payload — every column is data the chain publishes
-- to anybody who asks. What is tenant-meaningful (which asset, which parties, how
-- much) is recovered by DECRYPTION and lands in the derived tenant-scoped tables.
-- The harvest is what the chain SAID; the projections are what it MEANS.
-- `chain_service_status` (0031) set this precedent and takes the same role-scoped
-- policy shape.
--
-- Foreign traffic never reaches this table: ruling 24 drops unclassifiable
-- settlements unrecorded, because other people's settlements are not ours to
-- archive.

ALTER TABLE chain_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_events FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- APPEND-ONLY BY GRANT, the posture iron rule 3 gives `events` and `verdicts`
-- and 0028 gives `chain_evidence`. A harvest that can be edited is not a record
-- of what the chain said, and every downstream projection derives from it — so
-- an UPDATE here would silently rewrite history that has already been counted.
-- No UPDATE and no DELETE for anyone.
CREATE POLICY chain_events_service_write ON chain_events
  FOR ALL
  TO fiamora_chain
  USING (true)
  WITH CHECK (true);--> statement-breakpoint

-- The app reads it to render per-settlement chain detail (C48). SELECT only: it
-- observes nothing itself and must never write what it did not see (C23).
CREATE POLICY chain_events_app_read ON chain_events
  FOR SELECT
  TO fiamora_app
  USING (true);--> statement-breakpoint

GRANT SELECT ON chain_events TO fiamora_app;--> statement-breakpoint
GRANT SELECT, INSERT ON chain_events TO fiamora_chain;--> statement-breakpoint

ALTER TABLE chain_watcher_cursor ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE chain_watcher_cursor FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- The cursor is the watcher's own position and nothing else's. UPDATE is the
-- point of it, so this one is FOR ALL — "how far I have read" is a what-I-see-now
-- fact, the `chain_service_status` class, not a what-happened one.
CREATE POLICY chain_watcher_cursor_service_write ON chain_watcher_cursor
  FOR ALL
  TO fiamora_chain
  USING (true)
  WITH CHECK (true);--> statement-breakpoint

-- THE APP GETS NOTHING HERE, not even SELECT. The cursor is not a fact about any
-- tenant's assets; it is this service's own bookkeeping, and a request handler
-- has no question it answers. Kept narrow deliberately rather than by omission.

GRANT SELECT, INSERT, UPDATE ON chain_watcher_cursor TO fiamora_chain;
