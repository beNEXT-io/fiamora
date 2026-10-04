/**
 * THE CURSOR HARNESS'S OWN GUARD — SPEC-0005 C3, addendum 2, ruling 1.
 *
 * The rule is pure (`heartbeatRefusal`, the fixture's fifth refusal's own
 * sentence) and runs everywhere. Its wiring runs UNDER THE GATE ONLY, as C1d's
 * chain-layer tests do: proving it plants a gateway's heartbeat and cursor
 * rows, which belong on the gate's database and nowhere else. Every test's
 * `finally` removes what it or the harness could have written, each row by its
 * own values, so a run — or a mutation that lets the harness through or breaks
 * its restore — leaves the tables as it found them (rule 10).
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, heartbeatRefusal, holdCursor } from "@/test/interpreter-cursor";

describe("the live-gateway rule, without a database — one rule and one sentence for the fixture and the cursor harness", () => {
  it("a heartbeat under ten minutes old refuses, ahead of the clock too; none, or one ten minutes old, does not", () => {
    const base = { subject: "the cursor harness", database: "fiamora", instance: "chain-gateway" };
    expect(heartbeatRefusal({ ...base, heartbeatAgeSeconds: null })).toBeNull();
    expect(heartbeatRefusal({ ...base, heartbeatAgeSeconds: 600 })).toBeNull();
    expect(heartbeatRefusal({ ...base, heartbeatAgeSeconds: 599 })).toBe(
      "the cursor harness is refused on fiamora: chain_service_status shows a heartbeat 9 min 59 s old from chain-gateway, so a gateway is watching this database",
    );
    expect(heartbeatRefusal({ ...base, heartbeatAgeSeconds: -65 })).toBe(
      "the cursor harness is refused on fiamora: chain_service_status shows a heartbeat 1 min 5 s ahead of the database's clock from chain-gateway, so a gateway is watching this database",
    );
  });
});

describe.runIf(UNDER_GATE)("the cursor harness on the gate's database — under the gate only: proving it plants a heartbeat and cursor rows", () => {
  let owner: Pool;
  const INSTANCE = "c3-cursor-harness-test";
  const cursorRows = async () =>
    (await owner.query<{ id: string; block: string }>("select id, last_finalized_block::text as block from chain_watcher_cursor order by id")).rows;

  beforeAll(() => {
    owner = ownerPool();
  });

  afterAll(async () => {
    await owner.end();
  });

  it("a live gateway's heartbeat refuses the hold before any write, in the fixture's sentence", async () => {
    const before = await cursorRows();
    await owner.query(
      `insert into chain_service_status (instance, heartbeat_at) values ($1, now() - interval '42 seconds')
       on conflict (instance) do update set heartbeat_at = excluded.heartbeat_at`,
      [INSTANCE],
    );
    let held: HeldCursor | undefined;
    try {
      const refused = await holdCursor({ interpreter: { block: 8_000_400n, at: new Date("2026-10-04T12:00:00.000Z") } }).then(
        (hold) => {
          held = hold;
          return null;
        },
        (cause: Error) => cause.message,
      );
      expect(refused).toMatch(
        new RegExp(
          `^the cursor harness is refused on [a-z_0-9]+: chain_service_status shows a heartbeat 0 min 4[2-9] s old from ${INSTANCE}, ` +
            "so a gateway is watching this database — and the cursor is its own, so nothing was written$",
        ),
      );
      expect(await cursorRows(), "the cursor as it was").toEqual(before);
    } finally {
      await held?.release().catch(() => {});
      await owner.query("delete from chain_service_status where instance = $1", [INSTANCE]);
      await owner.query("delete from chain_watcher_cursor where id = 'interpreter' and last_finalized_block = 8000400");
    }
  });

  it("a row it found is put back as found — its block and its clock — and one it planted where none was is taken away", async () => {
    const found = new Date("2026-10-04T11:00:00.000Z");
    await owner.query("insert into chain_watcher_cursor (id, last_finalized_block, updated_at) values ('watcher', 7, $1)", [found]);
    try {
      const at = new Date("2026-10-04T12:00:00.000Z");
      const held = await holdCursor({ interpreter: { block: 8_000_400n, at }, watcher: { block: 8_000_999n, at } });
      expect(await cursorRows()).toEqual([
        { id: "interpreter", block: "8000400" },
        { id: "watcher", block: "8000999" },
      ]);
      await held.release();
      const { rows } = await owner.query<{ id: string; block: string; at: Date }>(
        "select id, last_finalized_block::text as block, updated_at as at from chain_watcher_cursor order by id",
      );
      expect(rows).toEqual([{ id: "watcher", block: "7", at: found }]);
    } finally {
      await owner.query(
        "delete from chain_watcher_cursor where (id = 'watcher' and last_finalized_block in (7, 8000999)) or (id = 'interpreter' and last_finalized_block = 8000400)",
      );
    }
    expect(await cursorRows()).toEqual([]);
  });

  it("a row that moved while held is left as it stands and the release says so — every other row still restored", async () => {
    const at = new Date("2026-10-04T12:00:00.000Z");
    const held = await holdCursor({ interpreter: { block: 8_000_400n, at }, watcher: { block: 8_000_999n, at } });
    try {
      // WHAT A GATEWAY'S ADVANCE WRITES (`interpret.rs`, `advance`): a greater block, and its own clock.
      await owner.query("update chain_watcher_cursor set last_finalized_block = 8000401, updated_at = now() where id = 'interpreter'");
      await expect(held.release()).rejects.toThrow(
        "the cursor harness's release: the interpreter row moved while held — something else wrote it, and it is left as it stands",
      );
      expect(await cursorRows(), "the moved row left; the other restored to none").toEqual([{ id: "interpreter", block: "8000401" }]);
    } finally {
      await owner.query(
        "delete from chain_watcher_cursor where (id = 'interpreter' and last_finalized_block in (8000400, 8000401)) or (id = 'watcher' and last_finalized_block = 8000999)",
      );
    }
    expect(await cursorRows()).toEqual([]);
  });
});
