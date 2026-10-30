-- THE WATCHER'S HALT BESIDE THE HEARTBEAT (chain chore 3, R-46's second half). Three
-- nullable columns on chain_service_status, and nothing else: no policy, grant or data
-- change, no other table, no backfill. The halt was the one thing `serve` knew about
-- itself and never wrote to the row the desk reads; on 30 October the testnet's runtime
-- moved under a running `serve`, the watcher halted as built, and the desk said nothing.
-- Now `serve` writes `watch_halted_at`, `watch_halt_block` (the block the cursor rests
-- on, read from the cursor row) and `watch_halt_text` (the halt's own sentence) at the
-- halt, and nulls all three at its start and when the watch resumes — so the three are
-- non-null exactly while a running `serve` knows its watcher to be halted. Grants on
-- chain_service_status are table-level (0031) and the new columns inherit them.
ALTER TABLE "chain_service_status" ADD COLUMN "watch_halted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_service_status" ADD COLUMN "watch_halt_block" bigint;--> statement-breakpoint
ALTER TABLE "chain_service_status" ADD COLUMN "watch_halt_text" text;