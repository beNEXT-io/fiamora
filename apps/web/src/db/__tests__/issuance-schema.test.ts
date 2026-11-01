import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  ASSET_B,
  ENTITY_A,
  ENTITY_B,
  TENANT_A,
  cleanup,
  ownerPool,
  plantDefaultPolicies,
  plantDefaultPolicy,
  seedIssuance,
  seedTwoTenants,
} from "./helpers";

/**
 * SPEC-0002 step 2 / ADR-0012 — the issuance schema, asserted against the
 * database rather than against schema.ts.
 *
 * schema.ts is a description; migrations 0007 and 0008 are what actually ran.
 * Reading the catalogue is the only way to know the two agree — and the
 * `chain_assets` re-point in particular went through a drop-and-add that a
 * TypeScript type would happily have described either way.
 *
 * These constraint tests DO attempt writes, unlike the security tests next
 * door. The mutation-free rule governs *privilege* properties, where a
 * regression makes the forbidden act succeed and corrupts the thing under test.
 * Here the refusal IS the assertion: if the constraint regresses the insert
 * lands, and the test fails having written one row to a table it seeds and
 * cleans anyway.
 */
describe("issuance schema (ADR-0012)", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
  });

  afterAll(async () => {
    await cleanup(owner);
    await owner.end();
  });

  /*
   * B14's `chain_assets` half is gone with the table (ADR-0014, migration 0012).
   * Nothing wrote to it, and it had already been re-pointed once — from
   * offering to asset — before any code touched it, which is the case ADR-0014
   * is built on.
   *
   * Worth naming rather than quietly deleting: of the four tests here, three
   * failed when the table disappeared and one PASSED — "has no offering_id
   * column" is vacuously true of a table that does not exist. A schema
   * assertion phrased as an absence cannot tell "the column is gone" from "the
   * table is gone", so it reported success about a thing it could no longer
   * see. The replacements in the chain slice assert presence and shape first.
   *
   * ADR-0012 still holds the design — one token per asset per chain, the
   * `chain_ref` naming — and it is re-asserted when the table returns with its
   * first writer.
   */

  describe("B14: offerings allocate from an asset", () => {
    it("has asset_id and tokens_offered, and no total_tokens", async () => {
      const { rows } = await owner.query(
        `select column_name from information_schema.columns
          where table_name = 'offerings'
            and column_name in ('asset_id','tokens_offered','total_tokens')
          order by column_name`,
      );
      expect(rows.map((r) => r.column_name)).toEqual(["asset_id", "tokens_offered"]);
    });
  });

  describe("ADR-0016: the ruleset library", () => {
    it("carries status, CHECK-constrained, defaulting to available", async () => {
      const { rows } = await owner.query(
        `select column_default, is_nullable from information_schema.columns
          where table_name = 'rulesets' and column_name = 'status'`,
      );
      expect(rows[0], "rulesets.status exists").toBeDefined();
      expect(rows[0].is_nullable).toBe("NO");
      expect(rows[0].column_default).toContain("available");

      const { rows: constraints } = await owner.query(
        `select con.conname from pg_constraint con
           join pg_class c on c.oid = con.conrelid
          where c.relname = 'rulesets' and con.contype = 'c'
            and pg_get_constraintdef(con.oid) like '%archived%'`,
      );
      expect(constraints.map((r) => r.conname)).toEqual(["rulesets_status_check"]);
    });

    it("refuses a status outside the ADR-0016 pair", async () => {
      // Rolled back, for the reason ADR-0015's proofs are: if the CHECK ever
      // regresses this insert SUCCEEDS, and an attempt-based test that writes
      // on regression corrupts the thing it is testing. Learned the hard way
      // here too — verifying this test could fail left a `status = 'active'`
      // row behind, which then blocked the constraint from being restored.
      const client = await owner.connect();
      try {
        await client.query("begin");
        await expect(
          client.query(
            `insert into rulesets (tenant_id, version, definition, status)
             values ($1, 'shape-check.1', '{}'::jsonb, 'active')`,
            [TENANT_A],
          ),
        ).rejects.toThrow(/rulesets_status_check/);
      } finally {
        await client.query("rollback").catch(() => {});
        client.release();
      }
    });

    it("has no one-active index, because there is no active", async () => {
      // B6's index is gone (migration 0014). Asserted as an absence rather than
      // left implicit: its successor proofs are the CHECK above and "archived is
      // not selectable" in the module layer, and someone re-adding a
      // one-active constraint would be reversing the decision, not fixing a gap.
      const { rows } = await owner.query(
        `select indexname from pg_indexes
          where tablename = 'rulesets' and indexname = 'rulesets_one_active_per_tenant'`,
      );
      expect(rows).toEqual([]);
    });

    it("keeps the version index, which every pin depends on", async () => {
      // The one index that must NOT have gone with it: a pinned version has to
      // resolve to exactly one definition, forever.
      const { rows } = await owner.query(
        `select indexname from pg_indexes
          where tablename = 'rulesets' and indexname = 'rulesets_tenant_version_key'`,
      );
      expect(rows).toHaveLength(1);
    });

    it("carries a nullable label", async () => {
      const { rows } = await owner.query(
        `select is_nullable from information_schema.columns
          where table_name = 'rulesets' and column_name = 'label'`,
      );
      expect(rows[0]?.is_nullable).toBe("YES");
    });

    it("left no row without a status", async () => {
      const { rows } = await owner.query(
        `select count(*)::int as unset from rulesets where status is null`,
      );
      expect(rows[0].unset).toBe(0);
    });
  });

  describe("ADR-0015: cross-tenant references are unrepresentable", () => {
    /*
     * Constraint proofs, run as the owner — which is BYPASSRLS — and therefore
     * deliberately past both the module layer and RLS. That is the only level
     * at which they mean anything: `WITH CHECK` already pins `tenant_id` for
     * app-role writes, and `createOffering` looks its parents up under tenant
     * context first, so a test driven through the app would pass whether or not
     * the constraint existed. Proved: reverting the composite FKs to plain ones
     * leaves every behavioural test green and fails exactly these.
     *
     * EVERY ATTEMPT ROLLS BACK. These are attempt-based, which the file's
     * header permits for constraint properties — but the attempts here are
     * different in kind from the ones above. A regression does not merely leave
     * a stray row in a seeded table: it leaves an INVISIBLE one, in the exact
     * class ADR-0015 exists to prevent, that no tenant context can ever select
     * and therefore no cleanup can find by tenant.
     *
     * That is not hypothetical. Mutating the schema to check these tests could
     * fail left two such rows behind and then blocked the constraint from being
     * restored. So the write is wrapped in a transaction that always rolls
     * back, which keeps CLAUDE.md workflow rule 3 satisfied — the test cannot
     * corrupt the thing it is testing — while still proving the constraint
     * rather than the code path.
     */

    /** Attempts `sql` inside a transaction that is always rolled back, and
     *  asserts the database refused it. */
    async function refuses(sql: string, params: unknown[], pattern: RegExp) {
      const client = await owner.connect();
      try {
        await client.query("begin");
        await expect(client.query(sql, params)).rejects.toThrow(pattern);
      } finally {
        await client.query("rollback").catch(() => {});
        client.release();
      }
    }

    /** TENANT_A's seeded marketplace. Looked up rather than pinned to a
     *  constant: `seedTwoTenants` lets the database generate the id, and adding
     *  a fixture constant for one assertion is more coupling than it is worth. */
    async function marketplaceA(): Promise<string> {
      const { rows } = await owner.query<{ id: string }>(
        `select id from marketplaces where tenant_id = $1 limit 1`,
        [TENANT_A],
      );
      const marketplace = rows[0];
      if (!marketplace) throw new Error("TENANT_A has no seeded marketplace");
      return marketplace.id;
    }

    it("refuses an asset whose legal entity belongs to another tenant", async () => {
      // ENTITY_B belongs to TENANT_B. Before ADR-0015 this insert SUCCEEDED:
      // referential integrity runs as the table owner and does not consult RLS,
      // so the single-column FK only ever asked "does this entity exist".
      await refuses(
        `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1, $2, 'cross-tenant asset', 'equity_share', 1000)`,
        [TENANT_A, ENTITY_B],
        /assets_tenant_legal_entity_fk|violates foreign key/i,
      );
    });

    it("refuses an offering whose asset belongs to another tenant", async () => {
      await refuses(
        `insert into offerings (tenant_id, asset_id, marketplace_id, name,
                                price_per_token_minor, currency, tokens_offered)
         values ($1, $2, $3, 'cross-tenant offering', 1250, 'GBP', 10)`,
        [TENANT_A, ASSET_B, await marketplaceA()],
        /offerings_tenant_asset_fk|violates foreign key/i,
      );
    });

    it("refuses a row whose tenant_id names no tenant at all", async () => {
      // The invisible-row class. Without the FK this row is written
      // successfully and is then unreachable forever, because no tenant context
      // will ever match it and nothing will read it back to notice.
      await refuses(
        `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction)
         values ('00000000-0000-4000-8000-000000000000', 'ghost', 'company', 'GB')`,
        [],
        /legal_entities_tenant_id_tenants_id_fk|violates foreign key/i,
      );
    });

    it("still accepts the same-tenant versions", async () => {
      // Discrimination, not mere rejection: without this the three above would
      // pass just as happily against a constraint that refused everything.
      // Rolled back too, so the suite's row counts are untouched either way.
      const client = await owner.connect();
      try {
        await client.query("begin");
        const inserted = await client.query<{ id: string }>(
          `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
           values ($1, $2, 'same-tenant asset', 'equity_share', 1000) returning id`,
          [TENANT_A, ENTITY_A],
        );
        const asset = inserted.rows[0];
        if (!asset) throw new Error("the same-tenant asset insert returned no row");
        // W4 (addendum 1, A): its v1, as every planted asset carries — rolled back with it.
        await plantDefaultPolicy(client, { tenantId: TENANT_A, assetId: asset.id });

        await expect(
          client.query(
            `insert into offerings (tenant_id, asset_id, marketplace_id, name,
                                    price_per_token_minor, currency, tokens_offered)
             values ($1, $2, $3, 'same-tenant offering', 1250, 'GBP', 10)`,
            [TENANT_A, asset.id, await marketplaceA()],
          ),
        ).resolves.toBeTruthy();
      } finally {
        await client.query("rollback").catch(() => {});
        client.release();
      }
    });
  });

  describe("invariant 4: an asset carries the currency it is denominated in", () => {
    it("is char(3), not null, and defaults to the operating currency", async () => {
      const { rows } = await owner.query(
        `select data_type, character_maximum_length, is_nullable, column_default
           from information_schema.columns
          where table_name = 'assets' and column_name = 'denomination_currency'`,
      );
      expect(rows[0], "assets.denomination_currency exists").toBeDefined();
      expect(rows[0].data_type).toBe("character");
      expect(rows[0].character_maximum_length).toBe(3);
      // NOT NULL matters more than the default: a nullable column would let a
      // row exist whose offerings have no currency to be checked against, and
      // invariant 4 would have nothing to compare.
      expect(rows[0].is_nullable).toBe("NO");
      expect(rows[0].column_default).toContain("GBP");
    });

    it("backfilled the rows that existed before it did", async () => {
      // The migration is ADD COLUMN with a DEFAULT, so this is what stops an
      // older asset sitting there with no denomination for the guard to read.
      const { rows } = await owner.query(
        `select count(*)::int as unset from assets where denomination_currency is null`,
      );
      expect(rows[0].unset).toBe(0);
    });

    it("is CHECK-constrained to the shape of an ISO 4217 code", async () => {
      const { rows } = await owner.query(
        `select con.conname
           from pg_constraint con
           join pg_class c on c.oid = con.conrelid
           join pg_attribute a on a.attrelid = c.oid and a.attnum = any(con.conkey)
          where c.relname = 'assets' and con.contype = 'c'
            and a.attname = 'denomination_currency'`,
      );
      expect(rows.map((r) => r.conname)).toEqual(["assets_denomination_currency_shape"]);
    });

    it("refuses a code that is not three uppercase letters", async () => {
      // Case matters because `char` keeps whatever it is handed, and 'gbp'
      // compared against 'GBP' is two currencies to anything reading the column
      // raw. This is what makes `normaliseStoredCurrency` in `platform`
      // defence-in-depth rather than the only wall.
      //
      // 'GB ' is here because `char(3)` pads to width: a two-letter code does
      // not become a short string, it becomes a padded one, and a regex written
      // without anchors would have let it through.
      for (const bad of ["gbp", "GB", "GB ", "G8P", "", "£££"]) {
        await expect(
          owner.query(
            `insert into assets (tenant_id, legal_entity_id, name, instrument_type,
                                 total_supply, denomination_currency)
             values ($1, $2, $3, 'equity_share', 1000, $4)`,
            [TENANT_A, ENTITY_A, `shape-check-${bad || "empty"}`, bad],
          ),
          `denomination_currency = ${JSON.stringify(bad)}`,
        ).rejects.toThrow(/assets_denomination_currency_shape|value too long/);
      }
    });

    it("accepts a well-formed code the registry has never heard of", async () => {
      // The division of labour, asserted rather than described. The constraint
      // knows the SHAPE of a currency code; only `ledger`'s registry knows the
      // SET, and `createAsset` is where that is enforced (see the platform
      // tests, where 'XYZ' is refused with UnknownCurrencyError).
      //
      // Deliberate: a CHECK listing the six known codes would be a second copy
      // of the registry, and adding a currency would become a migration rather
      // than an application decision.
      await expect(
        owner.query(
          `insert into assets (tenant_id, legal_entity_id, name, instrument_type,
                               total_supply, denomination_currency)
           values ($1, $2, 'shape-check-unknown', 'equity_share', 1000, 'XYZ')`,
          [TENANT_A, ENTITY_A],
        ),
      ).resolves.toBeTruthy();
      // W4 (addendum 1, A): its v1, as every planted asset carries — and gone before it.
      await plantDefaultPolicies(owner, [TENANT_A]);

      await owner.query(`delete from asset_policies where asset_id in (select id from assets where name = 'shape-check-unknown')`);
      await owner.query(`delete from assets where name = 'shape-check-unknown'`);
    });
  });

  describe("entity uniqueness: one registration, per jurisdiction, per tenant", () => {
    const insertEntity = `insert into legal_entities
      (tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
      values ($1, $2, 'company', $3, $4)`;

    it("refuses the same registration ref twice in one jurisdiction", async () => {
      // ENTITY_A is seeded as GB/00000001.
      await expect(
        owner.query(insertEntity, [TENANT_A, "A Holdings Ltd (again)", "GB", "00000001"]),
      ).rejects.toThrow(/legal_entities_tenant_jurisdiction_registration_key/);
    });

    it("allows the same ref under a different jurisdiction", async () => {
      // A company number is only unique within the register that issued it —
      // which is why jurisdiction is part of the key rather than an attribute.
      await owner.query(insertEntity, [TENANT_A, "A Holdings SARL", "FR", "00000001"]);
    });

    it("allows many natural persons, who have no registration ref", async () => {
      // Partial index: NULLs are not equal to each other in Postgres, but a
      // non-partial unique index would still be the wrong statement of intent.
      const insertPerson = `insert into legal_entities
        (tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
        values ($1, $2, 'natural_person', 'GB', null)`;
      await owner.query(insertPerson, [TENANT_A, "Ada Lovelace"]);
      await owner.query(insertPerson, [TENANT_A, "Alan Turing"]);

      const { rows } = await owner.query(
        `select count(*)::int as n from legal_entities
          where tenant_id = $1 and registration_ref is null`,
        [TENANT_A],
      );
      expect(rows[0].n).toBe(2);
    });
  });

  describe("B15: a LegalEntity is a record, not a verification", () => {
    it("is created unverified", async () => {
      const { rows } = await owner.query(
        `select verification_status from legal_entities where id = $1`,
        [ENTITY_A],
      );
      expect(rows[0].verification_status).toBe("unverified");
    });

    it("refuses a status the compliance module has not defined", async () => {
      // entity_kind and verification_status carry CHECK constraints as well as
      // TS unions: the union is compile-time only, and this column will one day
      // be written by a service across an RPC that TypeScript never sees.
      await expect(
        owner.query(`update legal_entities set verification_status = 'probably_fine' where id = $1`, [
          ENTITY_A,
        ]),
      ).rejects.toThrow(/legal_entities_verification_status_check/);
    });

    it("refuses an entity kind outside the ADR-0012 list", async () => {
      await expect(
        owner.query(
          `insert into legal_entities (tenant_id, legal_name, entity_kind, jurisdiction)
           values ($1, 'Sole Trader Bob', 'sole_trader', 'GB')`,
          [TENANT_A],
        ),
      ).rejects.toThrow(/legal_entities_entity_kind_check/);
    });
  });

  describe("B17: one issuer, one asset class per display name", () => {
    it("has a unique expression index on the case-folded name", async () => {
      // Read from the catalogue, not assumed: an index that exists but is not
      // unique, or is on `name` rather than `lower(name)`, would let the rule be
      // satisfied by spelling — and both mistakes look identical in schema.ts.
      const { rows } = await owner.query(
        `select i.indisunique, pg_get_indexdef(i.indexrelid) as def
           from pg_index i
           join pg_class c on c.oid = i.indexrelid
          where c.relname = 'assets_tenant_entity_name_key'`,
      );
      expect(rows, "assets_tenant_entity_name_key should exist").toHaveLength(1);
      expect(rows[0].indisunique).toBe(true);
      expect(rows[0].def).toMatch(/lower\(name\)/);
      expect(rows[0].def).toMatch(/tenant_id/);
      expect(rows[0].def).toMatch(/legal_entity_id/);
    });

    it("leaves the surrogate primary key alone — this is not a composite key", async () => {
      const { rows } = await owner.query(
        `select a.attname
           from pg_index i
           join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
          where i.indrelid = 'assets'::regclass and i.indisprimary`,
      );
      expect(rows.map((r) => r.attname)).toEqual(["id"]);
    });
  });

  describe("assets: supply is positive and the instrument is known", () => {
    it("refuses a zero or negative total supply", async () => {
      await expect(
        owner.query(
          `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
           values ($1, $2, 'Nothing', 'equity_share', 0)`,
          [TENANT_A, ENTITY_A],
        ),
      ).rejects.toThrow(/assets_total_supply_positive/);
    });

    it("refuses an instrument type outside the ADR-0012 list", async () => {
      await expect(
        owner.query(
          `insert into assets (tenant_id, legal_entity_id, name, instrument_type, total_supply)
           values ($1, $2, 'Mystery', 'derivative', 1000)`,
          [TENANT_A, ENTITY_A],
        ),
      ).rejects.toThrow(/assets_instrument_type_check/);
    });
  });
});
