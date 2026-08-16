-- ADR-0015 — referential integrity under RLS.
--
-- `tenant_id` was on every scoped table with no foreign key: a scaffold
-- convention with no recorded decision behind it. ADR-0004 specified the
-- column-plus-policy discipline and was silent on FKs, which is why its status
-- line now records this amendment.
--
-- WHY THE FK IS NOT REDUNDANT WITH RLS. For app-role writes it never fires:
-- the `WITH CHECK` policy already pins `tenant_id` to the session GUC. It
-- exists for the writers RLS does NOT police — the BYPASSRLS role the tests
-- use, superuser fixes, migration seeds, or a session bug setting the GUC to a
-- well-formed uuid naming no tenant (`withTenant` validates format, not
-- existence). Those can write a row that is not merely orphaned but INVISIBLE:
-- no tenant context will ever match it, so nothing will read it back to notice.
--
-- COMPOSITE SAME-TENANT KEYS. A single-column FK proves the parent EXISTS, not
-- whose it is — nothing stopped `offerings.asset_id` naming another tenant's
-- asset. That was module-layer behaviour, and it is now a constraint. This also
-- closes the gap from the other side: referential integrity runs as the table
-- owner and ignores RLS, so the plain FK would have accepted a foreign row
-- without complaint.
--
-- ORDERING IS LOAD-BEARING, and drizzle got it wrong: it emitted the composite
-- FKs before the UNIQUE constraints they reference, which Postgres rejects with
-- "there is no unique constraint matching given keys". Reordered by hand:
-- proofs, then drops, then uniques, then FKs.

-- PROOF 1: no row references a tenant that does not exist. `ADD CONSTRAINT`
-- validates immediately, so this only changes the error message — but it
-- changes it from a constraint violation naming one row to a statement of
-- exactly which table and how many, which is the difference between a puzzle
-- and a fix.
do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['assets','events','legal_entities','marketplaces',
                           'memberships','offerings','rulesets'] loop
    execute format(
      'select count(*) from %I x where not exists '
      '(select 1 from tenants t where t.id = x.tenant_id)', t) into n;
    if n > 0 then
      raise exception '% holds % row(s) whose tenant_id names no tenant. '
        'These are the invisible rows ADR-0015 exists to prevent — no tenant '
        'context can ever match them. Investigate before constraining.', t, n;
    end if;
  end loop;
end $$;--> statement-breakpoint

-- PROOF 2: no child already references a parent in another tenant. If one
-- exists it is a live cross-tenant leak, and it must be understood rather than
-- have a constraint dropped on top of it.
do $$
declare
  n bigint;
begin
  select count(*) into n from assets a
    join legal_entities le on le.id = a.legal_entity_id
   where le.tenant_id <> a.tenant_id;
  if n > 0 then raise exception '% asset(s) reference another tenant''s legal entity', n; end if;

  select count(*) into n from offerings o
    join assets a on a.id = o.asset_id where a.tenant_id <> o.tenant_id;
  if n > 0 then raise exception '% offering(s) reference another tenant''s asset', n; end if;

  select count(*) into n from offerings o
    join marketplaces m on m.id = o.marketplace_id where m.tenant_id <> o.tenant_id;
  if n > 0 then raise exception '% offering(s) reference another tenant''s marketplace', n; end if;
end $$;--> statement-breakpoint

-- The single-column FKs, replaced below by composite ones that also carry
-- tenancy. Dropped first so the pair does not overlap.
ALTER TABLE "assets" DROP CONSTRAINT "assets_legal_entity_id_legal_entities_id_fk";--> statement-breakpoint
ALTER TABLE "offerings" DROP CONSTRAINT "offerings_asset_id_assets_id_fk";--> statement-breakpoint
ALTER TABLE "offerings" DROP CONSTRAINT "offerings_marketplace_id_marketplaces_id_fk";--> statement-breakpoint

-- The referenceable targets. MUST precede the composite FKs.
ALTER TABLE "assets" ADD CONSTRAINT "assets_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "legal_entities" ADD CONSTRAINT "legal_entities_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint
ALTER TABLE "marketplaces" ADD CONSTRAINT "marketplaces_tenant_id_key" UNIQUE("tenant_id","id");--> statement-breakpoint

-- Tenant FKs on every scoped table, then the composite same-tenant edges.
ALTER TABLE "assets" ADD CONSTRAINT "assets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_tenant_legal_entity_fk" FOREIGN KEY ("tenant_id","legal_entity_id") REFERENCES "public"."legal_entities"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_entities" ADD CONSTRAINT "legal_entities_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "marketplaces" ADD CONSTRAINT "marketplaces_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_tenant_asset_fk" FOREIGN KEY ("tenant_id","asset_id") REFERENCES "public"."assets"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_tenant_marketplace_fk" FOREIGN KEY ("tenant_id","marketplace_id") REFERENCES "public"."marketplaces"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rulesets" ADD CONSTRAINT "rulesets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;
