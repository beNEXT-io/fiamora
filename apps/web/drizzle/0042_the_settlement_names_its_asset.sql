-- ════════════════════════════════════════════════════════════════════════════
--  THE SETTLEMENT NAMES ITS ASSET; NO ONE GUESSES FOR IT — ruling 30
-- ════════════════════════════════════════════════════════════════════════════
--
-- `chain_settlements` recorded no asset. Not the settlement, not the legs. So
-- every consumer that needed one invented the same join:
--
--     join chain_assets ca on ca.tenant_id = cs.tenant_id where cs.id = $1 limit 1
--
-- which is correct only when a tenant holds exactly ONE tokenized asset.
-- Nothing enforces that: `chain_assets` is unique on `asset_id`, never on
-- `tenant_id`. Two live queries guessed — the holdings delta on
-- `ReceiverClaimed`, and the revert job's header, which took
-- `on_chain_asset_id` from an arbitrary row and built a proof against it.
--
-- Every test fixture created exactly one chain asset per tenant, so the
-- arbitrary pick was right by accident and the whole suite was blind to it. It
-- was proven by planting a second asset and forcing it into the winning
-- position, not by argument.
--
-- THE GUESS WAS NOT LAZINESS. `fiamora_chain` holds no grant whatsoever on
-- `orders`, `offerings` or `assets` (C21) — measured, not assumed — so the
-- domain path that answers "which asset is this settlement in?" is unreachable
-- from the sidecar for BOTH origins. The tenant-join was the only reachable
-- path, and it was wrong. The lawful answer is for the settlement to carry it.
--
-- CONTAINMENT, FOR THE RECORD (founder's note): the chain is the arbiter, so a
-- wrong-asset revert proof fails verification rather than moving funds, and
-- `commit_after_inclusion` refuses to advance without inclusion. The estate
-- bounded the blast radius. That bounds the damage, not the defect.

-- ─── 1 · The column, NULLABLE for the length of this migration ──────────────
--
-- The generated statement was `ADD COLUMN ... NOT NULL` in one breath, which
-- Postgres refuses against any existing row. Split by hand so the backfill has
-- somewhere to land; the constraint is restored at step 5 and the table never
-- ends this migration permitting a nameless settlement.
ALTER TABLE "chain_settlements" ADD COLUMN "chain_asset_id" uuid;--> statement-breakpoint

-- ─── 2 · No external settlement may be backfilled ───────────────────────────
--
-- A BACKFILL NEVER GUESSES. For `origin = 'external'` there is no derivable
-- answer in this database at all: the asset came from the opened leg on chain,
-- and the ingest discarded it. Deriving one here would be inventing the very
-- fact the defect was about.
--
-- This is true today because the ingest has never run live. The assert is what
-- keeps that a checked fact rather than a remembered one — if it ever fires, a
-- person derives those rows from the harvest by hand and re-runs.
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM chain_settlements WHERE origin = 'external';
  IF n <> 0 THEN
    RAISE EXCEPTION
      'ruling 30: % external settlement(s) exist and cannot be backfilled — '
      'their asset came from the opened leg on chain and was discarded. '
      'Derive them from chain_events (the harvest) by hand, then re-run. A backfill never guesses.', n;
  END IF;
END $$;--> statement-breakpoint

-- ─── 3 · Backfill the platform rows, once, at migrator privilege ────────────
--
-- THE WALL IS FOR THE SERVICE, NOT THE SURGEON. `fiamora_chain` may never walk
-- `orders → offerings → assets`; this migration runs as the owner and may, one
-- time, lawfully. Every hop is same-tenant, so the walk cannot cross a tenant
-- even in principle.
UPDATE chain_settlements cs
   SET chain_asset_id = ca.id
  FROM orders o
  JOIN offerings off ON off.tenant_id = o.tenant_id AND off.id = o.offering_id
  JOIN chain_assets ca ON ca.tenant_id = off.tenant_id AND ca.asset_id = off.asset_id
 WHERE cs.origin = 'platform'
   AND cs.order_id = o.id
   AND cs.tenant_id = o.tenant_id;--> statement-breakpoint

-- ─── 4 · Nothing may survive unnamed ────────────────────────────────────────
--
-- Step 5's `SET NOT NULL` would refuse anyway, but with "column contains null
-- values" and no hint as to which row or why. A platform settlement whose
-- offering's asset was never tokenized lands here, and that is a real state
-- worth naming rather than a puzzle worth debugging.
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM chain_settlements WHERE chain_asset_id IS NULL;
  IF n <> 0 THEN
    RAISE EXCEPTION
      'ruling 30: % settlement(s) still unnamed after the backfill — most likely '
      'an order whose offering''s asset has no chain_assets row (never tokenized). '
      'Resolve those rows, then re-run.', n;
  END IF;
END $$;--> statement-breakpoint

-- ─── 5 · The constraint the column existed for ──────────────────────────────
--
-- A settlement whose asset is unknown IS the state that produced the defect, so
-- it is unrepresentable from here on. Both write sites already hold the value:
-- the ingest resolves it from the opened leg (and stops discarding it), the
-- settle path from its own precondition. Nothing has to go looking.
ALTER TABLE "chain_settlements" ALTER COLUMN "chain_asset_id" SET NOT NULL;--> statement-breakpoint

-- ─── 6 · Same-tenant by key (ADR-0015) ──────────────────────────────────────
--
-- The target `chain_assets_tenant_id_key` already existed — ruling 26's
-- redundant-looking unique earning its second use — so no new constraint was
-- needed for the FK to swear to the pair. A settlement cannot name another
-- tenant's asset even if the id were guessed correctly.
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_tenant_chain_asset_fk" FOREIGN KEY ("tenant_id","chain_asset_id") REFERENCES "public"."chain_assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chain_settlements_chain_asset_idx" ON "chain_settlements" USING btree ("chain_asset_id");
