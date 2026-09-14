-- THE PAIR CARRIES ITS OWN CLOCK (PR 9b, the architect's §3 — E1 commit 4). Three
-- nullable columns on chain_service_status, and nothing else: no policy, grant or
-- data change, no other table. `vendored_spec_version` beside `runtime_spec_version`
-- is what makes a runtime boundary VISIBLE on the panel under a hand drive — equal
-- is the pair, unequal is a MISMATCH in words; `version_pair_at` is the pair's own
-- clock (`heartbeat_at` is the worker's pulse and a hand command must not fake one;
-- `updated_at` moves with the pulse too); `version_pair_by` names the command that
-- wrote it. Written by every node-dialling command at boot, BEFORE the P29 refusal
-- decides, so a refused command has recorded the mismatch it refused on. Grants on
-- chain_service_status are table-level (0031) and the new columns inherit them.
ALTER TABLE "chain_service_status" ADD COLUMN "vendored_spec_version" bigint;--> statement-breakpoint
ALTER TABLE "chain_service_status" ADD COLUMN "version_pair_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chain_service_status" ADD COLUMN "version_pair_by" text;