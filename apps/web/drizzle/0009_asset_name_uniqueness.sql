-- SPEC-0002 step 5a / B17 — one issuer, one asset class per display name.
--
-- A domain rule rather than double-submit armour: two "Ordinary Shares" under
-- one legal entity make the asset picker ambiguous, the cap table unreadable,
-- and every statement that names an asset unciteable. Double-submit protection
-- is a consequence of fixing that, not the reason to.
--
-- Its own migration rather than folded into 0007: that one shipped before
-- createAsset existed, migration history is audit evidence, and a constraint
-- added because a rule was articulated later should read as exactly that.
--
-- ADDITIONAL to the primary key, never a composite one. Case-folded because a
-- constraint that can be satisfied by spelling is not a constraint; whitespace
-- is collapsed by tidyName in platform.createAsset, the only writer.

-- ---------------------------------------------------------------------------
-- Duplicate guard.
--
-- CREATE UNIQUE INDEX on a table that already violates it fails with a message
-- about an index, which says nothing about the rule being introduced or which
-- rows broke it. Six lines to fail in the domain's own words instead.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  offending text;
BEGIN
  SELECT string_agg(format('%s/%s (%s rows)', tenant_id, legal_entity_id, n), '; ')
    INTO offending
    FROM (
      SELECT tenant_id, legal_entity_id, lower(name) AS folded, count(*) AS n
        FROM assets
       GROUP BY tenant_id, legal_entity_id, lower(name)
      HAVING count(*) > 1
    ) duplicates;

  IF offending IS NOT NULL THEN
    RAISE EXCEPTION
      'migration 0009 requires one asset per (tenant, legal entity, case-folded name); these already collide: %',
      offending;
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX "assets_tenant_entity_name_key" ON "assets" USING btree ("tenant_id","legal_entity_id",lower("name"));