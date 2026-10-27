/**
 * SPEC-0005 C1a — THE SEAT MODEL'S TEN DECOYS (`docs/specs/SPEC-0005-seat-model.md` §4).
 *
 * A seat is (person, asset, role), granted and revocable, inside one tenant.
 * The desk's route names the tenant, the session proves the person, and
 * `resolveDesk` proves a seat or a membership THERE before `withTenant` runs.
 * The assumption being retired is the legacy resolver's `.limit(1)` — "the
 * person's tenant is the first one a membership names" — so every test here
 * plants the row that assumption would reach, and asserts the answer it must
 * not give.
 *
 * COMMITTED RED, before the table (0056) and the resolver exist, and written
 * to be left alone afterwards: what turns these green is the migration, the
 * resolver and the route's read, never an edit to this file. That is why the
 * seats are planted per test (`beforeEach`) rather than once: before 0056 each
 * test fails BY NAME on the missing relation, instead of the whole file
 * failing once in a hook and reporting its tests as skipped.
 *
 * EDITED ONCE, BY THE ARCHITECT'S WORD (desk chore 1, its order's addendum 1,
 * item 10): the legacy resolver is gone with the pages it served, so decoy 10
 * no longer asks it to answer as it did — it asks that it is gone: exported by
 * nothing, called by no tracked source. Nothing else here changed.
 *
 * DESK CHORE 6 (the order §1, §5): one describe added — `readSeatStrip`'s live
 * and revoked rows carry the person's address beside the house's name, named
 * and unnamed alike; the suite's first direct read of the strip.
 *
 * THIS FILE'S OWN NAMESPACE (rule 27): every id begins `5ea75ea7-`, every slug
 * `seats-test-`, every address ends `@seats-test.invalid`. It is the design
 * page's fixture in SHAPE — two operators, three assets, four people — under
 * names of its own, because `pnpm fixture:desk` plants the real names in the
 * founder's database and `tenants.slug` is unique across it: the suite has to
 * pass on a database that already holds the fixture.
 *
 * THE IDS ARE DELIBERATELY OUT OF STEP WITH THE CLOCK. Walkthrough Ordinaries
 * is the oldest asset and carries the largest id; by name it sorts last. So a
 * desk listed by id, or by name, reads Riverside first, and only a desk listed
 * oldest-first reads as the brief's checklist does.
 *
 * Seeded as the owner (ADR-0010: that is what lets a test prove the app role
 * cannot see a row), read and attempted as `fiamora_app`. Every attempt whose
 * regression would WRITE runs inside a transaction that always rolls back
 * (rule 10), and the last test sweeps this namespace and counts what is left.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant, withUser } from "@/db";
import { appPool, ownerPool } from "@/db/__tests__/helpers";
import { REPO_ROOT, code, trackedSourceFiles } from "@/test/source-scan";
import {
  type Desk,
  DeskRefusal,
  deskSentence,
  listDeskLines,
  readSeatStrip,
  resolveDesk,
} from "../index";

const id = (group: string, n: string) => `5ea75ea7-${group}-4000-8000-0000000000${n}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02"), legacy: id("0001", "03") };
const SLUG = {
  halford: "seats-test-halford",
  abc: "seats-test-abc",
  legacy: "seats-test-legacy",
  nowhere: "seats-test-no-such-operator",
};
const PERSON = {
  martin: id("0002", "01"),
  priya: id("0002", "02"),
  tom: id("0002", "03"),
  ade: id("0002", "04"),
  // Not one of the design page's four: the membership decoy, a person who
  // belongs to BOTH operators and holds no seat in either.
  dee: id("0002", "05"),
  // Test 10's own: an owner of one operator, as every operator is today.
  founder: id("0002", "06"),
  // And a person with no row anywhere but `users`.
  nobody: id("0002", "07"),
};
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ASSET = {
  // A, B and C of the design page — ids out of step with the clock, see above.
  walkthrough: id("0004", "0c"),
  riverside: id("0004", "0a"),
  cinecity: id("0004", "0b"),
};
const VENUE = id("0005", "01");
const INVITATION = id("0006", "01");
const PARTICIPATION = id("0007", "01");
const MEMBERSHIP = {
  martin: id("0009", "01"),
  ade: id("0009", "02"),
  deeAbc: id("0009", "03"),
  deeHalfordWeaker: id("0009", "04"),
  deeHalford: id("0009", "05"),
  founder: id("0009", "06"),
};

/** A fixed clock: nothing here reads `now()` for a value an assertion compares. */
const T0 = "2026-09-29T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

const REFUSAL = "You hold no seat here.";
const EMPTY_DESK = "You belong to this operator but hold no seat on any of its assets.";

