import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  CurrencyMismatchError,
  InvalidRulesetError,
  UnknownRulesetError,
  activateRuleset,
  compileRuleset,
  getActiveRuleset,
} from "../index";
import { CurrencyNotOfferableError } from "@/modules/ledger";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0002 step 4 — ruleset compilation, `compliance`'s first exports.
 *
 * Real Postgres as `fiamora_app`. Two of the properties here are the database's
 * rather than the module's: `jsonb` equality decides whether two sets of choices
 * are the same ruleset, and a partial unique index — not this code — is what
 * guarantees at most one active version per tenant. Neither survives a mock.
 */

const TENANT_ONE = "aaaa1111-1111-4111-8111-aaaaaaaaaaaa";
const TENANT_TWO = "bbbb2222-2222-4222-8222-bbbbbbbbbbbb";
const ACTOR = "cccc3333-3333-4333-8333-cccccccccccc";

function choices(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT_ONE,
    actorUserId: ACTOR,
    allowedJurisdictions: ["GB", "IE"],
    investorCategories: ["professional", "elective_professional"],
    minInvestment: { minor: "50000", currency: "GBP" },
    maxInvestment: { minor: "10000000", currency: "GBP" },
    ...overrides,
  };
}

describe("ruleset compilation", () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  async function reset() {
    const tenants = [[TENANT_ONE, TENANT_TWO]];
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from rulesets where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where id = $1`, [ACTOR]);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'rs-one','rs-tenant-one'), ($2,'rs-two','rs-tenant-two')`,
      [TENANT_ONE, TENANT_TWO],
    );
    await owner.query(`insert into users (id, email) values ($1,'rs-actor@example.com')`, [ACTOR]);
  });

  afterEach(reset);

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  async function rulesetRows(tenantId = TENANT_ONE) {
    const { rows } = await owner.query(
      `select id, version, active, definition from rulesets where tenant_id = $1 order by version`,
      [tenantId],
    );
    return rows;
  }

  describe("B5: the same choices compile to one row, not two", () => {
    it("returns the existing version on a repeat compile", async () => {
      const first = await compileRuleset(choices());
      const again = await compileRuleset(choices());

      expect(first.created).toBe(true);
      expect(again.created).toBe(false);
      expect(again.version).toBe(first.version);
      expect(await rulesetRows()).toHaveLength(1);
    });

    it("mints a human-readable version, dated and sequenced", async () => {
      const { version } = await compileRuleset(choices());
      const today = new Date().toISOString().slice(0, 10);
      // A regulator reads this off a verdict years later; a hash would tell
      // them nothing about when the rule came into being.
      expect(version).toBe(`${today}.1`);
    });

    it("treats the choices as sets, not as lists", async () => {
      // Ticking the boxes in a different order is not a different rule. Without
      // canonical sorting this mints a second version and B5 is false.
      const first = await compileRuleset(
        choices({ allowedJurisdictions: ["GB", "IE"], investorCategories: ["professional", "elective_professional"] }),
      );
      const reordered = await compileRuleset(
        choices({ allowedJurisdictions: ["IE", "GB"], investorCategories: ["elective_professional", "professional"] }),
      );

      expect(reordered.created).toBe(false);
      expect(reordered.version).toBe(first.version);
      expect(await rulesetRows()).toHaveLength(1);
    });

    it("normalises jurisdiction case and drops duplicates", async () => {
      const first = await compileRuleset(choices({ allowedJurisdictions: ["GB", "IE"] }));
      const messy = await compileRuleset(choices({ allowedJurisdictions: ["gb", "ie", "GB"] }));

      expect(messy.version).toBe(first.version);
      expect((await rulesetRows())[0].definition.allowedJurisdictions).toEqual(["GB", "IE"]);
    });

    it("treats a padded amount as the same amount", async () => {
      // The lookup compares jsonb, so "050000" and "50000" — the same limit,
      // one of them typed by someone padding a field — were two rulesets until
      // `minor` was round-tripped through BigInt. B5 failing for a reason
      // nobody would think to look for.
      const first = await compileRuleset(choices({ minInvestment: { minor: "50000", currency: "GBP" } }));
      const padded = await compileRuleset(choices({ minInvestment: { minor: "050000", currency: "GBP" } }));

      expect(padded.created).toBe(false);
      expect(padded.version).toBe(first.version);
      expect(await rulesetRows()).toHaveLength(1);
      expect((await rulesetRows())[0].definition.minInvestment.minor).toBe("50000");
    });

    it("treats a lower-case currency code as the same currency", async () => {
      const first = await compileRuleset(choices({ minInvestment: { minor: "50000", currency: "GBP" } }));
      const lower = await compileRuleset(choices({ minInvestment: { minor: "50000", currency: "gbp" } }));

      expect(lower.created).toBe(false);
      expect(lower.version).toBe(first.version);
    });

    it("stores exactly the canonical key set, and no more", async () => {
      // Pins the shape. Unknown keys are stripped by zod, so a caller cannot
      // widen the definition by accident — and the day an OPTIONAL field is
      // added, this test fails and forces a decision about its canonical form
      // (absent, or present-and-null?) rather than letting both shapes exist
      // and quietly mint two versions of one ruleset.
      await compileRuleset(choices({ unexpectedField: "ignored" }));

      const definition = (await rulesetRows())[0].definition;
      expect(Object.keys(definition).sort()).toEqual([
        "allowedJurisdictions",
        "investorCategories",
        "maxInvestment",
        "minInvestment",
      ]);
      expect(Object.keys(definition.minInvestment).sort()).toEqual(["currency", "minor"]);
    });

    it("mints a new version when the choices genuinely differ", async () => {
      const first = await compileRuleset(choices());
      const second = await compileRuleset(choices({ allowedJurisdictions: ["GB"] }));

      expect(second.created).toBe(true);
      expect(second.version).not.toBe(first.version);

      const today = new Date().toISOString().slice(0, 10);
      expect([first.version, second.version]).toEqual([`${today}.1`, `${today}.2`]);
      expect(await rulesetRows()).toHaveLength(2);
    });
  });

  describe("single-currency limits (ADR-0011)", () => {
    it("refuses limits denominated in different currencies", async () => {
      // No implicit conversion exists anywhere (ADR-0011 §3), so this ruleset
      // could not be evaluated against any amount without inventing a rate.
      await expect(
        compileRuleset(choices({ maxInvestment: { minor: "10000000", currency: "EUR" } })),
      ).rejects.toThrow(CurrencyMismatchError);
      expect(await rulesetRows()).toHaveLength(0);
    });

    it("refuses a currency the platform does not settle", async () => {
      // Internally coherent, but offerings are GBP-only in phase 0a: a EUR
      // limit states a condition nothing could ever satisfy.
      await expect(
        compileRuleset(
          choices({
            minInvestment: { minor: "50000", currency: "EUR" },
            maxInvestment: { minor: "10000000", currency: "EUR" },
          }),
        ),
      ).rejects.toThrow(CurrencyNotOfferableError);
    });

    it("refuses an unknown currency code outright", async () => {
      await expect(
        compileRuleset(choices({ minInvestment: { minor: "1", currency: "XYZ" } })),
      ).rejects.toThrow(/Unknown currency/);
    });

    it("refuses a minimum above the maximum", async () => {
      await expect(
        compileRuleset(
          choices({
            minInvestment: { minor: "10000001", currency: "GBP" },
            maxInvestment: { minor: "10000000", currency: "GBP" },
          }),
        ),
      ).rejects.toThrow(InvalidRulesetError);
    });

    it("keeps limits as minor-unit strings, above 2^53", async () => {
      // A JSON number would have silently lost the last digit here.
      const huge = "9007199254740993";
      await compileRuleset(choices({ maxInvestment: { minor: huge, currency: "GBP" } }));
      expect((await rulesetRows())[0].definition.maxInvestment.minor).toBe(huge);
    });
  });

  describe("B6: at most one active ruleset per tenant", () => {
    it("activates a version and deactivates the previous one", async () => {
      const first = await compileRuleset(choices());
      const second = await compileRuleset(choices({ allowedJurisdictions: ["GB"] }));

      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: first.version });
      expect((await getActiveRuleset(TENANT_ONE))?.version).toBe(first.version);

      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: second.version });
      expect((await getActiveRuleset(TENANT_ONE))?.version).toBe(second.version);

      const active = (await rulesetRows()).filter((r) => r.active);
      expect(active).toHaveLength(1);
    });

    it("is the database, not the code, that refuses a second active row", async () => {
      // B6's actual claim. Written as the OWNER, bypassing the module entirely:
      // if this ever succeeds, the guarantee lives only in application logic.
      const first = await compileRuleset(choices());
      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: first.version });
      const second = await compileRuleset(choices({ allowedJurisdictions: ["GB"] }));

      await expect(
        owner.query(`update rulesets set active = true where tenant_id = $1 and version = $2`, [
          TENANT_ONE,
          second.version,
        ]),
      ).rejects.toThrow(/rulesets_one_active_per_tenant/);
    });

    it("refuses to activate a version that does not exist", async () => {
      await expect(
        activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: "1999-01-01.1" }),
      ).rejects.toThrow(UnknownRulesetError);
    });

    it("is idempotent when the version is already in force", async () => {
      const { version } = await compileRuleset(choices());
      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      expect((await rulesetRows()).filter((r) => r.active)).toHaveLength(1);
    });

    it("returns null when nothing is in force", async () => {
      await compileRuleset(choices());
      expect(await getActiveRuleset(TENANT_ONE)).toBeNull();
    });
  });

  describe("tenancy", () => {
    it("keeps one tenant's rulesets invisible to another", async () => {
      await compileRuleset(choices());

      const client = await app.connect();
      try {
        await client.query("reset all");
        await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_TWO]);
        const { rows } = await client.query(`select id from rulesets`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });

    it("lets two tenants hold the same version string independently", async () => {
      // The unique index is per tenant, and so is the sequence — two operators
      // compiling on the same day both get .1, which is correct.
      const one = await compileRuleset(choices());
      const two = await compileRuleset(choices({ tenantId: TENANT_TWO }));

      expect(two.version).toBe(one.version);
      expect(await rulesetRows(TENANT_ONE)).toHaveLength(1);
      expect(await rulesetRows(TENANT_TWO)).toHaveLength(1);
    });
  });

  describe("events", () => {
    async function events(type: string) {
      const { rows } = await owner.query(
        `select reference, payload from events where tenant_id = $1 and type = $2`,
        [TENANT_ONE, type],
      );
      return rows;
    }

    it("RulesetCreated: appended once, and de-duplicated on a repeat compile", async () => {
      const { version } = await compileRuleset(choices());
      await compileRuleset(choices());

      const rows = await events("RulesetCreated");
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.version).toBe(version);
      expect(rows[0].reference).toMatch(/^ruleset\.created:/);
    });

    it("RulesetActivated: records the act that changes who may invest", async () => {
      // Beyond B9's list, deliberately — beat 5 shows a live flip to a
      // regulator, and an unrecorded activation is a hole in that trail.
      const { version } = await compileRuleset(choices());
      await activateRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      const rows = await events("RulesetActivated");
      expect(rows).toHaveLength(1);
      expect(rows[0].payload.version).toBe(version);
    });
  });
});
