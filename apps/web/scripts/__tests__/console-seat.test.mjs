/**
 * SPEC-0005 R1a — THE BOOTSTRAP, `pnpm console:seat <email> "<reason>"` (the
 * order's stop 3; addendum 1, E, H).
 *
 * The first platform seat cannot be granted from inside — the console's grant
 * asks for a seat — so it is granted from outside, as the migration role, the
 * one class of command the founder already runs. Its refusals are the
 * fixture's MECHANISM, not its name (addendum 1, E): the owner's URL required
 * with no fallback, and the database named on the shell as `CONSOLE_DATABASE`
 * — because the URL resolves to the founder's database by default and the
 * Builder runs this on scratch. Production and a remote host are NOT refused:
 * the bootstrap is production's.
 *
 * Its floor is its own constant (a `.mjs` cannot import the module's TS), so
 * it is held to the live one here (rule 15): equal, or red.
 *
 * The writes run on the shell's gate database as the owner, and are swept by
 * this file's own addresses: `…@r1a-console-seat.invalid`.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REASON_FLOOR } from "@/modules/platform";
import { CONSOLE_REASON_FLOOR, refusal, seat } from "../console-seat.mjs";

const DOMAIN = "@r1a-console-seat.invalid";
const URL_SCRATCH = "postgres://owner:secret@localhost:5432/fiamora_scratch";

let client;

async function sweep() {
  await client.query(`delete from platform_seats where user_id in (select id from users where email like $1)`, [`%${DOMAIN}`]);
  await client.query(`delete from users where email like $1`, [`%${DOMAIN}`]);
}

beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  await sweep();
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await client.query(`select count(*)::int as n from users where email like $1`, [`%${DOMAIN}`]);
    expect(rows, "this file leaves nothing behind").toEqual([{ n: 0 }]);
  } finally {
    await client.end();
  }
});

describe("R1a — pnpm console:seat: its refusals", () => {
  it("holds its reason's floor to the platform's, the live constant (rule 15)", () => {
    expect(CONSOLE_REASON_FLOOR).toBe(REASON_FLOOR);
  });

  it("refuses with no owner URL, and with no database named on the shell — saying how to name it", () => {
    expect(refusal({ url: undefined, named: "fiamora_scratch", source: "unset" })).toMatch(/MIGRATION_DATABASE_URL is not set/);
    const unnamed = refusal({ url: URL_SCRATCH, named: undefined, source: "from .env" });
    expect(unnamed).toMatch(/the shell has not named the database/);
    expect(unnamed).toContain("CONSOLE_DATABASE=fiamora_scratch pnpm console:seat");
    expect(unnamed, "never the URL: it carries a password").not.toContain("secret");
  });

  it("refuses a database the shell named that the URL does not resolve to — and writes nothing", () => {
    const mismatch = refusal({ url: URL_SCRATCH, named: "fiamora", source: "from .env" });
    expect(mismatch).toMatch(/CONSOLE_DATABASE=fiamora/);
    expect(mismatch).toMatch(/fiamora_scratch/);
    expect(mismatch).not.toContain("secret");
  });

  it("does NOT refuse production or a remote host — the bootstrap is production's (addendum 1, E)", () => {
    expect(refusal({ url: URL_SCRATCH, named: "fiamora_scratch", source: "from the shell" })).toBeNull();
    expect(refusal({ url: "postgres://owner:secret@db.internal.example:5432/fiamora_prod", named: "fiamora_prod", source: "from the shell" })).toBeNull();
  });
});

describe("R1a — pnpm console:seat: the seat", () => {
  it("grants the first seat: the user row made by address, lower-cased, no identity — granted_by null, the reason trimmed — printed back", async () => {
    const result = await seat(client, { email: `  Ops-One${DOMAIN.toUpperCase()}  `, note: "  the founder — platform staff  " });
    expect(result).toMatchObject({ held: false, email: `ops-one${DOMAIN}`, note: "the founder — platform staff", userCreated: true });
    const { rows } = await client.query(
      `select u.email, u.oidc_subject, p.granted_by, p.note, p.revoked_at from platform_seats p join users u on u.id = p.user_id where u.email = $1`,
      [`ops-one${DOMAIN}`],
    );
    expect(rows).toEqual([{ email: `ops-one${DOMAIN}`, oidc_subject: null, granted_by: null, note: "the founder — platform staff", revoked_at: null }]);
    expect(result.seatId).toEqual(expect.any(String));
    expect(result.grantedAt).toBeInstanceOf(Date);
  });

  it("is idempotent on a live seat: said, nothing written", async () => {
    const before = (await client.query(`select count(*)::int as n from platform_seats`)).rows[0].n;
    const again = await seat(client, { email: `ops-one${DOMAIN}`, note: "a second time, by mistake" });
    expect(again).toMatchObject({ held: true, email: `ops-one${DOMAIN}`, note: "the founder — platform staff" });
    expect((await client.query(`select count(*)::int as n from platform_seats`)).rows[0].n).toBe(before);
  });

  it("finds a person who already has a user row — a second row is never made — and seats them", async () => {
    await client.query(`insert into users (email) values ($1)`, [`known${DOMAIN}`]);
    const result = await seat(client, { email: `known${DOMAIN}`, note: "known to the platform already" });
    expect(result).toMatchObject({ held: false, userCreated: false });
    expect((await client.query(`select count(*)::int as n from users where email = $1`, [`known${DOMAIN}`])).rows[0].n).toBe(1);
  });

  it("refuses an address that is not one, and a reason under the floor — writing nothing", async () => {
    const before = (await client.query(`select count(*)::int as n from users where email like $1`, [`%${DOMAIN}`])).rows[0].n;
    await expect(seat(client, { email: "not-an-address", note: "a reason long enough" })).rejects.toThrow(/not an e-mail address/);
    await expect(seat(client, { email: `short${DOMAIN}`, note: "  too short " })).rejects.toThrow(/at least 10 characters/);
    expect((await client.query(`select count(*)::int as n from users where email like $1`, [`%${DOMAIN}`])).rows[0].n).toBe(before);
  });
});
