import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { InvalidPublicSlugError, TenantAlreadyMadeError, type TenantDoor, db, withPublicSlug, withTenant, withTenantMade } from "../index";
import { InvalidTenantIdError, assertTenantId, isTenantId } from "../tenant-id";
import { TENANT_A, TENANT_B, cleanup, ownerPool, seedTwoTenants } from "./helpers";

/**
 * SPEC-0001 A4 — `withTenant` binds and validates.
 *
 * The previous implementation interpolated the id into the SQL string after
 * stripping single quotes. Stripping one metacharacter is blocklisting: it
 * leaves every other escape untried, on the single code path that every
 * tenant-scoped query in the system goes through (iron rule #2).
 */
describe("tenant id validation", () => {
  it("accepts a well-formed UUID", () => {
    expect(isTenantId(TENANT_A)).toBe(true);
    expect(assertTenantId(TENANT_A)).toBe(TENANT_A);
  });

  it.each([
    ["injection, quote-escaped", "x'; drop table tenants; --"],
    ["injection, quotes stripped by the old guard", "'' or 1=1 --"],
    ["set_config breakout", "a', true); drop table tenants; select set_config('x"],
    ["empty string", ""],
    ["not a uuid", "not-a-uuid"],
    ["uuid with trailing sql", `${TENANT_A}'; drop table tenants; --`],
    ["whitespace-padded uuid", ` ${TENANT_A} `],
  ])("rejects %s", (_label, value) => {
    expect(isTenantId(value)).toBe(false);
    expect(() => assertTenantId(value)).toThrow(InvalidTenantIdError);
  });

  it.each([[null], [undefined], [42], [{}], [[]]])("rejects non-string %s", (value) => {
    expect(() => assertTenantId(value)).toThrow(InvalidTenantIdError);
  });

  it("does not echo the rejected value into the error message", () => {
    // The message reaches logs, and in the paths that matter the value is
    // attacker-controlled.
    const secret = "'; drop table tenants; --";
    try {
      assertTenantId(secret);
      expect.unreachable("should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
  });
});

describe("withTenant", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
  });

  afterAll(async () => {
    await cleanup(owner);
    await owner.end();
  });

  it("A4: rejects a bad tenant id before opening a transaction", async () => {
    // Asserting "before any DB round-trip" concretely: the transaction is never
    // opened, so the driver never sees the value at all.
    const transaction = vi.spyOn(db, "transaction");
    try {
      await expect(withTenant("not-a-uuid", async () => "unreachable")).rejects.toThrow(
        InvalidTenantIdError,
      );
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }
  });

  it("binds the tenant id so RLS scopes the query to that tenant", async () => {
    const slugs = await withTenant(TENANT_B, async (tx) => {
      const result = await tx.execute(`select slug from marketplaces`);
      return (result.rows as { slug: string }[]).map((r) => r.slug);
    });

    expect(slugs).toEqual(["rls-b-market"]);
  });

  it("sees no rows for a tenant that owns none, rather than erroring", async () => {
    const unusedButValid = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const rows = await withTenant(unusedButValid, async (tx) => {
      const result = await tx.execute(`select slug from marketplaces`);
      return result.rows;
    });

    expect(rows).toHaveLength(0);
  });

  it("does not leak tenant context to the next use of a pooled connection", async () => {
    // set_config(..., true) is transaction-local. If it were not, a later
    // checkout of the same pooled connection would inherit the previous
    // tenant's context — a cross-tenant read with no attacker involved.
    await withTenant(TENANT_A, async (tx) => {
      await tx.execute(`select 1`);
    });

    const leaked = await db.execute(
      `select coalesce(nullif(current_setting('app.tenant_id', true), ''), 'unset') as ctx`,
    );
    const [row] = leaked.rows as { ctx: string }[];
    expect(row?.ctx).toBe("unset");
  });

  describe("withPublicSlug (migration 0005)", () => {
    // The guard is unreachable from `getPublicMarketplace`, which validates the
    // slug against the domain pattern first. It is tested directly because it
    // is the contract for the next caller, and an untested guard is a comment.
    it.each([
      ["an empty string", ""],
      ["an over-long value", "m".repeat(65)],
      ["a non-string", 42 as unknown as string],
      ["null", null as unknown as string],
    ])("rejects %s before opening a transaction", async (_label, slug) => {
      const transaction = vi.spyOn(db, "transaction");
      try {
        await expect(withPublicSlug(slug, async () => "unreachable")).rejects.toBeInstanceOf(
          InvalidPublicSlugError,
        );
        expect(transaction).not.toHaveBeenCalled();
      } finally {
        transaction.mockRestore();
      }
    });

    it("does not echo the rejected value", async () => {
      const secret = "x".repeat(100);
      const error = await withPublicSlug(secret, async () => null).catch((e) => e);
      expect(error.message).not.toContain(secret);
    });

    it("does not leak public-slug context to the next pooled checkout", async () => {
      await withPublicSlug("rls-a-market", async (tx) => {
        await tx.execute(`select 1`);
      });

      const leaked = await db.execute(
        `select coalesce(nullif(current_setting('app.public_slug', true), ''), 'unset') as ctx`,
      );
      const [row] = leaked.rows as { ctx: string }[];
      expect(row?.ctx).toBe("unset");
    });
  });
});

