import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  ASSET_A,
  ENTITY_A,
  TENANT_A,
  cleanup,
  ownerPool,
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

  describe("B14: chain_assets belongs to the Asset, not to an offering", () => {
    it("has no offering_id column", async () => {
      const { rows } = await owner.query(
        `select column_name from information_schema.columns
          where table_name = 'chain_assets' and column_name = 'offering_id'`,
      );
      expect(rows, "chain_assets.offering_id should be gone (ADR-0012)").toHaveLength(0);
    });

    it("carries the on-chain ticker as chain_ref, a text column", async () => {
      const { rows } = await owner.query(
        `select data_type from information_schema.columns
          where table_name = 'chain_assets' and column_name = 'chain_ref'`,
      );
      expect(rows[0]?.data_type).toBe("text");
    });

    it("references assets via a uuid asset_id", async () => {
      // The rename's whole point: `asset_id` had to stop meaning "ticker"
      // before it could mean "the Asset this token represents".
      const { rows } = await owner.query(
        `select c.data_type, ccu.table_name as references_table
           from information_schema.columns c
           left join information_schema.key_column_usage kcu
             on kcu.table_name = c.table_name and kcu.column_name = c.column_name
           left join information_schema.referential_constraints rc
             on rc.constraint_name = kcu.constraint_name
           left join information_schema.constraint_column_usage ccu
             on ccu.constraint_name = rc.unique_constraint_name
          where c.table_name = 'chain_assets' and c.column_name = 'asset_id'`,
      );
      expect(rows[0]?.data_type).toBe("uuid");
      expect(rows[0]?.references_table, "asset_id should reference assets").toBe("assets");
    });

    it("allows one token per asset per chain, and refuses a second", async () => {
      const insert = `insert into chain_assets (tenant_id, asset_id, chain, chain_ref)
                      values ($1, $2, 'polymesh-testnet', $3)`;
      await owner.query(insert, [TENANT_A, ASSET_A, "ACME1"]);

      // Same asset, same chain, different ticker — still one token.
      await expect(owner.query(insert, [TENANT_A, ASSET_A, "ACME2"])).rejects.toThrow(
        /chain_assets_asset_chain_key/,
      );

      // Same asset on a different chain is a different token, and allowed.
      await owner.query(
        `insert into chain_assets (tenant_id, asset_id, chain, chain_ref)
         values ($1, $2, 'polymesh-mainnet', 'ACME1')`,
        [TENANT_A, ASSET_A],
      );
    });
  });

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
