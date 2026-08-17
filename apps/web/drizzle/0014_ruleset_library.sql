-- ADR-0016 — rulesets become a LIBRARY; publishing selects one explicitly.
--
-- SPEC-0002 shipped one active ruleset per tenant and `publishOffering` pinned
-- whatever was active. That was demo scaffolding, never a domain claim: the
-- domain attaches eligibility to the distribution event, because one instrument
-- legitimately runs concurrent tranches under different investor classes — an
-- HNW round beside an approved-retail round, each under its own rules.
--
-- Our own principles convict the old mechanism independently. "Whatever is
-- active at publish" is an ambient default for the most policy-bearing field in
-- the product, and this codebase removes ambient defaults from policy-bearing
-- fields everywhere else (the venue and issuer pickers, PRs #44 and #45).
--
-- EXPAND half. `active` still exists after this migration and is dropped in
-- 0015. Split because drizzle-kit cannot tell "drop `active`, add `status`"
-- from a rename and prompts for a TTY it does not have in this workflow — the
-- same reason 0007/0008 were split. Each half is unambiguous on its own.
--
-- STATUS IS LIFECYCLE, NOT SELECTION. `available` = offerable to a new publish;
-- `archived` = off the shelf but pinned forever. Selection is an ACT performed
-- at publish, which is why no index replaces the one dropped below: a database
-- can express "this row is archived", not "this offering chose this version".
-- The successor proofs are the CHECK here and "archived is not selectable" in
-- the module layer, including the render-versus-submit race.
--
-- Existing rows all become `available` by the column default, deliberately.
-- Under the old model a non-active version was merely superseded, not
-- condemned; the issuer archives what they no longer want.
--
-- `label` is nullable and NOT unique: versions of one policy share a label
-- naturally as it evolves. It is metadata rather than identity, and is
-- deliberately excluded from the content-equality set that makes compilation
-- idempotent — see `compileRuleset`.
--
-- `rulesets_tenant_version_key` is untouched. Version resolution is what every
-- pin and every replayed verdict depends on.
DROP INDEX "rulesets_one_active_per_tenant";--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "status" text DEFAULT 'available' NOT NULL;--> statement-breakpoint
ALTER TABLE "rulesets" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "rulesets" ADD CONSTRAINT "rulesets_status_check" CHECK ("rulesets"."status" in ('available', 'archived'));
