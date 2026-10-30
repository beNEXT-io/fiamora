/**
 * IS A GATEWAY LIVE HERE? — ONE RULE, ONE READ, ONE SENTENCE (SPEC-0005 C3,
 * addendum 2, ruling 1(a)). The fixture's fifth refusal and the interpreter's
 * cursor harness ask the same question of the same table and answer it in the
 * same words: a heartbeat in `chain_service_status` under ten minutes old is a
 * gateway running on this database, and nothing global of its may be written
 * while it runs. Plain ESM, so the fixture and `shots.mjs` (node) and the
 * suite (vitest) import one text.
 *
 * AND THE HARNESS THAT OBEYS IT: `holdCursor` plants the interpreter's cursor
 * rows a test or the shots' chain run needs and puts back what it found —
 * `src/test/interpreter-cursor.ts` is its face for the suite.
 */
import pg from "pg";
import { databaseName } from "./_gate-target.mjs";

/**
 * A HEARTBEAT YOUNGER THAN THIS IS A LIVE PROCESS — ten minutes. One number for
 * the fixture's refusal, the cursor harness and the gateway's start-of-`serve`
 * reclaim (chain chore 3, R-23; `jobs.rs`'s `LIVE_WITHIN`, which a Rust test
 * reads from this line).
 */
export const LIVE_WITHIN_SECONDS = 600;

/** The freshest heartbeat: its age in whole seconds, and the instance that wrote it. */
export const HEARTBEAT_SQL =
  "select instance, extract(epoch from (now() - heartbeat_at))::int as age from chain_service_status order by heartbeat_at desc limit 1";

/**
 * Why `subject` may not write here because a gateway is running, or null. A
 * function of the freshest heartbeat's age in whole seconds (null when no
 * gateway has ever reported), the instance that wrote it and the database's
 * name. The sentence's tail — what the refused write would have touched — is
 * each caller's own.
 */
export function heartbeatRefusal({ subject, database, heartbeatAgeSeconds, instance }) {
  // NO HEARTBEAT, OR ONE OLDER THAN TEN MINUTES: no gateway is running. The
  // epoch — the "never beaten" a version-pair writer leaves — is very old.
  const running = heartbeatAgeSeconds !== null && heartbeatAgeSeconds !== undefined && heartbeatAgeSeconds < LIVE_WITHIN_SECONDS;
  if (!running) return null;
  const age = heartbeatAgeSeconds < 0 ? -heartbeatAgeSeconds : heartbeatAgeSeconds;
  const told = `${(age - (age % 60)) / 60} min ${age % 60} s ${heartbeatAgeSeconds < 0 ? "ahead of the database's clock" : "old"}`;
  return `${subject} is refused on ${database}: chain_service_status shows a heartbeat ${told} from ${instance}, so a gateway is watching this database`;
}

const LOCK = "fiamora-test:chain_watcher_cursor";
const LOCK_WAIT_MS = 5_000;
const NAMES = ["interpreter", "watcher"];

/**
 * THE INTERPRETER'S CURSOR, HELD — the C3 addendum's harness, as ruled
 * (addendum 2, ruling 1). `chain_watcher_cursor` is one row per name for the
 * whole database and a running gateway's own position: a row moved under it
 * sends its interpreter back over the harvest, where a FAILED obligation is
 * raised again (0032's partial index) and drained. So:
 *
 *   (a) A LIVE GATEWAY REFUSES THE HOLD before any write — the rule above,
 *       the fixture's fifth refusal's own read and sentence.
 *   (b) IT DELETES NOTHING IT FOUND. "No cursor" is `blockFor(null, …)`'s, pure;
 *       a hold plants the values it is given and restores, nothing more.
 *   (c) IT RESTORES ONLY WHAT IT SAVED, AND ONLY WHILE THE ROW STILL HOLDS THE
 *       TEST'S VALUE — a row it found is put back as found, a row it planted
 *       where none was is taken away again — in a `finally` that runs whatever
 *       failed part-way; a row that moved was written by something else, and
 *       is reported and left.
 *   (d) THE LOCK orders the web suite's own holds against each other — two
 *       vitest processes on one database — which is all it can do: nothing in
 *       Rust takes it. Tried for five seconds, then refused before any write.
 *
 * Written as the owner (`MIGRATION_DATABASE_URL`): the table is the gateway's,
 * and the app holds SELECT on the interpreter's row alone (0057).
 */
export async function holdCursor(rows, { url = process.env.MIGRATION_DATABASE_URL } = {}) {
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set — the cursor is the gateway's, written here as the owner");
  const client = new pg.Client({ connectionString: url });
  await client.connect();

  let locked = false;
  /** What this hold wrote, newest last, each with what it found there. */
  const written = [];
  const restore = async () => {
    const problems = [];
    for (const { id, value, found } of written.splice(0).reverse()) {
      try {
        const held = [id, value.block.toString(), value.at];
        const { rowCount } = found
          ? await client.query(
              `update chain_watcher_cursor set last_finalized_block = $4, updated_at = $5
                where id = $1 and last_finalized_block = $2 and updated_at = $3`,
              [...held, found.block, found.at],
            )
          : await client.query("delete from chain_watcher_cursor where id = $1 and last_finalized_block = $2 and updated_at = $3", held);
        if (rowCount !== 1) problems.push(`the ${id} row moved while held — something else wrote it, and it is left as it stands`);
      } catch (cause) {
        problems.push(`the ${id} row could not be restored: ${cause.message}`);
      }
    }
    if (locked) {
      locked = false;
      await client.query("select pg_advisory_unlock(hashtext($1))", [LOCK]).catch((cause) => problems.push(`the lock: ${cause.message}`));
    }
    await client.end().catch(() => {});
    return problems;
  };

  try {
    const until = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      locked = (await client.query("select pg_try_advisory_lock(hashtext($1)) as ok", [LOCK])).rows[0]?.ok === true;
      if (locked) break;
      if (Date.now() >= until) throw new Error(`the cursor harness's lock was held elsewhere for ${LOCK_WAIT_MS / 1000} s — another suite on this database`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const beat = (await client.query(HEARTBEAT_SQL)).rows[0];
    const refusal = heartbeatRefusal({
      subject: "the cursor harness",
      database: databaseName(url),
      heartbeatAgeSeconds: beat?.age ?? null,
      instance: beat?.instance ?? null,
    });
    if (refusal) throw new Error(`${refusal} — and the cursor is its own, so nothing was written`);
    for (const id of NAMES) {
      const value = rows[id];
      if (!value) continue;
      const found =
        (
          await client.query(
            "select last_finalized_block::text as block, updated_at as at from chain_watcher_cursor where id = $1",
            [id],
          )
        ).rows[0] ?? null;
      await client.query(
        `insert into chain_watcher_cursor (id, last_finalized_block, updated_at) values ($1, $2, $3)
         on conflict (id) do update set last_finalized_block = excluded.last_finalized_block, updated_at = excluded.updated_at`,
        [id, value.block.toString(), value.at],
      );
      written.push({ id, value, found });
    }
  } catch (cause) {
    const problems = await restore();
    if (problems.length > 0) throw new Error(`${cause.message}; and restoring: ${problems.join("; ")}`);
    throw cause;
  }

  return {
    async release() {
      const problems = await restore();
      if (problems.length > 0) throw new Error(`the cursor harness's release: ${problems.join("; ")}`);
    },
  };
}
