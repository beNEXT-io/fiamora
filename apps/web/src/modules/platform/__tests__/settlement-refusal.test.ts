import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "pg";
import {
  ASSET_A,
  ENTITY_A,
  TENANT_A,
  TENANT_B,
  cleanup,
  deleteChain,
  ownerPool,
  seedIssuance,
  seedTwoTenants,
} from "@/db/__tests__/helpers";
import { refuseIngestedSettlement, SettlementNotRefusableError } from "../index";

/**
 * THE LIVED-IN-DATABASE DECOY (SPEC-0005 C1c, register item R-3): a stranger's
 * operator holding one verdict of its own, planted once and swept at the end.
 * "It wrote nothing on the way to refusing" used to count the WHOLE `verdicts`
 * table, and was right only while this file was alone in the database — on the
 * founder's it met two walkthroughs' verdicts and failed. The scoped assertion
 * must count only what this file's tenants hold, with the stranger's row
 * standing beside them.
 */
const STRANGER_TENANT = "5e771e00-0000-4000-8000-000000000001";

/**
 * SPEC-0004 R2 — the default-refuse, ruling 31.
 *
 * A stranger raises a settlement in one of our assets. We hold a mediator seat,
 * so it cannot execute without our affirmation, and the ruled posture is to
 * withhold it. There is NO approve path in this slice, deliberately.
 *
 * The letter's three properties live in DDL, so these tests assert the BEHAVIOUR
 * — that the refusal is recorded and the signature instructed — while the
 * constraint proofs beside them assert the letter cannot be misused.
 */
