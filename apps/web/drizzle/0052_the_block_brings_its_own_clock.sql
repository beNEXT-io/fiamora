-- THE BLOCK'S OWN CLOCK (P33, R44 — Checkpoint C commit 19). Nullable: rows harvested
-- before this migration have no block time and never will, so the interpreter falls
-- back to now() and PRINTS that it did. Filled by the WATCHER at harvest, from
-- Timestamp::Now at the block hash, and only for blocks that keep at least one event.
-- No grant, RLS or policy change: grants on chain_events are table-level (0036) and a
-- new column inherits them.
ALTER TABLE "chain_events" ADD COLUMN "block_time" timestamp with time zone;