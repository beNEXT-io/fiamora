-- ════════════════════════════════════════════════════════════════════════════
--  THE OLD HOLDINGS ROWS TAKE THEIR CLOCK FROM THE HARVEST — PR 11, item 9(b)
-- ════════════════════════════════════════════════════════════════════════════
--
-- 0054 gave `chain_holdings_events` a `block_time` — the block's own clock,
-- written by the interpreter from the harvested event as it appends the delta —
-- and no value for the rows that existed: Sitting Five's two (S1's claim, block
-- 25806759, 10 September), which the sitting read as `rows 2 · with_block_time
-- 0` (Sitting Seven's record, 0.5). The harvest carries every block's clock
-- (`chain_events.block_time`, 0052) at the same coordinates, so the value is
-- not guessed: it is copied across, ONCE, here.
--
-- BY THE OWNER, NOT A RUNTIME ROLE — 0042's shape (ruling 30's backfill). The
-- projection is append-only by grant (C19): `fiamora_chain` holds INSERT and
-- no UPDATE, and this migration does not change that; a migration runs as the
-- owner and may, one time, lawfully. No grant, no policy, no column: the
-- security-substrate guard's matrix is untouched.
--
-- A BACKFILL NEVER GUESSES. Before the UPDATE, every null-clock row must have a
-- clocked harvest row at its (block_number, event_index) — otherwise this
-- refuses, naming the count, and the operator derives the clock by hand.
-- After it, every row carries a clock, or this refuses.
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n
    FROM chain_holdings_events h
   WHERE h.block_time IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM chain_events e
        WHERE e.block_number = h.block_number
          AND e.event_index = h.event_index
          AND e.block_time IS NOT NULL);
  IF n <> 0 THEN
    RAISE EXCEPTION
      'PR 11 item 9(b): % holdings row(s) without a block_time have no clocked harvest row at '
      'their (block_number, event_index) — a backfill never guesses. Derive the clock from '
      'the chain by number, harvest it, then re-run.', n;
  END IF;
END $$;--> statement-breakpoint

-- ─── The copy, at migrator privilege ─────────────────────────────────────────
UPDATE chain_holdings_events h
   SET block_time = e.block_time
  FROM chain_events e
 WHERE e.block_number = h.block_number
   AND e.event_index = h.event_index
   AND e.block_time IS NOT NULL
   AND h.block_time IS NULL;--> statement-breakpoint

-- ─── Every row carries a clock now, or this refuses ──────────────────────────
DO $$
DECLARE total bigint; clocked bigint;
BEGIN
  SELECT count(*), count(block_time) INTO total, clocked FROM chain_holdings_events;
  IF total <> clocked THEN
    RAISE EXCEPTION
      'PR 11 item 9(b): % of % holdings rows still carry no block_time after the backfill',
      total - clocked, total;
  END IF;
END $$;
