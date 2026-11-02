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
 *   IT UNSEATS, NARROWLY (C1b). A membership of one of its people in a tenant
 *   that is not one of its operators and holds nothing else is deleted and
 *   named; a stray tenant holding anything else is left and named with what
 *   it holds; the fixture's own operators are never touched; a second run
 *   finds nothing to unseat. The decoy is the tenant with one asset: a
 *   tidy-up that counted memberships alone would sweep it.
 *
 * This file's own namespace (rule 27): ids `de5c7e57-…`, slugs
 * `fixture-test-…`, addresses `…fixture-test.invalid`.
 *
 * C1D — THE FULLER FIXTURE (`docs/specs/SPEC-0005-briefs/c1d.md`, "What the
 * Builder writes first"), under a second namespace of its own so the two
 * partitions never meet: ids `de5cc1d0-…`, slugs `fixture-c1d-…`, addresses
 * `…fixture-c1d.invalid`, chain codes `FXC1D…`, settlement references whose
 * first four bytes are the id prefix's, the heartbeat instance
 * `fixture-c1d-gateway`.
 *
 *   THE PLATFORM LAYER (tests 1–4) runs everywhere, the founder's database
 *   included: a Halford Demo venue, Tom verified on it, a live tranche on A —
 *   proven through the reads the invest page itself makes, and through an
 *   order the size of click 8.
 *
 *   THE CHAIN LAYER (tests 5–9) is a hazard to a running watcher, so its
 *   database half runs UNDER THE GATE ONLY (`CHAIN_GATE=1` or CI, on the
 *   database the shell named — R51), and off the gate it is skipped, never
 *   planted: the brief's "the chain layer's tests run on the scratch, never
 *   here". Its pure halves — the fifth refusal and the id's choice — run
 *   everywhere, like the four refusals.
 *
 * COMMITTED RED behind throwing stubs (C1d commit 1): `chainMode`,
 * `chainRefusal`, `chooseOnChainId`, `plantPlatformLayer`, `plantChainLayer`,
 * `sweepChainLayer` and `runFixture` exist with their real signatures and
 * throw "C1d: not built"; commits 2 and 3 turn them green without an edit to
 * these tests.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DeskRefusal,
  attestationEventReference,
  attestationResults,
  decidedEventReference,
  decidedReference,
  exceptionEventReference,
  exceptionKey,
  listDeskLines,
  listEligibleOfferings,
  listStanding,
  readAudit,
  readParticipantStanding,
  resolveDesk,
  returnedEventReference,
  submitOrder,
  inboxFor,
} from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { holdCursor } from "@/test/interpreter-cursor";
import { plantDefaultPolicy } from "../_default-policy.mjs";
import { databaseName, verdict } from "../_gate-target.mjs";
import {
  chainMode,
  chainRefusal,
  chooseOnChainId,
  deskFixture,
  describeFixture,
  plant,
  plantChainLayer,
  plantPlatformLayer,
  readBack,
  refusal,
  runFixture,
  sweepChainLayer,
  unseat,
} from "../fixture-desk.mjs";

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
    for (const table of ["events", "seats", "participations", "invitations", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
      await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
    }
    await owner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
    // R1a: a platform seat before its person — Sam F.'s, the fixture's sixth.
    await owner.query(`delete from platform_seats where user_id in (select id from users where email like '%fixture-test.invalid')`);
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
      // operators, people, the platform seat (R1a), memberships, issuers, assets, their v1 policies (W4), marketplace,
      // invitation, participation, seats — six people since R1a (Sam F.), Priya the one found; nine seats (Nadia's on B, `0a`).
      2 + 5 + 1 + 2 + 3 + 3 + 3 + 1 + 1 + 1 + 9,
    );
    expect(first.report.planted).toContain("platform seat sam@fiamora.fixture-test.invalid");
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
    // W4 (ruling 6.7) — Nadia: B's issuer seat and nothing else; no membership anywhere, so ABC refuses her.
    expect(await desk("nadia", HALFORD)).toEqual(["Riverside Loan Notes · issuer"]);
    expect(await resolveDesk(who.nadia, HALFORD)).toMatchObject({ membership: null });
    await expect(resolveDesk(who.nadia, ABC)).rejects.toBeInstanceOf(DeskRefusal);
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

  describe("the tidy-up — unseat", () => {
    const STRAY = {
      // Priya's: one membership and nothing else — unseated.
      empty: { id: "de5c7e57-aaaa-4000-8000-000000000001", slug: "fixture-test-stray-empty" },
      // Tom's: one membership AND an asset with its issuer — left, and named.
      holding: { id: "de5c7e57-aaaa-4000-8000-000000000002", slug: "fixture-test-stray-holding" },
    };
    const ENTITY = "de5c7e57-aaaa-4000-8000-000000000003";
    const ASSET = "de5c7e57-aaaa-4000-8000-000000000004";

    let priya;
    let tom;
    let before;


    /** Memberships inside the fixture's own operators — never touched. */
    async function ownOperators() {
      const operators = Object.values(fixture.operators).map((operator) => operator.id);
      return (await owner.query(`select count(*)::int as n from memberships where tenant_id = any($1::uuid[])`, [operators]))
        .rows[0].n;
    }

    beforeAll(async () => {
      priya = first.held.people.find((person) => person.email.startsWith("priya@"));
      tom = first.held.people.find((person) => person.email.startsWith("tom@"));
      // `unseat` takes the fixture AS PLANTED — `plant` writes the found ids
      // back into it — so the people are looked up by the ids the database
      // holds. A fresh `deskFixture(NAMESPACE)` would carry Priya's fixture
      // id, not the one she was found under; `run` re-plants to settle that.
      await owner.query(
        `insert into tenants (id, name, slug) values ($1, 'priya', $2), ($3, 'tom', $4)`,
        [STRAY.empty.id, STRAY.empty.slug, STRAY.holding.id, STRAY.holding.slug],
      );
      await owner.query(
        `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($3, $4, 'owner')`,
        [STRAY.empty.id, priya.id, STRAY.holding.id, tom.id],
      );
      // THE EVENT STAYS. Sign-in recorded TenantCreated for every tenant it
      // gave away, so the empty stray carries one — and a tidy-up that counted
      // `events` would leave Priya seated in it. Planted so that it would.
      await owner.query(
        `insert into events (tenant_id, stream, type, payload, actor_user_id, reference)
         values ($1, $2, 'TenantCreated', '{"name":"priya"}', $3, $4)`,
        [STRAY.empty.id, `tenant:${STRAY.empty.id}`, priya.id, `tenant.created:${STRAY.empty.id}`],
      );
      await owner.query(
        `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1, $2, 'Fixture Test Stray Issuer Ltd', 'company', 'GB', 'STRAY001')`,
        [ENTITY, STRAY.holding.id],
      );
      await owner.query(
        `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1, $2, $3, 'Stray Ordinaries', 'equity_share', 10)`,
        [ASSET, STRAY.holding.id, ENTITY],
      );
      // W4 (addendum 1, A): its v1, as every planted asset carries — so the tidy-up counts it among what the stray holds.
      await plantDefaultPolicy(owner, { tenantId: STRAY.holding.id, assetId: ASSET });
      before = await ownOperators();
    });

    it("unseats the empty stray, leaves and names the one that holds an asset, and never touches the operators", async () => {
      const client = await owner.connect();
      let lines;
      try {
        await client.query("begin");
        // Planted again from a fresh list, as `main` plants before it tidies:
        // the found ids settle into the fixture `unseat` then reads.
        const run = deskFixture(NAMESPACE);
        await plant(client, run);
        lines = await unseat(client, run);
        await client.query("commit");
      } catch (cause) {
        await client.query("rollback").catch(() => {});
        throw cause;
      } finally {
        client.release();
      }
      expect(lines).toEqual([
        `unseated priya@halford.fixture-test.invalid from ${STRAY.empty.slug} (one membership, nothing else; the tenant row and its event stay)`,
        `left tom@halford.fixture-test.invalid in ${STRAY.holding.slug}: it holds 1 asset_policies, 1 assets, 1 legal_entities`,
      ]);

      const { rows } = await owner.query(
        `select (select count(*) from memberships where tenant_id = $1)::int as empty_memberships,
                (select count(*) from tenants where id = $1)::int as empty_tenant,
                (select count(*) from events where tenant_id = $1 and type = 'TenantCreated')::int as empty_event,
                (select count(*) from memberships where tenant_id = $2)::int as holding_memberships`,
        [STRAY.empty.id, STRAY.holding.id],
      );
      // The membership is gone; the tenant row and its event stay.
      expect(rows).toEqual([{ empty_memberships: 0, empty_tenant: 1, empty_event: 1, holding_memberships: 1 }]);
      expect(await ownOperators()).toBe(before);
    });

    it("finds nothing to unseat once the stray holds nothing — and says so on the run after", async () => {
      // Tom's stray is emptied by hand, as a person would: the asset and its
      // issuer go, the membership stays. The next run unseats him; the one
      // after finds nothing.
      await owner.query(`delete from asset_policies where asset_id = $1`, [ASSET]);
      await owner.query(`delete from assets where id = $1`, [ASSET]);
      await owner.query(`delete from legal_entities where id = $1`, [ENTITY]);
      const client = await owner.connect();
      let next;
      let after;
      try {
        await client.query("begin");
        const run = deskFixture(NAMESPACE);
        await plant(client, run);
        next = await unseat(client, run);
        after = await unseat(client, run);
        await client.query("commit");
      } catch (cause) {
        await client.query("rollback").catch(() => {});
        throw cause;
      } finally {
        client.release();
      }
      expect(next).toEqual([
        `unseated tom@halford.fixture-test.invalid from ${STRAY.holding.slug} (one membership, nothing else; the tenant row and its event stay)`,
      ]);
      expect(after).toEqual(["nothing to unseat"]);
      expect(await ownOperators()).toBe(before);
    });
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
      // W4: Nadia K. — no membership, B's issuer seat and nothing else.
      "    Nadia K.   nadia@halford.fixture-test.invalid",
      "                 Riverside Loan Notes (fixture-test-halford-demo) · issuer",
      "               priya@halford.fixture-test.invalid",
      "                 Walkthrough Ordinaries (fixture-test-halford-demo) · mediator",
      "                 Riverside Loan Notes (fixture-test-halford-demo) · mediator, auditor",
      "                 Cinecity Fund units (fixture-test-abc-fintech) · mediator",
      // R1a: Sam F. — one platform seat and nothing else; platform staff are not an operator's people.
      "    Sam F.     sam@fiamora.fixture-test.invalid a platform seat — the console",
      "                 holds no seat",
      "    Tom R.     tom@halford.fixture-test.invalid a participation on /m/fixture-test-abc-fintech — not a seat",
      "                 Walkthrough Ordinaries (fixture-test-halford-demo) · auditor",
    ]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * C1D — THE FULLER FIXTURE: the platform layer, the chain layer and its guard
 * ══════════════════════════════════════════════════════════════════════════ */

const C1D = {
  idPrefix: "de5cc1d0",
  slugPrefix: "fixture-c1d-",
  emailSuffix: "fixture-c1d.invalid",
  tokenLabel: "fixture-c1d",
  chainCode: "FXC1DRIVB",
};
const c1dId = (group, n) => `${C1D.idPrefix}-${group}-4000-8000-0000000000${n}`;
const C1D_OPERATOR = "fixture-c1d-halford-demo";
const C1D_VENUE = "fixture-c1d-halford-demo";
const C1D_ABC_VENUE = "fixture-c1d-abc-fintech";
const C1D_TOM = "tom@halford.fixture-c1d.invalid";
const C1D_PRIYA = "priya@halford.fixture-c1d.invalid";
const C1D_STRANGER = "stranger@halford.fixture-c1d.invalid";
const C1D_ADE = "ade@abc.fixture-c1d.invalid";
const C1D_ABC_OPERATOR = "fixture-c1d-abc-fintech";
const C1D_ASSET = { A: c1dId("0005", "0a"), B: c1dId("0005", "0b"), C: c1dId("0005", "0c") };
const C1D_HEARTBEAT = "fixture-c1d-gateway";
const TRANCHE = "Walkthrough Ordinaries — Tranche 1";
const VERSION = "2026-09-29.1";
/** The fixture's clock (`fixture-desk.mjs`): every row it writes is dated from here. */
const C1D_T0 = Date.parse("2026-09-29T09:00:00.000Z");

/** The platform layer's rows, in the order they are planted and reported. */
const PLATFORM_LABELS = [
  `marketplace /m/${C1D_VENUE} — Halford Demo, of ${C1D_OPERATOR}`,
  `invitation to ${C1D_TOM} on /m/${C1D_VENUE}, redeemed`,
  `verification case of ${C1D_TOM} at ${C1D_OPERATOR} — approved, GB`,
  `verdict GRANT_VERIFICATION for ${C1D_TOM} at ${C1D_OPERATOR} — allowed`,
  `participation of ${C1D_TOM} on /m/${C1D_VENUE} — verified, GB, professional`,
  `ruleset ${VERSION} at ${C1D_OPERATOR} — GB; professional; 150 to 150000 GBP minor units`,
  `offering ${TRANCHE} on /m/${C1D_VENUE} — 1000 of 5000 units at 150 GBP minor units each, live, ruleset ${VERSION}`,
  // W3 (the order §4.14; addendum 1, ruling 17): ABC's strip shows its three states, and its owner's Inbox an invitation.
  `seat invitation to ${C1D_PRIYA}, auditor on Cinecity Fund units, from ${C1D_ADE} — pending`,
  `revoked seat of ${C1D_TOM}, auditor on Cinecity Fund units — "engagement ended"`,
];

let c1dOwner;
const c1dDatabase = () => databaseName(process.env.MIGRATION_DATABASE_URL);

/** Runs the whole fixture — `main`'s path — on one pooled client, under this file's C1d names. */
async function c1dRun(chain, client) {
  const borrowed = client ?? (await c1dOwner.connect());
  try {
    return await runFixture(borrowed, deskFixture(C1D), { chain, database: c1dDatabase() });
  } finally {
    if (!client) borrowed.release();
  }
}

/** Runs `act(client)` inside a transaction that ALWAYS rolls back (rule 10). */
async function c1dRolledBack(act) {
  const client = await c1dOwner.connect();
  try {
    await client.query("begin");
    return await act(client);
  } finally {
    await client.query("rollback").catch(() => {});
    client.release();
  }
}

const c1dPersonId = async (email) =>
  (await c1dOwner.query(`select id from users where email = $1`, [email])).rows[0]?.id;

/**
 * Deletes everything this namespace holds, children first, by the live schema's
 * tenant columns and then the people — the test's own sweep, broader than the
 * fixture's (it takes what `submitOrder` wrote too).
 */
async function c1dSweep() {
  const tenants = (
    await c1dOwner.query(`select id from tenants where slug like 'fixture-c1d-%' or id::text like 'de5cc1d0-%'`)
  ).rows.map((row) => row.id);
  for (const table of [
    // W2 (0059): the auditor's rows name settlements, seats and the asset, so
    // they go before everything — passed over until the migration makes them.
    "exceptions",
    "attestations",
    // W1 (0058): the desk's rows name settlements, verdicts, seats, orders and
    // offerings, so they go first — passed over until the migration makes them.
    "decisions",
    "holds",
    // CHAIN CHORE 4 (0063): a person's hand names a settlement, a seat and a verdict, beside the two above.
    "chain_mediation_hands",
    "referrals",
    "chain_evidence",
    "chain_asset_seats",
    "chain_holdings_events",
    "chain_settlement_legs",
    "chain_jobs",
    "chain_settlements",
    "chain_investor_accounts",
    "chain_issuer_accounts",
    "chain_assets",
    "ledger_entries",
    "ledger_accounts",
    "orders",
    "events",
    "verdicts",
    "kyc_cases",
    "participations",
    "invitations",
    "offerings",
    // W3 (0060): a seat invitation names its asset and the seat it became — passed over until the migration makes it.
    "seat_invitations",
    "seats",
    "asset_policies",
    "assets",
    "legal_entities",
    "rulesets",
    "marketplaces",
    "memberships",
  ]) {
    const present = (await c1dOwner.query(`select to_regclass($1) is not null as present`, [`public.${table}`])).rows[0].present;
    if (!present) continue;
    await c1dOwner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [tenants]);
  }
  await c1dOwner.query(`delete from tenants where id = any($1::uuid[])`, [tenants]);
  // R1a: a platform seat before its person — Sam F.'s, the fixture's sixth.
  await c1dOwner.query(
    `delete from platform_seats where user_id in (select id from users where email like '%fixture-c1d.invalid' or id::text like 'de5cc1d0-%')`,
  );
  await c1dOwner.query(`delete from users where email like '%fixture-c1d.invalid' or id::text like 'de5cc1d0-%'`);
  await c1dOwner.query(`delete from chain_service_status where instance like 'fixture-c1d%'`);
}

