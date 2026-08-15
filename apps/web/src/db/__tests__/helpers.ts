import { Pool } from "pg";

/**
 * Test connections. Two roles, mirroring ADR-0010:
 *
 *  - appPool     — `fiamora_app`, RLS-subject. Everything under test runs here.
 *  - ownerPool   — owner/admin. Used ONLY to seed fixtures and inspect
 *                  catalogues, never to assert isolation. Seeding as the owner
 *                  is what lets us prove the app role cannot see the rows.
 */
export function appPool(): Pool {
  const url = process.env.APP_DATABASE_URL;
  if (!url) {
    throw new Error(
      "APP_DATABASE_URL is not set — the substrate tests must connect as " +
        "fiamora_app. Run `pnpm db:up && pnpm db:migrate`, then copy " +
        ".env.example to .env and fill both database URLs.",
    );
  }
  return new Pool({ connectionString: url });
}

export function ownerPool(): Pool {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) {
    throw new Error("MIGRATION_DATABASE_URL is not set — needed to seed fixtures.");
  }
  return new Pool({ connectionString: url });
}

export const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

/** Seeds two tenants each owning one marketplace. Idempotent across runs. */
export async function seedTwoTenants(owner: Pool): Promise<void> {
  await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
    [TENANT_A, TENANT_B],
  ]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
  await owner.query(
    `insert into tenants (id, name, slug) values ($1,'Tenant A','rls-tenant-a'), ($2,'Tenant B','rls-tenant-b')`,
    [TENANT_A, TENANT_B],
  );
  await owner.query(
    `insert into marketplaces (tenant_id, name, slug) values ($1,'A Market','rls-a-market'), ($2,'B Market','rls-b-market')`,
    [TENANT_A, TENANT_B],
  );
}

export const ENTITY_A = "e1111111-1111-4111-8111-111111111111";
export const ENTITY_B = "e2222222-2222-4222-8222-222222222222";
export const ASSET_A = "a1111111-1111-4111-8111-111111111111";
export const ASSET_B = "a2222222-2222-4222-8222-222222222222";

/**
 * Seeds one legal entity and one asset per tenant (ADR-0012), as the owner role
 * so the rows exist regardless of RLS — which is what lets a test prove the app
 * role *cannot* see the other tenant's.
 *
 * Kept separate from `seedTwoTenants` rather than folded into it: 300-odd tests
 * call that one, and none of them need issuance rows.
 */
export async function seedIssuance(owner: Pool): Promise<void> {
  await deleteIssuance(owner);
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1,$2,'A Holdings Ltd','company','GB','00000001'),
            ($3,$4,'B Ventures Ltd','company','GB','00000002')`,
    [ENTITY_A, TENANT_A, ENTITY_B, TENANT_B],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
     values ($1,$2,$3,'A Ordinaries','equity_share',1000000),
            ($4,$5,$6,'B Ordinaries','equity_share',2000000)`,
    [ASSET_A, TENANT_A, ENTITY_A, ASSET_B, TENANT_B, ENTITY_B],
  );
}

/** FK order: chain_assets → offerings → assets → legal_entities. */
async function deleteIssuance(owner: Pool): Promise<void> {
  const tenants = [[TENANT_A, TENANT_B]];
  await owner.query(`delete from chain_assets where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from offerings where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from assets where tenant_id = any($1::uuid[])`, tenants);
  await owner.query(`delete from legal_entities where tenant_id = any($1::uuid[])`, tenants);
}

export async function cleanup(owner: Pool): Promise<void> {
  // Issuance first: offerings reference marketplaces, and assets reference
  // legal_entities, so deleting in the other order leaves the FKs to complain.
  await deleteIssuance(owner);
  await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
    [TENANT_A, TENANT_B],
  ]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
}
