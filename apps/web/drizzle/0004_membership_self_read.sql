-- SPEC-0001 step 5 — let a user find their own memberships.
--
-- THE PROBLEM
--
-- `memberships` is the user→tenant index, but 0001 policied it purely on
-- tenant_id. So answering "which tenant does this user belong to?" required
-- already knowing the tenant: with no context set the user's own membership row
-- is invisible, and sign-in could never establish a tenant at all.
--
-- That is the same shape as the bootstrap problem in 0001, one layer up. There
-- it was solved by generating the id and setting context before inserting; here
-- there is nothing to generate — the answer lives in a row we cannot see.
--
-- THE RESOLUTION
--
-- A second GUC, `app.user_id`, set server-side from the session exactly as
-- `app.tenant_id` is, and a policy that admits a row when EITHER the tenant
-- matches the active tenant context OR the row belongs to the active user.
--
-- This does not widen tenant isolation. Without `app.user_id` the policy behaves
-- exactly as before; with it, a user sees their own membership rows and nothing
-- else. It is narrower than the alternatives: denormalising the tenant onto
-- `users` would duplicate the source of truth, and dropping RLS from
-- `memberships` would expose every customer's membership graph to the app role.
--
-- Both GUCs are transaction-local (`set_config(..., true)`), so neither leaks to
-- the next checkout of a pooled connection.

--> statement-breakpoint
DROP POLICY IF EXISTS memberships_tenant_isolation ON memberships;
--> statement-breakpoint

CREATE POLICY memberships_tenant_isolation ON memberships
  USING (
    tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid
    OR user_id = nullif(current_setting('app.user_id', true), '')::uuid
  )
  -- WITH CHECK stays tenant-only on purpose. Reading your own membership is
  -- self-service; CREATING one is a tenant operation, and letting `app.user_id`
  -- authorise an insert would let a session mint its own membership of any
  -- tenant it named.
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);
