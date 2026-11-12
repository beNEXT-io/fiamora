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
import { appPool, ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { REPO_ROOT, code, trackedSourceFiles } from "@/test/source-scan";
import {
  type AssetSeat,
  type Desk,
  AssetPolicyMissing,
  DeskRefusal,
  InvalidRequestError,
  IssuerSeatRequiresMediatorError,
  OfferingAssetNotOnChainError,
  PolicyActRefusal,
  SeatActRefusal,
  SeatRedeemRefusal,
  createAsset,
  createOffering,
  deskSentence,
  dutiesWarning,
  inviteToSeat,
  listAssetSeats,
  listDeskLines,
  policyHistory,
  policyOf,
  publishOffering,
  readSeatStrip,
  recordPolicy,
  redeemSeatInvitation,
  resolveDesk,
  revokeSeat,
  withdrawSeatInvitation,
} from "../index";
import { type W4Asset, type W4Person, leftOfW4World, plantW4ChainHalf, plantW4World, recordAsOwner, resetPolicies, sweepW4World, w4World } from "@/test/w4-world";
import { UNDER_GATE } from "@/test/gate";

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
    "asset_policies",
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
  // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
  await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);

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

/** THE SECOND KEY AS W4 FOUND IT (R2a): every W4 version carried *the offering decides* — `recordPolicy` takes both keys now. */
const AS_W4_FOUND_IT = { setting: "offering", grounds: [], threshold: null, sample: null } as const;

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

  it("9 · born secure — row security enabled and forced, two policies and the console's read (R1a), the app's three grants and no fourth", async () => {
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
      // SPEC-0005 R1a (0065): the console's read, admitted by a live platform seat — SELECT, as every widening is.
      { polname: "seats_platform_seat_read", cmd: "r" },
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

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0005 W4 — THE ASSET'S DUTIES POLICY, ITS WARNING, THE REFUSAL UNDER
 * FORBID AND THE ISSUER SEAT'S OWN WRITES (the order's stops 1, 2, 5, 6, 7;
 * addendum 1). The duties world (`@/test/w4-world`) under this file's prefix,
 * `d07e4a01` (rule 27): the fixture's seats — Martin issuer and mediator on A,
 * Nadia issuer on B and nothing else.
 * ══════════════════════════════════════════════════════════════════════════ */

const W4 = w4World("d07e4a01");
const W4_TENANT = W4.tenants.halford.id;
const assetOf = (asset: W4Asset) => W4.assets[asset].id;
const tenantOf = (asset: W4Asset) => W4.tenants[W4.assets[asset].tenant].id;
let w4owner: Pool;
/**
 * THE WORLD, PLANTED ONCE FOR EVERY W4 DESCRIBE THAT NEEDS IT — each asks, so one run by name (`-t`) still finds it:
 * a mutation's red must be the assertion's, never a world a skipped describe would have planted.
 */
let w4planted: Promise<void> | undefined;
const w4ready = (): Promise<void> =>
  (w4planted ??= (async () => {
    w4owner = ownerPool();
    await plantW4World(w4owner, W4);
  })());

/** The desk of a W4 person at Halford — the resolver's, never built by hand. */
const deskOf = (person: W4Person, slug = W4.tenants.halford.slug): Promise<Desk> => resolveDesk(W4.people[person].id, slug);

/** The events a policy act wrote on an asset's stream. */
async function policyEvents(asset: W4Asset): Promise<{ type: string; payload: Record<string, unknown> }[]> {
  const { rows } = await w4owner.query(
    `select type, payload from events where tenant_id = $1 and stream = $2 and type = 'AssetPolicyRecorded' order by created_at, id`,
    [tenantOf(asset), `asset:${assetOf(asset)}`],
  );
  return rows;
}

/** How many versions an asset holds. */
async function versionsOf(asset: W4Asset): Promise<number[]> {
  const { rows } = await w4owner.query<{ version: number }>(
    `select version from asset_policies where tenant_id = $1 and asset_id = $2 order by version`,
    [tenantOf(asset), assetOf(asset)],
  );
  return rows.map((row) => row.version);
}

describe("W4 — the asset's duties policy: policyOf, policyHistory, recordPolicy (stops 1 and 2)", () => {
  beforeAll(w4ready);

  beforeEach(async () => {
    await resetPolicies(w4owner, W4);
    await w4owner.query(`delete from events where tenant_id = any($1::uuid[]) and type = 'AssetPolicyRecorded'`, [Object.values(W4.tenants).map((t) => t.id)]);
  });

  it("every planted asset answers v1 permit — the platform's, in its planter's words — and its history is that one row", async () => {
    for (const asset of ["a", "b", "c"] as const) {
      expect(await policyOf(tenantOf(asset), assetOf(asset)), `${asset}'s policy`).toEqual({
        version: 1,
        duties: "permit",
        since: 1,
        referral: AS_W4_FOUND_IT,
        referralSince: 1,
        author: null,
        reason: "the default, written by a test",
        recordedAt: expect.any(Date),
      });
      expect((await policyHistory(tenantOf(asset), assetOf(asset))).map((p) => p.version), `${asset}'s history`).toEqual([1]);
    }
  });

  it("an asset with no row is a broken row — AssetPolicyMissing, never a quiet permit (addendum 1, A)", async () => {
    const bare = W4.id("0004", "0f");
    await w4owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, $4, 'equity_share', 10)`,
      [bare, W4_TENANT, W4.entities.walkthrough.id, `W4 ${W4.nn} Bare Shares`],
    );
    try {
      await expect(policyOf(W4_TENANT, bare)).rejects.toBeInstanceOf(AssetPolicyMissing);
    } finally {
      await w4owner.query(`delete from assets where id = $1`, [bare]);
    }
  });

  it("records the next version with its author and its reason, trimmed; the history newest first; `since` the run's first version; the event on the asset's stream", async () => {
    const desk = await deskOf("martin");
    expect(await recordPolicy(desk, assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "  two firms now share this asset  ", actorUserId: W4.people.martin.id, basedOn: 1 })).toEqual({
      version: 2,
      duties: "forbid",
      referral: AS_W4_FOUND_IT,
    });
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 2, duties: "forbid", since: 2, author: "Martin H.", reason: "two firms now share this asset" });
    // A second forbid is v3 — and it forbids SINCE v2: the run began there.
    await recordPolicy(desk, assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "the auditor asked again", actorUserId: W4.people.martin.id, basedOn: 2 });
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 3, duties: "forbid", since: 2 });
    // An admin records too; permit again starts a run of its own.
    await recordPolicy(await deskOf("rae"), assetOf("a"), { duties: "permit", referral: AS_W4_FOUND_IT, reason: "back to the demo's posture", actorUserId: W4.people.rae.id, basedOn: 3 });
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 4, duties: "permit", since: 4, author: "Rae R." });
    expect((await policyHistory(W4_TENANT, assetOf("a"))).map((p) => [p.version, p.duties, p.author])).toEqual([
      [4, "permit", "Rae R."],
      [3, "forbid", "Martin H."],
      [2, "forbid", "Martin H."],
      [1, "permit", null],
    ]);
    // ONE EVENT PER ACT, on `asset:<id>`, carrying the version, the word, the author and the reason.
    expect(await policyEvents("a")).toEqual([
      { type: "AssetPolicyRecorded", payload: { version: 2, duties: "forbid", referral: AS_W4_FOUND_IT, authorUserId: W4.people.martin.id, reason: "two firms now share this asset" } },
      { type: "AssetPolicyRecorded", payload: { version: 3, duties: "forbid", referral: AS_W4_FOUND_IT, authorUserId: W4.people.martin.id, reason: "the auditor asked again" } },
      { type: "AssetPolicyRecorded", payload: { version: 4, duties: "permit", referral: AS_W4_FOUND_IT, authorUserId: W4.people.rae.id, reason: "back to the demo's posture" } },
    ]);
    // B is untouched: a policy is one asset's.
    expect(await versionsOf("b")).toEqual([1]);
    // AND B'S NEXT IS B'S OWN (W4's review; rule 16): A at v4 is the tenant's highest version — the row an act reading
    // the tenant's policies unfiltered would take — and B, at v1, records its v2.
    const { rows: highest } = await w4owner.query<{ asset_id: string; version: number }>(
      `select asset_id, version from asset_policies where tenant_id = $1 order by version desc limit 2`,
      [W4_TENANT],
    );
    expect(highest.map((row) => [row.asset_id, row.version])).toEqual([
      [assetOf("a"), 4],
      [assetOf("a"), 3],
    ]);
    expect(await recordPolicy(desk, assetOf("b"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "B's own policy", actorUserId: W4.people.martin.id, basedOn: 1 })).toEqual({
      version: 2,
      duties: "forbid",
      referral: AS_W4_FOUND_IT,
    });
    expect(await versionsOf("b")).toEqual([1, 2]);
  });

  it("refuses a form based on a version that is no longer the one in force — PolicyActRefusal('version'), nothing written: a page drawn before another's record never records over it (W4's review)", async () => {
    // Rae's page was drawn at v1; Martin records forbid (v2) before she presses.
    await recordPolicy(await deskOf("martin"), assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "recorded first", actorUserId: W4.people.martin.id, basedOn: 1 });
    for (const basedOn of [1, 3]) {
      await expect(
        recordPolicy(await deskOf("rae"), assetOf("a"), { duties: "permit", referral: AS_W4_FOUND_IT, reason: "a page drawn elsewhere", actorUserId: W4.people.rae.id, basedOn }),
        String(basedOn),
      ).rejects.toMatchObject({ name: "PolicyActRefusal", reason: "version" });
    }
    // A version that is not one is not a form the act understands.
    await expect(
      recordPolicy(await deskOf("rae"), assetOf("a"), { duties: "permit", referral: AS_W4_FOUND_IT, reason: "a reason", actorUserId: W4.people.rae.id, basedOn: 0 }),
    ).rejects.toBeInstanceOf(InvalidRequestError);
    expect(await versionsOf("a")).toEqual([1, 2]);
    expect((await policyEvents("a")).map((event) => event.payload.version)).toEqual([2]);
  });

  it("refuses a blank reason — PolicyActRefusal('reason') — and writes nothing", async () => {
    const desk = await deskOf("martin");
    for (const reason of ["", "   "]) {
      await expect(recordPolicy(desk, assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason, actorUserId: W4.people.martin.id, basedOn: 1 })).rejects.toMatchObject({
        name: "PolicyActRefusal",
        reason: "reason",
      });
    }
    expect(await versionsOf("a")).toEqual([1]);
    expect(await policyEvents("a")).toEqual([]);
  });

  it("refuses a reason under ten characters after trimming — nine, and nine spaces before one letter — PolicyActRefusal('reason'), nothing written; ten admitted (desk chore 10, ruling 3.4)", async () => {
    const desk = await deskOf("martin");
    try {
      for (const reason of ["ninechars", "         x", "  ninechars  "]) {
        await expect(recordPolicy(desk, assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason, actorUserId: W4.people.martin.id, basedOn: 1 }), JSON.stringify(reason)).rejects.toMatchObject({
          name: "PolicyActRefusal",
          reason: "reason",
        });
      }
      expect(await versionsOf("a"), "a reason under the floor wrote nothing").toEqual([1]);
      expect(await policyEvents("a")).toEqual([]);
      expect(await recordPolicy(desk, assetOf("a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: " tenletters ", actorUserId: W4.people.martin.id, basedOn: 1 })).toEqual({ version: 2, duties: "forbid", referral: AS_W4_FOUND_IT });
      expect((await policyEvents("a")).map((event) => event.payload.reason)).toEqual(["tenletters"]);
    } finally {
      await resetPolicies(w4owner, W4);
      await w4owner.query(`delete from events where tenant_id = $1 and stream = $2 and type = 'AssetPolicyRecorded'`, [tenantOf("a"), `asset:${assetOf("a")}`]);
    }
  });

  it("refuses an asset that is not this desk's — another operator's, nobody's, not an id — with the one DeskRefusal, and writes nothing", async () => {
    const desk = await deskOf("martin");
    for (const assetId of [assetOf("c"), W4.id("0004", "ee"), "not-an-id"]) {
      // A REASON PAST THE FLOOR (desk chore 10): the reason is judged before the asset is read, so a short one would answer for the reason.
      await expect(recordPolicy(desk, assetId, { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "a reason of its own", actorUserId: W4.people.martin.id, basedOn: 1 }), assetId).rejects.toBeInstanceOf(DeskRefusal);
    }
    expect(await versionsOf("c")).toEqual([1]);
  });

  it("refuses everyone who is not the owner or an admin — a mediator, the issuer seat, an auditor, a plain member — with the one DeskRefusal", async () => {
    for (const person of ["priya", "nadia", "tom", "lee"] as const) {
      const desk = await deskOf(person);
      await expect(recordPolicy(desk, assetOf(person === "nadia" ? "b" : "a"), { duties: "forbid", referral: AS_W4_FOUND_IT, reason: "a reason", actorUserId: W4.people[person].id, basedOn: 1 }), person).rejects.toBeInstanceOf(
        DeskRefusal,
      );
    }
    expect(await versionsOf("a")).toEqual([1]);
    expect(await versionsOf("b")).toEqual([1]);
  });

  it("two people recording at once: the version's key referees — the second is refused by name, never a silent overwrite", async () => {
    // RACE MADE DETERMINISTIC: the owner holds v2 uncommitted, so the act reads v1 as the highest and its insert of
    // v2 WAITS on the key; it is let go only once the database shows it waiting, and then the key refuses it.
    const held = await w4owner.connect();
    try {
      await held.query("begin");
      await held.query(
        `insert into asset_policies (tenant_id, asset_id, version, duties, author_user_id, reason) values ($1, $2, 2, 'forbid', $3, 'the first to press')`,
        [W4_TENANT, assetOf("a"), W4.people.rae.id],
      );
      // `basedOn` 1, the version this act reads: the held v2 is uncommitted, so only the key can refuse it.
      const act = recordPolicy(await deskOf("martin"), assetOf("a"), { duties: "permit", referral: AS_W4_FOUND_IT, reason: "the second to press", actorUserId: W4.people.martin.id, basedOn: 1 });
      const outcome = act.then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
      for (let tries = 0; ; tries++) {
        const { rows } = await w4owner.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and query ilike '%asset_policies%' and pid <> pg_backend_pid()`,
        );
        if ((rows[0]?.n ?? 0) > 0) break;
        // BOUNDED INSIDE THE TEST'S OWN TIMEOUT: a regression that never waits fails here, and `finally` rolls back.
        if (tries > 40) throw new Error("the act never waited on the version's key");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await held.query("commit");
      const settled = await outcome;
      expect("error" in settled ? settled.error : settled.value).toMatchObject({ name: "PolicyActRefusal", reason: "version" });
    } finally {
      await held.query("rollback").catch(() => {});
      held.release();
    }
    expect((await policyHistory(W4_TENANT, assetOf("a"))).map((p) => [p.version, p.reason])).toEqual([
      [2, "the first to press"],
      [1, "the default, written by a test"],
    ]);
    expect(await policyEvents("a")).toEqual([]);
  }, 15_000);

  it("createAsset writes v1 in the asset's own transaction — permit, the recorder, the default (stop 1)", async () => {
    const { assetId } = await createAsset({
      tenantId: W4_TENANT,
      actorUserId: W4.people.martin.id,
      legalEntityId: W4.entities.walkthrough.id,
      name: `W4 ${W4.nn} Created Shares`,
      instrumentType: "equity_share",
      totalSupply: 10n,
    });
    try {
      expect(await policyOf(W4_TENANT, assetId)).toMatchObject({ version: 1, duties: "permit", since: 1, author: "Martin H.", reason: "the default" });
    } finally {
      await w4owner.query(`delete from asset_policies where asset_id = $1`, [assetId]);
      await w4owner.query(`delete from events where tenant_id = $1 and stream = $2`, [W4_TENANT, `asset:${assetId}`]);
      await w4owner.query(`delete from assets where id = $1`, [assetId]);
    }
  });
});

