-- ================================================================
-- SPEC-0005 W1 — the mediator requirement on the offering, and the desk's
-- first writes: referrals, decisions, holds. ONE migration, the one the
-- founder applies himself (click 0).
--
-- THE SEATS' COMPOSITE TARGET FIRST. drizzle-kit emits a unique constraint
-- added to an EXISTING table after every foreign key in the file, and two of
-- those keys point at it (`decisions_tenant_seat_fk`, `holds_tenant_seat_fk`):
-- in the order generated, the first would fail — there would be no unique
-- constraint matching the keys it names. The statement is moved here as
-- generated, before anything was applied; a snapshot carries no order. It is
-- 0025's need (`orders_tenant_id_key`, the target of SPEC-0004's settlements),
-- met inside this migration rather than in one of its own, so that 0058 stays
-- the one the brief's click 0 names.
-- ================================================================
ALTER TABLE "seats" ADD CONSTRAINT "seats_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
CREATE TABLE "decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"verdict_id" uuid NOT NULL,
	"author_kind" text NOT NULL,
	"seat_id" uuid,
	"user_id" uuid,
	"act" text NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "decisions_tenant_settlement_key" UNIQUE("tenant_id","settlement_id"),
	CONSTRAINT "decisions_author_kind_check" CHECK ("decisions"."author_kind" in ('person', 'rule_engine', 'agent')),
	CONSTRAINT "decisions_act_check" CHECK ("decisions"."act" in ('affirm', 'refuse')),
	CONSTRAINT "decisions_person_names_its_seat" CHECK ("decisions"."author_kind" <> 'person' or ("decisions"."seat_id" is not null and "decisions"."user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"settlement_id" uuid NOT NULL,
	"seat_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holds_expiry_after_creation" CHECK ("holds"."expires_at" > "holds"."created_at")
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "referrals_tenant_order_key" UNIQUE("tenant_id","order_id"),
	CONSTRAINT "referrals_outcome_check" CHECK ("referrals"."outcome" in ('cleared', 'referred'))
);
--> statement-breakpoint
-- THE MEDIATOR REQUIREMENT (D-1, ruled 5 October 2026). The regime is the
-- offering's: whether a mediator reviews every subscription under it, and why,
-- in its issuer's words. Both are pinned at publication beside the ruleset and
-- never updated — the trigger at the foot of this file refuses it, so a change
-- of mind is a new offering. The default is what makes every offering that
-- exists "not required", and its reason null, without a backfill.
ALTER TABLE "offerings" ADD COLUMN "mediator_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "offerings" ADD COLUMN "mediator_requirement_reason" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_tenant_verdict_fk" FOREIGN KEY ("tenant_id","verdict_id") REFERENCES "public"."verdicts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_tenant_seat_fk" FOREIGN KEY ("tenant_id","seat_id") REFERENCES "public"."seats"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_tenant_settlement_fk" FOREIGN KEY ("tenant_id","settlement_id") REFERENCES "public"."chain_settlements"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holds" ADD CONSTRAINT "holds_tenant_seat_fk" FOREIGN KEY ("tenant_id","seat_id") REFERENCES "public"."seats"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_tenant_order_fk" FOREIGN KEY ("tenant_id","order_id") REFERENCES "public"."orders"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_tenant_offering_fk" FOREIGN KEY ("tenant_id","offering_id") REFERENCES "public"."offerings"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decisions_tenant_idx" ON "decisions" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "holds_tenant_idx" ON "holds" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "holds_settlement_idx" ON "holds" USING btree ("tenant_id","settlement_id");--> statement-breakpoint
CREATE INDEX "referrals_tenant_idx" ON "referrals" USING btree ("tenant_id");

-- ================================================================
-- POSTURE — born complete (ADR-0014/0015). drizzle expresses neither FORCE
-- ROW LEVEL SECURITY, nor policies, nor grants, nor triggers (0001, 0056), so
-- the half that enforces anything is written here, in the migration that
-- creates the tables.
--
-- THE DESK'S THREE TABLES are `platform`'s and tenant-scoped: ENABLE and
-- FORCE, the house's tenant policy as 0031 writes it, and SELECT and INSERT to
-- the app ALONE. No UPDATE, no DELETE: a correction is a new row (I-4). A
-- renewed hold is a second hold; a decision is one per settlement and is never
-- edited — which is also why it names no job (addendum 2): the mediate job is
-- born after the row, and its reference IS the row's settlement and verdict.
--
-- NOTHING TO fiamora_chain, by omission and on purpose. The gateway reads no
-- table of the desk's, so a person's hold or decision is never a signal on the
-- interpreter's path (R-16) — the key signs only what a verdict on the
-- settlement says. The substrate guard's "holds no grant at all on any table
-- outside the chain slice" keeps this sentence true.
--
-- Every policy compares against `nullif(current_setting(...), '')::uuid`:
-- cleared context is an empty string, and `''::uuid` raises rather than
-- matching no rows.
-- ================================================================

ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE referrals FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY referrals_tenant_isolation ON referrals
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT ON referrals TO fiamora_app;--> statement-breakpoint

ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE decisions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY decisions_tenant_isolation ON decisions
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT ON decisions TO fiamora_app;--> statement-breakpoint

ALTER TABLE holds ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE holds FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY holds_tenant_isolation ON holds
  FOR ALL
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint
GRANT SELECT, INSERT ON holds TO fiamora_app;--> statement-breakpoint

-- ================================================================
-- THE REQUIREMENT, PINNED — the ruling's second sentence, made true.
--
-- A TRIGGER, NOT A GRANT. The app keeps UPDATE on `offerings` for the rest of
-- an offering's life (publication itself, a pause), so a grant cannot say
-- "these two columns, once published, never". The trigger fires on an UPDATE
-- that names either column of an offering that has left its draft — live,
-- paused or completed — and refuses it, for every role, the owner included:
-- a trigger is the table's, not a privilege. Publication itself passes: it
-- writes both columns while the row is still a draft.
-- ================================================================

CREATE FUNCTION offerings_requirement_is_pinned() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'the mediator requirement is pinned at publication: offering % is %, and its requirement never changes; a change of mind is a new offering', OLD.id, OLD.status
    USING ERRCODE = 'check_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER offerings_requirement_pinned
  BEFORE UPDATE OF mediator_required, mediator_requirement_reason ON offerings
  FOR EACH ROW
  WHEN (OLD.status <> 'draft')
  EXECUTE FUNCTION offerings_requirement_is_pinned();
