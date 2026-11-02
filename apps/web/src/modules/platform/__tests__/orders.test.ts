import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { ON_CHAIN_SPANS, ownerPool, plantChainHalf, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { archiveRuleset, compileRuleset, evaluate, resolveDefinitions } from "@/modules/compliance";
import { moneyFromMinorUnits } from "@/modules/ledger";
import {
  OfferingNotOpenError,
  OrderTermsMismatchError,
  createAsset,
  createLegalEntity,
  createOffering,
  publishOffering,
  submitOrder,
} from "../index";

/**
 * SPEC-0003 step 5 — invest. The first money path in this system.
 *
 * Three modules and three transactions meet here, and none of them can be
 * joined (modules/README rule 3). What holds it together is ORDERING, so most
 * of what these tests pin is sequence rather than state: a verdict before a
 * transition, a transition before a posting, and a lock around the one sum no
 * constraint can express.
 */
const TENANT = "7777aaaa-7777-4777-8777-777777777777";
const ACTOR = "7777bbbb-7777-4777-8777-777777777777";
const INVESTOR = "7777cccc-7777-4777-8777-777777777777";
const MARKET = "7777dddd-7777-4777-8777-777777777777";
const INVITATION = "7777eeee-7777-4777-8777-777777777777";
const PARTICIPATION = "7777ffff-7777-4777-8777-777777777777";
const SLUG = "orders-venue";

/** The issuer's mediator requirement, as the publish form sends it (W1): a switch, and the regime in the issuer's words either way. */
type Requirement = { mediatorRequired: boolean; mediatorRequirementReason: string };
const NOT_REQUIRED: Requirement = { mediatorRequired: false, mediatorRequirementReason: "this offering's regime asks for no review of a subscription" };
const REQUIRED: Requirement = { mediatorRequired: true, mediatorRequirementReason: "this offering's regime requires a review of every subscription" };

/**
 * THE LIVED-IN-DATABASE DECOY (SPEC-0005 C1c, register item R-3): a stranger's
 * operator with one SUBMITTED order of its own — a verdict not yet reached, so
 * `verdict_id` is null — planted once and swept at the end. The biconditional
 * proof below used to read the WHOLE `orders` table for a null verdict, and was
 * right only while this file was alone in the database: a Rust run leaves
 * exactly such orders behind (`interpret.rs`, origin `platform`), and the
 * assertion failed on them. It must look only at this tenant's rows, with the
 * stranger's standing beside them.
 */
const STRANGER = {
  tenant: "7777ee00-7777-4777-8777-777777777777",
  user: "7777ee01-7777-4777-8777-777777777777",
  market: "7777ee02-7777-4777-8777-777777777777",
  invitation: "7777ee03-7777-4777-8777-777777777777",
  participation: "7777ee04-7777-4777-8777-777777777777",
  entity: "7777ee05-7777-4777-8777-777777777777",
  asset: "7777ee06-7777-4777-8777-777777777777",
  offering: "7777ee07-7777-4777-8777-777777777777",
  order: "7777ee08-7777-4777-8777-777777777777",
};

/**
 * UNDER THE GATE ONLY (desk chore 10): every order here stands on a live offering, and an offering is published only
 * on an asset that is on chain — whose on-chain id is planted under the gate alone (R-6).
 */
describe.runIf(UNDER_GATE)("submitOrder — under the gate only: its offerings publish on an asset on chain, whose id is planted under the gate (R-6)", () => {
  let owner: Pool;
  beforeAll(async () => {
    owner = ownerPool();
    await sweepStranger();
    await plantStranger();
  });
  afterAll(async () => {
    await sweepStranger();
    await owner.end();
  });

  async function sweepStranger() {
    for (const table of [
      "orders",
      "offerings",
      "asset_policies",
      "assets",
      "legal_entities",
      "participations",
      "invitations",
      "marketplaces",
    ]) {
      await owner.query(`delete from ${table} where tenant_id = $1`, [STRANGER.tenant]);
    }
    await owner.query(`delete from tenants where id = $1`, [STRANGER.tenant]);
    await owner.query(`delete from users where id = $1`, [STRANGER.user]);
  }

  /** The stranger's rows, by hand and as the owner: the module writes no submitted order it then leaves. */
  async function plantStranger() {
    await owner.query(`insert into tenants (id, name, slug) values ($1,'A Stranger Co','orders-stranger')`, [
      STRANGER.tenant,
    ]);
    await owner.query(`insert into users (id, email) values ($1,'orders-stranger@example.com')`, [STRANGER.user]);
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$2,'Stranger Venue','orders-stranger-venue')`,
      [STRANGER.market, STRANGER.tenant],
    );
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, invited_by, expires_at)
       values ($1,$2,$3,'orders-stranger@example.com','hash-orders-stranger',$4, now() + interval '7 days')`,
      [STRANGER.invitation, STRANGER.tenant, STRANGER.market, STRANGER.user],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1,$2,$3,$4,$5)`,
      [STRANGER.participation, STRANGER.tenant, STRANGER.market, STRANGER.user, STRANGER.invitation],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1,$2,'Stranger Holdings Ltd','company','GB','STRANGER1')`,
      [STRANGER.entity, STRANGER.tenant],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1,$2,$3,'Stranger Shares','equity_share',1000)`,
      [STRANGER.asset, STRANGER.tenant, STRANGER.entity],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicy(owner, { tenantId: STRANGER.tenant, assetId: STRANGER.asset });
    await owner.query(
      `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version)
       values ($1,$2,$3,$4,'Stranger Tranche','live',150,'GBP',100,'stranger.1')`,
      [STRANGER.offering, STRANGER.tenant, STRANGER.asset, STRANGER.market],
    );
    await owner.query(
      `insert into orders (id, tenant_id, participation_id, offering_id, status, tokens, price_per_token_minor, currency, client_ref)
       values ($1,$2,$3,$4,'submitted',10,150,'GBP','stranger-ref')`,
      [STRANGER.order, STRANGER.tenant, STRANGER.participation, STRANGER.offering],
    );
  }

  async function reset() {
    const t = [[TENANT]];
    for (const table of [
      // CHAIN FIRST (PR 7). An accepted order now raises chain work, so this
      // suite writes `chain_jobs` where it never used to — and a sweep that does
      // not know about a table is a sweep that blocks every test after it, which
      // is how these rows announced themselves: "update or delete on tenants
      // violates chain_jobs_tenant_id_tenants_id_fk", in a suite about orders.
      //
      // Ordered before `orders` because a settlement references one, and by
      // TENANT rather than by planted id — a sweep keyed on the rows a test
      // happens to create sweeps exactly those and accumulates the rest.
      "chain_evidence",
      "chain_settlement_legs",
      // Jobs before settlements: a `mediate` job names its settlement through
      // `chain_jobs.settlement_id` (P34), and the FK refuses the other order.
      "chain_jobs",
      "chain_settlements",
      "chain_investor_accounts",
      "chain_assets",
      "ledger_entries",
      "ledger_accounts",
      // W1: a referral names its order and its offering. Passed over until
      // migration 0058 creates the table (below).
      "referrals",
      "orders",
      "verdicts",
      "events",
      "participations",
      "invitations",
      "offerings",
      "asset_policies",
      "assets",
      "legal_entities",
      "rulesets",
      "marketplaces",
    ]) {
      const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
      if (!rows[0]?.present) continue;
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, t);
    }
    await owner.query(`delete from memberships where user_id = any($1::uuid[])`, [
      [ACTOR, INVESTOR],
    ]);
    await owner.query(`delete from tenants where id = any($1::uuid[])`, t);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[ACTOR, INVESTOR]]);
  }

  beforeEach(async () => {
    await reset();
    await owner.query(`insert into tenants (id, name, slug) values ($1,'Orders Co','orders-co')`, [
      TENANT,
    ]);
    await owner.query(
      `insert into users (id, email) values ($1,'orders-actor@example.com'), ($2,'orders-investor@example.com')`,
      [ACTOR, INVESTOR],
    );
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1,$2,'owner')`, [
      TENANT,
      ACTOR,
    ]);
    await owner.query(
      `insert into marketplaces (id, tenant_id, name, slug) values ($1,$2,'Orders Venue',$3)`,
      [MARKET, TENANT, SLUG],
    );
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, invited_by, expires_at)
       values ($1,$2,$3,'orders-investor@example.com','hash-orders',$4, now() + interval '7 days')`,
      [INVITATION, TENANT, MARKET, ACTOR],
    );
  });
  afterEach(reset);

  /** A verified participant, declared into `category` and sitting in `jurisdiction`. */
  async function aParticipant(category = "professional", jurisdiction = "GB") {
    await owner.query(
      `insert into participations
         (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at)
       values ($1,$2,$3,$4,$5,$6,$7, now())`,
      [PARTICIPATION, TENANT, MARKET, INVESTOR, INVITATION, category, jurisdiction],
    );
  }

  async function aRuleset(categories: string[] = ["professional"]): Promise<string> {
    const { version } = await compileRuleset({
      tenantId: TENANT,
      actorUserId: ACTOR,
      allowedJurisdictions: ["GB"],
      investorCategories: categories,
      minInvestment: { minor: "1", currency: "GBP" },
      maxInvestment: { minor: "100000000", currency: "GBP" },
    });
    return version;
  }

  /** A live offering of `tokens` tokens at £1.00 each. */
  /** The asset an offering was cut from — the settle intent names it. */
  async function assetOf(offeringId: string): Promise<string> {
    const [row] = await rowsOf<{ asset_id: string }>(
      `select asset_id from offerings where id = $1`,
      [offeringId],
    );
    return row!.asset_id;
  }

  /**
   * The interlock's precondition: a burst that ran to completion.
   *
   * BOTH HALVES, because both are load-bearing — since #116 an asset carries an
   * on-chain id from the moment `create_asset` confirms, so a row with an id and
   * a non-complete state is an asset that exists on chain holding nothing.
   *
   * THE ONE HELPER (desk chore 10): `plantChainHalf`, its id the next of this file's span (`ON_CHAIN_SPANS.orders`),
   * never reused in a run. Planted by `aLiveOffering` before the publish — which since desk chore 10 refuses an asset
   * that is not on chain — so every live offering here stands on one.
   */
  let nextOnChainId: number = ON_CHAIN_SPANS.orders.from;
  async function completeChainHalf(assetId: string): Promise<void> {
    // ONE HALF PER ASSET (`chain_assets_asset_key`): a second live offering of the same asset stands on the first's.
    if ((await rowsOf(`select 1 from chain_assets where asset_id = $1`, [assetId])).length > 0) return;
    const onChainAssetId = nextOnChainId++;
    if (onChainAssetId > ON_CHAIN_SPANS.orders.to) throw new Error("orders.test has used its on-chain span (ON_CHAIN_SPANS.orders)");
    await plantChainHalf(owner, { tenantId: TENANT, assetId, onChainAssetId });
  }

  /**
   * A live offering of `tokens` tokens at £1.00 each, under the issuer's requirement (W1) — not required unless told —
   * PUBLISHED THROUGH THE ACT on an asset given its complete chain half first (desk chore 10).
   */
  async function aLiveOffering(tokens: bigint, rulesetVersion: string, requirement: Requirement = NOT_REQUIRED): Promise<string> {
    const offeringId = await aDraftOffering(tokens);
    await completeChainHalf(await assetOf(offeringId));
    await publishOffering({
      tenantId: TENANT,
      actorUserId: ACTOR,
      offeringId,
      rulesetVersion,
      ...requirement,
    });
    return offeringId;
  }

  /**
   * AN OFFERING LIVE SINCE BEFORE W1 — as migration 0058 found every one: its
   * ruleset pinned and its two new columns at their defaults, because the code
   * that published it wrote neither. Put live by the owner's hand, the way the
   * past did it, rather than through a publish that now requires both.
   */
  async function aPreW1Offering(tokens: bigint, rulesetVersion: string): Promise<string> {
    const offeringId = await aDraftOffering(tokens);
    await owner.query(`update offerings set status = 'live', ruleset_version = $2 where id = $1`, [offeringId, rulesetVersion]);
    return offeringId;
  }

  /**
   * AN OFFERING LIVE SINCE BEFORE DESK CHORE 10, ON AN ASSET NOT ON CHAIN — Series C's state on the founder's database:
   * published, its requirement pinned, before publication asked the interlock's question. Put live by the owner's hand,
   * because the publish now refuses it (addendum 1, C). It is the one state in which the interlock can still refuse.
   */
  async function aLiveOfferingBeforeTheGate(tokens: bigint, rulesetVersion: string): Promise<string> {
    const offeringId = await aDraftOffering(tokens);
    await owner.query(
      `update offerings set status = 'live', ruleset_version = $2, mediator_required = false, mediator_requirement_reason = $3 where id = $1`,
      [offeringId, rulesetVersion, NOT_REQUIRED.mediatorRequirementReason],
    );
    return offeringId;
  }

  /** A second offering of the asset `offeringId` was cut from, under its own requirement — one asset, two regimes (W1). */
  async function anotherOffering(offeringId: string, tokens: bigint, rulesetVersion: string, requirement: Requirement): Promise<string> {
    const { offeringId: second } = await createOffering({
      tenantId: TENANT,
      actorUserId: ACTOR,
      marketplaceId: MARKET,
      assetId: await assetOf(offeringId),
      name: "Tranche B",
      tokensOffered: tokens,
      pricePerToken: "1.00",
    });
    await publishOffering({ tenantId: TENANT, actorUserId: ACTOR, offeringId: second, rulesetVersion, ...requirement });
    return second;
  }

  async function aDraftOffering(tokens: bigint): Promise<string> {
    const { legalEntityId } = await createLegalEntity({
      tenantId: TENANT,
      actorUserId: ACTOR,
      legalName: "Orders Holdings Ltd",
      entityKind: "company",
      jurisdiction: "GB",
      registrationRef: "ORD12345",
    });
    const { assetId } = await createAsset({
      tenantId: TENANT,
      actorUserId: ACTOR,
      legalEntityId,
      name: "Ordinary Shares",
      instrumentType: "equity_share",
      totalSupply: tokens * 10n,
    });
    const { offeringId } = await createOffering({
      tenantId: TENANT,
      actorUserId: ACTOR,
      marketplaceId: MARKET,
      assetId,
      name: "Tranche A",
      tokensOffered: tokens,
      pricePerToken: "1.00",
    });
    return offeringId;
  }

  const invest = (offeringId: string, tokens: string, clientRef: string) =>
    submitOrder({
      userId: INVESTOR,
      marketplaceSlug: SLUG,
      offeringId,
      tokens,
      clientRef,
    });

  async function rowsOf<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
    const { rows } = await owner.query<T>(sql, params);
    return rows;
  }

  describe("the accepted path", () => {
    it("records an order, its verdict, one balanced ledger group, and an event", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      const result = await invest(offeringId, "10", "ref-accept");
      expect(result.status).toBe("accepted");
      expect(result.deduplicated).toBe(false);

      const [order] = await rowsOf<{ status: string; verdict_id: string; tokens: string }>(
        `select status, verdict_id, tokens::text from orders where id = $1`,
        [result.orderId],
      );
      expect(order?.status).toBe("accepted");
      expect(order?.verdict_id).not.toBeNull();
      expect(order?.tokens).toBe("10");

      const [verdict] = await rowsOf<{ allowed: boolean; action: string }>(
        `select allowed, action from verdicts where id = $1`,
        [order!.verdict_id],
      );
      expect(verdict).toEqual({ allowed: true, action: "INVEST" });

      // £1.00 x 10 = 1000 pence, as one balanced group.
      const entries = await rowsOf<{ direction: string; amount_minor: string; group_id: string }>(
        `select direction, amount_minor::text, group_id from ledger_entries
          where tenant_id = $1 order by direction`,
        [TENANT],
      );
      expect(entries).toHaveLength(2);
      expect(new Set(entries.map((e) => e.group_id)).size).toBe(1);
      expect(entries.every((e) => e.amount_minor === "1000")).toBe(true);

      const events = await rowsOf<{ type: string }>(
        `select type from events where tenant_id = $1 and stream = $2`,
        [TENANT, `order:${result.orderId}`],
      );
      expect(events.map((e) => e.type)).toEqual(["OrderAccepted"]);
    });
  });

  /**
   * B17's ordering needs no separate mutation, and that is worth stating rather
   * than leaving as a gap in the table.
   *
   * "Record the verdict before the transition" is enforced by CONSTRUCTION here,
   * twice over: the transition sets `verdict_id`, so there is nothing to write
   * until the verdict exists; and the biconditional CHECK refuses any decided
   * row without one, so the two-step dodge — transition first, stamp the verdict
   * after — cannot commit its intermediate state either. The mutation that would
   * test the ordering is the one M1a already runs.
   */
  describe("B17: every evaluate persists a verdict — refusals included", () => {
    it("refuses an ineligible investor, and the refusal has a verdict row", async () => {
      // The ruleset admits professionals; this investor declared retail.
      const offeringId = await aLiveOffering(100n, await aRuleset(["professional"]));
      await aParticipant("retail");

      const result = await invest(offeringId, "5", "ref-refuse");
      expect(result.status).toBe("refused");
      expect(result.reasons.length).toBeGreaterThan(0);

      const [order] = await rowsOf<{ status: string; verdict_id: string | null }>(
        `select status, verdict_id from orders where id = $1`,
        [result.orderId],
      );
      expect(order?.status).toBe("refused");
      // The whole point of B17: a refusal is evidence, so it carries one.
      expect(order?.verdict_id).not.toBeNull();

      const [verdict] = await rowsOf<{ allowed: boolean }>(
        `select allowed from verdicts where id = $1`,
        [order!.verdict_id],
      );
      expect(verdict?.allowed).toBe(false);
    });

    it("moves no money for a refusal", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset(["professional"]));
      await aParticipant("retail");
      await invest(offeringId, "5", "ref-refuse-money");

      const entries = await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT]);
      expect(entries).toHaveLength(0);
    });
  });

  describe("unfilled: eligible, but the book was full", () => {
    it("carries an ALLOWED verdict and moves no money", async () => {
      const offeringId = await aLiveOffering(10n, await aRuleset());
      await aParticipant();

      await invest(offeringId, "10", "ref-fills-it");
      const second = await invest(offeringId, "1", "ref-too-late");

      expect(second.status).toBe("unfilled");

      const [order] = await rowsOf<{ verdict_id: string }>(
        `select verdict_id from orders where id = $1`,
        [second.orderId],
      );
      const [verdict] = await rowsOf<{ allowed: boolean }>(
        `select allowed from verdicts where id = $1`,
        [order!.verdict_id],
      );
      // The distinction `unfilled` exists to preserve: this person WAS
      // eligible. Folding this into `refused` would say something untrue about
      // them on the regulator's slide.
      expect(verdict?.allowed).toBe(true);

      // Only the first order moved money.
      const groups = await rowsOf<{ n: string }>(
        `select count(distinct group_id)::text as n from ledger_entries where tenant_id = $1`,
        [TENANT],
      );
      expect(groups[0]?.n).toBe("1");
    });
  });

  describe("B21: the supply invariant is held by a lock, not a constraint", () => {
    /**
     * The four-racer, one level down from `publishOffering`'s (offerings.test.ts).
     *
     * Four investments race for one offering's tokens, each wanting 60 of 100.
     * Without `FOR UPDATE` all four read the same sum of accepted orders, all
     * four pass, and all four commit — an oversell no constraint catches,
     * because a cross-row SUM cannot be a CHECK.
     *
     * Four rather than two: without the lock the failure depends on the
     * transactions actually overlapping, and more concurrent writers make that
     * reliable rather than occasional.
     */
    it("serialises concurrent investments, so exactly one wins", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      // A BARRIER, because `Promise.all` alone did not race anything.
      //
      // Written first the obvious way — four `submitOrder` calls in
      // `Promise.all`, mirroring the publish four-racer — and the mutation that
      // deletes `.for("update")` still passed. That test was proving nothing:
      // each `submitOrder` makes about five round trips before the critical
      // section, so the four arrive staggered and serialise by accident. The
      // publish version works because `publishOffering` is short.
      //
      // So the offering row is locked from OUTSIDE first. With the lock in
      // place the racers queue on it and each re-reads a sum that now includes
      // the winner. Without it they never block, all four read zero while this
      // transaction is still holding, and all four accept — an oversell. The
      // barrier makes both directions deterministic instead of hoping four
      // coroutines happen to overlap.
      const gate = await owner.connect();
      let outcomes: Awaited<ReturnType<typeof invest>>[];
      try {
        await gate.query("begin");
        await gate.query(`select id from offerings where id = $1 for update`, [offeringId]);

        const racing = ["r1", "r2", "r3", "r4"].map((ref) => invest(offeringId, "60", ref));
        // Long enough for every racer to reach the lock and block on it.
        await new Promise((resolve) => setTimeout(resolve, 300));
        await gate.query("rollback");
        outcomes = await Promise.all(racing);
      } finally {
        gate.release();
      }

      expect(outcomes.filter((o) => o.status === "accepted")).toHaveLength(1);
      expect(outcomes.filter((o) => o.status === "unfilled")).toHaveLength(3);

      // The claim that actually matters: the offering is not oversold.
      const [taken] = await rowsOf<{ total: string }>(
        `select coalesce(sum(tokens), 0)::text as total from orders
          where offering_id = $1 and status = 'accepted'`,
        [offeringId],
      );
      expect(BigInt(taken!.total)).toBeLessThanOrEqual(100n);
    });

    it("accepts an investment that fills the book exactly", async () => {
      // The boundary the comparison decides. `<` instead of `<=` refuses this,
      // which is a whole tranche nobody can buy.
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();
      expect((await invest(offeringId, "100", "ref-exact")).status).toBe("accepted");
    });

    it("counts a RETURNED order for nothing — a person's refusal frees its tokens for the next investor (SPEC-0005 W1, addendum 3, #5)", async () => {
      // THE RETURN, staged as the owner: `completeDecision` writes it beside a
      // refusal's posting (decide.test.ts proves that writer). The sum stays on
      // `accepted`, so a tranche a refusal emptied is a tranche that sells.
      const offeringId = await aLiveOffering(10n, await aRuleset());
      await aParticipant();
      const first = await invest(offeringId, "10", "ref-then-returned");
      expect(first.status).toBe("accepted");
      await owner.query(`update orders set status = 'returned' where id = $1`, [first.orderId]);
      const second = await invest(offeringId, "10", "ref-after-the-return");
      expect(second.status, "the book the return emptied").toBe("accepted");
      const [row] = await rowsOf<{ status: string; verdict_id: string | null }>(`select status, verdict_id from orders where id = $1`, [first.orderId]);
      expect(row, "the returned order keeps its verdict").toEqual({ status: "returned", verdict_id: expect.any(String) });
    });
  });

  describe("B23: idempotent on the caller's key", () => {
    it("returns the existing order and its outcome for a repeated key", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      const first = await invest(offeringId, "10", "ref-same");
      const second = await invest(offeringId, "10", "ref-same");

      expect(second.orderId).toBe(first.orderId);
      expect(second.status).toBe("accepted");
      expect(second.deduplicated).toBe(true);

      const orders = await rowsOf(`select 1 from orders where tenant_id = $1`, [TENANT]);
      expect(orders).toHaveLength(1);
      // And no second posting: a double-tap on a slow form must not buy twice.
      const entries = await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT]);
      expect(entries).toHaveLength(2);
    });

    it("treats a DIFFERENT key as a second, legitimate investment", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();
      await invest(offeringId, "10", "ref-one");
      await invest(offeringId, "10", "ref-two");
      const orders = await rowsOf(`select 1 from orders where tenant_id = $1`, [TENANT]);
      expect(orders).toHaveLength(2);
    });

    it("a repeated key after a RETURN answers `returned` and buys nothing — no heal, no posting, no event (SPEC-0005 W1, addendum 4, #3)", async () => {
      // THE RETURN, staged as the owner, as `completeDecision` leaves one: the
      // stale form (the browser's back button, the same key) must neither
      // resume an acceptance nor be told it was refused.
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();
      const first = await invest(offeringId, "10", "ref-then-returned-again");
      expect(first.status).toBe("accepted");
      await owner.query(`update orders set status = 'returned' where id = $1`, [first.orderId]);
      // AND ITS DECIDED EVENT LOST, staged as the owner — the state a resume exists
      // to heal, and where the old path re-recorded the order under a word
      // for the wrong outcome (`recordDecided` knows no `returned`).
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [TENANT, `order.decided:${first.orderId}`]);
      const entriesBefore = (await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).length;
      const eventsBefore = (await rowsOf(`select 1 from events where tenant_id = $1`, [TENANT])).length;

      const again = await invest(offeringId, "10", "ref-then-returned-again");
      expect(again).toMatchObject({ orderId: first.orderId, status: "returned", deduplicated: true });
      const entriesAfter = (await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).length;
      const eventsAfter = (await rowsOf(`select 1 from events where tenant_id = $1`, [TENANT])).length;
      expect(entriesAfter, "no posting").toBe(entriesBefore);
      expect(eventsAfter, "no event — least of all an OrderUnfilled").toBe(eventsBefore);
      expect(await rowsOf(`select 1 from orders where tenant_id = $1`, [TENANT]), "no second order").toHaveLength(1);
    });
  });

  /**
   * THE RESUME PATH — what a retry does when the first attempt did not finish.
   *
   * A crash is simulated by planting the row that crash would have left, rather
   * than by killing a process: the state under test is the ROW, and a test that
   * has to race a signal to produce it proves less and flakes more.
   */
  describe("resuming an unfinished order", () => {
    it("REFUSES a retry that changes the terms", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();
      const first = await invest(offeringId, "10", "ref-terms");

      // Same key, different tokens — the person edited the field and tapped
      // again. There is no answer to "which did they mean" that is not a guess.
      await expect(invest(offeringId, "11", "ref-terms")).rejects.toThrow(
        OrderTermsMismatchError,
      );

      const [order] = await rowsOf<{ tokens: string }>(
        `select tokens::text from orders where id = $1`,
        [first.orderId],
      );
      expect(order?.tokens).toBe("10");
    });

    it("settles on the ROW's price, not the offering's current one", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      // A submitted order that died after its verdict: agreed at £1.00/token.
      await owner.query(
        `insert into orders
           (tenant_id, participation_id, offering_id, status, tokens, price_per_token_minor, currency, client_ref)
         values ($1,$2,$3,'submitted',10,100,'GBP','ref-repriced')`,
        [TENANT, PARTICIPATION, offeringId],
      );
      // ...and the operator repriced afterwards. The resume must settle the
      // bargain that was struck, not today's number.
      await owner.query(`update offerings set price_per_token_minor = 900 where id = $1`, [
        offeringId,
      ]);

      const resumed = await invest(offeringId, "10", "ref-repriced");
      expect(resumed.status).toBe("accepted");

      const [entry] = await rowsOf<{ amount_minor: string }>(
        `select amount_minor::text from ledger_entries where tenant_id = $1 limit 1`,
        [TENANT],
      );
      // 10 x 100p = 1000p, the agreed price. 10 x 900p would be 9000p.
      expect(entry?.amount_minor).toBe("1000");
    });

    it("HEALS an accepted order whose posting never landed", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      // The state a crash between the transition and the posting leaves: the
      // order is decided and carries its verdict, and no money has moved.
      const [verdict] = await rowsOf<{ id: string }>(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
         values ($1,$2,'INVEST',true,'[]'::jsonb,'v1','{}'::jsonb) returning id`,
        [TENANT, INVESTOR],
      );
      const [planted] = await rowsOf<{ id: string }>(
        `insert into orders
           (tenant_id, participation_id, offering_id, verdict_id, status, tokens,
            price_per_token_minor, currency, client_ref, decided_at)
         values ($1,$2,$3,$4,'accepted',10,100,'GBP','ref-heal', now()) returning id`,
        [TENANT, PARTICIPATION, offeringId, verdict!.id],
      );
      expect(await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).toHaveLength(0);

      // The retry that reaches the dedupe branch IS the retry the docblock
      // promises completes it. Returning without re-firing made that false.
      const healed = await invest(offeringId, "10", "ref-heal");
      expect(healed.orderId).toBe(planted!.id);
      expect(healed.status).toBe("accepted");
      expect(healed.deduplicated).toBe(true);

      expect(await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).toHaveLength(2);
      const events = await rowsOf<{ type: string }>(
        `select type from events where stream = $1`,
        [`order:${planted!.id}`],
      );
      expect(events.map((e) => e.type)).toEqual(["OrderAccepted"]);

      // And a SECOND retry writes nothing at all — the heal is idempotent, or
      // it is just a slower way to double-post.
      await invest(offeringId, "10", "ref-heal");
      expect(await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).toHaveLength(2);
      expect(await rowsOf(`select 1 from events where stream = $1`, [`order:${planted!.id}`])).toHaveLength(1);
    });
  });

    it("HEALS the chain raise of an accepted order whose settle job was lost", async () => {
      // THE CRASH SIMULATION (architect rider on #119). `submitOrder` commits the
      // transition, posts, then raises — each in its own transaction — so a crash
      // between the last two leaves an accepted order with no chain work queued.
      //
      // The raise now joins the heal set for exactly the reason the posting did:
      // the retry that reaches this branch IS the retry the docblock promises
      // completes the order. Ruling 18 barred an auto-raise TRIGGER; this is
      // B23's established heal, fired by a client on the same idempotent key.
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      const first = await invest(offeringId, "10", "ref-raise-heal");
      expect(first.status).toBe("accepted");
      expect(first.chainRaise?.settlement).toBe("queued");

      // The crash: the job the first call raised is gone.
      await owner.query(`delete from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]);
      expect(
        await rowsOf(`select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]),
      ).toHaveLength(0);

      const healed = await invest(offeringId, "10", "ref-raise-heal");
      expect(healed.deduplicated).toBe(true);
      expect(healed.status).toBe("accepted");
      expect(healed.chainRaise?.settlement, "the heal re-raises").toBe("queued");

      const jobs = await rowsOf<{ domain_ref: string }>(
        `select domain_ref from chain_jobs where kind = 'settle' and tenant_id = $1`,
        [TENANT],
      );
      expect(jobs.map((j) => j.domain_ref), "the job exists again").toEqual([first.orderId]);

      // AND A THIRD CALL CONVERGES rather than adding a second. Without this the
      // test would prove the heal writes, not that it converges — and a heal that
      // duplicates is a slower way to raise two settlements for one order (C32).
      await invest(offeringId, "10", "ref-raise-heal");
      expect(
        await rowsOf(`select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]),
        "one order, one settle job, however many retries",
      ).toHaveLength(1);
    });

    it("carries the order's own verdict in the settle intent — at acceptance and at the heal (chain chore 1, R-10)", async () => {
      // THE VERDICT RIDES THE INTENT. The settlement is born in the gateway, so
      // the INVEST verdict that accepted the order travels in the settle job and
      // is written on the row there, FK-checked. Both raise sites carry it: the
      // acceptance, where the verdict was just recorded, and the heal, where it
      // is read back from the order's own row — and its outcome is the verdict's
      // own letter, never a constant.
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      const first = await invest(offeringId, "10", "ref-verdict-rides");
      expect(first.status).toBe("accepted");
      const [order] = await rowsOf<{ verdict_id: string }>(`select verdict_id from orders where id = $1`, [
        first.orderId,
      ]);
      const params = async () =>
        (
          await rowsOf<{ params: Record<string, unknown> }>(
            `select params from chain_jobs where kind = 'settle' and domain_ref = $1`,
            [first.orderId],
          )
        )[0]?.params;
      expect(await params(), "the acceptance carries the verdict that accepted the order").toMatchObject({
        verdictId: order!.verdict_id,
        outcome: "approved",
      });

      // THE HEAL: the job lost, the retry re-raises it from the order's own row.
      await owner.query(`delete from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]);
      const healed = await invest(offeringId, "10", "ref-verdict-rides");
      expect(healed.deduplicated).toBe(true);
      expect(await params(), "the heal carries the same verdict, read from the order").toMatchObject({
        verdictId: order!.verdict_id,
        outcome: "approved",
      });
    });

    it("raises NOTHING when the healed order is not accepted", async () => {
      // THE GUARD ON THE RULING, and my first ladder missed it: moving the raise
      // outside `healed === "accepted"` passed every test, because none of them
      // healed a REFUSED order.
      //
      // It matters. A refused order moved no money and conveys no tokens; raising
      // an investor account and a settlement for one would put a key on chain for
      // a purchase that did not happen, and queue a settlement with nothing to
      // settle. The guard is the same one the posting above sits behind.
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();

      const [verdict] = await rowsOf<{ id: string }>(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
         values ($1,$2,'INVEST',false,'[]'::jsonb,'v1','{}'::jsonb) returning id`,
        [TENANT, INVESTOR],
      );
      await owner.query(
        `insert into orders
           (tenant_id, participation_id, offering_id, verdict_id, status, tokens,
            price_per_token_minor, currency, client_ref, decided_at)
         values ($1,$2,$3,$4,'refused',10,100,'GBP','ref-refused-heal', now())`,
        [TENANT, PARTICIPATION, offeringId, verdict!.id],
      );

      const healed = await invest(offeringId, "10", "ref-refused-heal");
      expect(healed.deduplicated).toBe(true);
      expect(healed.status).toBe("refused");
      expect(healed.chainRaise, "a refused order raises nothing").toBeNull();

      expect(
        await rowsOf(`select 1 from chain_jobs where tenant_id = $1`, [TENANT]),
        "no account, no settlement, for an order that was refused",
      ).toHaveLength(0);
    });

    it("leaves a healed order untouched when the interlock refuses the raise", async () => {
      // The interlock working ON THE HEAL PATH. No completed chain half, so
      // `settle` refuses `AssetNotOnChain` — and that must not disturb an order
      // that is already accepted and already posted.
      //
      // ON AN OFFERING PUT LIVE BY THE OWNER'S HAND (desk chore 10, addendum 1, C):
      // since desk chore 10 a draft publishes only on an asset that is on chain, so
      // the act cannot make this state. An offering live from before the gate on an
      // asset never tokenised — Series C's state on the founder's database — is the
      // one state in which the interlock can still refuse, and this test stands on it.
      const offeringId = await aLiveOfferingBeforeTheGate(100n, await aRuleset());
      await aParticipant();
      // Deliberately NO completeChainHalf: the asset has never been tokenized.

      const first = await invest(offeringId, "10", "ref-raise-refused");
      expect(first.status).toBe("accepted");
      expect(first.chainRaise?.settlement).toBe("AssetNotOnChain");

      const healed = await invest(offeringId, "10", "ref-raise-refused");
      expect(healed.deduplicated).toBe(true);
      expect(healed.status, "the order is untouched by a refused raise").toBe("accepted");
      expect(healed.chainRaise?.settlement).toBe("AssetNotOnChain");

      // The order stands, its money stands, and nothing was queued for an asset
      // that is not on chain.
      const [order] = await rowsOf<{ status: string }>(
        `select status from orders where id = $1`,
        [first.orderId],
      );
      expect(order?.status).toBe("accepted");
      expect(await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).toHaveLength(2);
      expect(
        await rowsOf(`select 1 from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]),
      ).toHaveLength(0);

      // The investor account is raised regardless — it is C7's act and does not
      // depend on the asset's chain half.
      expect(
        await rowsOf(
          `select 1 from chain_jobs where kind = 'provision_investor_account' and tenant_id = $1`,
          [TENANT],
        ),
      ).toHaveLength(1);
    });

  describe("what it refuses structurally, before any verdict exists", () => {
    it("refuses an offering that is not live", async () => {
      const rulesetVersion = await aRuleset();
      const offeringId = await aLiveOffering(100n, rulesetVersion);
      await aParticipant();
      await owner.query(`update offerings set status = 'paused' where id = $1`, [offeringId]);

      await expect(invest(offeringId, "5", "ref-paused")).rejects.toThrow(OfferingNotOpenError);
      // Structural refusals are not compliance decisions, so they leave no
      // verdict and no order — there is nothing to be evidence OF.
      expect(await rowsOf(`select 1 from orders where tenant_id = $1`, [TENANT])).toHaveLength(0);
      expect(await rowsOf(`select 1 from verdicts where tenant_id = $1`, [TENANT])).toHaveLength(0);
    });
  });

  /**
   * C4 + amendment 1. These are CONSTRAINT proofs, so the refusal IS the
   * assertion and the attempt has to be made — the case CLAUDE.md rule 3 does
   * not cover. Which makes rule 10 apply instead: each runs inside a
   * transaction that always rolls back, because if the CHECK ever regresses the
   * attempt SUCCEEDS, and a stray row then blocks the constraint from being
   * restored. That has cost twice already (ADR-0015's tenant FK, ADR-0016's
   * status CHECK).
   */
  describe("C4: the verdict biconditional", () => {
    async function attempt(sql: string, params: unknown[]): Promise<string | null> {
      const client = await owner.connect();
      try {
        await client.query("begin");
        await client.query(sql, params);
        return null;
      } catch (cause) {
        return (cause as Error).message;
      } finally {
        // ALWAYS. Not in the success path, not conditionally — a rollback that
        // depends on the outcome is a rollback that will not happen the day the
        // outcome changes.
        await client.query("rollback");
        client.release();
      }
    }

    async function seedOrder(): Promise<{ orderId: string; verdictId: string }> {
      const offeringId = await aLiveOffering(100n, await aRuleset());
      await aParticipant();
      const result = await invest(offeringId, "10", "ref-check");
      const [row] = await rowsOf<{ verdict_id: string }>(
        `select verdict_id from orders where id = $1`,
        [result.orderId],
      );
      return { orderId: result.orderId, verdictId: row!.verdict_id };
    }

    it("REFUSES an accepted order whose verdict is removed", async () => {
      const { orderId } = await seedOrder();
      const error = await attempt(`update orders set verdict_id = null where id = $1`, [orderId]);
      expect(error).toMatch(/orders_verdict_iff_decided/);
      // THIS TENANT'S ORDERS, not the table's: the stranger's submitted order
      // stands beside them with no verdict, lawfully (C1c, R-3).
      expect(
        await rowsOf(`select 1 from orders where tenant_id = $1 and verdict_id is null`, [TENANT]),
      ).toHaveLength(0);
    });

    it("REFUSES a submitted order that carries a verdict — the direction an implication would allow", async () => {
      // The mirror case, and the reason this is `=` rather than `OR`. A one-way
      // CHECK would permit a submitted row holding a verdict: a decision with
      // nothing decided, which nothing downstream expects and no code produces.
      const { orderId, verdictId } = await seedOrder();
      const error = await attempt(
        `update orders set status = 'submitted', verdict_id = $2 where id = $1`,
        [orderId, verdictId],
      );
      expect(error).toMatch(/orders_verdict_iff_decided/);
      expect(
        await rowsOf(`select 1 from orders where status = 'submitted' and verdict_id is not null`),
      ).toHaveLength(0);
    });

    it("REFUSES a client_ref outside the bounded shape", async () => {
      const { orderId } = await seedOrder();
      const error = await attempt(`update orders set client_ref = $2 where id = $1`, [
        orderId,
        "a".repeat(65),
      ]);
      expect(error).toMatch(/orders_client_ref_shape/);
    });
  });

  describe("B15: a verdict replays against the version it names", () => {
    it("reproduces the decision even after that ruleset is ARCHIVED", async () => {
      const rulesetVersion = await aRuleset(["professional"]);
      const offeringId = await aLiveOffering(100n, rulesetVersion);
      await aParticipant("retail");

      const result = await invest(offeringId, "5", "ref-replay");
      const [order] = await rowsOf<{ verdict_id: string }>(
        `select verdict_id from orders where id = $1`,
        [result.orderId],
      );
      const [stored] = await rowsOf<{
        allowed: boolean;
        reasons: string[];
        ruleset_version: string;
        context: Record<string, string>;
      }>(`select allowed, reasons, ruleset_version, context from verdicts where id = $1`, [
        order!.verdict_id,
      ]);

      // The ruleset stops being selectable for new offerings...
      await archiveRuleset({ tenantId: TENANT, actorUserId: ACTOR, version: rulesetVersion });

      // ...and resolution is never status-filtered (ADR-0016), so the evidence
      // still replays. A verdict that cannot be reproduced once its ruleset is
      // retired is not evidence of anything.
      const definitions = await resolveDefinitions(TENANT, [stored!.ruleset_version]);
      const replayed = evaluate({
        action: "INVEST",
        subject: {
          investorCategory: stored!.context.investorCategory ?? null,
          jurisdiction: stored!.context.jurisdiction ?? null,
          verifiedAt: new Date(stored!.context.verifiedAt!),
        },
        amount: moneyFromMinorUnits(BigInt(stored!.context.amountMinor!), stored!.context.currency!),
        definition: definitions.get(stored!.ruleset_version)!,
        rulesetVersion: stored!.ruleset_version,
      });

      expect(replayed.allowed).toBe(stored!.allowed);
      expect(replayed.reasons).toEqual(stored!.reasons);
    });
  });

  /**
   * SPEC-0005 W1 — THE REQUIREMENT AT ACCEPTANCE: the brief's decoys (a) and (c).
   *
   * An order under an offering that requires a mediator is REFERRED: its settle
   * intent carries no verdict, so the gateway births the settlement without one
   * and nothing can sign it until a person decides (`settle_verdict` takes both
   * keys or neither). Under an offering that does not — or one published before
   * W1, its columns at their defaults — the order is CLEARED and its own verdict
   * rides, exactly as chain chore 1 left it. A referral row is written for every
   * evaluation, naming the order and the offering. All of it read from the
   * outbox and the rows.
   *
   * COMMITTED RED (W1 commit 1): migration 0058 makes the table and the columns
   * (commit 2), `publishOffering` pins the requirement (commit 3), and
   * `submitOrder` reads it (commit 4).
   */
  describe("W1: the offering's requirement at acceptance — referred or cleared, a referral per evaluation (decoys a, c)", () => {
    const settleParams = async (orderId: string) =>
      (
        await rowsOf<{ params: Record<string, unknown> }>(
          `select params from chain_jobs where kind = 'settle' and domain_ref = $1`,
          [orderId],
        )
      )[0]?.params;
    const referralsOf = (orderId: string) =>
      rowsOf<{ order_id: string; offering_id: string; outcome: string; detail: Record<string, unknown> }>(
        `select order_id, offering_id, outcome, detail from referrals where tenant_id = $1 and order_id = $2`,
        [TENANT, orderId],
      );
    const verdictOf = async (orderId: string) =>
      (await rowsOf<{ verdict_id: string }>(`select verdict_id from orders where id = $1`, [orderId]))[0]!.verdict_id;
    const referredEvents = (orderId: string) =>
      rowsOf<{ payload: Record<string, unknown> }>(
        `select payload from events where tenant_id = $1 and stream = $2 and type = 'SettlementReferred'`,
        [TENANT, `order:${orderId}`],
      );

    it("(c) a referred order's settle intent carries NO verdict — neither key — its referral names the order and the offering, and its money is posted as ever", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset(), REQUIRED);
      await aParticipant();

      const order = await invest(offeringId, "10", "ref-referred");
      expect(order.status, "a referred order is still an accepted order").toBe("accepted");
      const params = await settleParams(order.orderId);
      expect(params, "the settle job is raised as for any accepted order").toBeDefined();
      expect(Object.keys(params!), "both keys or neither (`settle_verdict`) — neither").not.toContain("verdictId");
      expect(Object.keys(params!)).not.toContain("outcome");

      expect(await referralsOf(order.orderId)).toEqual([
        { order_id: order.orderId, offering_id: offeringId, outcome: "referred", detail: expect.any(Object) },
      ]);
      expect(await referredEvents(order.orderId), "SettlementReferred, once, on the order's stream").toHaveLength(1);
      // THE REFERRAL CHANGES WHO SIGNS, NOT WHAT WAS AGREED: the order-time verdict and the posting stand.
      expect(await verdictOf(order.orderId)).not.toBeNull();
      expect(await rowsOf(`select 1 from ledger_entries where tenant_id = $1`, [TENANT])).toHaveLength(2);
    });

    it("(c) a cleared order's settle intent carries its verdict and its outcome, and its referral says cleared", async () => {
      const offeringId = await aLiveOffering(100n, await aRuleset(), NOT_REQUIRED);
      await aParticipant();

      const order = await invest(offeringId, "10", "ref-cleared");
      expect(await settleParams(order.orderId)).toMatchObject({ verdictId: await verdictOf(order.orderId), outcome: "approved" });
      expect(await referralsOf(order.orderId)).toEqual([
        { order_id: order.orderId, offering_id: offeringId, outcome: "cleared", detail: expect.any(Object) },
      ]);
      expect(await referredEvents(order.orderId), "no SettlementReferred for a cleared order").toHaveLength(0);
    });

    it("(a) an offering published before W1 — its columns at their defaults — clears its order, and the referral records why: no reason was ever pinned", async () => {
      const offeringId = await aPreW1Offering(100n, await aRuleset());
      await aParticipant();
      await completeChainHalf(await assetOf(offeringId));

      const order = await invest(offeringId, "10", "ref-pre-w1");
      expect(await settleParams(order.orderId)).toMatchObject({ verdictId: await verdictOf(order.orderId), outcome: "approved" });
      const [referral] = await referralsOf(order.orderId);
      expect(referral?.outcome).toBe("cleared");
      // THE WORDS' SOURCE: not required, and no reason — "(before W1)" on every surface that reads it.
      expect(referral?.detail).toMatchObject({ mediatorRequired: false, mediatorRequirementReason: null });
    });

    it("(a) two offerings of ONE asset with opposite settings refer and clear their OWN orders — whichever the asset lists first", async () => {
      const ruleset = await aRuleset();
      const required = await aLiveOffering(100n, ruleset, REQUIRED);
      const notRequired = await anotherOffering(required, 100n, ruleset, NOT_REQUIRED);
      await aParticipant();

      // BOTH DIRECTIONS, so an asset-wide pick — either offering, by any order — is wrong for one of them.
      const referred = await invest(required, "10", "ref-two-regimes-1");
      const cleared = await invest(notRequired, "10", "ref-two-regimes-2");
      expect((await referralsOf(referred.orderId)).map((r) => [r.offering_id, r.outcome])).toEqual([[required, "referred"]]);
      expect((await referralsOf(cleared.orderId)).map((r) => [r.offering_id, r.outcome])).toEqual([[notRequired, "cleared"]]);
      expect(Object.keys((await settleParams(referred.orderId))!)).not.toContain("verdictId");
      expect(await settleParams(cleared.orderId)).toMatchObject({ verdictId: await verdictOf(cleared.orderId), outcome: "approved" });
    });

    it("(c) the heal re-raises a referred order WITHOUT its verdict, and evaluates once — one referral however many retries", async () => {
      // THE SECOND RAISE SITE (chain chore 1, R-10): the heal reads the order's own
      // row and re-raises. It must read the referral too, or a retry would hand
      // the gateway the INVEST verdict a person was meant to replace.
      const offeringId = await aLiveOffering(100n, await aRuleset(), REQUIRED);
      await aParticipant();

      const first = await invest(offeringId, "10", "ref-referred-heal");
      await owner.query(`delete from chain_jobs where kind = 'settle' and tenant_id = $1`, [TENANT]);
      const healed = await invest(offeringId, "10", "ref-referred-heal");
      expect(healed.deduplicated).toBe(true);
      const params = await settleParams(first.orderId);
      expect(params, "the heal raised the settle job again").toBeDefined();
      expect(Object.keys(params!), "and without the verdict").not.toContain("verdictId");
      expect(Object.keys(params!)).not.toContain("outcome");
      expect(await referralsOf(first.orderId), "one evaluation, one row").toHaveLength(1);
      expect(await referredEvents(first.orderId), "one SettlementReferred").toHaveLength(1);
    });
  });
});