/**
 * SPEC-0005 R2a — THE SECOND KEY ON THE RECORD (stop 2 (a); rulings 3.1, 3.2): `recordPolicy` takes both keys in one
 * version and judges the referral before it writes — the agent refused by name until R2b, every other shape it does
 * not understand refused as `referral` — and `policyOf` reads the referral with its own run (`referralSince`).
 */
describe("R2a — the second key on the record: recordPolicy judges the referral, policyOf reads it", () => {
  beforeAll(w4ready);

  beforeEach(async () => {
    await resetPolicies(w4owner, W4);
    await w4owner.query(`delete from events where tenant_id = any($1::uuid[]) and type = 'AssetPolicyRecorded'`, [Object.values(W4.tenants).map((t) => t.id)]);
  });

  const grounds = (posted: string[], threshold: bigint | null, sample: number | null) => ({ setting: "grounds" as const, grounds: posted, threshold, sample });
  const record = async (referral: { setting: "every" | "offering" | "grounds" | "agent"; grounds: readonly string[]; threshold: bigint | null; sample: number | null }, basedOn = 1, duties: "permit" | "forbid" = "permit") =>
    recordPolicy(await deskOf("martin"), assetOf("a"), { duties, referral, reason: "first-time and large ones to a person", actorUserId: W4.people.martin.id, basedOn });

  it("records both keys in one version — the grounds kept in their order, the threshold in minor units, the sample — and the event carries the threshold as its digits", async () => {
    expect(await record(grounds(["sample", "first-time", "threshold"], 25_000n, 20))).toEqual({
      version: 2,
      duties: "permit",
      referral: { setting: "grounds", grounds: ["first-time", "threshold", "sample"], threshold: 25_000n, sample: 20 },
    });
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({
      version: 2,
      duties: "permit",
      since: 1,
      referral: { setting: "grounds", grounds: ["first-time", "threshold", "sample"], threshold: 25_000n, sample: 20 },
      referralSince: 2,
    });
    const { rows } = await w4owner.query(
      `select referral, referral_grounds, referral_threshold::text as threshold, referral_sample from asset_policies where asset_id = $1 and version = 2`,
      [assetOf("a")],
    );
    expect(rows).toEqual([{ referral: "grounds", referral_grounds: ["first-time", "threshold", "sample"], threshold: "25000", referral_sample: 20 }]);
    expect((await policyEvents("a")).map((event) => event.payload.referral)).toEqual([
      { setting: "grounds", grounds: ["first-time", "threshold", "sample"], threshold: "25000", sample: 20 },
    ]);
  });

  it("`referralSince` is the referral's own run: the duties changed and the referral kept keeps it; a referral changed begins its own", async () => {
    await record(grounds(["first-time"], null, null));
    await record(grounds(["first-time"], null, null), 2, "forbid");
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 3, since: 3, referralSince: 2 });
    await record({ setting: "every", grounds: [], threshold: null, sample: null }, 3, "forbid");
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 4, since: 3, referral: { setting: "every" }, referralSince: 4 });
  });

  it("R2b: RECORDS THE AGENT — level 3, with its conditions — and refuses it with none, as level 2 is refused (0070's CHECK under either)", async () => {
    // THE DECOY FIRST (rule 20): level 3 with no condition is the conditions' refusal, nothing written.
    await expect(record({ setting: "agent", grounds: [], threshold: null, sample: null })).rejects.toMatchObject({ name: "PolicyActRefusal", reason: "referral" });
    expect(await versionsOf("a")).toEqual([1]);
    // THEN LEVEL 3 RECORDED: its conditions kept, in their order, the version and its event.
    expect(await record({ setting: "agent", grounds: ["threshold", "first-time"], threshold: 50n, sample: null })).toMatchObject({
      version: 2,
      referral: { setting: "agent", grounds: ["first-time", "threshold"], threshold: 50n, sample: null },
    });
    expect(await policyOf(W4_TENANT, assetOf("a"))).toMatchObject({ version: 2, referral: { setting: "agent", grounds: ["first-time", "threshold"] } });
    expect(await versionsOf("a")).toEqual([1, 2]);
  });

  it("refuses every referral it does not understand — PolicyActRefusal('referral') — before anything is written", async () => {
    const refused: [string, Parameters<typeof record>[0]][] = [
      ["the policy's grounds with none ticked", grounds([], null, null)],
      ["a ground under the offering", { setting: "offering", grounds: ["first-time"], threshold: null, sample: null }],
      ["a threshold under every subscription", { setting: "every", grounds: [], threshold: 10n, sample: null }],
      ["the threshold's ground with no number", grounds(["threshold"], null, null)],
      ["a threshold without its ground", grounds(["first-time"], 10n, null)],
      ["a threshold of nothing", grounds(["threshold"], 0n, null)],
      ["a threshold below nothing", grounds(["threshold"], -5n, null)],
      // R2a's REVIEW: one past the column's bound, judged by the module and not only by the page's parser.
      ["a threshold past the column", grounds(["threshold"], 9_223_372_036_854_775_808n, null)],
      ["a sample of one in one", grounds(["sample"], null, 1)],
      ["the sample's ground with no number", grounds(["sample"], null, null)],
      ["a sample without its ground", grounds(["first-time"], null, 20)],
      ["a ground nobody declared", grounds(["weekday"], null, null)],
      ["a ground twice", grounds(["first-time", "first-time"], null, null)],
    ];
    for (const [why, referral] of refused) {
      await expect(record(referral), why).rejects.toMatchObject({ name: "PolicyActRefusal", reason: "referral" });
    }
    expect(await versionsOf("a")).toEqual([1]);
    expect(await policyEvents("a")).toEqual([]);
  });

  it("admits every subscription to a person, and the offering decides again — no grounds, no numbers", async () => {
    expect((await record({ setting: "every", grounds: [], threshold: null, sample: null })).referral).toEqual({ setting: "every", grounds: [], threshold: null, sample: null });
    expect((await record(AS_W4_FOUND_IT, 2)).referral).toEqual(AS_W4_FOUND_IT);
    expect(await versionsOf("a")).toEqual([1, 2, 3]);
  });
});

