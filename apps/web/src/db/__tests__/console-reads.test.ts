/**
 * SPEC-0005 R1c, STOP 2 — THE CONSOLE'S FIVE NEW READS (migration 0066):
 * `chain_issuer_accounts`, `chain_investor_accounts`, `chain_asset_seats`,
 * `legal_entities` and `chain_mediation_hands`, each admitted by a live
 * platform seat through the one predicate, `platform_seat_held()` — 0065's
 * shape — and by nothing else.
 *
 * DECOYS RED FIRST (the order's stop 2): an operator's own owner with no
 * platform seat, a person whose platform seat is revoked, and a person with
 * nothing at all read ZERO rows of each under `withUser` alone — not even of
 * their own operator: the console does not know which is theirs. A seated
 * person reads every row the world planted, in both operators. Before 0066 the
 * seated reads are zero and this file is red; with any one policy's USING
 * widened, a decoy reads rows and it is red again (mutation-proved in the PR).
 *
 * UNDER THE GATE ONLY: the world plants chain rows and the desk's, as
 * `lay-hand.test.ts` does.
 *
 * This file's own namespace (rule 27): ids and key bytes `c0a50066-…`, slugs
 * `r1c-reads-…`, addresses `…@r1c-reads.invalid`, chain codes `R1CRD…`, names
 * `R1c Reads …`.
 */
import type { Pool } from "pg";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db";
import { ownerPool } from "@/db/__tests__/helpers";
import { ConsoleRefusal, readCustody } from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const W = mediationWorld(
  { prefix: "c0a50066", slug: "r1c-reads", domain: "r1c-reads.invalid", code: "R1CRD", name: "R1c Reads" },
  Date.now() - 10 * 3_600_000,
);
const TENANTS = Object.values(W.tenants).map((t) => t.id);
/** Platform staff for this file: a live seat, a revoked one — the world's own people hold none. */
const STAFF = { seated: W.people.lee.id, revoked: W.people.rae.id };
/** The hand, and the platform's seat on one chain asset, planted beside the world by their own ids. */
const HAND = "c0a50066-00ff-4000-8000-000000000001";
const ASSET_SEAT = "c0a50066-00ff-4000-8000-000000000002";

/** What `withUser(person)` reads of the world's two operators in each of the five tables. */
async function readAs(userId: string) {
  return withUser(userId, async (tx) => {
    const count = async (table: string) =>
      ((await tx.execute(sql`select count(*)::int as n from ${sql.identifier(table)} where tenant_id in (${sql.join(TENANTS.map((t) => sql`${t}::uuid`), sql`, `)})`)).rows[0] as { n: number }).n;
    return {
      chainIssuerAccounts: await count("chain_issuer_accounts"),
      chainInvestorAccounts: await count("chain_investor_accounts"),
      chainAssetSeats: await count("chain_asset_seats"),
      legalEntities: await count("legal_entities"),
      chainMediationHands: await count("chain_mediation_hands"),
    };
  });
}
const NOTHING = { chainIssuerAccounts: 0, chainInvestorAccounts: 0, chainAssetSeats: 0, legalEntities: 0, chainMediationHands: 0 };

