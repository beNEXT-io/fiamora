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

  /**
   * The append-only tables that EXIST. `verdicts` and `ledger_entries` were
   * dropped by ADR-0014 — nothing wrote to either — and return with their first
   * writers in SPEC-0003, born complete under ADR-0014's rule. Iron rule #3 is
   * unchanged and still governs them; there is simply nothing to assert about a
   * table that is not there.
   *
   * A list rather than three inline strings so re-adding one is a one-line edit
   * that switches every assertion below back on at once.
   */
  /**
   * SPEC-0003 step 5 adds `ledger_entries`, and it belongs in this family
   * rather than merely beside it: a ledger line that can be edited is a running
   * total somebody can adjust, not evidence. A correction is a reversing group.
   */
  const APPEND_ONLY = ["events", "verdicts", "ledger_entries"] as const;

  describe("A11: append-only is enforced by grant, not convention", () => {
    for (const table of APPEND_ONLY) {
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
            and table_name = any($1::text[])
            and privilege_type in ('UPDATE','DELETE')`,
        [[...APPEND_ONLY]],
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

    /**
     * THE WHOLE CATALOGUE, EVERY COLUMN THAT DECIDES BEHAVIOUR.
     *
     * This replaces three partial guards, and the reason is what Phase A's
     * fresh-context review did to them:
     *
     *  - the inventory pinned (table, name, command) only, so a policy could be
     *    re-scoped to another role or flipped to RESTRICTIVE and stay green;
     *  - the predicate pin covered THREE policies by name, leaving twenty-one
     *    whose meaning was pinned by nothing but their own title;
     *  - `polwithcheck` appeared in NO test in the repository, so mutating
     *    `assets_tenant_isolation`'s WITH CHECK to `(true)` let a tenant-A
     *    session insert a tenant-B row — invisible to both tenants afterwards,
     *    which is the invisible-row class ADR-0015 exists to prevent, reached
     *    through RLS instead of through a missing foreign key — and every guard
     *    in this file stayed green.
     *
     * So the pin is exhaustive rather than curated. `polqual` and `polwithcheck`
     * are what a policy DOES; `polroles` is who it does it to; `polpermissive`
     * decides whether it grants or restricts. A pin missing any of them is a pin
     * that agrees with a policy it has not read.
     *
     * Whitespace is normalised, so reformatting is free and a changed condition
     * is not. Expect this list to be edited by every migration that touches a
     * policy — that is the cost, and it is the same cost the census already
     * charges for adding a table.
     */
    it("pins every policy in the catalogue, in full", async () => {
      const { rows } = await owner.query<{
        tbl: string;
        polname: string;
        cmd: string;
        permissive: boolean;
        roles: string;
        using_expr: string;
        check_expr: string;
      }>(
        `select c.relname as tbl, p.polname, p.polcmd::text as cmd,
                p.polpermissive as permissive,
                coalesce((select string_agg(r.rolname, ',' order by r.rolname)
                            from pg_roles r where r.oid = any(p.polroles)), 'PUBLIC') as roles,
                regexp_replace(coalesce(pg_get_expr(p.polqual, p.polrelid), ''), '\\s+', ' ', 'g') as using_expr,
                regexp_replace(coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''), '\\s+', ' ', 'g') as check_expr
           from pg_policy p
           join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace
          order by c.relname, p.polname`,
      );

      expect(
        rows.map((r) => ({
          tbl: r.tbl,
          polname: r.polname,
          cmd: r.cmd,
          permissive: r.permissive,
          roles: r.roles,
          usingExpr: r.using_expr,
          checkExpr: r.check_expr,
        })),
      ).toEqual([
      {
        tbl: "assets",
        polname: "assets_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(EXISTS ( SELECT 1 FROM offerings o WHERE (o.asset_id = assets.id)))",
        checkExpr: "",
      },
      {
        tbl: "assets",
        polname: "assets_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "events",
        polname: "events_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "invitations",
        polname: "invitations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "invitations",
        polname: "invitations_token_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(token_hash = NULLIF(current_setting('app.invitation_token_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_provider_ref_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(provider_ref_hash = NULLIF(current_setting('app.provider_ref_hash'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "kyc_cases",
        polname: "kyc_cases_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "ledger_accounts",
        polname: "ledger_accounts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "ledger_entries",
        polname: "ledger_entries_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "legal_entities",
        polname: "legal_entities_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "marketplaces",
        polname: "marketplaces_public_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(slug = NULLIF(current_setting('app.public_slug'::text, true), ''::text))",
        checkExpr: "",
      },
      {
        tbl: "marketplaces",
        polname: "marketplaces_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "memberships",
        polname: "memberships_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "memberships",
        polname: "memberships_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "offerings",
        polname: "offerings_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "((status = 'live'::text) AND (ruleset_version IS NOT NULL) AND (EXISTS ( SELECT 1 FROM participations p WHERE ((p.marketplace_id = offerings.marketplace_id) AND (p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (p.verified_at IS NOT NULL)))))",
        checkExpr: "",
      },
      {
        tbl: "offerings",
        polname: "offerings_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "orders",
        polname: "orders_participant_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(EXISTS ( SELECT 1 FROM participations p WHERE ((p.id = orders.participation_id) AND (p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid))))",
        checkExpr: "",
      },
      {
        tbl: "orders",
        polname: "orders_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "participations",
        polname: "participations_self_read",
        cmd: "r",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid)",
        checkExpr: "",
      },
      {
        tbl: "participations",
        polname: "participations_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "rulesets",
        polname: "rulesets_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "tenants",
        polname: "tenants_self_isolation",
        cmd: "*",
        permissive: true,
        roles: "PUBLIC",
        usingExpr: "(id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      {
        tbl: "verdicts",
        polname: "verdicts_tenant_isolation",
        cmd: "*",
        permissive: true,
        roles: "fiamora_app",
        usingExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
        checkExpr: "(tenant_id = (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid)",
      },
      ]);
    });

    /**
     * A policy that does not scope by tenant WIDENS access, and a widening
     * policy must be SELECT-only. Migration 0006 exists because a `FOR ALL`
     * policy keyed on a user GUC let that GUC authorise a DELETE: `USING`
     * governs DELETE and there is no `WITH CHECK` to fall back on.
     *
     * KEYED ON AN ALLOWLIST, NOT ON A SUBSTRING. The old version filtered with
     * `pg_get_expr(...) not like '%tenant_id%'`, which exempted any policy that
     * merely MENTIONED the column. Phase A demonstrated the gap: rewriting
     * `rulesets_tenant_isolation` to `USING (tenant_id = <guc> OR tenant_id IS
     * NOT NULL)` collapsed isolation completely — a tenant reading another
     * tenant's compiled eligibility policy, and reading it with no context at
     * all — while this guard stayed green, because the string was still there.
     *
     * The allowlist is the set of policies deliberately permitted to widen. A
     * policy that widens and is not on it fails, which is the case the substring
     * version could not express.
     */
    const DELIBERATE_WIDENINGS = [
      "assets_participant_read",
      "invitations_token_read",
      "kyc_cases_provider_ref_read",
      "kyc_cases_self_read",
      "marketplaces_public_read",
      "memberships_self_read",
      "offerings_participant_read",
      "orders_participant_read",
      "participations_self_read",
    ] as const;

    it("permits exactly the widenings on the allowlist, and keeps them SELECT-only", async () => {
      const { rows } = await owner.query<{ polname: string; cmd: string }>(
        `select p.polname, p.polcmd::text as cmd
           from pg_policy p
           join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace
            and c.relname <> 'tenants'
            and pg_get_expr(p.polqual, p.polrelid) not like '%app.tenant_id%'
          order by p.polname`,
      );

      expect(
        rows.map((r) => r.polname),
        "policies widening access beyond tenant scope",
      ).toEqual([...DELIBERATE_WIDENINGS]);

      expect(
        rows.filter((r) => r.cmd !== "r").map((r) => r.polname),
        "widening policies that also govern INSERT/UPDATE/DELETE",
      ).toEqual([]);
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
  describe("drift guard: every currency column is constrained to an ISO 4217 shape", () => {
    /**
     * Written as a rule over the catalogue rather than as four assertions about
     * four known columns, for the same reason the RLS guard above is: the value
     * is in catching the column that does not exist yet. A per-column test
     * passes forever while the fifth currency column ships unguarded.
     *
     * The constraint is on SHAPE, never membership — `^[A-Z]{3}$` names no
     * currency, so it is not a copy of the registry in `ledger/money.ts` to
     * drift from (ADR-0011). What it guarantees is that malformed-at-rest is
     * unrepresentable: `char(n)` keeps the case it is handed and pads to width,
     * so without it a column holds 'gbp' or 'GB ' and two spellings of one
     * currency compare as two currencies.
     *
     * That guarantee is load-bearing now rather than merely tidy: `platform`
     * compares `assets.denomination_currency` against `offerings.currency`
     * directly (ADR-0012 invariant 4), and the normaliser that used to make
     * that comparison safe was retired once these constraints made it
     * unnecessary.
     */
    it("leaves no currency column without a shape check", async () => {
      const { rows } = await owner.query<{ column: string }>(
        `select c.relname || '.' || a.attname as column
           from pg_class c
           join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and a.attname like '%currency%'
            and not exists (
              select 1 from pg_constraint con
               where con.conrelid = c.oid
                 and con.contype = 'c'
                 and a.attnum = any(con.conkey)
                 and pg_get_constraintdef(con.oid) like '%[A-Z]{3}%'
            )
          order by 1`,
      );
      expect(rows.map((r) => r.column), "currency columns with no shape CHECK").toEqual([]);
    });

    /*
     * The two behavioural tests that lived here are gone with ADR-0014.
     *
     * "refuses a malformed code at rest" wrote to `ledger_entries`; the same
     * property is asserted on `assets.denomination_currency` in
     * issuance-schema.test.ts, against a properly seeded fixture, so nothing is
     * lost but a duplicate that happened to use a table nothing wrote to.
     *
     * "still admits a null currency where the column allows one" wrote to
     * `ledger_accounts`, the only nullable currency column there has ever been.
     * There is no such column now, so the assertion has nothing to make. It
     * returns with `ledger_accounts` in SPEC-0003, where the `is null or` arm
     * is written again from scratch under ADR-0014's born-complete rule.
     *
     * That second test also inserted without cleaning up, leaving one row per
     * run — six had accumulated before ADR-0014's empty-table proof refused to
     * drop the table and said why. A test that mutates shared state and does
     * not clean up is a test that will eventually be the reason something else
     * fails, a long way from here.
     */
  });

  describe("drift guard: referential integrity under RLS (ADR-0015)", () => {
    /**
     * Pinned as a CLASS, like the currency-shape guard beside it: a future
     * table carrying `tenant_id` without a foreign key to `tenants` is a test
     * failure rather than something a reviewer has to remember. ADR-0014's
     * "born complete" rule is what this makes checkable.
     */
    it("gives every tenant_id a foreign key to tenants", async () => {
      const { rows } = await owner.query<{ relname: string }>(
        `select c.relname
           from pg_class c
           join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and a.attnum > 0
          where c.relnamespace = 'public'::regnamespace
            and c.relkind = 'r'
            and not exists (
              select 1 from pg_constraint con
               where con.conrelid = c.oid
                 and con.contype = 'f'
                 and con.confrelid = 'tenants'::regclass
                 and a.attnum = any(con.conkey)
            )
          order by c.relname`,
      );
      expect(rows.map((r) => r.relname), "tenant-scoped tables with no FK to tenants").toEqual([]);
    });

    it("keeps the security-relevant edges same-tenant, not merely referential", async () => {
      // A single-column FK proves the parent exists; only the composite proves
      // it belongs to the same tenant. Pinned by name so replacing one with a
      // plain FK — which still passes every behavioural test, because the module
      // layer looks parents up under tenant context anyway — fails here.
      const { rows } = await owner.query<{ def: string }>(
        `select src.relname || ': ' || pg_get_constraintdef(con.oid) as def
           from pg_constraint con
           join pg_class src on src.oid = con.conrelid
          where con.contype = 'f'
            and src.relnamespace = 'public'::regnamespace
            and array_length(con.conkey, 1) = 2
          order by 1`,
      );
      expect(rows.map((r) => r.def)).toEqual([
        "assets: FOREIGN KEY (tenant_id, legal_entity_id) REFERENCES legal_entities(tenant_id, id)",
        "invitations: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
        "ledger_entries: FOREIGN KEY (tenant_id, account_id) REFERENCES ledger_accounts(tenant_id, id)",
        "offerings: FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
        "offerings: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
        // SPEC-0003 step 5 adds four: three from `orders`, one inside `ledger`.
        //
        // `orders -> verdicts` is the one worth a sentence. Its `verdict_id` is
        // NULLABLE, and Postgres's default MATCH SIMPLE skips a composite check
        // whenever any referenced column is NULL — so this edge is unenforced for
        // exactly one state, `submitted`, which is C4's birth state and has no
        // verdict to point at yet. The gap is load-bearing rather than accidental:
        // every row that HAS a verdict has a same-tenant one, and the biconditional
        // CHECK on the table is what stops a decided row sitting in the gap.
        "orders: FOREIGN KEY (tenant_id, offering_id) REFERENCES offerings(tenant_id, id)",
        "orders: FOREIGN KEY (tenant_id, participation_id) REFERENCES participations(tenant_id, id)",
        "orders: FOREIGN KEY (tenant_id, verdict_id) REFERENCES verdicts(tenant_id, id)",
        "participations: FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitations(tenant_id, id)",
        "participations: FOREIGN KEY (tenant_id, marketplace_id) REFERENCES marketplaces(tenant_id, id)",
      ]);
    });

    /*
     * The proofs below are CONSTRAINT proofs, not behaviour proofs: they run as
     * the owner, which is BYPASSRLS, and so deliberately bypass both the module
     * layer and RLS. That is the point. Everything the app does already passes
     * — `WITH CHECK` pins `tenant_id`, and the module looks parents up under
     * tenant context — so a test driven through the app could never tell
     * whether the constraint existed. These are the writers RLS does not
     * police, which is the whole reason ADR-0015 exists.
     */
    it("refuses a row whose tenant_id names no tenant", async () => {
      // The invisible-row class. Without the FK this insert SUCCEEDS and the
      // row is unreachable forever: no tenant context will ever match it, so
      // nothing reads it back to notice it is there.
      await expect(
        owner.query(
          `insert into marketplaces (tenant_id, name, slug)
           values ('00000000-0000-4000-8000-000000000000', 'ghost', $1)`,
          [`fk-ghost-${Date.now()}`],
        ),
      ).rejects.toThrow(/marketplaces_tenant_id_tenants_id_fk|violates foreign key/i);
    });

    /*
     * The cross-tenant proof lives in issuance-schema.test.ts, which seeds two
     * tenants with an entity and asset each. Written there rather than here
     * with a "skip if nothing is seeded" guard: a test that quietly passes when
     * its fixture is missing is the same false green this sweep keeps finding.
     */
  });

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
