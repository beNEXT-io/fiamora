/**
 * PR 11, item 3 — THE INVESTOR'S OWN HOLDINGS, composed in `platform`.
 *
 * The projection's derived sum is the chain seam's (`holdingsFor`, C19); the
 * asset's NAME is `platform`'s (`assets` is its table — module rule 2, and the
 * boundaries guard goes red the moment the seam imports it). So the read is
 * composed here, where both halves are legal — `listIngestedForRefusal`'s
 * shape — keyed on the domain asset id the seam returns, and it hands the
 * page the name, the count and the row count and NOTHING of the chain's:
 * no chain code, no account key, no chain asset id.
 *
 * TWO ASSETS IN ONE TENANT (rule 16): the decoy asset is planted FIRST so a
 * name picked by tenant alone would be the wrong one, and each position is
 * asserted against ITS name.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ASSET_A, cleanup, ownerPool, seedIssuance, seedTwoTenants, TENANT_A } from "@/db/__tests__/helpers";
import { listOwnHoldings } from "../index";

/** This file's own lanes (rule 27): asset, key bytes, block. */
const ASSET_DECOY = "a3333333-3333-4333-8333-333333333333";
const KEY = Buffer.alloc(32, 0x3a);
const BLOCK = 26_900_003;
const SLUG = "rls-a-market";

describe("listOwnHoldings — the investor's holdings, the name from platform, the sum from the chain (item 3)", () => {
  let owner: Pool;
  let userId: string;
  let participationId: string;
  let emptyUserId: string;

  async function participant(tag: string): Promise<{ userId: string; participationId: string }> {
    const email = `platform-holdings-${tag}@example.invalid`;
    const { rows: user } = await owner.query(`insert into users (email) values ($1) returning id`, [email]);
    const { rows: venue } = await owner.query(`select id from marketplaces where slug = $1`, [SLUG]);
    const { rows: invitation } = await owner.query(
      `insert into invitations (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
       values ($1, $2, $3, $4, now() + interval '1 day', $5) returning id`,
      [TENANT_A, venue[0].id, email, `platform-holdings-${tag}`, user[0].id],
    );
    const { rows: participation } = await owner.query(
      `insert into participations (tenant_id, marketplace_id, user_id, invitation_id, verified_at, jurisdiction, investor_category)
       values ($1, $2, $3, $4, now(), 'GB', 'retail') returning id`,
      [TENANT_A, venue[0].id, user[0].id, invitation[0].id],
    );
    return { userId: user[0].id as string, participationId: participation[0].id as string };
  }

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    // THE DECOY FIRST: a second asset of the same tenant, with its own name.
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       select $1, tenant_id, legal_entity_id, 'A Preference', instrument_type, 500 from assets where id = $2`,
      [ASSET_DECOY, ASSET_A],
    );
    ({ userId, participationId } = await participant("held"));
    ({ userId: emptyUserId } = await participant("empty"));

    const chain: Record<string, string> = {};
    for (const [assetId, code] of [
      [ASSET_DECOY, "ZZPLATH002"],
      [ASSET_A, "ZZPLATH001"],
    ] as const) {
      const { rows } = await owner.query(
        `insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1, $2, $3, 1000, 'complete') returning id`,
        [TENANT_A, assetId, code],
      );
      chain[assetId] = rows[0].id as string;
    }
    await owner.query(
      `insert into chain_investor_accounts
         (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
       values ($1, $2, $3, $4, 'investor/platform-holdings')`,
      [TENANT_A, participationId, KEY, Buffer.alloc(32, 0x3b)],
    );
    // A Ordinaries: delivered 100. A Preference: delivered 40 and returned 40.
    const rows: Array<[string, number, bigint]> = [
      [chain[ASSET_A]!, 0, 100n],
      [chain[ASSET_DECOY]!, 1, 40n],
      [chain[ASSET_DECOY]!, 2, -40n],
    ];
    for (const [chainAssetId, index, delta] of rows) {
      await owner.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, block_number, event_index, observed_at, block_time)
         values ($1, $2, $3, $4, $5, $6, now(), now())`,
        [TENANT_A, chainAssetId, KEY, delta, BLOCK, index],
      );
    }
  });

  afterAll(async () => {
    await owner.query(`delete from chain_holdings_events where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from chain_investor_accounts where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from chain_assets where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from participations where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from invitations where tenant_id = $1`, [TENANT_A]);
    await owner.query(`delete from users where email like 'platform-holdings-%@example.invalid'`);
    await owner.query(`delete from assets where id = $1`, [ASSET_DECOY]);
    await cleanup(owner);
    await owner.end();
  });

  it("names each position by ITS asset — two assets in one tenant, the decoy planted first", async () => {
    const holdings = await listOwnHoldings(userId, SLUG);
    expect(holdings).toEqual([
      { assetName: "A Ordinaries", tokens: 100n, eventCount: 1 },
      { assetName: "A Preference", tokens: 0n, eventCount: 2 },
    ]);
    expect(typeof holdings[0]?.tokens, "a token count crosses as bigint (C26)").toBe("bigint");
  });

  it("hands the page nothing of the chain's — no code, no key, no chain asset id", async () => {
    const [first] = await listOwnHoldings(userId, SLUG);
    expect(Object.keys(first!).sort()).toEqual(["assetName", "eventCount", "tokens"]);
  });

  it("is empty for a participant who holds nothing, and for no participant at all", async () => {
    expect(await listOwnHoldings(emptyUserId, SLUG)).toEqual([]);
    expect(await listOwnHoldings(userId, "no-such-venue")).toEqual([]);
  });
});
