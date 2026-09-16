-- THE HOLDINGS ROW CARRIES ITS OWN CLOCK (PR 10, item 7 — 5(e); the one migration this PR
-- expects). One nullable column on chain_holdings_events and nothing else: no policy, grant
-- or data change, no other table. `observed_at` is the ingestion clock and is not repurposed;
-- `block_time` is the block's own, written by the interpreter from the harvested event's
-- (0052) as it appends the delta, null only for a row whose block was harvested before 0052.
-- 7.1's Q8 read an observed_at of 20:47:58Z for a block of 20:40:18Z. Grants on
-- chain_holdings_events are table-level (0026) and the new column inherits them.
ALTER TABLE "chain_holdings_events" ADD COLUMN "block_time" timestamp with time zone;