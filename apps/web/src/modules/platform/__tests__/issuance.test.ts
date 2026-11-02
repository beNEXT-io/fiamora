import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { SUPPLY_CEILING } from "@/modules/chain";
import {
  AssetNameTaken,
  AssetSupplyAboveCeilingError,
  InvalidRequestError,
  LegalEntityConflictError,
  UnknownLegalEntityError,
  createAsset,
  createLegalEntity,
  listAssets,
  listLegalEntities,
} from "../index";
import { UnknownCurrencyError } from "@/modules/ledger";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

/**
 * SPEC-0002 step 3 — the issuance writers (ADR-0012).
 *
 * Real Postgres as `fiamora_app`. The properties that matter here are database
 * properties: a partial unique index under row-level security, and a foreign
 * key that — by design in PostgreSQL — does not consult that security at all.
 * None of it is visible to a mock.
 */

const TENANT_ONE = "11111111-1111-4111-8111-aaaaaaaaaaaa";
const TENANT_TWO = "22222222-2222-4222-8222-bbbbbbbbbbbb";
/** A member of both tenants, so one actor can drive the cross-tenant cases. */
const ACTOR = "33333333-3333-4333-8333-cccccccccccc";
/** A real user with no membership anywhere. */
const OUTSIDER = "44444444-4444-4444-8444-dddddddddddd";

function entity(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: TENANT_ONE,
    actorUserId: ACTOR,
    legalName: "Acme Holdings Ltd",
    entityKind: "company",
    jurisdiction: "GB",
    registrationRef: "12345678",
    ...overrides,
  };
}

