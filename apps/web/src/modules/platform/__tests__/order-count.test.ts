/**
 * SPEC-0005 DESK CHORE 5 — HOW MANY ORDERS AN ASSET HAS (the brief §3.7, §4.5;
 * the order §0.6): `countOrdersForAsset`, the Orders tab's label. One count
 * over the asset's orders across all its offerings, under the tenant — every
 * status, because the tab lists every status.
 *
 * THE DECOYS ARE PLANTED TO WIN (rule 16): a sibling asset in the same tenant
 * with orders of its own, so a count that lost the asset's filter says nine
 * where the answer is five — and the test asserts the nine before it asks the
 * module; an asset with an offering and no orders, so a count of offerings
 * rather than of orders says one; and a stranger's operator with orders on its
 * own asset, which the policy hides from this tenant and shows to its own.
 *
 * THIS FILE'S OWN NAMESPACE (rule 27): every id begins `dc5c0de5-`, every slug
 * `dc5-count-`, every address ends `@dc5-count.invalid`, every order's
 * reference `dc5-count-`. Seeded as the owner (ADR-0010), read as
 * `fiamora_app` through the module; swept before and after, and the last test
 * counts what is left by the namespace — broader than the delete, which goes
 * by tenant (rule 10).
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool, plantDefaultPolicy } from "@/db/__tests__/helpers";
import { countOrdersForAsset } from "../index";

const id = (n: string) => `dc5c0de5-0000-4000-8000-0000000000${n}`;

const TENANT = { ours: id("01"), stranger: id("02") };
const INVESTOR = { ours: id("11"), stranger: id("12") };
const MARKET = { ours: id("21"), stranger: id("22") };
const INVITATION = { ours: id("31"), stranger: id("32") };
const PARTICIPATION = { ours: id("41"), stranger: id("42") };
const ENTITY = { ours: id("51"), stranger: id("52") };
const ASSET = { counted: id("61"), sibling: id("62"), empty: id("63"), stranger: id("64") };
const OFFERING = { first: id("71"), second: id("72"), sibling: id("73"), empty: id("74"), stranger: id("75") };

/** Each offering's orders by status — five on the counted asset, across two offerings and four statuses. */
const PLANTED: { offering: string; tenant: "ours" | "stranger"; statuses: string[] }[] = [
  { offering: OFFERING.first, tenant: "ours", statuses: ["submitted", "accepted"] },
  { offering: OFFERING.second, tenant: "ours", statuses: ["submitted", "refused", "unfilled"] },
  { offering: OFFERING.sibling, tenant: "ours", statuses: ["submitted", "submitted", "accepted", "submitted"] },
  { offering: OFFERING.stranger, tenant: "stranger", statuses: ["submitted", "accepted"] },
];