beforeAll(async () => {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set — the fixture is planted as the owner");
  c1dOwner = new pg.Pool({ connectionString: url });
  await c1dSweep();
});

afterAll(async () => {
  try {
    await c1dSweep();
    // BROADER THAN THE DELETE (rule 10): every mark this namespace leaves.
    const { rows } = await c1dOwner.query(
      `select (select count(*) from tenants where slug like 'fixture-c1d-%' or id::text like 'de5cc1d0-%')::int as tenants,
              (select count(*) from users where email like '%fixture-c1d.invalid' or id::text like 'de5cc1d0-%')::int as users,
              (select count(*) from marketplaces where slug like 'fixture-c1d-%')::int as marketplaces,
              (select count(*) from chain_assets where code like 'FXC1D%' or id::text like 'de5cc1d0-%')::int as chain_assets,
              (select count(*) from chain_settlements
                where substring(settlement_ref from 1 for 4) = decode('de5cc1d0', 'hex'))::int as settlements,
              (select count(*) from chain_service_status where instance like 'fixture-c1d%')::int as heartbeats`,
    );
    expect(rows, "the C1d tests leave nothing behind").toEqual([
      { tenants: 0, users: 0, marketplaces: 0, chain_assets: 0, settlements: 0, heartbeats: 0 },
    ]);
  } finally {
    await c1dOwner.end();
  }
});

