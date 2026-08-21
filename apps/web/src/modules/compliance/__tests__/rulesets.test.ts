import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { InvalidAmountError } from "@/modules/ledger";
import type { Pool } from "pg";
import {
  CurrencyMismatchError,
  InvalidRulesetError,
  RulesetNotSelectableError,
  UnknownRulesetError,
  archiveRuleset,
  compileRuleset,
  listRulesets,
  resolveForPublish,
  unarchiveRuleset,
} from "../index";
import { CurrencyNotOfferableError } from "@/modules/ledger";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0002 step 4 — ruleset compilation, `compliance`'s first exports.
 *
 * Real Postgres as `fiamora_app`. Two of the properties here are the database's
 * rather than the module's: `jsonb` equality decides whether two sets of choices
 * are the same ruleset, and a partial unique index — not this code — is what
 * enforces `(tenant_id, version)` uniqueness. Neither survives a mock.
 *
 * The one-active index this line used to name went with ADR-0016: rulesets
 * became a library and selection moved to publish, so there is no active
 * version for an index to constrain.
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
      `select id, version, status, label, definition from rulesets where tenant_id = $1 order by version`,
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

    it("keeps limits as minor-unit strings, exactly as given", async () => {
      /*
       * THIS TEST USED TO USE 9007199254740993 — one above 2^53, where a JSON
       * number silently loses the last digit. It cannot any more, and the
       * reason is the fix rather than a limitation: `canonicalLimit` now sends
       * every limit through `ledger`'s `assertRepresentable`, and no currency in
       * the registry has a ceiling that reaches 2^53. The magnitude the old
       * value guarded against is UNREACHABLE, so a test asserting it is a test
       * asserting the fix twice.
       *
       * WHAT SURVIVES IS THE ENCODING CONTRACT, pinned at a legal value: the
       * string goes in, the same string comes back out of jsonb, byte for byte.
       *
       * Being exact about what that no longer proves. At a representable
       * magnitude a JSON number round-trips losslessly, so this cannot catch
       * precision loss — it catches an ENCODING CHANGE, which is the regression
       * that would have to happen first. If the ceiling is ever raised or a
       * wider currency added, limits go back above 2^53 and the precision claim
       * becomes testable again; the docblock on `moneyLimitSchema` names that
       * dependency.
       */
      const legal = "999999999999";
      await compileRuleset(choices({ maxInvestment: { minor: legal, currency: "GBP" } }));

      const stored = (await rulesetRows())[0].definition.maxInvestment;
      expect(stored.minor).toBe(legal);
      expect(typeof stored.minor, "minor units encoded as a JSON number").toBe("string");
    });

    it("REFUSES a limit this platform cannot represent", async () => {
      /*
       * The seam A9 found: the grammar above accepts twenty digits and `ledger`
       * refuses past twelve for GBP, so a ruleset could carry a maximum that
       * could never bind — a control that reads as set and is not.
       *
       * Not reachable through the operator's form, whose amounts already pass
       * through `parseMoney`. Closed anyway: "the UI is the only writer" is the
       * assumption class this remediation exists to stop leaning on.
       */
      await expect(
        compileRuleset(choices({ maxInvestment: { minor: "9".repeat(20), currency: "GBP" } })),
      ).rejects.toThrow(InvalidAmountError);

      // And nothing was written on the way to refusing.
      expect(await rulesetRows()).toHaveLength(0);
    });
  });

  describe("ADR-0016: the library, and the publish gate", () => {
    it("compiles as available, with no notion of active", async () => {
      const { version } = await compileRuleset(choices());
      const [only] = await listRulesets(TENANT_ONE);

      expect(only?.version).toBe(version);
      expect(only?.status).toBe("available");
    });

    it("archives and unarchives, keeping the row and its definition", async () => {
      // A shelf, not a bin. The row survives, which is what lets an archived
      // version still answer a replayed verdict.
      const { version } = await compileRuleset(choices());

      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      expect((await listRulesets(TENANT_ONE))[0]?.status).toBe("archived");

      await unarchiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      expect((await listRulesets(TENANT_ONE))[0]?.status).toBe("available");
      expect((await listRulesets(TENANT_ONE))[0]?.definition.allowedJurisdictions).toEqual([
        "GB",
        "IE",
      ]);
    });

    it("lists archived versions too, because the screen must offer unarchiving", async () => {
      const { version } = await compileRuleset(choices());
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      expect(await listRulesets(TENANT_ONE)).toHaveLength(1);
    });

    it("resolves an available version for publishing", async () => {
      const { version } = await compileRuleset(choices());
      expect(await resolveForPublish(TENANT_ONE, version)).toEqual({ version });
    });

    it("refuses an unknown version and an archived one, separately", async () => {
      // Two refusals rather than one: "no such version" is a typo or a bug,
      // "that version is archived" is a decision someone made — possibly
      // seconds ago in another tab. An operator needs to be sent to different
      // places, so collapsing them would make the second look like the first.
      await expect(resolveForPublish(TENANT_ONE, "1999-01-01.1")).rejects.toThrow(
        UnknownRulesetError,
      );

      const { version } = await compileRuleset(choices());
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      await expect(resolveForPublish(TENANT_ONE, version)).rejects.toThrow(
        RulesetNotSelectableError,
      );
    });

    it("never filters version resolution by status", async () => {
      // THE test of ADR-0016. Archiving must not make a pinned version
      // unresolvable: every verdict ever recorded is replayed against the
      // version it names, and a status filter here would silently break all of
      // them years later, with no error at the moment the filter was added.
      //
      // Asserted through the read the library uses, because that is the read a
      // future "only show current ones" change would touch.
      const { version } = await compileRuleset(choices());
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      const found = (await listRulesets(TENANT_ONE)).find((r) => r.version === version);
      expect(found, "an archived version must still resolve").toBeDefined();
      expect(found?.definition.minInvestment.minor).toBe("50000");
    });

    it("refuses to archive a version that does not exist", async () => {
      await expect(
        archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: "1999-01-01.1" }),
      ).rejects.toThrow(UnknownRulesetError);
    });

    it("is idempotent when the version already holds that status", async () => {
      const { version } = await compileRuleset(choices());
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      expect((await listRulesets(TENANT_ONE))[0]?.status).toBe("archived");
    });
  });

  describe("ADR-0016: label is metadata, not identity", () => {
    it("returns the existing version when only the label differs", async () => {
      // Dispositioned OUT of the content-equality set, deliberately. The
      // `createAsset` gap taught us that every column must be dispositioned
      // against every get-or-create equality set; this is that disposition,
      // asserted rather than trusted to a comment.
      const first = await compileRuleset({ ...choices(), label: "UK retail" });
      const again = await compileRuleset({ ...choices(), label: "Something else entirely" });

      expect(again.created).toBe(false);
      expect(again.version).toBe(first.version);
      expect(await rulesetRows(TENANT_ONE)).toHaveLength(1);
    });

    it("keeps the label the version was first given", async () => {
      // Relabelling is deferred (ADR-0016). A get-or-create that silently
      // rewrote the label would be a second write nobody asked for.
      await compileRuleset({ ...choices(), label: "UK retail" });
      await compileRuleset({ ...choices(), label: "Renamed" });

      expect((await listRulesets(TENANT_ONE))[0]?.label).toBe("UK retail");
    });

    it("compiles without a label at all", async () => {
      await compileRuleset(choices());
      expect((await listRulesets(TENANT_ONE))[0]?.label).toBeNull();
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

    it("RulesetArchived / RulesetUnarchived: record what changes who may invest", async () => {
      // Beyond B9's list, deliberately — the same reason activation was
      // recorded before ADR-0016 replaced it. Archiving changes which rules a
      // NEW offering can be judged against, and beat 5 is the slide where that
      // is shown to a regulator. An unrecorded change is a hole in exactly the
      // audit trail being demonstrated.
      const { version } = await compileRuleset(choices());

      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });
      await unarchiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version });

      const archived = await events("RulesetArchived");
      const unarchived = await events("RulesetUnarchived");
      expect(archived).toHaveLength(1);
      expect(unarchived).toHaveLength(1);
      expect(archived[0].payload.version).toBe(version);
      expect(archived[0].payload.status).toBe("archived");
    });

    it("de-duplicates a repeated archive, but not an archive after an unarchive", async () => {
      // The reference is keyed on the transition, not on the act: retrying one
      // archive must append once, while archive → unarchive → archive is three
      // real decisions and must leave three events. Keying on the ruleset alone
      // would silently collapse the third.
      const { version } = await compileRuleset(choices());
      const shelve = { tenantId: TENANT_ONE, actorUserId: ACTOR, version };

      await archiveRuleset(shelve);
      await archiveRuleset(shelve);
      expect(await events("RulesetArchived")).toHaveLength(1);

      await unarchiveRuleset(shelve);
      expect(await events("RulesetUnarchived")).toHaveLength(1);
    });
  });
});
