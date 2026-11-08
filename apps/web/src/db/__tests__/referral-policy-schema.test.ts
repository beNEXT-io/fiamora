/**
 * SPEC-0005 R2a — MIGRATION 0070, ASKED BY ATTEMPT (the order's stop 1; the reading's F1): the second key on the
 * asset's policy and the grounds on a referral are CHECKs and a key the database holds, and each is shown refusing the
 * row it exists to refuse, beside a row it admits.
 *
 * RULE 10: every attempt runs in a transaction that ALWAYS rolls back, so a CHECK that regresses admits its decoy and
 * leaves nothing behind; the file asserts it at the end — no referral on the world's orders, no version past v1.
 *
 * The world is a mediation world's base (`plantMediationWorld`): its assets with their v1 — *the offering decides*,
 * 0070's default — and its orders with no referral. This file's own namespace (rule 27): `a2a0d001`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const W = mediationWorld({ prefix: "a2a0d001", slug: "r2a-schema", domain: "r2a-schema.invalid", code: "R2ASCH", name: "R2a Schema" }, Date.now() - 10 * 3_600_000);
const TENANT = W.tenants.halford.id;
const ASSET = W.assets.a.id;
const ORDER = W.orders.oA1.id;

let owner: Pool;

/** One insert in a transaction that always rolls back: `admitted`, or the constraint that refused it. */
async function attempt(sql: string, params: unknown[]): Promise<string> {
  const client = await owner.connect();
  try {
    await client.query("begin");
    await client.query(sql, params);
    return "admitted";
  } catch (error) {
    const refused = error as { constraint?: string; code?: string; message: string };
    return refused.constraint ?? `${refused.code}: ${refused.message}`;
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/** A version 2 of asset A's policy, its second key as given. */
const version2 = (referral: string, grounds: string[], threshold: string | null, sample: number | null) =>
  attempt(
    `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, referral_threshold, referral_sample, reason)
     values ($1, $2, 2, 'permit', $3, $4::text[], $5, $6, 'a decoy of 0070')`,
    [TENANT, ASSET, referral, grounds, threshold, sample],
  );

/** A referral for the world's order oA1, its outcome, grounds and version as given. */
const referral = async (outcome: "referred" | "cleared", grounds: string[], policyAssetId: string | null, policyVersion: number | null) => {
  const { rows } = await owner.query<{ offering_id: string }>(`select offering_id from orders where id = $1`, [ORDER]);
  return attempt(
    `insert into referrals (tenant_id, order_id, offering_id, outcome, detail, grounds, policy_asset_id, policy_version)
     values ($1, $2, $3, $4, '{}'::jsonb, $5::text[], $6, $7)`,
    [TENANT, ORDER, rows[0]?.offering_id, outcome, grounds, policyAssetId, policyVersion],
  );
};

beforeAll(async () => {
  owner = ownerPool();
  await plantMediationWorld(owner, W);
});

afterAll(async () => {
  try {
    // RULE 10'S PROOF: every attempt rolled back — no referral on the world's orders, no policy past v1.
    const { rows } = await owner.query<{ referrals: number; versions: number }>(
      `select (select count(*) from referrals where tenant_id = $1)::int as referrals,
              (select count(*) from asset_policies where tenant_id = $1 and version > 1)::int as versions`,
      [TENANT],
    );
    expect(rows[0]).toEqual({ referrals: 0, versions: 0 });
    await sweepMediationWorld(owner, W);
  } finally {
    await owner.end();
  }
});

describe("R2a (0070) — the second key on the asset's policy, asked by attempt", () => {
  it("v1 of every planted asset reads the offering decides — 0070's default over every existing version, no grounds, no numbers", async () => {
    const { rows } = await owner.query(
      `select referral, referral_grounds, referral_threshold, referral_sample from asset_policies where tenant_id = $1 and version = 1`,
      [TENANT],
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toEqual({ referral: "offering", referral_grounds: [], referral_threshold: null, referral_sample: null });
  });

  it("refuses each shape the act refuses, beside the shapes it admits", async () => {
    expect(await version2("grounds", ["first-time", "threshold", "sample", "exception"], "25000", 20), "all four grounds, a threshold, a sample").toBe("admitted");
    expect(await version2("every", [], null, null), "every subscription to a person").toBe("admitted");
    expect(await version2("grounds", ["first-time"], "10", null), "a threshold without its ground").toBe("asset_policies_referral_threshold_with_ground");
    expect(await version2("grounds", ["threshold"], null, null), "the threshold's ground with no threshold").toBe("asset_policies_referral_threshold_with_ground");
    expect(await version2("grounds", ["threshold"], "0", null), "a threshold of nothing").toBe("asset_policies_referral_threshold_with_ground");
    expect(await version2("grounds", ["sample"], null, 1), "a sample of one in one").toBe("asset_policies_referral_sample_with_ground");
    expect(await version2("grounds", ["first-time"], null, 20), "a sample without its ground").toBe("asset_policies_referral_sample_with_ground");
    expect(await version2("offering", ["first-time"], null, null), "grounds under the offering").toBe("asset_policies_referral_grounds_with_setting");
    expect(await version2("grounds", [], null, null), "the policy's grounds with none ticked").toBe("asset_policies_referral_grounds_with_setting");
    expect(await version2("grounds", ["weekday"], null, null), "a ground nobody declared").toBe("asset_policies_referral_grounds_known");
    expect(await version2("lottery", [], null, null), "a setting nobody declared").toBe("asset_policies_referral_check");
  });
});

describe("R2a (0070) — the grounds and the version on a referral, asked by attempt", () => {
  it("admits a row from before R2a — referred, no version, no grounds — so 0070 adds its CHECK over W1's rows and writes nothing (the reading's F1)", async () => {
    expect(await referral("referred", [], null, null)).toBe("admitted");
    expect(await referral("cleared", [], null, null)).toBe("admitted");
    expect(await referral("referred", ["offering"], null, null), "grounds on a row that names no version").toBe("referrals_grounds_with_outcome");
  });

  it("a row that names its version: referred with grounds, cleared with none; the version's two halves both or neither; a version the asset had", async () => {
    expect(await referral("referred", ["every"], ASSET, 1)).toBe("admitted");
    expect(await referral("cleared", [], ASSET, 1)).toBe("admitted");
    expect(await referral("referred", [], ASSET, 1), "referred with no grounds").toBe("referrals_grounds_with_outcome");
    expect(await referral("cleared", ["first-time"], ASSET, 1), "cleared with a ground").toBe("referrals_grounds_with_outcome");
    expect(await referral("referred", ["every"], null, 1), "a version with no asset").toBe("referrals_policy_both_or_neither");
    expect(await referral("referred", [], ASSET, null), "an asset with no version").toBe("referrals_policy_both_or_neither");
    expect(await referral("referred", ["weekday"], ASSET, 1), "a ground nobody declared").toBe("referrals_grounds_known");
    expect(await referral("referred", ["every"], ASSET, 99), "a version the asset never had").toBe("referrals_tenant_policy_fk");
  });
});