describe("C1d — the platform layer, and the pure halves of the chain layer's guard (everywhere)", () => {
  it("1 · the platform layer plants the venue, Tom's verified standing and the live tranche — and a second run says already there for each", async () => {
    const first = await c1dRun("off");
    expect(first.refused).toBeNull();
    expect(first.report.platform.planted).toEqual(PLATFORM_LABELS);
    expect(first.report.platform.found).toEqual([]);
    expect(first.lines).toContain(`  the platform layer — planted ${PLATFORM_LABELS.length}, already there 0:`);
    for (const label of PLATFORM_LABELS) expect(first.lines).toContain(`    + ${label}`);

    const second = await c1dRun("off");
    expect(second.report.platform.planted).toEqual([]);
    expect(second.report.platform.found).toEqual(PLATFORM_LABELS);
    expect(second.lines).toContain(`  the platform layer — planted 0, already there ${PLATFORM_LABELS.length}:`);
    for (const label of PLATFORM_LABELS) expect(second.lines).toContain(`    already there: ${label}`);
    // THE BASE LAYER'S ROWS — `plant`'s, which the line counts; the platform layer's own are its labels above. Thirty
    // since W4: Nadia K., her seat on B, and each of the three assets' v1 duties policy beside the twenty-five; and
    // thirty-two since R1a — Sam F. and his platform seat.
    expect(second.lines).toContain("  nothing changed: all 32 rows were already there.");

    // A THIRD TIME, the layer's own function inside a transaction that rolls
    // back: still nothing to plant.
    const third = await c1dRolledBack((client) => plantPlatformLayer(client, deskFixture(C1D)));
    expect(third.planted).toEqual([]);

    // THE SUMMARY NAMES THE VENUE, THE STANDING AND THE OFFERING — read back
    // from the database, not recited.
    const held = await c1dRolledBack((client) => readBack(client, deskFixture(C1D)));
    const lines = describeFixture(held).map((line) => line.trimEnd());
    expect(lines.find((line) => line.includes(C1D_TOM))).toContain(
      `a participation on /m/${C1D_ABC_VENUE} — not a seat; a participation on /m/${C1D_VENUE}, verified (GB, professional) — not a seat`,
    );
    expect(lines).toContain("  offerings");
    expect(lines).toContain(
      `    ${TRANCHE} on /m/${C1D_VENUE} (Halford Demo) — Walkthrough Ordinaries, 1000 of 5000 at 150 GBP minor units each, live, ruleset ${VERSION}`,
    );
  });

  it("2 · Tom's ABC participation survives, and his two venues read oldest first — the newer venue planted with the lower id", async () => {
    // THE LAYER, FOUND OR PLANTED BY THIS TEST ITSELF — not left to test 1: run
    // alone (`-t`, as every mutation runs it), a test that leaned on another's
    // planting failed for the empty namespace, not for the property.
    await c1dRun("off");
    // THE DECOY IS PLANTED TO WIN (rule 16): by id, Halford Demo's venue comes
    // first; only an oldest-first read gives ABC Fintech · Halford Demo.
    const byId = await c1dOwner.query(`select slug from marketplaces where slug = any($1) order by id`, [
      [C1D_ABC_VENUE, C1D_VENUE],
    ]);
    expect(byId.rows.map((row) => row.slug)).toEqual([C1D_VENUE, C1D_ABC_VENUE]);

    const tom = await c1dPersonId(C1D_TOM);
    const abc = await c1dOwner.query(
      `select p.id, p.verified_at from participations p join marketplaces m on m.id = p.marketplace_id
        where p.user_id = $1 and m.slug = $2`,
      [tom, C1D_ABC_VENUE],
    );
    // C1a's row, as C1a planted it: joined at ABC, never verified there (KYC is per operator).
    expect(abc.rows).toEqual([{ id: c1dId("0008", "01"), verified_at: null }]);

    const standing = await listStanding(tom);
    expect(standing.venues.map((venue) => [venue.name, venue.slug])).toEqual([
      ["ABC Fintech", C1D_ABC_VENUE],
      ["Halford Demo", C1D_VENUE],
    ]);
    // A venue is not a seat: his one operator is still the one he audits at.
    expect(standing.operators.map((operator) => operator.slug)).toEqual([C1D_OPERATOR]);
  });

  it("2b · W3 — the platform layer's seat invitation (Ade O. → Priya, auditor on C, in date from the planting) and revoked seat (Tom's, with its reason); a second run plants neither again and refreshes the invitation's clock (decoy j)", async () => {
    // THE LAYER, FOUND OR PLANTED BY THIS TEST ITSELF (test 2's lesson: `-t` runs it alone).
    await c1dRun("off");
    const DAY = 24 * 3_600_000;
    const invitations = async () =>
      (
        await c1dOwner.query(
          `select i.role, i.state, i.email, i.expires_at, u.email as invited_by
             from seat_invitations i join users u on u.id = i.invited_by where i.asset_id = $1`,
          [C1D_ASSET.C],
        )
      ).rows;
    const [invited, ...more] = await invitations();
    expect(more).toEqual([]);
    expect(invited).toMatchObject({ role: "auditor", state: "pending", email: C1D_PRIYA, invited_by: C1D_ADE });
    // IN DATE FROM THE PLANTING, never from the fixture's fixed clock (ruling 17): T0 is weeks behind.
    expect(invited.expires_at.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
    const revoked = (
      await c1dOwner.query(
        `select s.role, s.note, p.email as person, r.email as revoked_by
           from seats s join users p on p.id = s.user_id join users r on r.id = s.revoked_by
          where s.asset_id = $1 and s.revoked_at is not null`,
        [C1D_ASSET.C],
      )
    ).rows;
    expect(revoked).toEqual([{ role: "auditor", note: "engagement ended", person: C1D_TOM, revoked_by: C1D_ADE }]);

    // THE OWNER'S INBOX LISTS IT — the rows the strip and the Inbox show, read the way the app reads them.
    const ade = await c1dPersonId(C1D_ADE);
    const inbox = await inboxFor(await resolveDesk(ade, C1D_ABC_OPERATOR), ade);
    expect(inbox.invitations?.map((row) => [row.email, row.role, row.assetName])).toEqual([[C1D_PRIYA, "auditor", "Cinecity Fund units"]]);

    // A SECOND RUN: nothing planted again; the one invitation's clock refreshed from the run.
    await c1dOwner.query(`update seat_invitations set expires_at = now() + interval '1 day' where asset_id = $1`, [C1D_ASSET.C]);
    const second = await c1dRun("off");
    expect(second.report.platform.planted).toEqual([]);
    const after = await invitations();
    expect(after).toHaveLength(1);
    expect(after[0].expires_at.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
  });

  it("3 · the live tranche is A's, on Halford Demo's venue, seen by Tom through the invest page's own reads — by no stranger — and click 8's order is accepted", async () => {
    // THE LAYER, FOUND OR PLANTED BY THIS TEST ITSELF — not left to test 1: run
    // alone (`-t`, as every mutation runs it), a test that leaned on another's
    // planting failed for the empty namespace, not for the property.
    await c1dRun("off");
    const tom = await c1dPersonId(C1D_TOM);
    // WHAT THE INVEST PAGE ASKS FIRST: the standing, read as the page reads it.
    const standing = await readParticipantStanding(tom, C1D_VENUE);
    expect(standing).toMatchObject({ caseStatus: "approved", investorCategory: "professional", jurisdiction: "GB" });
    expect(standing.verifiedAt).toEqual(new Date(C1D_T0 + 44 * 60_000));

    // AND THEN WHAT IT SHOWS: the eligible offerings, through the policy and `evaluate`.
    const offers = await listEligibleOfferings(tom, C1D_VENUE);
    expect(offers).toEqual([
      {
        id: c1dId("000d", "01"),
        name: TRANCHE,
        assetName: "Walkthrough Ordinaries",
        pricePerTokenMinor: 150n,
        currency: "GBP",
        tokensOffered: 1000n,
        rulesetVersion: VERSION,
      },
    ]);

    // THE STRANGER joined the venue and was never verified: the policy shows
    // nothing. Planted here — the fixture plants no stranger.
    await c1dOwner.query(`insert into users (id, email) values ($1, $2)`, [c1dId("00ff", "01"), C1D_STRANGER]);
    const venueId = (await c1dOwner.query(`select id, tenant_id from marketplaces where slug = $1`, [C1D_VENUE])).rows[0];
    await c1dOwner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, status, invited_by, redeemed_at, redeemed_by)
       values ($1, $2, $3, $4, 'fixture-c1d-stranger', now() + interval '7 days', 'redeemed', $5, now(), $5)`,
      [c1dId("00ff", "02"), venueId.tenant_id, venueId.id, C1D_STRANGER, c1dId("00ff", "01")],
    );
    await c1dOwner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id) values ($1, $2, $3, $4, $5)`,
      [c1dId("00ff", "03"), venueId.tenant_id, venueId.id, c1dId("00ff", "01"), c1dId("00ff", "02")],
    );
    expect(await listEligibleOfferings(c1dId("00ff", "01"), C1D_VENUE)).toEqual([]);
    // Priya holds seats at Halford and no participation anywhere: nothing either.
    expect(await listEligibleOfferings(await c1dPersonId(C1D_PRIYA), C1D_VENUE)).toEqual([]);
    // And Tom at ABC, where he is not verified: nothing.
    expect(await listEligibleOfferings(tom, C1D_ABC_VENUE)).toEqual([]);

    // CLICK 8, short of the chain: 100 units at £1.50 is inside the ruleset's
    // band, so the order the founder will place is accepted, not refused.
    const placed = await submitOrder({
      userId: tom,
      marketplaceSlug: C1D_VENUE,
      offeringId: offers[0].id,
      tokens: "100",
      clientRef: "c1d-test-click-8",
    });
    expect(placed.status).toBe("accepted");
  });

  it("4 · without FIXTURE_CHAIN the chain layer is not planted, and the line says so — a value in a file cannot ask for it", async () => {
    expect(chainMode(undefined)).toBe("off");
    expect(chainMode("")).toBe("off");
    expect(chainMode("1")).toBe("plant");
    expect(chainMode("sweep")).toBe("sweep");
    expect(chainMode("yes")).toBeNull();
    expect(chainMode("true")).toBeNull();

    const run = await c1dRun("off");
    expect(run.lines).toContain("  chain layer not planted: FIXTURE_CHAIN is not set");
    const { rows } = await c1dOwner.query(`select count(*)::int as n from chain_assets where asset_id = $1`, [
      C1D_ASSET.B,
    ]);
    expect(rows[0].n).toBe(0);

    // THE SCRIPT, dry: the line is printed there too; a value that is not a
    // mode is refused; and a `.env` naming FIXTURE_CHAIN=1 asks for nothing.
    const dir = mkdtempSync(path.join(tmpdir(), "fixture-desk-c1d-"));
    try {
      writeFileSync(path.join(dir, ".env"), `MIGRATION_DATABASE_URL=${LOCAL}\nFIXTURE_CHAIN=1\n`);
      const dry = spawnSync(process.execPath, [SCRIPT, "--dry-run"], {
        cwd: dir,
        env: { PATH: process.env.PATH ?? "", FIXTURE_DATABASE: "fiamora_dev" },
        encoding: "utf8",
      });
      expect(dry.status).toBe(0);
      expect(dry.stdout).toContain("chain layer not planted: FIXTURE_CHAIN is not set");

      const bad = spawnSync(process.execPath, [SCRIPT, "--dry-run"], {
        cwd: dir,
        env: { PATH: process.env.PATH ?? "", FIXTURE_DATABASE: "fiamora_dev", FIXTURE_CHAIN: "yes" },
        encoding: "utf8",
      });
      expect(bad.status).toBe(1);
      expect(bad.stderr).toContain("✗ FIXTURE REFUSED: FIXTURE_CHAIN=yes is not a mode");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("5 · the fifth refusal — a heartbeat nine minutes old refuses, eleven does not, and the sentence names the heartbeat and why", () => {
    const at = (seconds, mode = "plant") =>
      chainRefusal({ mode, heartbeatAgeSeconds: seconds, instance: "chain-gateway", database: "fiamora" });
    const refused = at(540);
    expect(refused).toMatch(/^FIXTURE_CHAIN=1 is refused on fiamora: chain_service_status shows a heartbeat 9 min 0 s old from chain-gateway/);
    expect(refused).toContain("seat catalogue reads every chain_assets.on_chain_asset_id");
    expect(refused).toContain("bounds its search by the largest");
    expect(refused).toContain("nothing was written");
    // ONE SENTENCE: no full stop before its end.
    expect(refused.slice(0, -1)).not.toMatch(/\.\s/);

    expect(at(660)).toBeNull();
    expect(at(599)).not.toBeNull();
    expect(at(600)).toBeNull();
    // A heartbeat dated ahead of the database's clock is fresh, not absent.
    expect(at(-5)).not.toBeNull();
    // No gateway has ever reported, or only the epoch's "never beaten": no watcher.
    expect(at(null)).toBeNull();
    expect(at(1_790_000_000)).toBeNull();
    // Off is never refused; a sweep is, in its own words.
    expect(at(540, "off")).toBeNull();
    expect(at(540, "sweep")).toMatch(/^FIXTURE_CHAIN=sweep is refused on fiamora/);
  });

  it("5 · the fifth refusal asks whether a gateway USES this database — on-chain assets the fixture did not plant refuse the plant, never the sweep, and a live heartbeat still answers first", () => {
    // THE FOUNDER'S CLICK 2 (2 Oct, 19:24): no gateway was running, so the
    // heartbeat let the layer onto a database a gateway writes to whenever it
    // runs. The table answers the question the heartbeat could not: an
    // on-chain asset the fixture did not plant was written by a gateway.
    const asked = (foreignOnChainIds, mode = "plant", heartbeatAgeSeconds = null) =>
      chainRefusal({ mode, heartbeatAgeSeconds, instance: "chain-gateway", database: "fiamora", foreignOnChainIds });
    const used = asked([39n, 36n, 38n]);
    expect(used).toMatch(/^FIXTURE_CHAIN=1 is refused on fiamora: /);
    // The ids named, in order — the founder's own three.
    expect(used).toContain("#36, #38, #39");
    expect(used).toContain("a gateway has written here and will read here again");
    expect(used).toContain("the fixture's chain rows are not rows this database may hold");
    expect(used).toContain("nothing was written");
    // One sentence.
    expect(used.slice(0, -1)).not.toMatch(/\.\s/);
    // As pg hands int8 back — strings — the same answer.
    expect(asked(["36", "38", "39"])).toBe(used);
    // No foreign asset, or none read: no refusal of this kind.
    expect(asked([])).toBeNull();
    expect(asked(null)).toBeNull();
    // THE SWEEP IS NEVER REFUSED BY THEM: a database that received the layer
    // before this guard existed can always be cleaned.
    expect(asked([36n, 38n, 39n], "sweep")).toBeNull();
    expect(asked([36n], "off")).toBeNull();
    // BOTH APPLY: the heartbeat's sentence answers first, for the plant and the sweep alike.
    expect(asked([36n, 38n, 39n], "plant", 120)).toMatch(
      /^FIXTURE_CHAIN=1 is refused on fiamora: chain_service_status shows a heartbeat 2 min 0 s old from chain-gateway/,
    );
    expect(asked([36n, 38n, 39n], "sweep", 120)).toMatch(
      /^FIXTURE_CHAIN=sweep is refused on fiamora: chain_service_status shows a heartbeat 2 min 0 s old from chain-gateway/,
    );
  });

  it("6 · the fixture's on-chain id — below the largest already in the table and unused, read not typed; 1 on an empty table", () => {
    expect(chooseOnChainId([])).toBe(1n);
    // The founder's three, as his database holds them.
    expect(chooseOnChainId([36n, 38n, 39n])).toBe(1n);
    // pg hands an int8 back as a string; the choice takes what it is given.
    expect(chooseOnChainId(["1", "2", "9"])).toBe(3n);
    expect(chooseOnChainId([2])).toBe(1n);
    expect(chooseOnChainId([1n, 4_000_000_000n])).toBe(2n);
    // Nothing free below the largest: refused, never raised past it.
    expect(() => chooseOnChainId([1n])).toThrow(/no on-chain id below the largest \(1\) is free/);
    expect(() => chooseOnChainId([1n, 2n, 3n])).toThrow(/no on-chain id below the largest \(3\) is free/);
  });
});

describe.runIf(UNDER_GATE)("C1d — the chain layer, on the gate's database only (never on a watched or lived-in one)", () => {
  /** The C1d namespace's state across every table the layers touch — what "nothing written" compares. */
  async function c1dCounts() {
    const tenants = (
      await c1dOwner.query(`select id from tenants where slug like 'fixture-c1d-%' or id::text like 'de5cc1d0-%'`)
    ).rows.map((row) => row.id);
    const counts = {};
    for (const table of [
      "chain_assets",
      "chain_asset_seats",
      "chain_issuer_accounts",
      "chain_investor_accounts",
      "chain_settlements",
      "chain_settlement_legs",
      "chain_jobs",
      "chain_evidence",
      // DESK CHORE 9: B's register.
      "chain_holdings_events",
      "offerings",
      "orders",
      "verdicts",
      "events",
      "kyc_cases",
      "participations",
      "invitations",
      "rulesets",
      "marketplaces",
    ]) {
      counts[table] = (
        await c1dOwner.query(`select count(*)::int as n from ${table} where tenant_id = any($1::uuid[])`, [tenants])
      ).rows[0].n;
    }
    counts.users = (
      await c1dOwner.query(`select count(*)::int as n from users where email like '%fixture-c1d.invalid'`)
    ).rows[0].n;
    return counts;
  }

  /** A heartbeat `minutes` old from this file's own instance — what a running gateway writes. */
  async function heartbeat(minutes) {
    await c1dOwner.query(
      `insert into chain_service_status (instance, heartbeat_at) values ($1, now() - make_interval(mins => $2))
       on conflict (instance) do update set heartbeat_at = excluded.heartbeat_at, updated_at = now()`,
      [C1D_HEARTBEAT, minutes],
    );
  }
  const noHeartbeat = () => c1dOwner.query(`delete from chain_service_status where instance = $1`, [C1D_HEARTBEAT]);

  /**
   * THE SET-UP, ONCE, AND AWAITED BY EACH TEST rather than run in a hook — C1a's
   * lesson (`seats.test.ts`): a set-up that fails in `beforeAll` reports every
   * test beneath it as SKIPPED, and under the gate a skipped test is a failed
   * test (rule 28). Awaited here, a failure is each test's own, by name.
   */
  let ready;
  const setUp = () => (ready ??= prepare());

  async function prepare() {
    // R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME: the chain layer
    // is planted only on the database the gate was told it may touch.
    const named = verdict(
      process.env.CHAIN_GATE_DATABASE,
      process.env.MIGRATION_DATABASE_URL,
      "the test's environment",
      true,
    );
    if (!named.ok) throw new Error(named.reason);

    // The desk and the platform layer, found or planted, with no chain layer —
    // and no decoy: tests 7–9 run on a table that holds nothing foreign.
    await c1dRun("off");
  }

  afterAll(async () => {
    await noHeartbeat();
  });

  it("5 · on a database whose heartbeat is nine minutes old the layer is refused and nothing is written; at eleven it is planted", async () => {
    await setUp();
    try {
      await heartbeat(9);
      const before = await c1dCounts();
      const refused = await c1dRun("plant");
      expect(refused.refused).toMatch(
        new RegExp(`^FIXTURE_CHAIN=1 is refused on ${c1dDatabase()}: chain_service_status shows a heartbeat 9 min \\d+ s old from ${C1D_HEARTBEAT}`),
      );
      expect(await c1dCounts(), "nothing was written — not the chain layer, not the platform layer").toEqual(before);

      await heartbeat(11);
      const planted = await c1dRun("plant");
      expect(planted.refused).toBeNull();
      const { rows } = await c1dOwner.query(`select code, burst_state from chain_assets where asset_id = $1`, [C1D_ASSET.B]);
      expect(rows).toEqual([{ code: C1D.chainCode, burst_state: "complete" }]);
    } finally {
      await noHeartbeat();
    }
  });

  it("6 · on a database that already holds on-chain assets the fixture did not plant, the plant is refused naming them — nothing written, no BEGIN — and the sweep is not refused by them", async () => {
    await setUp();
    // The layer's own row first, so the refusal can be shown NOT to count it.
    await c1dRun("plant");
    const own = (await c1dOwner.query(`select on_chain_asset_id::text as id from chain_assets where asset_id = $1`, [C1D_ASSET.B]))
      .rows[0].id;

    // THE DECOYS — a gateway's rows in all but name, planted here and removed
    // at the end: the smallest free id on C, a large one on A, both read from
    // the table as the fixture reads it.
    const taken = new Set(
      (await c1dOwner.query(`select on_chain_asset_id::text as id from chain_assets where on_chain_asset_id is not null`))
        .rows.map((row) => row.id),
    );
    let small = 1n;
    while (taken.has(small.toString())) small += 1n;
    let large = 4_000_000_000n;
    while (taken.has(large.toString())) large += 1n;
    const tenantOf = async (assetId) =>
      (await c1dOwner.query(`select tenant_id from assets where id = $1`, [assetId])).rows[0].tenant_id;

    const client = await c1dOwner.connect();
    const sent = [];
    const recording = {
      query: (text, values) => {
        sent.push(typeof text === "string" ? text : text.text);
        return client.query(text, values);
      },
    };
    try {
      for (const [assetId, code, onChainId] of [
        [C1D_ASSET.A, "FXC1DDECA", large],
        [C1D_ASSET.C, "FXC1DDECC", small],
      ]) {
        await c1dOwner.query(
          `insert into chain_assets (tenant_id, asset_id, on_chain_asset_id, code, supply, burst_state)
           values ($1, $2, $3, $4, 10, 'minting')`,
          [await tenantOf(assetId), assetId, onChainId.toString(), code],
        );
      }
      const before = await c1dCounts();

      const result = await runFixture(recording, deskFixture(C1D), { chain: "plant", database: c1dDatabase() });
      expect(result.refused).toMatch(new RegExp(`^FIXTURE_CHAIN=1 is refused on ${c1dDatabase()}: `));
      expect(result.refused).toContain(`#${small}, #${large}`);
      expect(result.refused).toContain("a gateway has written here and will read here again");
      // The layer's own row is not a foreign row.
      expect(result.refused).not.toMatch(new RegExp(`#${own}\\b`));
      expect(sent.filter((text) => /^\s*begin\b/i.test(text)), "no BEGIN before the refusal").toEqual([]);
      expect(sent.filter((text) => /^\s*(insert|update|delete)\b/i.test(text))).toEqual([]);
      expect(await c1dCounts(), "nothing was written — not the chain layer, not the platform layer").toEqual(before);

      // THE SWEEP, with the decoys still there: not refused by them.
      const swept = await c1dRun("sweep");
      expect(swept.refused).toBeNull();
    } finally {
      client.release();
      await c1dOwner.query(`delete from chain_assets where code = any($1::text[])`, [["FXC1DDECA", "FXC1DDECC"]]);
    }
  });

  it("7 · the four settlements — pending·platform, settled·platform, rejected·external, reverted·external — with their orders, verdicts, legs, jobs and evidence, from the fixture's clock; and of events, only W2's five (§7), from the same clock; and B's burst as evidence, its four steps (desk chore 7)", async () => {
    await setUp();
    const eventsBefore = (await c1dCounts()).events;
    await c1dRun("plant");
    const halford = (await c1dOwner.query(`select id from tenants where slug = $1`, [C1D_OPERATOR])).rows[0].id;
    const tom = await c1dPersonId(C1D_TOM);

    const [asset] = (
      await c1dOwner.query(
        `select id, code, decimals, supply::text, chain_total_supply::text as chain_total, max_seats, burst_state
           from chain_assets where asset_id = $1`,
        [C1D_ASSET.B],
      )
    ).rows;
    expect(asset).toMatchObject({ code: C1D.chainCode, decimals: 0, supply: "1000", chain_total: "1000", max_seats: 2, burst_state: "complete" });

    // THE SEAT THE TOKENISE JOB WOULD HAVE WRITTEN: one platform key, at
    // index 0, holding the mediator AND the auditor role.
    const seats = (
      await c1dOwner.query(
        `select seat_index, is_mediator, is_auditor, octet_length(encryption_key) as width from chain_asset_seats where chain_asset_id = $1`,
        [asset.id],
      )
    ).rows;
    expect(seats).toEqual([{ seat_index: 0, is_mediator: true, is_auditor: true, width: 32 }]);

    const accounts = await c1dOwner.query(
      `select (select count(*) from chain_issuer_accounts i join legal_entities e on e.id = i.legal_entity_id
                where e.registration_ref = 'DESK0002' and i.tenant_id = $1)::int as issuer,
              (select count(*) from chain_investor_accounts a join participations p on p.id = a.participation_id
                join marketplaces m on m.id = p.marketplace_id where p.user_id = $2 and m.slug = $3)::int as investor`,
      [halford, tom, C1D_VENUE],
    );
    expect(accounts.rows).toEqual([{ issuer: 1, investor: 1 }]);

    // THE DRAFT TRANCHE ON B, which exists only in this layer — and, since W1
    // (commit 7, declared), the live offering at required beside it (test 10);
    // and since chain chore 4, the live one at not required (test 10b).
    const tranche = (
      await c1dOwner.query(`select id, status, ruleset_version from offerings where asset_id = $1 order by created_at`, [C1D_ASSET.B])
    ).rows;
    expect(tranche).toEqual([
      { id: c1dId("0013", "01"), status: "draft", ruleset_version: VERSION },
      { id: c1dId("0019", "01"), status: "live", ruleset_version: VERSION },
      { id: c1dId("0019", "02"), status: "live", ruleset_version: VERSION },
    ]);

    const settlements = (
      await c1dOwner.query(
        `select s.id, s.origin, s.domain_state, s.ingest_disposition, s.verdict_allowed,
                octet_length(s.settlement_ref) as ref_width, encode(substring(s.settlement_ref from 1 for 4), 'hex') as ref_head,
                o.status as order_status, o.participation_id = p.id as toms_order, v.action as verdict_action
           from chain_settlements s
           left join orders o on o.id = s.order_id
           left join participations p on p.user_id = $2 and p.id = o.participation_id
           left join verdicts v on v.id = s.verdict_id
          where s.chain_asset_id = $1 and s.id = any($3::uuid[])
          order by s.created_at`,
        // C1D's FOUR — W1's four cases on B are test 10's (W1 commit 7, declared).
        [asset.id, tom, ["01", "02", "03", "04"].map((n) => c1dId("0015", n))],
      )
    ).rows;
    expect(settlements.map((s) => [s.origin, s.domain_state, s.ingest_disposition, s.verdict_action, s.verdict_allowed])).toEqual([
      ["platform", "pending", null, null, null],
      ["platform", "settled", null, "SETTLE", true],
      ["external", "rejected", "recorded", "REFUSE_SETTLEMENT", false],
      ["external", "reverted", "cleared", "REFUSE_SETTLEMENT", false],
    ]);
    for (const s of settlements) {
      expect(s.ref_width).toBe(32);
      // THE FIXTURE'S NAMESPACE, which no chain will ever emit.
      expect(s.ref_head).toBe(C1D.idPrefix);
    }
    expect(settlements.slice(0, 2).map((s) => [s.order_status, s.toms_order])).toEqual([
      ["accepted", true],
      ["accepted", true],
    ]);
    const ids = settlements.map((s) => s.id);

    const legs = (
      await c1dOwner.query(
        `select settlement_id, sender_status, receiver_status, mediator_status, sender_reverted_at is not null as reverted
           from chain_settlement_legs where settlement_id = any($1::uuid[])`,
        [ids],
      )
    ).rows;
    const legOf = (id) =>
      legs
        .filter((leg) => leg.settlement_id === id)
        .map((leg) => ({
          sender_status: leg.sender_status,
          receiver_status: leg.receiver_status,
          mediator_status: leg.mediator_status,
          reverted: leg.reverted,
        }));
    expect(legOf(ids[0])).toEqual([{ sender_status: "affirmed", receiver_status: "pending", mediator_status: "pending", reverted: false }]);
    expect(legOf(ids[1])).toEqual([{ sender_status: "affirmed", receiver_status: "affirmed", mediator_status: "affirmed", reverted: false }]);
    expect(legOf(ids[2])).toEqual([{ sender_status: "affirmed", receiver_status: "pending", mediator_status: "rejected", reverted: false }]);
    expect(legOf(ids[3])).toEqual([{ sender_status: "pending", receiver_status: "pending", mediator_status: "rejected", reverted: true }]);

    const jobs = (
      await c1dOwner.query(
        `select settlement_id, kind, state, attempts, last_error from chain_jobs where settlement_id = any($1::uuid[]) order by created_at, kind`,
        [ids],
      )
    ).rows;
    const jobsOf = (id) => jobs.filter((job) => job.settlement_id === id).map((job) => `${job.kind} ${job.state}`);
    expect(jobsOf(ids[0])).toEqual(["settle done"]);
    expect(jobsOf(ids[1])).toEqual(["settle done", "mediate done"]);
    expect(jobsOf(ids[2])).toEqual(["ingest done", "mediate done", "revert failed"]);
    expect(jobsOf(ids[3])).toEqual(["ingest done", "mediate done", "revert done"]);
    // THE OPEN EXCEPTION OF §11's AUDITOR JOURNEY.
    expect(jobs.find((job) => job.settlement_id === ids[2] && job.kind === "revert")).toMatchObject({
      attempts: 3,
      last_error: "no recorded mediator seat",
    });

    const evidence = (
      await c1dOwner.query(
        `select settlement_id, step, events from chain_evidence where settlement_id = any($1::uuid[]) order by block_number`,
        [ids],
      )
    ).rows;
    const stepsOf = (id) => evidence.filter((row) => row.settlement_id === id).map((row) => row.step);
    expect(stepsOf(ids[0])).toEqual(["create_settlement"]);
    expect(stepsOf(ids[1])).toEqual(["create_settlement", "mediator_affirmation"]);
    expect(stepsOf(ids[2])).toEqual(["mediator_affirmation"]);
    expect(stepsOf(ids[3])).toEqual(["mediator_affirmation", "sender_revert_affirmation"]);
    // SettlementCreated, then the execution the chain reports as a status update.
    expect(evidence.find((row) => row.settlement_id === ids[1] && row.step === "create_settlement").events).toContain(
      "ConfidentialAssets(SettlementCreated",
    );
    expect(evidence.find((row) => row.settlement_id === ids[1] && row.step === "mediator_affirmation").events).toContain(
      "ConfidentialAssets(SettlementStatusUpdated, ConfidentialAssets(MediatorAffirmed",
    );

    // THE BURST, AS EVIDENCE (desk chore 7; addendum 1, A1 (i)): the four
    // extrinsics the tokenise job submits, in the order it submits them, each
    // recorded as the gateway records one — anchored to B's chain row and to
    // no settlement, its block bytes in the fixture's namespace and its
    // extrinsic the same bytes, as the settlements' are, and its clock between
    // the row's creation and its completion.
    const burst = (
      await c1dOwner.query(
        `select e.step, e.block_number::text as block, e.settlement_id, e.events,
                octet_length(e.block_hash) as width, encode(substring(e.block_hash from 1 for 4), 'hex') as head,
                e.extrinsic_hash = e.block_hash as extrinsic_is_block,
                e.observed_at > a.created_at and e.observed_at <= a.completed_at as within
           from chain_evidence e join chain_assets a on a.id = e.chain_asset_id
          where e.chain_asset_id = $1
          order by e.block_number`,
        [asset.id],
      )
    ).rows;
    expect(burst.map((row) => row.step)).toEqual(["register_accounts", "create_asset", "register_account_assets", "mint_asset"]);
    // BELOW THE SETTLEMENTS' FIRST BLOCK (1001): the burst came before anything on B could settle.
    expect(burst.map((row) => row.block)).toEqual(["997", "998", "999", "1000"]);
    // The pallet's event in each, where the gateway's line carries it — between the fee's withdrawal and its deposit.
    expect(burst.map((row) => row.events.split(", ")[1])).toEqual([
      "ConfidentialAssets(AccountRegistered",
      "ConfidentialAssets(AssetCreated",
      "ConfidentialAssets(AccountAssetRegistered",
      "ConfidentialAssets(AssetMinted",
    ]);
    for (const row of burst) {
      expect(row).toMatchObject({ settlement_id: null, width: 32, head: C1D.idPrefix, extrinsic_is_block: true, within: true });
    }

    // EVERY CLOCK FROM T0 — nothing in the layer took `now()`.
    const late = await c1dOwner.query(
      `select count(*)::int as n from (
         select created_at from chain_assets where id = $1
         union all select created_at from chain_asset_seats where chain_asset_id = $1
         union all select observed_at from chain_asset_seats where chain_asset_id = $1
         union all select created_at from chain_settlements where chain_asset_id = $1
         union all select created_at from chain_settlement_legs where settlement_id = any($2::uuid[])
         union all select created_at from chain_jobs where settlement_id = any($2::uuid[])
         union all select created_at from chain_evidence where settlement_id = any($2::uuid[])
         union all select observed_at from chain_evidence where settlement_id = any($2::uuid[])
         union all select created_at from chain_evidence where chain_asset_id = $1
         union all select observed_at from chain_evidence where chain_asset_id = $1
         union all select created_at from offerings where asset_id = $3
         union all select o.created_at from orders o join offerings f on f.id = o.offering_id where f.asset_id = $3
       ) as clocks where created_at >= $4::timestamptz`,
      [asset.id, ids, C1D_ASSET.B, new Date(C1D_T0 + 24 * 3_600_000).toISOString()],
    );
    expect(late.rows[0].n, "every row of the layer is dated from the fixture's clock").toBe(0);

    // THE EVENTS: C1d's rows write none — the fixture is not history — and W2's
    // (§7, commit 9, declared) the five the app would have written for the
    // layer: the pin's, the refused decision's, the returned order's, Priya's
    // row's and her attestation's (test 11 names them by reference). Each the
    // layer's own id, each from the fixture's clock; and no other.
    const w2Events = (
      await c1dOwner.query(`select created_at from events where id = any($1::uuid[])`, [["01", "02", "03", "04", "05"].map((n) => c1dId("0024", n))])
    ).rows;
    expect(w2Events).toHaveLength(5);
    expect(w2Events.every((e) => e.created_at.getTime() < C1D_T0 + 24 * 3_600_000), "every event dated from the fixture's clock").toBe(true);
    expect((await c1dCounts()).events - eventsBefore, "and no other").toBe(5);

    // AND A SECOND RUN, the layer's own function in a transaction that rolls back: already there.
    const again = await c1dRolledBack((client) => plantChainLayer(client, deskFixture(C1D)));
    expect(again.planted).toEqual([]);
    expect(again.found.length).toBeGreaterThan(0);
    // AND A SECOND RUN THROUGH THE GUARD (the addendum, commit 6): the layer's
    // own row is not a foreign one, so the run is not refused and finds it all.
    const second = await c1dRun("plant");
    expect(second.refused, "a second run of the layer is refused by its own row").toBeNull();
    expect(second.report.chain.planted).toEqual([]);
  });

  it("7b · C3 — the layer's B through the audit, as Priya its auditor reads it: settled 300 (C3's 200, W1's affirmed 100) · in positions 300, Tom alone (desk chore 9's register), seven evidence steps missing — two of them the floor's (W3) — one side's revert not completed, and the one event the fixture leaves out on purpose (W2's fifth kind) — nine exceptions, every one open but the revert, which Priya explained (addendum 1's numbers, addendum 2's fifth step, W1's four cases, which owe none, W2's §7, W3's floor and desk chore 9's register)", async () => {
    await setUp();
    await c1dRun("plant");
    const desk = await resolveDesk(await c1dPersonId(C1D_PRIYA), C1D_OPERATOR);
    // THE CURSOR, HELD (the harness): one global row, written and put back.
    const held = await holdCursor({ interpreter: { block: 2000n, at: new Date() } });
    try {
      const audit = await readAudit(desk, C1D_ASSET.B);
      expect(audit.tokenised).toBe(true);
      // DESK CHORE 9 (the order §0.8; addendum 1, D): THE REGISTER PLANTED HONESTLY — the two settlements that
      // delivered, 200 and W1's affirmed 100, both to Tom — so the four agree, and the supply's exception is gone.
      // W1 (commit 7, declared): its affirmed 100 is settled too, and covered —
      // by a person's decision, named for what it was.
      expect(audit.supply).toEqual({
        declared: 1000n, chainReported: 1000n, settled: 300n, inPositions: 300n, agree: true, disagreements: [],
      });
      expect(audit.capTable).toMatchObject({
        kind: "read", block: 2000n, basis: "cursor", inPositions: 300n, unissued: 700n,
        holders: [{ party: { kind: "investor", name: "Tom R." }, tokens: 300n }],
      });
      expect(audit.coverage).toMatchObject({
        settled: 2,
        covered: 2,
        rows: [
          { tokens: 200n, kind: "settlement-time", covered: true },
          { tokens: 100n, kind: "person", covered: true, decidedBy: "Priya S.", offering: "Riverside Loan Notes — Series 2" },
        ],
      });
      // BY SIDE (addendum 2, ruling 3): Tom's account is ours, so his sender side owes the revert — its own job, `:sender`.
      expect(audit.refusals.map((r) => [r.tokens, r.revert, r.sides.map((x) => [x.side, x.revert, x.job?.lastError ?? null])])).toEqual([
        [50n, "not-completed", [["sender", "not-completed", "no recorded mediator seat"]]],
        [30n, "completed", [["sender", "completed", null]]],
        // W1's REFUSAL: both sides ours and affirmed, both reverted (I-7).
        [60n, "completed", [["sender", "completed", null], ["receiver", "completed", null]]],
      ]);
      // A REVERTED SIDE WAS AN AFFIRMED ONE (addendum 2, ruling 6): the reverted external expects Tom's affirmation too.
      // W1's four cases carry every step they imply: 18 of 18.
      // W3's FLOOR (R-24): the settled 200 — its legs still affirmed — expects its claim and its counter: 29 → 31.
      // CHAIN CHORE 4's TWO CLEARED CASES carry every step they imply and owe none — `cleared` two (the receiver's
      // affirmation not yet in), `cleared-engine` three: 31 → 36, 24 → 29.
      expect(audit.evidence).toMatchObject({ settlements: 10, expected: 36, present: 29 });
      const [pending, settled, rejected, reverted] = ["01", "02", "03", "04"].map((n) => c1dId("0015", n));
      expect(
        audit.exceptions.map((x) => [
          x.kind,
          x.settlementId,
          x.detail.kind === "evidence" ? x.detail.step : x.detail.kind === "supply" ? x.detail.disagreement : null,
        ]),
      ).toEqual([
        // W2's FIFTH KIND (R-22) FINDS WHAT W1 NOTICED — and W2 commit 9 writes it (§7), all but the
        // affirmed case's `SettlementDecided`, LEFT OUT ON PURPOSE: B's one `event` exception.
        ["event", c1dId("001b", "01"), null],
        ["evidence", reverted, "sender_affirmation"],
        ["revert", rejected, null],
        // TOM'S AFFIRMATION OF A STRANGER'S SETTLEMENT WAS THE PLATFORM'S ACT — his account is ours.
        ["evidence", rejected, "sender_affirmation"],
        ["evidence", settled, "sender_affirmation"],
        ["evidence", settled, "receiver_affirmation"],
        // THE FLOOR'S TWO (W3): the chain has not shown them yet.
        ["evidence", settled, "receiver_claim"],
        ["evidence", settled, "sender_update_counter"],
        ["evidence", pending, "sender_affirmation"],
      ]);
      // EVERY ONE OPEN BUT THE STRANGER'S REVERT, WHICH PRIYA EXPLAINED (W2 §7).
      expect(audit.exceptions.map((x) => [x.kind, x.status])).toEqual([
        ["event", "open"],
        ["evidence", "open"],
        ["revert", "explained"],
        ["evidence", "open"],
        ["evidence", "open"],
        ["evidence", "open"],
        ["evidence", "open"],
        ["evidence", "open"],
        ["evidence", "open"],
      ]);
    } finally {
      await held.release();
    }
  });

  it("7c · desk chore 9 — B's register, Tom alone: the two settlements that delivered, a claim's two deltas each at the layer's coordinates, every clock the settlement's settled_at; the stranger holds nothing; every short form its own (R-40 (a)); the issuer's account registered by the burst (R-40 (b))", async () => {
    await setUp();
    await c1dRun("plant");
    const fixture = deskFixture(C1D);
    const tomKey = fixture.chain.investorAccount.accountKey;
    const issuerKey = fixture.chain.issuerAccount.accountKey;
    const rows = (
      await c1dOwner.query(
        `select h.block_number::text as block, h.event_index, h.delta::text as delta, h.settlement_id,
                h.account_public_key = $2 as tom, h.account_public_key = $3 as issuer,
                h.block_time = s.settled_at and h.observed_at = s.settled_at as at_settled
           from chain_holdings_events h join chain_assets a on a.id = h.chain_asset_id
           join chain_settlements s on s.id = h.settlement_id
          where a.asset_id = $1 order by h.block_number, h.event_index, h.delta`,
        [C1D_ASSET.B, tomKey, issuerKey],
      )
    ).rows;
    expect(rows).toEqual([
      { block: "1003", event_index: 2, delta: "-200", settlement_id: c1dId("0015", "02"), tom: false, issuer: true, at_settled: true },
      { block: "1003", event_index: 2, delta: "200", settlement_id: c1dId("0015", "02"), tom: true, issuer: false, at_settled: true },
      { block: "1011", event_index: 1, delta: "-100", settlement_id: c1dId("001b", "01"), tom: false, issuer: true, at_settled: true },
      { block: "1011", event_index: 1, delta: "100", settlement_id: c1dId("001b", "01"), tom: true, issuer: false, at_settled: true },
    ]);
    // A REJECTED SETTLEMENT MOVED NOTHING: the stranger of the rejected·external one holds no row.
    const stranger = await c1dOwner.query(`select count(*)::int as n from chain_holdings_events where account_public_key = $1`, [fixture.chain.stranger]);
    expect(stranger.rows[0].n).toBe(0);

    // R-40 (a): EVERY SHORT FORM ITS OWN — a reference's first four bytes and last three; an order's first eight characters.
    const refs = (await c1dOwner.query(`select encode(settlement_ref, 'hex') as ref from chain_settlements s join chain_assets a on a.id = s.chain_asset_id where a.asset_id = $1`, [C1D_ASSET.B])).rows.map(
      (row) => `0x${row.ref.slice(0, 8)}…${row.ref.slice(-6)}`,
    );
    // TEN SINCE CHAIN CHORE 4: the two cleared cases, `…d00009` and `…d00010`.
    expect(refs).toHaveLength(10);
    expect(new Set(refs).size, `the references' short forms: ${refs.join(", ")}`).toBe(10);
    expect(refs.every((ref) => ref.startsWith(`0x${C1D.idPrefix}…`)), "the namespace's four bytes still lead").toBe(true);
    const orders = [...fixture.chain.settlements.filter((s) => s.order).map((s) => s.order.id), ...fixture.chain.w1.cases.map((c) => c.order.id)];
    expect(new Set(orders.map((id) => id.slice(0, 8))).size, `the orders' short forms: ${orders.map((id) => id.slice(0, 8)).join(", ")}`).toBe(8);
    // …AND THE PARTITIONS HOLD (rule 27): every order opens with its namespace's first six, none with a namespace whole.
    for (const id of orders) {
      expect(id.startsWith(C1D.idPrefix.slice(0, 6)), id).toBe(true);
      expect(["de5cf1a7", "de5c7e57", "de5cc1d0"].includes(id.slice(0, 8)), id).toBe(false);
    }

    // R-40 (b): THE ISSUER'S ACCOUNT REGISTERED BY THE BURST — its clock the burst's `register_accounts`, after B's chain row.
    const registered = await c1dOwner.query(
      `select i.registered_at = e.observed_at as at_burst, i.registered_at >= a.created_at as after_row
         from chain_issuer_accounts i, chain_assets a, chain_evidence e
        where i.account_public_key = $1 and a.asset_id = $2 and e.chain_asset_id = a.id and e.step = 'register_accounts'`,
      [issuerKey, C1D_ASSET.B],
    );
    expect(registered.rows).toEqual([{ at_burst: true, after_row: true }]);
  });

  it("8 · the layer's sweep removes the layer and names what it removed — the platform layer and the people untouched, and a check broader than the delete", async () => {
    await setUp();
    await c1dRun("plant");
    const before = await c1dCounts();
    const client = await c1dOwner.connect();
    let swept;
    try {
      await client.query("begin");
      swept = await sweepChainLayer(client, deskFixture(C1D));
      await client.query("commit");
    } catch (cause) {
      await client.query("rollback").catch(() => {});
      throw cause;
    } finally {
      client.release();
    }
    // C1D's ROWS AND W1's (commit 7, declared): W1's four cases bring 18
    // evidence rows, 8 jobs, 4 legs and settlements, 4 orders, 8 verdicts (four
    // INVEST, two SETTLE, two DECIDE_SETTLEMENT), its offering and the offering's
    // ledger account, 10 ledger legs (four `order.accepted`, one `order.refused`),
    // 4 referrals, 2 decisions and a hold.
    // AND W2's (commit 9, declared, §7): Priya's row and her attestation, and
    // the five events the layer writes — on its settlements', its order's, its
    // offering's and B's streams.
    // AND DESK CHORE 7's (addendum 1, A1 (i)): B's burst, four evidence rows
    // anchored to its chain row — 24 of the settlements' and 4 of the burst's.
    // AND CHAIN CHORE 4's (addendum 1, F): Series 3 and its account, two cleared
    // cases — 2 settlements and legs, 5 evidence rows (two and three), 3 jobs
    // (two settles, the engine's mediate), 2 orders, 2 INVEST verdicts, 2
    // referrals, 4 ledger legs — and NO HAND: the layer plants none, and no
    // person acted here.
    expect(swept.removed).toEqual({
      exceptions: 1,
      attestations: 1,
      decisions: 2,
      holds: 1,
      chain_mediation_hands: 0,
      referrals: 6,
      ledger_entries: 14,
      ledger_accounts: 2,
      chain_evidence: 33,
      // DESK CHORE 9 (the order §0.8): B's register — two claims, two deltas each.
      chain_holdings_events: 4,
      chain_jobs: 20,
      chain_settlement_legs: 10,
      chain_settlements: 10,
      orders: 8,
      verdicts: 15,
      offerings: 3,
      // W2's FIVE, AND NO MORE: no person acted on this namespace's cases (a person's act writes the act's events).
      events: 5,
      chain_investor_accounts: 1,
      chain_issuer_accounts: 1,
      chain_asset_seats: 1,
      chain_assets: 1,
    });
    expect(Object.values(swept.left).every((n) => n === 0), `left: ${JSON.stringify(swept.left)}`).toBe(true);

    const after = await c1dCounts();
    for (const table of ["chain_asset_seats", "chain_issuer_accounts", "chain_investor_accounts", "chain_settlements", "chain_settlement_legs", "chain_evidence", "chain_holdings_events"]) {
      expect(after[table], table).toBe(0);
    }
    // NOT ZERO, BY DIFFERENCE: test 3's real order — click 8's — raised a
    // `provision_investor_account` job for Tom, as every accepted order does.
    // It is not the layer's, and the sweep leaves it.
    expect(after.chain_jobs).toBe(before.chain_jobs - 20);
    // Only B's row goes: the table holds nothing else of this namespace.
    expect(after.chain_assets).toBe(before.chain_assets - 1);
    // The platform layer and the people: exactly as they were.
    for (const table of ["kyc_cases", "participations", "invitations", "rulesets", "marketplaces", "users"]) {
      expect(after[table], table).toBe(before[table]);
    }
    // THE LAYER'S FIVE EVENTS GO WITH IT (W2 §7), and only they.
    expect(after.events).toBe(before.events - 5);
    expect(after.offerings).toBe(before.offerings - 3);
    expect(after.verdicts).toBe(before.verdicts - 15);
    expect(after.orders).toBe(before.orders - 8);

    // And it plants again.
    const again = await c1dRun("plant");
    expect(again.report.chain.planted.length).toBeGreaterThan(0);
  });

  it("9 · the fifth refusal precedes any write — on a watched database no BEGIN is ever sent", async () => {
    await setUp();
    const client = await c1dOwner.connect();
    const sent = [];
    const recording = {
      query: (text, values) => {
        sent.push(typeof text === "string" ? text : text.text);
        return client.query(text, values);
      },
    };
    try {
      await heartbeat(2);
      const result = await runFixture(recording, deskFixture(C1D), { chain: "plant", database: c1dDatabase() });
      expect(result.refused).toMatch(/heartbeat 2 min \d+ s old/);
      expect(sent.length, "the guard asked the database").toBeGreaterThan(0);
      expect(sent.filter((text) => /^\s*begin\b/i.test(text)), "no BEGIN before the refusal").toEqual([]);
      expect(sent.filter((text) => /^\s*(insert|update|delete)\b/i.test(text))).toEqual([]);
    } finally {
      await noHeartbeat();
      client.release();
    }
  });

  it("10 · W1 — B gains a second offering at REQUIRED with its reason, and its cases: decided by Priya (affirmed), refused with both reverts and the reversal, a hold expired, one referred and pending (decoy i)", async () => {
    // THE GATE'S PICTURES SHOW EVERY STATE WITHOUT THE FOUNDER'S ROWS: the
    // desk's cases on B, in the layer, from the fixture's clock — read back
    // from the rows as planted.
    await setUp();
    await c1dRun("plant");
    const priya = await c1dPersonId(C1D_PRIYA);

    const required = (
      await c1dOwner.query(
        `select id, status, ruleset_version, mediator_required, mediator_requirement_reason as reason
           from offerings where asset_id = $1 and mediator_required order by created_at`,
        [C1D_ASSET.B],
      )
    ).rows;
    expect(required.map(({ status, ruleset_version, reason }) => ({ status, ruleset_version, reason }))).toEqual([
      { status: "live", ruleset_version: VERSION, reason: "this offering's regime requires a review of every subscription" },
    ]);

    // ITS CASES, OLDEST FIRST: each with its referral, its linked verdict, its decision.
    const cases = (
      await c1dOwner.query(
        `select s.id, s.order_id, s.domain_state, v.action, v.allowed, r.outcome, d.act, d.user_id = $2 as by_priya
           from chain_settlements s
           join orders o on o.id = s.order_id
           left join verdicts v on v.id = s.verdict_id
           left join referrals r on r.order_id = o.id
           left join decisions d on d.settlement_id = s.id
          where o.offering_id = $1
          order by s.created_at`,
        [required[0].id, priya],
      )
    ).rows;
    expect(cases.map((c) => [c.domain_state, c.outcome, c.action, c.allowed, c.act, c.by_priya])).toEqual([
      ["settled", "referred", "DECIDE_SETTLEMENT", true, "affirm", true],
      ["reverted", "referred", "DECIDE_SETTLEMENT", false, "refuse", true],
      ["pending", "referred", null, null, null, null],
      ["pending", "referred", null, null, null, null],
    ]);
    const [affirmed, refused, expired, waiting] = cases;
    for (const c of cases) {
      const ref = (await c1dOwner.query(`select encode(substring(settlement_ref from 1 for 4), 'hex') as head from chain_settlements where id = $1`, [c.id])).rows[0];
      expect(ref.head, "the fixture's namespace, which no chain will ever emit").toBe(C1D.idPrefix);
    }

    const jobs = (
      await c1dOwner.query(`select settlement_id, kind, domain_ref, state from chain_jobs where settlement_id = any($1::uuid[]) order by created_at, kind`, [
        cases.map((c) => c.id),
      ])
    ).rows;
    const jobsOf = (id) => jobs.filter((job) => job.settlement_id === id).map((job) => `${job.kind} ${job.state}`);
    const verdictOf = async (id) => (await c1dOwner.query(`select verdict_id from chain_settlements where id = $1`, [id])).rows[0].verdict_id;
    expect(jobsOf(affirmed.id)).toEqual(["settle done", "mediate done"]);
    expect(jobs.find((job) => job.settlement_id === affirmed.id && job.kind === "mediate").domain_ref).toBe(`${affirmed.id}:${await verdictOf(affirmed.id)}`);
    expect(jobsOf(refused.id)).toEqual(["settle done", "mediate done", "revert done", "revert done"]);
    expect(jobsOf(expired.id)).toEqual(["settle done"]);
    expect(jobsOf(waiting.id)).toEqual(["settle done"]);

    // THE HOLD, EXPIRED BY THE FIXTURE'S OWN CLOCK — and none on the case still waiting.
    const holds = (
      await c1dOwner.query(`select settlement_id, user_id = $2 as by_priya, expires_at < now() as expired from holds where settlement_id = any($1::uuid[])`, [
        cases.map((c) => c.id),
        priya,
      ])
    ).rows;
    expect(holds).toEqual([{ settlement_id: expired.id, by_priya: true, expired: true }]);

    // THE REFUSAL'S MONEY: the ledger's `order.refused` mirroring `order.accepted`, leg for leg.
    const legsOf = async (reference) =>
      (
        await c1dOwner.query(
          `select a.kind, e.direction, e.amount_minor::text as amount from ledger_entries e join ledger_accounts a on a.id = e.account_id
            where e.reference in ($1 || '#debit', $1 || '#credit') order by a.kind`,
          [reference],
        )
      ).rows;
    const accepted = await legsOf(`order.accepted:${refused.order_id}`);
    const reversed = await legsOf(`order.refused:${refused.order_id}`);
    expect(accepted).toHaveLength(2);
    expect(reversed.map((l) => [l.kind, l.direction === "debit" ? "credit" : "debit", l.amount])).toEqual(accepted.map((l) => [l.kind, l.direction, l.amount]));

    // AS `decide` AND `completeDecision` LEAVE THEM (addendum 4, #10): each
    // decision's verdict under its own decision's reference, with that id in its
    // context; the row carrying its verdict's letter; the refused order returned.
    const decided = (
      await c1dOwner.query(
        `select d.settlement_id, d.id as decision_id, d.act, d.verdict_allowed, v.allowed, v.reference, v.context->>'decisionId' as context_decision
           from decisions d join verdicts v on v.id = d.verdict_id
          where d.settlement_id = any($1::uuid[]) order by d.decided_at`,
        [[affirmed.id, refused.id]],
      )
    ).rows;
    expect(decided).toHaveLength(2);
    for (const d of decided) {
      // AGAINST `platform`'s ONE DEFINITION, never a second spelling (rule 15): the
      // fixture, plain node, carries the literal under a rule-9 flag; this is its pin.
      expect(d.reference, d.act).toBe(decidedReference(d.settlement_id, d.decision_id));
      expect(d.context_decision, d.act).toBe(d.decision_id);
      expect(d.verdict_allowed, `${d.act}: the row's letter is its verdict's`).toBe(d.allowed);
      expect(d.verdict_allowed, d.act).toBe(d.act === "affirm");
    }
    const statuses = (await c1dOwner.query(`select id, status from orders where id = any($1::uuid[])`, [[affirmed.order_id, refused.order_id]])).rows;
    expect(Object.fromEntries(statuses.map((o) => [o.id === refused.order_id ? "refused" : "affirmed", o.status]))).toEqual({ affirmed: "accepted", refused: "returned" });
  });

  it("10b · chain chore 4 — B gains a third offering at NOT REQUIRED, and its two cleared cases: born with the order's INVEST verdict, the mediator pending; one between the two affirmations with no mediate job, one with both and the engine's queued under S:V0; no hand on either (addendum 1, F)", async () => {
    await setUp();
    await c1dRun("plant");

    // THE OFFERING: live, the same ruleset, no mediator required — and its reason, as publication requires one either
    // way: a requirement with none reads as published before W1 (the case page's referral line).
    const offerings = (
      await c1dOwner.query(
        `select id, status, ruleset_version, mediator_required, mediator_requirement_reason as reason
           from offerings where asset_id = $1 and lower(name) = lower($2)`,
        [C1D_ASSET.B, "Riverside Loan Notes — Series 3"],
      )
    ).rows;
    expect(offerings).toEqual([
      { id: c1dId("0019", "02"), status: "live", ruleset_version: VERSION, mediator_required: false, reason: "this offering's regime asks for no review of a subscription" },
    ]);

    // ITS CASES, OLDEST FIRST: each referral cleared, each settlement born with its order's own verdict.
    const cases = (
      await c1dOwner.query(
        `select s.id, s.domain_state, s.verdict_id = o.verdict_id as births_with_the_orders, s.verdict_allowed, v.action,
                o.status as order_status, r.outcome, r.detail->>'mediatorRequired' as required, r.detail->>'verdictId' = o.verdict_id::text as referral_names_it,
                l.sender_status, l.receiver_status, l.mediator_status
           from chain_settlements s
           join orders o on o.id = s.order_id
           join verdicts v on v.id = s.verdict_id
           join referrals r on r.order_id = o.id
           join chain_settlement_legs l on l.settlement_id = s.id
          where o.offering_id = $1
          order by s.created_at`,
        [offerings[0].id],
      )
    ).rows;
    // `cleared` BETWEEN THE TWO AFFIRMATIONS (the receiver's not yet in — a person's to take before the engine);
    // `cleared-engine` with both in and the engine's job raised.
    expect(cases.map(({ id, ...rest }) => [id, rest])).toEqual(
      [
        [c1dId("001b", "05"), "pending"],
        [c1dId("001b", "06"), "affirmed"],
      ].map(([id, receiver]) => [
        id,
        {
          domain_state: "pending", births_with_the_orders: true, verdict_allowed: true, action: "INVEST", order_status: "accepted",
          outcome: "cleared", required: "false", referral_names_it: true,
          sender_status: "affirmed", receiver_status: receiver, mediator_status: "pending",
        },
      ]),
    );
    const [cleared, engine] = cases;

    // THE JOBS: a settle each, its intent carrying the verdict as `ChainSeam.settle` writes it; the engine's mediate
    // on the second alone, queued, keyed `S:V0` with the letter named.
    const jobs = (
      await c1dOwner.query(
        `select j.settlement_id, j.kind, j.state, j.domain_ref, j.params, s.verdict_id
           from chain_jobs j join chain_settlements s on s.id = j.settlement_id
          where j.settlement_id = any($1::uuid[]) order by j.created_at, j.kind`,
        [[cleared.id, engine.id]],
      )
    ).rows;
    const jobsOf = (id) => jobs.filter((job) => job.settlement_id === id).map((job) => `${job.kind} ${job.state}`);
    expect(jobsOf(cleared.id)).toEqual(["settle done"]);
    expect(jobsOf(engine.id)).toEqual(["settle done", "mediate queued"]);
    for (const job of jobs.filter((j) => j.kind === "settle")) {
      expect(job.params, "the settle intent names the birth verdict").toMatchObject({ verdictId: job.verdict_id, outcome: "approved" });
    }
    const mediate = jobs.find((job) => job.kind === "mediate");
    expect(mediate.domain_ref).toBe(`${engine.id}:${mediate.verdict_id}`);
    expect(mediate.params).toEqual({ verdictId: mediate.verdict_id, outcome: "approved" });

    // NO PERSON HAS TOUCHED EITHER: no hand, no hold, no decision.
    const touched = (
      await c1dOwner.query(
        `select (select count(*) from chain_mediation_hands where settlement_id = any($1::uuid[]))::int as hands,
                (select count(*) from holds where settlement_id = any($1::uuid[]))::int as holds,
                (select count(*) from decisions where settlement_id = any($1::uuid[]))::int as decisions`,
        [[cleared.id, engine.id]],
      )
    ).rows;
    expect(touched).toEqual([{ hands: 0, holds: 0, decisions: 0 }]);
  });

  /**
   * SPEC-0005 W2, DECOY (m) — §12's "one open exception, one prior attestation",
   * true on B without the founder's rows: Priya, B's auditor, has explained the
   * revert exception on the rejected external settlement and attested B once
   * at the fixture's cursor; and the fixture writes the events it was missing
   * — the pin's `OfferingPublished`, a `SettlementDecided` per decision, the
   * returned order's `OrderReturned` — ALL BUT ONE: the affirmed case's
   * decision is left without its event on purpose, so B shows one `event`
   * exception, open. The attestation's `results` are literals pinned here
   * against the read's facts; its document is pinned only by its own sum — a
   * stored attestation keeps its words when `auditLines`' change (ruling
   * 15(c)). A is untouched.
   */
  it("11 · W2 — B's auditor explained the revert exception and attested B once; the fixture's events are written, one decision's left out on purpose — B's one open exception and one prior attestation (decoy m)", async () => {
    await setUp();
    await c1dRun("plant");
    const desk = await resolveDesk(await c1dPersonId(C1D_PRIYA), C1D_OPERATOR);
    const held = await holdCursor({ interpreter: { block: 2000n, at: new Date() } });
    try {
      const audit = await readAudit(desk, C1D_ASSET.B);
      expect(audit.tokenised).toBe(true);
      const rejected = c1dId("0015", "03");
      expect(audit.exceptions.find((x) => x.kind === "revert")).toMatchObject({
        key: `revert:${rejected}:sender`,
        status: "explained",
        latest: {
          by: "Priya S.",
          note: "the revert job failed three times on \"no recorded mediator seat\"; the stranger's settlement carries no seat of ours — left open for the platform's answer",
        },
      });

      // THE ONE DECISION LEFT WITHOUT ITS EVENT: the affirmed case's.
      const [affirmedCase] = (
        await c1dOwner.query(
          `select d.settlement_id from decisions d join chain_settlements s on s.id = d.settlement_id
            where s.chain_asset_id = (select id from chain_assets where asset_id = $1) and d.act = 'affirm'`,
          [C1D_ASSET.B],
        )
      ).rows;
      const open = audit.exceptions.filter((x) => x.status !== "closed");
      expect(audit.exceptions.filter((x) => x.kind === "event").map(exceptionKey)).toEqual([`event:${affirmedCase.settlement_id}:SettlementDecided`]);
      expect(audit.exceptions.find((x) => x.kind === "event")).toMatchObject({ status: "open" });
      expect(open.length, "every other exception the checks raise on B stands as before").toBeGreaterThan(1);

      // ONE PRIOR ATTESTATION: at the fixture's cursor, its sum the sum of its bytes, its results the read's facts.
      const attestations = (await c1dOwner.query(`select * from attestations where asset_id = $1`, [C1D_ASSET.B])).rows;
      expect(attestations).toHaveLength(1);
      const [attested] = attestations;
      expect(attested).toMatchObject({ block: "2000", finding: "first attestation of Riverside Loan Notes: one exception, explained" });
      expect(attested.document_sha256).toBe(createHash("sha256").update(attested.document, "utf8").digest("hex"));
      expect(attested.results).toEqual(JSON.parse(JSON.stringify(attestationResults(audit))));

      // THE EVENTS THE FIXTURE NOW WRITES, each by its reference, once.
      const referencesOf = async (refs) =>
        (await c1dOwner.query(`select reference, type from events where reference = any($1::text[]) order by reference`, [refs])).rows;
      const decided = (
        await c1dOwner.query(
          `select d.id, d.settlement_id, d.act from decisions d join chain_settlements s on s.id = d.settlement_id
            where s.chain_asset_id = (select id from chain_assets where asset_id = $1)`,
          [C1D_ASSET.B],
        )
      ).rows;
      const refused = decided.find((d) => d.act === "refuse");
      const [returnedOrder] = (await c1dOwner.query(`select order_id from chain_settlements where id = $1`, [refused.settlement_id])).rows;
      const exceptionRow = (await c1dOwner.query(`select id from exceptions where asset_id = $1`, [C1D_ASSET.B])).rows;
      expect(exceptionRow).toHaveLength(1);
      // BY PLATFORM'S ONE SPELLING OF EACH (addendum 2, #5): the fixture, plain node, carries its
      // literals under a rule-9 flag, and this is their pin — a planted event spelled any other way
      // is not found here, as the event check would not find it.
      expect(await referencesOf([
        decidedEventReference(refused.settlement_id),
        decidedEventReference(affirmedCase.settlement_id),
        returnedEventReference(returnedOrder.order_id),
        exceptionEventReference(exceptionRow[0].id),
        attestationEventReference(attested.id),
      ])).toEqual(
        [
          { reference: attestationEventReference(attested.id), type: "AssetAttested" },
          { reference: exceptionEventReference(exceptionRow[0].id), type: "ExceptionStatusSet" },
          { reference: returnedEventReference(returnedOrder.order_id), type: "OrderReturned" },
          { reference: decidedEventReference(refused.settlement_id), type: "SettlementDecided" },
        ].sort((a, b) => (a.reference < b.reference ? -1 : 1)),
      );
      const published = (
        await c1dOwner.query(
          `select e.type from events e join offerings o on e.stream = 'offering:' || o.id::text
            where o.asset_id = $1 and o.mediator_required and e.type = 'OfferingPublished'`,
          [C1D_ASSET.B],
        )
      ).rows;
      expect(published, "the pin's event, with its actor and clock").toHaveLength(1);

      // A UNTOUCHED.
      for (const table of ["exceptions", "attestations"]) {
        expect((await c1dOwner.query(`select count(*)::int as n from ${table} where asset_id = $1`, [C1D_ASSET.A])).rows[0].n, table).toBe(0);
      }
    } finally {
      await held.release();
    }
  });
});
