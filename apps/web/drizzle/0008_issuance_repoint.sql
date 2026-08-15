-- SPEC-0002 step 2 / ADR-0012 — the issuance domain model, part 2 of 2 (contract).
--
-- Drops what 0007's additions supersede, and re-points chain_assets at the
-- Asset. Kept separate from 0007 so neither half contains an ambiguous
-- drop+add in one table — see the note at the head of 0007.

-- ---------------------------------------------------------------------------
-- Emptiness guard, again: the ADD COLUMN ... NOT NULL below has no default, and
-- 0007 and 0008 may not be applied in the same sitting.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM chain_assets) OR EXISTS (SELECT 1 FROM offerings) THEN
    RAISE EXCEPTION 'migration 0008 assumes chain_assets and offerings are empty (ADR-0012 was timed for that); they are not, so a backfill is needed before this can run';
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "chain_assets" DROP CONSTRAINT "chain_assets_offering_id_offerings_id_fk";--> statement-breakpoint

-- The old `asset_id` was `text` — the on-chain ticker. ADR-0012's amendment
-- gives that name to the FK instead, so the ticker moves to `chain_ref` (added
-- in 0007) and this column is replaced rather than cast.
--
-- Dropped and re-added rather than ALTER ... SET DATA TYPE uuid, which drizzle
-- generated and Postgres refuses: text has no implicit cast to uuid. A USING
-- clause would satisfy the parser while implying the old tickers convert into
-- the new references, which is not what happens — they are a different fact.
-- The table is empty, so nothing is lost by saying so plainly.
ALTER TABLE "chain_assets" DROP COLUMN "asset_id";--> statement-breakpoint
ALTER TABLE "chain_assets" ADD COLUMN "asset_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_assets" ADD CONSTRAINT "chain_assets_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- One on-chain token per Asset per chain. This is the constraint ADR-0012 asks
-- for, and the reason the ticker had to give up the `asset_id` name: landing it
-- on the old column would have enforced "one Asset per ticker per chain", a
-- different and wrong rule.
CREATE UNIQUE INDEX "chain_assets_asset_chain_key" ON "chain_assets" USING btree ("asset_id","chain");--> statement-breakpoint
ALTER TABLE "chain_assets" DROP COLUMN "offering_id";--> statement-breakpoint
ALTER TABLE "offerings" DROP COLUMN "total_tokens";
