/**
 * THE DESK'S FIXTURE — `pnpm fixture:desk` (SPEC-0005 C1a, commit 5).
 *
 * Three claims, each with its own half:
 *
 *   IT REFUSES. In production first, then without an owner URL, then on a host
 *   that is not local, then on a database the shell did not name. The rail is
 *   a pure function, so every refusal is proven with no database; the script
 *   itself is then run (`--dry-run`) to prove the rail is what `main` calls,
 *   and that the shell's name cannot come from a file.
 *
 *   IT PLANTS WHAT THE BRIEF LISTS, AND A SECOND RUN CHANGES NOTHING. Planted
 *   here under a namespace of its own — `deskFixture` takes one — because a
 *   test that planted and swept `halford-demo` would sweep the founder's. The
 *   desks are then opened through `resolveDesk` and `listDeskLines`, and read
 *   as the brief's ten clicks read them.
 *
 *   IT LEAVES WHAT IT FINDS. A person who signed in before the fixture ran is
 *   found by their address and keeps the id they were given.
 *
 * This file's own namespace (rule 27): ids `de5c7e57-…`, slugs
 * `fixture-test-…`, addresses `…fixture-test.invalid`.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DeskRefusal, listDeskLines, resolveDesk } from "@/modules/platform";
import { deskFixture, describeFixture, plant, readBack, refusal } from "../fixture-desk.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(here, "..", "fixture-desk.mjs");

const LOCAL = "postgres://fiamora:hunter2@localhost:5432/fiamora_dev";
const ok = { nodeEnv: "development", url: LOCAL, named: "fiamora_dev", source: "from .env" };

describe("the fixture's refusals — dev only, by construction", () => {
  it("runs when the shell names the database the URL resolves to", () => {
    expect(refusal(ok)).toBeNull();
    expect(refusal({ ...ok, nodeEnv: undefined })).toBeNull();
    expect(refusal({ ...ok, nodeEnv: "test" })).toBeNull();
  });

  it("refuses in production FIRST — whatever else is set, and even with nothing else set", () => {
    expect(refusal({ ...ok, nodeEnv: "production" })).toMatch(/^NODE_ENV is production/);
    // With every later refusal ALSO due, production is still the one given:
    // the order is the construction.
    expect(
      refusal({ nodeEnv: "production", url: undefined, named: undefined, source: "unset" }),
    ).toMatch(/^NODE_ENV is production/);
    expect(
      refusal({ ...ok, nodeEnv: "production", url: "postgres://u:p@db.example.com/x", named: "y" }),
    ).toMatch(/^NODE_ENV is production/);
  });

  it("refuses with no owner URL, and a host that is not local", () => {
    expect(refusal({ ...ok, url: undefined })).toMatch(/MIGRATION_DATABASE_URL is not set/);
    expect(refusal({ ...ok, url: "postgres://u:hunter2@db.example.com:5432/fiamora_dev" })).toMatch(
      /`db\.example\.com`, which is not local/,
    );
  });

  it("refuses a database the shell did not name, and says what to type", () => {
    for (const named of [undefined, "", "   "]) {
      const reason = refusal({ ...ok, named });
      expect(reason).toMatch(/the shell has not named the database/);
      expect(reason).toContain("FIXTURE_DATABASE=fiamora_dev pnpm fixture:desk");
    }
  });

  it("refuses a name that is not the database the URL resolves to", () => {
    expect(refusal({ ...ok, named: "fiamora" })).toMatch(
      /named FIXTURE_DATABASE=fiamora, but MIGRATION_DATABASE_URL resolves to fiamora_dev \(from \.env\)/,
    );
  });

  it("never prints the URL — every reason, searched for the password", () => {
    const reasons = [
      refusal({ ...ok, nodeEnv: "production" }),
      refusal({ ...ok, url: "postgres://u:hunter2@db.example.com:5432/fiamora_dev" }),
      refusal({ ...ok, named: undefined }),
      refusal({ ...ok, named: "fiamora" }),
    ];
    for (const reason of reasons) {
      expect(reason).not.toBeNull();
      expect(reason).not.toContain("hunter2");
      expect(reason).not.toContain("postgres://");
    }
  });
});

describe("the script itself — the rail is what it calls", () => {
  /** Runs the script with EXACTLY this environment (plus PATH) from a directory with no `.env`. */
  function run(env, args = ["--dry-run"]) {
    return spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: here,
      env: { PATH: process.env.PATH ?? "", ...env },
      encoding: "utf8",
    });
  }

  it("says which database, and does nothing, on a dry run the shell named", () => {
    const r = run({ MIGRATION_DATABASE_URL: LOCAL, FIXTURE_DATABASE: "fiamora_dev" });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("fixture database : fiamora_dev (from the shell) — named by the shell");
    expect(r.stdout).toContain("dry run: would plant the desk's fixture on fiamora_dev — nothing done");
    expect(r.stdout + r.stderr).not.toContain("hunter2");
  });

  it("refuses in production, unnamed, and misnamed — exit 1 each, nothing planted", () => {
    const production = run({ NODE_ENV: "production", MIGRATION_DATABASE_URL: LOCAL, FIXTURE_DATABASE: "fiamora_dev" });
    expect(production.status).toBe(1);
    expect(production.stderr).toContain("✗ FIXTURE REFUSED: NODE_ENV is production");

    const unnamed = run({ MIGRATION_DATABASE_URL: LOCAL });
    expect(unnamed.status).toBe(1);
    expect(unnamed.stderr).toContain("the shell has not named the database");

    const misnamed = run({ MIGRATION_DATABASE_URL: LOCAL, FIXTURE_DATABASE: "fiamora" });
    expect(misnamed.status).toBe(1);
    expect(misnamed.stderr).toContain("named FIXTURE_DATABASE=fiamora, but MIGRATION_DATABASE_URL resolves to fiamora_dev");

    // NOT A DRY RUN, and still refused before any connection: the URL names a
    // port nothing listens on, so a run that reached `connect` would fail
    // differently.
    const live = run(
      { MIGRATION_DATABASE_URL: "postgres://u:hunter2@localhost:1/fiamora_dev", FIXTURE_DATABASE: "fiamora" },
      [],
    );
    expect(live.status).toBe(1);
    expect(live.stderr).toContain("✗ FIXTURE REFUSED");
    expect(live.stderr).not.toContain("ECONNREFUSED");
  });

  it("takes the name from the SHELL — a line in `.env` cannot stand in for the person typing it", () => {
    // A directory whose `.env` names both the URL and the database. The URL
    // may come from the file; the name may not.
    const dir = mkdtempSync(path.join(tmpdir(), "fixture-desk-"));
    try {
      writeFileSync(
        path.join(dir, ".env"),
        `MIGRATION_DATABASE_URL=${LOCAL}\nFIXTURE_DATABASE=fiamora_dev\n`,
      );
      const fromFile = spawnSync(process.execPath, [SCRIPT, "--dry-run"], {
        cwd: dir,
        env: { PATH: process.env.PATH ?? "" },
        encoding: "utf8",
      });
      expect(fromFile.status).toBe(1);
      expect(fromFile.stderr).toContain("the shell has not named the database");
      expect(fromFile.stderr).toContain("resolves to fiamora_dev (from .env)");

      // The same directory, the name typed: it runs, and says where the URL came from.
      const typed = spawnSync(process.execPath, [SCRIPT, "--dry-run"], {
        cwd: dir,
        env: { PATH: process.env.PATH ?? "", FIXTURE_DATABASE: "fiamora_dev" },
        encoding: "utf8",
      });
      expect(typed.status).toBe(0);
      expect(typed.stderr).toContain("fixture database : fiamora_dev (from .env) — named by the shell");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("what it plants — the brief's list, under this file's names", () => {
  const NAMESPACE = {
    idPrefix: "de5c7e57",
    slugPrefix: "fixture-test-",
    emailSuffix: "fixture-test.invalid",
    tokenLabel: "fixture-test",
  };
  const HALFORD = "fixture-test-halford-demo";
  const ABC = "fixture-test-abc-fintech";
  // PRIYA SIGNED IN BEFORE THE FIXTURE RAN: a row of hers with an id the
  // fixture did not choose.
  const PRIYA_AS_FOUND = "de5c7e57-ffff-4000-8000-0000000000ff";

  let owner;
  let fixture;
  let first;
  let second;

  async function sweep() {
    const tenants = (
      await owner.query(`select id from tenants where slug like 'fixture-test-%'`)
    ).rows.map((row) => row.id);
    for (const table of ["seats", "participations", "invitations", "marketplaces", "assets", "legal_entities", "memberships"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
    }
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
    await owner.query(`delete from users where email like '%fixture-test.invalid'`);
  }

  async function planted(run) {
    const client = await owner.connect();
    try {
      await client.query("begin");
      const report = await plant(client, run);
      const held = await readBack(client, run);
      await client.query("commit");
      return { report, held };
    } catch (cause) {
      await client.query("rollback").catch(() => {});
      throw cause;
    } finally {
      client.release();
    }
  }

  beforeAll(async () => {
    const url = process.env.MIGRATION_DATABASE_URL;
    if (!url) throw new Error("MIGRATION_DATABASE_URL is not set — the fixture is planted as the owner");
    owner = new pg.Pool({ connectionString: url });
    await sweep();
    await owner.query(`insert into users (id, email) values ($1, $2)`, [
      PRIYA_AS_FOUND,
      "priya@halford.fixture-test.invalid",
    ]);

    fixture = deskFixture(NAMESPACE);
    first = await planted(fixture);
    // A SECOND RUN, FROM A FRESH COPY OF THE LIST — as a second `pnpm
    // fixture:desk` is: it knows the fixture's own ids, not the ones found.
    second = await planted(deskFixture(NAMESPACE));
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'fixture-test-%' or id::text like 'de5c7e57-%')::int as tenants,
                (select count(*) from users where email like '%fixture-test.invalid' or id::text like 'de5c7e57-%')::int as users,
                (select count(*) from marketplaces where slug like 'fixture-test-%')::int as marketplaces`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, marketplaces: 0 }]);
    } finally {
      await owner.end();
    }
  });

  it("plants every row but the one it found, and says which", () => {
    expect(first.report.found).toEqual(["person priya@halford.fixture-test.invalid"]);
    expect(first.report.planted).toHaveLength(
      2 + 3 + 2 + 3 + 3 + 1 + 1 + 1 + 8, // operators, people, memberships, issuers, assets, marketplace, invitation, participation, seats
    );
  });

  it("changes nothing on a second run, and says so", () => {
    expect(second.report.planted).toEqual([]);
    expect(second.report.found).toHaveLength(first.report.planted.length + first.report.found.length);
    expect(second.held).toEqual(first.held);
  });

  it("leaves a person it found as it found them — her id, and her seats on it", async () => {
    const { rows } = await owner.query(
      `select id, display_name from users where email = 'priya@halford.fixture-test.invalid'`,
    );
    expect(rows).toEqual([{ id: PRIYA_AS_FOUND, display_name: null }]);
    const { rows: seats } = await owner.query(`select count(*)::int as held from seats where user_id = $1`, [
      PRIYA_AS_FOUND,
    ]);
    expect(seats).toEqual([{ held: 4 }]);
  });

  it("opens the desks the brief's clicks open — by the resolver, as each person", async () => {
    const who = Object.fromEntries(
      first.held.people.map((person) => [person.email.split("@")[0], person.id]),
    );
    const desk = async (person, slug) =>
      (await listDeskLines(await resolveDesk(who[person], slug))).map(
        (line) => `${line.assetName} · ${line.roles.join(", ")}`,
      );

    // 2 and 3 — Priya, both desks.
    expect(await desk("priya", HALFORD)).toEqual([
      "Walkthrough Ordinaries · mediator",
      "Riverside Loan Notes · mediator, auditor",
    ]);
    expect(await desk("priya", ABC)).toEqual(["Cinecity Fund units · mediator"]);
    // 4, 5 and 6 — Tom: A only; refused at ABC; refused nowhere differently.
    expect(await desk("tom", HALFORD)).toEqual(["Walkthrough Ordinaries · auditor"]);
    await expect(resolveDesk(who.tom, ABC)).rejects.toBeInstanceOf(DeskRefusal);
    await expect(resolveDesk(who.tom, "fixture-test-nobody-here")).rejects.toBeInstanceOf(DeskRefusal);
    // 7 — Ade: the page opens and lists nothing.
    expect(await resolveDesk(who.ade, ABC)).toMatchObject({ seats: [], membership: "owner" });
    // 8 — Martin.
    expect(await desk("martin", HALFORD)).toEqual([
      "Walkthrough Ordinaries · issuer, mediator",
      "Riverside Loan Notes · mediator",
    ]);
  });

  it("plants a seat again when the live one is gone — the key is the LIVE seat, and history stays", async () => {
    // Tom's seat is revoked, as the desk will one day revoke it: an UPDATE.
    await owner.query(
      `update seats set revoked_at = now(), revoked_by = $1 where user_id = $2 and revoked_at is null`,
      [first.held.people.find((person) => person.email.startsWith("martin@")).id,
       first.held.people.find((person) => person.email.startsWith("tom@")).id],
    );
    const third = await planted(deskFixture(NAMESPACE));
    expect(third.report.planted).toEqual([
      "seat tom@halford.fixture-test.invalid auditor on Walkthrough Ordinaries",
    ]);
    const { rows } = await owner.query(
      `select count(*)::int as rows, count(*) filter (where revoked_at is null)::int as live
         from seats s join users u on u.id = s.user_id where u.email = 'tom@halford.fixture-test.invalid'`,
    );
    expect(rows).toEqual([{ rows: 2, live: 1 }]);
    // And the desks read as they did.
    expect(third.held).toEqual(first.held);
  });

  it("prints what the database holds — the operators, the assets, the people and their seats", () => {
    expect(describeFixture(first.held).map((line) => line.trimEnd())).toEqual([
      "  operators",
      "    Halford Demo Ltd     /o/fixture-test-halford-demo/desk",
      "    ABC Fintech Ltd      /o/fixture-test-abc-fintech/desk",
      "  assets",
      "    Walkthrough Ordinaries     Halford Demo Ltd     issuer of record: Walkthrough Holdings Ltd",
      "    Riverside Loan Notes       Halford Demo Ltd     issuer of record: Riverside Developments Ltd",
      "    Cinecity Fund units        ABC Fintech Ltd      issuer of record: Cinecity Fund LP",
      "  people, and the seats each holds",
      "    Ade O.     ade@abc.fixture-test.invalid owner of ABC Fintech Ltd",
      "                 holds no seat",
      "    Martin H.  martin@halford.fixture-test.invalid owner of Halford Demo Ltd",
      "                 Walkthrough Ordinaries (fixture-test-halford-demo) · issuer, mediator",
      "                 Riverside Loan Notes (fixture-test-halford-demo) · mediator",
      "               priya@halford.fixture-test.invalid",
      "                 Walkthrough Ordinaries (fixture-test-halford-demo) · mediator",
      "                 Riverside Loan Notes (fixture-test-halford-demo) · mediator, auditor",
      "                 Cinecity Fund units (fixture-test-abc-fintech) · mediator",
      "    Tom R.     tom@halford.fixture-test.invalid a participation on /m/fixture-test-abc-fintech — not a seat",
      "                 Walkthrough Ordinaries (fixture-test-halford-demo) · auditor",
    ]);
  });
});
