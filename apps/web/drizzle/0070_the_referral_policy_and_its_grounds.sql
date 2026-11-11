ALTER TABLE "asset_policies" ADD COLUMN "referral" text DEFAULT 'offering' NOT NULL;--> statement-breakpoint
ALTER TABLE "asset_policies" ADD COLUMN "referral_grounds" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "asset_policies" ADD COLUMN "referral_threshold" bigint;--> statement-breakpoint
ALTER TABLE "asset_policies" ADD COLUMN "referral_sample" integer;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "grounds" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "policy_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "referrals" ADD COLUMN "policy_version" integer;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_tenant_policy_fk" FOREIGN KEY ("tenant_id","policy_asset_id","policy_version") REFERENCES "public"."asset_policies"("tenant_id","asset_id","version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_policies" ADD CONSTRAINT "asset_policies_referral_check" CHECK ("asset_policies"."referral" in ('every', 'offering', 'grounds', 'agent'));--> statement-breakpoint
ALTER TABLE "asset_policies" ADD CONSTRAINT "asset_policies_referral_grounds_known" CHECK ("asset_policies"."referral_grounds" <@ array['first-time', 'threshold', 'sample', 'exception']::text[]);--> statement-breakpoint
ALTER TABLE "asset_policies" ADD CONSTRAINT "asset_policies_referral_grounds_with_setting" CHECK (("asset_policies"."referral" in ('grounds', 'agent')) = (cardinality("asset_policies"."referral_grounds") > 0));--> statement-breakpoint
ALTER TABLE "asset_policies" ADD CONSTRAINT "asset_policies_referral_threshold_with_ground" CHECK (('threshold' = any("asset_policies"."referral_grounds")) = ("asset_policies"."referral_threshold" is not null) and ("asset_policies"."referral_threshold" is null or "asset_policies"."referral_threshold" > 0));--> statement-breakpoint
ALTER TABLE "asset_policies" ADD CONSTRAINT "asset_policies_referral_sample_with_ground" CHECK (('sample' = any("asset_policies"."referral_grounds")) = ("asset_policies"."referral_sample" is not null) and ("asset_policies"."referral_sample" is null or "asset_policies"."referral_sample" >= 2));--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_grounds_known" CHECK ("referrals"."grounds" <@ array['every', 'offering', 'first-time', 'threshold', 'sample', 'exception']::text[]);--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_policy_both_or_neither" CHECK (("referrals"."policy_asset_id" is null) = ("referrals"."policy_version" is null));--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_grounds_with_outcome" CHECK (("referrals"."policy_version" is null and cardinality("referrals"."grounds") = 0) or ("referrals"."policy_version" is not null and ("referrals"."outcome" = 'referred') = (cardinality("referrals"."grounds") > 0)));