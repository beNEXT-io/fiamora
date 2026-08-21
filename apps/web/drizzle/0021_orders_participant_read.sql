-- SPEC-0003 step 6 — the audit surface. ONE POLICY; no tables, no grants.
--
-- Named for what it does, because migration history is audit evidence: this is
-- the moment an investor became able to read their own orders, and that should
-- be legible from the filename (0006's discipline, 0019's precedent).
--
-- ONE POLICY, and the count was declared before this file was written (B13, the
-- ADR-0014 precedent). FOR SELECT, and deliberately no write policy: migration
-- 0006 exists because a FOR ALL policy keyed on a user GUC let that GUC
-- authorise a DELETE — `USING` governs DELETE and there is no `WITH CHECK` to
-- fall back on. Every write on this path still goes through tenant context.
--
-- NOTHING ELSE IS NEEDED, and that is worth stating rather than leaving to be
-- inferred. The OPERATOR's half of this step — an offering's orders, a verdict,
-- a balanced ledger group, an order's events — reads five tables that already
-- carry tenant isolation and a SELECT grant: `orders`, `verdicts`, `events`,
-- `ledger_entries`, `ledger_accounts`. An operator holds tenant context, so the
-- isolation policy already admits exactly their tenant's rows. A reader who
-- cannot see that written down will go looking for the migration that grants it.
--
-- IT REACHES ACROSS TABLES, like 0019's two. The subquery runs under the
-- caller's own RLS, so it can only see participations `participations_self_read`
-- already admits — which is to say, their own. The policy cannot become a way to
-- enumerate other people's participations, because it has no more authority than
-- the caller reading that table directly.
--
-- NO `verified_at` CLAUSE, unlike `offerings_participant_read`, and the
-- difference is the point. That policy answers "may this person be SHOWN a
-- deal"; this one answers "is this their own record". An order already placed is
-- a fact about the person who placed it, and hiding their own history if their
-- standing later lapsed would be a different doctrine wearing ADR-0013's
-- clothes. No lapse mechanism exists today, so this cannot bite yet — recorded
-- here so whoever builds one decides it deliberately.
--
-- NO STATUS FILTER either: a `submitted` order is visible to its owner. A
-- decision that has not landed yet is still their order, and an owner who sees
-- nothing where they just pressed a button presses it again.

CREATE POLICY orders_participant_read ON orders
  FOR SELECT TO fiamora_app
  USING (
    EXISTS (
      SELECT 1
        FROM participations p
       WHERE p.id = orders.participation_id
         AND p.user_id = nullif(current_setting('app.user_id', true), '')::uuid
    )
  );
