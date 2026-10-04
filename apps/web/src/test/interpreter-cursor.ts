/**
 * THE INTERPRETER'S CURSOR, HELD FOR A TEST — SPEC-0005 C3 (the addendum: the
 * database test of the default block saves and restores the global row,
 * declared as harness).
 *
 * `chain_watcher_cursor` is ONE ROW PER NAME FOR THE WHOLE DATABASE — no tenant,
 * no namespace a test file can own, so rule 27 cannot partition it. A test that
 * reads the audit at the cursor therefore HOLDS it:
 *
 *   1. a session advisory lock, on a connection of its own — files run one at
 *      a time (`fileParallelism: false`), so this guards against another
 *      process on the same database (a `cargo test`, a second suite), not
 *      against a sibling file;
 *   2. the rows as found, saved;
 *   3. the values the test names written — a block and its clock, or `null`
 *      for "no such row" — and a name the test does not mention left alone;
 *   4. on release, every row it wrote put back as found, or removed where
 *      there was none, and the lock let go.
 *
 * WRITTEN AS THE OWNER: the table is the gateway's, and no test role holds a
 * write on it — the app holds SELECT on the interpreter's row alone (0057).
 */
import pg from "pg";

/** One cursor row as a test names it. */
export interface CursorRow {
  block: bigint;
  at: Date;
}

/** The rows a test needs, by name: written, removed (`null`), or left as found (absent). */
export interface CursorRows {
  interpreter?: CursorRow | null;
  watcher?: CursorRow | null;
}

export interface HeldCursor {
  release(): Promise<void>;
}

const LOCK = "fiamora-test:chain_watcher_cursor";
const NAMES = ["interpreter", "watcher"] as const;

export async function holdCursor(rows: CursorRows): Promise<HeldCursor> {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set — the cursor is the gateway's, written here as the owner");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("select pg_advisory_lock(hashtext($1))", [LOCK]);

  const found = new Map(
    (
      await client.query<{ id: string; block: string; at: Date }>(
        `select id, last_finalized_block::text as block, updated_at as at
           from chain_watcher_cursor where id in ('interpreter', 'watcher')`,
      )
    ).rows.map((row) => [row.id, { block: BigInt(row.block), at: row.at }] as const),
  );
  const write = async (id: string, value: CursorRow | null) => {
    if (value === null) {
      await client.query("delete from chain_watcher_cursor where id = $1", [id]);
      return;
    }
    await client.query(
      `insert into chain_watcher_cursor (id, last_finalized_block, updated_at) values ($1, $2, $3)
       on conflict (id) do update set last_finalized_block = excluded.last_finalized_block, updated_at = excluded.updated_at`,
      [id, value.block.toString(), value.at],
    );
  };
  for (const id of NAMES) {
    const value = rows[id];
    if (value !== undefined) await write(id, value);
  }

  return {
    async release() {
      try {
        for (const id of NAMES) {
          if (rows[id] === undefined) continue;
          await write(id, found.get(id) ?? null);
        }
      } finally {
        await client.query("select pg_advisory_unlock(hashtext($1))", [LOCK]).catch(() => {});
        await client.end();
      }
    },
  };
}