describe("SPEC-0004 R2: refusing an ingested settlement", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    await owner.query(`delete from verdicts where tenant_id = $1`, [STRANGER_TENANT]);
    await owner.query(`delete from tenants where id = $1`, [STRANGER_TENANT]);
    await owner.query(`insert into tenants (id, name, slug) values ($1,'R2 Stranger','r2-stranger')`, [
      STRANGER_TENANT,
    ]);
    // A settlement refusal names nobody and cites no rulebook (the two CHECKs),
    // so it is the one verdict a stranger's tenant can hold with no user.
    await owner.query(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, context)
       values ($1, null, 'REFUSE_SETTLEMENT', false, '["UNKNOWN_COUNTERPARTY"]'::jsonb, '{}'::jsonb)`,
      [STRANGER_TENANT],
    );
  });
  afterEach(async () => {
    await deleteChain(owner);
    await owner.query(`delete from verdicts where tenant_id = any($1::uuid[])`, [
      [TENANT_A, TENANT_B],
    ]);
    // In FK order, and BROADER than what any one test plants: the sweep that
    // only tidies today's rows is the one that breaks tomorrow's test.
    await owner.query(`delete from participations where tenant_id = any($1::uuid[])`, [
      [TENANT_A, TENANT_B],
    ]);
    await owner.query(`delete from invitations where tenant_id = any($1::uuid[])`, [
      [TENANT_A, TENANT_B],
    ]);
    await owner.query(`delete from users where email like '%@f.test'`);
  });
  afterAll(async () => {
    await cleanup(owner);
    await owner.query(`delete from verdicts where tenant_id = $1`, [STRANGER_TENANT]);
    await owner.query(`delete from tenants where id = $1`, [STRANGER_TENANT]);
    await owner.end();
  });

  /** A tokenized asset for TENANT_A, returning its chain asset id. */
  async function aTokenizedAsset(): Promise<string> {
    const { rows } = await owner.query(
      `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
       values ($1, $2, 'ZZR2AAAA01', 1000, 'complete', 71) returning id`,
      [TENANT_A, ASSET_A],
    );
    return rows[0].id as string;
  }

  /** An external settlement, with whatever legs the case needs. */
  async function anIngested(
    chainAssetId: string,
    ref: string,
    legs: { sender: string; receiver: string }[],
  ): Promise<string> {
    const { rows } = await owner.query(
      `insert into chain_settlements
         (tenant_id, origin, order_id, domain_state, settlement_ref, chain_asset_id)
       values ($1,'external',null,'pending',decode($2,'hex'),$3) returning id`,
      [TENANT_A, ref, chainAssetId],
    );
    const id = rows[0].id as string;
    for (const [i, leg] of legs.entries()) {
      await owner.query(
        `insert into chain_settlement_legs
           (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount)
         values ($1,$2,$3,decode($4,'hex'),decode($5,'hex'),100)`,
        [TENANT_A, id, i, leg.sender.repeat(32), leg.receiver.repeat(32)],
      );
    }
    return id;
  }

  /**
   * Two participations of TENANT_A's own, built rather than found.
   *
   * `participations` needs a user, a venue and an invitation, all NOT NULL, so
   * the whole chain is created here. The venue comes from `seedTwoTenants`.
   */
  async function twoOwnInvestors(): Promise<string[]> {
    const { rows: venue } = await owner.query(
      `select id from marketplaces where tenant_id = $1 limit 1`,
      [TENANT_A],
    );
    const marketplaceId = venue[0].id as string;
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const email = `r2-investor-${i}-${Date.now()}@f.test`;
      const { rows: u } = await owner.query(
        `insert into users (email) values ($1) returning id`,
        [email],
      );
      const { rows: inv } = await owner.query(
        `insert into invitations
           (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
         values ($1,$2,$3,$4, now() + interval '30 days', $5) returning id`,
        [TENANT_A, marketplaceId, email, `r2-hash-${i}-${Date.now()}`, u[0].id as string],
      );
      const { rows: p } = await owner.query(
        `insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
         values ($1,$2,$3,$4) returning id`,
        [TENANT_A, marketplaceId, u[0].id as string, inv[0].id as string],
      );
      ids.push(p[0].id as string);
    }
    return ids;
  }

  async function verdictRow(verdictId: string) {
    const { rows } = await owner.query(
      `select action, allowed, subject_id, ruleset_version, reasons, context
         from verdicts where id = $1`,
      [verdictId],
    );
    return rows[0];
  }

  it("refuses two strangers, and the verdict names nobody and cites nothing", async () => {
    const chainAssetId = await aTokenizedAsset();
    const settlementId = await anIngested(chainAssetId, "b1".repeat(32), [
      { sender: "f1", receiver: "f2" },
    ]);

    const result = await refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId });

    expect(result.reasons).toEqual(["UNKNOWN_COUNTERPARTY"]);
    const v = await verdictRow(result.verdictId);
    expect(v.action).toBe("REFUSE_SETTLEMENT");
    expect(v.allowed, "never yes").toBe(false);
    expect(v.subject_id, "no defendant").toBeNull();
    expect(v.ruleset_version, "no rulebook").toBeNull();
    // The parties stay recoverable from the row without being accused by it.
    expect(v.context.settlementId).toBe(settlementId);
    // R-48 (chain chore 4): EACH LEG AS THE PAGE PRINTS ITS PARTIES — two strangers, said so — beside the ids.
    expect(v.context.legs).toEqual([
      { legId: 0, amount: "100", senderParticipationId: null, receiverParticipationId: null, sender: { kind: "unknown" }, receiver: { kind: "unknown" } },
    ]);

    // AND THE SIGNATURE IS INSTRUCTED — the verdict alone refuses nothing on
    // chain. `rejected` by name; the runner derives `accept` from it.
    const { rows: job } = await owner.query(
      `select kind, domain_ref, params from chain_jobs where id = $1`,
      [result.jobId],
    );
    expect(job[0].kind).toBe("mediate");
    expect(job[0].domain_ref).toBe(`${settlementId}:${result.verdictId}`);
    expect(job[0].params.outcome).toBe("rejected");
  });

  /**
   * THE ARM THAT MATTERS MOST TO GET RIGHT. A settlement whose legs the ingest
   * has not filled is refused for THAT, not for having strangers on legs nobody
   * has read. Blurring the two would make the record say something untrue about
   * parties that were never examined.
   */
  it("distinguishes a settlement awaiting its legs from one carrying strangers", async () => {
    const chainAssetId = await aTokenizedAsset();
    const settlementId = await anIngested(chainAssetId, "b2".repeat(32), []);

    const result = await refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId });

    expect(result.reasons).toEqual(["LEGS_NOT_YET_INGESTED"]);
    const v = await verdictRow(result.verdictId);
    expect(v.allowed).toBe(false);
    expect(v.subject_id).toBeNull();
    expect(v.context.legs).toEqual([]);
  });

  /**
   * EVEN WHEN EVERY PARTY IS OURS. This is what makes the default a POSTURE
   * rather than a filter: there is no approve path for external settlements in
   * this slice, so a settlement between two of our own investors is still
   * refused — under its own reason code, so the day an approve path is
   * chartered these rows are findable.
   */
  it("still refuses when every party resolves to one of ours, under its own code", async () => {
    const chainAssetId = await aTokenizedAsset();
    // SEEDED, NEVER SKIPPED. An earlier draft read whatever participations
    // happened to exist and returned early when there were none — and there are
    // none, so the test passed while asserting nothing. A test that opts out
    // when its fixture is missing is a test that reports on the fixture.
    const parts = await twoOwnInvestors();
    expect(parts, "the case needs two parties of ours to be about anything").toHaveLength(2);
    for (const [i, participationId] of parts.entries()) {
      await owner.query(
        `insert into chain_investor_accounts
           (tenant_id, participation_id, account_public_key, encryption_public_key,
            derivation_label)
         values ($1,$2,decode($3,'hex'),decode($3,'hex'),$4)`,
        [TENANT_A, participationId, (i === 0 ? "c1" : "c2").repeat(32), `investor:${participationId}`],
      );
    }
    const settlementId = await anIngested(chainAssetId, "b3".repeat(32), [
      { sender: "c1", receiver: "c2" },
    ]);

    const result = await refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId });

    expect(result.reasons).toEqual(["NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS"]);
    const v = await verdictRow(result.verdictId);
    expect(v.allowed, "the posture holds even among our own").toBe(false);
    expect(v.subject_id, "and it still accuses nobody").toBeNull();
    expect(v.context.allPartiesKnown).toBe(true);
  });

  /**
   * R-48 (chain chore 4, ruling 9.6) — OUR ISSUER ON A LEG IS NO STRANGER. A
   * settlement from our issuer's account to our investor's is refused under
   * the posture's own code alone, never `UNKNOWN_COUNTERPARTY`: the fold counts
   * an issuer's account of ours as known. And the record says who was on the
   * leg as the page prints it — the issuer by its entity, the investor by
   * participation — beside the participation ids, which name no issuer.
   */
  it("R-48 — refuses our issuer to our investor under the posture's code alone, and records each leg's parties as the page prints them", async () => {
    const chainAssetId = await aTokenizedAsset();
    const [participationId] = await twoOwnInvestors();
    await owner.query(
      `insert into chain_investor_accounts (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
       values ($1, $2, decode($3, 'hex'), decode($3, 'hex'), $4)`,
      [TENANT_A, participationId, "c4".repeat(32), `investor:${participationId}`],
    );
    await owner.query(
      `insert into chain_issuer_accounts (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
       values ($1, $2, decode($3, 'hex'), decode($3, 'hex'), 'issuer:cc4-refusal')`,
      [TENANT_A, ENTITY_A, "d4".repeat(32)],
    );
    const settlementId = await anIngested(chainAssetId, "b6".repeat(32), [{ sender: "d4", receiver: "c4" }]);

    const result = await refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId });

    expect(result.reasons, "our issuer is no stranger").toEqual(["NO_APPROVAL_PATH_FOR_EXTERNAL_SETTLEMENTS"]);
    const v = await verdictRow(result.verdictId);
    expect(v.context.allPartiesKnown).toBe(true);
    expect(v.context.legs).toEqual([
      {
        legId: 0,
        amount: "100",
        senderParticipationId: null,
        receiverParticipationId: participationId,
        sender: { kind: "issuer", legalEntityId: ENTITY_A },
        receiver: { kind: "investor", participationId },
      },
    ]);
  });

  it("refuses to act twice on one settlement — the verdict is what closes it", async () => {
    const chainAssetId = await aTokenizedAsset();
    const settlementId = await anIngested(chainAssetId, "b4".repeat(32), [
      { sender: "f1", receiver: "f2" },
    ]);

    await refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId });

    // The mediate runner links the verdict to the settlement; until it drains,
    // the row is unjudged. Simulate the link so the second call sees a settled
    // question rather than an open one.
    const { rows: v } = await owner.query(
      `select id from verdicts where reference = $1`,
      [`settlement.refused:${settlementId}`],
    );
    await owner.query(
      `update chain_settlements set verdict_id = $1, verdict_allowed = false where id = $2`,
      [v[0].id as string, settlementId],
    );

    await expect(
      refuseIngestedSettlement({ tenantId: TENANT_A, assetId: ASSET_A, settlementId }),
    ).rejects.toBeInstanceOf(SettlementNotRefusableError);
  });

  it("cannot refuse another tenant's settlement, even naming its id", async () => {
    const chainAssetId = await aTokenizedAsset();
    const settlementId = await anIngested(chainAssetId, "b5".repeat(32), [
      { sender: "f1", receiver: "f2" },
    ]);

    await expect(
      refuseIngestedSettlement({ tenantId: TENANT_B, assetId: ASSET_A, settlementId }),
    ).rejects.toBeInstanceOf(SettlementNotRefusableError);

    // THIS FILE'S TENANTS, not the table: the stranger's verdict stands beside
    // them and is not this test's to count (C1c, R-3).
    const { rows } = await owner.query(
      `select count(*)::int as n from verdicts where tenant_id = any($1::uuid[])`,
      [[TENANT_A, TENANT_B]],
    );
    expect(rows[0].n, "and it wrote nothing on the way to refusing").toBe(0);
  });
});