/**
 * The seats, in the order they are planted. PRIYA'S SEAT IN THE OTHER TENANT
 * GOES FIRST — the decoy of test 1, the same `user_id` as her Halford seats —
 * and Martin's mediator seat on A is granted BEFORE his issuer seat, so a line
 * that reads its roles in grant order says "mediator, issuer".
 */
const SEATS: ReadonlyArray<readonly [string, string, string, string, string, string]> = [
  [id("0008", "01"), TENANT.abc, ASSET.cinecity, PERSON.priya, "mediator", PERSON.ade],
  [id("0008", "02"), TENANT.halford, ASSET.walkthrough, PERSON.priya, "mediator", PERSON.martin],
  [id("0008", "03"), TENANT.halford, ASSET.riverside, PERSON.priya, "mediator", PERSON.martin],
  [id("0008", "04"), TENANT.halford, ASSET.riverside, PERSON.priya, "auditor", PERSON.martin],
  [id("0008", "05"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "mediator", PERSON.martin],
  [id("0008", "06"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "issuer", PERSON.martin],
  [id("0008", "07"), TENANT.halford, ASSET.riverside, PERSON.martin, "mediator", PERSON.martin],
  [id("0008", "08"), TENANT.halford, ASSET.walkthrough, PERSON.tom, "auditor", PERSON.martin],
];

const TENANTS = [TENANT.halford, TENANT.abc, TENANT.legacy];
const PEOPLE = Object.values(PERSON);

let owner: Pool;
let app: Pool;

/**
 * Runs `body` as `fiamora_app` inside `begin … rollback`, under exactly the
 * context named — and rolls back whether the body was refused, succeeded when
 * it should not have, or threw for a third reason (rule 10). The GUCs are set
 * by hand because `withTenant` and `withUser` COMMIT on success, and an
 * attempt that succeeds is the case this exists for.
 */
async function attempt<T>(
  context: { tenantId?: string; userId?: string },
  body: (tx: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await app.connect();
  try {
    await client.query("begin");
    if (context.tenantId) {
      await client.query(`select set_config('app.tenant_id', $1, true)`, [context.tenantId]);
    }
    if (context.userId) {
      await client.query(`select set_config('app.user_id', $1, true)`, [context.userId]);
    }
    return await body(client);
  } finally {
    await client.query("rollback").catch(() => {});
    client.release();
  }
}

/** The same, as another role — the owner steps down into it for one transaction. */
async function asRole<T>(role: string, body: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await owner.connect();
  try {
    await client.query("begin");
    await client.query(`set local role ${role}`);
    return await body(client);
  } finally {
    await client.query("rollback").catch(() => {});
    client.release();
  }
}

const GRANT = `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`;

/** What a refusal IS, to whoever receives it — everything but the stack. */
async function refusalOf(act: () => Promise<unknown>) {
  let cause: unknown;
  try {
    await act();
  } catch (thrown) {
    cause = thrown;
  }
  expect(cause, "a refusal was expected, and the call returned").toBeInstanceOf(DeskRefusal);
  const refusal = cause as Error;
  return {
    name: refusal.name,
    message: refusal.message,
    carries: Object.fromEntries(Object.entries(refusal)),
  };
}

const seat = (assetId: string, role: string) => ({ assetId, role });

/** Deletes this file's rows, children first. Every statement is tried; the first failure is thrown last. */
async function sweep(): Promise<void> {
  const failures: unknown[] = [];
  const run = (text: string, values: unknown[]) =>
    owner.query(text, values).catch((cause: unknown) => void failures.push(cause));
  for (const table of [
    "seats",
    "participations",
    "invitations",
    "marketplaces",
    "assets",
    "legal_entities",
    "memberships",
  ]) {
    await run(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await run(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await run(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
  if (failures.length > 0) throw failures[0];
}

async function plantSeats(): Promise<void> {
  await owner.query(`delete from seats where tenant_id = any($1::uuid[])`, [TENANTS]);
  for (const [index, [seatId, tenantId, assetId, userId, role, grantedBy]] of SEATS.entries()) {
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [seatId, tenantId, assetId, userId, role, grantedBy, at(index)],
    );
  }
}

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();

  await owner.query(
    `insert into tenants (id, name, slug) values
       ($1, 'Seats Test Halford Demo Ltd', $2),
       ($3, 'Seats Test ABC Fintech Ltd', $4),
       ($5, 'Seats Test Legacy Ltd', $6)
     on conflict (id) do nothing`,
    [TENANT.halford, SLUG.halford, TENANT.abc, SLUG.abc, TENANT.legacy, SLUG.legacy],
  );
  for (const [name, userId] of Object.entries(PERSON)) {
    await owner.query(
      `insert into users (id, email) values ($1, $2) on conflict (id) do nothing`,
      [userId, `${name}@seats-test.invalid`],
    );
  }

  // THE MEMBERSHIPS, DEE'S DECOYS FIRST. Nothing in the schema makes a person's
  // membership of an operator unique, so a desk's `membership` is a PICK among
  // rows (rule 16) — twice over: among the person's operators, and among the
  // rows inside one. Dee's membership of ABC leads the heap; her weaker row in
  // Halford leads her stronger one.
  for (const [rowId, tenantId, userId, role] of [
    [MEMBERSHIP.deeAbc, TENANT.abc, PERSON.dee, "member"],
    [MEMBERSHIP.deeHalfordWeaker, TENANT.halford, PERSON.dee, "member"],
    [MEMBERSHIP.deeHalford, TENANT.halford, PERSON.dee, "admin"],
    [MEMBERSHIP.martin, TENANT.halford, PERSON.martin, "owner"],
    [MEMBERSHIP.ade, TENANT.abc, PERSON.ade, "owner"],
    [MEMBERSHIP.founder, TENANT.legacy, PERSON.founder, "owner"],
  ] as const) {
    await owner.query(
      `insert into memberships (id, tenant_id, user_id, role) values ($1, $2, $3, $4)
       on conflict (id) do nothing`,
      [rowId, tenantId, userId, role],
    );
  }
  // Rewritten to the end of the heap, so the row that holds the right answer
  // is the LAST of Dee's a walk of the heap meets (rule 16).
  await owner.query(`update memberships set role = role where id = $1`, [MEMBERSHIP.deeHalford]);

  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1, $2, 'Seats Test Halford Issuer Ltd', 'company', 'GB', '5EA70001'),
            ($3, $4, 'Seats Test Cinecity Fund LP', 'fund', 'GB', '5EA70002')
     on conflict (id) do nothing`,
    [ENTITY.halford, TENANT.halford, ENTITY.abc, TENANT.abc],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
     values ($1, $2, $3, 'Walkthrough Ordinaries', 'equity_share', 5000, $4),
            ($5, $2, $3, 'Riverside Loan Notes', 'bond_note', 1000, $6),
            ($7, $8, $9, 'Cinecity Fund units', 'fund_unit', 100000, $10)
     on conflict (id) do nothing`,
    [
      ASSET.walkthrough,
      TENANT.halford,
      ENTITY.halford,
      at(0),
      ASSET.riverside,
      at(1),
      ASSET.cinecity,
      TENANT.abc,
      ENTITY.abc,
      at(2),
    ],
  );

  // Tom's standing on ABC's marketplace — test 6's decoy: the same person, a
  // row of his own inside ABC's tenant, and not a seat.
  await owner.query(
    `insert into marketplaces (id, tenant_id, name, slug)
     values ($1, $2, 'Seats Test ABC Market', 'seats-test-abc-market')
     on conflict (id) do nothing`,
    [VENUE, TENANT.abc],
  );
  await owner.query(
    `insert into invitations
       (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by)
     values ($1, $2, $3, 'tom@seats-test.invalid', 'seats-test-tom', $4, $5, 'redeemed', $6, $7)
     on conflict (id) do nothing`,
    [INVITATION, TENANT.abc, VENUE, at(240), PERSON.ade, at(3), PERSON.tom],
  );
  await owner.query(
    `insert into participations
       (id, tenant_id, marketplace_id, user_id, invitation_id, investor_category, jurisdiction, verified_at)
     values ($1, $2, $3, $4, $5, 'retail', 'GB', $6)
     on conflict (id) do nothing`,
    [PARTICIPATION, TENANT.abc, VENUE, PERSON.tom, INVITATION, at(4)],
  );
});

afterAll(async () => {
  try {
    await sweep();
  } finally {
    await app.end();
    await owner.end();
  }
});

describe("the seat model — a person's seats, the tenant the route names (SPEC-0005 C1a)", () => {
  beforeEach(plantSeats);

  it("1 · the cross-tenant decoy, both ways — Priya's own seat in the other tenant is never on this desk", async () => {
    // THE DECOY IS WHERE A READ THAT FORGETS `tenant_id` FINDS IT: the person's
    // own seats under `withUser`, as the app role, are all four — the three in
    // Halford and the one in ABC. "Both ways" is what makes the order of the
    // heap irrelevant: whichever tenant a guess reaches first, one of the two
    // desks below is the other one.
    const own = await withUser(PERSON.priya, (tx) =>
      tx.execute(sql`select tenant_id, asset_id from seats where user_id = ${PERSON.priya}`),
    );
    expect(
      (own.rows as { tenant_id: string; asset_id: string }[])
        .map((row) => `${row.tenant_id} ${row.asset_id}`)
        .sort(),
      "the decoy must be within reach of the read that forgets the tenant, or it proves nothing",
    ).toEqual(
      [
        `${TENANT.abc} ${ASSET.cinecity}`,
        `${TENANT.halford} ${ASSET.riverside}`,
        `${TENANT.halford} ${ASSET.riverside}`,
        `${TENANT.halford} ${ASSET.walkthrough}`,
      ].sort(),
    );

    expect(await resolveDesk(PERSON.priya, SLUG.halford)).toEqual({
      tenantId: TENANT.halford,
      seats: [
        seat(ASSET.riverside, "mediator"),
        seat(ASSET.riverside, "auditor"),
        seat(ASSET.walkthrough, "mediator"),
      ],
      membership: null,
    });
    expect(await resolveDesk(PERSON.priya, SLUG.abc)).toEqual({
      tenantId: TENANT.abc,
      seats: [seat(ASSET.cinecity, "mediator")],
      membership: null,
    });
  });

  it("2 · no seat, no view — Tom is refused at ABC exactly as at an operator that does not exist", async () => {
    // ABC exists, and Tom has a row of his own inside it (test 6). The refusal
    // must not say so: the same type, the same sentence, and nothing carried
    // that names the slug, the tenant or the reason.
    const atAnotherOperator = await refusalOf(() => resolveDesk(PERSON.tom, SLUG.abc));
    const atNoOperator = await refusalOf(() => resolveDesk(PERSON.tom, SLUG.nowhere));
    const atNoSlugAtAll = await refusalOf(() => resolveDesk(PERSON.tom, "Not A Slug / at all"));
    const forNobody = await refusalOf(() => resolveDesk(PERSON.nobody, SLUG.halford));

    expect(atAnotherOperator.message).toBe(REFUSAL);
    expect(atNoOperator).toEqual(atAnotherOperator);
    expect(atNoSlugAtAll).toEqual(atAnotherOperator);
    expect(forNobody).toEqual(atAnotherOperator);
    expect(atAnotherOperator.carries, "a refusal that carries a field can carry the answer").toEqual({
      name: "DeskRefusal",
    });

    // And where he does hold a seat, that seat and no other.
    expect(await resolveDesk(PERSON.tom, SLUG.halford)).toEqual({
      tenantId: TENANT.halford,
      seats: [seat(ASSET.walkthrough, "auditor")],
      membership: null,
    });
  });

  it("3 · the forged route — asset A under ABC's context does not exist, by the key and the policy", async () => {
    // THE KEY. A seat on Halford's asset inside ABC's tenant is unrepresentable:
    // the policy admits the row (its tenant is the context's), the composite
    // same-tenant key refuses it (ADR-0015).
    await expect(
      attempt({ tenantId: TENANT.abc }, (tx) =>
        tx.query(GRANT, [TENANT.abc, ASSET.walkthrough, PERSON.priya, "mediator", PERSON.ade]),
      ),
    ).rejects.toThrow(/seats_tenant_asset_fk/);

    // THE RESOLVER. Priya holds a seat on A — in Halford. Her desk at ABC does
    // not carry it, so a route built on that desk has nothing of A to open.
    const desk = await resolveDesk(PERSON.priya, SLUG.abc);
    expect(desk.seats.map((held) => held.assetId)).not.toContain(ASSET.walkthrough);

    // THE POLICY. Under the tenant that desk binds, as the app role, A is not
    // a row — and under its own tenant it is, so the read is not simply blind.
    const forged = await withTenant(desk.tenantId, (tx) =>
      tx.execute(sql`select id from assets where id = ${ASSET.walkthrough}`),
    );
    expect(forged.rows).toEqual([]);
    const real = await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`select id from assets where id = ${ASSET.walkthrough}`),
    );
    expect(real.rows).toEqual([{ id: ASSET.walkthrough }]);
  });

  it("4 · revoked means gone — the role leaves the desk, the row stays with who and when", async () => {
    // Revocation is an UPDATE, by the app role, under the tenant's context.
    const revoke = (assetId: string, userId: string, role: string, hours: number) =>
      withTenant(TENANT.halford, (tx) =>
        tx.execute(sql`
          update seats set revoked_at = ${at(hours)}, revoked_by = ${PERSON.martin}
           where asset_id = ${assetId} and user_id = ${userId} and role = ${role}
             and revoked_at is null
          returning id`),
      );

    // Priya holds TWO seats on B. Revoking the mediator's removes that role and
    // leaves the asset on her desk by the auditor's — the decoy is her other
    // live seat on the same asset.
    expect((await revoke(ASSET.riverside, PERSON.priya, "mediator", 100)).rows).toEqual([
      { id: id("0008", "03") },
    ]);
    expect((await resolveDesk(PERSON.priya, SLUG.halford)).seats).toEqual([
      seat(ASSET.riverside, "auditor"),
      seat(ASSET.walkthrough, "mediator"),
    ]);

    // Revoke the auditor's too, and her Halford desk lists A only.
    expect((await revoke(ASSET.riverside, PERSON.priya, "auditor", 101)).rows).toEqual([
      { id: id("0008", "04") },
    ]);
    expect((await resolveDesk(PERSON.priya, SLUG.halford)).seats).toEqual([
      seat(ASSET.walkthrough, "mediator"),
    ]);

    // The revoked rows are still in the table, with `revoked_by` and the clock.
    const kept = await owner.query(
      `select id, role, revoked_by, revoked_at from seats
        where tenant_id = $1 and user_id = $2 and asset_id = $3 order by role`,
      [TENANT.halford, PERSON.priya, ASSET.riverside],
    );
    expect(kept.rows).toEqual([
      { id: id("0008", "04"), role: "auditor", revoked_by: PERSON.martin, revoked_at: new Date(at(101)) },
      { id: id("0008", "03"), role: "mediator", revoked_by: PERSON.martin, revoked_at: new Date(at(100)) },
    ]);

    // Granted again later, it is a NEW row beside the old one: the unique is on
    // LIVE seats only. A second live seat of the same role is refused.
    await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`
        insert into seats (tenant_id, asset_id, user_id, role, granted_by)
        values (${TENANT.halford}, ${ASSET.riverside}, ${PERSON.priya}, 'mediator', ${PERSON.martin})`),
    );
    expect((await resolveDesk(PERSON.priya, SLUG.halford)).seats).toEqual([
      seat(ASSET.riverside, "mediator"),
      seat(ASSET.walkthrough, "mediator"),
    ]);
    const history = await owner.query(
      `select count(*)::int as rows, count(*) filter (where revoked_at is null)::int as live
         from seats where tenant_id = $1 and user_id = $2 and asset_id = $3 and role = 'mediator'`,
      [TENANT.halford, PERSON.priya, ASSET.riverside],
    );
    expect(history.rows).toEqual([{ rows: 2, live: 1 }]);
    await expect(
      attempt({ tenantId: TENANT.halford }, (tx) =>
        tx.query(GRANT, [TENANT.halford, ASSET.riverside, PERSON.priya, "mediator", PERSON.martin]),
      ),
    ).rejects.toThrow(/seats_live_key/);

    // And a person whose LAST tie to an operator is revoked is a stranger to it.
    await withTenant(TENANT.abc, (tx) =>
      tx.execute(sql`
        update seats set revoked_at = ${at(102)}, revoked_by = ${PERSON.ade}
         where user_id = ${PERSON.priya} and revoked_at is null`),
    );
    expect(await refusalOf(() => resolveDesk(PERSON.priya, SLUG.abc))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.priya, SLUG.nowhere)),
    );
  });

  it("5 · membership is not a seat — Ade's desk opens empty, and Martin's ownership adds nothing to B", async () => {
    expect(await resolveDesk(PERSON.ade, SLUG.abc)).toEqual({
      tenantId: TENANT.abc,
      seats: [],
      membership: "owner",
    });

    const martin = await resolveDesk(PERSON.martin, SLUG.halford);
    expect(martin).toEqual({
      tenantId: TENANT.halford,
      seats: [
        seat(ASSET.riverside, "mediator"),
        seat(ASSET.walkthrough, "issuer"),
        seat(ASSET.walkthrough, "mediator"),
      ],
      membership: "owner",
    });
    expect(
      martin.seats.filter((held) => held.assetId === ASSET.riverside).map((held) => held.role),
      "an owner holds on B what his seats say, and nothing by owning",
    ).toEqual(["mediator"]);

    // A membership opens the operator it names and no other.
    expect(await refusalOf(() => resolveDesk(PERSON.ade, SLUG.halford))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.ade, SLUG.nowhere)),
    );

    // THE MEMBERSHIP IS A PICK, SO ITS DECOYS MUST WIN (rule 16). Read as the
    // app role under the person's own context: the plan walks the heap, and the
    // heap's first row of Dee's is her membership of the OTHER operator; inside
    // Halford her weaker row comes before her stronger one.
    const plan = await attempt({ userId: PERSON.dee }, (tx) =>
      // The id is this file's own constant, written into the statement: a plan
      // for a bound parameter is a plan for no value in particular.
      tx.query(
        `explain (format json) select role from memberships where user_id = '${PERSON.dee}' limit 1`,
      ),
    );
    expect(JSON.stringify(plan.rows[0]), "the guess is served by a walk of the heap").toContain(
      '"Node Type":"Seq Scan"',
    );
    const guess = await attempt({ userId: PERSON.dee }, (tx) =>
      tx.query(`select id from memberships where user_id = $1 order by ctid`, [PERSON.dee]),
    );
    expect(guess.rows.map((row: { id: string }) => row.id)).toEqual([
      MEMBERSHIP.deeAbc,
      MEMBERSHIP.deeHalfordWeaker,
      MEMBERSHIP.deeHalford,
    ]);

    expect(await resolveDesk(PERSON.dee, SLUG.halford)).toEqual({
      tenantId: TENANT.halford,
      seats: [],
      membership: "admin",
    });
    expect(await resolveDesk(PERSON.dee, SLUG.abc)).toEqual({
      tenantId: TENANT.abc,
      seats: [],
      membership: "member",
    });
  });

  it("6 · the investor's seat is derived — Tom's standing on ABC's marketplace is not a seat on its desk", async () => {
    // The decoy, planted and within his own reach: a row of Tom's, inside ABC.
    const own = await withUser(PERSON.tom, (tx) =>
      tx.execute(sql`select tenant_id from participations where user_id = ${PERSON.tom}`),
    );
    expect(own.rows).toEqual([{ tenant_id: TENANT.abc }]);

    expect(await refusalOf(() => resolveDesk(PERSON.tom, SLUG.abc))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.tom, SLUG.nowhere)),
    );
  });

  it("7 · the self-read is SELECT-only — app.user_id opens no write, and the key refuses another tenant's asset", async () => {
    const planted = async () =>
      (
        await owner.query(
          `select count(*)::int as rows from seats where tenant_id = any($1::uuid[])`,
          [TENANTS],
        )
      ).rows[0].rows as number;
    expect(await planted()).toBe(SEATS.length);

    // Under the person's context ALONE, nothing can be granted — not even to
    // oneself, not even on an asset one already holds a seat on.
    await expect(
      attempt({ userId: PERSON.priya }, (tx) =>
        tx.query(GRANT, [TENANT.halford, ASSET.walkthrough, PERSON.priya, "issuer", PERSON.priya]),
      ),
    ).rejects.toThrow(/row-level security/);

    // …and nothing revoked or rewritten: the rows she can SEE are rows she
    // cannot touch. 0006's lesson, asked of this table.
    const touched = await attempt({ userId: PERSON.priya }, (tx) =>
      tx.query(`update seats set note = 'mine' where user_id = $1 returning id`, [PERSON.priya]),
    );
    expect(touched.rows).toEqual([]);

    // DELETE and TRUNCATE are not the app's at all. Asserted as a privilege,
    // never attempted (workflow rule 3).
    const { rows: held } = await app.query(
      `select has_table_privilege(current_user, 'public.seats', 'DELETE')   as del,
              has_table_privilege(current_user, 'public.seats', 'TRUNCATE') as trunc`,
    );
    expect(held).toEqual([{ del: false, trunc: false }]);

    // Under the WRONG tenant, a grant on another tenant's asset fails at the
    // composite key; a row naming the other tenant fails at the policy.
    await expect(
      attempt({ tenantId: TENANT.abc }, (tx) =>
        tx.query(GRANT, [TENANT.abc, ASSET.riverside, PERSON.tom, "auditor", PERSON.ade]),
      ),
    ).rejects.toThrow(/seats_tenant_asset_fk/);
    await expect(
      attempt({ tenantId: TENANT.abc }, (tx) =>
        tx.query(GRANT, [TENANT.halford, ASSET.riverside, PERSON.tom, "auditor", PERSON.ade]),
      ),
    ).rejects.toThrow(/row-level security/);

    // A role the enum does not hold is refused by the table, whoever asks.
    await expect(
      attempt({ tenantId: TENANT.halford }, (tx) =>
        tx.query(GRANT, [TENANT.halford, ASSET.riverside, PERSON.tom, "platform", PERSON.martin]),
      ),
    ).rejects.toThrow(/seats_role_check/);
    await expect(
      attempt({ tenantId: TENANT.halford }, (tx) =>
        tx.query(GRANT, [TENANT.halford, ASSET.riverside, PERSON.tom, "investor", PERSON.martin]),
      ),
    ).rejects.toThrow(/seats_role_check/);

    // Rule 10: every attempt above rolled back. The table holds what was planted.
    expect(await planted()).toBe(SEATS.length);
  });

  it("8 · the chain role is blind — fiamora_chain holds nothing on seats, and its read is refused", async () => {
    const { rows } = await owner.query<{ privilege: string; held: boolean }>(
      `select p as privilege, has_table_privilege('fiamora_chain', 'public.seats', p) as held
         from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) as p`,
    );
    expect(rows.filter((row) => row.held).map((row) => row.privilege)).toEqual([]);

    // The act itself, as the role: a read changes nothing, and it is rolled
    // back all the same.
    await expect(
      asRole("fiamora_chain", (tx) => tx.query(`select count(*) from seats`)),
    ).rejects.toThrow(/permission denied for table seats/);
  });

  it("9 · born secure — row security enabled and forced, two policies, the app's three grants and no fourth", async () => {
    const { rows: table } = await owner.query(
      `select relrowsecurity, relforcerowsecurity from pg_class where oid = 'public.seats'::regclass`,
    );
    expect(table).toEqual([{ relrowsecurity: true, relforcerowsecurity: true }]);

    // Names and commands here; what each policy SAYS is pinned, in full, where
    // every policy is — `security-substrate.test.ts`.
    const { rows: policies } = await owner.query(
      `select polname, polcmd::text as cmd from pg_policy
        where polrelid = 'public.seats'::regclass order by polname`,
    );
    expect(policies).toEqual([
      { polname: "seats_self_read", cmd: "r" },
      { polname: "seats_tenant_isolation", cmd: "*" },
    ]);

    const { rows: grants } = await owner.query(
      `select grantee, string_agg(privilege_type, ',' order by privilege_type) as privileges
         from information_schema.role_table_grants
        where table_schema = 'public' and table_name = 'seats'
          and grantee in ('fiamora_app', 'fiamora_chain', 'PUBLIC')
        group by grantee order by grantee`,
    );
    expect(grants).toEqual([{ grantee: "fiamora_app", privileges: "INSERT,SELECT,UPDATE" }]);

    const { rows: constraints } = await owner.query(
      `select conname, pg_get_constraintdef(oid) as def from pg_constraint
        where conrelid = 'public.seats'::regclass and contype in ('f', 'c')
        order by conname`,
    );
    expect(constraints).toEqual([
      { conname: "seats_granted_by_users_id_fk", def: "FOREIGN KEY (granted_by) REFERENCES users(id)" },
      { conname: "seats_revoked_by_users_id_fk", def: "FOREIGN KEY (revoked_by) REFERENCES users(id)" },
      {
        conname: "seats_role_check",
        def: "CHECK ((role = ANY (ARRAY['issuer'::text, 'mediator'::text, 'auditor'::text])))",
      },
      {
        conname: "seats_tenant_asset_fk",
        def: "FOREIGN KEY (tenant_id, asset_id) REFERENCES assets(tenant_id, id)",
      },
      { conname: "seats_tenant_id_tenants_id_fk", def: "FOREIGN KEY (tenant_id) REFERENCES tenants(id)" },
      { conname: "seats_user_id_users_id_fk", def: "FOREIGN KEY (user_id) REFERENCES users(id)" },
    ]);

    const { rows: live } = await owner.query(
      `select indexdef from pg_indexes where schemaname = 'public' and indexname = 'seats_live_key'`,
    );
    expect(live).toEqual([
      {
        indexdef:
          "CREATE UNIQUE INDEX seats_live_key ON public.seats USING btree " +
          "(tenant_id, asset_id, user_id, role) WHERE (revoked_at IS NULL)",
      },
    ]);
  });
});

