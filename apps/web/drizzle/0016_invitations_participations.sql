CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"marketplace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"invited_by" uuid NOT NULL,
	"redeemed_at" timestamp with time zone,
	"redeemed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitations_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "invitations_status_check" CHECK ("invitations"."status" in ('pending', 'redeemed'))
);
--> statement-breakpoint
CREATE TABLE "participations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"marketplace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"status" text DEFAULT 'invited' NOT NULL,
	"investor_category" text,
	"jurisdiction" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "participations_venue_user_key" UNIQUE("tenant_id","marketplace_id","user_id"),
	CONSTRAINT "participations_status_check" CHECK ("participations"."status" in ('invited', 'active'))
);
--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_redeemed_by_users_id_fk" FOREIGN KEY ("redeemed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_tenant_marketplace_fk" FOREIGN KEY ("tenant_id","marketplace_id") REFERENCES "public"."marketplaces"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_tenant_marketplace_fk" FOREIGN KEY ("tenant_id","marketplace_id") REFERENCES "public"."marketplaces"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_tenant_invitation_fk" FOREIGN KEY ("tenant_id","invitation_id") REFERENCES "public"."invitations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitations_tenant_idx" ON "invitations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "participations_tenant_idx" ON "participations" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "participations_user_idx" ON "participations" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_oidc_identity_key" ON "users" USING btree ("oidc_issuer","oidc_subject") WHERE "users"."oidc_issuer" is not null and "users"."oidc_subject" is not null;--> statement-breakpoint

-- ================================================================
-- SPEC-0003 step 2 — posture. Born complete (ADR-0014/0015).
--
-- drizzle 0.44 expresses neither FORCE ROW LEVEL SECURITY, nor grants, nor
-- policies (see 0001), so the half that actually enforces anything is written
-- here, in the SAME migration that creates the tables.
--
-- FOUR POLICIES, and the count is deliberate. Two of them are the usual
-- tenant isolation; the other two are the narrow reads that make an invitee
-- possible at all — someone who by construction has no tenant, no membership
-- and no participation.
--
-- THE CHOREOGRAPHY, because it is the one place the server assumes tenant
-- context on behalf of a user who has none of their own:
--
--   1. The invitee presents a token. `withInvitationToken` sets
--      `app.invitation_token_hash` and reads exactly one invitation row —
--      no tenant context, FOR SELECT only, cannot enumerate.
--   2. That row NAMES its tenant. Only then does the server open
--      `withTenant(invitation.tenant_id)` to write: the participation INSERT,
--      the redeemed-mark UPDATE, and later `declareCategorisation`.
--
-- The order is the safety property. Tenant context is established because the
-- token proved which tenant, never before and never from anything the caller
-- said. Reversing those two steps would let a request choose its own tenant.
--
-- And there is deliberately NO user-GUC WRITE policy. Migration 0006 exists
-- because a FOR ALL policy keyed on `app.user_id` let that GUC authorise a
-- DELETE — `USING` governs DELETE and there is no `WITH CHECK` to fall back
-- on. So `participations_self_read` stays FOR SELECT, and every write goes
-- through tenant context.
-- ================================================================

ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY invitations_tenant_isolation ON invitations
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- B3: the invitee's read. Keyed on the HASH, not the token — the secret never
-- enters a database session, so it cannot surface in pg_stat_activity or a
-- statement log. Compared as text: an unexpected value simply matches no rows.
--
-- FOR SELECT only. This admits exactly the row whose token the caller already
-- holds, so it cannot enumerate and reaches no other table. Unset, it matches
-- nothing — "no context, no rows" still holds.
CREATE POLICY invitations_token_read ON invitations
  FOR SELECT TO fiamora_app
  USING (token_hash = nullif(current_setting('app.invitation_token_hash', true), ''));--> statement-breakpoint

ALTER TABLE participations ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE participations FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY participations_tenant_isolation ON participations
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- The investor's self-read, in migration 0006's shape exactly. This is what
-- step 4's offering read path is built on: an investor resolves their own
-- participations under `withUser` alone, with NO tenant context — because
-- establishing tenant context to then narrow it with policy is precisely the
-- mistake SPEC-0003's C1 records (permissive policies OR; the broad context
-- wins). Narrow the context, do not broaden and filter.
CREATE POLICY participations_self_read ON participations
  FOR SELECT TO fiamora_app
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON invitations, participations TO fiamora_app;
