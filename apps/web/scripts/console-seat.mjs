/**
 * THE FIRST PLATFORM SEAT — `pnpm console:seat <email> "<reason>"` (SPEC-0005
 * R1a, the order's stop 3; the brief §2.1; addendum 1, E, H).
 *
 *   CONSOLE_DATABASE=fiamora pnpm console:seat ops@fiamora.demo "the founder — platform staff"
 *
 * # Why this exists
 *
 * A platform seat is granted from the console only by a person who holds one
 * (0065's `platform_seats_console_grant`), so the first cannot be granted from
 * inside. It is granted from outside, as the migration role — the one class of
 * command the person who runs the platform already runs — and that is the
 * whole of its power: one row, `granted_by` null because nobody inside
 * granted it, the reason in its note.
 *
 * # Refusals — the fixture's mechanism, not its name (addendum 1, E)
 *
 *   1. NO OWNER URL. `MIGRATION_DATABASE_URL` is required; there is no
 *      fallback (ADR-0010).
 *   2. A DATABASE THE SHELL DID NOT NAME. `CONSOLE_DATABASE` must be set ON
 *      THE SHELL and must equal the database the URL resolves to — read
 *      BEFORE `.env` is loaded, so a line in a file cannot stand in for the
 *      person typing it. The URL resolves to the founder's own database by
 *      default, and the Builder runs this on scratch: the belt makes a slip a
 *      refusal.
 *
 * NOT REFUSED: production, or a host that is not local. The fixture refuses
 * both because a demo operator is five open doors in production; this is the
 * opposite — the bootstrap IS production's, the way its first operator's
 * staff get a seat at all (the brief §0: briefed for production use alone).
 *
 * # What it writes
 *
 * As the owner, in ONE transaction: the user row BY ADDRESS if there is none
 * — lower-cased, with no identity: sign-in matches a row by its address and
 * records no subject on it (`getOrCreateUserFromOidc`; the app holds no UPDATE
 * on `users` since 0023), as for every row the fixture or a seat's acceptance
 * makes — then the seat. A live seat already there is SAID, and nothing is
 * written: exit 0. The row is printed back with the database it went to:
 * id, address, clock, note — the walk's read-back is that line.
 *
 * THE REASON'S FLOOR is `REASON_FLOOR`'s ten characters after trimming
 * (item 80's rule, kept from the first day). A `.mjs` cannot import the
 * module's TypeScript, so the floor is this file's own constant, and
 * `console-seat.test.mjs` holds it equal to the live one (rule 15).
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import { z } from "zod";
import { databaseName, sourceOf, targetLine } from "./_gate-target.mjs";

/** The reason's floor — `REASON_FLOOR`'s, held equal to it by the test. */
export const CONSOLE_REASON_FLOOR = 10;

/** The address as the module checks one: zod's, never a second pattern. */
const ADDRESS = z.string().email();

/**
 * Why this run must not touch anything, or null. `url` is the owner's URL as
 * loaded; `named` is CONSOLE_DATABASE as the SHELL set it; `source` where the
 * URL came from. Never the URL in a sentence: it carries a password.
 */
export function refusal({ url, named, source }) {
  if (!url) {
    return "MIGRATION_DATABASE_URL is not set. The first platform seat is granted as the owner role (ADR-0010); there is no fallback.";
  }
  const resolved = databaseName(url);
  const name = (named ?? "").trim();
  if (!name) {
    return (
      `the shell has not named the database. MIGRATION_DATABASE_URL resolves to ${resolved} (${source}); ` +
      `if that is the database you mean, say so:\n\n    CONSOLE_DATABASE=${resolved} pnpm console:seat <email> "<reason>"\n`
    );
  }
  if (name !== resolved) {
    return (
      `the shell named CONSOLE_DATABASE=${name}, but MIGRATION_DATABASE_URL resolves to ${resolved} ` +
      `(${source}). Nothing was touched. Name the database you mean, or point the URL at ${name}.`
    );
  }
  return null;
}

/**
 * Grants the person at `email` a live platform seat with `note` as its reason,
 * or says the one they hold — in one transaction on `client`, as the owner.
 * Throws, writing nothing, on an address that is not one or a reason under the
 * floor.
 */
export async function seat(client, { email, note }) {
  const address = String(email ?? "").trim().toLowerCase();
  if (!ADDRESS.safeParse(address).success) throw new Error(`${address || "(nothing)"} is not an e-mail address`);
  const reason = String(note ?? "").trim();
  if (reason.length < CONSOLE_REASON_FLOOR) {
    throw new Error(`a reason is required — at least ${CONSOLE_REASON_FLOOR} characters after trimming`);
  }

  await client.query("begin");
  try {
    const inserted = await client.query(`insert into users (email) values ($1) on conflict (email) do nothing returning id`, [address]);
    const userCreated = inserted.rowCount === 1;
    const { rows: found } = await client.query(`select id from users where email = $1`, [address]);
    const userId = found[0]?.id;
    if (!userId) throw new Error(`the user row for ${address} could not be read back`);

    const { rows: live } = await client.query(
      `select id, granted_at, note from platform_seats where user_id = $1 and revoked_at is null`,
      [userId],
    );
    if (live[0]) {
      await client.query("commit");
      return { held: true, seatId: live[0].id, userId, email: address, grantedAt: live[0].granted_at, note: live[0].note, userCreated };
    }
    const { rows: granted } = await client.query(
      `insert into platform_seats (user_id, granted_by, note) values ($1, null, $2) returning id, granted_at, note`,
      [userId, reason],
    );
    await client.query("commit");
    return { held: false, seatId: granted[0].id, userId, email: address, grantedAt: granted[0].granted_at, note: granted[0].note, userCreated };
  } catch (cause) {
    await client.query("rollback").catch(() => {});
    throw cause;
  }
}

async function main() {
  // READ BEFORE `.env` IS LOADED: only the shell can name the database —
  // `loadEnvFile` sets absent keys alone, so a value present now came from the person typing.
  const fromShell = process.env.MIGRATION_DATABASE_URL;
  const named = process.env.CONSOLE_DATABASE;
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.MIGRATION_DATABASE_URL;
  const source = sourceOf(fromShell, url);

  const [email, note] = process.argv.slice(2);
  if (!email || note === undefined) {
    console.error(`\n✗ CONSOLE SEAT REFUSED: say who and why —\n\n    CONSOLE_DATABASE=<database> pnpm console:seat <email> "<reason>"\n`);
    process.exit(1);
  }
  const refused = refusal({ url, named, source });
  if (refused) {
    console.error(`\n✗ CONSOLE SEAT REFUSED: ${refused}\n`);
    process.exit(1);
  }

  console.error(`\n  ${targetLine("console seat", url, source)} — named by the shell`);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const result = await seat(client, { email, note });
    const line = `${result.seatId} · ${result.email} · ${new Date(result.grantedAt).toISOString()} · "${result.note}"`;
    console.log(
      result.held
        ? `  already held — a live platform seat on ${databaseName(url)}, nothing written: ${line}`
        : `  platform seat granted on ${databaseName(url)}${result.userCreated ? " (the user row made by address)" : ""}: ${line}`,
    );
  } catch (cause) {
    console.error(`\n✗ CONSOLE SEAT FAILED, and nothing was kept: ${cause instanceof Error ? cause.message : cause}\n`);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
