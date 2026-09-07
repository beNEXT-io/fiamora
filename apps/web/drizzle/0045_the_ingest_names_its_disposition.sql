ALTER TABLE "chain_settlement_legs" DROP CONSTRAINT "chain_settlement_legs_pk";--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_pkey" PRIMARY KEY("settlement_id","leg_id");--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD COLUMN "deferrals" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_key_kind" text DEFAULT 'account' NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD COLUMN "ingest_disposition" text;--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_deferrals_nonnegative" CHECK ("chain_jobs"."deferrals" >= 0);--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_sender_key_kind_check" CHECK ("chain_settlement_legs"."sender_key_kind" in ('account', 'encryption'));--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD CONSTRAINT "chain_settlement_legs_receiver_key_kind_check" CHECK ("chain_settlement_legs"."receiver_key_kind" in ('account', 'encryption'));--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_ingest_disposition_check" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."ingest_disposition" in ('recorded', 'unindexed', 'cleared'));--> statement-breakpoint
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_disposition_is_external" CHECK ("chain_settlements"."ingest_disposition" is null or "chain_settlements"."origin" = 'external');