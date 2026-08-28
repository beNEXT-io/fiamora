-- ════════════════════════════════════════════════════════════════════════════
--  THE ORACLE SWEARS TO THE PAIR — ruling 26
-- ════════════════════════════════════════════════════════════════════════════
--
-- `(tenant_id, verdict_id)` proved a verdict EXISTED and belonged to this
-- tenant. It could not prove the verdict SAID what the mediate job claimed, so
-- the outcome was authored by the enqueuer and taken on trust — a lying or
-- buggy producer could have had a mediator sign "approved" against a judgment
-- that refused.
--
-- The key now carries the outcome, so ONE constraint refuses the absent, the
-- cross-tenant and the MISMATCHED in a single breath, and the chain service
-- still holds ZERO read access to `verdicts` (C21). Referential integrity is
-- checked by Postgres with the table owner's reach, so this is an oracle across
-- a grant wall: a writer proving facts about a table it cannot read.
--
-- STATEMENT ORDER MATTERS HERE. The generated migration added the foreign key
-- BEFORE the unique it references, and Postgres refused it — "there is no
-- unique constraint matching the given keys". Reordered by hand for that reason
-- and no other: the target must exist before anything can point at it.
--
-- IMMUTABILITY, VERIFIED BEFORE WIDENING (ruling 26's precondition). The FK's
-- ON UPDATE is NO ACTION, so a referenced verdict's `allowed` freezes once a
-- settlement links it. Measured: `fiamora_app` holds INSERT+SELECT and has
-- UPDATE=false and DELETE=false on `verdicts`; `fiamora_chain` holds nothing at
-- all; there is no trigger or rule; and no code anywhere updates the table. The
-- only role that CAN flip `allowed` is the migration owner, which iron rule 3
-- already forbids from doing so. The freeze therefore binds nothing that
-- legitimately moves — it makes rule 3 structural for linked verdicts, which is
-- a strengthening rather than a cost.

ALTER TABLE "chain_settlements" ADD COLUMN "verdict_allowed" boolean;--> statement-breakpoint

-- REDUNDANT BY DESIGN, priced at one small index. `(tenant_id, id)` is already
-- unique; this triple exists solely to be a legal FK target.
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_tenant_id_outcome_key"
  UNIQUE("tenant_id","id","allowed");--> statement-breakpoint

ALTER TABLE "chain_settlements" DROP CONSTRAINT "chain_settlements_tenant_verdict_fk";--> statement-breakpoint

ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_tenant_verdict_fk"
  FOREIGN KEY ("tenant_id","verdict_id","verdict_allowed")
  REFERENCES "public"."verdicts"("tenant_id","id","allowed")
  ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- BOTH OR NEITHER, and this closes a hole rather than tidying one. A
-- multi-column FK defaults to MATCH SIMPLE, which is NOT ENFORCED AT ALL when
-- any of its columns is null — so `verdict_id` set with `verdict_allowed` null
-- would slip past the widened key entirely and reintroduce exactly the trust
-- this migration removes.
ALTER TABLE "chain_settlements" ADD CONSTRAINT "chain_settlements_verdict_pair"
  CHECK (("chain_settlements"."verdict_id" is null) = ("chain_settlements"."verdict_allowed" is null));
