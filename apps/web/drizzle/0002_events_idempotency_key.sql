ALTER TABLE "events" ADD COLUMN "reference" text;--> statement-breakpoint
CREATE UNIQUE INDEX "events_tenant_reference_key" ON "events" USING btree ("tenant_id","reference");