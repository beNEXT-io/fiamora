ALTER TABLE "chain_jobs" ADD COLUMN "absent_reads" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_absent_reads_nonnegative" CHECK ("chain_jobs"."absent_reads" >= 0);--> statement-breakpoint
ALTER TABLE "chain_jobs" ADD CONSTRAINT "chain_jobs_absent_reads_within_deferrals" CHECK ("chain_jobs"."absent_reads" <= "chain_jobs"."deferrals");