-- ════════════════════════════════════════════════════════════════════════════
--  THE REFUSAL HAS NO DEFENDANT AND CITES NO RULEBOOK — ruling 31
-- ════════════════════════════════════════════════════════════════════════════
--
-- R2's default-refuse needs a settlement-time verdict, and three things in this
-- table made one unwritable for the case the rule exists for — a settlement
-- between two strangers in one of our assets:
--
--   1. `subject_id` was NOT NULL with an FK to `users`. Two strangers give no
--      user of ours to name.
--   2. There was no settlement-time action in the vocabulary.
--   3. The version CHECK was a biconditional, so a non-GRANT action HAD to
--      carry a ruleset version — and versions are pinned per offering. An
--      external settlement has no offering.
--
-- `REFUSE_SETTLEMENT` is the letter. It is deliberately NOT dressed as a
-- `GRANT_`: it is not one, and a vocabulary that lies at its edges rots from
-- them. Its whole semantics live in the three CHECKs below, so the letter
-- cannot be misused by any writer, present or future — NO DEFENDANT, NO
-- RULEBOOK, NEVER YES.
--
-- NO BACKFILL, AND NONE NEEDED. Every existing row has a non-refusal action, so
-- each new CHECK is satisfied vacuously: the two biconditionals see
-- `false = false`, and the implication's antecedent is false. Verified by
-- reasoning about the predicates AND by applying this migration to a database
-- carrying the estate's existing verdicts.

-- ─── 1 · The old name is retired ────────────────────────────────────────────
--
-- `verdicts_grant_has_no_ruleset` said `grant`, and the rule is not about
-- grants. It always meant "versioned IFF ruleset-judged"; `GRANT_` was merely
-- that family's first genus. A constraint whose name describes a narrower rule
-- than it enforces is one the next reader will misjudge — so it is dropped and
-- re-added under a name that survives the widening.
ALTER TABLE "verdicts" DROP CONSTRAINT "verdicts_grant_has_no_ruleset";--> statement-breakpoint

-- ─── 2 · The column stops carrying the subject guarantee ────────────────────
--
-- NOT the same as weakening it. The guarantee moves to the biconditional in
-- step 4, which is STRICTER than the column was: the column could only refuse a
-- missing subject, and the biconditional also refuses a settlement refusal that
-- NAMES one. Every action that required a subject before still does.
--
-- These two statements sit inside one migration transaction, so no window
-- exists in which a null subject is unpoliced.
ALTER TABLE "verdicts" ALTER COLUMN "subject_id" DROP NOT NULL;--> statement-breakpoint

-- ─── 3 · No rulebook ────────────────────────────────────────────────────────
--
-- The grants join this family by PREFIX; `REFUSE_SETTLEMENT` joins by NAME.
-- Spelled out rather than pattern-matched on purpose: a prefix would invite the
-- next settlement letter to be named for the constraint's convenience instead
-- of for what it means.
--
-- A version names the rules that judged. No ruleset judges the default-refuse,
-- and minting one would be "whatever is current" wearing a number — precisely
-- what the `rulesets` table's own docblock outlaws.
--
-- `\_`, not `_`: backslash is LIKE's escape character, and a bare `_` is its
-- single-character WILDCARD. Without the escape this would read "GRANT plus any
-- character", so `GRANTED` would be a grant to the database and an ordinary
-- action to the code.
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_unjudged_has_no_ruleset" CHECK (("verdicts"."action" like 'GRANT\_%' or "verdicts"."action" = 'REFUSE_SETTLEMENT') = ("verdicts"."ruleset_version" is null));--> statement-breakpoint

-- ─── 4 · No defendant ───────────────────────────────────────────────────────
--
-- A settlement refusal judges the SETTLEMENT, never a person — ALWAYS null,
-- even when a party resolves to one of ours. An investor we custody who appears
-- on a leg of a stranger's settlement is not accused of anything, and a row
-- bearing their id would hang an adverse-looking record on someone nobody
-- judged. Several of our parties on one settlement would also force a pick
-- among a tenant's possessions — the pattern ruling 30 buried.
--
-- Nothing is lost: the affected parties stay recoverable through
-- `chain_settlement_legs` → `chain_investor_accounts` → `participations`.
--
-- BOTH DIRECTIONS. The `=` is what restores step 2's guarantee for every other
-- action, which is why this is an equivalence and not an implication.
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_settlement_refusal_has_no_subject" CHECK (("verdicts"."action" = 'REFUSE_SETTLEMENT') = ("verdicts"."subject_id" is null));--> statement-breakpoint

-- ─── 5 · Never yes ──────────────────────────────────────────────────────────
--
-- A refusal that allows is not an error state to be tested for; it is a
-- sentence that must not parse — the self-settlement precedent. An implication
-- rather than an equivalence, deliberately: plenty of OTHER actions are
-- legitimately `allowed = false`, and an equivalence here would forbid every
-- ordinary refusal in the table.
ALTER TABLE "verdicts" ADD CONSTRAINT "verdicts_settlement_refusal_never_allows" CHECK ("verdicts"."action" <> 'REFUSE_SETTLEMENT' or "verdicts"."allowed" = false);
