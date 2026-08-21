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
        //
        // ADR-0014 removed exactly seven rows: chain_assets, chain_transactions,
        // kyc_cases, ledger_accounts, ledger_entries, orders and verdicts — the
        // tables nothing wrote to, dropped in migration 0012. Declared in the
        // ADR before the migration was written, for the same reason the two
        // additions were: the pin is designed to change deliberately and never
        // silently. They return in SPEC-0003 and the chain slice, each with the
        // policy it is born with. Any OTHER difference is still a finding.
        // SPEC-0003 step 4 adds exactly TWO rows — `assets_participant_read` and
        // `offerings_participant_read`, both FOR SELECT ('r'), declared here
        // before the migration was written (B13, the ADR-0014 precedent).
        //
        // They are the first policies in this database to reference ANOTHER
        // table. An investor's visibility is not a fact about an offering row,
        // it is a fact about the relationship between that row and the reader,
        // so it cannot be expressed by comparing a column to a GUC. The
        // subquery runs under the caller's own RLS, so it sees exactly what
        // `participations_self_read` admits.
        //
        // These two are the rows ADR-0013's regulatory weight lands on hardest:
        // `offerings` becoming readable by anyone other than its operator is
        // the s21 question in table form. A THIRD row here, or either of these
        // widening, is a compliance review and not a merge conflict.
        ["assets", "assets_participant_read", "r"],
        ["assets", "assets_tenant_isolation", "*"],
        ["events", "events_tenant_isolation", "*"],
        // SPEC-0003 step 2 adds exactly four rows: two tenant-isolation policies
        // and two narrow reads. The narrow ones are the point — an invitee has
        // no tenant, no membership and no participation, so `invitations_token_read`
        // is the only way they can see the row that names their venue, and
        // `participations_self_read` is what step 4's offering path stands on.
        // Both are FOR SELECT ('r'): 0006's lesson is that a FOR ALL policy keyed
        // on a user GUC lets that GUC authorise a DELETE. Every write goes
        // through tenant context instead.
        ["invitations", "invitations_tenant_isolation", "*"],
        ["invitations", "invitations_token_read", "r"],
        // SPEC-0003 step 3 adds exactly four more: tenant isolation on both new
        // tables, plus two narrow reads on `kyc_cases`, each for a caller who by
        // construction has no tenant. `provider_ref_read` is a verification
        // webhook, which has no session at all; `self_read` is the investor,
        // who never has a tenant (invariant 1) and whose step-4 read path stands
        // on it. Both FOR SELECT ('r'), for 0006's reason.
        //
        // `verdicts` gets isolation only. Its append-only posture is a GRANT, not
        // a policy — SELECT and INSERT, no UPDATE, no DELETE — which is asserted
        // separately below, because the absence of a privilege is what enforces
        // iron rule 3.
        ["kyc_cases", "kyc_cases_provider_ref_read", "r"],
        ["kyc_cases", "kyc_cases_self_read", "r"],
        ["kyc_cases", "kyc_cases_tenant_isolation", "*"],
        // SPEC-0003 step 5 adds exactly THREE rows, all plain tenant isolation and
        // no narrow read among them — declared before the migration was written
        // (B13's discipline, ADR-0014's precedent).
        //
        // The ABSENCE is the interesting half. An investor never holds tenant
        // context, so `orders` looks like it wants a self-read keyed on
        // `app.user_id` — and it must not have one this slice. The write runs under
        // `withTenant(standing.tenantId)`, the tenant derived from the session's
        // participation and never from a form, so no user-keyed policy is needed to
        // perform it. The investor's own view of their orders is step 6's audit
        // surface and arrives with its own SELECT-only policy. A FOR ALL policy
        // keyed on a user GUC is what migration 0006 exists to have removed once.
        //
        // `ledger_entries` gets isolation only, like `verdicts`: its append-only
        // posture is a GRANT, asserted separately below, because the ABSENCE of a
        // privilege is what enforces iron rule 3.
        ["ledger_accounts", "ledger_accounts_tenant_isolation", "*"],
        ["ledger_entries", "ledger_entries_tenant_isolation", "*"],
        ["legal_entities", "legal_entities_tenant_isolation", "*"],
        // The two deliberate widenings, both SELECT-only. See 0005 and 0006.
        ["marketplaces", "marketplaces_public_read", "r"],
        ["marketplaces", "marketplaces_tenant_isolation", "*"],
        ["memberships", "memberships_self_read", "r"],
        ["memberships", "memberships_tenant_isolation", "*"],
        ["offerings", "offerings_participant_read", "r"],
        ["offerings", "offerings_tenant_isolation", "*"],
        // SPEC-0003 step 6 adds exactly ONE row, and it is a widening read.
        //
        // Note what step 6 did NOT need, because a reader who cannot see it
        // stated will go looking for the migration that grants it: the
        // OPERATOR's audit surface reads `orders`, `verdicts`, `events`,
        // `ledger_entries` and `ledger_accounts`, every one of which already
        // carries tenant isolation and a SELECT grant. An operator holds tenant
        // context, so those policies already admit exactly their tenant's rows.
        // Zero new policies there, zero new grants anywhere.
        ["orders", "orders_participant_read", "r"],
        ["orders", "orders_tenant_isolation", "*"],
        ["participations", "participations_self_read", "r"],
        ["participations", "participations_tenant_isolation", "*"],
        ["rulesets", "rulesets_tenant_isolation", "*"],
        ["tenants", "tenants_self_isolation", "*"],
        ["verdicts", "verdicts_tenant_isolation", "*"],
      ].map(([tbl, polname, polcmd]) => ({ tbl, polname, polcmd }));

      expect(rows).toEqual(expected);
    });

    it("pins the PREDICATE of the three cross-table reads, not just their names", async () => {
      /*
       * The inventory above pins (table, name, command). For every other policy
       * that is enough, because the predicate is one column against one GUC and
       * the name says which. These two are different: their predicate IS the
       * security property, and it is long enough to be edited plausibly.
       *
       * Without this, someone could drop `verified_at IS NOT NULL` or widen the
       * asset reach and every test in this file would still pass — the policy
       * would still be named the same, still be FOR SELECT, still be on the
       * same table. What investors can see would have changed and nothing would
       * have noticed.
       *
       * Normalised whitespace only. This is deliberately brittle to MEANING and
       * tolerant of FORMATTING: a reformatting should not fail, and a changed
       * condition must.
       */
      const { rows } = await owner.query<{ polname: string; expr: string }>(
        `select p.polname, pg_get_expr(p.polqual, p.polrelid) as expr
           from pg_policy p
           join pg_class c on c.oid = p.polrelid
          where c.relnamespace = 'public'::regnamespace
            and p.polname in ('offerings_participant_read', 'assets_participant_read',
                              'orders_participant_read')
          order by p.polname`,
      );

      const normalised = rows.map((r) => ({
        polname: r.polname,
        expr: r.expr.replace(/\s+/g, " ").trim(),
      }));

      expect(normalised).toEqual([
        {
          polname: "assets_participant_read",
          expr:
            "(EXISTS ( SELECT 1 FROM offerings o WHERE (o.asset_id = assets.id)))",
        },
        {
          polname: "offerings_participant_read",
          expr:
            "((status = 'live'::text) AND (ruleset_version IS NOT NULL) AND (EXISTS ( SELECT 1 FROM participations p " +
            "WHERE ((p.marketplace_id = offerings.marketplace_id) AND (p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) " +
            "AND (p.verified_at IS NOT NULL)))))",
        },
        {
          // SPEC-0003 step 6. Reaches across to `participations` exactly as the
          // offerings policy does, and carries NO `verified_at` clause — that
          // policy answers "may this person be SHOWN a deal", this one answers
          // "is this their own record". Dropping the `p.id` join, or widening
          // `p.user_id`, would let one investor read another's orders while
          // every other test in this file still passed.
          polname: "orders_participant_read",
          expr:
            "(EXISTS ( SELECT 1 FROM participations p " +
            "WHERE ((p.id = orders.participation_id) AND " +
            "(p.user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid))))",
        },
      ]);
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
