-- Leftovers sweep — the ISO 4217 shape CHECK, retrofitted onto the four
-- currency columns that predate it (ADR-0009 register).
--
-- `assets.denomination_currency` was born constrained in 0010. These four were
-- guarded only by application code, which meant `char(3)` would hold 'gbp',
-- 'GB ' or 'x1!' if anything ever wrote one — and two spellings of one currency
-- compare as two currencies to everything reading the column raw.
--
-- SHAPE, NOT MEMBERSHIP. `^[A-Z]{3}$` names no currency, so it adds no copy of
-- the registry (ADR-0011) that could drift from it. 'XYZ' passes here and is
-- refused by `assertCurrency` at the edge: the database says "this is a
-- currency code", the registry says "this is a currency we know". Adding a
-- currency stays an application decision rather than a migration.
--
-- `ledger_accounts.currency` is NULLABLE — a multi-currency account has no
-- single currency — so its constraint carries an explicit `is null or` arm. It
-- is documentation rather than logic: a CHECK already passes when its
-- expression is NULL. Written out because that is a rule a reader has to know,
-- and a constraint whose treatment of the interesting case is invisible is a
-- constraint someone will later 'fix'.
--
-- ADD CONSTRAINT validates immediately against existing rows, so a single
-- non-conforming value fails the migration rather than being grandfathered in.
-- That is the desired behaviour and the reason to do this while the tables are
-- small: all four hold only conforming rows today, checked before writing this.
--
-- With malformed-at-rest now unrepresentable, `platform`'s
-- `normaliseStoredCurrency` is retired in the same change. Defensive code that
-- outlives its threat does not sit harmlessly — it tells the next reader that
-- the column can still hold a stray spelling, which is now false.
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_currency_shape" CHECK ("ledger_accounts"."currency" is null or "ledger_accounts"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_currency_shape" CHECK ("ledger_entries"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_currency_shape" CHECK ("offerings"."currency" ~ '^[A-Z]{3}$');--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_currency_shape" CHECK ("orders"."currency" ~ '^[A-Z]{3}$');