ALTER TABLE "chain_watcher_cursor" DROP CONSTRAINT "chain_watcher_cursor_singleton";--> statement-breakpoint
ALTER TABLE "chain_holdings_events" ADD COLUMN "event_index" integer NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "chain_holdings_events_coordinates_key" ON "chain_holdings_events" USING btree ("block_number","event_index","account_public_key");--> statement-breakpoint
ALTER TABLE "chain_watcher_cursor" ADD CONSTRAINT "chain_watcher_cursor_named" CHECK ("chain_watcher_cursor"."id" in ('watcher', 'interpreter'));