describe("issuance writers", () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  /**
   * Teardown runs as the OWNER, which bypasses RLS and the append-only grant.
   * That is the only reason it can clear `events`; it is fixture teardown, not
   * a correction. Iron rule #3 is about the application, which holds no such
   * privilege — proved in security-substrate.test.ts.
   *
   * FK order: assets → legal_entities.
   */
  async function reset() {
    const tenants = [[TENANT_ONE, TENANT_TWO]];
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from asset_policies where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from assets where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from legal_entities where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from memberships where user_id = any($1::uuid[])`, [
      [ACTOR, OUTSIDER],
    ]);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[ACTOR, OUTSIDER]]);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'iss-one','iss-tenant-one'), ($2,'iss-two','iss-tenant-two')`,
      [TENANT_ONE, TENANT_TWO],
    );
    await owner.query(
      `insert into users (id, email) values ($1,'iss-actor@example.com'), ($2,'iss-outsider@example.com')`,
      [ACTOR, OUTSIDER],
    );
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$3,'owner')`,
      [TENANT_ONE, TENANT_TWO, ACTOR],
    );
  });

  afterEach(reset);

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  /** Rows as the owner sees them — used to assert what was actually persisted. */
  async function entityRows(tenantId = TENANT_ONE) {
    const { rows } = await owner.query(
      `select id, legal_name, entity_kind, jurisdiction, registration_ref, verification_status
         from legal_entities where tenant_id = $1 order by legal_name`,
      [tenantId],
    );
    return rows;
  }

  /** Shared by the asset blocks and the read blocks — one definition, so a
   *  fixture change cannot make two describes disagree about what an asset is. */
  async function anEntity(tenantId = TENANT_ONE) {
    const { legalEntityId } = await createLegalEntity(
      entity({ tenantId, registrationRef: tenantId.slice(0, 8) }),
    );
    return legalEntityId;
  }

  function asset(legalEntityId: string, overrides: Record<string, unknown> = {}) {
    return {
      tenantId: TENANT_ONE,
      actorUserId: ACTOR,
      legalEntityId,
      name: "Ordinary Shares",
      instrumentType: "equity_share",
      totalSupply: 1_000_000n,
      ...overrides,
    };
  }

  describe("B16: one entity per registration, whatever its spelling", () => {
    it("treats spacing and case as the same registration", async () => {
      // The index dedups exact strings. Without canonicalisation at this
      // boundary these are three entities, and the constraint is satisfied by
      // spelling rather than by identity — which is the bug B16 exists to stop.
      const first = await createLegalEntity(entity({ registrationRef: "12345678" }));
      const spaced = await createLegalEntity(entity({ registrationRef: " 12345678 " }));
      const inner = await createLegalEntity(entity({ registrationRef: "1234 5678" }));

      expect(first.created).toBe(true);
      expect(spaced.created).toBe(false);
      expect(inner.created).toBe(false);
      expect(spaced.legalEntityId).toBe(first.legalEntityId);
      expect(inner.legalEntityId).toBe(first.legalEntityId);

      expect(await entityRows()).toHaveLength(1);
    });

    it("stores the canonical form, not what was typed", async () => {
      // Whitespace removed rather than collapsed: a space inside a company
      // number is how a register prints it, not part of the number.
      await createLegalEntity(entity({ registrationRef: "  ab 12 cd  " }));
      const rows = await entityRows();
      expect(rows[0].registration_ref).toBe("AB12CD");
    });

    it("keeps jurisdiction in the key — the same number in two registers", async () => {
      // A company number is only unique within the register that issued it.
      const gb = await createLegalEntity(entity({ jurisdiction: "GB" }));
      const fr = await createLegalEntity(entity({ jurisdiction: "fr" }));

      expect(fr.created).toBe(true);
      expect(fr.legalEntityId).not.toBe(gb.legalEntityId);
      expect((await entityRows()).map((r) => r.jurisdiction).sort()).toEqual(["FR", "GB"]);
    });

    it("never dedups natural persons, who have no registration", async () => {
      // Two people with the same name are two people; the partial index allows
      // it deliberately, and there is no key to match on.
      const person = { entityKind: "natural_person", registrationRef: undefined };
      await createLegalEntity(entity({ ...person, legalName: "Ada Lovelace" }));
      await createLegalEntity(entity({ ...person, legalName: "Ada Lovelace" }));

      expect(await entityRows()).toHaveLength(2);
    });
  });

  describe("get-or-create, or a typed conflict", () => {
    it("matches case-insensitively without overwriting the stored spelling", async () => {
      const first = await createLegalEntity(entity({ legalName: "Acme Holdings Ltd" }));
      const again = await createLegalEntity(entity({ legalName: "ACME HOLDINGS LTD" }));

      expect(again.created).toBe(false);
      expect(again.legalEntityId).toBe(first.legalEntityId);
      // The first spelling is the operator's, and a retry does not get to edit it.
      expect((await entityRows())[0].legal_name).toBe("Acme Holdings Ltd");
    });

    it("refuses a different name on the same registration, naming the existing id", async () => {
      // A retry and a user asserting different facts look identical to the
      // index. Returning the existing row here would discard the second edit
      // silently, which is the case this error exists to make visible.
      const first = await createLegalEntity(entity());

      await expect(createLegalEntity(entity({ legalName: "Someone Else Ltd" }))).rejects.toThrow(
        LegalEntityConflictError,
      );

      try {
        await createLegalEntity(entity({ legalName: "Someone Else Ltd" }));
      } catch (error) {
        expect((error as LegalEntityConflictError).legalEntityId).toBe(first.legalEntityId);
        expect((error as LegalEntityConflictError).field).toBe("legalName");
      }

      const rows = await entityRows();
      expect(rows, "the refused call must not have written").toHaveLength(1);
      expect(rows[0].legal_name).toBe("Acme Holdings Ltd");
    });

    it("refuses a different entity kind on the same registration", async () => {
      await createLegalEntity(entity());
      await expect(createLegalEntity(entity({ entityKind: "fund" }))).rejects.toThrow(
        LegalEntityConflictError,
      );
    });
  });

  describe("B15: a LegalEntity is a record, not a verification", () => {
    it("is created unverified", async () => {
      await createLegalEntity(entity());
      expect((await entityRows())[0].verification_status).toBe("unverified");
    });
  });

  describe("assets", () => {
    it("persists the asset against its entity", async () => {
      const legalEntityId = await anEntity();
      const { assetId } = await createAsset(asset(legalEntityId));

      const { rows } = await owner.query(
        `select legal_entity_id, name, instrument_type, total_supply from assets where id = $1`,
        [assetId],
      );
      expect(rows[0].legal_entity_id).toBe(legalEntityId);
      expect(rows[0].name).toBe("Ordinary Shares");
      expect(BigInt(rows[0].total_supply)).toBe(1_000_000n);
    });

    it("denominates in the operating currency when none is named", async () => {
      const legalEntityId = await anEntity();
      const { assetId } = await createAsset(asset(legalEntityId));

      const { rows } = await owner.query(
        `select denomination_currency from assets where id = $1`,
        [assetId],
      );
      expect(rows[0].denomination_currency).toBe("GBP");
    });

    it("accepts a currency the platform cannot settle in", async () => {
      // Denomination is validated against the registry but NOT against
      // `isOfferable`. ADR-0012 is explicit that a UK entity may issue a USD
      // bond: what an instrument is worth in is a property of the instrument,
      // while what money can change hands here is an operational commitment
      // (ADR-0011). Such an asset simply has no publishable offering yet —
      // `publishOffering` is what says so, not this.
      const legalEntityId = await anEntity();
      const { assetId } = await createAsset(
        asset(legalEntityId, { denominationCurrency: "USD", name: "Series B Notes" }),
      );

      const { rows } = await owner.query(
        `select denomination_currency from assets where id = $1`,
        [assetId],
      );
      expect(rows[0].denomination_currency).toBe("USD");
    });

    it("refuses a currency the registry has never heard of", async () => {
      const legalEntityId = await anEntity();
      await expect(
        createAsset(asset(legalEntityId, { denominationCurrency: "XYZ" })),
      ).rejects.toThrow(UnknownCurrencyError);

      const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(rows, "the refused call must not have written").toHaveLength(0);
    });

    it("normalises the code, so a column never holds a stray spelling", async () => {
      const legalEntityId = await anEntity();
      const { assetId } = await createAsset(
        asset(legalEntityId, { denominationCurrency: "  usd  ", name: "Series C Notes" }),
      );

      const { rows } = await owner.query(
        `select denomination_currency from assets where id = $1`,
        [assetId],
      );
      expect(rows[0].denomination_currency).toBe("USD");
    });

    it("refuses a legal entity belonging to another tenant", async () => {
      // The guard this test exists for: PostgreSQL runs FK checks as the table
      // owner and does not apply RLS to them, so the foreign key alone would
      // accept this. Drop the tenant-scoped lookup in createAsset and this test
      // goes red while nothing else does.
      const foreign = await anEntity(TENANT_TWO);

      await expect(createAsset(asset(foreign))).rejects.toThrow(UnknownLegalEntityError);

      const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(rows, "the refused call must not have written").toHaveLength(0);
    });

    it("refuses a declared supply above the ceiling, and names it (ruling 21)", async () => {
      // REFUSED AT DECLARATION, not months later at tokenize. The chain mints
      // exactly what the domain declares, so a supply the chain could never mint
      // is a supply that must never be declared — and by the time the seam would
      // have refused it, offerings may already have been cut from the number.
      const legalEntityId = await anEntity();

      await expect(
        createAsset(asset(legalEntityId, { totalSupply: SUPPLY_CEILING + 1n })),
      ).rejects.toThrow(AssetSupplyAboveCeilingError);

      // THE REFUSAL NAMES THE NUMBER. An operator told "too large" goes looking;
      // one told "above 100,000,000" has a decision.
      await expect(
        createAsset(asset(legalEntityId, { totalSupply: SUPPLY_CEILING + 1n })),
      ).rejects.toThrow(SUPPLY_CEILING.toString());

      const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
        TENANT_ONE,
      ]);
      expect(rows, "a refused declaration must not have written").toHaveLength(0);
    });

    it("accepts a declared supply AT the ceiling — the bound is inclusive", async () => {
      // The other side. A ceiling refused at its own value would make the stated
      // number unreachable, and the refusal's wording ("above 100,000,000")
      // would then be a lie about where the line is.
      const legalEntityId = await anEntity();
      const { assetId } = await createAsset(
        asset(legalEntityId, { totalSupply: SUPPLY_CEILING }),
      );
      expect(assetId).toBeTruthy();
    });

    it("scopes assets to their tenant, as fiamora_app", async () => {
      const legalEntityId = await anEntity();
      await createAsset(asset(legalEntityId));

      const client = await app.connect();
      try {
        await client.query("reset all");
        await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_TWO]);
        const { rows } = await client.query(`select id from assets`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });

    describe("B17: one issuer, one asset class per display name", () => {
      it("returns the existing asset when the payload matches", async () => {
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId));
        const again = await createAsset(asset(legalEntityId));

        expect(first.created).toBe(true);
        expect(again.created).toBe(false);
        expect(again.assetId).toBe(first.assetId);

        const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
          TENANT_ONE,
        ]);
        expect(rows).toHaveLength(1);
      });

      it("folds case, without overwriting the stored spelling", async () => {
        // A constraint that can be satisfied by spelling is not a constraint.
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId, { name: "Ordinary Shares" }));
        const shouty = await createAsset(asset(legalEntityId, { name: "ORDINARY SHARES" }));

        expect(shouty.created).toBe(false);
        expect(shouty.assetId).toBe(first.assetId);

        const { rows } = await owner.query(`select name from assets where id = $1`, [
          first.assetId,
        ]);
        expect(rows[0].name, "the first spelling is the operator's").toBe("Ordinary Shares");
      });

      it("collapses whitespace, which the index alone would not", async () => {
        // The index is on lower(name) only. Double spaces match because every
        // write goes through tidyName in createAsset — this test is where that
        // dependency is written down, for whenever a second writer appears.
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId, { name: "Ordinary Shares" }));
        const spaced = await createAsset(asset(legalEntityId, { name: "Ordinary  Shares " }));

        expect(spaced.created).toBe(false);
        expect(spaced.assetId).toBe(first.assetId);
      });

      it("treats composed and decomposed spellings as one name", async () => {
        // "Café" with a composed é (U+00E9) and with e + combining acute
        // (U+0301) render identically and compare as different bytes: Postgres
        // lower() does no Unicode normalisation and the collation is
        // byte-wise. Without NFC in tidyName these are two assets under one
        // issuer, which is precisely what B17 forbids — and nothing on screen
        // would show why.
        const legalEntityId = await anEntity();
        // Escapes, not literals: the two forms are indistinguishable on screen,
        // and any tool that normalises this file would quietly turn the
        // assertion below into a tautology. It did exactly that on first write.
        const composed = "Caf\u00E9 Shares"; // e-acute as one code point
        const decomposed = "Cafe\u0301 Shares"; // e + combining acute
        expect(composed).not.toBe(decomposed);

        const first = await createAsset(asset(legalEntityId, { name: composed }));
        const second = await createAsset(asset(legalEntityId, { name: decomposed }));

        expect(second.created).toBe(false);
        expect(second.assetId).toBe(first.assetId);
      });

      it("refuses a different instrument type under the same name", async () => {
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId));

        try {
          await createAsset(asset(legalEntityId, { instrumentType: "bond_note" }));
          expect.unreachable("should have refused");
        } catch (error) {
          expect(error).toBeInstanceOf(AssetNameTaken);
          expect((error as AssetNameTaken).assetId).toBe(first.assetId);
          expect((error as AssetNameTaken).field).toBe("instrumentType");
        }
      });

      it("refuses a different supply under the same name", async () => {
        // total_supply is load-bearing for the Σ invariant, so a changed supply
        // is emphatically not a retry.
        const legalEntityId = await anEntity();
        await createAsset(asset(legalEntityId, { totalSupply: 1_000_000n }));

        await expect(
          createAsset(asset(legalEntityId, { totalSupply: 2_000_000n })),
        ).rejects.toThrow(AssetNameTaken);
      });

      it("refuses a different denomination under the same name", async () => {
        // Without this the get-or-create would treat it as a retry and hand
        // back the GBP asset, and the caller would then price an offering
        // against a denomination it never asked for. Denomination is part of
        // what the asset IS (ADR-0012 invariant 4), so it belongs in the
        // comparison beside instrument type and supply rather than being
        // carried along by whichever call happened to create the row.
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId));

        try {
          await createAsset(asset(legalEntityId, { denominationCurrency: "USD" }));
          expect.unreachable("should have refused");
        } catch (error) {
          expect(error).toBeInstanceOf(AssetNameTaken);
          expect((error as AssetNameTaken).assetId).toBe(first.assetId);
          expect((error as AssetNameTaken).field).toBe("denominationCurrency");
        }

        const { rows } = await owner.query(
          `select denomination_currency from assets where id = $1`,
          [first.assetId],
        );
        expect(rows[0].denomination_currency, "the refused call must not have written").toBe("GBP");
      });

      it("still retries idempotently when the denomination is spelled differently", async () => {
        // `assertCurrency` normalises case, so "gbp" and "GBP" are the same
        // currency and the second call is a retry. A conflict here would be a
        // false alarm — and the kind that only shows up in production, from a
        // client that happened to lowercase its payload.
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId, { denominationCurrency: "GBP" }));
        const again = await createAsset(asset(legalEntityId, { denominationCurrency: "gbp" }));

        expect(again.created).toBe(false);
        expect(again.assetId).toBe(first.assetId);
      });

      it("cannot be handed a stored spelling to disagree with", async () => {
        // The case the test above does NOT cover: there both calls went through
        // `assertCurrency`, so both were already uppercase and the comparison
        // could not have failed. The odd spelling has to arrive in the COLUMN
        // to matter — and since 0010 the column refuses it, which is the point
        // of constraining the shape at birth. `normaliseStoredCurrency` in
        // `createAsset` is now the second wall rather than the only one.
        //
        // Asserted as the database's refusal rather than as the normaliser's
        // tolerance, because that is where the guarantee actually lives. The
        // normaliser still earns its place on the columns without this
        // constraint yet — see the offering-side test in offerings.test.ts, and
        // the retrofit sweep on the ADR-0009 register.
        const legalEntityId = await anEntity();
        const first = await createAsset(asset(legalEntityId));

        await expect(
          owner.query(`update assets set denomination_currency = 'gbp' where id = $1`, [
            first.assetId,
          ]),
        ).rejects.toThrow(/assets_denomination_currency_shape/);

        const again = await createAsset(asset(legalEntityId));
        expect(again.created).toBe(false);
        expect(again.assetId).toBe(first.assetId);
      });

      it("scopes the rule to one issuer, not to the tenant", async () => {
        // Two companies may each have "Ordinary Shares"; that is not a clash.
        const one = await anEntity();
        const { legalEntityId: two } = await createLegalEntity(
          entity({ legalName: "Beta Ltd", registrationRef: "99999999" }),
        );

        const a = await createAsset(asset(one));
        const b = await createAsset(asset(two));

        expect(b.created).toBe(true);
        expect(b.assetId).not.toBe(a.assetId);
      });

      it("scopes the rule per tenant", async () => {
        const mine = await anEntity(TENANT_ONE);
        const theirs = await anEntity(TENANT_TWO);

        const a = await createAsset(asset(mine));
        const b = await createAsset(asset(theirs, { tenantId: TENANT_TWO }));

        expect(b.created).toBe(true);
        expect(b.assetId).not.toBe(a.assetId);
      });

      it("is the database, not the lookup, that refuses a duplicate", async () => {
        // Written as the OWNER, bypassing createAsset entirely.
        //
        // This test exists because dropping the index did NOT fail the
        // concurrent test below: three racing calls still produced one asset,
        // because the pre-insert lookup happened to win every time. That makes
        // the concurrent test a check on behaviour, not on the constraint — so
        // the constraint needs its own proof, the same way B6's does.
        const legalEntityId = await anEntity();
        const { assetId } = await createAsset(asset(legalEntityId, { name: "Ordinary Shares" }));

        await expect(
          owner.query(
            `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
             values ($1, $2, 'ORDINARY SHARES', 'equity_share', 1000000)`,
            [TENANT_ONE, legalEntityId],
          ),
        ).rejects.toThrow(/assets_tenant_entity_name_key/);

        const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
          TENANT_ONE,
        ]);
        expect(rows.map((r) => r.id)).toEqual([assetId]);
      });

      it("lets exactly one concurrent create win", async () => {
        // What actually happens, measured rather than assumed: all three calls
        // serialise on `findAssetByName`, so two take the lookup path and
        // return created:false. The insert-conflict catch in createAsset does
        // NOT run here — instrumenting it showed 0 hits in 15 runs, and
        // mutating its constraint name leaves this test green.
        //
        // So this asserts a behavioural guarantee (concurrent callers converge
        // on one asset), not the recovery path. That catch remains a safety net
        // for a race narrow enough that the lookup misses, and the suite does
        // not exercise it — stated here rather than implied, because a comment
        // claiming coverage that does not exist is worse than no comment.
        // The constraint itself is proven by the owner-level test above.
        const legalEntityId = await anEntity();
        const results = await Promise.all([
          createAsset(asset(legalEntityId)),
          createAsset(asset(legalEntityId)),
          createAsset(asset(legalEntityId)),
        ]);

        const ids = new Set(results.map((r) => r.assetId));
        expect(ids.size, "all three calls must name the same asset").toBe(1);
        expect(results.filter((r) => r.created)).toHaveLength(1);

        const { rows } = await owner.query(`select id from assets where tenant_id = $1`, [
          TENANT_ONE,
        ]);
        expect(rows).toHaveLength(1);
      });
    });

    it("refuses a non-positive supply before reaching the database", async () => {
      const legalEntityId = await anEntity();
      await expect(createAsset(asset(legalEntityId, { totalSupply: 0n }))).rejects.toThrow(
        InvalidRequestError,
      );
    });
  });

  describe("the reads are plural and tenant-scoped", () => {
    it("lists a tenant's entities and assets, and never another's", async () => {
      // Plural by construction (ADR-0012 is 1:N). The demo creates one asset;
      // that is a fact about the script, not about the shape, and a second is
      // an off-script flourish that has to just work.
      const mine = await anEntity(TENANT_ONE);
      await createAsset(asset(mine, { name: "Ordinary Shares" }));
      await createAsset(asset(mine, { name: "Series B Preference" }));

      const theirs = await anEntity(TENANT_TWO);
      await createAsset(asset(theirs, { tenantId: TENANT_TWO, name: "Their Shares" }));

      const entities = await listLegalEntities(TENANT_ONE);
      const assets = await listAssets(TENANT_ONE);
      expect(entities).toHaveLength(1);
      expect(assets.map((a) => a.name)).toEqual(["Ordinary Shares", "Series B Preference"]);
      expect(assets.every((a) => a.legalEntityId === mine)).toBe(true);

      const otherAssets = await listAssets(TENANT_TWO);
      expect(otherAssets.map((a) => a.name)).toEqual(["Their Shares"]);
    });

    it("returns empty lists for a tenant with nothing, not an error", async () => {
      expect(await listLegalEntities(TENANT_TWO)).toEqual([]);
      expect(await listAssets(TENANT_TWO)).toEqual([]);
    });
  });

  describe("membership: the actor must belong to the tenant", () => {
    it("refuses an outsider creating an entity", async () => {
      await expect(createLegalEntity(entity({ actorUserId: OUTSIDER }))).rejects.toThrow(
        InvalidRequestError,
      );
    });

    it("refuses an outsider creating an asset", async () => {
      const { legalEntityId } = await createLegalEntity(entity());
      await expect(
        createAsset({
          tenantId: TENANT_ONE,
          actorUserId: OUTSIDER,
          legalEntityId,
          name: "Ordinary Shares",
          instrumentType: "equity_share",
          totalSupply: 1_000n,
        }),
      ).rejects.toThrow(InvalidRequestError);
    });
  });

  describe("B9: one event each, with a deterministic reference", () => {
    async function events(type: string) {
      const { rows } = await owner.query(
        `select reference, payload from events where tenant_id = $1 and type = $2`,
        [TENANT_ONE, type],
      );
      return rows;
    }

    it("LegalEntityCreated: appended once, and de-duplicated on a repeat", async () => {
      const { legalEntityId } = await createLegalEntity(entity());
      await createLegalEntity(entity());

      const rows = await events("LegalEntityCreated");
      expect(rows).toHaveLength(1);
      expect(rows[0].reference).toBe(`legalEntity.created:${legalEntityId}`);
      expect(rows[0].payload.legalEntityId).toBe(legalEntityId);
    });

    it("AssetCreated: appended once, with supply serialised as a string", async () => {
      // WAS 9_007_199_254_740_993 — above 2^53, chosen so a JSON number would
      // visibly lose its last digit. Ruling 21 put a ceiling on the DECLARED
      // supply, and that value is now unreachable through this function, so the
      // test asserts at the largest supply anyone can declare.
      //
      // THE PROPERTY SHRANK, AND SAYING SO IS THE POINT. Above 2^53 is no longer
      // a case `createAsset` can be given, so this can no longer prove the
      // string form is load-bearing HERE — the ceiling proves it instead, by
      // making the lossy case unrepresentable. What this still pins is that the
      // payload carries a STRING rather than a number, which is the shape the
      // rest of the estate depends on and the thing a careless serialiser would
      // change. The >2^53 property still matters for money minor units, and is
      // asserted where those live.
      const { legalEntityId } = await createLegalEntity(entity());
      const { assetId } = await createAsset({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        legalEntityId,
        name: "Ordinary Shares",
        instrumentType: "equity_share",
        totalSupply: SUPPLY_CEILING,
      });

      const rows = await events("AssetCreated");
      expect(rows).toHaveLength(1);
      expect(rows[0].reference).toBe(`asset.created:${assetId}`);
      expect(rows[0].payload.totalSupply).toBe(SUPPLY_CEILING.toString());
      expect(
        typeof rows[0].payload.totalSupply,
        "a JSON number is what the string form exists to avoid",
      ).toBe("string");
    });
  });
});
