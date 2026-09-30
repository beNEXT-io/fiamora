CREATE TABLE "seats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"granted_by" uuid NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" uuid,
	"note" text,
	CONSTRAINT "seats_role_check" CHECK ("seats"."role" in ('issuer', 'mediator', 'auditor'))
);
--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seats" ADD CONSTRAINT "seats_tenant_asset_fk" FOREIGN KEY ("tenant_id","asset_id") REFERENCES "public"."assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "seats_tenant_idx" ON "seats" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "seats_user_idx" ON "seats" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seats_live_key" ON "seats" USING btree ("tenant_id","asset_id","user_id","role") WHERE "seats"."revoked_at" is null;--> statement-breakpoint

-- ================================================================
-- SPEC-0005 C1a — posture. Born complete (ADR-0014/0015).
--
-- drizzle expresses neither FORCE ROW LEVEL SECURITY, nor grants, nor
-- policies (see 0001), so the half that enforces anything is written here,
-- in the SAME migration that creates the table.
--
-- A SEAT is a person's power on one asset, inside one tenant. A person may
-- hold seats in SEVERAL tenants, and the desk's route says which one a
-- request is about — so before any tenant is bound, the server has to be
-- able to ask "which seats does this person hold?" and be answered across
-- tenants. That is the fourth chicken-and-egg, and it takes the shape the
-- second one took (memberships, 0004 as corrected by 0006):
--
--   1. `withUser` sets `app.user_id` from the session. The person's own
--      seats become readable, in every tenant, and nothing else does.
--   2. Among the tenants those rows name — and only among them — the server
--      finds the one whose slug the route carries.
--   3. Only then does `withTenant` run, for everything the page renders.
--
-- The order is the safety property. A tenant is bound because the person's
-- own rows name it, never because a URL said so.
--
-- TWO POLICIES, in 0006's shape exactly and in participations' form of it
-- (0016): the tenant's policy FOR ALL, and the self-read as ITS OWN
-- FOR SELECT policy. 0006 exists because a FOR ALL policy keyed on
-- `app.user_id` let that GUC authorise a DELETE — `USING` governs UPDATE and
-- DELETE, and DELETE has no `WITH CHECK` to fall back on. Here that would be
-- a person revoking, or un-revoking, their own seat. So `app.user_id` reads
-- and does nothing else: every grant and every revocation goes through
-- tenant context.
--
-- BOTH `TO fiamora_app`. A policy names the role it is written for; a role
-- with no policy on a FORCE-RLS table sees no row, whatever it is granted.
--
-- Both compare against `nullif(current_setting(...), '')::uuid`: cleared
-- context is an empty string, and `''::uuid` raises rather than matching no
-- rows.
-- ================================================================

ALTER TABLE seats ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE seats FORCE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE POLICY seats_tenant_isolation ON seats
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

CREATE POLICY seats_self_read ON seats
  FOR SELECT TO fiamora_app
  USING (user_id = nullif(current_setting('app.user_id', true), '')::uuid);--> statement-breakpoint

-- SELECT, INSERT, UPDATE — AND NO DELETE. Revocation is an UPDATE of
-- `revoked_at` and `revoked_by`; a revoked seat stays as history, and the
-- partial unique above is what lets the same seat be granted again as a new
-- row. Granted explicitly, as every table's are (0001): nothing is inherited.
--
-- NOTHING TO fiamora_chain, by omission and on purpose (SPEC-0004 C21/C23).
-- The sidecar holds keys; who may author a decision is not its to read. The
-- substrate guard's "holds no grant at all on any table outside the chain
-- slice" is what keeps this sentence true.
GRANT SELECT, INSERT, UPDATE ON seats TO fiamora_app;