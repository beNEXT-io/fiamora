import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  InvalidRequestError,
  OfferingAssetNotOnChainError,
  OfferingCurrencyMismatchError,
  OfferingNameTakenError,
  SupplyExceededError,
  UnknownAssetError,
  UnknownMarketplaceError,
  createAsset,
  createLegalEntity,
  createOffering,
  listOfferings,
  publishOffering,
} from "../index";
import {
  RulesetNotSelectableError,
  UnknownRulesetError,
  archiveRuleset,
  compileRuleset,
} from "@/modules/compliance";
import { ON_CHAIN_SPANS, appPool, ownerPool, plantChainHalf } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";

/**
 * PUBLISHING STANDS ON AN ASSET THAT IS ON CHAIN (desk chore 10): every describe below that publishes runs under the
 * gate only, because the asset's on-chain id is planted under the gate only (R-6), and says so in its title.
 */
const GATE_ONLY = " — under the gate only: a publish stands on an asset on chain, whose id is planted under the gate (R-6)";

/**
 * SPEC-0002 step 5 — offerings: B4, B7, B8, B13 and the last two events of B9.
 *
 * Real Postgres as `fiamora_app`. The invariant that matters here is not
 * arithmetic — it is that two publishes racing for the same asset's remaining
 * supply cannot both win. That is a property of a row lock, so it can only be
 * demonstrated against a real database with real concurrent transactions.
 */

const TENANT_ONE = "1111aaaa-1111-4111-8111-111111111111";
const TENANT_TWO = "2222bbbb-2222-4222-8222-222222222222";
const ACTOR = "3333cccc-3333-4333-8333-333333333333";
const OUTSIDER = "4444dddd-4444-4444-8444-444444444444";

/**
 * The requirement every publish states since SPEC-0005 W1 — a switch and the
 * regime in words, required with no default. Not required, so each test
 * below refuses or passes for its own reason and not for this one.
 */
const NOT_REQUIRED = {
  mediatorRequired: false,
  mediatorRequirementReason: "this offering's regime asks for no review of a subscription",
} as const;

