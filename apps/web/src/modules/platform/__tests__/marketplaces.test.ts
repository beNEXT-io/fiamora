import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  InvalidRequestError,
  SlugTakenError,
  createMarketplace,
  getPublicMarketplace,
  listMarketplaces,
} from "../index";
import { ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0001 step 6 — A7, A9, A10 and the MarketplaceCreated half of A11.
 *
 * Real Postgres as `fiamora_app` throughout. The interesting behaviour here is
 * defined by the database — a globally unique index enforced beneath row-level
 * security — and is invisible to a mock.
 */

const TENANT_ONE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TENANT_TWO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
/** A member of both tenants, so one actor can drive the cross-tenant cases. */
const ACTOR = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
/** A real user with no membership anywhere. */
const OUTSIDER = "ffffffff-ffff-4fff-8fff-ffffffffffff";

function request(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT_ONE,
    actorUserId: ACTOR,
    name: "mkt-example",
    slug: "mkt-example",
    logoUrl: "https://cdn.example.com/logo.svg",
    primaryColor: "#1a2b3c",
    ...overrides,
  };
}

describe("marketplaces", () => {
  let owner: Pool;

  beforeAll(() => {
    owner = ownerPool();
  });

  /**
   * Teardown runs as the OWNER, which is a superuser and therefore bypasses
   * both RLS and the append-only grant. That is the only reason it can delete
   * from `events`, and it is fixture teardown rather than a correction — iron
   * rule #3 is about the application, which holds no such privilege (proved in
   * security-substrate.test.ts).
   */
  async function reset() {
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, [
      [TENANT_ONE, TENANT_TWO],
    ]);
    await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, [
      [TENANT_ONE, TENANT_TWO],
    ]);
    await owner.query(`delete from memberships where user_id = any($1::uuid[])`, [
      [ACTOR, OUTSIDER],
    ]);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [[TENANT_ONE, TENANT_TWO]]);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[ACTOR, OUTSIDER]]);
  }

  beforeEach(async () => {
    // Seeding as the owner is what lets the assertions below be about what the
    // *app role* can see.
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'mkt-one','mkt-tenant-one'), ($2,'mkt-two','mkt-tenant-two')`,
      [TENANT_ONE, TENANT_TWO],
    );
    await owner.query(
      `insert into users (id, email) values ($1,'mkt-actor@example.com'), ($2,'mkt-outsider@example.com')`,
      [ACTOR, OUTSIDER],
    );
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$3,'owner')`,
      [TENANT_ONE, TENANT_TWO, ACTOR],
    );
  });

  afterEach(reset);

  afterAll(async () => {
    await owner.end();
  });

  describe("A7 — created, and scoped to its tenant", () => {
    it("persists the marketplace with its branding", async () => {
      const { marketplaceId, created } = await createMarketplace(request());
      expect(created).toBe(true);

      const { rows } = await owner.query(
        `select tenant_id, name, slug, branding from marketplaces where id = $1`,
        [marketplaceId],
      );
      expect(rows[0]).toMatchObject({
        tenant_id: TENANT_ONE,
        slug: "mkt-example",
        branding: { logoUrl: "https://cdn.example.com/logo.svg", primaryColor: "#1a2b3c" },
      });
    });

    it("lists it for its own tenant only", async () => {
      await createMarketplace(request());
      await createMarketplace(request({ tenantId: TENANT_TWO, slug: "mkt-other" }));

      const mine = await listMarketplaces(TENANT_ONE);
      expect(mine.map((m) => m.slug)).toEqual(["mkt-example"]);

      const theirs = await listMarketplaces(TENANT_TWO);
      expect(theirs.map((m) => m.slug)).toEqual(["mkt-other"]);
    });

    it("reads branding back through the summary", async () => {
      await createMarketplace(request());
      const [only] = await listMarketplaces(TENANT_ONE);
      expect(only).toMatchObject({
        logoUrl: "https://cdn.example.com/logo.svg",
        primaryColor: "#1a2b3c",
      });
    });

    it("reads a row with no branding as nulls rather than throwing", async () => {
      // Rows predating this feature exist — the fixtures in db/__tests__ create
      // them — so the summary must tolerate an empty branding object.
      await owner.query(
        `insert into marketplaces (tenant_id, name, slug) values ($1,'legacy','mkt-legacy')`,
        [TENANT_ONE],
      );
      const [only] = await listMarketplaces(TENANT_ONE);
      expect(only).toMatchObject({ slug: "mkt-legacy", logoUrl: null, primaryColor: null });
    });
  });

  describe("A9 — a slug another tenant holds", () => {
    it("throws SlugTakenError, not a database error", async () => {
      await createMarketplace(request());

      await expect(
        createMarketplace(request({ tenantId: TENANT_TWO, name: "mkt-clash" })),
      ).rejects.toBeInstanceOf(SlugTakenError);
    });

    it("leaks nothing from Postgres in the message", async () => {
      await createMarketplace(request());

      // The whole point of A9: no constraint name, no "duplicate key value",
      // no table name reaching a user-facing surface.
      const error = await createMarketplace(request({ tenantId: TENANT_TWO })).catch((e) => e);
      expect(error).toBeInstanceOf(SlugTakenError);
      expect(error.message).not.toMatch(/duplicate key|constraint|marketplaces_slug_unique|23505/i);
      expect(error.message).toContain("mkt-example");
    });

    it("writes nothing for the refused attempt", async () => {
      await createMarketplace(request());
      await createMarketplace(request({ tenantId: TENANT_TWO })).catch(() => undefined);

      const { rows } = await owner.query(
        `select count(*)::int as n from marketplaces where slug = 'mkt-example'`,
      );
      expect(rows[0].n).toBe(1);

      const events = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1`,
        [TENANT_TWO],
      );
      expect(events.rows[0].n).toBe(0);
    });

    it("cannot be pre-empted by a lookup — the clashing row is invisible", async () => {
      // Documents WHY the constraint is the signal: tenant two cannot see the
      // row it is about to collide with, so a pre-flight check would report the
      // slug as free.
      await createMarketplace(request());
      const visible = await listMarketplaces(TENANT_TWO);
      expect(visible).toEqual([]);
    });
  });

  describe("A9 (own slug) — idempotent, so a crashed attempt can repair itself", () => {
    it("returns the existing marketplace rather than a second one", async () => {
      const first = await createMarketplace(request());
      const second = await createMarketplace(request({ name: "mkt-example-again" }));

      expect(second.created).toBe(false);
      expect(second.marketplaceId).toBe(first.marketplaceId);

      const { rows } = await owner.query(
        `select count(*)::int as n from marketplaces where tenant_id = $1`,
        [TENANT_ONE],
      );
      expect(rows[0].n).toBe(1);
    });

    it("REPAIRS a missing MarketplaceCreated event", async () => {
      // The reason recordEvent is called unconditionally. It commits in its own
      // transaction, so a crash between the two leaves a marketplace with no
      // creation record — permanently, in an append-only table, unless the next
      // attempt can reach the event again.
      const { marketplaceId } = await createMarketplace(request());
      const removed = await owner.query(`delete from events where tenant_id = $1`, [TENANT_ONE]);
      // Without this the test passes vacuously the day the owner role stops
      // being a superuser: `events` is FORCE RLS, the delete would silently
      // affect zero rows, and the surviving event would be reported as a repair.
      expect(removed.rowCount).toBe(1);

      const repeat = await createMarketplace(request());
      expect(repeat.marketplaceId).toBe(marketplaceId);

      const { rows } = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1 and type = 'MarketplaceCreated'`,
        [TENANT_ONE],
      );
      expect(rows[0].n).toBe(1);
    });
  });

  describe("A10 — slug and branding validation", () => {
    const rejected: Array<[string, unknown]> = [
      ["uppercase", "Mkt-Example"],
      ["spaces", "mkt example"],
      ["symbols", "mkt_example!"],
      ["leading hyphen", "-mkt"],
      ["trailing hyphen", "mkt-"],
      ["empty", ""],
      ["too long", "m".repeat(64)],
      ["a path", "mkt/example"],
      ["not a string", 42],
    ];

    it.each(rejected)("rejects a slug with %s", async (_label, slug) => {
      await expect(createMarketplace(request({ slug }))).rejects.toBeInstanceOf(
        InvalidRequestError,
      );
    });

    it("rejects a slug before touching the database", async () => {
      await createMarketplace(request({ slug: "mkt-taken" }));
      // An invalid slug must fail validation, not collide — proving the guard
      // runs at the boundary rather than at the constraint.
      await expect(createMarketplace(request({ slug: "MKT-TAKEN" }))).rejects.toBeInstanceOf(
        InvalidRequestError,
      );
    });

    const badBranding: Array<[string, Record<string, unknown>]> = [
      ["an http logo", { logoUrl: "http://cdn.example.com/logo.svg" }],
      ["a javascript: logo", { logoUrl: "javascript:alert(1)" }],
      ["a data: logo", { logoUrl: "data:image/svg+xml,<svg/>" }],
      ["a colour with no hash", { primaryColor: "1a2b3c" }],
      ["a three-digit colour", { primaryColor: "#abc" }],
      ["a colour carrying CSS", { primaryColor: "#000;background:url(x)" }],
      ["a named colour", { primaryColor: "red" }],
    ];

    it.each(badBranding)("rejects %s", async (_label, overrides) => {
      await expect(createMarketplace(request(overrides))).rejects.toBeInstanceOf(
        InvalidRequestError,
      );
    });

    it("rejects a forged tenant id shape at the boundary", async () => {
      await expect(createMarketplace(request({ tenantId: "not-a-uuid" }))).rejects.toBeInstanceOf(
        InvalidRequestError,
      );
    });
  });

  describe("the actor must belong to the tenant", () => {
    it("refuses a well-formed tenant id the actor is not a member of", async () => {
      // The shape check above is not enough: a valid UUID belonging to someone
      // else's tenant is exactly what an RPC caller would send once `platform`
      // is a service, and `actorUserId` is written into the audit trail.
      await expect(
        createMarketplace(request({ actorUserId: OUTSIDER })),
      ).rejects.toBeInstanceOf(InvalidRequestError);

      const { rows } = await owner.query(
        `select count(*)::int as n from marketplaces where tenant_id = $1`,
        [TENANT_ONE],
      );
      expect(rows[0].n).toBe(0);
    });

    it("writes no event for a refused actor", async () => {
      await createMarketplace(request({ actorUserId: OUTSIDER })).catch(() => undefined);
      const { rows } = await owner.query(`select count(*)::int as n from events where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(rows[0].n).toBe(0);
    });
  });

  describe("stored branding is re-validated on read", () => {
    // `branding` is free-form jsonb and the column can be written by anything
    // with INSERT — a fixture, an import, a migration. Once /m/[slug] is public
    // these values land in an <img src> and a style attribute, so the read path
    // must not trust them.
    const hostile: Array<[string, unknown]> = [
      ["a javascript: logo", { logoUrl: "javascript:alert(1)", primaryColor: "#0b6e4f" }],
      ["a data: logo", { logoUrl: "data:image/svg+xml,<svg onload=alert(1)>" }],
      ["an http logo", { logoUrl: "http://cdn.example.com/a.svg" }],
      ["a colour carrying CSS", { primaryColor: "#000;background:url(https://evil.example)" }],
      ["a non-string colour", { primaryColor: 42 }],
      ["branding that is not an object", null],
    ];

    it.each(hostile)("nulls %s", async (_label, branding) => {
      await owner.query(
        `insert into marketplaces (tenant_id, name, slug, branding) values ($1,'hostile','mkt-hostile',$2)`,
        [TENANT_ONE, JSON.stringify(branding)],
      );

      const [only] = await listMarketplaces(TENANT_ONE);
      expect(only).toBeDefined();
      expect(only!.logoUrl === null || only!.logoUrl.startsWith("https://")).toBe(true);
      expect(only!.primaryColor === null || /^#[0-9a-f]{6}$/i.test(only!.primaryColor)).toBe(true);
    });

    it("keeps a good field when the other is hostile", async () => {
      await owner.query(
        `insert into marketplaces (tenant_id, name, slug, branding) values ($1,'mixed','mkt-mixed',$2)`,
        [TENANT_ONE, JSON.stringify({ logoUrl: "javascript:alert(1)", primaryColor: "#0b6e4f" })],
      );

      const [only] = await listMarketplaces(TENANT_ONE);
      expect(only).toMatchObject({ logoUrl: null, primaryColor: "#0b6e4f" });
    });
  });

  describe("A8 — the public read", () => {
    it("returns a marketplace by slug with no tenant context anywhere", async () => {
      await createMarketplace(request());

      const found = await getPublicMarketplace("mkt-example");
      expect(found).toEqual({
        name: "mkt-example",
        slug: "mkt-example",
        logoUrl: "https://cdn.example.com/logo.svg",
        primaryColor: "#1a2b3c",
      });
    });

    it("returns presentation fields only — no id, no tenant id", async () => {
      // A public page is the wrong place to publish internal identifiers, and
      // the tenant id in particular is the key the whole isolation model turns
      // on. toEqual above already pins the shape; this states the intent.
      await createMarketplace(request());
      const found = await getPublicMarketplace("mkt-example");
      expect(Object.keys(found ?? {}).sort()).toEqual(["logoUrl", "name", "primaryColor", "slug"]);
    });

    it("returns null for an unknown slug", async () => {
      expect(await getPublicMarketplace("mkt-nothing-here")).toBeNull();
    });

    it("reads a DIFFERENT tenant's marketplace, which is the whole point", async () => {
      // Without this the block would pass against an implementation that used
      // withTenant and happened to be called with the right tenant. An
      // anonymous visitor has no tenant, so the only honest test is to read a
      // slug belonging to a tenant the caller has no relationship with.
      await createMarketplace(request({ slug: "mkt-one-owned" }));
      await createMarketplace(
        request({ tenantId: TENANT_TWO, slug: "mkt-two-owned", name: "Second tenant" }),
      );

      expect(await getPublicMarketplace("mkt-two-owned")).toMatchObject({
        name: "Second tenant",
        slug: "mkt-two-owned",
      });
      expect(await getPublicMarketplace("mkt-one-owned")).toMatchObject({ slug: "mkt-one-owned" });
    });

    it.each([
      ["uppercase", "MKT-Example"],
      ["a path traversal", "../../etc/passwd"],
      ["a quote", "mkt'; drop table marketplaces; --"],
      ["empty", ""],
      ["over-long", "m".repeat(200)],
      ["not a string", 42],
      ["null", null],
    ])("returns null rather than throwing for %s", async (_label, slug) => {
      expect(await getPublicMarketplace(slug)).toBeNull();
    });

    it("survives the quoted slug without damage", async () => {
      // The value is bound, never interpolated — but the table should still be
      // standing afterwards, and that is worth asserting rather than assuming.
      await createMarketplace(request());
      await getPublicMarketplace("mkt'; drop table marketplaces; --");
      const { rows } = await owner.query(
        `select count(*)::int as n from marketplaces where tenant_id = $1`,
        [TENANT_ONE],
      );
      expect(rows[0].n).toBe(1);
    });

    it("nulls hostile stored branding on the public path too", async () => {
      await owner.query(
        `insert into marketplaces (tenant_id, name, slug, branding) values ($1,'Hostile','mkt-hostile',$2)`,
        [TENANT_ONE, JSON.stringify({ logoUrl: "javascript:alert(1)", primaryColor: "red" })],
      );

      const found = await getPublicMarketplace("mkt-hostile");
      expect(found).toMatchObject({ logoUrl: null, primaryColor: null });
    });
  });

  describe("A11 — MarketplaceCreated", () => {
    it("appends exactly one event, carrying the actor", async () => {
      const { marketplaceId } = await createMarketplace(request());

      const { rows } = await owner.query(
        `select type, stream, payload, actor_user_id, reference
           from events where tenant_id = $1`,
        [TENANT_ONE],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        type: "MarketplaceCreated",
        stream: `marketplace:${marketplaceId}`,
        payload: { name: "mkt-example", slug: "mkt-example" },
        actor_user_id: ACTOR,
        reference: `marketplace.created:${marketplaceId}`,
      });
    });

    it("records the PERSISTED name, not a later submission's", async () => {
      // The repair path can be reached by a retry that carries different form
      // values. An audit record describing a name the row never had would be
      // worse than the missing event it replaced.
      const { marketplaceId } = await createMarketplace(request({ name: "Original name" }));
      await owner.query(`delete from events where tenant_id = $1`, [TENANT_ONE]);

      await createMarketplace(request({ name: "Different name" }));

      const { rows } = await owner.query(`select payload from events where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(rows[0].payload).toMatchObject({ marketplaceId, name: "Original name" });
    });

    it("de-duplicates rather than appending twice", async () => {
      await createMarketplace(request());
      await createMarketplace(request());
      await createMarketplace(request());

      const { rows } = await owner.query(
        `select count(*)::int as n from events where tenant_id = $1`,
        [TENANT_ONE],
      );
      expect(rows[0].n).toBe(1);
    });
  });
});