describe("countOrdersForAsset", () => {
  let owner: Pool;

  async function sweep() {
    const tenants = [TENANT.ours, TENANT.stranger];
    for (const table of ["orders", "verdicts", "participations", "invitations", "offerings", "asset_policies", "assets", "legal_entities", "marketplaces"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
    }
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
    await owner.query(`delete from users where id = any($1::uuid[])`, [[INVESTOR.ours, INVESTOR.stranger]]);
  }

  async function plant() {
    for (const side of ["ours", "stranger"] as const) {
      await owner.query(`insert into tenants (id, name, slug) values ($1, $2, $3)`, [TENANT[side], `DC5 Count ${side}`, `dc5-count-${side}`]);
      await owner.query(`insert into users (id, email) values ($1, $2)`, [INVESTOR[side], `${side}@dc5-count.invalid`]);
      await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4)`, [
        MARKET[side],
        TENANT[side],
        `DC5 Count Venue ${side}`,
        `dc5-count-venue-${side}`,
      ]);
      await owner.query(
        `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, invited_by, expires_at)
         values ($1, $2, $3, $4, $5, $6, now() + interval '7 days')`,
        [INVITATION[side], TENANT[side], MARKET[side], `${side}@dc5-count.invalid`, `dc5-count-hash-${side}`, INVESTOR[side]],
      );
      await owner.query(`insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`, [
        PARTICIPATION[side],
        TENANT[side],
        MARKET[side],
        INVESTOR[side],
        INVITATION[side],
      ]);
      await owner.query(
        `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1, $2, $3, 'company', 'GB', $4)`,
        [ENTITY[side], TENANT[side], `DC5 Count Holdings ${side}`, `DC5COUNT${side.toUpperCase()}`],
      );
    }
    const assets: [string, "ours" | "stranger"][] = [
      [ASSET.counted, "ours"],
      [ASSET.sibling, "ours"],
      [ASSET.empty, "ours"],
      [ASSET.stranger, "stranger"],
    ];
    for (const [asset, side] of assets) {
      await owner.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, denomination_currency)
         values ($1, $2, $3, $4, 'equity_share', 1000, 'GBP')`,
        [asset, TENANT[side], ENTITY[side], `DC5 Count asset ${asset.slice(-2)}`],
      );
      // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
      await plantDefaultPolicy(owner, { tenantId: TENANT[side], assetId: asset });
    }
    const offerings: [string, string, "ours" | "stranger"][] = [
      [OFFERING.first, ASSET.counted, "ours"],
      [OFFERING.second, ASSET.counted, "ours"],
      [OFFERING.sibling, ASSET.sibling, "ours"],
      [OFFERING.empty, ASSET.empty, "ours"],
      [OFFERING.stranger, ASSET.stranger, "stranger"],
    ];
    for (const [offering, asset, side] of offerings) {
      await owner.query(
        `insert into offerings (id, tenant_id, marketplace_id, asset_id, name, status, ruleset_version, price_per_token_minor, currency, tokens_offered)
         values ($1, $2, $3, $4, $5, 'live', 'dc5.1', 100, 'GBP', 100)`,
        [offering, TENANT[side], MARKET[side], asset, `DC5 Count tranche ${offering.slice(-2)}`],
      );
    }
    let n = 0;
    for (const { offering, tenant: side, statuses } of PLANTED) {
      for (const status of statuses) {
        n += 1;
        // A DECIDED ORDER CARRIES ITS VERDICT (`orders_verdict_iff_decided`); a submitted one carries none.
        const verdict =
          status === "submitted"
            ? null
            : (
                await owner.query<{ id: string }>(
                  `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context)
                   values ($1, $2, 'INVEST', $3, '[]'::jsonb, 'dc5.1', '{}'::jsonb) returning id`,
                  [TENANT[side], INVESTOR[side], status !== "refused"],
                )
              ).rows[0]!.id;
        await owner.query(
          `insert into orders (tenant_id, participation_id, offering_id, verdict_id, status, tokens, price_per_token_minor, currency, client_ref, decided_at)
           values ($1, $2, $3, $4, $5, 10, 100, 'GBP', $6, $7)`,
          [TENANT[side], PARTICIPATION[side], offering, verdict, status, `dc5-count-${n}`, verdict === null ? null : new Date()],
        );
      }
    }
  }

  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    await plant();
  });
  afterAll(async () => {
    await sweep();
    await owner.end();
  });

  it("counts the asset's orders across its two offerings, every status — and not the sibling asset's", async () => {
    // THE DECOY WINS FOR A COUNT THAT LOST THE ASSET: the tenant holds nine orders, the asset five.
    const { rows } = await owner.query<{ n: string }>(`select count(*)::text as n from orders where tenant_id = $1`, [TENANT.ours]);
    expect(rows[0]!.n).toBe("9");
    expect(await countOrdersForAsset(TENANT.ours, ASSET.counted)).toBe(5);
    expect(await countOrdersForAsset(TENANT.ours, ASSET.sibling)).toBe(4);
  });

  it("says zero for an asset with an offering and no orders — orders are counted, not offerings", async () => {
    const { rows } = await owner.query<{ n: string }>(`select count(*)::text as n from offerings where asset_id = $1`, [ASSET.empty]);
    expect(rows[0]!.n).toBe("1");
    expect(await countOrdersForAsset(TENANT.ours, ASSET.empty)).toBe(0);
  });

  it("counts nothing of another operator's: the stranger's asset reads zero here and two under its own tenant", async () => {
    expect(await countOrdersForAsset(TENANT.ours, ASSET.stranger)).toBe(0);
    expect(await countOrdersForAsset(TENANT.stranger, ASSET.stranger)).toBe(2);
  });

  it("leaves nothing behind — counted by the namespace, a check broader than the delete by tenant (rule 10)", async () => {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'dc5-count-%' or id::text like 'dc5c0de5-%')::int as tenants,
              (select count(*) from users where email like '%@dc5-count.invalid' or id::text like 'dc5c0de5-%')::int as users,
              (select count(*) from marketplaces where slug like 'dc5-count-%' or id::text like 'dc5c0de5-%')::int as marketplaces,
              (select count(*) from invitations where token_hash like 'dc5-count-%' or id::text like 'dc5c0de5-%')::int as invitations,
              (select count(*) from verdicts where subject_id::text like 'dc5c0de5-%' or ruleset_version = 'dc5.1')::int as verdicts,
              (select count(*) from orders where client_ref like 'dc5-count-%')::int as orders,
              (select count(*) from offerings where id::text like 'dc5c0de5-%' or name like 'DC5 Count %')::int as offerings,
              (select count(*) from assets where id::text like 'dc5c0de5-%' or name like 'DC5 Count %')::int as assets`,
    );
    expect(rows).toEqual([{ tenants: 0, users: 0, marketplaces: 0, invitations: 0, verdicts: 0, orders: 0, offerings: 0, assets: 0 }]);
  });
});