describe("W4 — the warning's one function: dutiesWarning (stop 5)", () => {
  beforeAll(w4ready);
  const permit = { version: 1, duties: "permit" as const, since: 1, referral: { setting: "offering" as const, grounds: [], threshold: null, sample: null }, referralSince: 1, author: null, reason: "the default", recordedAt: new Date(0) };
  const forbid = { version: 3, duties: "forbid" as const, since: 2, referral: { setting: "offering" as const, grounds: [], threshold: null, sample: null }, referralSince: 1, author: "Martin H.", reason: "two firms", recordedAt: new Date(0) };

  it("names each person holding the issuer and mediator seats on the asset, under the policy's word — the reader as `you`", async () => {
    const seatsOnA = await listAssetSeats(await deskOf("martin"), assetOf("a"));
    expect(dutiesWarning(permit, seatsOnA, W4.people.martin.id)).toEqual({
      duties: "permit",
      since: 1,
      people: [{ userId: W4.people.martin.id, name: "Martin H.", you: true }],
    });
    expect(dutiesWarning(forbid, seatsOnA, W4.people.priya.id)).toEqual({
      duties: "forbid",
      since: 2,
      people: [{ userId: W4.people.martin.id, name: "Martin H.", you: false }],
    });
  });

  it("is null where no one holds both — B, whose issuer is Nadia and whose mediators are others; an auditor's seat conflicts with nothing", async () => {
    const seatsOnB = await listAssetSeats(await deskOf("martin"), assetOf("b"));
    expect(dutiesWarning(permit, seatsOnB, W4.people.martin.id)).toBeNull();
    expect(dutiesWarning(forbid, seatsOnB, W4.people.martin.id)).toBeNull();
    const issuerAndAuditor: AssetSeat[] = [{ userId: "u-1", name: "Ivy I.", roles: ["issuer", "auditor"] }];
    expect(dutiesWarning(permit, issuerAndAuditor, "u-1")).toBeNull();
  });

  it("one entry per person where two overlap, in the seats' order", () => {
    const two: AssetSeat[] = [
      { userId: "u-1", name: "Ivy I.", roles: ["issuer", "mediator"] },
      { userId: "u-2", name: "Jo J.", roles: ["mediator"] },
      { userId: "u-3", name: "Kai K.", roles: ["issuer", "mediator", "auditor"] },
    ];
    expect(dutiesWarning(permit, two, "u-3")?.people).toEqual([
      { userId: "u-1", name: "Ivy I.", you: false },
      { userId: "u-3", name: "Kai K.", you: true },
    ]);
  });
});

