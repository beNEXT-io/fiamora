-- ════════════════════════════════════════════════════════════════════════════
--  THE INTERPRETER'S CURSOR IS READABLE BY THE APP — ONE ROW, READ-ONLY
--  SPEC-0005 C3, the ruling of 4 October 2026 (option 1)
-- ════════════════════════════════════════════════════════════════════════════
--
-- 0036 kept this table from the app entirely: "THE APP GETS NOTHING HERE, not
-- even SELECT. The cursor is not a fact about any tenant's assets; it is this
-- service's own bookkeeping, and a request handler has no question it answers.
-- Kept narrow deliberately rather than by omission."
--
-- THE RULING. The app may read the interpreter's row, because the auditor's
-- question — as at which block is the register complete? — is one only that
-- row answers, and the cap table as at a block (charter A-2) cannot be honest
-- without it. The watcher's row stays the service's own bookkeeping, as 0036
-- ruled: the app has no question it answers.
--
-- SELECT ONLY, AND ONE ROW. The grant opens the table to a read; the policy
-- keeps that read to the interpreter's row, and FORCE ROW LEVEL SECURITY (0036)
-- means the grant alone would show the app nothing. No write: the cursor moves
-- in the gateway's own transactions, and nothing the app does may move it.
-- `chain_account_states` stays in its class alone — the custody boundary
-- (ruling 23, 0034) does not move.

GRANT SELECT ON chain_watcher_cursor TO fiamora_app;--> statement-breakpoint

CREATE POLICY chain_watcher_cursor_app_read_interpreter ON chain_watcher_cursor
  FOR SELECT
  TO fiamora_app
  USING (id = 'interpreter');
