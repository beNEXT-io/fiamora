-- SECURITY FIX — 0004 widened DELETE and UPDATE as well as SELECT.
--
-- Deliberately its own migration rather than a section inside 0005: migration
-- history is audit evidence, and a correction to a previously-shipped access
-- control should be legible from the filename alone, not buried in a feature.
--
-- THE DEFECT
--
-- 0004 let a user find their own membership before any tenant context existed,
-- by adding `OR user_id = app.user_id` to the `memberships` policy. That policy
-- is declared FOR ALL. `USING` governs DELETE and UPDATE as well as SELECT, and
-- DELETE has no `WITH CHECK` to fall back on — so with `app.user_id` set, this
-- was permitted by both policy and grant:
--
--   set_config('app.user_id', <me>, true);
--   delete from memberships where user_id = <me>;   -- 1 row
--
-- Verified against Postgres 16 as `fiamora_app`: one row affected under the
-- 0004 shape, zero under this one. Nothing in the application does it —
-- `withUser` is used only for reads — but the privilege existed regardless, and
-- a user deleting their own owner membership would strand a tenant with no
-- route back into it. UPDATE was open the same way, so a member could have
-- promoted themselves.
--
-- 0004's comment was right about WITH CHECK and wrong about what USING covers:
-- it reasoned only about INSERT, which WITH CHECK does guard.
--
-- THE FIX
--
-- Keep the tenant policy FOR ALL, and express the self-read as its own FOR
-- SELECT policy. Permissive policies are OR'd within a command, so SELECT
-- behaves exactly as it did; UPDATE and DELETE are once again governed solely
-- by tenant context. This is the same shape 0005 uses for public reads, and it
-- is the shape any future widening should take.

--> statement-breakpoint
DROP POLICY IF EXISTS memberships_tenant_isolation ON memberships;
--> statement-breakpoint

CREATE POLICY memberships_tenant_isolation ON memberships
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
--> statement-breakpoint

-- TO fiamora_app for the same reason as 0005's public read: a policy that
-- widens access names the role it widens it for.
CREATE POLICY memberships_self_read ON memberships
  FOR SELECT
  TO fiamora_app
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