describe.runIf(UNDER_GATE)("R1c (0066), stop 2 — custody, the issuers and the hands, read by a live platform seat and nothing else — under the gate only", () => {
  let owner: Pool;
  let planted: typeof NOTHING;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    const H = W.tenants.halford.id;
    await owner.query(
      `insert into platform_seats (user_id, note) values ($1, 'the R1c reads test')`,
      [STAFF.seated],
    );
    // HALFORD'S OWNER (the review pass, commit 6): Halford holds a row in every one of the five, so an owner's zero
    // there is a refusal — Ade's at ABC alone would leave four of the five empty, and a membership-shaped widening unseen.
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [H, W.people.martin.id]);
    await owner.query(
      `insert into platform_seats (user_id, note, revoked_at, revoked_by, revoke_note) values ($1, 'the R1c reads test', now(), $2, 'left the platform team')`,
      [STAFF.revoked, STAFF.seated],
    );
    // The platform's seat 0 on asset A — mediator and auditor, as `create_asset` names it.
    await owner.query(
      `insert into chain_asset_seats (id, tenant_id, chain_asset_id, seat_index, account_key, encryption_key, is_mediator, is_auditor, observed_at)
       values ($1, $2, $3, 0, $4, $5, true, true, now())`,
      [ASSET_SEAT, H, W.assets.a.chainId, Buffer.alloc(32, 0xc0), Buffer.alloc(32, 0x66)],
    );
    // A hold, Priya's, on one of Halford's settlements.
    const { rows } = await owner.query<{ id: string }>(`select id from chain_settlements where tenant_id = $1 order by id limit 1`, [H]);
    await owner.query(
      `insert into chain_mediation_hands (id, tenant_id, settlement_id, kind, until, seat_id, user_id) values ($1, $2, $3, 'hold', now() + interval '1 day', $4, $5)`,
      [HAND, H, rows[0]!.id, await liveSeat(owner, W, "b", "priya", "mediator"), W.people.priya.id],
    );
    // WHAT WAS PLANTED, counted as the owner — the seated person's read must be every row of it.
    const count = async (table: string) =>
      (await owner.query<{ n: number }>(`select count(*)::int as n from ${table} where tenant_id = any($1::uuid[])`, [TENANTS])).rows[0]!.n;
    planted = {
      chainIssuerAccounts: await count("chain_issuer_accounts"),
      chainInvestorAccounts: await count("chain_investor_accounts"),
      chainAssetSeats: await count("chain_asset_seats"),
      legalEntities: await count("legal_entities"),
      chainMediationHands: await count("chain_mediation_hands"),
    };
  });

  afterAll(async () => {
    try {
      await owner.query(`delete from chain_mediation_hands where id = $1`, [HAND]);
      await owner.query(`delete from chain_asset_seats where id = $1`, [ASSET_SEAT]);
      await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(STAFF)]);
      const left = await sweepDeskWorld(owner, W);
      const { rows } = await owner.query<{ n: number }>(`select count(*)::int as n from platform_seats where user_id::text like 'c0a50066-%'`);
      expect({ ...left, platformSeats: rows[0]!.n }, "this file leaves nothing behind").toEqual(
        Object.fromEntries([...Object.keys(left), "platformSeats"].map((key) => [key, 0])),
      );
    } finally {
      await owner.end();
    }
  });

  it("the world planted a row in every one of the five — so a zero below is a refusal, not an empty table", () => {
    for (const [table, n] of Object.entries(planted)) expect(n, table).toBeGreaterThan(0);
  });

  it("a seated person reads EVERY row of the five, in both operators", async () => {
    expect(await readAs(STAFF.seated)).toEqual(planted);
  });

  it("an operator's own owner with no platform seat reads NONE of the five — not even their own operator's", async () => {
    // Martin owns Halford, which holds a row in EVERY one of the five (planted, counted above): a widening by membership
    // would hand him his own, so his zero is a refusal in every table, not an empty one. Ade owns ABC, whose entity is
    // among the rows a seat reads.
    const halford = W.tenants.halford.id;
    for (const table of ["chain_issuer_accounts", "chain_investor_accounts", "chain_asset_seats", "legal_entities", "chain_mediation_hands"]) {
      const { rows } = await owner.query<{ n: number }>(`select count(*)::int as n from ${table} where tenant_id = $1`, [halford]);
      expect(rows[0]!.n, `Halford holds a row in ${table}`).toBeGreaterThan(0);
    }
    expect(await readAs(W.people.martin.id)).toEqual(NOTHING);
    expect(await readAs(W.people.ade.id)).toEqual(NOTHING);
  });

  it("a person whose platform seat is revoked reads the same nothing — and a person with nothing at all, nothing", async () => {
    expect(await readAs(STAFF.revoked)).toEqual(NOTHING);
    expect(await readAs(W.people.ivy.id)).toEqual(NOTHING);
  });

  it("the person who laid the hand reads NONE of it under withUser alone — a desk seat is not a platform seat", async () => {
    expect(await readAs(W.people.priya.id)).toEqual(NOTHING);
  });

  /**
   * CUSTODY, AS THE PAGE READS IT (R1c, stop 2): `readCustody` through these
   * reads — each operator, its issuer accounts by their entity's name, its
   * investor accounts, and the platform's seat 0 on each asset by the asset's
   * name; keys as `0x`-hex. The world's own rows are counted as the owner and
   * the read must say the same.
   */
  it("readCustody — Halford's two issuer accounts by their entities' names, every investor account the world planted, the platform's seat on asset A by name, mediator and auditor; ABC's sections empty", async () => {
    const custody = await readCustody(STAFF.seated);
    const halford = custody.operators.find((operator) => operator.tenantId === W.tenants.halford.id);
    const abc = custody.operators.find((operator) => operator.tenantId === W.tenants.abc.id);
    expect(halford?.issuers.map((row) => row.entity).sort()).toEqual([W.entities.riverside.name, W.entities.walkthrough.name].sort());
    expect(halford?.issuers.every((row) => /^0x[0-9a-f]{64}$/.test(row.accountKey) && row.label.startsWith("issuer/") && row.registeredAt !== null)).toBe(true);
    // THE INVESTOR ACCOUNTS AS THE OWNER COUNTS THEM — the base world's two and the desk world's own — never a list typed here.
    const { rows: planted } = await owner.query<{ label: string }>(`select derivation_label as label from chain_investor_accounts where tenant_id = $1`, [W.tenants.halford.id]);
    expect(planted.length).toBeGreaterThan(1);
    expect(halford?.investors.map((row) => row.label).sort()).toEqual(planted.map((row) => row.label).sort());
    expect(halford?.platformSeats).toEqual([
      { asset: W.assets.a.name, onChainAssetId: null, isMediator: true, isAuditor: true, encryptionKey: `0x${"66".repeat(32)}` },
    ]);
    expect(abc).toMatchObject({ name: W.tenants.abc.name, issuers: [], investors: [], platformSeats: [] });
  });

  it("readCustody refuses a person with no live platform seat — the one sentence, before anything is read", async () => {
    await expect(readCustody(STAFF.revoked)).rejects.toBeInstanceOf(ConsoleRefusal);
    await expect(readCustody(W.people.ade.id)).rejects.toBeInstanceOf(ConsoleRefusal);
  });
});