describe("the desk's lines — what /o/[slug]/desk renders by", () => {
  beforeEach(plantSeats);

  it("lists a desk's assets by name, oldest first, each with its roles in the seats' own order", async () => {
    // By id, or by name, Riverside comes first; by the clock, Walkthrough does.
    // And Martin was granted mediator on A before issuer: the line reads in
    // the order of the roles, not of the grants.
    expect(await listDeskLines(await resolveDesk(PERSON.priya, SLUG.halford))).toEqual([
      { assetId: ASSET.walkthrough, assetName: "Walkthrough Ordinaries", roles: ["mediator"] },
      { assetId: ASSET.riverside, assetName: "Riverside Loan Notes", roles: ["mediator", "auditor"] },
    ]);
    expect(await listDeskLines(await resolveDesk(PERSON.priya, SLUG.abc))).toEqual([
      { assetId: ASSET.cinecity, assetName: "Cinecity Fund units", roles: ["mediator"] },
    ]);
    expect(await listDeskLines(await resolveDesk(PERSON.martin, SLUG.halford))).toEqual([
      { assetId: ASSET.walkthrough, assetName: "Walkthrough Ordinaries", roles: ["issuer", "mediator"] },
      { assetId: ASSET.riverside, assetName: "Riverside Loan Notes", roles: ["mediator"] },
    ]);
    expect(await listDeskLines(await resolveDesk(PERSON.tom, SLUG.halford))).toEqual([
      { assetId: ASSET.walkthrough, assetName: "Walkthrough Ordinaries", roles: ["auditor"] },
    ]);
  });

  it("says why an empty desk is empty, and says nothing on a desk that holds a seat", async () => {
    const ade = await resolveDesk(PERSON.ade, SLUG.abc);
    expect(await listDeskLines(ade)).toEqual([]);
    expect(deskSentence(ade)).toBe(EMPTY_DESK);

    expect(deskSentence(await resolveDesk(PERSON.priya, SLUG.abc))).toBeNull();
    // An owner WITH seats is told nothing either: the sentence is about the
    // desk being empty, not about the membership.
    expect(deskSentence(await resolveDesk(PERSON.martin, SLUG.halford))).toBeNull();
  });

  it("refuses a desk forged to carry another tenant's asset — the read runs under the desk's tenant, and the row is not there", async () => {
    const real = await resolveDesk(PERSON.priya, SLUG.abc);
    const forged: Desk = {
      ...real,
      seats: [...real.seats, { assetId: ASSET.walkthrough, role: "mediator" }],
    };
    expect(await refusalOf(() => listDeskLines(forged))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.priya, SLUG.nowhere)),
    );
  });
});

