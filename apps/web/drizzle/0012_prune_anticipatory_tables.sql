-- ADR-0014 — prune the anticipatory tables; tables land with their feature.
--
-- Seven of sixteen tables had no writer anywhere in the code. Verified by
-- import rather than recollection: the only `db/schema` imports are `events`
-- (ledger), `rulesets` (compliance) and platform's seven. Every other mention
-- in the codebase is prose in a comment.
--
-- The risk was not theoretical. Two of these were already wrong before any code
-- touched them — `chain_assets` had to be re-pointed from offering to asset,
-- and `offerings` was renamed and reshaped (ADR-0012). Both were cheap to fix
-- only because the slice that needed them arrived while they were still empty.
-- That is luck. The rule that replaces it: a table lands in the same slice as
-- its first writer, born complete in one migration.
--
-- The shapes are not lost — they live in the ADRs, not the DDL. SPEC-0003
-- recreates `verdicts`, `orders`, `kyc_cases` and the ledger pair with their
-- first writers; the chain tables return with the chain slice.
--
-- TWO SAFETY PROOFS RUN FIRST, and either aborts the migration.

-- 1. Every table is empty. A safety assertion, not a formality: this is a
--    destructive migration, and "I am fairly sure nothing uses it" is exactly
--    the belief that should be made to prove itself. It has already earned its
--    keep once — on first run it found six rows in `ledger_accounts`, left by a
--    test that inserted without cleaning up.
do $$
declare
  doomed text[] := array['verdicts','orders','kyc_cases','ledger_accounts',
                         'ledger_entries','chain_assets','chain_transactions'];
  t text;
  n bigint;
begin
  foreach t in array doomed loop
    execute format('select count(*) from %I', t) into n;
    if n > 0 then
      raise exception
        'refusing to drop %: it holds % row(s). ADR-0014 prunes tables nothing '
        'writes to — a table with rows has a writer, so find it before dropping.',
        t, n;
    end if;
  end loop;
end $$;--> statement-breakpoint

-- 2. Nothing that SURVIVES depends on them. The drops below use CASCADE, which
--    is what removes each table's policies and grants with it — but CASCADE
--    would just as silently drop a foreign key belonging to a table we keep.
--    This makes that impossible rather than merely unlikely.
do $$
declare
  offender text;
begin
  select src.relname || '.' || con.conname || ' -> ' || tgt.relname into offender
    from pg_constraint con
    join pg_class src on src.oid = con.conrelid
    join pg_class tgt on tgt.oid = con.confrelid
   where con.contype = 'f'
     and tgt.relname = any(array['verdicts','orders','kyc_cases','ledger_accounts',
                                 'ledger_entries','chain_assets','chain_transactions'])
     and src.relname <> all(array['verdicts','orders','kyc_cases','ledger_accounts',
                                  'ledger_entries','chain_assets','chain_transactions'])
   limit 1;
  if offender is not null then
    raise exception
      'refusing to drop: a surviving table depends on a doomed one (%). '
      'CASCADE would remove that constraint silently.', offender;
  end if;
end $$;--> statement-breakpoint

DROP TABLE "chain_assets" CASCADE;--> statement-breakpoint
DROP TABLE "chain_transactions" CASCADE;--> statement-breakpoint
DROP TABLE "kyc_cases" CASCADE;--> statement-breakpoint
DROP TABLE "ledger_accounts" CASCADE;--> statement-breakpoint
DROP TABLE "ledger_entries" CASCADE;--> statement-breakpoint
DROP TABLE "orders" CASCADE;--> statement-breakpoint
DROP TABLE "verdicts" CASCADE;