import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { SWEPT_TABLES, sweepFixtures } from "../sweep-fixtures.mjs";

/**
 * The guard for BOTH smoke scripts' cleanup.
 *
 * They used to hold a copy each and the copies rotted in opposite halves, so
 * testing either instance would have proved nothing about the other. One helper,
 * one test — CLAUDE.md workflow rule 9, *guard the class, not the instances*.
 *
 * The second test is the one that matters, and it is written the way #56 says:
 * the planted violation must NOT match the delete pattern. An earlier attempt at
 * exactly this assertion planted a row the sweep would clean up anyway, so it
 * was swept, the check passed, and what had been proven was the fix rather than
 * the guard.
 */
describe("sweepFixtures", () => {
  let owner;
  const PREFIX = "sweeptest";
  const DELETE_LIKE = `${PREFIX}%@example.com`;
  const CHECK_LIKE = `${PREFIX}%`;
  const url = process.env.MIGRATION_DATABASE_URL;

  const quiet = () => {};
  const sweep = () =>
    sweepFixtures({
      url,
      deleteEmailLike: DELETE_LIKE,
      checkEmailLike: CHECK_LIKE,
      checkLabelLike: `${PREFIX}%`,
      log: quiet,
    });

  beforeAll(() => {
    owner = ownerPool();
  });
  afterEach(async () => {
    await owner.query(`delete from memberships where tenant_id in
                         (select id from tenants where name like $1)`, [CHECK_LIKE]);
    await owner.query(`delete from tenants where name like $1 or slug like $1`, [CHECK_LIKE]);
    await owner.query(`delete from users where email like $1`, [CHECK_LIKE]);
    // The helper sets `process.exitCode` when it finds a leak, which is how it
    // fails a smoke run. Left set, it would fail the whole vitest process for a
    // case that PASSED.
    process.exitCode = undefined;
  });
  afterAll(async () => {
    await owner.end();
  });

  it("sweeps what a run creates, and says how much", async () => {
    await owner.query(`insert into users (email) values ($1), ($2)`, [
      `${PREFIX}-a@example.com`,
      `${PREFIX}-b@example.com`,
    ]);

    await expect(sweep()).resolves.toBe(true);

    const { rows } = await owner.query(`select count(*)::int as n from users where email like $1`, [
      CHECK_LIKE,
    ]);
    expect(rows[0].n).toBe(0);
    expect(process.exitCode).toBeUndefined();
  });

  it("FAILS on a row the delete cannot match but the check can", async () => {
    // `.invalid`, not `.com`: outside the delete pattern, inside the check.
    // This is the whole reason the two patterns are separate — planted inside
    // the delete pattern, the row is swept and the assertion proves nothing.
    await owner.query(`insert into users (email) values ($1)`, [
      `${PREFIX}-stranded@example.invalid`,
    ]);

    await expect(sweep()).resolves.toBe(false);
    expect(process.exitCode).toBe(1);

    const { rows } = await owner.query(`select count(*)::int as n from users where email like $1`, [
      CHECK_LIKE,
    ]);
    expect(rows[0].n, "the row survives — that is what makes it detectable").toBe(1);
  });

  it("FAILS on a tenant it never captured — the check is broader on that half too", async () => {
    // The tenant half of #56's question, and it needs its own proof because the
    // DELETE runs off a captured id list while the CHECK runs off a label
    // pattern. Had both run off the captured ids, this sweep could only ever
    // catch a failed DELETE and never an UNCAPTURED tenant.
    //
    // Uncaptured means: no membership joins it to any matching user, so the
    // `select tenant_id from memberships` capture cannot see it. The console
    // makes the tenant and its owner membership in ONE transaction
    // (`createOperator` → `withTenant(tenantId, tx => …)`, R1a), so this state
    // should be unreachable in practice — which is exactly why it is asserted
    // rather than assumed.
    await owner.query(
      `insert into tenants (name, slug) values ($1, $1)`,
      [`${PREFIX}-orphan`],
    );

    await expect(sweep()).resolves.toBe(false);
    expect(process.exitCode).toBe(1);
  });

  it("R1a — sweeps a run's platform seats with its people, and FAILS on one whose person the delete cannot match but the check can", async () => {
    // Swept: a seat on a run's own address, granted by another of the run's — both halves of the FK by user.
    const { rows: staff } = await owner.query(`insert into users (email) values ($1), ($2) returning id`, [
      `${PREFIX}-staff@example.com`,
      `${PREFIX}-granter@example.com`,
    ]);
    await owner.query(`insert into platform_seats (user_id, granted_by, note) values ($1, $2, 'the sweep test')`, [staff[0].id, staff[1].id]);
    await expect(sweep()).resolves.toBe(true);
    expect((await owner.query(`select count(*)::int as n from platform_seats where user_id = $1`, [staff[0].id])).rows[0].n).toBe(0);

    // PLANTED OUTSIDE THE DELETE (#56): `.invalid` — the seat's person is the check's and not the delete's, so the
    // seat survives, and the count names it.
    const { rows: stranded } = await owner.query(`insert into users (email) values ($1) returning id`, [`${PREFIX}-staff@example.invalid`]);
    await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the sweep test, stranded')`, [stranded[0].id]);
    try {
      await expect(sweep()).resolves.toBe(false);
      expect(process.exitCode).toBe(1);
    } finally {
      await owner.query(`delete from platform_seats where user_id = $1`, [stranded[0].id]);
    }
  });

  it("R1c (stop 6) — a seat goes by its HOLDER alone: one held by another person, granted or revoked by a run's person, is never deleted — the check counts it by name and the run is red", async () => {
    // PLANTED OUTSIDE THE DELETE (#56): both holders are nobody the run made — outside both patterns — and only the
    // granter and the revoker are the run's. Before R1c this sweep deleted both seats and reported itself clean.
    const { rows: people } = await owner.query(`insert into users (email) values ($1), ($2), ($3) returning id`, [
      `${PREFIX}-granter@example.com`,
      "sweep-held-by-another@example.org",
      "sweep-revoked-from-another@example.org",
    ]);
    const [granter, holder, revoked] = people.map((row) => row.id);
    await owner.query(`insert into platform_seats (user_id, granted_by, note) values ($1, $2, 'granted by a run')`, [holder, granter]);
    await owner.query(
      `insert into platform_seats (user_id, note, revoked_at, revoked_by, revoke_note) values ($1, 'revoked by a run', now(), $2, 'the sweep test')`,
      [revoked, granter],
    );
    const said = [];
    const error = vi.spyOn(console, "error").mockImplementation((line) => {
      said.push(String(line));
    });
    try {
      await expect(sweep()).resolves.toBe(false);
      expect(process.exitCode).toBe(1);
      expect(said.join("\n")).toContain("2 platform seats held by another person, granted or revoked by a run's person");
      // Never deleted — and the person they name is spared with them, so the users delete never met their foreign key.
      expect((await owner.query(`select count(*)::int as n from platform_seats where user_id = any($1::uuid[])`, [[holder, revoked]])).rows[0].n).toBe(2);
      expect((await owner.query(`select count(*)::int as n from users where id = $1`, [granter])).rows[0].n).toBe(1);
    } finally {
      error.mockRestore();
      await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [[holder, revoked]]);
      await owner.query(`delete from users where id = any($1::uuid[])`, [[holder, revoked]]);
    }
  });

  it("R1c (stop 4; addendum 1, H) — sweeps a run's operator invitations BY THEIR OWNER'S ADDRESS ALONE; one owned by another address that a run's person issued or withdrew is never deleted — counted by name, its people spared, the run red; and FAILS on one whose owner the delete cannot match but the check can", async () => {
    const insert = `insert into operator_invitations (name, slug, owner_email, token_hash, expires_at, invited_by, state, withdrawn_at, withdrawn_by, withdraw_note)
                    values ($1, $2, $3, $4, now() + interval '7 days', $5, $6, $7, $8, $9)`;
    const hash = (digit) => digit.repeat(64);
    const count = async (digits) =>
      (await owner.query(`select count(*)::int as n from operator_invitations where token_hash = any($1::text[])`, [digits.map(hash)])).rows[0].n;
    const { rows: outsider } = await owner.query(`insert into users (email) values ('sweep-outside-issuer@example.org') returning id`);
    const said = [];
    const error = vi.spyOn(console, "error").mockImplementation((line) => {
      said.push(String(line));
    });
    try {
      // SWEPT, BY ITS ADDRESS: owned by the run's address, issued by nobody the run made.
      await owner.query(insert, [`${PREFIX} Owned`, `${PREFIX}-owned`, `${PREFIX}-owner@example.com`, hash("b"), outsider[0].id, "pending", null, null, null]);
      await expect(sweep()).resolves.toBe(true);
      expect(await count(["b"])).toBe(0);

      // PLANTED OUTSIDE THE DELETE (#56), BY ITS PEOPLE: owned by an address nobody's patterns see, issued and withdrawn
      // by the run's person — a run's staff inviting a real address. Never deleted; counted by name; the issuer spared.
      const { rows: inviter } = await owner.query(`insert into users (email) values ($1) returning id`, [`${PREFIX}-inviter-two@example.com`]);
      await owner.query(insert, ["Sweep Outside Owner", "sweep-outside-owner", "sweep-outside-owner@example.org", hash("a"), inviter[0].id, "withdrawn", new Date(), inviter[0].id, "the sweep test"]);
      await expect(sweep()).resolves.toBe(false);
      expect(process.exitCode).toBe(1);
      expect(said.join("\n")).toContain("1 operator invitations issued or withdrawn by a run's person");
      expect(await count(["a"]), "never deleted").toBe(1);
      expect((await owner.query(`select count(*)::int as n from users where id = $1`, [inviter[0].id])).rows[0].n, "its issuer spared").toBe(1);
      await owner.query(`delete from operator_invitations where token_hash = $1`, [hash("a")]);
      process.exitCode = undefined;

      // PLANTED OUTSIDE THE DELETE (#56), BY ITS ADDRESS: `.invalid` — the check's address, not the delete's; a label neither sees.
      await owner.query(insert, ["Stranded", "stranded-invitation", `${PREFIX}-owner@example.invalid`, hash("c"), outsider[0].id, "pending", null, null, null]);
      await expect(sweep()).resolves.toBe(false);
      expect(process.exitCode).toBe(1);
      expect(await count(["c"]), "the row survives").toBe(1);
    } finally {
      error.mockRestore();
      await owner.query(`delete from operator_invitations where token_hash = any($1::text[])`, [[hash("a"), hash("b"), hash("c")]]);
      await owner.query(`delete from users where id = $1`, [outsider[0].id]);
    }
  });

  it("leaves rows belonging to nobody it was asked about", async () => {
    await owner.query(`insert into users (email) values ($1)`, ["unrelated@example.com"]);
    try {
      await expect(sweep()).resolves.toBe(true);

      const { rows } = await owner.query(
        `select count(*)::int as n from users where email = 'unrelated@example.com'`,
      );
      expect(rows[0].n).toBe(1);
    } finally {
      await owner.query(`delete from users where email = 'unrelated@example.com'`);
    }
  });
});