describe("the strip's rows carry the address — readSeatStrip, for the seats page (desk chore 6, §3.4)", () => {
  beforeEach(plantSeats);

  it("puts each person's address, as users has it, beside the house's name — on the live rows and the revoked, named and unnamed alike", async () => {
    // ONE NAMED PERSON, the rest unnamed: the name is the display name where there is one, else the address; the address is always the address.
    await owner.query(`update users set display_name = 'Martin H.' where id = $1`, [PERSON.martin]);
    try {
      await owner.query(
        `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by, note)
         values ($1, $2, $3, $4, 'auditor', $5, $6, $7, $5, 'engagement ended')`,
        [id("0008", "99"), TENANT.halford, ASSET.riverside, PERSON.tom, PERSON.martin, at(20), at(21)],
      );
      const strip = await readSeatStrip(await resolveDesk(PERSON.martin, SLUG.halford), ASSET.riverside);
      expect(strip.live.map(({ name, email, role }) => ({ name, email, role }))).toEqual([
        { name: "priya@seats-test.invalid", email: "priya@seats-test.invalid", role: "mediator" },
        { name: "priya@seats-test.invalid", email: "priya@seats-test.invalid", role: "auditor" },
        { name: "Martin H.", email: "martin@seats-test.invalid", role: "mediator" },
      ]);
      expect(strip.revoked.map(({ name, email, reason }) => ({ name, email, reason }))).toEqual([
        { name: "tom@seats-test.invalid", email: "tom@seats-test.invalid", reason: "engagement ended" },
      ]);
    } finally {
      await owner.query(`update users set display_name = null where id = $1`, [PERSON.martin]);
    }
  });
});

