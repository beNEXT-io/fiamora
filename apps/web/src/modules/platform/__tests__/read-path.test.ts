import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { sql } from "drizzle-orm";
import { TenantContextLeakError, db, withUser } from "@/db";
import { appPool, ownerPool } from "@/db/__tests__/helpers";
import { listEligibleOfferings, listVisibleOfferings } from "../index";

/**
 * SPEC-0003 step 4 — B9, B10, B11 at the database.
 *
 * These assert the SUBSTRATE, not the page. What an investor may see is decided
 * by a policy, and a test that drove the UI would pass just as happily against
 * an application filter with no policy behind it — which is the arrangement
 * ADR-0013 exists to forbid.
 *
 * Every negative seeds its rows as the OWNER first. An empty table proves
 * nothing: a "returns zero" loop over an unpopulated table keeps passing against
 * a policy that has been generalised to everything.
 */

const TENANT_A = "a1110000-1111-4111-8111-111111111111";
const TENANT_B = "b2220000-2222-4222-8222-222222222222";
const OPERATOR = "c3330000-3333-4333-8333-333333333333";
const INVESTOR = "d4440000-4444-4444-8444-444444444444";
const VENUE_A = "e5551000-0000-4000-8000-000000000001";
const VENUE_A2 = "e5552000-0000-4000-8000-000000000002";
const VENUE_B = "e5553000-0000-4000-8000-000000000003";
const ENTITY = "f6660000-6666-4666-8666-666666666666";
const ASSET_LIVE = "07770000-7777-4777-8777-000000000001";
const ASSET_DARK = "07770000-7777-4777-8777-000000000002";
const INVITE_A = "18880000-8888-4888-8888-000000000001";
const INVITE_B = "18880000-8888-4888-8888-000000000002";

