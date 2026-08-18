import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { sweepFixtures } from "../sweep-fixtures.mjs";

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
    // `select tenant_id from memberships` capture cannot see it. Provisioning
    // creates the tenant and its membership in ONE transaction
    // (`provisionTenantForUser` → `withTenant(tenantId, tx => …)`), so this
    // state should be unreachable in practice — which is exactly why it is
    // asserted rather than assumed.
    await owner.query(
      `insert into tenants (name, slug) values ($1, $1)`,
      [`${PREFIX}-orphan`],
    );

    await expect(sweep()).resolves.toBe(false);
    expect(process.exitCode).toBe(1);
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
