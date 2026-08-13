import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { appPool, ownerPool } from "./helpers";

/**
 * SPEC-0001 A15/A16 and the drift guard — properties of the substrate itself.
 *
 * The isolation tests prove RLS works today. These prove it cannot be quietly
 * turned off: that the runtime role stays unprivileged, that append-only is a
 * grant rather than a convention, and that no future table joins the schema
 * without a policy.
 */
describe("security substrate", () => {
  let app: Pool;
  let owner: Pool;

  beforeAll(() => {
    app = appPool();
    owner = ownerPool();
  });

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  describe("A15/A16: the runtime role is not privileged", () => {
    it("is neither a superuser nor granted BYPASSRLS", async () => {
      const { rows } = await app.query(
        `select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
      );
      expect(rows[0].current_user).toBe("fiamora_app");
      expect(rows[0].rolsuper).toBe(false);
      expect(rows[0].rolbypassrls).toBe(false);
    });

    it("does not own the tables it queries (owners bypass RLS without FORCE)", async () => {
      const { rows } = await app.query(
        `select count(*)::int as owned
           from pg_class c join pg_roles r on r.oid = c.relowner
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r' and r.rolname = current_user`,
      );
      expect(rows[0].owned).toBe(0);
    });

    it("holds no CREATE privilege on the public schema", async () => {
      // Asserted via has_schema_privilege rather than by attempting a CREATE
      // TABLE: if this property ever regresses, the attempt would SUCCEED and
      // leave a stray table behind in the database it was meant to protect.
      // A test whose failure mutates the system is not one you want in a
      // security substrate.
      const { rows } = await app.query(
        `select has_schema_privilege(current_user, 'public', 'CREATE') as can_create`,
      );
      expect(rows[0].can_create).toBe(false);
    });
  });

  describe("A11: append-only is enforced by grant, not convention", () => {
    for (const table of ["events", "verdicts", "ledger_entries"]) {
      it(`${table}: UPDATE is refused`, async () => {
        await expect(app.query(`update ${table} set tenant_id = tenant_id`)).rejects.toThrow(
          /permission denied/i,
        );
      });

      it(`${table}: DELETE is refused`, async () => {
        await expect(app.query(`delete from ${table}`)).rejects.toThrow(/permission denied/i);
      });
    }

    it("grants no UPDATE or DELETE on any append-only table", async () => {
      const { rows } = await owner.query(
        `select table_name, privilege_type
           from information_schema.role_table_grants
          where grantee = 'fiamora_app'
            and table_name in ('events','verdicts','ledger_entries')
            and privilege_type in ('UPDATE','DELETE')`,
      );
      expect(rows).toEqual([]);
    });
  });

  describe("drift guard: every tenant-scoped table stays protected", () => {
    it("has RLS enabled AND forced on every table carrying a tenant_id", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and exists (
              select 1 from pg_attribute a
               where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
            )
            and not (c.relrowsecurity and c.relforcerowsecurity)`,
      );
      expect(
        rows.map((r) => r.relname),
        "tables with a tenant_id column but without RLS enabled AND forced",
      ).toEqual([]);
    });

    it("has at least one policy on every table carrying a tenant_id", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and exists (
              select 1 from pg_attribute a
               where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
            )
            and not exists (select 1 from pg_policy p where p.polrelid = c.oid)`,
      );
      expect(rows.map((r) => r.relname), "tables with a tenant_id but no RLS policy").toEqual([]);
    });

    it("protects tenants itself, which has no tenant_id column", async () => {
      const { rows } = await owner.query(
        `select relrowsecurity, relforcerowsecurity from pg_class
          where oid = 'public.tenants'::regclass`,
      );
      expect(rows[0].relrowsecurity).toBe(true);
      expect(rows[0].relforcerowsecurity).toBe(true);
    });

    it("documents users as the one deliberate exception", async () => {
      // users is the global identity table: sign-in looks a user up by email
      // before any tenant context exists, so a tenant-scoped policy would break
      // authentication (A1). If this ever changes, it must be a decision.
      const { rows } = await owner.query(
        `select relrowsecurity from pg_class where oid = 'public.users'::regclass`,
      );
      expect(rows[0].relrowsecurity).toBe(false);
    });
  });
});