describe("W4 — under forbid, an invitation or an acceptance that would make one person issuer and mediator is refused (stop 6)", () => {
  beforeAll(w4ready);
  beforeEach(async () => {
    await resetPolicies(w4owner, W4);
    await w4owner.query(`delete from seat_invitations where tenant_id = any($1::uuid[])`, [Object.values(W4.tenants).map((t) => t.id)]);
    // ONLY THE WORLD'S NINE SEATS: an acceptance a regression admitted leaves none behind for the next test (rule 10).
    await w4owner.query(`delete from seats where tenant_id = any($1::uuid[]) and not (id = any($2::uuid[]))`, [
      Object.values(W4.tenants).map((t) => t.id),
      Object.values(W4.seatIds),
    ]);
  });

  const invite = async (asset: W4Asset, email: string, role: "issuer" | "mediator" | "auditor") =>
    inviteToSeat(await deskOf("martin"), { actorUserId: W4.people.martin.id, assetId: assetOf(asset), email, role });

  const pendingFor = async (email: string) =>
    (await w4owner.query(`select role, state from seat_invitations where email = $1 order by invited_at`, [email])).rows;

  it("admits both directions under permit — A's mediator to A's issuer seat, B's issuer to B's mediator seat", async () => {
    await expect(invite("a", W4.people.priya.email, "issuer")).resolves.toMatchObject({ invitationId: expect.any(String) });
    await expect(invite("b", W4.people.nadia.email, "mediator")).resolves.toMatchObject({ invitationId: expect.any(String) });
  });

  it("refuses both directions under forbid, by the policy's reason — the mediator invited to issue, the issuer invited to mediate — and writes nothing", async () => {
    await recordAsOwner(w4owner, W4, "a", "forbid", "a real operator's posture");
    await recordAsOwner(w4owner, W4, "b", "forbid", "a real operator's posture");
    await expect(invite("a", W4.people.priya.email, "issuer")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "duties" });
    await expect(invite("b", W4.people.nadia.email, "mediator")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "duties" });
    // The address decides, as `held` decides it: the invitee's case is not the act's to guess.
    await expect(invite("b", W4.people.priya.email.toUpperCase(), "issuer")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "duties" });
    expect(await pendingFor(W4.people.priya.email)).toEqual([]);
    expect(await pendingFor(W4.people.nadia.email)).toEqual([]);
  });

  it("never refuses an auditor's seat, and never a person with no counterpart seat — under forbid", async () => {
    await recordAsOwner(w4owner, W4, "a", "forbid", "a real operator's posture");
    // Martin holds both on A already: the auditor's seat conflicts with nothing.
    await expect(invite("a", W4.people.martin.email, "auditor")).resolves.toMatchObject({ invitationId: expect.any(String) });
    // Tom audits A and holds nothing else: the mediator's seat makes no overlap.
    await expect(invite("a", W4.people.tom.email, "mediator")).resolves.toMatchObject({ invitationId: expect.any(String) });
    // Somebody new.
    await expect(invite("a", `newcomer@${W4.domain}`, "issuer")).resolves.toMatchObject({ invitationId: expect.any(String) });
  });

  it("refuses the acceptance with the policy as it stands THEN — minted under permit, forbid recorded between the mint and the redeem — and leaves the invitation pending", async () => {
    const minted = await invite("b", W4.people.priya.email, "issuer");
    await recordAsOwner(w4owner, W4, "b", "forbid", "recorded after the mint");
    try {
      await expect(
        redeemSeatInvitation({ token: minted.token, userId: W4.people.priya.id, email: W4.people.priya.email }),
      ).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "duties" });
      expect(await pendingFor(W4.people.priya.email)).toEqual([{ role: "issuer", state: "pending" }]);
      const { rows } = await w4owner.query(`select count(*)::int as n from seats where user_id = $1 and asset_id = $2 and role = 'issuer'`, [W4.people.priya.id, assetOf("b")]);
      expect(rows).toEqual([{ n: 0 }]);
    } finally {
      // RULE 10: A REGRESSION HERE WRITES A SEAT — whatever the act did, the world leaves this test as it entered it:
      // the invitation first, which names the seat it became; then the seat.
      await w4owner.query(`delete from seat_invitations where id = $1`, [minted.invitationId]);
      await w4owner.query(`delete from seats where user_id = $1 and asset_id = $2 and role = 'issuer'`, [W4.people.priya.id, assetOf("b")]);
    }
  });

  it("admits the acceptance under permit — the control: the same invitation, the same person, a seat written", async () => {
    const minted = await invite("b", W4.people.priya.email, "issuer");
    try {
      await expect(redeemSeatInvitation({ token: minted.token, userId: W4.people.priya.id, email: W4.people.priya.email })).resolves.toMatchObject({ created: true });
    } finally {
      await w4owner.query(`delete from seat_invitations where id = $1`, [minted.invitationId]);
      await w4owner.query(`delete from seats where user_id = $1 and asset_id = $2 and role = 'issuer'`, [W4.people.priya.id, assetOf("b")]);
    }
  });

  it("asks about THIS asset alone — A forbids, B permits: the policy read and the seats read are the asset's own (W4's review; rule 16)", async () => {
    await recordAsOwner(w4owner, W4, "a", "forbid", "A alone forbids");
    // THE DECOY WINS: A's v2 is the tenant's one highest version — the row a policy read without its asset would take.
    const { rows: highest } = await w4owner.query<{ asset_id: string; version: number }>(
      `select asset_id, version from asset_policies where tenant_id = $1 order by version desc limit 2`,
      [W4_TENANT],
    );
    expect(highest.map((row) => [row.asset_id, row.version])).toEqual([
      [assetOf("a"), 2],
      [expect.any(String), 1],
    ]);
    // B permits: Nadia, B's issuer, invited to mediate on B is admitted — A's forbid is not B's.
    await expect(invite("b", W4.people.nadia.email, "mediator")).resolves.toMatchObject({ invitationId: expect.any(String) });
    // A forbids, but Nadia's issuer seat is B's: invited to mediate on A she makes no overlap there, and is admitted —
    // a seats read without its asset would find her among the tenant's issuers and refuse her.
    await expect(invite("a", W4.people.nadia.email, "mediator")).resolves.toMatchObject({ invitationId: expect.any(String) });
    // THE CONTROL: A forbids in earnest — Priya, A's mediator, invited to A's issuer seat is refused.
    await expect(invite("a", W4.people.priya.email, "issuer")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "duties" });
  });

  it("two acceptances at once cannot make the overlap — the second waits on the asset, then reads the first's seat and is refused (W4's review)", async () => {
    await recordAsOwner(w4owner, W4, "b", "forbid", "B forbids");
    // Lee holds no seat anywhere: under forbid both of his invitations are admitted — one per role, so both can be pending.
    const issuer = await invite("b", W4.people.lee.email, "issuer");
    const mediator = await invite("b", W4.people.lee.email, "mediator");
    const held = await w4owner.connect();
    try {
      // RACE MADE DETERMINISTIC: while this transaction holds `seats`, an acceptance gets as far as its write and waits
      // there. Without the asset's lock both get that far having read no counterpart — and both would write.
      await held.query("begin");
      await held.query("lock table seats in share row exclusive mode");
      const outcomes = [issuer, mediator].map((minted) =>
        redeemSeatInvitation({ token: minted.token, userId: W4.people.lee.id, email: W4.people.lee.email }).then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        ),
      );
      for (let tries = 0; ; tries++) {
        const { rows } = await w4owner.query<{ n: number }>(
          `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
        );
        if ((rows[0]?.n ?? 0) >= 2) break;
        // BOUNDED INSIDE THE TEST'S OWN TIMEOUT: an acceptance that never waits fails here, and `finally` lets go.
        if (tries > 40) throw new Error("the two acceptances never both waited");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await held.query("commit");
      const settled = await Promise.all(outcomes);
      expect(settled.filter((outcome) => "value" in outcome)).toHaveLength(1);
      expect(settled.flatMap((outcome) => ("error" in outcome ? [outcome.error] : []))).toEqual([
        expect.objectContaining({ name: "SeatRedeemRefusal", reason: "duties" }),
      ]);
      const { rows } = await w4owner.query(`select count(*)::int as n from seats where user_id = $1 and asset_id = $2 and revoked_at is null`, [
        W4.people.lee.id,
        assetOf("b"),
      ]);
      expect(rows).toEqual([{ n: 1 }]);
    } finally {
      await held.query("rollback").catch(() => {});
      held.release();
      // RULE 10: A REGRESSION HERE WRITES TWO SEATS — the invitations first, which name the seats they became; then the seats.
      await w4owner.query(`delete from seat_invitations where id = any($1::uuid[])`, [[issuer.invitationId, mediator.invitationId]]);
      await w4owner.query(`delete from seats where user_id = $1 and asset_id = $2`, [W4.people.lee.id, assetOf("b")]);
    }
  }, 15_000);

  it("the classes are the seats' own — SeatActRefusal and SeatRedeemRefusal, whose reasons the pages map", () => {
    expect(new SeatActRefusal("duties").reason).toBe("duties");
    expect(new SeatRedeemRefusal("duties").reason).toBe("duties");
    expect(new PolicyActRefusal("version").reason).toBe("version");
  });
});

describe.runIf(UNDER_GATE)("W4 — the issuer seat's own writes, the platform's half: a membership OR a live issuer seat on the asset (stop 7; addendum 1, B; addendum 2, B and D) — under the gate only: A and B publish on chain, their ids planted under the gate (desk chore 10)", () => {
  const draft = (asset: "a" | "b") => ({
    tenantId: W4_TENANT,
    actorUserId: "",
    assetId: assetOf(asset),
    marketplaceId: W4.venue.id,
    name: `W4 ${W4.nn} ${asset.toUpperCase()} by the seat`,
    pricePerToken: "1.00",
    tokensOffered: 10n,
  });

  beforeAll(async () => {
    await w4ready();
    // A AND B ON CHAIN (desk chore 10): every publish below stands on a complete chain half, so each refuses or admits
    // for its own reason — the standing, R-55 — and not for the asset's.
    await plantW4ChainHalf(w4owner, W4, "a");
    await plantW4ChainHalf(w4owner, W4, "b");
  });
  afterAll(async () => {
    await w4owner.query(`delete from events where tenant_id = $1 and stream like 'offering:%'`, [W4_TENANT]);
    await w4owner.query(`delete from offerings where tenant_id = $1 and name like '% by the seat'`, [W4_TENANT]);
    await w4owner.query(`delete from chain_assets where asset_id = any($1::uuid[])`, [[assetOf("a"), assetOf("b")]]);
  });

  it("admits the issuer seat with no membership to draft on its own asset — and refuses it on another, and refuses a mediator's seat", async () => {
    await expect(createOffering({ ...draft("b"), actorUserId: W4.people.nadia.id })).resolves.toMatchObject({ offeringId: expect.any(String) });
    await expect(createOffering({ ...draft("a"), actorUserId: W4.people.nadia.id, name: `W4 ${W4.nn} A wrong by the seat` })).rejects.toBeInstanceOf(InvalidRequestError);
    await expect(createOffering({ ...draft("b"), actorUserId: W4.people.priya.id, name: `W4 ${W4.nn} B mediator by the seat` })).rejects.toBeInstanceOf(InvalidRequestError);
  });

  /** A publish of a W4 draft by a W4 person, the requirement as asked. */
  const publishAs = (person: W4Person, asset: "a" | "b", mediatorRequired: boolean) =>
    publishOffering({
      tenantId: W4_TENANT,
      actorUserId: W4.people[person].id,
      offeringId: W4.drafts[asset].id,
      rulesetVersion: W4.ruleset.version,
      mediatorRequired,
      mediatorRequirementReason: mediatorRequired ? "review every subscription" : "no review asked",
    });
  /** The draft's row as the act left it, and whether its stream holds an `OfferingPublished`. */
  const pinned = async (asset: "a" | "b") => {
    const { rows } = await w4owner.query(`select status, mediator_required from offerings where id = $1`, [W4.drafts[asset].id]);
    const { rows: events } = await w4owner.query(`select 1 from events where tenant_id = $1 and stream = $2 and type = 'OfferingPublished'`, [
      W4_TENANT,
      `offering:${W4.drafts[asset].id}`,
    ]);
    return { ...rows[0], published: events.length };
  };

  it("R-55 (addendum 2, D): the issuer seat alone publishing *not required* is refused by name — the draft still a draft, nothing written; a plain member who holds the seat is held to it too", async () => {
    await expect(publishAs("nadia", "b", false)).rejects.toBeInstanceOf(IssuerSeatRequiresMediatorError);
    expect(await pinned("b")).toEqual({ status: "draft", mediator_required: false, published: 0 });
    // A PLAIN MEMBER HOLDING THE SEAT is admitted to the act by the seat — the action's gate's own reason — and so is
    // held to the seat's rule: the ruling names the owner or an admin, never a membership of any role.
    const leeSeat = W4.id("0005", "e1");
    await w4owner.query(`insert into seats (id, tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, 'issuer', $5)`, [
      leeSeat,
      W4_TENANT,
      assetOf("b"),
      W4.people.lee.id,
      W4.people.martin.id,
    ]);
    try {
      await expect(publishAs("lee", "b", false)).rejects.toBeInstanceOf(IssuerSeatRequiresMediatorError);
      expect(await pinned("b")).toEqual({ status: "draft", mediator_required: false, published: 0 });
    } finally {
      await w4owner.query(`delete from seats where id = $1`, [leeSeat]);
    }
  });

  it("desk chore 10 (R-56): the issuer seat's *required* publish on B with B off chain is refused by name — the asset's fact, the seat's standing notwithstanding; the draft still a draft", async () => {
    await w4owner.query(`delete from chain_assets where asset_id = $1`, [assetOf("b")]);
    try {
      await expect(publishAs("nadia", "b", true)).rejects.toBeInstanceOf(OfferingAssetNotOnChainError);
      expect(await pinned("b")).toEqual({ status: "draft", mediator_required: false, published: 0 });
    } finally {
      await plantW4ChainHalf(w4owner, W4, "b");
    }
  });

  it("admits the issuer seat to publish its own asset's draft *required* — the requirement pinned — and refuses a mediator's seat; the owner's membership as ever", async () => {
    await expect(publishAs("priya", "b", true)).rejects.toBeInstanceOf(InvalidRequestError);
    await expect(publishAs("nadia", "a", true)).rejects.toBeInstanceOf(InvalidRequestError);
    await expect(publishAs("nadia", "b", true)).resolves.toMatchObject({ offeringId: W4.drafts.b.id, rulesetVersion: W4.ruleset.version, mediatorRequired: true });
    expect(await pinned("b")).toEqual({ status: "live", mediator_required: true, published: 1 });
  });

  it("R-55: the owner — who holds A's issuer seat too — publishes *not required*, admitted: a member who also holds the seat is the operator", async () => {
    await expect(publishAs("martin", "a", false)).resolves.toMatchObject({ offeringId: W4.drafts.a.id, mediatorRequired: false });
    expect(await pinned("a")).toEqual({ status: "live", mediator_required: false, published: 1 });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * DESK CHORE 10 — A REASON IS AT LEAST TEN CHARACTERS (stop 4; ruling 3.4):
 * the revoke's and the withdraw's, as the policy's above — nine refused by
 * name, nine spaces before one letter refused (the trim first), ten admitted.
 * A seat and an invitation of their own, so a regression ends nothing the
 * world's other describes stand on.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("desk chore 10 — the revoke's and the withdraw's reason is at least ten characters after trimming (ruling 3.4)", () => {
  const FLOOR_SEAT = W4.id("0005", "e3");
  const FLOOR_ADDRESS = `floor@${W4.domain}`;
  beforeAll(w4ready);
  afterAll(async () => {
    await w4owner.query(`delete from seats where id = $1`, [FLOOR_SEAT]);
    await w4owner.query(`delete from seat_invitations where tenant_id = $1 and email = $2`, [W4_TENANT, FLOOR_ADDRESS]);
  });

  it("revoke: nine and spaces-then-a-letter refused by name, the seat still live; ten admitted, the trimmed reason its note", async () => {
    await w4owner.query(`insert into seats (id, tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, 'auditor', $5)`, [
      FLOOR_SEAT,
      W4_TENANT,
      assetOf("b"),
      W4.people.tom.id,
      W4.people.martin.id,
    ]);
    const desk = await deskOf("martin");
    const revoke = (reason: string) => revokeSeat(desk, { actorUserId: W4.people.martin.id, assetId: assetOf("b"), seatId: FLOOR_SEAT, reason });
    for (const reason of ["ninechars", "         x"]) {
      await expect(revoke(reason), JSON.stringify(reason)).rejects.toMatchObject({ name: "SeatActRefusal", reason: "reason" });
    }
    expect((await w4owner.query(`select revoked_at, note from seats where id = $1`, [FLOOR_SEAT])).rows, "the seat is still live").toEqual([{ revoked_at: null, note: null }]);
    await revoke(" tenletters ");
    expect((await w4owner.query(`select note from seats where id = $1 and revoked_at is not null`, [FLOOR_SEAT])).rows).toEqual([{ note: "tenletters" }]);
  });

  it("withdraw: nine and spaces-then-a-letter refused by name, the invitation still pending; ten admitted", async () => {
    const desk = await deskOf("martin");
    const { invitationId } = await inviteToSeat(desk, { actorUserId: W4.people.martin.id, assetId: assetOf("b"), email: FLOOR_ADDRESS, role: "auditor" });
    const withdraw = (reason: string) => withdrawSeatInvitation(desk, { actorUserId: W4.people.martin.id, assetId: assetOf("b"), invitationId, reason });
    for (const reason of ["ninechars", "         x"]) {
      await expect(withdraw(reason), JSON.stringify(reason)).rejects.toMatchObject({ name: "SeatActRefusal", reason: "reason" });
    }
    expect((await w4owner.query(`select state from seat_invitations where id = $1`, [invitationId])).rows, "still pending").toEqual([{ state: "pending" }]);
    await withdraw(" tenletters ");
    expect((await w4owner.query(`select state, withdrawn_reason from seat_invitations where id = $1`, [invitationId])).rows).toEqual([
      { state: "withdrawn", withdrawn_reason: "tenletters" },
    ]);
  });
});

describe("W4 — the sweep", () => {
  it("leaves nothing of the duties world behind — a check broader than the delete (rule 10)", async () => {
    await w4ready();
    await sweepW4World(w4owner, W4);
    expect(await leftOfW4World(w4owner, W4)).toEqual({ tenants: 0, users: 0, policies: 0 });
    await w4owner.end();
  });
});
