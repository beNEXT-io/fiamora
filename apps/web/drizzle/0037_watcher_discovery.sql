-- ════════════════════════════════════════════════════════════════════════════
--  A WATCHER MUST BE ABLE TO RECOGNISE WHAT IT SEES — ruling 24, tiers 1 and 2
-- ════════════════════════════════════════════════════════════════════════════
--
-- THE SAME SHAPE AS #103's `chain_jobs_service_drain`, for the same reason and
-- with the same containment. That migration's sentence was "a queue must be
-- visible to its drain"; this one's is that a chain event carries no tenant, so
-- the service cannot enter tenant scope until it has worked out whose the event
-- is — and working that out is a READ.
--
-- Measured, not assumed: with a settlement planted for one tenant, the owner
-- sees one row and `fiamora_chain` without tenant context sees ZERO. Tier 1 is
-- "match the event's settlement_ref against chain_settlements", and it returns
-- nothing at all without this.
--
-- WHAT EACH ONE IS FOR
--
--   chain_settlements   TIER 1, ours by reference. Every settlement we
--                       originate has its ref in this table before the extrinsic
--                       exists (C32's row-before-submit), so a ref that matches
--                       is ours — O(1), no cryptography, and it catches the
--                       adopted and the acknowledgement-lost alike.
--
--   chain_assets        TIER 2, external by key. `max_asset_id` bounds the trial
--                       decryption and is read from our own catalogue at scan
--                       time — a limit read beats a belief. And once a leg
--                       decrypts, its cleartext asset id is mapped back through
--                       `on_chain_asset_id` to learn whose asset it is.
--
--   chain_evidence      WHERE A BACKFILL STARTS. Ruling 24 bounds a cold start
--                       at our own first recorded activity rather than at block
--                       zero, and this table is where that block number lives —
--                       every confirmed extrinsic we have submitted wrote one.
--                       Un-contexted it returned NULL and the watcher silently
--                       decided to start at the head, which is the "not an error,
--                       an empty result" failure `with_tenant` warns about; a
--                       test caught it.
--
--   chain_asset_seats   Which key index our seat occupies, READ rather than
--                       assumed. Our own `create_asset` puts one platform key at
--                       index 0 holding both roles, but the rider is explicit
--                       that the seat is read, and the alternative is scanning
--                       every index on every leg.
--
-- WHY THIS IS CONTAINED, in the words the precedent used
--
--   FOR SELECT ONLY. Never INSERT, never UPDATE. An un-contexted write matches
--   no rows and fails its WITH CHECK, exactly as before. The watcher reads the
--   row, LEARNS its tenant_id from it, and every mutation afterwards happens
--   inside `with_tenant`.
--
--   TO fiamora_chain. Role-scoped, so `fiamora_app` is untouched — a request
--   handler still sees only its own tenant's settlements, assets and seats.
--
-- Permissive policies OR together, so each sits BESIDE its table's tenant policy
-- rather than replacing it. The tenant isolation is unchanged for every other
-- role and every other operation.
--
-- WHY NOT AN UNTENANTED INDEX TABLE INSTEAD. The alternative was a
-- `settlement_ref -> tenant_id` table with no RLS, written when we raise a
-- settlement. It would avoid this widening and introduce something worse: a
-- second copy of a mapping that already exists, which is rule 15's mirror —
-- two lists that agree with each other until the day they do not, with the
-- watcher trusting the copy. The estate already ruled this exact trade once.

CREATE POLICY chain_settlements_service_discovery ON chain_settlements
  FOR SELECT
  TO fiamora_chain
  USING (true);--> statement-breakpoint

CREATE POLICY chain_assets_service_discovery ON chain_assets
  FOR SELECT
  TO fiamora_chain
  USING (true);--> statement-breakpoint

CREATE POLICY chain_asset_seats_service_discovery ON chain_asset_seats
  FOR SELECT
  TO fiamora_chain
  USING (true);--> statement-breakpoint

CREATE POLICY chain_evidence_service_discovery ON chain_evidence
  FOR SELECT
  TO fiamora_chain
  USING (true);