describe("offerings", () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  async function reset() {
    const tenants = [[TENANT_ONE, TENANT_TWO]];
    await owner.query(`delete from events where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from offerings where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from chain_assets where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from asset_policies where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from assets where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from legal_entities where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from rulesets where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from marketplaces where tenant_id = any($1::uuid[])`, tenants);
    await owner.query(`delete from memberships where user_id = any($1::uuid[])`, [
      [ACTOR, OUTSIDER],
    ]);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, tenants);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[ACTOR, OUTSIDER]]);
  }

  /** Marketplace ids, seeded per tenant. */
  const MARKET_ONE = "aaaa0001-0000-4000-8000-000000000001";
  const MARKET_TWO = "aaaa0002-0000-4000-8000-000000000002";

  beforeEach(async () => {
    await reset();
    await owner.query(
      `insert into tenants (id, name, slug) values ($1,'off-one','off-tenant-one'), ($2,'off-two','off-tenant-two')`,
      [TENANT_ONE, TENANT_TWO],
    );
    await owner.query(
      `insert into users (id, email) values ($1,'off-actor@example.com'), ($2,'off-outsider@example.com')`,
      [ACTOR, OUTSIDER],
    );
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1,$3,'owner'), ($2,$3,'owner')`,
      [TENANT_ONE, TENANT_TWO, ACTOR],
    );
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$3,'M One','off-m-one'), ($2,$4,'M Two','off-m-two')`,
      [MARKET_ONE, MARKET_TWO, TENANT_ONE, TENANT_TWO],
    );
  });

  afterEach(reset);

  afterAll(async () => {
    await app.end();
    await owner.end();
  });

  /**
   * THIS FILE'S ON-CHAIN IDS (desk chore 10): the next of `ON_CHAIN_SPANS.offerings`, one per asset given a half, never
   * reused in a run — the span asserted, so a run long enough to leave it fails here rather than on another's id.
   */
  let nextOnChainId: number = ON_CHAIN_SPANS.offerings.from;
  async function onChain(tenantId: string, assetId: string): Promise<number> {
    const onChainAssetId = nextOnChainId++;
    if (onChainAssetId > ON_CHAIN_SPANS.offerings.to) throw new Error(`offerings.test has used its on-chain span (ON_CHAIN_SPANS.offerings)`);
    await plantChainHalf(owner, { tenantId, assetId, onChainAssetId });
    return onChainAssetId;
  }

  /**
   * An asset of `supply` tokens, for the given tenant — ON CHAIN under the gate (desk chore 10: a publish stands on a
   * complete chain half with its id), so each test below refuses or passes for its own reason and not for that one.
   */
  async function anAsset(
    supply: bigint,
    tenantId = TENANT_ONE,
    denominationCurrency?: string,
  ): Promise<string> {
    const { legalEntityId } = await createLegalEntity({
      tenantId,
      actorUserId: ACTOR,
      legalName: "Acme Holdings Ltd",
      entityKind: "company",
      jurisdiction: "GB",
      registrationRef: tenantId.slice(0, 8),
    });
    const { assetId } = await createAsset({
      tenantId,
      actorUserId: ACTOR,
      legalEntityId,
      name: "Ordinary Shares",
      instrumentType: "equity_share",
      totalSupply: supply,
      denominationCurrency,
    });
    if (UNDER_GATE) await onChain(tenantId, assetId);
    return assetId;
  }

  /**
   * A draft named "Series A" unless told otherwise. Tests that publish TWO
   * offerings of one asset name the second differently, because P42 refuses a
   * second LIVE offering under a name the asset already has live — and those
   * tests are about supply or rulesets, not names. The name refusal has its own
   * describe below, where the collision is the point.
   */
  async function aDraft(
    assetId: string,
    tokens: bigint,
    tenantId = TENANT_ONE,
    name = "Series A",
  ) {
    const { offeringId } = await createOffering({
      tenantId,
      actorUserId: ACTOR,
      assetId,
      marketplaceId: tenantId === TENANT_ONE ? MARKET_ONE : MARKET_TWO,
      name,
      pricePerToken: "12.50",
      tokensOffered: tokens,
    });
    return offeringId;
  }

  /** Compiles a ruleset into the library and returns its version. Nothing is
   *  activated — under ADR-0016 there is nothing to activate. */
  async function aRuleset(tenantId = TENANT_ONE, jurisdictions = ["GB"]): Promise<string> {
    const { version } = await compileRuleset({
      tenantId,
      actorUserId: ACTOR,
      allowedJurisdictions: jurisdictions,
      investorCategories: ["professional"],
      minInvestment: { minor: "50000", currency: "GBP" },
      maxInvestment: { minor: "10000000", currency: "GBP" },
    });
    return version;
  }

  describe("B4: created as a draft, scoped to its tenant", () => {
    it("persists price in minor units, from pounds", async () => {
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      const { rows } = await owner.query(
        `select status, price_per_token_minor, currency, tokens_offered, ruleset_version
           from offerings where id = $1`,
        [offeringId],
      );
      expect(rows[0].status).toBe("draft");
      // "12.50" entered, 1250 stored. Iron rule #1's whole point.
      expect(BigInt(rows[0].price_per_token_minor)).toBe(1250n);
      expect(rows[0].currency).toBe("GBP");
      expect(rows[0].ruleset_version).toBeNull();
    });

    it("lists the tenant's own offerings, drafts included", async () => {
      const assetId = await anAsset(1000n);
      await aDraft(assetId, 100n);

      const mine = await listOfferings(TENANT_ONE);
      expect(mine).toHaveLength(1);
      expect(mine[0]?.status).toBe("draft");

      const theirs = await listOfferings(TENANT_TWO);
      expect(theirs, "another tenant sees none of it").toHaveLength(0);
    });

    it("is invisible to another tenant at the database, as fiamora_app", async () => {
      const assetId = await anAsset(1000n);
      await aDraft(assetId, 100n);

      const client = await app.connect();
      try {
        await client.query("reset all");
        await client.query(`select set_config('app.tenant_id', $1, false)`, [TENANT_TWO]);
        const { rows } = await client.query(`select id from offerings`);
        expect(rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });

    it("refuses an asset belonging to another tenant", async () => {
      // Same FK/RLS gap createAsset guards: PostgreSQL runs referential
      // integrity as the table owner and does not consult RLS.
      const foreign = await anAsset(1000n, TENANT_TWO);
      await expect(aDraft(foreign, 100n)).rejects.toThrow(UnknownAssetError);
    });

    it("refuses a marketplace belonging to another tenant", async () => {
      const assetId = await anAsset(1000n);
      await expect(
        createOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          assetId,
          marketplaceId: MARKET_TWO,
          name: "Series A",
          pricePerToken: "12.50",
          tokensOffered: 100n,
        }),
      ).rejects.toThrow(UnknownMarketplaceError);
    });

    it("refuses a price that is not money", async () => {
      const assetId = await anAsset(1000n);
      await expect(
        createOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          assetId,
          marketplaceId: MARKET_ONE,
          name: "Series A",
          pricePerToken: "12.345",
          tokensOffered: 100n,
        }),
      ).rejects.toThrow(/at most 2 decimal places/);
    });

    it("refuses a currency the platform does not settle", async () => {
      const assetId = await anAsset(1000n);
      await expect(
        createOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          assetId,
          marketplaceId: MARKET_ONE,
          name: "Series A",
          pricePerToken: "12.50",
          currency: "EUR",
          tokensOffered: 100n,
        }),
      ).rejects.toThrow(InvalidRequestError);
    });

    it("refuses an outsider", async () => {
      const assetId = await anAsset(1000n);
      await expect(
        createOffering({
          tenantId: TENANT_ONE,
          actorUserId: OUTSIDER,
          assetId,
          marketplaceId: MARKET_ONE,
          name: "Series A",
          pricePerToken: "12.50",
          tokensOffered: 100n,
        }),
      ).rejects.toThrow(InvalidRequestError);
    });
  });

  describe.runIf(UNDER_GATE)(`B8 under ADR-0016: three refusals, not one${GATE_ONLY}`, () => {
    /*
     * B8 was "publishing with no active ruleset is refused". With rulesets a
     * library and selection explicit, that one refusal becomes three, and they
     * are kept apart because each sends an operator somewhere different: you
     * did not choose; that version does not exist; that version is off the
     * shelf. Collapsing them would make the third — which is a live race with
     * another tab — look like a typo.
     */
    it("refuses a publish that names no ruleset", async () => {
      await aRuleset();
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId,
          rulesetVersion: "",
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(InvalidRequestError);

      const { rows } = await owner.query(`select status from offerings where id = $1`, [offeringId]);
      expect(rows[0].status, "the refused publish must not have changed status").toBe("draft");
    });

    it("refuses a version that does not exist", async () => {
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId,
          rulesetVersion: "1999-01-01.1",
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(UnknownRulesetError);
    });

    it("refuses a version that has been archived", async () => {
      // The render-versus-submit race the gate exists for: this page offered
      // the version, someone archived it, and the submit arrives anyway. Closed
      // because the check runs at publish rather than at render.
      const ruleset = await aRuleset();
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: ruleset });
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId,
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(RulesetNotSelectableError);

      const { rows } = await owner.query(`select status from offerings where id = $1`, [offeringId]);
      expect(rows[0].status).toBe("draft");
    });

    it("refuses another tenant's version", async () => {
      // Version strings are per tenant and collide by design — two operators
      // compiling on the same day both get `.1`. Without tenant scoping in the
      // gate, one tenant could publish against another's rules.
      const theirs = await aRuleset(TENANT_TWO, ["FR"]);
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      await owner.query(`delete from rulesets where tenant_id = $1`, [TENANT_ONE]);

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId,
          rulesetVersion: theirs,
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(UnknownRulesetError);
    });
  });

  /*
   * DESK CHORE 10 (stops 2 and 7; addendum 1, B): A DRAFT PUBLISHES ONLY ON AN ASSET THAT IS ON CHAIN — the settle
   * interlock's own question, asked at publication. Four states refused by name, each spoiled from a complete half as
   * `seam.test.ts` spoils settle's, so each half of the predicate is proven at this door too; one admitted. After each
   * refusal the draft is a draft, unpinned, and no `OfferingPublished` was written.
   */
  describe.runIf(UNDER_GATE)(`desk chore 10: a draft publishes only on an asset that is on chain${GATE_ONLY}`, () => {
    const states = [
      { why: "no chain row — never tokenised", spoil: `delete from chain_assets where asset_id = $1` },
      { why: "registering, no id — the burst in flight", spoil: `update chain_assets set burst_state = 'registering', on_chain_asset_id = null where asset_id = $1` },
      { why: "an id, not yet minted — the #116 state", spoil: `update chain_assets set burst_state = 'minting' where asset_id = $1` },
      { why: "complete with no id — the smoke's row before this chore", spoil: `update chain_assets set on_chain_asset_id = null where asset_id = $1` },
    ] as const;
    const publishedEvents = async (offeringId: string): Promise<number> =>
      (await owner.query(`select 1 from events where stream = $1 and type = 'OfferingPublished'`, [`offering:${offeringId}`])).rows.length;

    for (const state of states) {
      it(`refuses by name on an asset whose chain half is not complete: ${state.why}`, async () => {
        const ruleset = await aRuleset();
        const assetId = await anAsset(1000n);
        await owner.query(state.spoil, [assetId]);
        const offeringId = await aDraft(assetId, 100n);
        const refused = publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED });
        await expect(refused).rejects.toBeInstanceOf(OfferingAssetNotOnChainError);
        await expect(refused).rejects.toMatchObject({ offeringId, assetId });
        const { rows } = await owner.query(`select status, ruleset_version from offerings where id = $1`, [offeringId]);
        expect(rows[0], "the refused draft is a draft, unpinned").toEqual({ status: "draft", ruleset_version: null });
        expect(await publishedEvents(offeringId), "no OfferingPublished").toBe(0);
      });
    }

    it("admits a publish on an asset whose burst completed with its on-chain id", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);
      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).resolves.toMatchObject({ offeringId, rulesetVersion: ruleset });
      const { rows } = await owner.query(`select status from offerings where id = $1`, [offeringId]);
      expect(rows[0]).toEqual({ status: "live" });
      expect(await publishedEvents(offeringId)).toBe(1);
    });

    // THE ORDERINGS THE GATE RELIES ON, PINNED (desk chore 10's review): before the ruleset is read, and before the
    // *already live* branch — so moving the question later would turn these red.
    it("asks before the shelf: an unknown or an archived ruleset on an asset not on chain is refused as not on chain — the asset's fact first", async () => {
      const archived = await aRuleset();
      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: archived });
      const assetId = await anAsset(1000n);
      await owner.query(`delete from chain_assets where asset_id = $1`, [assetId]);
      const offeringId = await aDraft(assetId, 100n);
      for (const rulesetVersion of ["1999-01-01.1", archived]) {
        await expect(
          publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion, ...NOT_REQUIRED }),
          rulesetVersion,
        ).rejects.toBeInstanceOf(OfferingAssetNotOnChainError);
      }
    });

    it("asks before the *already live* branch: a repeat for an offering put live before the gate, on an asset not on chain, is refused by name — its pin untouched (addendum 1, K)", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      await owner.query(`delete from chain_assets where asset_id = $1`, [assetId]);
      const offeringId = await aDraft(assetId, 100n);
      // LIVE BEFORE THE GATE, by the owner's hand — Series C's state.
      await owner.query(
        `update offerings set status = 'live', ruleset_version = $2, mediator_required = false, mediator_requirement_reason = $3 where id = $1`,
        [offeringId, ruleset, NOT_REQUIRED.mediatorRequirementReason],
      );
      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).rejects.toBeInstanceOf(OfferingAssetNotOnChainError);
      const { rows } = await owner.query(`select status, ruleset_version from offerings where id = $1`, [offeringId]);
      expect(rows[0]).toEqual({ status: "live", ruleset_version: ruleset });
    });

    // RULE 16 (desk chore 10's review): the question picks among a tenant's chain rows, so a SIBLING ON CHAIN stands
    // beside the asset asked about — planted FIRST and the tenant's only row, so a read that lost its asset filter
    // would reach it whatever its plan — and lends the asset nothing.
    it("asks about THIS asset alone: a sibling of the same tenant, on chain and planted first, does not lend an asset with no half its own", async () => {
      const ruleset = await aRuleset();
      const { legalEntityId } = await createLegalEntity({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        legalName: "Acme Holdings Ltd",
        entityKind: "company",
        jurisdiction: "GB",
        registrationRef: TENANT_ONE.slice(0, 8),
      });
      const { assetId: sibling } = await createAsset({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        legalEntityId,
        name: "Decoy Preference Shares",
        instrumentType: "equity_share",
        totalSupply: 1000n,
      });
      await onChain(TENANT_ONE, sibling);
      const assetId = await anAsset(1000n);
      await owner.query(`delete from chain_assets where asset_id = $1`, [assetId]);
      const { rows: halves } = await owner.query(`select asset_id from chain_assets where tenant_id = $1`, [TENANT_ONE]);
      expect(halves, "the sibling's half is the tenant's only chain row").toEqual([{ asset_id: sibling }]);
      const offeringId = await aDraft(assetId, 100n);
      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).rejects.toBeInstanceOf(OfferingAssetNotOnChainError);
    });
  });

  describe.runIf(UNDER_GATE)(`ADR-0016: eligibility rides the offering, not the tenant${GATE_ONLY}`, () => {
    it("publishes two offerings of one asset under different rulesets", async () => {
      // The reason ADR-0016 exists. One instrument, two tranches, two investor
      // classes — an HNW round beside an approved-retail round. Under the old
      // model this was unrepresentable: whatever was active applied to both.
      const professional = await aRuleset(TENANT_ONE, ["GB"]);
      const wider = await aRuleset(TENANT_ONE, ["GB", "IE"]);
      expect(wider).not.toBe(professional);

      const assetId = await anAsset(1000n);
      const trancheA = await aDraft(assetId, 100n);
      const trancheB = await aDraft(assetId, 200n, TENANT_ONE, "Series A — retail");

      await publishOffering({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        offeringId: trancheA,
        rulesetVersion: professional,
        ...NOT_REQUIRED,
      });
      await publishOffering({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        offeringId: trancheB,
        rulesetVersion: wider,
        ...NOT_REQUIRED,
      });

      const { rows } = await owner.query(
        `select id, ruleset_version from offerings where asset_id = $1 order by tokens_offered`,
        [assetId],
      );
      expect(rows.map((r) => r.ruleset_version)).toEqual([professional, wider]);
    });

    it("keeps a live offering's pin after its ruleset is archived", async () => {
      // Archiving is a shelf, not a bin. A published offering's judgment stays
      // answerable forever — which is the property that lets archiving be safe
      // at all.
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);
      await publishOffering({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        offeringId,
        rulesetVersion: ruleset,
        ...NOT_REQUIRED,
      });

      await archiveRuleset({ tenantId: TENANT_ONE, actorUserId: ACTOR, version: ruleset });

      const { rows } = await owner.query(`select ruleset_version from offerings where id = $1`, [
        offeringId,
      ]);
      expect(rows[0].ruleset_version).toBe(ruleset);
    });
  });

  /**
   * P42 — ONE PUBLISHED NAME PER ASSET: live, paused or completed.
   *
   * The panel lists offerings as `<STATUS> <name> <asset>`; two offerings of
   * one asset under one name are indistinguishable on it, and every statement
   * that cites an offering by name becomes ambiguous — the same defect B17
   * refuses for assets. Refused at PUBLISH, not at draft: drafts sketch,
   * publishing enforces (the doctrine the Σ check already follows), so an
   * operator may keep two "Series A" drafts and must rename one before the
   * second is published.
   *
   * Compared after `tidyName` AND case-folding, so "  series   a " collides
   * with "Series A" — the pair that diverges most from a byte-equal check.
   * The rule is PUBLISHED, not live: a paused offering still holds its name,
   * and so does a COMPLETED one, whose name is on every order it produced.
   */
  describe.runIf(UNDER_GATE)(`P42: one published name per asset — live, paused or completed${GATE_ONLY}`, () => {
    const publish = (offeringId: string, rulesetVersion: string) =>
      publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion, ...NOT_REQUIRED });

    it("refuses a second live offering of the asset under the same name, however cased or spaced", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const first = await aDraft(assetId, 100n); // "Series A"
      // A DRAFT under a colliding name is allowed — this line must not throw.
      const second = await aDraft(assetId, 100n, TENANT_ONE, "  series   a ");

      await publish(first, ruleset);
      await expect(publish(second, ruleset)).rejects.toBeInstanceOf(OfferingNameTakenError);

      // Refused means untouched: still a draft, still unpinned.
      const { rows } = await owner.query(`select status, ruleset_version from offerings where id = $1`, [
        second,
      ]);
      expect(rows[0]).toEqual({ status: "draft", ruleset_version: null });
    });

    it("names the offering that already holds the name", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const first = await aDraft(assetId, 100n);
      const second = await aDraft(assetId, 100n, TENANT_ONE, "SERIES A");
      await publish(first, ruleset);
      try {
        await publish(second, ruleset);
        expect.unreachable("should have refused");
      } catch (error) {
        expect(error).toBeInstanceOf(OfferingNameTakenError);
        expect((error as OfferingNameTakenError).liveOfferingId).toBe(first);
      }
    });

    it("does not refuse an offering for colliding with ITSELF on the idempotent re-publish", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);
      await publish(offeringId, ruleset);
      await expect(publish(offeringId, ruleset)).resolves.toMatchObject({ offeringId });
    });

    it("is scoped to the asset: the same name goes live on ANOTHER asset", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      // A second asset for the same issuer, so the tenant holds two.
      const { legalEntityId } = await createLegalEntity({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        legalName: "Acme Holdings Ltd",
        entityKind: "company",
        jurisdiction: "GB",
        registrationRef: TENANT_ONE.slice(0, 8),
      });
      const { assetId: otherAsset } = await createAsset({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        legalEntityId,
        name: "Preference Shares",
        instrumentType: "equity_share",
        totalSupply: 1000n,
      });
      expect(otherAsset).not.toBe(assetId);
      await onChain(TENANT_ONE, otherAsset);

      await publish(await aDraft(assetId, 100n), ruleset);
      await expect(publish(await aDraft(otherAsset, 100n), ruleset)).resolves.toBeTruthy();
    });

    it("counts a paused offering as holding its name — published is published", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const first = await aDraft(assetId, 100n);
      await publish(first, ruleset);
      await owner.query(`update offerings set status = 'paused' where id = $1`, [first]);

      const second = await aDraft(assetId, 100n);
      await expect(publish(second, ruleset)).rejects.toBeInstanceOf(OfferingNameTakenError);
    });

    it("counts a COMPLETED offering as holding its name — its name is on every order it produced", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const first = await aDraft(assetId, 100n);
      await publish(first, ruleset);
      await owner.query(`update offerings set status = 'completed' where id = $1`, [first]);

      const second = await aDraft(assetId, 100n);
      await expect(publish(second, ruleset)).rejects.toThrow(
        "An offering of this asset has already been published under that name (live, paused or " +
          "completed). Rename this draft so the two can be told apart.",
      );
    });
  });

  describe.runIf(UNDER_GATE)(`B13: Σ tokens_offered ≤ total_supply${GATE_ONLY}`, () => {
    it("allows an exact fit", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      const offeringId = await aDraft(assetId, 100n);

      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).resolves.toBeTruthy();
    });

    it("refuses one token over, naming what is left", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      await publishOffering({
        tenantId: TENANT_ONE,
        actorUserId: ACTOR,
        offeringId: await aDraft(assetId, 60n),
        rulesetVersion: ruleset,
        ...NOT_REQUIRED,
      });

      const second = await aDraft(assetId, 41n, TENANT_ONE, "Series B");
      try {
        await publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: second,
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        });
        expect.unreachable("should have refused");
      } catch (error) {
        expect(error).toBeInstanceOf(SupplyExceededError);
        const e = error as SupplyExceededError;
        expect(e.requested).toBe("41");
        expect(e.alreadyPublished).toBe("60");
        expect(e.totalSupply).toBe("100");
      }
    });

    it("counts published offerings only, never drafts", async () => {
      // Drafts are excluded deliberately: an operator may sketch more than
      // exists, and publishing is where reality is enforced. If drafts counted,
      // this publish would be refused by the tenant's own unpublished sketches.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      await aDraft(assetId, 90n);
      await aDraft(assetId, 90n);

      const real = await aDraft(assetId, 100n);
      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: real,
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        }),
      ).resolves.toBeTruthy();
    });

    it("counts a paused offering, which is still published", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      const first = await aDraft(assetId, 60n);
      await publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: first,
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        });
      await owner.query(`update offerings set status = 'paused' where id = $1`, [first]);

      const second = await aDraft(assetId, 60n, TENANT_ONE, "Series B");
      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: second,
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(SupplyExceededError);
    });

    /**
     * The reason this step exists.
     *
     * Four publishes race for one asset's supply, each wanting 60 of 100. The
     * arithmetic is trivial; what is being tested is that the FOR UPDATE lock
     * serialises them, so the second to arrive re-reads a sum that now includes
     * the first. Without the lock all four read zero, all four pass, and all
     * four commit — an oversell no constraint catches, because a cross-row SUM
     * cannot be a CHECK.
     *
     * Four racers rather than two: without the lock the failure depends on the
     * transactions actually overlapping, and more concurrent readers make that
     * reliable rather than occasional.
     */
    it("serialises concurrent publishes, so exactly one wins", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      // Four NAMES, so the only thing the losers can lose on is supply.
      const drafts = await Promise.all(
        ["Series A", "Series B", "Series C", "Series D"].map((name) =>
          aDraft(assetId, 60n, TENANT_ONE, name),
        ),
      );

      const outcomes = await Promise.allSettled(
        drafts.map((offeringId) =>
          publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
        ),
      );

      const won = outcomes.filter((o) => o.status === "fulfilled");
      const lost = outcomes.filter((o) => o.status === "rejected");
      expect(won, "exactly one publish may win").toHaveLength(1);
      expect(lost).toHaveLength(3);
      for (const outcome of lost) {
        expect((outcome as PromiseRejectedResult).reason).toBeInstanceOf(SupplyExceededError);
      }

      // The claim that actually matters: the asset is not oversold.
      const { rows } = await owner.query(
        `select coalesce(sum(tokens_offered), 0)::text as total
           from offerings where asset_id = $1 and status in ('live','paused','completed')`,
        [assetId],
      );
      expect(BigInt(rows[0].total)).toBe(60n);
    });
  });

  /**
   * ADR-0012 invariant 4 (amendment 2026-08-16) — an offering prices in its
   * asset's denomination currency, or it does not publish.
   *
   * Enforced at publish rather than at create, on the same doctrine as B13
   * above: drafts sketch, publishing enforces. Two routes reach a mismatch and
   * both are exercised, because they fail differently.
   */
  describe.runIf(UNDER_GATE)(`invariant 4: an offering prices in its asset's currency${GATE_ONLY}`, () => {
    it("publishes when the currencies agree", async () => {
      // First, so the tests below are known to be discriminating rather than
      // merely throwing: everything here is one currency code away from this.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n, TENANT_ONE, "GBP");

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: await aDraft(assetId, 60n),
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        }),
      ).resolves.toBeTruthy();
    });

    it("refuses a GBP offering against a USD-denominated asset", async () => {
      // Reachable through the module API alone, which the amendment did not
      // anticipate. `createAsset` validates the denomination against the
      // registry but NOT against `isOfferable` — a UK entity may issue a USD
      // bond — while `createOffering` refuses USD as not settleable. So an
      // issuer with a USD asset gets a GBP price by the only route open, and
      // this is where that stops.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n, TENANT_ONE, "USD");
      const offeringId = await aDraft(assetId, 60n);

      try {
        await publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED });
        expect.unreachable("should have refused a currency mismatch");
      } catch (error) {
        expect(error).toBeInstanceOf(OfferingCurrencyMismatchError);
        const e = error as OfferingCurrencyMismatchError;
        expect(e.assetId).toBe(assetId);
        expect(e.offeringCurrency).toBe("GBP");
        expect(e.denominationCurrency).toBe("USD");
      }

      // Refused, not silently converted: there is no FX in phase 0a to convert
      // with, and the draft is left exactly as it was.
      const { rows } = await owner.query(`select status from offerings where id = $1`, [offeringId]);
      expect(rows[0].status).toBe("draft");
    });

    it("refuses when the asset is redenominated under a waiting draft", async () => {
      // The case the guard is positioned for, and the reason it sits inside the
      // FOR UPDATE transaction rather than before it. An owner-level write
      // because RLS is not the point here — the point is that the asset row can
      // change between drafting and publishing, and the check must read the row
      // it locked rather than one it saw earlier.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      const offeringId = await aDraft(assetId, 60n);

      await owner.query(`update assets set denomination_currency = 'EUR' where id = $1`, [assetId]);

      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).rejects.toThrow(OfferingCurrencyMismatchError);
    });

    it("checks the currency before the supply, so the error names the real fault", async () => {
      // A draft that is both mis-denominated AND oversubscribed must report the
      // currency. Told "not enough tokens", an operator reduces the allocation
      // and publishes again into the same refusal, having fixed nothing.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n, TENANT_ONE, "USD");

      await expect(
        publishOffering({
          tenantId: TENANT_ONE,
          actorUserId: ACTOR,
          offeringId: await aDraft(assetId, 500n),
          rulesetVersion: ruleset,
          ...NOT_REQUIRED,
        }),
      ).rejects.toThrow(OfferingCurrencyMismatchError);
    });

    it("cannot be handed a stored spelling to disagree with, on either side", async () => {
      // This test used to assert the opposite: that `normaliseStoredCurrency`
      // TOLERATED a lowercase 'gbp' in the column, because comparing raw would
      // have called one currency two and refused a legitimate publish.
      //
      // Migration 0011 retrofitted `CHECK (… ~ '^[A-Z]{3}$')` onto
      // `offerings.currency`, so that row can no longer exist — and the
      // normaliser was retired with the threat it guarded. What was a tolerance
      // test therefore becomes a refusal test, asserted on BOTH sides of the
      // comparison, because the guarantee that replaced the normaliser is the
      // pair of constraints rather than either one.
      //
      // Worth keeping rather than deleting: the property "these two codes are
      // directly comparable" is exactly what `publishOffering` now assumes, and
      // an assumption with no test is the one that quietly stops holding.
      const ruleset = await aRuleset();
      const assetId = await anAsset(100n);
      const offeringId = await aDraft(assetId, 60n);

      await expect(
        owner.query(`update offerings set currency = 'gbp' where id = $1`, [offeringId]),
      ).rejects.toThrow(/offerings_currency_shape/);
      await expect(
        owner.query(`update assets set denomination_currency = 'gbp' where id = $1`, [assetId]),
      ).rejects.toThrow(/assets_denomination_currency_shape/);

      // Still publishes: the constraints refused the bad writes, and the good
      // row was never touched.
      await expect(
        publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED }),
      ).resolves.toBeTruthy();
    });
  });

  describe.runIf(UNDER_GATE)(`B9: one event each, with a deterministic reference${GATE_ONLY}`, () => {
    async function events(type: string) {
      const { rows } = await owner.query(
        `select reference, payload from events where tenant_id = $1 and type = $2`,
        [TENANT_ONE, type],
      );
      return rows;
    }

    it("OfferingCreated: appended once, with money as strings", async () => {
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      const rows = await events("OfferingCreated");
      expect(rows).toHaveLength(1);
      expect(rows[0].reference).toBe(`offering.created:${offeringId}`);
      expect(rows[0].payload.pricePerTokenMinor).toBe("1250");
      expect(rows[0].payload.tokensOffered).toBe("100");
    });

    it("OfferingPublished: appended once, and de-duplicated on a repeat", async () => {
      const ruleset = await aRuleset();
      const assetId = await anAsset(1000n);
      const offeringId = await aDraft(assetId, 100n);

      await publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED });
      await publishOffering({ tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion: ruleset, ...NOT_REQUIRED });

      const rows = await events("OfferingPublished");
      expect(rows).toHaveLength(1);
      expect(rows[0].reference).toBe(`offering.published:${offeringId}`);
      expect(rows[0].payload.rulesetVersion).toBe(ruleset);
    });
  });

  /**
   * SPEC-0005 W1 — THE MEDIATOR REQUIREMENT, PINNED AT PUBLICATION: the brief's
   * decoy (b).
   *
   * Two fields join the ruleset on `publishOffering`, under the ruleset's own
   * doctrine: required, with no default, because inferring the most
   * policy-bearing fields in the product is the ambient default this codebase
   * refuses. The issuer states the regime either way — a regulator asks why a
   * review was NOT required as readily as why it was. Both land on the row and
   * on `OfferingPublished` with the actor; once live they never change — in
   * code (a repeat returns what was pinned) and in the database (a trigger on
   * the two columns, proven inside transactions that always roll back, rule 10).
   *
   * COMMITTED RED (W1 commit 1): migration 0058 adds the columns and the
   * trigger (commit 2); `publishOffering` requires and pins them (commit 3).
   */
  describe.runIf(UNDER_GATE)(`W1: the mediator requirement — two required fields, pinned at publication with the actor, never changed once live (decoy b)${GATE_ONLY}`, () => {
    const REASON = "this offering's regime requires a review of every subscription";
    const NO_REVIEW = "this offering's regime asks for no review of a subscription";

    async function aPublishable() {
      const rulesetVersion = await aRuleset();
      const offeringId = await aDraft(await anAsset(1000n), 100n);
      return { tenantId: TENANT_ONE, actorUserId: ACTOR, offeringId, rulesetVersion };
    }
    const rowOf = async (offeringId: string) =>
      (
        await owner.query(
          `select status, mediator_required, mediator_requirement_reason from offerings where id = $1`,
          [offeringId],
        )
      ).rows[0];
    const publishedEvents = async (offeringId: string) =>
      (
        await owner.query(
          `select payload, actor_user_id from events where tenant_id = $1 and type = 'OfferingPublished' and stream = $2`,
          [TENANT_ONE, `offering:${offeringId}`],
        )
      ).rows;

    /** Statements the owner attempts in order, inside a transaction that always rolls back: the first refusal's message, or null. */
    async function attemptRolledBack(statements: [sql: string, params: unknown[]][]): Promise<string | null> {
      const client = await owner.connect();
      try {
        await client.query("begin");
        for (const [sql, params] of statements) await client.query(sql, params);
        return null;
      } catch (cause) {
        return (cause as Error).message;
      } finally {
        await client.query("rollback");
        client.release();
      }
    }

    it("refuses a publish without the switch, or without a reason in words — and the draft stays a draft", async () => {
      const base = await aPublishable();
      const refused: [string, Record<string, unknown>][] = [
        ["no requirement at all", base],
        ["no switch", { ...base, mediatorRequirementReason: REASON }],
        ["no reason", { ...base, mediatorRequired: true }],
        ["an empty reason", { ...base, mediatorRequired: false, mediatorRequirementReason: "" }],
        ["a blank reason", { ...base, mediatorRequired: true, mediatorRequirementReason: "   " }],
        ["a reason past 500 characters", { ...base, mediatorRequired: true, mediatorRequirementReason: "x".repeat(501) }],
        ["the switch as a word", { ...base, mediatorRequired: "true", mediatorRequirementReason: REASON }],
      ];
      for (const [why, request] of refused) {
        await expect(publishOffering(request), why).rejects.toBeInstanceOf(InvalidRequestError);
      }
      expect((await rowOf(base.offeringId)).status, "nothing pinned, nothing published").toBe("draft");
    });

    it("pins both on the row and on OfferingPublished beside the ruleset, with the actor — required, and not required with its reason", async () => {
      const required = await aPublishable();
      await publishOffering({ ...required, mediatorRequired: true, mediatorRequirementReason: REASON });
      expect(await rowOf(required.offeringId)).toEqual({ status: "live", mediator_required: true, mediator_requirement_reason: REASON });
      const [event] = await publishedEvents(required.offeringId);
      expect(event.actor_user_id).toBe(ACTOR);
      expect(event.payload).toMatchObject({ rulesetVersion: required.rulesetVersion, mediatorRequired: true, mediatorRequirementReason: REASON });

      // THE REGIME STATED EITHER WAY: not required is pinned with its reason too.
      const offeringId = await aDraft(await anAsset(1000n, TENANT_TWO), 100n, TENANT_TWO);
      const rulesetVersion = await aRuleset(TENANT_TWO);
      await publishOffering({ tenantId: TENANT_TWO, actorUserId: ACTOR, offeringId, rulesetVersion, mediatorRequired: false, mediatorRequirementReason: NO_REVIEW });
      expect(await rowOf(offeringId)).toEqual({ status: "live", mediator_required: false, mediator_requirement_reason: NO_REVIEW });
    });

    it("a repeat publish returns what was PINNED, never what it asked — and writes nothing", async () => {
      const base = await aPublishable();
      await publishOffering({ ...base, mediatorRequired: true, mediatorRequirementReason: REASON });
      const again = await publishOffering({ ...base, mediatorRequired: false, mediatorRequirementReason: "a change of mind" });
      expect(again).toMatchObject({ offeringId: base.offeringId, rulesetVersion: base.rulesetVersion, mediatorRequired: true, mediatorRequirementReason: REASON });
      expect(await rowOf(base.offeringId)).toEqual({ status: "live", mediator_required: true, mediator_requirement_reason: REASON });
      expect(await publishedEvents(base.offeringId), "one OfferingPublished").toHaveLength(1);
    });

    it("refuses an UPDATE of either column once the offering is live or paused — the database's own refusal, rolled back every time", async () => {
      const base = await aPublishable();
      await publishOffering({ ...base, mediatorRequired: true, mediatorRequirementReason: REASON });
      for (const [why, sql] of [
        ["the switch", "update offerings set mediator_required = false where id = $1"],
        ["the reason", "update offerings set mediator_requirement_reason = 'rewritten' where id = $1"],
      ] as const) {
        expect(await attemptRolledBack([[sql, [base.offeringId]]]), `${why}, on a live offering`).toMatch(/pinned at publication/);
      }
      // PAUSED IS STILL PUBLISHED: only a draft is unpinned.
      expect(
        await attemptRolledBack([
          ["update offerings set status = 'paused' where id = $1", [base.offeringId]],
          ["update offerings set mediator_required = false where id = $1", [base.offeringId]],
        ]),
        "the switch, on a paused offering",
      ).toMatch(/pinned at publication/);
      expect(await rowOf(base.offeringId), "as pinned").toEqual({ status: "live", mediator_required: true, mediator_requirement_reason: REASON });
    });

    it("a draft may still be changed — the trigger binds a published offering only", async () => {
      const base = await aPublishable();
      expect(
        await attemptRolledBack([
          ["update offerings set mediator_required = true, mediator_requirement_reason = 'drafted' where id = $1", [base.offeringId]],
        ]),
        "a draft's columns are its issuer's until publication",
      ).toBeNull();
      expect(await rowOf(base.offeringId), "rolled back").toEqual({ status: "draft", mediator_required: false, mediator_requirement_reason: null });
    });

    it("refuses a REQUIRED offering without a reason in words — the CHECK, for every writer, the owner included (addendum 3, #11)", async () => {
      // Without it, `requirementOf` would read a required row with no reason as
      // "not required (before W1)" while `submitOrder` referred its orders.
      const base = await aPublishable();
      for (const [why, reason] of [
        ["no reason", null],
        ["an empty reason", ""],
        ["a blank reason", "   "],
      ] as const) {
        expect(
          await attemptRolledBack([["update offerings set mediator_required = true, mediator_requirement_reason = $2 where id = $1", [base.offeringId, reason]]]),
          why,
        ).toMatch(/offerings_requirement_has_reason/);
      }
      // NOT REQUIRED ASKS NOTHING OF THE DATABASE: the default every pre-W1 offering holds.
      expect(await attemptRolledBack([["update offerings set mediator_required = false, mediator_requirement_reason = null where id = $1", [base.offeringId]]])).toBeNull();
    });

    it("refuses a published offering going back to DRAFT — the trigger's second half, so an unpinned requirement is never one step away (addendum 3, #11)", async () => {
      const base = await aPublishable();
      await publishOffering({ ...base, mediatorRequired: true, mediatorRequirementReason: REASON });
      expect(
        await attemptRolledBack([["update offerings set status = 'draft' where id = $1", [base.offeringId]]]),
        "live → draft",
      ).toMatch(/never returns to draft/);
      expect(
        await attemptRolledBack([
          ["update offerings set status = 'paused' where id = $1", [base.offeringId]],
          ["update offerings set status = 'draft' where id = $1", [base.offeringId]],
        ]),
        "paused → draft",
      ).toMatch(/never returns to draft/);
      // THE LIFE IT STILL HAS: live → paused → live.
      expect(
        await attemptRolledBack([
          ["update offerings set status = 'paused' where id = $1", [base.offeringId]],
          ["update offerings set status = 'live' where id = $1", [base.offeringId]],
        ]),
      ).toBeNull();
      expect((await rowOf(base.offeringId)).status, "rolled back").toBe("live");
    });
  });
});