describe("the investor read path", () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  /**
   * A connection with NO session context.
   *
   * `reset all` because `set_config(…, false)` is SESSION-scoped and rides a
   * pooled connection into the next test — which is how a suite passes because
   * of the order it ran in rather than because the policies work.
   */
  async function freshClient() {
    const client = await app.connect();
    await client.query("reset all");
    return client;
  }

  async function reset() {
    const tenants = [[TENANT_A, TENANT_B]];
    for (const table of ["events", "verdicts", "kyc_cases", "participations", "invitations",
                         "offerings", "assets", "legal_entities", "rulesets", "marketplaces"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, tenants);
    }
    await owner.query(`delete from memberships where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[OPERATOR, INVESTOR]]);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id,name,slug) values ($1,'A','rp-a'), ($2,'B','rp-b')`,
      [TENANT_A, TENANT_B],
    );
    await owner.query(
      `insert into users (id,email) values ($1,'rp-op@example.invalid'), ($2,'rp-inv@example.invalid')`,
      [OPERATOR, INVESTOR],
    );
    await owner.query(
      `insert into marketplaces (id,tenant_id,name,slug)
       values ($1,$4,'A one','rp-v-a'), ($2,$4,'A two','rp-v-a2'), ($3,$5,'B one','rp-v-b')`,
      [VENUE_A, VENUE_A2, VENUE_B, TENANT_A, TENANT_B],
    );
    await owner.query(
      `insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction)
       values ($1,$2,'Issuer','company','GB')`,
      [ENTITY, TENANT_A],
    );
    await owner.query(
      `insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
       values ($1,$3,$4,'Offered asset','equity_share',1000),
              ($2,$3,$4,'Dark asset','equity_share',1000)`,
      [ASSET_LIVE, ASSET_DARK, TENANT_A, ENTITY],
    );
    await owner.query(
      `insert into rulesets (tenant_id,version,definition)
       values ($1,'rp.1', $2::jsonb), ($1,'rp.strict', $3::jsonb)`,
      [
        TENANT_A,
        JSON.stringify({
          allowedJurisdictions: ["GB"],
          investorCategories: ["professional"],
          minInvestment: { minor: "0", currency: "GBP" },
          maxInvestment: { minor: "100000000", currency: "GBP" },
        }),
        JSON.stringify({
          allowedJurisdictions: ["FR"],
          investorCategories: ["retail"],
          minInvestment: { minor: "0", currency: "GBP" },
          maxInvestment: { minor: "100000000", currency: "GBP" },
        }),
      ],
    );
    // One live, one draft, one paused, one in the tenant's OTHER venue, one in
    // the other tenant — every negative B10 and B11 name, seeded so the
    // assertions are about policy rather than about emptiness.
    await owner.query(
      `insert into offerings (tenant_id,asset_id,marketplace_id,name,status,price_per_token_minor,tokens_offered,ruleset_version)
       values ($1,$2,$3,'Live','live',1250,100,'rp.1'),
              ($1,$2,$3,'Draft','draft',1250,100,null),
              ($1,$2,$3,'Paused','paused',1250,100,'rp.1'),
              ($1,$2,$3,'Strict','live',1250,100,'rp.strict'),
              ($1,$2,$4,'Other venue','live',1250,100,'rp.1'),
              ($1,$2,$3,'Unpinned','live',1250,100,null)`,
      [TENANT_A, ASSET_LIVE, VENUE_A, VENUE_A2],
    );
    await owner.query(
      `insert into invitations (id,tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
       values ($1,$3,$4,'rp-inv@example.invalid',repeat('a',64),now()+interval '1 day',$5),
              ($2,$6,$7,'rp-inv@example.invalid',repeat('b',64),now()+interval '1 day',$5)`,
      [INVITE_A, INVITE_B, TENANT_A, VENUE_A, OPERATOR, TENANT_B, VENUE_B],
    );
  });

  afterEach(reset);
  afterAll(async () => {
    await owner.end();
    await app.end();
  });

  /**
   * A participation at venue A, verified unless told otherwise.
   *
   * THE JURISDICTION TRACKS THE STANDING, and it did not: this helper pinned
   * `'GB'` unconditionally while `verified_at` varied, so the unverified fixture
   * was a participation carrying a country nobody had asserted — snapshotted
   * from nothing. Harmless as a fixture, and wrong as a picture of the system:
   * A8's biconditional now refuses that row, and the refusal is what found this.
   */
  async function participate(verified: boolean, category = "professional") {
    const verifiedAt = verified ? new Date() : null;
    await owner.query(
      `insert into participations (tenant_id,marketplace_id,user_id,invitation_id,verified_at,investor_category,jurisdiction)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [TENANT_A, VENUE_A, INVESTOR, INVITE_A, verifiedAt, category, verified ? "GB" : null],
    );
  }

  /** Rows visible to the investor on one table, as `fiamora_app` under withUser alone. */
  async function asInvestor(sql: string): Promise<number> {
    const client = await freshClient();
    try {
      await client.query(`select set_config('app.user_id', $1, false)`, [INVESTOR]);
      const { rows } = await client.query(sql);
      return rows.length;
    } finally {
      client.release();
    }
  }

  describe("B9: investor reads run under withUser ALONE", () => {
    it("REFUSES to run with tenant context already established", async () => {
      /*
       * Simulated at the ROLE, because that is the only way to produce the
       * condition today — and the fact that it is hard to produce is worth
       * knowing rather than glossing.
       *
       * `withTenant` sets its GUC transaction-locally, so it cannot survive its
       * own transaction; and a nested `db.transaction` takes a DIFFERENT pooled
       * connection, so it does not inherit one either (probed, not assumed).
       * A session default on the role is what a connection arriving with tenant
       * context already set actually looks like.
       */
      await owner.query(`alter role fiamora_app set app.tenant_id = '${TENANT_A}'`);
      try {
        // A fresh pool, so the setting is picked up rather than depending on
        // whether an idle connection predates it.
        const probe = appPool();
        try {
          await expect(
            probe.query(`select 1`).then(() => withUser(INVESTOR, async () => "unreachable")),
          ).rejects.toThrow(TenantContextLeakError);
        } finally {
          await probe.end();
        }
      } finally {
        // Always reset: leaving a tenant default on the app role would make
        // every later test in the suite read as that tenant.
        await owner.query(`alter role fiamora_app reset app.tenant_id`);
        // AND drop every connection opened while it was set. A session default
        // is applied when a connection STARTS, so resetting the role does not
        // disinfect a pooled connection that already picked it up — it would
        // ride into the next test and quietly widen its reads. Found by this
        // test polluting the three that ran after it.
        // DISINFECTED, NOT TERMINATED.
        //
        // A session default is applied when a connection STARTS, so resetting
        // the role does not clean a pooled connection that already picked it up
        // — it rides into the next test and widens its reads. The obvious fix,
        // `pg_terminate_backend`, was tried twice and is wrong both times: it
        // made a concurrency test in another file time out intermittently, and
        // then it failed CI outright, because killing a pooled socket raises an
        // asynchronous `57P01` that surfaces as an unhandled rejection long
        // after this test has passed. Every test still passed; the run still
        // failed.
        //
        // So the GUC is cleared in place instead. The burst is wider than the
        // pool so every connection is handed out and cleaned, and nothing is
        // destroyed, which means nothing can error later.
        await Promise.all(
          Array.from({ length: 16 }, () =>
            db.execute(sql`select set_config('app.tenant_id', '', false)`),
          ),
        );
      }
    });

    it("runs normally when no tenant context is set", async () => {
      // The other half: the guard must discriminate, not simply always throw.
      await participate(true);
      await expect(withUser(INVESTOR, async () => "ok")).resolves.toBe("ok");
    });
  });

  describe("B10: negative space, as fiamora_app", () => {
    beforeEach(() => participate(true));

    it("shows no draft or paused offering", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.user_id', $1, false)`, [INVESTOR]);
        const { rows } = await client.query(`select name, status from offerings`);
        const statuses = new Set(rows.map((r) => r.status));
        expect(statuses.has("draft"), "a draft offering reached an investor").toBe(false);
        expect(statuses.has("paused"), "a paused offering reached an investor").toBe(false);
      } finally {
        client.release();
      }
    });

    it("shows no legal_entities", async () => {
      expect(await asInvestor("select id from legal_entities")).toBe(0);
    });

    it("shows no rulesets", async () => {
      // The operator's policy is not the investor's data — even though the
      // read path needs it. `compliance` resolves it under its own context.
      expect(await asInvestor("select id from rulesets")).toBe(0);
    });

    it("shows no asset that no live offering reaches", async () => {
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.user_id', $1, false)`, [INVESTOR]);
        const { rows } = await client.query(`select name from assets`);
        const names = rows.map((r) => r.name);
        expect(names, "an asset with no live offering reached an investor").not.toContain(
          "Dark asset",
        );
        // Guards the guard: if NOTHING were visible the assertion above would
        // pass vacuously about an empty result.
        expect(names).toContain("Offered asset");
      } finally {
        client.release();
      }
    });
  });

  describe("B11: what a participant sees", () => {
    it("shows the venue's live offerings and nothing from another venue or tenant", async () => {
      await participate(true);
      const visible = await listVisibleOfferings(INVESTOR, "rp-v-a");
      const names = visible.map((o) => o.name).sort();

      expect(names).toEqual(["Live", "Strict"]);
      expect(names, "another venue of the same tenant leaked").not.toContain("Other venue");
    });

    it("hides a LIVE offering that pinned no ruleset", async () => {
      // Fail closed at the substrate. `ruleset_version` is nullable, so an
      // offering can be live with nothing pinned — and an offering nobody can
      // judge must not be an offering somebody can see. Doing it in the policy
      // rather than the application means a forgotten check in a future caller
      // cannot render an unjudged deal.
      //
      // This case exists because the mutation that removes the clause was NOT
      // caught until it did: every other fixture offering either had a pin or
      // was not live, so the clause was never exercised.
      await participate(true);

      // Asserted at the DATABASE, not through `listVisibleOfferings`. That
      // function ALSO drops null pins — to narrow the type — so a test going
      // through it passes whether or not the policy does anything, which is
      // precisely what the first version of this test did.
      const client = await freshClient();
      try {
        await client.query(`select set_config('app.user_id', $1, false)`, [INVESTOR]);
        const { rows } = await client.query(`select name from offerings`);
        expect(
          rows.map((r) => r.name),
          "an offering with no pinned ruleset was visible to an investor",
        ).not.toContain("Unpinned");
      } finally {
        client.release();
      }
    });

    it("shows an UNVERIFIED participant zero offering rows — at the database", async () => {
      await participate(false);
      expect(await asInvestor("select id from offerings")).toBe(0);
      expect(await listVisibleOfferings(INVESTOR, "rp-v-a")).toEqual([]);
    });

    it("shows a stranger nothing, even with a session", async () => {
      // No participation at all: signed in, real venue, no relationship.
      expect(await asInvestor("select id from offerings")).toBe(0);
    });
  });

  describe("eligibility: an ineligible offering is INVISIBLE, not greyed", () => {
    it("drops the offering whose pinned ruleset excludes this participant", async () => {
      await participate(true, "professional");
      const eligible = await listEligibleOfferings(INVESTOR, "rp-v-a");

      // `Strict` is live, in this venue, and visible to the POLICY — the
      // participant simply is not admitted by its pinned ruleset. It renders
      // nothing at all: no card, no name, no count. A greyed card is still a
      // promotion to someone the operator never assessed.
      expect(eligible.map((o) => o.name)).toEqual(["Live"]);
    });

    it("drops everything when the category is not permitted anywhere", async () => {
      await participate(true, "retail");
      const eligible = await listEligibleOfferings(INVESTOR, "rp-v-a");
      // `Live` permits professionals only; `Strict` permits retail but only in
      // FR, and this participant is GB. Both refuse, for different reasons.
      expect(eligible).toEqual([]);
    });

    it("shows an undeclared participant nothing, because nothing can judge them", async () => {
      await owner.query(
        `insert into participations (tenant_id,marketplace_id,user_id,invitation_id,verified_at,jurisdiction)
         values ($1,$2,$3,$4,now(),'GB')`,
        [TENANT_A, VENUE_A, INVESTOR, INVITE_A],
      );
      expect(await listEligibleOfferings(INVESTOR, "rp-v-a")).toEqual([]);
    });
  });

  describe("a read persists nothing", () => {
    it("writes no verdict for rendering a list", async () => {
      await participate(true);
      await listEligibleOfferings(INVESTOR, "rp-v-a");

      const { rows } = await owner.query<{ n: number }>(
        `select count(*)::int as n from verdicts where tenant_id = $1`,
        [TENANT_A],
      );
      // ADR-0013 decision 2: gate at state transitions, not per page render —
      // "without a verdict per SELECT". A verdict per view would bury the
      // transitions that matter under a flood nobody can read.
      expect(rows[0]?.n, "a read wrote a verdict").toBe(0);
    });
  });
});
