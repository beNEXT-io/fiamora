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

    it("pins the exact policy inventory on tenant-scoped tables", async () => {
      // "At least one policy" is not enough, and this branch is why: migration
      // 0005 adds the first policy on a tenant-scoped table that is NOT keyed on
      // tenant_id, and the count-based guard above cannot tell
      // `USING (slug = …)` from `USING (true)`.
      //
      // So the inventory is pinned. Adding, widening or renaming any policy on
      // a tenant-scoped table fails here and forces a deliberate edit — which
      // is the point. `polcmd` is '*' for ALL and 'r' for SELECT; anything that
      // widens should be 'r'.
      const { rows } = await owner.query<{ tbl: string; polname: string; polcmd: string }>(
        `select c.relname as tbl, p.polname, p.polcmd
           from pg_class c
           join pg_policy p on p.polrelid = c.oid
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and (
              c.relname = 'tenants'
              or exists (
                select 1 from pg_attribute a
                 where a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
              )
            )
          order by c.relname, p.polname`,
      );

      const expected = [
        // SPEC-0002 step 2 / ADR-0012 added exactly two rows here: `assets` and
        // `legal_entities`. That delta was declared in the spec before the
        // migration was written, precisely so that updating this list stayed a
        // deliberate act rather than a reflex. Any OTHER difference is a
        // finding, not a test to update.
        //
        // THIS LIST NOW CARRIES REGULATORY WEIGHT, not just hygiene (ADR-0013).
        // `legal_entities`, `assets` and `offerings` must never gain an
        // anonymous-read policy: showing deals to anonymous visitors is a
        // financial promotion under s21 FSMA. A row appearing here for one of
        // those three tables is a compliance question, not a merge conflict —
        // it is reviewed against ADR-0013 before this list is touched.
        ["assets", "assets_tenant_isolation", "*"],
        ["chain_assets", "chain_assets_tenant_isolation", "*"],
        ["chain_transactions", "chain_transactions_tenant_isolation", "*"],
        ["events", "events_tenant_isolation", "*"],
        ["kyc_cases", "kyc_cases_tenant_isolation", "*"],
        ["ledger_accounts", "ledger_accounts_tenant_isolation", "*"],
        ["ledger_entries", "ledger_entries_tenant_isolation", "*"],
        ["legal_entities", "legal_entities_tenant_isolation", "*"],
        // The two deliberate widenings, both SELECT-only. See 0005 and 0006.
        ["marketplaces", "marketplaces_public_read", "r"],
        ["marketplaces", "marketplaces_tenant_isolation", "*"],
        ["memberships", "memberships_self_read", "r"],
        ["memberships", "memberships_tenant_isolation", "*"],
        ["offerings", "offerings_tenant_isolation", "*"],
        ["orders", "orders_tenant_isolation", "*"],
        ["rulesets", "rulesets_tenant_isolation", "*"],
        ["tenants", "tenants_self_isolation", "*"],
        ["verdicts", "verdicts_tenant_isolation", "*"],
      ].map(([tbl, polname, polcmd]) => ({ tbl, polname, polcmd }));

      expect(rows).toEqual(expected);
    });

    it("keeps every widening policy SELECT-only", async () => {
      // The rule behind the inventory above, stated so it survives a rename:
      // a policy that does not scope by tenant_id must not govern writes.
      // USING covers DELETE, and DELETE has no WITH CHECK — that is the 0004
      // defect, fixed in 0006.
      const { rows } = await owner.query<{ tbl: string; polname: string; polcmd: string }>(
        `select c.relname as tbl, p.polname, p.polcmd
           from pg_class c
           join pg_policy p on p.polrelid = c.oid
          where c.relnamespace = 'public'::regnamespace
            and pg_get_expr(p.polqual, p.polrelid) not like '%tenant_id%'
            and c.relname <> 'tenants'
            and p.polcmd <> 'r'`,
      );
      expect(rows, "policies that widen access but also govern INSERT/UPDATE/DELETE").toEqual([]);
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

  /**
   * SPEC-0002 B12, declared half — ADR-0012's two new tables carry the same
   * posture as the thirteen already here.
   *
   * The pinned inventory above says a policy exists; the grants below say the
   * runtime role can do exactly four things and no more; and the cross-tenant
   * reads in tenant-isolation.test.ts say the policy is actually enforced. A
   * pin on its own only proves something was declared.
   *
   * There is no grants *inventory* to extend — 0001 asserts grants negatively,
   * on append-only tables only — so these two are asserted explicitly rather
   * than inherited from a list.
   */
  describe("B12: the issuance tables enter the substrate with full posture", () => {
    for (const table of ["legal_entities", "assets"]) {
      it(`${table}: the runtime role holds exactly SELECT, INSERT, UPDATE, DELETE`, async () => {
        // has_table_privilege, not an attempted write: if a privilege ever
        // widens, an attempt-based test would SUCCEED and leave the row it was
        // meant to prove impossible. Mutation-free (CLAUDE.md workflow 3).
        const { rows } = await app.query(
          `select
             has_table_privilege(current_user, $1, 'SELECT')     as sel,
             has_table_privilege(current_user, $1, 'INSERT')     as ins,
             has_table_privilege(current_user, $1, 'UPDATE')     as upd,
             has_table_privilege(current_user, $1, 'DELETE')     as del,
             has_table_privilege(current_user, $1, 'TRUNCATE')   as trunc,
             has_table_privilege(current_user, $1, 'REFERENCES') as refs`,
          [table],
        );
        expect(rows[0]).toEqual({
          sel: true,
          ins: true,
          upd: true,
          del: true,
          // TRUNCATE bypasses RLS entirely and REFERENCES lets a role wire
          // constraints to the table; neither belongs to a request handler.
          trunc: false,
          refs: false,
        });
      });

      it(`${table}: RLS is enabled AND forced`, async () => {
        // Covered generically by the drift guard above, but stated per table so
        // a failure names which one regressed.
        const { rows } = await owner.query(
          `select relrowsecurity, relforcerowsecurity from pg_class
            where oid = ('public.' || $1)::regclass`,
          [table],
        );
        expect(rows[0].relrowsecurity, "ENABLE ROW LEVEL SECURITY").toBe(true);
        expect(rows[0].relforcerowsecurity, "FORCE ROW LEVEL SECURITY").toBe(true);
      });
    }
  });
});
