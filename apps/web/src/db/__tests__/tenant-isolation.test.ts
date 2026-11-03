import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  TENANT_A,
  TENANT_B,
  appPool,
  cleanup,
  ownerPool,
  seedIssuance,
  seedTwoTenants,
} from "./helpers";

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
    await seedIssuance(owner);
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

    it("the self-read policy is SELECT-only (migration 0006 closes the 0004 hole)", async () => {
      // The mutation-free form, and the one that matters: assert the POLICY,
      // not the outcome of trying it. `polcmd` is 'r' for SELECT and '*' for
      // ALL — 0004 shipped '*', which is what made USING govern DELETE.
      const { rows } = await owner.query(
        `select polname, polcmd from pg_policy
          where polrelid = 'memberships'::regclass order by polname`,
      );
      expect(rows).toEqual([
        // SPEC-0005 R1a (0065): the console's read, admitted by a live platform seat — SELECT, as every widening is.
        { polname: "memberships_platform_seat_read", polcmd: "r" },
        { polname: "memberships_self_read", polcmd: "r" },
        { polname: "memberships_tenant_isolation", polcmd: "*" },
      ]);
    });

    it("cannot DELETE or UPDATE its own membership", async () => {
      // The behavioural counterpart, run inside an explicit transaction that is
      // ALWAYS rolled back. A refused DELETE is not an error — it simply
      // matches no rows — so without the rollback a regression here would
      // destroy the fixture the next test depends on and turn one red test into
      // one red and one falsely green.
      const client = await freshClient();
      try {
        await client.query("begin");
        await client.query(`select set_config('app.user_id', $1, true)`, [USER_A]);

        const removed = await client.query(`delete from memberships where user_id = $1`, [USER_A]);
        expect(removed.rowCount).toBe(0);

        // 'member', not 'owner': USER_A is already an owner, so setting it to
        // owner would be a no-op even if the policy allowed the write.
        const changed = await client.query(
          `update memberships set role = 'member' where user_id = $1`,
          [USER_A],
        );
        expect(changed.rowCount).toBe(0);

        const { rows } = await client.query(`select role from memberships where user_id = $1`, [
          USER_A,
        ]);
        expect(rows).toEqual([{ role: "owner" }]);
      } finally {
        await client.query("rollback");
        client.release();
      }
    });
  });

  describe("app.public_slug (migration 0005) does not widen isolation", () => {
    // The public marketplace page reads tenant-scoped data with no session at
    // all, which is the widest-sounding hole in the substrate. These assert its
    // exact shape: one named row, readable, and nothing else in either
    // direction.
    it("admits exactly the named slug and no other row", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.public_slug', $1, false)`, ["rls-a-market"]);

        const named = await client.query(`select slug, tenant_id from marketplaces`);
        expect(named.rows).toHaveLength(1);
        expect(named.rows[0].slug).toBe("rls-a-market");
        expect(named.rows[0].tenant_id).toBe(TENANT_A);
      } finally {
        client.release();
      }
    });

    it("cannot enumerate: an unknown slug yields nothing, not everything", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.public_slug', $1, false)`, ["no-such-market"]);
        const { rows } = await client.query(`select slug from marketplaces`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });

    it("A6 holds: unset public slug returns zero rows", async () => {
      const client = await freshClient();
      try {
        const { rows } = await client.query(`select slug from marketplaces`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });

    it("nullif: a cleared context does not expose a row with an empty slug", async () => {
      // This is the only assertion that distinguishes `nullif(...)` from a bare
      // `current_setting(...)` here — an unset GUC is already NULL, so the
      // ordinary cleared case passes either way. `slug` is `text not null` with
      // no CHECK, so an empty-slug row is insertable at the database level even
      // though the application refuses one; without nullif it would be
      // world-readable the moment context was cleared to ''.
      //
      // Seeded and removed as the owner, never as the role under test.
      await owner.query(
        `insert into marketplaces (tenant_id, name, slug) values ($1, 'Empty slug', '')`,
        [TENANT_A],
      );
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.public_slug', '', false)`);
        const { rows } = await client.query(`select slug from marketplaces`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
        await owner.query(`delete from marketplaces where slug = '' and tenant_id = $1`, [TENANT_A]);
      }
    });

    it("is SELECT-only: cannot UPDATE or DELETE the row it reveals", async () => {
      // The whole reason the policy is FOR SELECT. On a FOR ALL policy this
      // would let an anonymous page delete the marketplace it renders.
      //
      // Rolled back unconditionally: a refused mutation matches zero rows
      // rather than raising, so a regression must not be able to take the
      // fixture with it.
      const client = await freshClient();
      try {
        await client.query("begin");
        await client.query(`select set_config('app.public_slug', $1, true)`, ["rls-a-market"]);

        const changed = await client.query(
          `update marketplaces set name = 'defaced' where slug = 'rls-a-market'`,
        );
        expect(changed.rowCount).toBe(0);

        const removed = await client.query(`delete from marketplaces where slug = 'rls-a-market'`);
        expect(removed.rowCount).toBe(0);
      } finally {
        await client.query("rollback");
        client.release();
      }
    });

    it("cannot insert under a public slug", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.public_slug', $1, false)`, ["rls-a-market"]);
        await expect(
          client.query(
            `insert into marketplaces (tenant_id, name, slug) values ($1, 'Squatted', 'squatted')`,
            [TENANT_A],
          ),
        ).rejects.toThrow(/row-level security/i);
      } finally {
        client.release();
      }
    });

    it("exists on exactly one table, for exactly one command", async () => {
      // The catalogue form, because the behavioural version is only as good as
      // the fixtures: `offerings` and `orders` are empty in this database, so a
      // "select returns nothing" loop over them would keep passing against a
      // policy that had been generalised to every table.
      const { rows } = await owner.query(
        `select polrelid::regclass::text as tbl, polname, polcmd
           from pg_policy
          where pg_get_expr(polqual, polrelid) like '%app.public_slug%'
          order by tbl, polname`,
      );
      expect(rows).toEqual([
        { tbl: "marketplaces", polname: "marketplaces_public_read", polcmd: "r" },
      ]);
    });

    it("does not widen the tables that do have rows", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.public_slug', $1, false)`, ["rls-a-market"]);

        // Only tables genuinely populated by the fixtures — an empty table
        // proves nothing here.
        for (const table of ["tenants", "memberships"]) {
          const { rows } = await client.query(`select 1 from ${table} limit 1`);
          expect({ table, visible: rows.length }).toEqual({ table, visible: 0 });
        }
      } finally {
        client.release();
      }
    });

    it("does not survive into the next use of a pooled connection", async () => {
      // set_config(..., true) is transaction-local in withPublicSlug. This test
      // uses session scope deliberately and then resets, which is what
      // freshClient guarantees for every other test in this file.
      const first = await freshClient();
      try {
        await first.query(`select set_config('app.public_slug', $1, false)`, ["rls-a-market"]);
        expect((await first.query(`select slug from marketplaces`)).rows).toHaveLength(1);
      } finally {
        first.release();
      }

      const second = await freshClient();
      try {
        expect((await second.query(`select slug from marketplaces`)).rows).toHaveLength(0);
      } finally {
        second.release();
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

  /**
   * SPEC-0002 B12, enforced half — ADR-0012's two new tables.
   *
   * The pinned inventory in security-substrate says a policy is *declared* on
   * these tables. Only this says it *works*. Both rows exist — seeded as the
   * owner, which bypasses nothing here because FORCE is on and the owner is not
   * the role asking — so a zero-row result is isolation, not an empty table.
   */
  describe("B12: the issuance tables are isolated, not merely policied", () => {
    for (const table of ["legal_entities", "assets"]) {
      it(`${table}: sees only its own tenant's row`, async () => {
        const client = await freshClient();
        try {
          // Scoped to the fixture tenants, not a global count. It counted
          // every row in the table, so any unrelated data in a developer's
          // database — a hand-driven demo run, another suite's leftovers —
          // failed a test about isolation for reasons that had nothing to do
          // with isolation.
          const seeded = await owner.query(
            `select count(*)::int as n from ${table} where tenant_id = any($1::uuid[])`,
            [[TENANT_A, TENANT_B]],
          );
          expect(seeded.rows[0].n, "owner sees both fixture tenants' rows").toBe(2);

          await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_A]);
          const own = await client.query(
            `select tenant_id from ${table} where tenant_id = any($1::uuid[])`,
            [[TENANT_A, TENANT_B]],
          );
          expect(own.rows.map((r) => r.tenant_id)).toEqual([TENANT_A]);

          const cross = await client.query(`select id from ${table} where tenant_id = $1`, [
            TENANT_B,
          ]);
          expect(cross.rows, "another tenant's rows, asked for by id").toHaveLength(0);
        } finally {
          client.release();
        }
      });

      it(`${table}: returns zero rows with no tenant context`, async () => {
        const client = await freshClient();
        try {
          const { rows } = await client.query(`select id from ${table}`);
          expect(rows).toHaveLength(0);
        } finally {
          client.release();
        }
      });
    }
  });
});
