ALTER TABLE "chain_mediation_hands" ALTER COLUMN "seat_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_mediation_hands" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "chain_mediation_hands" ADD COLUMN "agent" text;--> statement-breakpoint
ALTER TABLE "decisions" ADD COLUMN "agent" text;--> statement-breakpoint
ALTER TABLE "chain_mediation_hands" ADD CONSTRAINT "chain_mediation_hands_whose" CHECK (("chain_mediation_hands"."seat_id" is not null and "chain_mediation_hands"."user_id" is not null and "chain_mediation_hands"."agent" is null) or ("chain_mediation_hands"."seat_id" is null and "chain_mediation_hands"."user_id" is null and "chain_mediation_hands"."agent" is not null));--> statement-breakpoint
ALTER TABLE "chain_mediation_hands" ADD CONSTRAINT "chain_mediation_hands_agent_is_a_decision" CHECK ("chain_mediation_hands"."agent" is null or "chain_mediation_hands"."kind" = 'decision');--> statement-breakpoint
ALTER TABLE "chain_mediation_hands" ADD CONSTRAINT "chain_mediation_hands_agent_not_blank" CHECK ("chain_mediation_hands"."agent" is null or btrim("chain_mediation_hands"."agent") <> '');--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_agent_names_itself" CHECK (("decisions"."author_kind" = 'agent') = ("decisions"."agent" is not null));--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_agent_holds_no_seat" CHECK ("decisions"."author_kind" <> 'agent' or ("decisions"."seat_id" is null and "decisions"."user_id" is null));--> statement-breakpoint
ALTER TABLE "decisions" ADD CONSTRAINT "decisions_agent_not_blank" CHECK ("decisions"."agent" is null or btrim("decisions"."agent") <> '');