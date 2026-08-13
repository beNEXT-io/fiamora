import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { TENANT_A, TENANT_B, appPool, cleanup, ownerPool, seedTwoTenants } from "./helpers";

/**
 * SPEC-0001 A5/A6 — tenant isolation, proven at the database layer.
 *
 * These run as `fiamora_app` against real Postgres and never touch application
 * code, so they show that isolation holds even if a handler forgets its scope.
 * Run as a superuser they would all pass while proving nothing, which is the
 * failure mode ADR-0010 exists to prevent — hence the guard test alongside.
 */
describe("tenant isolation (RLS, as fiamora_app)", () => {
  let app: Pool;
  let owner: Pool;

  beforeAll(async () => {
    app = appPool();
    owner = ownerPool();
    await seedTwoTenants(owner);
  });

  afterAll(async () => {
    await cleanup(owner);
    await app.end();
    await owner.end();
  });

  it("A6: returns zero rows when tenant context was never set", async () => {
    const client = await app.connect();
    try {
      const { rows } = await client.query(`select id from marketplaces`);
      expect(rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("A6: returns zero rows when tenant context is cleared to an empty string", async () => {
    // set_config(..., '') leaves an empty string, not NULL. Without nullif() in
    // the policy this raises "invalid input syntax for type uuid" instead of
    // returning no rows — fail-closed either way, but a 500 rather than a clean
    // empty result. Regression test for that.
    const client = await app.connect();
    try {
      await client.query(`select set_config('app.tenant_id', '', false)`);
      const { rows } = await client.query(`select id from marketplaces`);
      expect(rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("A5: sees only its own tenant's rows, never the other tenant's", async () => {
    const client = await app.connect();
    try {
      await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_B]);

      const own = await client.query(`select slug from marketplaces`);
      expect(own.rows.map((r) => r.slug)).toEqual(["rls-b-market"]);

      const crossTenant = await client.query(`select id from marketplaces where slug = $1`, [
        "rls-a-market",
      ]);
      expect(crossTenant.rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("A5: cannot reach another tenant's rows even by explicit tenant_id", async () => {
    const client = await app.connect();
    try {
      await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_B]);
      const { rows } = await client.query(`select id from marketplaces where tenant_id = $1`, [
        TENANT_A,
      ]);
      expect(rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("A5: the tenants table is scoped on its own id, not left globally readable", async () => {
    const client = await app.connect();
    try {
      await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_B]);
      const { rows } = await client.query(`select id from tenants`);
      expect(rows.map((r) => r.id)).toEqual([TENANT_B]);
    } finally {
      client.release();
    }
  });

  it("WITH CHECK: cannot insert a row belonging to another tenant", async () => {
    const client = await app.connect();
    try {
      await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_B]);
      await expect(
        client.query(
          `insert into marketplaces (tenant_id, name, slug) values ($1, 'Smuggled', 'smuggled')`,
          [TENANT_A],
        ),
      ).rejects.toThrow(/row-level security/i);
    } finally {
      client.release();
    }
  });
});