describe("the legacy path", () => {
  it("10 · the legacy path is gone — the old resolver is exported by nothing and called by no tracked source (desk chore 1)", async () => {
    // Its name, built from parts so this file does not name it.
    const legacy = ["get", "Tenant", "For", "User"].join("");

    // NOT EXPORTED: asked of the module itself, not of a list of its exports.
    const platform = await import("../index");
    expect(legacy in platform, "platform exports the legacy resolver").toBe(false);

    // CALLED BY NOTHING. Asked of the tracked tree, comments stripped, tests
    // set aside as before: a mention in a history comment is not a caller.
    const pattern = new RegExp(`\\b${legacy}\\b`);
    const callers: string[] = [];
    for (const file of trackedSourceFiles()) {
      const relative = path.relative(REPO_ROOT, file);
      if (relative.includes("__tests__")) continue;
      if (pattern.test(code(readFileSync(file, "utf8")))) callers.push(relative);
    }
    expect(callers, "tracked sources naming the legacy resolver").toEqual([]);
  });
});

describe("the sweep", () => {
  it("leaves nothing behind — a check broader than the delete (rule 10)", async () => {
    await sweep();
    // The delete is keyed on this file's ids; the check on its NAMES and on
    // every id under its prefix. A row planted under this namespace that the
    // sweep does not know is found here, and a child of any of them would have
    // refused the delete.
    const { rows } = await owner.query(
      `select (select count(*) from tenants
                where slug like 'seats-test-%' or id::text like '5ea75ea7-%')::int as tenants,
              (select count(*) from marketplaces where slug like 'seats-test-%')::int as marketplaces,
              (select count(*) from users
                where email like '%@seats-test.invalid' or id::text like '5ea75ea7-%')::int as users,
              (select count(*) from seats
                where id::text like '5ea75ea7-%' or tenant_id::text like '5ea75ea7-%'
                   or user_id::text like '5ea75ea7-%' or granted_by::text like '5ea75ea7-%')::int as seats`,
    );
    expect(rows).toEqual([{ tenants: 0, marketplaces: 0, users: 0, seats: 0 }]);
  });
});
