-- SPEC-0003 step 4 — the investor read path. Policies only; no tables.
--
-- Its own migration, and named for what it does, because migration history is
-- audit evidence: this is the moment offerings became visible to someone other
-- than their operator, and that should be legible from the filename (0006's
-- discipline).
--
-- TWO POLICIES, and the count is declared before this file was written (B13,
-- the ADR-0014 precedent). Both FOR SELECT, and there is deliberately NO write
-- policy for either: migration 0006 exists because a FOR ALL policy keyed on a
-- user GUC let that GUC authorise a DELETE — `USING` governs DELETE and there
-- is no `WITH CHECK` to fall back on.
--
-- WHY THESE ARE THE FIRST POLICIES IN THIS DATABASE TO REFERENCE ANOTHER TABLE.
-- Every policy before this one compares a column to a GUC. An investor's
-- visibility is not a fact about an offering row — it is a fact about the
-- relationship between that row and the reader — so it cannot be expressed
-- without looking at `participations`. The subquery runs under the CALLER's own
-- RLS, which is what makes this safe: it sees exactly the rows
-- `participations_self_read` admits, meaning the caller's own participations
-- and nothing else.
--
-- THE EDGE IS ONE-DIRECTIONAL AND MUST STAY SO. `offerings` and `assets` may
-- look at `participations`; nothing on `participations` may look back. Postgres
-- raises `infinite recursion detected in policy` on a genuine cycle, so a
-- reverse edge fails loudly rather than silently — but it fails on every read,
-- so the constraint is recorded here rather than discovered in production.
--> statement-breakpoint

-- The venue's LIVE offerings, to a VERIFIED participant of that venue.
--
-- `status = 'live'` excludes `completed` and `paused` as well as `draft`: four
-- values exist and exactly one is offerable.
--
-- `ruleset_version IS NOT NULL` is a fail-closed clause, not a formality. The
-- column is nullable, so an offering can exist with nothing pinned — and an
-- offering nobody can judge must not be an offering somebody can see. Making it
-- invisible at the substrate means the application cannot accidentally render
-- an unjudged deal by forgetting a check.
--
-- The predicate deliberately does NOT mention `tenant_id`. The drift guard that
-- keeps widening policies SELECT-only excludes any policy whose expression
-- contains that string, so naming it here would quietly opt these two out of
-- the check that matters most for them. `marketplace_id` is sufficient: a
-- marketplace belongs to exactly one tenant, so venue-scoping IS tenant-scoping
-- by construction.
CREATE POLICY offerings_participant_read ON offerings
  FOR SELECT TO fiamora_app
  USING (
    status = 'live'
    AND ruleset_version IS NOT NULL
    AND EXISTS (
      SELECT 1
        FROM participations p
       WHERE p.marketplace_id = offerings.marketplace_id
         AND p.user_id = nullif(current_setting('app.user_id', true), '')::uuid
         AND p.verified_at IS NOT NULL
    )
  );--> statement-breakpoint

-- An asset, reachable ONLY through an offering the caller can already see.
--
-- This deliberately does not restate the predicate above. The subquery runs
-- under the caller's RLS, so `o` is already restricted to live, pinned, this
-- venue, verified — which is exactly "reachable through a live VISIBLE
-- offering", with `visible` doing the work. Copying the conditions would be the
-- same hand-maintained duplication that has cost this repo four rounds, and the
-- copy would drift the first time one side was edited.
--
-- The cost, stated so it is a choice: widening `offerings` widens `assets` too.
-- The negative-space test that asserts an asset with no live offering returns
-- zero rows is what makes that loud rather than quiet.
CREATE POLICY assets_participant_read ON assets
  FOR SELECT TO fiamora_app
  USING (EXISTS (SELECT 1 FROM offerings o WHERE o.asset_id = assets.id));