/**
 * SPEC-0005 R1c (0066) — `withTenantMade` binds the new operator's tenant AND
 * opens one door: the seat's `app.user_id`, or the invitation's id and token
 * hash. Every value validated before a transaction opens (A4), and nothing
 * outlives the transaction on a pooled connection. What the doors ADMIT is the
 * database's, proved in `security-substrate.test.ts`; this is what they SET.
 */
describe("withTenantMade (0066)", () => {
  const TENANT = "0066a000-0000-4000-8000-000000000001";
  const USER = "0066a000-0000-4000-8000-000000000002";
  const INVITATION = "0066a000-0000-4000-8000-000000000003";
  const HASH = "e".repeat(64);
  const SETTINGS = `select coalesce(nullif(current_setting('app.tenant_id', true), ''), 'unset') as tenant,
                           coalesce(nullif(current_setting('app.user_id', true), ''), 'unset') as "user",
                           coalesce(nullif(current_setting('app.operator_invitation', true), ''), 'unset') as invitation,
                           coalesce(nullif(current_setting('app.invitation_token_hash', true), ''), 'unset') as hash`;

  it("the seat door: the tenant and the person — and no invitation", async () => {
    const seen = await withTenantMade(TENANT, { by: "seat", userId: USER }, async (tx) => (await tx.execute(SETTINGS)).rows[0]);
    expect(seen).toEqual({ tenant: TENANT, user: USER, invitation: "unset", hash: "unset" });
  });

  it("the invitation door: the tenant, the invitation's id and its token's hash — and no person", async () => {
    const seen = await withTenantMade(TENANT, { by: "invitation", invitationId: INVITATION, tokenHash: HASH }, async (tx) => (await tx.execute(SETTINGS)).rows[0]);
    expect(seen).toEqual({ tenant: TENANT, user: "unset", invitation: INVITATION, hash: HASH });
  });

  it("nothing outlives the transaction on the next pooled checkout — either door", async () => {
    await withTenantMade(TENANT, { by: "seat", userId: USER }, async (tx) => tx.execute(`select 1`));
    await withTenantMade(TENANT, { by: "invitation", invitationId: INVITATION, tokenHash: HASH }, async (tx) => tx.execute(`select 1`));
    const after = await db.execute(SETTINGS);
    expect(after.rows[0]).toEqual({ tenant: "unset", user: "unset", invitation: "unset", hash: "unset" });
  });

  it("A TENANT MADE, NEVER ONE ENTERED (the review pass; P-4): an id that names a tenant already is refused inside the transaction, through either door — the body never runs", async () => {
    const EXISTING = "0066a000-0000-4000-8000-000000000004";
    const owner = ownerPool();
    try {
      await owner.query(`insert into tenants (id, name, slug) values ($1, 'R1c Made Already Ltd', 'r1c-made-already')`, [EXISTING]);
      const body = vi.fn(async () => "entered");
      await expect(withTenantMade(EXISTING, { by: "seat", userId: USER }, body)).rejects.toBeInstanceOf(TenantAlreadyMadeError);
      await expect(withTenantMade(EXISTING, { by: "invitation", invitationId: INVITATION, tokenHash: HASH }, body)).rejects.toBeInstanceOf(TenantAlreadyMadeError);
      expect(body).not.toHaveBeenCalled();
    } finally {
      await owner.query(`delete from tenants where id = $1`, [EXISTING]);
      await owner.end();
    }
  });

  it.each([
    ["a tenant id that is not a uuid", "not-a-uuid", { by: "seat", userId: USER }],
    ["a person who is not a uuid", TENANT, { by: "seat", userId: "x'; drop table tenants; --" }],
    ["an invitation id that is not a uuid", TENANT, { by: "invitation", invitationId: "nope", tokenHash: HASH }],
    ["a token hash that is not SHA-256 hex", TENANT, { by: "invitation", invitationId: INVITATION, tokenHash: "E".repeat(64) }],
    ["a door the type does not name", TENANT, { by: "back", userId: USER }],
  ] as const)("refuses %s before opening a transaction", async (_label, tenantId, door) => {
    const transaction = vi.spyOn(db, "transaction");
    try {
      await expect(withTenantMade(tenantId, door as unknown as TenantDoor, async () => "unreachable")).rejects.toThrow();
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }
  });
});
