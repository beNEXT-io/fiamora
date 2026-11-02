import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  DeskRefusal,
  InvalidRequestError,
  getOrCreateUserFromOidc,
  listStanding,
  provisionTenantForUser,
  recordTenantCreated,
  resolveDesk,
} from "../index";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0001 step 5 — A1, A2, A3, A17 and the TenantCreated half of A11.
 *
 * Real Postgres throughout: provisioning is defined by database behaviour —
 * the RLS bootstrap, the unique email, the membership lookup — and none of it
 * means anything against a mock.
 */

const IDENTITY = {
  subject: "stub-subject-1",
  email: "founder@example.com",
  emailVerified: true,
  issuer: "urn:fiamora:stub",
};

describe("tenant provisioning", () => {
  let owner: Pool;

  beforeAll(() => {
    owner = ownerPool();
  });

  afterEach(async () => {
    // Owner connection bypasses RLS, which is what makes it usable for
    // teardown across tenants. Never for assertions about isolation.
    await owner.query(`delete from events where payload->>'name' like 'prov-%'`);
    await owner.query(
      `delete from memberships where user_id in (select id from users where email like 'prov-%')`,
    );
    await owner.query(
      `delete from tenants where id in (
         select tenant_id from memberships m
          join users u on u.id = m.user_id where u.email like 'prov-%')`,
    );
    await owner.query(`delete from users where email like 'prov-%'`);
    await owner.query(`delete from tenants where name like 'prov-%'`);
  });

  afterAll(async () => {
    await owner.end();
  });

  function identity(local: string) {
    return { ...IDENTITY, email: `${local}@example.com`, subject: `subject-${local}` };
  }

  describe("A1 — users", () => {
    it("creates exactly one user on first sign-in", async () => {
      const first = await getOrCreateUserFromOidc(identity("prov-a1"));
      expect(first.created).toBe(true);

      const { rows } = await owner.query(`select count(*)::int as n from users where email = $1`, [
        "prov-a1@example.com",
      ]);
      expect(rows[0].n).toBe(1);
    });

    it("is idempotent — a repeat sign-in reuses the same user", async () => {
      const first = await getOrCreateUserFromOidc(identity("prov-a1b"));
      const second = await getOrCreateUserFromOidc(identity("prov-a1b"));

      expect(second.created).toBe(false);
      expect(second.userId).toBe(first.userId);

      const { rows } = await owner.query(`select count(*)::int as n from users where email = $1`, [
        "prov-a1b@example.com",
      ]);
      expect(rows[0].n).toBe(1);
    });

    it("records the IdP subject and issuer without keying on them", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a1c"));
      const { rows } = await owner.query(
        `select oidc_subject, oidc_issuer from users where id = $1`,
        [userId],
      );
      expect(rows[0]).toMatchObject({
        oidc_subject: "subject-prov-a1c",
        oidc_issuer: "urn:fiamora:stub",
      });
    });

    it("treats email case-insensitively", async () => {
      const lower = await getOrCreateUserFromOidc(identity("prov-a1d"));
      const upper = await getOrCreateUserFromOidc({
        ...identity("prov-a1d"),
        email: "PROV-A1D@example.com",
      });
      expect(upper.userId).toBe(lower.userId);
    });

    it("rejects a malformed identity at the boundary", async () => {
      await expect(getOrCreateUserFromOidc({ subject: "s", email: "nope", issuer: "i" })).rejects.toThrow(
        InvalidRequestError,
      );
    });
  });

  describe("A2 — tenant and owner membership", () => {
    it("provisions exactly one tenant and one owner membership", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a2"));
      const result = await provisionTenantForUser({
        userId,
        email: "prov-a2@example.com",
      });

      expect(result.created).toBe(true);

      const counts = await owner.query(
        `select
           (select count(*)::int from tenants where id = $1) as tenants,
           (select count(*)::int from memberships where tenant_id = $1 and user_id = $2 and role = 'owner') as memberships`,
        [result.tenantId, userId],
      );
      expect(counts.rows[0]).toEqual({ tenants: 1, memberships: 1 });
    });

    it("is idempotent — a repeat sign-in creates neither a second tenant nor membership", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a2b"));
      const first = await provisionTenantForUser({ userId, email: "prov-a2b@example.com" });
      const second = await provisionTenantForUser({ userId, email: "prov-a2b@example.com" });

      expect(second.created).toBe(false);
      expect(second.tenantId).toBe(first.tenantId);

      const counts = await owner.query(
        `select
           (select count(*)::int from memberships where user_id = $1) as memberships,
           (select count(*)::int from tenants where id = $2) as tenants`,
        [userId, first.tenantId],
      );
      expect(counts.rows[0]).toEqual({ memberships: 1, tenants: 1 });
    });

    it("bootstraps under RLS without ever touching the admin connection (A17)", async () => {
      // The insert that establishes a tenant is itself policy-checked, since
      // the policy is FOR ALL with a WITH CHECK. This passing at all is the
      // proof that the generate-id-then-set-context pattern works as the
      // least-privilege role.
      const app = appPool();
      try {
        const { rows } = await app.query(
          `select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user`,
        );
        expect(rows[0].current_user).toBe("fiamora_app");
        expect(rows[0].rolsuper).toBe(false);
        expect(rows[0].rolbypassrls).toBe(false);
      } finally {
        await app.end();
      }

      const { userId } = await getOrCreateUserFromOidc(identity("prov-a17"));
      await expect(
        provisionTenantForUser({ userId, email: "prov-a17@example.com" }),
      ).resolves.toMatchObject({ created: true });
    });

    it("gives each tenant a distinct slug even for identical local-parts", async () => {
      const a = await getOrCreateUserFromOidc(identity("prov-dup"));
      // A DIFFERENT subject, because these are two people. The fixture used to
      // reuse `prov-dup`'s subject for both, which SPEC-0003 B1's partial unique
      // now makes unrepresentable — two humans cannot share one IdP identity.
      // The test is about slug uniqueness for identical local-parts, and that is
      // unaffected.
      const b = await getOrCreateUserFromOidc({
        ...identity("prov-dup-other"),
        email: "prov-dup@other.example.com",
      });

      const first = await provisionTenantForUser({ userId: a.userId, email: "prov-dup@a.com" });
      const second = await provisionTenantForUser({ userId: b.userId, email: "prov-dup@b.com" });

      const { rows } = await owner.query(`select slug from tenants where id = any($1::uuid[])`, [
        [first.tenantId, second.tenantId],
      ]);
      const slugs = rows.map((r) => r.slug);
      expect(new Set(slugs).size).toBe(2);
    });
  });

  describe("A3 — tenant context comes from membership, proven at the slug (desk chore 1: through resolveDesk)", () => {
    // A3's property, asked of the one way a desk binds its tenant now: the
    // legacy resolver it was first asked of is gone with the pages it served.
    async function slugOf(tenantId: string): Promise<string> {
      const { rows } = await owner.query(`select slug from tenants where id = $1`, [tenantId]);
      return (rows[0] as { slug: string }).slug;
    }

    it("resolves the provisioned owner at their own operator's slug", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a3"));
      const { tenantId } = await provisionTenantForUser({
        userId,
        email: "prov-a3@example.com",
      });

      const desk = await resolveDesk(userId, await slugOf(tenantId));
      expect(desk.tenantId).toBe(tenantId);
      expect(desk.membership).toBe("owner");
    });

    it("has no parameter through which a tenant id could be forged — another person's slug, or a tenant id where the user id goes, is the one refusal", async () => {
      // The slug is the request's to name and never the tenant's proof: it is
      // compared with the slugs of the person's own standing. Passing another
      // tenant's id where the user id goes resolves to nothing rather than to
      // that tenant.
      const victim = await getOrCreateUserFromOidc(identity("prov-a3-victim"));
      const attacker = await getOrCreateUserFromOidc(identity("prov-a3-attacker"));
      const victimTenant = await provisionTenantForUser({
        userId: victim.userId,
        email: "prov-a3-victim@example.com",
      });
      const attackerTenant = await provisionTenantForUser({
        userId: attacker.userId,
        email: "prov-a3-attacker@example.com",
      });
      const victimSlug = await slugOf(victimTenant.tenantId);

      await expect(resolveDesk(attacker.userId, victimSlug)).rejects.toBeInstanceOf(DeskRefusal);
      await expect(resolveDesk(victimTenant.tenantId, victimSlug)).rejects.toBeInstanceOf(DeskRefusal);

      const own = await resolveDesk(attacker.userId, await slugOf(attackerTenant.tenantId));
      expect(own.tenantId).not.toBe(victimTenant.tenantId);
    });

    it("gives a user with no membership no standing at all", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a3-none"));
      expect(await listStanding(userId)).toEqual({ operators: [], venues: [], platform: false });
    });
  });

  describe("A11 — TenantCreated, and the repair path", () => {
    it("appends exactly one TenantCreated event", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a11"));
      const { tenantId } = await provisionTenantForUser({
        userId,
        email: "prov-a11@example.com",
      });
      await recordTenantCreated({ tenantId, userId, name: "prov-a11" });

      const { rows } = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1 and type = 'TenantCreated'`,
        [tenantId],
      );
      expect(rows[0].n).toBe(1);
    });

    it("de-duplicates on repeat sign-in", async () => {
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a11b"));
      const { tenantId } = await provisionTenantForUser({
        userId,
        email: "prov-a11b@example.com",
      });

      await recordTenantCreated({ tenantId, userId, name: "prov-a11b" });
      await recordTenantCreated({ tenantId, userId, name: "prov-a11b" });
      await recordTenantCreated({ tenantId, userId, name: "prov-a11b" });

      const { rows } = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1 and type = 'TenantCreated'`,
        [tenantId],
      );
      expect(rows[0].n).toBe(1);
    });

    it("the parts a repair would call — provisioning no-ops on a retry, and recordTenantCreated writes a lost event again, once (not the sign-in: R-1)", async () => {
      // WHAT THIS TESTS IS THE PARTS, NOT A SIGN-IN (desk chore 1; the
      // charter's R-1). recordEvent commits separately, so a crash between the
      // two leaves a tenant with no creation record; these two calls, made
      // again, would write it once. But sign-in's fork no longer makes them for
      // this person: holding the membership, they land on its desk, and
      // nothing repairs the event. This test supplies the calls itself, so it
      // stays green while that repair does not run — which is why its name
      // says "the parts". The real fix is the event in the provisioning
      // transaction; its vehicle is R1.
      const { userId } = await getOrCreateUserFromOidc(identity("prov-a11c"));
      const { tenantId } = await provisionTenantForUser({
        userId,
        email: "prov-a11c@example.com",
      });
      await recordTenantCreated({ tenantId, userId, name: "prov-a11c" });

      // Simulate the crash: the tenant committed, the event did not.
      await owner.query(`delete from events where tenant_id = $1`, [tenantId]);

      // The parts again: provisioning no-ops, the event is written again.
      const repeat = await provisionTenantForUser({ userId, email: "prov-a11c@example.com" });
      expect(repeat.created).toBe(false);
      await recordTenantCreated({ tenantId: repeat.tenantId, userId, name: "prov-a11c" });

      const { rows } = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1 and type = 'TenantCreated'`,
        [tenantId],
      );
      expect(rows[0].n).toBe(1);
    });
  });
});