/**
 * THE LIST THE SWEEP DELETES FROM, HELD TO THE CATALOGUE (rule 15) — not to a
 * second list. `SWEPT_TABLES` was a mirror somebody had to remember to extend,
 * and it was forgotten three times: `orders` (#71), the chain tables (PR 7a),
 * and SPEC-0005 W1's `referrals`, which every accepted order writes and which
 * names its order — so `delete from orders` would have failed at the first
 * `pnpm chain`, and the report would have blamed a table it never named.
 *
 * Two properties, each read from the live database:
 *
 *   EVERY TENANT'S TABLE IS SWEPT: every `public` table with a `tenant_id`
 *   column is on the list — except `memberships`, which the sweep deletes by
 *   USER after the list, because whether a tenant goes depends on who else
 *   still belongs to it.
 *   CHILDREN FIRST: for every foreign key between two listed tables, the table
 *   that holds the key comes before the table it names — the order a delete
 *   can actually run in.
 */
describe("SWEPT_TABLES — held to the catalogue", () => {
  let owner;
  beforeAll(() => {
    owner = ownerPool();
  });
  afterAll(async () => {
    await owner.end();
  });

  it("names every table with a tenant_id — memberships aside, which the sweep deletes by user", async () => {
    const { rows } = await owner.query(
      `select c.relname as name
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
          and a.attname = 'tenant_id' and not a.attisdropped
        order by 1`,
    );
    const tenants = rows.map((r) => r.name).filter((name) => name !== "memberships");
    expect(tenants.length, "a catalogue that answers nothing agrees with everything").toBeGreaterThan(20);
    expect(tenants.filter((name) => !SWEPT_TABLES.includes(name)), "tenant tables the sweep never deletes from").toEqual([]);
    expect(SWEPT_TABLES.filter((name) => !tenants.includes(name)), "listed names that are no tenant table").toEqual([]);
  });

  it("deletes children before the tables they name — every foreign key between two listed tables", async () => {
    const { rows } = await owner.query(
      `select con.conname as fk, child.relname as child, parent.relname as parent
         from pg_constraint con
         join pg_class child on child.oid = con.conrelid
         join pg_class parent on parent.oid = con.confrelid
         join pg_namespace n on n.oid = child.relnamespace
        where con.contype = 'f' and n.nspname = 'public'
        order by 1`,
    );
    const between = rows.filter((r) => r.child !== r.parent && SWEPT_TABLES.includes(r.child) && SWEPT_TABLES.includes(r.parent));
    expect(between.length, "a catalogue that answers nothing agrees with everything").toBeGreaterThan(20);
    expect(
      between
        .filter((r) => SWEPT_TABLES.indexOf(r.child) > SWEPT_TABLES.indexOf(r.parent))
        .map((r) => `${r.fk}: ${r.child} is deleted after ${r.parent}`),
    ).toEqual([]);
  });
});
