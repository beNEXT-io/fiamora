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


  /**
   * A connection with NO session context.
   *
   * Earlier revisions of this file called `app.connect()` directly, and the
   * tests only passed because of the order they ran in: `set_config(..., false)`
   * is SESSION-scoped, so a tenant set by one test rode the pooled connection
   * into the next one and silently satisfied its policy. `RESET ALL` makes each
   * test start from genuinely-unset context rather than from whatever ran last.
   */
  async function freshClient() {
    const client = await app.connect();
    await client.query("reset all");
    return client;
  }

  afterAll(async () => {
    await owner.query(`delete from memberships where user_id in (select id from users where email like 'iso-%')`);
    await owner.query(`delete from users where email like 'iso-%'`);
    await cleanup(owner);
    await app.end();
    await owner.end();
  });

  it("A6: returns zero rows when tenant context was never set", async () => {
    const client = await freshClient();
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
    const client = await freshClient();
    try {
      await client.query(`select set_config('app.tenant_id', '', false)`);
      const { rows } = await client.query(`select id from marketplaces`);
      expect(rows).toHaveLength(0);
    } finally {
      client.release();
    }
  });

  it("A5: sees only its own tenant's rows, never the other tenant's", async () => {
    const client = await freshClient();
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
    const client = await freshClient();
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
    const client = await freshClient();
    try {
      await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_B]);
      const { rows } = await client.query(`select id from tenants`);
      expect(rows.map((r) => r.id)).toEqual([TENANT_B]);
    } finally {
      client.release();
    }
  });

  describe("app.user_id self-read (migration 0004) does not widen isolation", () => {
    // The memberships policy was widened so a user can find their own tenant
    // before tenant context exists. That is a deliberate hole in a security
    // boundary, so these assert its exact shape rather than assuming it.
    const USER_A = "a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0";
    const USER_B = "b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0";

    beforeAll(async () => {
      await owner.query(`delete from memberships where user_id = any($1::uuid[])`, [
        [USER_A, USER_B],
      ]);
      await owner.query(`delete from users where id = any($1::uuid[])`, [[USER_A, USER_B]]);
      await owner.query(
        `insert into users (id, email) values ($1,'iso-a@example.com'), ($2,'iso-b@example.com')`,
        [USER_A, USER_B],
      );
      await owner.query(
        `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$4,'owner')`,
        [TENANT_A, TENANT_B, USER_A, USER_B],
      );
    });

    it("shows a user only their OWN membership rows, not other tenants'", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.user_id', $1, false)`, [USER_A]);
        const { rows } = await client.query(`select user_id, tenant_id from memberships`);

        expect(rows).toHaveLength(1);
        expect(rows[0].user_id).toBe(USER_A);
        expect(rows[0].tenant_id).toBe(TENANT_A);
      } finally {
        client.release();
      }
    });

    it("cannot mint a membership from app.user_id alone", async () => {
      // WITH CHECK stays tenant-scoped on purpose. If app.user_id authorised
      // inserts, a session could grant itself membership of any tenant it named
      // — turning an identity lookup into privilege escalation.
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.user_id', $1, false)`, [USER_A]);
        await expect(
          client.query(
            `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`,
            [TENANT_B, USER_A],
          ),
        ).rejects.toThrow(/row-level security/i);
      } finally {
        client.release();
      }
    });

    it("still shows nothing when neither context is set", async () => {
      const client = await freshClient();
      try {
        const { rows } = await client.query(`select user_id from memberships`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });
  });

  it("WITH CHECK: cannot insert a row belonging to another tenant", async () => {
    const client = await freshClient();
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
