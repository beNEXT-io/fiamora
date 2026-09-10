ALTER TABLE "chain_settlement_legs" ADD COLUMN "sender_reverted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_settlement_legs" ADD COLUMN "receiver_reverted_at" timestamp with time zone;--> statement-breakpoint
-- THE BACKFILL, and it is exact rather than a best effort.
--
-- Every revert measured to date is a SENDER revert: Sitting Four's, at block
-- 25761175, and there is no receiver-affirm producer before commit 7 for one to
-- have come from. So the old column's value belongs on the sender's side, and
-- nothing is guessed.
--
-- Hand-added to a generated file, as migration 0044's backfill was: drizzle-kit
-- emits DDL and has no way to say what the data should become. The DDL above is
-- generated and unedited.
UPDATE "chain_settlement_legs"
   SET "sender_reverted_at" = "reverted_at"
 WHERE "reverted_at" is not null;
