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

export async function cleanup(owner: Pool): Promise<void> {
  await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
    [TENANT_A, TENANT_B],
  ]);
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_A, TENANT_B]]);
}
