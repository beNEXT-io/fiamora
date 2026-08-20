-- ORDERING CORRECTED BY HAND, and this is the one thing to know about this file.
--
-- `drizzle-kit generate` emitted the three `ADD CONSTRAINT … UNIQUE(tenant_id,
-- id)` statements at the END, after the composite foreign keys that reference
-- them. Postgres refuses that: a foreign key needs a unique constraint on
-- exactly the referenced columns to already exist. Applied as generated it
-- failed with
--
--   ERROR: there is no unique constraint matching given keys for referenced
--          table "offerings"
--
-- The statements are drizzle's, unmodified; only their order changed, and the
-- schema they produce is identical. Workflow rule 7 forbids hand-editing the
-- generated SQL HISTORY — migrations already applied — not repairing an
-- unapplied file that cannot run. Recorded here rather than silently fixed,
-- because the next person to add a composite FK to an existing table will hit
-- exactly this.
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"currency" char(3) NOT NULL,
	"external_ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_accounts_identity_key" UNIQUE("tenant_id","kind","external_ref","currency"),
	CONSTRAINT "ledger_accounts_tenant_id_key" UNIQUE("tenant_id","id"),
	CONSTRAINT "ledger_accounts_kind_check" CHECK ("ledger_accounts"."kind" in ('offering_subscription', 'participant_commitment')),
	CONSTRAINT "ledger_accounts_currency_shape" CHECK ("ledger_accounts"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"reference" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_direction_check" CHECK ("ledger_entries"."direction" in ('debit', 'credit')),
	CONSTRAINT "ledger_entries_amount_positive" CHECK ("ledger_entries"."amount_minor" > 0),
	CONSTRAINT "ledger_entries_currency_shape" CHECK ("ledger_entries"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"participation_id" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"verdict_id" uuid,
	"status" text DEFAULT 'submitted' NOT NULL,
	"tokens" bigint NOT NULL,
	"price_per_token_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"client_ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "orders_client_ref_key" UNIQUE("tenant_id","participation_id","offering_id","client_ref"),
	CONSTRAINT "orders_verdict_iff_decided" CHECK (("orders"."status" = 'submitted') = ("orders"."verdict_id" is null)),
	CONSTRAINT "orders_status_check" CHECK ("orders"."status" in ('submitted', 'accepted', 'refused', 'unfilled')),
	CONSTRAINT "orders_tokens_positive" CHECK ("orders"."tokens" > 0),
	CONSTRAINT "orders_price_positive" CHECK ("orders"."price_per_token_minor" > 0),
	CONSTRAINT "orders_currency_shape" CHECK ("orders"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "orders_client_ref_shape" CHECK ("orders"."client_ref" ~ '^[A-Za-z0-9_-]{1,64}$')
);
--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_account_id_ledger_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_tenant_account_fk" FOREIGN KEY ("tenant_id","account_id") REFERENCES "public"."ledger_accounts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_participation_id_participations_id_fk" FOREIGN KEY ("participation_id") REFERENCES "public"."participations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_offering_id_offerings_id_fk" FOREIGN KEY ("offering_id") REFERENCES "public"."offerings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

ALTER TABLE "offerings" ADD CONSTRAINT "offerings_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "participations" ADD CONSTRAINT "participations_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint

ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_offering_fk" FOREIGN KEY ("tenant_id","offering_id") REFERENCES "public"."offerings"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_participation_fk" FOREIGN KEY ("tenant_id","participation_id") REFERENCES "public"."participations"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_verdict_fk" FOREIGN KEY ("tenant_id","verdict_id") REFERENCES "public"."verdicts"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_accounts_tenant_idx" ON "ledger_accounts" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_tenant_group_idx" ON "ledger_entries" USING btree ("tenant_id","group_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_tenant_account_idx" ON "ledger_entries" USING btree ("tenant_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_tenant_reference_key" ON "ledger_entries" USING btree ("tenant_id","reference");--> statement-breakpoint
CREATE INDEX "orders_tenant_offering_idx" ON "orders" USING btree ("tenant_id","offering_id");--> statement-breakpoint
CREATE INDEX "orders_tenant_participation_idx" ON "orders" USING btree ("tenant_id","participation_id");--> statement-breakpoint
-- ================================================================
-- SPEC-0003 step 5 — posture. Born complete (ADR-0014/0015).
--
-- drizzle 0.44 expresses neither FORCE ROW LEVEL SECURITY, nor grants, nor
-- policies (see 0001), so the half that actually enforces anything is written
-- here, in the SAME migration that creates the tables.
--
-- THREE POLICIES, and the count was declared before this file was written
-- (B13's discipline, the ADR-0014 precedent). All three are plain tenant
-- isolation — there is deliberately NO user-keyed policy on any of them.
--
-- An investor never holds tenant context (invariant 1), so it might look as
-- though `orders` needs a self-read policy keyed on `app.user_id`. It does not,
-- and must not this slice: the write runs under `withTenant(standing.tenantId)`
-- with the tenant derived from the session's participation, never from a form.
-- The investor's own view of their orders is step 6's audit surface, and it
-- arrives with its own SELECT-only policy — the shape migration 0006 exists to
-- insist on, after a FOR ALL policy keyed on a user GUC let that GUC authorise
-- a DELETE.
-- ================================================================

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE orders FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY orders_tenant_isolation ON orders
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ledger_accounts FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ledger_accounts_tenant_isolation ON ledger_accounts
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE ledger_entries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY ledger_entries_tenant_isolation ON ledger_entries
  FOR ALL TO fiamora_app
  USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid);--> statement-breakpoint

-- GRANTS. `ledger_entries` JOINS THE APPEND-ONLY FAMILY (iron rule 3,
-- ADR-0010), beside `events` and `verdicts`: SELECT and INSERT, and no UPDATE
-- or DELETE to revoke because none is ever granted. A correction to a posting
-- is a reversing group, never an edited line — which is what makes a ledger
-- evidence rather than a running total somebody can adjust.
--
-- `orders` gets UPDATE and no DELETE, the `kyc_cases` posture: an order
-- TRANSITIONS (submitted → accepted | refused | unfilled) and that is a
-- legitimate write, but an order that disappears is a sale nobody can account
-- for.
--
-- `ledger_accounts` gets SELECT and INSERT only. An account's identity IS its
-- (tenant, kind, external_ref, currency) tuple; changing any of those makes it
-- a different account, so there is nothing an UPDATE could legitimately do.
GRANT SELECT, INSERT, UPDATE ON orders TO fiamora_app;--> statement-breakpoint
GRANT SELECT, INSERT ON ledger_accounts TO fiamora_app;--> statement-breakpoint
GRANT SELECT, INSERT ON ledger_entries TO fiamora_app;
