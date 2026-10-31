/**
 * SPEC-0005 C3 — THE SEAM'S READS FOR THE AUDIT: the register summed by account
 * as at a block, the interpreter's cursor, and one asset's evidence by
 * settlement — and the block choice, as a pure function (the addendum).
 *
 *   (a) the register at a block — D's rows at three blocks: at the middle
 *       block an account's sum holds the first two rows and not the third;
 *       each key carries who it is AS `chain` CAN SAY IT — an investor by
 *       participation, the issuer by entity, a stranger as unknown — ids,
 *       never names, and no key dropped; another asset's register is not
 *       D's;
 *   the cursor — the interpreter's row, as the app reads it (migration 0057),
 *       and never the watcher's, planted beside it to win; none, null;
 *   the evidence — every settlement of one asset, the latest row per step,
 *       by settlement; none of another asset's;
 *   blockFor — the cursor by default; a block at or below it, chosen; above
 *       it, refused; with no cursor, refused.
 *
 * COMMITTED RED (C3 commit 1): `holdingsAt`, `interpreterCursor`,
 * `evidenceOfAsset` and `blockFor` are throwing stubs; commit 3 builds them
 * (the cursor's read needs 0057, commit 2c).
 *
 * THE CURSOR IS HELD (the harness, `src/test/interpreter-cursor.ts`): one
 * global row, written and put back.
 *
 * This file's own namespace (rule 27): ids and key bytes `c3a5e001-…`, slugs
 * `c3-seam-…`, addresses `…@c3-seam.invalid`, chain codes `C3SEAM…`, names
 * `C3 Seam …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { blockFor, ChainSeam, type RegisterPosition } from "@/modules/chain";
import { holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const T0 = Date.parse("2026-10-04T08:00:00.000Z");
const W = mediationWorld(
  { prefix: "c3a5e001", slug: "c3-seam", domain: "c3-seam.invalid", code: "C3SEAM", name: "C3 Seam" },
  T0,
);
const S = W.settlements;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const byKey = (rows: readonly RegisterPosition[]) => [...rows].sort((a, b) => (a.accountKey < b.accountKey ? -1 : 1));

describe("the block choice, without a database (the addendum's pure function)", () => {
  it("blockFor — the cursor by default; a block at or below it, chosen; above it, refused; with no cursor, refused", () => {
    expect(blockFor(8_000_400n, null)).toEqual({ block: 8_000_400n, basis: "cursor" });
    expect(blockFor(8_000_400n, 8_000_200n)).toEqual({ block: 8_000_200n, basis: "chosen" });
    // THE CURSOR'S OWN BLOCK IS ANSWERABLE: the projection has read it.
    expect(blockFor(8_000_400n, 8_000_400n)).toEqual({ block: 8_000_400n, basis: "chosen" });
    expect(blockFor(8_000_400n, 8_000_401n)).toEqual({ refused: "above-cursor", requested: 8_000_401n, cursor: 8_000_400n });
    expect(blockFor(null, null)).toEqual({ refused: "no-cursor" });
    expect(blockFor(null, 8_000_200n)).toEqual({ refused: "no-cursor" });
    // BLOCK ZERO IS A BLOCK — falsy, and still asked for.
    expect(blockFor(8_000_400n, 0n)).toEqual({ block: 0n, basis: "chosen" });
  });
});

describe("the seam's reads for the audit (SPEC-0005 C3)", () => {
  let owner: Pool;
  const seam = new ChainSeam();
  const D = { tenantId: W.tenants.halford.id, assetId: W.assets.d.id };
  const E = { tenantId: W.tenants.halford.id, assetId: W.assets.e.id };

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
  });

  afterAll(async () => {
    try {
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  it("(a) the register at a block — at the middle block each sum holds the first two rows and not the third; every key says who it is by id, and none is dropped", async () => {
    const tom = { accountKey: hex(W.keys.tom), party: { kind: "investor", participationId: W.participations.tom.id } };
    const issuer = { accountKey: hex(W.keys.walkthrough), party: { kind: "issuer", legalEntityId: W.entities.walkthrough.id } };
    const stranger = { accountKey: hex(W.keys.stranger), party: { kind: "unknown" } };

    // DESK CHORE 9 (the order §0.1; addendum 1, E): each position carries its first and last block clock and its
    // settlements' count — the sum's cases gain the three and are otherwise unchanged.
    const clocks = (since: number, last: number, settlements: number) => ({ since: W.at(since), lastSettled: W.at(last), settlements });
    expect(byKey(await seam.holdingsAt(D, W.blocks.middle))).toEqual([
      // THE ISSUER'S NET DELIVERED OUT, negative: the mint writes no row (ruling 28).
      { ...issuer, tokens: -65n, rows: 2, ...clocks(1.2, 1.7, 2) },
      { ...tom, tokens: 65n, rows: 2, ...clocks(1.2, 1.7, 2) },
    ]);
    expect(byKey(await seam.holdingsAt(D, W.blocks.third))).toEqual([
      { ...issuer, tokens: -65n, rows: 2, ...clocks(1.2, 1.7, 2) },
      { ...tom, tokens: 55n, rows: 3, ...clocks(1.2, 1.8, 2) },
      // A KEY NO ACCOUNT OF OURS HOLDS: listed by its key, never dropped.
      { ...stranger, tokens: 10n, rows: 1, ...clocks(1.8, 1.8, 0) },
    ]);
    // BEFORE THE FIRST ROW: nothing summed.
    expect(await seam.holdingsAt(D, W.blocks.first - 1n)).toEqual([]);
    // ANOTHER ASSET'S REGISTER IS NOT D'S: E has no rows at all.
    expect(await seam.holdingsAt(E, W.blocks.third)).toEqual([]);
  });

  /**
   * DESK CHORE 9 — THE THREE AGGREGATES, WHERE EACH WRONG READ WOULD SHOW (the order §0.1; addendum 1, E): on E,
   * which holds no register of its own, rows planted for this test and removed after it — Tom's two legs IN ONE
   * settlement (so `count(*)` of a settlement is not `count(distinct …)`), a row with NO settlement, the mint's shape
   * (excluded from the count by `count(distinct …)`'s own rule, never from the clocks), a row whose block clock is
   * unknown (harvested before 0052: the clocks skip it), and every row's `observed_at` a day after its `block_time`,
   * so a read of the ingestion clock is caught.
   */
  it("(a′) the three aggregates — since and last settled by the block's own clock, settlements counted distinct, a row with no settlement in the clocks and not the count", async () => {
    const e = W.assets.e.chainId;
    const day = 24;
    const rows: [Buffer, bigint, string | null, bigint, number, Date | null][] = [
      // THE MINT'S SHAPE: no settlement.
      [W.keys.tom, 7n, null, 8_000_600n, 1, W.at(2.0)],
      // TWO LEGS OF ONE SETTLEMENT, both to Tom: one settlement, counted once.
      [W.keys.walkthrough, -5n, S.sE1.id, 8_000_610n, 1, W.at(2.1)],
      [W.keys.tom, 5n, S.sE1.id, 8_000_610n, 1, W.at(2.1)],
      [W.keys.walkthrough, -3n, S.sE1.id, 8_000_610n, 2, W.at(2.1)],
      [W.keys.tom, 3n, S.sE1.id, 8_000_610n, 2, W.at(2.1)],
      // A BLOCK CLOCK NOT RECORDED: in the sum and the count, never in a clock.
      [W.keys.walkthrough, -1n, S.sE2.id, 8_000_620n, 1, null],
      [W.keys.stranger, 1n, S.sE2.id, 8_000_620n, 1, null],
    ];
    const remove = () => owner.query(`delete from chain_holdings_events where chain_asset_id = $1 and block_number between 8000600 and 8000620`, [e]);
    try {
      for (const [key, delta, settlement, block, event, blockTime] of rows) {
        await owner.query(
          `insert into chain_holdings_events (tenant_id, chain_asset_id, account_public_key, delta, settlement_id, block_number, event_index, observed_at, block_time, created_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8)`,
          [W.tenants.halford.id, e, key, delta.toString(), settlement, block.toString(), event, W.at(2.0 + day), blockTime],
        );
      }
      expect(byKey(await seam.holdingsAt(E, 8_000_620n))).toEqual([
        { accountKey: hex(W.keys.walkthrough), party: { kind: "issuer", legalEntityId: W.entities.walkthrough.id }, tokens: -9n, rows: 3, since: W.at(2.1), lastSettled: W.at(2.1), settlements: 2 },
        { accountKey: hex(W.keys.tom), party: { kind: "investor", participationId: W.participations.tom.id }, tokens: 15n, rows: 3, since: W.at(2.0), lastSettled: W.at(2.1), settlements: 1 },
        { accountKey: hex(W.keys.stranger), party: { kind: "unknown" }, tokens: 1n, rows: 1, since: null, lastSettled: null, settlements: 1 },
      ].sort((a, b) => (a.accountKey < b.accountKey ? -1 : 1)));
      // TO A BLOCK, THE CLOCKS TOO: at the mint's block Tom's first and last are the mint's.
      expect((await seam.holdingsAt(E, 8_000_600n)).map((p) => [p.tokens, p.since, p.lastSettled, p.settlements])).toEqual([[7n, W.at(2.0), W.at(2.0), 0]]);
    } finally {
      await remove();
    }
  });

  // PLANTS AND RESTORES, NOTHING MORE (addendum 2, ruling 1(b)): "no cursor" is `blockFor(null, …)`'s, above, pure —
  // the seam's null branch is read code, and no row a gateway reads is ever deleted to reach it.
  it("the cursor — the interpreter's row as the app reads it, never the watcher's planted beside it", async () => {
    // THE DECOY THAT WINS: the watcher's row is the larger, and the newer.
    const held = await holdCursor({
      interpreter: { block: 8_000_400n, at: W.at(7) },
      watcher: { block: 8_000_999n, at: W.at(8) },
    });
    try {
      expect(await seam.interpreterCursor()).toEqual({ block: 8_000_400n, at: W.at(7) });
    } finally {
      await held.release();
    }
  });

  it("the evidence — every settlement of one asset, the latest row per step, oldest first, by settlement; none of another asset's", async () => {
    const e = await seam.evidenceOfAsset(E);
    const eIds = (["sE1", "sE2", "sE3", "sE4", "sE5", "sE6", "sE7", "sE8"] as const).map((name) => S[name].id);
    expect([...e.keys()].sort()).toEqual([...eIds].sort());
    expect(e.get(S.sE1.id)?.map((row) => row.step)).toEqual([
      "create_settlement",
      "sender_affirmation",
      "receiver_affirmation",
      "mediator_affirmation",
      "sender_update_counter",
    ]);
    expect(e.get(S.sE7.id)?.map((row) => row.step)).toEqual(["sender_affirmation"]);
    expect(e.get(S.sE1.id)?.[0]).toMatchObject({ step: "create_settlement", blockNumber: 8_100_010n, superseded: 0 });
    for (const name of ["sD1", "sD2", "sB1", "sA1"] as const) expect(e.has(S[name].id)).toBe(false);

    const d = await seam.evidenceOfAsset(D);
    expect([...d.keys()].sort()).toEqual([S.sD1.id, S.sD2.id].sort());
  });
});
