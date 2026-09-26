/**
 * PR 11, G1, item 9(b) — MIGRATION 0055: THE PRE-0054 HOLDINGS ROWS TAKE THEIR
 * CLOCK FROM THE HARVEST.
 *
 * 0054 added `chain_holdings_events.block_time` with no value for the rows
 * that existed (S1's two, written 10 September); the harvest carries every
 * block's clock (`chain_events.block_time`, 0052) at the same coordinates.
 * 0055 copies it across, ONCE, at migrator privilege — 0042's shape: an
 * UPDATE by the owner, never by a runtime role (C19's grant is untouched),
 * guarded before ("a backfill never guesses": every null-clock row must have
 * a clocked harvest row) and after (`count(*) = count(block_time)`).
 *
 * This test runs THE MIGRATION FILE'S OWN STATEMENTS (read from disk, split
 * on drizzle's breakpoints — never a copy, rule 15) inside a transaction
 * that always rolls back (rule 10): a null-clock holdings row is planted
 * beside its harvest row, the statements run, the clock is read back. The
 * mutation named in the commit: the join on `block_number` broken — the
 * UPDATE then matches nothing and the after-guard refuses.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ASSET_A,
  cleanup,
  ownerPool,
  seedIssuance,
  seedTwoTenants,
  TENANT_A,
} from "./helpers";

const MIGRATION = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "drizzle",
  "0055_the_old_holdings_rows_take_their_clock_from_the_harvest.sql",
);
const CHAIN_ASSET = "c0055000-0000-4000-8000-000000000001";
const SETTLEMENT = "c0055000-0000-4000-8000-000000000002";
/** A block lane of this file's own, above every gateway fixture's (rule 27). */
const BLOCK = 26_900_055;
const CLOCK = "2026-09-10T20:40:18.000Z";

/** The migration's statements, as drizzle would run them. */
function statements(): string[] {
  return readFileSync(MIGRATION, "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

describe("migration 0055 — the old holdings rows take their block_time from the harvest", () => {
  let owner: Pool;

  beforeAll(async () => {
    owner = ownerPool();
    await seedTwoTenants(owner);
    await seedIssuance(owner);
    await owner.query(`delete from chain_holdings_events where settlement_id = $1`, [SETTLEMENT]);
    await owner.query(`delete from chain_settlements where id = $1`, [SETTLEMENT]);
    await owner.query(`delete from chain_assets where id = $1`, [CHAIN_ASSET]);
    await owner.query(
      `insert into chain_assets (id, tenant_id, asset_id, code, supply, burst_state)
       values ($1, $2, $3, 'MIG0055000', 1000, 'complete')`,
      [CHAIN_ASSET, TENANT_A, ASSET_A],
    );
    await owner.query(
      `insert into chain_settlements (id, tenant_id, origin, domain_state, chain_asset_id)
       values ($1, $2, 'external', 'settled', $3)`,
      [SETTLEMENT, TENANT_A, CHAIN_ASSET],
    );
  });

  afterAll(async () => {
    await owner.query(`delete from chain_holdings_events where settlement_id = $1`, [SETTLEMENT]);
    await owner.query(`delete from chain_settlements where id = $1`, [SETTLEMENT]);
    await owner.query(`delete from chain_assets where id = $1`, [CHAIN_ASSET]);
    await cleanup(owner);
    await owner.end();
  });

  /** Runs `body` inside a transaction that always rolls back. */
  async function rolledBack(body: (c: PoolClient) => Promise<void>): Promise<void> {
    const client = await owner.connect();
    try {
      await client.query("begin");
      await body(client);
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }
  }

  it("copies the harvest's clock onto a holdings row that has none, at the same coordinates", async () => {
    await rolledBack(async (c) => {
      // The harvest row: the block's own clock at (BLOCK, 3). `chain_events`
      // is append-only for everyone; inside this rolled-back transaction the
      // row never lands.
      await c.query(
        `insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload, block_time)
         values ($1, 3, 'ConfidentialAssets.ReceiverClaimed', decode(repeat('55', 32), 'hex'), 0, '\\x4610', $2)`,
        [BLOCK, CLOCK],
      );
      // The pre-0054 shape: a holdings row with no clock.
      await c.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, settlement_id, block_number, event_index, observed_at)
         values ($1, $2, decode(repeat('a5', 32), 'hex'), 100, $3, $4, 3, now())`,
        [TENANT_A, CHAIN_ASSET, SETTLEMENT, BLOCK],
      );
      const before = await c.query(
        `select block_time from chain_holdings_events where settlement_id = $1`,
        [SETTLEMENT],
      );
      expect(before.rows[0].block_time).toBeNull();

      for (const statement of statements()) {
        await c.query(statement);
      }

      const after = await c.query(
        `select block_time from chain_holdings_events where settlement_id = $1`,
        [SETTLEMENT],
      );
      expect(new Date(after.rows[0].block_time).toISOString()).toBe(CLOCK);
      const census = await c.query(
        `select count(*)::int as rows, count(block_time)::int as with_block_time from chain_holdings_events`,
      );
      expect(census.rows[0].with_block_time).toBe(census.rows[0].rows);
    });
  });

  it("refuses rather than guesses when a null-clock row has no clocked harvest row", async () => {
    await rolledBack(async (c) => {
      // A holdings row at a block the harvest never carried: the before-guard
      // must raise, and the UPDATE never runs.
      await c.query(
        `insert into chain_holdings_events
           (tenant_id, chain_asset_id, account_public_key, delta, settlement_id, block_number, event_index, observed_at)
         values ($1, $2, decode(repeat('a6', 32), 'hex'), 100, $3, $4, 7, now())`,
        [TENANT_A, CHAIN_ASSET, SETTLEMENT, BLOCK + 1],
      );
      await expect(
        (async () => {
          for (const statement of statements()) {
            await c.query(statement);
          }
        })(),
      ).rejects.toThrow(/never guesses/);
    });
  });
});
