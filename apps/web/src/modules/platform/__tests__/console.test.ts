/**
 * SPEC-0005 R1a — THE CONSOLE'S MODULE: the platform seat, the reads it admits,
 * an operator made from the console in one transaction (the order's stops 2
 * and 4; addendum 1, B, C).
 *
 * THE DECOYS ARE THE OTHER OPERATOR'S ROWS AND ONE'S OWN. Under `withUser`
 * alone an owner with no platform seat reads none of either operator's rows —
 * not even their own, because the console does not know which is theirs; a
 * person whose seat is revoked, the same; a seated person reads both. The
 * events table carries a second event in the made operator's tenant, of
 * another type: the console's read is narrowed to `TenantCreated`, so it must
 * stay unread. Two's tenant takes the LOWER id and the earlier name while One
 * is the older, so a list ordered by anything but age reads Two first.
 *
 * WRITES ARE ATTEMPTED where the refusal is the assertion — the seated
 * person's INSERT into an operator's table under `withUser` alone, and (the
 * review pass) every forged grant and rewritten revocation of a platform seat —
 * inside a transaction that always rolls back, and counted after: zero, the
 * seats' history the same (rule 10).
 *
 * The one transaction's fault is `console-atomic.test.ts`'s, which stands the
 * ledger's writer in for a failing one; nothing here is stood in for.
 *
 * This file's own namespace (rule 27): ids `c0a501e0-…`, slugs
 * `r1a-console-…`, addresses `…@r1a-console.invalid`, on-chain ids from
 * `ON_CHAIN_SPANS.console`.
 */
import type { Pool } from "pg";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withUser } from "@/db";
import { ON_CHAIN_SPANS, appPool, ownerPool, plantChainHalf, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import {
  ConsoleRefusal,
  DeskRefusal,
  InvalidRequestError,
  NO_PLATFORM_SEAT,
  OperatorRefusal,
  createOperator,
  getOrCreateUserFromOidc,
  landingFor,
  landingOf,
  listJobSubjects,
  listJobs,
  listOperators,
  listPlatformSeats,
  listStanding,
  readConsoleHome,
  readOperator,
  resolveConsole,
  resolveDesk,
} from "@/modules/platform";

const id = (group: string, n: string) => `c0a501e0-${group}-4000-8000-0000000000${n}`;

// Two takes the LOWER id and the earlier name; One is the older operator.
const TENANT = { one: id("0001", "02"), two: id("0001", "01") };
const SLUG = { one: "r1a-console-one", two: "r1a-console-two" };
const NAME = { one: "R1a Console One Ltd", two: "R1a Console ABC Ltd" };
const PERSON = {
  /** One's owner — no platform seat. */
  olu: id("0002", "01"),
  /** Two's owner — no platform seat. */
  tia: id("0002", "02"),
  /** Platform staff: a live platform seat and nothing else. */
  sam: id("0002", "03"),
  /** A platform seat, revoked — and a desk seat at One, revoked. */
  rex: id("0002", "04"),
  /** A member at One AND a live platform seat — the combined case. */
  kim: id("0002", "05"),
  /** A live mediator's seat at One. */
  may: id("0002", "06"),
  /** Nobody: no row anywhere. */
  nia: id("0002", "07"),
};
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@r1a-console.invalid`])) as Record<keyof typeof PERSON, string>;
const DISPLAY = { olu: "Olu A.", tia: "Tia B.", sam: "Sam F.", kim: "Kim C." } as const;
const ENTITY = { one: id("0003", "01"), two: id("0003", "02") };
const ASSET = { oneA: id("0004", "01"), oneB: id("0004", "02"), twoA: id("0004", "03") };
const MARKET = id("0005", "01");
/** The held case's settlement, planted under the gate (addendum 1, A). */
const HELD = id("0006", "01");
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

const T0 = Date.parse("2026-10-01T09:00:00.000Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
/** When Sam made Two, by its `TenantCreated`. */
const TWO_MADE_AT = at(61);

let owner: Pool;
let started: Date;

/** Every tenant this file touched: its own two, and every one `createOperator` made under its slug prefix. */
async function tenantsOfThisFile(): Promise<string[]> {
  const { rows } = await owner.query(`select id from tenants where slug like 'r1a-console-%' or id = any($1::uuid[])`, [TENANTS]);
  return [...new Set([...TENANTS, ...rows.map((row: { id: string }) => row.id)])];
}

async function sweep(): Promise<void> {
  const all = await tenantsOfThisFile();
  for (const table of [
    "events",
    "chain_mediation_hands",
    "chain_jobs",
    "chain_settlements",
    "chain_assets",
    "seats",
    "marketplaces",
    "asset_policies",
    "assets",
    "legal_entities",
    "memberships",
  ]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [all]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [all]);
  await owner.query(
    `delete from platform_seats where user_id in (select id from users where email like '%@r1a-console.invalid')
        or user_id = any($1::uuid[])`,
    [PEOPLE],
  );
  await owner.query(`delete from users where email like '%@r1a-console.invalid' or id = any($1::uuid[])`, [PEOPLE]);
}

/** Rows `createOperator` would write — counted broadly, before and after a refusal. */
async function census() {
  const { rows } = await owner.query(
    `select (select count(*) from tenants)::int as tenants,
            (select count(*) from memberships)::int as memberships,
            (select count(*) from users)::int as users,
            (select count(*) from events where type = 'TenantCreated')::int as created`,
  );
  return rows[0] as { tenants: number; memberships: number; users: number; created: number };
}

/** THIS file's two tenants as an SQL list — each id its own parameter. */
const OURS = sql.join(
  TENANTS.map((tenantId) => sql`${tenantId}::uuid`),
  sql`, `,
);

/** What `withUser(person)` reads of THIS file's two operators, table by table. */
async function readAs(person: keyof typeof PERSON) {
  return withUser(PERSON[person], async (tx) => {
    const count = async (query: ReturnType<typeof sql>) => ((await tx.execute(query)).rows[0] as { n: number }).n;
    return {
      tenants: await count(sql`select count(*)::int as n from tenants where id in (${OURS})`),
      memberships: await count(sql`select count(*)::int as n from memberships where tenant_id in (${OURS})`),
      marketplaces: await count(sql`select count(*)::int as n from marketplaces where tenant_id in (${OURS})`),
      assets: await count(sql`select count(*)::int as n from assets where tenant_id in (${OURS})`),
      seats: await count(sql`select count(*)::int as n from seats where tenant_id in (${OURS})`),
      chainJobs: await count(sql`select count(*)::int as n from chain_jobs where tenant_id in (${OURS})`),
      // CONSOLE CHORE 1, ADDENDUM 3, D (0067): the settlements — One's held case, planted under the gate.
      settlements: await count(sql`select count(*)::int as n from chain_settlements where tenant_id in (${OURS})`),
      created: await count(sql`select count(*)::int as n from events where tenant_id in (${OURS}) and type = 'TenantCreated'`),
      otherEvents: await count(sql`select count(*)::int as n from events where tenant_id in (${OURS}) and type <> 'TenantCreated'`),
    };
  });
}

const NOTHING = { tenants: 0, memberships: 0, marketplaces: 0, assets: 0, seats: 0, chainJobs: 0, settlements: 0, created: 0, otherEvents: 0 };

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  started = new Date();

  await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
    TENANT.one, NAME.one, SLUG.one, at(0), TENANT.two, NAME.two, SLUG.two, at(60),
  ]);
  for (const [name, userId] of Object.entries(PERSON)) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
      userId, EMAIL[name as keyof typeof PERSON], (DISPLAY as Record<string, string>)[name] ?? null,
    ]);
  }
  await owner.query(
    `insert into memberships (tenant_id, user_id, role, created_at) values ($1, $2, 'owner', $3), ($4, $5, 'owner', $6), ($1, $7, 'member', $8)`,
    [TENANT.one, PERSON.olu, at(1), TENANT.two, PERSON.tia, at(61), PERSON.kim, at(2)],
  );
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1, $2, 'R1a Console One Issuer Ltd', 'company', 'GB', 'C0A501E1'), ($3, $4, 'R1a Console ABC Fund LP', 'fund', 'GB', 'C0A501E2')`,
    [ENTITY.one, TENANT.one, ENTITY.two, TENANT.two],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values
       ($1, $2, $3, 'R1a Console Ordinaries A', 'equity_share', 1000),
       ($4, $2, $3, 'R1a Console Ordinaries B', 'equity_share', 1000),
       ($5, $6, $7, 'R1a Console Fund units', 'fund_unit', 5000)`,
    [ASSET.oneA, TENANT.one, ENTITY.one, ASSET.oneB, ASSET.twoA, TENANT.two, ENTITY.two],
  );
  await plantDefaultPolicies(owner, TENANTS);
  await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, 'R1a Console One Market', 'r1a-console-one-market')`, [MARKET, TENANT.one]);
  // Desk seats at One: May's live mediator seat, Rex's revoked auditor seat — the revoked one is nobody's standing.
  await owner.query(
    `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $4)`,
    [TENANT.one, ASSET.oneA, PERSON.may, PERSON.olu],
  );
  await owner.query(
    `insert into seats (tenant_id, asset_id, user_id, role, granted_by, revoked_at, revoked_by, note)
     values ($1, $2, $3, 'auditor', $4, now(), $4, 'engagement ended')`,
    [TENANT.one, ASSET.oneA, PERSON.rex, PERSON.olu],
  );
  // The platform seats: Sam's and Kim's live, Rex's revoked by Sam.
  await owner.query(
    `insert into platform_seats (user_id, granted_by, granted_at, note) values ($1, null, $2, 'the console test'), ($3, $1, $4, 'the console test')`,
    [PERSON.sam, at(-10), PERSON.kim, at(-9)],
  );
  await owner.query(
    `insert into platform_seats (user_id, granted_by, granted_at, note, revoked_at, revoked_by, revoke_note)
     values ($1, $2, $3, 'the console test', $4, $2, 'left the platform team')`,
    [PERSON.rex, PERSON.sam, at(-8), at(-7)],
  );
  // The queue: One holds one of every state; Two one queued — the OLDEST queued — and one done.
  await owner.query(
    `insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, last_error, created_at) values
       ($1, 'tokenize', 'r1a-console:queued', 'queued', null, null, now() - interval '10 minutes'),
       ($1, 'tokenize', 'r1a-console:running', 'running', null, null, now() - interval '5 minutes'),
       ($1, 'tokenize', 'r1a-console:retrying', 'failed', now() + interval '5 minutes', 'NodeUnreachable', now() - interval '20 minutes'),
       ($1, 'mediate', 'r1a-console:hand', 'failed', null, 'YieldedToHand', now() - interval '30 minutes'),
       ($1, 'tokenize', 'r1a-console:done', 'done', null, null, now() - interval '40 minutes'),
       ($2, 'tokenize', 'r1a-console:two-queued', 'queued', null, null, now() - interval '1 hour'),
       ($2, 'tokenize', 'r1a-console:two-done', 'done', null, null, now() - interval '2 hours')`,
    [TENANT.one, TENANT.two],
  );
  // Two was made from the console by Sam: its TenantCreated. And a second event in Two's tenant, of another type —
  // the decoy the console's narrowed read must never return.
  await owner.query(
    `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at) values
       ($1, $2, 'TenantCreated', $3, $4, $5, $6),
       ($1, $2, 'MarketplaceCreated', '{"name":"not the console''s"}', $7, null, $6)`,
    [TENANT.two, `tenant:${TENANT.two}`, JSON.stringify({ name: NAME.two, slug: SLUG.two, ownerEmail: EMAIL.tia, note: null }), PERSON.sam, `tenant.created:${TENANT.two}`, TWO_MADE_AT, PERSON.tia],
  );
  // One asset on chain, under the gate only (R-6): One's A. One's B and Two's A stay off chain.
  if (UNDER_GATE) await plantChainHalf(owner, { tenantId: TENANT.one, assetId: ASSET.oneA, onChainAssetId: ON_CHAIN_SPANS.console.from + 1 });
  // THE YIELD ON A REAL SETTLEMENT (addendum 1, A), under the gate, where One's A has its chain half: pending, May's
  // hold on it — a person who has taken the case up and not decided — and the job keyed on it, as both writers key one.
  if (UNDER_GATE) {
    const { rows: chain } = await owner.query<{ id: string }>(`select id from chain_assets where tenant_id = $1 and asset_id = $2`, [TENANT.one, ASSET.oneA]);
    await owner.query(`insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $2, 'external', $3, 'pending')`, [
      HELD,
      TENANT.one,
      chain[0]!.id,
    ]);
    const { rows: mediator } = await owner.query<{ id: string }>(`select id from seats where tenant_id = $1 and user_id = $2 and role = 'mediator' and revoked_at is null`, [
      TENANT.one,
      PERSON.may,
    ]);
    await owner.query(
      `insert into chain_mediation_hands (tenant_id, settlement_id, kind, until, seat_id, user_id) values ($1, $2, 'hold', now() + interval '1 day', $3, $4)`,
      [TENANT.one, HELD, mediator[0]!.id, PERSON.may],
    );
    await owner.query(`update chain_jobs set settlement_id = $1 where tenant_id = $2 and domain_ref = 'r1a-console:hand'`, [HELD, TENANT.one]);
  }
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'r1a-console-%' or id::text like 'c0a501e0-%')::int as tenants,
              (select count(*) from users where email like '%@r1a-console.invalid' or id::text like 'c0a501e0-%')::int as users,
              (select count(*) from platform_seats p join users u on u.id = p.user_id where u.email like '%@r1a-console.invalid')::int as seats,
              (select count(*) from tenants t where t.created_at >= $1
                  and not exists (select 1 from memberships m where m.tenant_id = t.id))::int as orphans`,
      [started],
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, seats: 0, orphans: 0 }]);
  } finally {
    await owner.end();
  }
});

describe("R1a, stop 2 — the console's reads, admitted by a live platform seat and nothing else", () => {
  it("an owner with no platform seat reads none of either operator's rows under withUser alone — not even their own; their own membership row is the self-read's (0006), not the console's", async () => {
    // THE SELF-READS ARE NOT THE CONSOLE (C1b): a person reads their OWN membership under `app.user_id` — the row
    // `listStanding` stands on — and nothing more of the operator it names: not its tenant, its assets or its queue.
    expect(await readAs("olu")).toEqual({ ...NOTHING, memberships: 1 });
    expect(await readAs("tia")).toEqual({ ...NOTHING, memberships: 1 });
  });

  it("a person whose platform seat is revoked reads the same nothing — their own revoked desk seat the self-read's (0056) — and nobody at all, nothing", async () => {
    expect(await readAs("rex")).toEqual({ ...NOTHING, seats: 1 });
    expect(await readAs("nia")).toEqual(NOTHING);
  });

  it("a seated person reads BOTH operators' rows in every table the console reads — and of the events, TenantCreated alone", async () => {
    expect(await readAs("sam")).toEqual({
      tenants: 2,
      memberships: 3,
      marketplaces: 1,
      assets: 3,
      // Both of One's desk seats, the revoked one among them: the console reads the table, its pages judge the rows.
      seats: 2,
      chainJobs: 7,
      // ADDENDUM 3, D (0067): One's held case — the settlement exists under the gate alone, where One's A has its chain
      // half. The decoys above read none of it: the owner with no seat, the revoked seat, nobody.
      settlements: UNDER_GATE ? 1 : 0,
      created: 1,
      // THE NARROWING: Two's MarketplaceCreated stays unread.
      otherEvents: 0,
    });
    // The combined case reads exactly as Sam does: the seat admits, the membership adds nothing to the console.
    expect(await readAs("kim")).toEqual(await readAs("sam"));
  });

  it.runIf(UNDER_GATE)("a seated person reads the chain halves too — One's, on chain", async () => {
    const halves = await withUser(PERSON.sam, (tx) => tx.execute(sql`select tenant_id from chain_assets where tenant_id in (${OURS})`));
    expect(halves.rows).toEqual([{ tenant_id: TENANT.one }]);
    const none = await withUser(PERSON.olu, (tx) => tx.execute(sql`select tenant_id from chain_assets where tenant_id in (${OURS})`));
    expect(none.rows).toEqual([]);
  });

  it("a seated person's INSERT into an operator's table under withUser alone is REFUSED — the console's policies are SELECT; the tenant's WITH CHECK governs every write (rule 10: always rolled back, nothing left)", async () => {
    const app = appPool();
    try {
      const attempt = async () => {
        const client = await app.connect();
        try {
          await client.query("begin");
          await client.query(`select set_config('app.user_id', $1, true)`, [PERSON.sam]);
          await client.query(`insert into marketplaces (tenant_id, name, slug) values ($1, 'Smuggled', 'r1a-console-smuggled')`, [TENANT.two]);
          return "written";
        } catch (cause) {
          return cause instanceof Error ? cause.message : String(cause);
        } finally {
          await client.query("rollback");
          client.release();
        }
      };
      expect(await attempt()).toMatch(/row-level security/);
      // Re-run: still refused, and still nothing left behind.
      expect(await attempt()).toMatch(/row-level security/);
      const { rows } = await owner.query(`select count(*)::int as n from marketplaces where slug = 'r1a-console-smuggled'`);
      expect(rows).toEqual([{ n: 0 }]);
    } finally {
      await app.end();
    }
  });
});

/** One act AS THE APP for `person`, inside a transaction that ALWAYS rolls back: the rows it touched, or the refusal's words (rule 10). */
async function attemptAs(app: Pool, person: string, statement: string, params: unknown[]): Promise<{ rows: number } | { refused: string }> {
  const client = await app.connect();
  try {
    await client.query("begin");
    await client.query(`select set_config('app.user_id', $1, true)`, [person]);
    const result = await client.query(statement, params);
    return { rows: result.rowCount ?? 0 };
  } catch (cause) {
    return { refused: cause instanceof Error ? cause.message : String(cause) };
  } finally {
    await client.query("rollback");
    client.release();
  }
}

/**
 * THE REVIEW PASS — A PLATFORM SEAT'S HISTORY IS THE DATABASE'S. With the seat
 * alone asked, a seated person un-revoked a revoked seat, rewrote whose
 * revocation it was, granted a seat "by" nobody and backdated it (proved on
 * fiamora_scratch before 0065 was changed). Each refusal here is the assertion,
 * so the act is attempted — as the app, inside a transaction that always rolls
 * back, twice — and the seats' history read whole before and after: the same.
 * The lawful grant and revocation are the controls: they pass, so a refusal is
 * the policy's, not the statement's.
 */
describe("R1a, the review pass — the granter and the revoker are the session's person, the clock the transaction's, a revocation once (rule 10: always rolled back, nothing left)", () => {
  const RLS = expect.stringMatching(/row-level security/);
  const history = async () =>
    (
      await owner.query(
        `select id, user_id, granted_by, granted_at, note, revoked_at, revoked_by, revoke_note
           from platform_seats where user_id = any($1::uuid[]) order by id`,
        [PEOPLE],
      )
    ).rows;
  const seatOf = async (person: keyof typeof PERSON) =>
    ((await owner.query(`select id from platform_seats where user_id = $1`, [PERSON[person]])).rows[0] as { id: string }).id;

  it("a revoked seat is never seated again nor its revocation rewritten — the revoke reaches a LIVE seat alone (Rex's, revoked by Sam, the decoy every seated reader can see)", async () => {
    const app = appPool();
    try {
      const before = await history();
      const rex = await seatOf("rex");
      // WRITTEN NOTHING is the property: no row touched, whether the USING passes the row by or a WITH CHECK refuses
      // it — so each clause's mutation is caught by the attempt only that clause stops, not by an earlier one's shape.
      const written = (result: { rows: number } | { refused: string }) => ("rows" in result ? result.rows : 0);
      for (const run of [1, 2]) {
        expect(written(await attemptAs(app, PERSON.sam, `update platform_seats set revoked_at = null, revoked_by = null, revoke_note = null where id = $1`, [rex])), `un-revoke, run ${run}`).toBe(0);
        expect(written(await attemptAs(app, PERSON.sam, `update platform_seats set revoked_by = $2, revoke_note = 'rewritten by the test' where id = $1`, [rex, PERSON.kim])), `re-attribute, run ${run}`).toBe(0);
        // The one only USING stops: a revocation REWRITTEN as a lawful one — Sam's own name, now, a new reason —
        // which every WITH CHECK clause admits. Rex's revocation was Sam's at at(-7), for "left the platform team".
        expect(
          written(await attemptAs(app, PERSON.sam, `update platform_seats set revoked_at = now(), revoked_by = $2, revoke_note = 'rewritten by the test' where id = $1`, [rex, PERSON.sam])),
          `re-revoke, run ${run}`,
        ).toBe(0);
      }
      // The decoy is reachable: Sam reads Rex's seat (the console's read), so 0 rows is the revoke policy's, not invisibility.
      expect(await attemptAs(app, PERSON.sam, `select 1 from platform_seats where id = $1`, [rex])).toEqual({ rows: 1 });
      expect(await history()).toEqual(before);
    } finally {
      await app.end();
    }
  });

  it("a revocation is the session's person's, now, and a revocation — another's name, another clock or an update that leaves the seat live refused; Sam revoking Kim as himself the control; Olu, unseated, revokes nothing", async () => {
    const app = appPool();
    try {
      const before = await history();
      const kim = await seatOf("kim");
      const revoke = `update platform_seats set revoked_at = now() - $3::interval, revoked_by = $2, revoke_note = 'left the platform team' where id = $1`;
      for (const run of [1, 2]) {
        expect(await attemptAs(app, PERSON.sam, revoke, [kim, PERSON.olu, "0"]), `in Olu's name, run ${run}`).toEqual({ refused: RLS });
        expect(await attemptAs(app, PERSON.sam, revoke, [kim, PERSON.sam, "1 day"]), `backdated, run ${run}`).toEqual({ refused: RLS });
        expect(await attemptAs(app, PERSON.sam, `update platform_seats set revoked_at = null where id = $1`, [kim]), `left live, run ${run}`).toEqual({ refused: RLS });
        expect(await attemptAs(app, PERSON.sam, revoke, [kim, PERSON.sam, "0"]), `the control, run ${run}`).toEqual({ rows: 1 });
        expect(await attemptAs(app, PERSON.olu, revoke, [kim, PERSON.olu, "0"]), `unseated, run ${run}`).toEqual({ rows: 0 });
      }
      expect(await history()).toEqual(before);
    } finally {
      await app.end();
    }
  });

  it("a grant is the session's person's, now, born live — granted by nobody (the bootstrap's meaning) or by another, backdated, or born revoked refused; Sam granting Olu as himself the control; Olu, unseated, grants nothing", async () => {
    const app = appPool();
    try {
      const before = await history();
      const grant = `insert into platform_seats (user_id, granted_by, note) values ($1, $2, 'the console test')`;
      for (const run of [1, 2]) {
        expect(await attemptAs(app, PERSON.sam, `insert into platform_seats (user_id, granted_by, note) values ($1, null, 'the console test')`, [PERSON.olu]), `by nobody, run ${run}`).toEqual({ refused: RLS });
        expect(await attemptAs(app, PERSON.sam, grant, [PERSON.olu, PERSON.kim]), `by Kim, run ${run}`).toEqual({ refused: RLS });
        expect(
          await attemptAs(app, PERSON.sam, `insert into platform_seats (user_id, granted_by, granted_at, note) values ($1, $2, now() - interval '1 day', 'the console test')`, [PERSON.olu, PERSON.sam]),
          `backdated, run ${run}`,
        ).toEqual({ refused: RLS });
        expect(
          await attemptAs(
            app,
            PERSON.sam,
            `insert into platform_seats (user_id, granted_by, note, revoked_at, revoked_by, revoke_note) values ($1, $2, 'the console test', now(), $3, 'born revoked')`,
            [PERSON.olu, PERSON.sam, PERSON.rex],
          ),
          `born revoked, run ${run}`,
        ).toEqual({ refused: RLS });
        expect(await attemptAs(app, PERSON.sam, grant, [PERSON.olu, PERSON.sam]), `the control, run ${run}`).toEqual({ rows: 1 });
        expect(await attemptAs(app, PERSON.olu, grant, [PERSON.olu, PERSON.olu]), `unseated, run ${run}`).toEqual({ refused: RLS });
      }
      expect(await history()).toEqual(before);
    } finally {
      await app.end();
    }
  });

  it("the predicate's types are its own — a pg_temp.uuid the session made changes nothing: Sam still holds his seat, Olu still none", async () => {
    const app = appPool();
    const client = await app.connect();
    try {
      await client.query("begin");
      await client.query("create type pg_temp.uuid as (x int)");
      for (const [person, held] of [["sam", true], ["olu", false]] as const) {
        await client.query(`select set_config('app.user_id', $1, true)`, [PERSON[person]]);
        expect((await client.query("select platform_seat_held() as held")).rows, person).toEqual([{ held }]);
      }
    } finally {
      await client.query("rollback");
      client.release();
      await app.end();
    }
  });
});

describe("R1a, stop 4 — the seat, the standing and the landing", () => {
  it("resolveConsole answers Sam's live seat — and refuses everyone else in the one sentence, whatever they hold", async () => {
    expect(await resolveConsole(PERSON.sam)).toMatchObject({ userId: PERSON.sam });
    for (const person of ["olu", "rex", "nia", "may"] as const) {
      await expect(resolveConsole(PERSON[person]), person).rejects.toBeInstanceOf(ConsoleRefusal);
      await expect(resolveConsole(PERSON[person]), person).rejects.toThrow(NO_PLATFORM_SEAT);
    }
    expect(NO_PLATFORM_SEAT).toBe("You hold no platform seat.");
  });

  it("listStanding says the platform: Sam's alone, Kim's beside her membership, never a revoked seat's", async () => {
    expect(await listStanding(PERSON.sam)).toEqual({ operators: [], venues: [], platform: true });
    expect((await listStanding(PERSON.kim)).platform).toBe(true);
    expect((await listStanding(PERSON.kim)).operators.map((operator) => operator.slug)).toEqual([SLUG.one]);
    expect((await listStanding(PERSON.rex)).platform).toBe(false);
    expect((await listStanding(PERSON.olu)).platform).toBe(false);
  });

  it("landingOf's one line: a platform seat and no operator and no venue → /console; anything more lands where the standing says", async () => {
    expect(landingOf({ operators: [], venues: [], platform: true })).toBe("/console");
    expect(landingOf({ operators: [], venues: [], platform: false })).toBeNull();
    expect(await landingFor(PERSON.sam)).toBe("/console");
    // THE COMBINED CASE: her desk, as always — the console a row of her profile menu.
    expect(await landingFor(PERSON.kim)).toBe(`/o/${SLUG.one}/desk`);
    expect(await landingFor(PERSON.rex)).toBe("/o");
  });
});

describe("R1a, stop 4 — the console's reads: the operators and the home", () => {
  it("lists every operator, oldest first — owners, made by and when (or before the console), assets and how many on chain, marketplaces, people, open jobs", async () => {
    const rows = (await listOperators(PERSON.sam)).filter((row) => TENANTS.includes(row.tenantId));
    expect(rows.map((row) => row.slug)).toEqual([SLUG.one, SLUG.two]);
    const [one, two] = rows;
    expect(one).toMatchObject({
      tenantId: TENANT.one,
      name: NAME.one,
      owners: [{ name: DISPLAY.olu, email: EMAIL.olu }],
      // R1b (stop 4): no TenantCreated — before the console.
      created: { kind: "none" },
      assets: 2,
      marketplaces: 1,
      // Olu (owner), Kim (member), May (a live seat) — never Rex, whose seat is revoked.
      people: 3,
      // Queued, running, and failed with a retry scheduled; the hand's failure has ended, and done is done.
      openJobs: 3,
    });
    expect(one?.onChain).toBe(UNDER_GATE ? 1 : 0);
    expect(two).toMatchObject({
      tenantId: TENANT.two,
      owners: [{ name: DISPLAY.tia, email: EMAIL.tia }],
      // R1b (stop 4; addendum 1, K): the console's event — its payload carries the slug — by Sam.
      created: { kind: "console", by: { name: DISPLAY.sam, email: EMAIL.sam } },
      assets: 1,
      onChain: 0,
      marketplaces: 0,
      people: 1,
      openJobs: 1,
    });
  });

  it("the home counts the operators and the live platform seats — Rex's revoked seat not among them", async () => {
    const home = await readConsoleHome(PERSON.sam);
    const { rows } = await owner.query(
      `select (select count(*) from tenants)::int as operators, (select count(*) from platform_seats where revoked_at is null)::int as seats`,
    );
    expect(home).toMatchObject({ operators: rows[0].operators, platformSeats: rows[0].seats });
  });

  it("refuses both reads to a person with no live seat, in the one sentence", async () => {
    for (const person of ["olu", "rex"] as const) {
      await expect(listOperators(PERSON[person]), person).rejects.toBeInstanceOf(ConsoleRefusal);
      await expect(readConsoleHome(PERSON[person]), person).rejects.toBeInstanceOf(ConsoleRefusal);
    }
  });

  it("R1c (stop 3): the seats' register — LIVE FIRST, NEWEST FIRST, then the revoked; the bootstrap's granter nobody; the reader's own seat marked; and refused to a person with no live seat", async () => {
    const mine = (await listPlatformSeats(PERSON.sam)).filter((row) => PEOPLE.includes(row.userId));
    expect(mine.map((row) => [row.person.email, row.grantedBy?.email ?? null, row.revokedBy?.email ?? null, row.yours])).toEqual([
      [EMAIL.kim, EMAIL.sam, null, false],
      [EMAIL.sam, null, null, true],
      [EMAIL.rex, EMAIL.sam, EMAIL.sam, false],
    ]);
    expect(mine[2]?.revokeNote).toBe("left the platform team");
    for (const person of ["olu", "rex"] as const) await expect(listPlatformSeats(PERSON[person]), person).rejects.toBeInstanceOf(ConsoleRefusal);
  });
});

describe("R1a, stop 4 — createOperator: one transaction, its TenantCreated inside it (R-1), refusals by name", () => {
  const made = (over: Partial<{ name: string; slug: string; ownerEmail: string; note: string | null }> = {}) => ({
    name: "R1a Console Three Ltd",
    slug: "r1a-console-three",
    ownerEmail: "owner-three@r1a-console.invalid",
    note: null,
    ...over,
  });

  it("refuses by name and writes NOTHING — a blank or long name, a bad slug, a taken slug, a bad address, a long note", async () => {
    const before = await census();
    const cases: [Parameters<typeof made>[0], string][] = [
      [{ name: "   " }, "name_required"],
      [{ name: "x".repeat(121) }, "name_required"],
      [{ slug: "Bad Slug" }, "slug_invalid"],
      [{ slug: "-r1a-console-x" }, "slug_invalid"],
      [{ slug: SLUG.one }, "slug_taken"],
      [{ ownerEmail: "not-an-address" }, "email_invalid"],
      [{ note: "y".repeat(201) }, "note_too_long"],
    ];
    for (const [over, code] of cases) {
      const refused = await createOperator(made(over), PERSON.sam).then(
        () => null,
        (cause: unknown) => cause,
      );
      expect(refused, code).toBeInstanceOf(OperatorRefusal);
      expect((refused as OperatorRefusal).code, JSON.stringify(over)).toBe(code);
    }
    expect(await census()).toEqual(before);
  });

  it("refuses a person with no live platform seat — an owner, a revoked seat — in the one sentence, writing nothing", async () => {
    const before = await census();
    for (const person of ["olu", "rex", "nia"] as const) {
      await expect(createOperator(made({ slug: `r1a-console-by-${person}` }), PERSON[person]), person).rejects.toBeInstanceOf(ConsoleRefusal);
    }
    expect(await census()).toEqual(before);
  });

  it("makes the operator, its owner membership, the owner's user row by address, and its TenantCreated — actor the platform person, in one go", async () => {
    const before = await census();
    const result = await createOperator(
      made({ name: "  R1a Console Three Ltd  ", ownerEmail: "Owner-Three@R1a-Console.invalid", note: "  a firm signed this morning  " }),
      PERSON.sam,
    );
    expect(result).toMatchObject({ name: "R1a Console Three Ltd", slug: "r1a-console-three", ownerEmail: "owner-three@r1a-console.invalid", ownerCreated: true });
    expect(await census()).toEqual({
      tenants: before.tenants + 1,
      memberships: before.memberships + 1,
      users: before.users + 1,
      created: before.created + 1,
    });
    const { rows } = await owner.query(
      `select t.name, t.slug, m.role, u.email, u.oidc_subject,
              e.stream, e.type, e.actor_user_id, e.reference, e.payload
         from tenants t
         join memberships m on m.tenant_id = t.id
         join users u on u.id = m.user_id
         join events e on e.tenant_id = t.id and e.type = 'TenantCreated'
        where t.id = $1`,
      [result.tenantId],
    );
    expect(rows).toEqual([
      {
        name: "R1a Console Three Ltd",
        slug: "r1a-console-three",
        role: "owner",
        email: "owner-three@r1a-console.invalid",
        // No identity: sign-in matches the row by address and records no subject on it (addendum 1, J).
        oidc_subject: null,
        stream: `tenant:${result.tenantId}`,
        type: "TenantCreated",
        actor_user_id: PERSON.sam,
        reference: `tenant.created:${result.tenantId}`,
        payload: { name: "R1a Console Three Ltd", slug: "r1a-console-three", ownerEmail: "owner-three@r1a-console.invalid", note: "a firm signed this morning" },
      },
    ]);
    // The owner signs in with this address and lands on its desk.
    expect(await landingFor(result.ownerUserId)).toBe("/o/r1a-console-three/desk");
    // And the console reads who created it — the console's door, by its payload (R1b, stop 4).
    const listed = (await listOperators(PERSON.sam)).find((row) => row.tenantId === result.tenantId);
    expect(listed?.created).toEqual({ kind: "console", by: { name: DISPLAY.sam, email: EMAIL.sam } });
  });

  it("finds an owner who already has a user row by address — the row is theirs, nothing duplicated — and a person may own two operators", async () => {
    const before = await census();
    const result = await createOperator(made({ name: "R1a Console Four Ltd", slug: "r1a-console-four", ownerEmail: EMAIL.tia.toUpperCase() }), PERSON.kim);
    expect(result).toMatchObject({ ownerUserId: PERSON.tia, ownerCreated: false });
    expect(await census()).toEqual({ ...before, tenants: before.tenants + 1, memberships: before.memberships + 1, created: before.created + 1 });
    expect((await listStanding(PERSON.tia)).operators.map((operator) => operator.slug).sort()).toEqual(["r1a-console-four", SLUG.two].sort());
  });

  it("slug_taken is the database's answer, caught by name — a second make of the same slug writes nothing", async () => {
    const before = await census();
    await expect(createOperator(made({ name: "R1a Console Four Again", slug: "r1a-console-four" }), PERSON.sam)).rejects.toMatchObject({ code: "slug_taken" });
    expect(await census()).toEqual(before);
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * SPEC-0001's A1, A3 AND A17 — WHAT STILL HOLDS, NOW THAT AN OPERATOR IS MADE
 * FROM THE CONSOLE (R1a, stop 6: `provisioning.test.ts` retired with sign-in's
 * branch; its cases that still hold move here). The user row is sign-in's and
 * unchanged; the tenant's bootstrap is `createOperator`'s, under RLS as the
 * runtime role (A17); and the tenant a desk binds still comes from the
 * person's own membership, proven at the slug (A3).
 * ══════════════════════════════════════════════════════════════════════════ */
describe("SPEC-0001 A1, A3, A17 — the user row, the bootstrap, the context, with the operator made from the console", () => {
  const identity = (local: string) => ({ subject: `subject-${local}`, email: `${local}@r1a-console.invalid`, emailVerified: true, issuer: "urn:fiamora:stub" });
  const slugOf = async (tenantId: string) => ((await owner.query(`select slug from tenants where id = $1`, [tenantId])).rows[0] as { slug: string }).slug;

  it("A1 · creates exactly one user on first sign-in, and reuses it — the subject recorded, never keyed on; the address case-insensitive", async () => {
    const first = await getOrCreateUserFromOidc(identity("a1-user"));
    expect(first.created).toBe(true);
    const again = await getOrCreateUserFromOidc(identity("a1-user"));
    expect(again).toEqual({ userId: first.userId, created: false });
    const upper = await getOrCreateUserFromOidc({ ...identity("a1-user"), email: "A1-USER@R1A-CONSOLE.INVALID" });
    expect(upper.userId).toBe(first.userId);
    const { rows } = await owner.query(`select count(*)::int as n, min(oidc_subject) as subject, min(oidc_issuer) as issuer from users where email = $1`, [
      "a1-user@r1a-console.invalid",
    ]);
    expect(rows).toEqual([{ n: 1, subject: "subject-a1-user", issuer: "urn:fiamora:stub" }]);
  });

  it("A1 · rejects a malformed identity at the boundary", async () => {
    await expect(getOrCreateUserFromOidc({ subject: "s", email: "nope", issuer: "i" })).rejects.toThrow(InvalidRequestError);
  });

  it("A1 · signing in by an address the console made an owner of finds THAT row — the owner's user is not made twice", async () => {
    const made = await createOperator({ name: "R1a Console A1 Ltd", slug: "r1a-console-a1", ownerEmail: "a1-owner@r1a-console.invalid", note: null }, PERSON.sam);
    const signedIn = await getOrCreateUserFromOidc(identity("a1-owner"));
    expect(signedIn).toEqual({ userId: made.ownerUserId, created: false });
  });

  it("A17 · bootstraps the tenant under RLS as the least-privileged role — never the admin connection", async () => {
    const app = appPool();
    try {
      const { rows } = await app.query(`select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user`);
      expect(rows[0]).toMatchObject({ current_user: "fiamora_app", rolsuper: false, rolbypassrls: false });
    } finally {
      await app.end();
    }
    // The insert that establishes a tenant is itself policy-checked (FOR ALL, WITH CHECK): this passing at all is the
    // generate-id-then-set-context pattern working as the runtime role.
    await expect(
      createOperator({ name: "R1a Console A17 Ltd", slug: "r1a-console-a17", ownerEmail: "a17-owner@r1a-console.invalid", note: null }, PERSON.sam),
    ).resolves.toMatchObject({ slug: "r1a-console-a17" });
  });

  it("A3 · the made owner resolves at their own operator's slug — and another person's slug, or a tenant id where the user id goes, is the one refusal", async () => {
    const victim = await createOperator({ name: "R1a Console A3 Victim", slug: "r1a-console-a3-victim", ownerEmail: "a3-victim@r1a-console.invalid", note: null }, PERSON.sam);
    const attacker = await createOperator({ name: "R1a Console A3 Other", slug: "r1a-console-a3-other", ownerEmail: "a3-other@r1a-console.invalid", note: null }, PERSON.sam);
    const own = await resolveDesk(victim.ownerUserId, await slugOf(victim.tenantId));
    expect(own).toMatchObject({ tenantId: victim.tenantId, membership: "owner" });
    await expect(resolveDesk(attacker.ownerUserId, "r1a-console-a3-victim")).rejects.toBeInstanceOf(DeskRefusal);
    await expect(resolveDesk(victim.tenantId, "r1a-console-a3-victim")).rejects.toBeInstanceOf(DeskRefusal);
  });

  it("A3 · a user with no membership has no standing at all", async () => {
    const { userId } = await getOrCreateUserFromOidc(identity("a3-none"));
    expect(await listStanding(userId)).toEqual({ operators: [], venues: [], platform: false });
  });
});

/* ══════════════════════════════════════════════════════════════════════════
 * R1b — THE CONSOLE'S READS GROW (the order's stops 3–6; addendum 1, I, K):
 * who created each operator, told by its event's payload; the platform card's
 * sums, the people distinct; an operator's own page; the jobs, named by their
 * operator.
 *
 * TWO MORE OPERATORS, THIS DESCRIBE'S OWN: Three, created at sign-in by May,
 * who still owns it — and May holds a live mediator seat at One, so the
 * platform's people count her ONCE; Four, created at sign-in by Nia, who owns
 * nothing — no owner at all — and the newest of every operator by its clock.
 * ══════════════════════════════════════════════════════════════════════════ */
describe("R1b — the console's reads: who created each operator, the platform card's sums, an operator's own page, the jobs", () => {
  const THREE = id("0001", "03");
  const FOUR = id("0001", "04");
  // Never `r1a-console-three`: R1a's createOperator tests make that one (its slug_taken case).
  const SLUG_R1B = { three: "r1a-console-r1b-three", four: "r1a-console-r1b-four" };

  beforeAll(async () => {
    await owner.query(
      `insert into tenants (id, name, slug, created_at) values ($1, 'R1a Console Three Ltd', $2, $3), ($4, 'R1a Console Four Ltd', $5, now() + interval '1 minute')`,
      [THREE, SLUG_R1B.three, at(120), FOUR, SLUG_R1B.four],
    );
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner')`, [THREE, PERSON.may]);
    // SIGN-IN'S EVENTS — the payload the old branch wrote: the name, and nothing else.
    await owner.query(
      `insert into events (tenant_id, stream, type, payload, actor_user_id, reference, created_at) values
         ($1, $2, 'TenantCreated', '{"name":"R1a Console Three Ltd"}', $3, $4, $5),
         ($6, $7, 'TenantCreated', '{"name":"R1a Console Four Ltd"}', $8, $9, now())`,
      [THREE, `tenant:${THREE}`, PERSON.may, `tenant.created:${THREE}`, at(120), FOUR, `tenant:${FOUR}`, PERSON.nia, `tenant.created:${FOUR}`],
    );
  });

  it("who created each operator, by the event's payload — none, the console's, sign-in's by an owner still, sign-in's by somebody who owns nothing now (addendum 1, K)", async () => {
    const rows = await listOperators(PERSON.sam);
    const created = (tenantId: string) => rows.find((row) => row.tenantId === tenantId)?.created;
    expect(created(TENANT.one)).toEqual({ kind: "none" });
    expect(created(TENANT.two)).toEqual({ kind: "console", by: { name: DISPLAY.sam, email: EMAIL.sam } });
    expect(created(THREE)).toEqual({ kind: "sign-in", by: { name: null, email: EMAIL.may }, byOwner: true });
    expect(created(FOUR)).toEqual({ kind: "sign-in", by: { name: null, email: EMAIL.nia }, byOwner: false });
    expect(rows.find((row) => row.tenantId === FOUR)?.owners, "no owner").toEqual([]);
  });

  it("the platform card's sums — the operators' rows summed in the request; on chain by the interlock; the people DISTINCT across operators; the newest operator by its clock (addendum 1, I)", async () => {
    const [home, rows] = await Promise.all([readConsoleHome(PERSON.sam), listOperators(PERSON.sam)]);
    const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
    const { rows: counted } = await owner.query(
      `select (select count(*) from platform_seats where revoked_at is null)::int as seats,
              (select count(distinct user_id) from (select user_id from memberships union all select user_id from seats where revoked_at is null) people)::int as people`,
    );
    expect(home).toEqual({
      operators: rows.length,
      operatorsOnChain: rows.filter((row) => row.onChain > 0).length,
      assets: sum((row) => row.assets),
      onChain: sum((row) => row.onChain),
      marketplaces: sum((row) => row.marketplaces),
      people: counted[0].people,
      platformSeats: counted[0].seats,
      lastCreated: rows.find((row) => row.tenantId === FOUR),
    });
    // MAY IS ONE PERSON: a live seat at One and the owner of Three — the sum would count her twice.
    expect(home.people, "distinct, never a sum").toBeLessThan(sum((row) => row.people));
  });

  it("an operator's own page — its row, its assets with their supply, denomination and chain half, its marketplace, its people with their memberships and live seats, its jobs newest first; nothing of Two's (rule 16)", async () => {
    const page = await readOperator(PERSON.sam, SLUG.one);
    expect(page?.row).toMatchObject({ tenantId: TENANT.one, slug: SLUG.one, name: NAME.one, owners: [{ name: DISPLAY.olu, email: EMAIL.olu }] });
    expect(page?.assets.map((asset) => [asset.name, asset.totalSupply, asset.currency])).toEqual([
      ["R1a Console Ordinaries A", 1000n, "GBP"],
      ["R1a Console Ordinaries B", 1000n, "GBP"],
    ]);
    const half = page?.assets.find((asset) => asset.id === ASSET.oneA)?.chain;
    if (UNDER_GATE) expect(half).toEqual({ onChainAssetId: ON_CHAIN_SPANS.console.from + 1, code: `ZZ${ON_CHAIN_SPANS.console.from + 1}`, burstState: "complete" });
    else expect(half).toBeNull();
    expect(page?.assets.find((asset) => asset.id === ASSET.oneB)?.chain).toBeNull();
    expect(page?.marketplaces).toEqual([{ id: MARKET, name: "R1a Console One Market", slug: "r1a-console-one-market" }]);
    // The owner, the member, the seat — never Rex, whose seat is revoked; never Tia, who is Two's.
    expect(page?.people.map((p) => [p.person.email, p.membership, p.seats])).toEqual([
      [EMAIL.olu, "owner", []],
      [EMAIL.kim, "member", []],
      [EMAIL.may, null, [{ assetName: "R1a Console Ordinaries A", role: "mediator" }]],
    ]);
    // ITS JOBS SUMMED (console chore 1, stop 4): One's five — one of every standing, its yield awaiting — and its open
    // jobs the Operators register's own number; the oldest a person answers, One's yield, named.
    expect(page?.jobs.counts).toMatchObject({ jobs: 5, queued: 1, running: 1, failing: 1, awaiting: 1, done: 1, open: 3, personSubjects: 1 });
    expect(page?.jobs.counts.open, "the same number by the same count (F9)").toBe(page?.row.openJobs);
    expect(page?.jobs.oldest).toMatchObject({ operator: { name: NAME.one, slug: SLUG.one }, standing: "awaiting" });
    // A supply is a bigint (ADR-0011 §4): written as text for the search.
    expect(JSON.stringify(page, (_, value) => (typeof value === "bigint" ? value.toString() : value))).not.toContain(NAME.two);
  });

  it("an operator's page for a slug nobody holds is null — and the person with no seat is refused before anything is read", async () => {
    expect(await readOperator(PERSON.sam, "r1a-console-nobody")).toBeNull();
    expect(await readOperator(PERSON.sam, "Not A Slug")).toBeNull();
    await expect(readOperator(PERSON.olu, SLUG.one)).rejects.toBeInstanceOf(ConsoleRefusal);
  });

  it("the jobs, named by their operator — by operator, by standing, a page; every operator offered to the filter; refused to a person with no seat", async () => {
    const one = await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 1 });
    expect(one.total).toBe(5);
    expect(new Set(one.rows.map((job) => JSON.stringify(job.operator)))).toEqual(new Set([JSON.stringify({ name: NAME.one, slug: SLUG.one })]));
    expect((await listJobs(PERSON.sam, { operatorSlug: SLUG.two, page: 1 })).rows.map((job) => job.domainRef)).toEqual(["r1a-console:two-queued", "r1a-console:two-done"]);
    // An operator nobody holds matches nothing — never every job.
    expect(await listJobs(PERSON.sam, { operatorSlug: "r1a-console-nobody", page: 1 })).toMatchObject({ rows: [], total: 0 });
    const awaiting = await listJobs(PERSON.sam, { operatorSlug: SLUG.one, standing: "awaiting", page: 1 });
    expect(awaiting.rows.map((job) => job.domainRef)).toEqual(["r1a-console:hand"]);
    expect(one.operators).toContainEqual({ name: NAME.one, slug: SLUG.one });
    expect(one.operators).toContainEqual({ name: NAME.two, slug: SLUG.two });
    await expect(listJobs(PERSON.olu, { page: 1 })).rejects.toBeInstanceOf(ConsoleRefusal);
  });
});

/**
 * CONSOLE CHORE 1 — THE JOBS PAGE'S READS IN `platform` (the order's stop 1
 * (a), (b), (c); the reading, F9; addendum 1, D, J): the size held to the
 * bound; the sentence's facts, the *Show* row's and the standing links' each
 * over its own scope; the subjects named as the Subject column names them;
 * the search, its assets found by NAME in `platform`'s own table and matched
 * by id in the seam's.
 *
 * FIVE is this describe's own operator, so nothing of One's or Two's moves:
 * its asset *R1a Console Riverside Notes* with a `tokenize` on it, and a
 * `settle` whose order is `c0a5cc01-…` — its own first eight, which nothing
 * else in the suite begins with (rule 27).
 */
describe("console chore 1 — listJobs' size and counts, listJobSubjects, the search", () => {
  const FIVE = id("0001", "05");
  const SLUG_FIVE = "r1a-console-cc1-five";
  const FIVE_ENTITY = id("0003", "05");
  const FIVE_ASSET = id("0004", "05");
  const ORDER = "c0a5cc01-0000-4000-8000-000000000001";

  beforeAll(async () => {
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'R1a Console Five Ltd', $2)`, [FIVE, SLUG_FIVE]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, 'R1a Console Five Issuer Ltd', 'company', 'GB', 'C0A501E5')`,
      [FIVE_ENTITY, FIVE],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, 'R1a Console Riverside Notes', 'equity_share', 1000)`,
      [FIVE_ASSET, FIVE, FIVE_ENTITY],
    );
    await plantDefaultPolicies(owner, [FIVE]);
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, created_at) values
         ($1, 'tokenize', $2, 'done', now() - interval '2 hours'),
         ($1, 'settle', $3, 'queued', now() - interval '1 hour')`,
      [FIVE, FIVE_ASSET, ORDER],
    );
  });

  it("the size: as asked within the bound, said back as pageSize; twenty-five for none or a stranger", async () => {
    const two = await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 1, size: 2 });
    expect([two.pageSize, two.rows.length, two.total]).toEqual([2, 2, 5]);
    expect((await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 1 })).pageSize).toBe(25);
    expect((await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 1, size: 999 })).pageSize).toBe(25);
    // A page past the last is the last, by the size asked.
    expect((await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 9, size: 2 })).page).toBe(3);
  });

  it("the sentence's facts — One's counts, its open jobs the Operators register's own number (F9), and the oldest a person answers named: its yield, One's", async () => {
    const one = await listJobs(PERSON.sam, { operatorSlug: SLUG.one, page: 1 });
    expect(one.headline.counts).toMatchObject({ jobs: 5, queued: 1, running: 1, failing: 1, awaiting: 1, stopped: 0, done: 1, open: 3 });
    const row = (await listOperators(PERSON.sam)).find((operator) => operator.tenantId === TENANT.one);
    expect(one.headline.counts.open, "the same number by the same count").toBe(row?.openJobs);
    expect(one.headline.oldest).toMatchObject({ operator: { name: NAME.one, slug: SLUG.one }, standing: "awaiting" });
    expect(one.headline.oldest?.about.kind).toBe("settlement");
    // No kind, no subject, no search: the Show row and the standing links are the sentence's own counts.
    expect([one.shown, one.filtered]).toEqual([one.headline.counts, one.headline.counts]);
    // By kind, the standing links narrow; the sentence does not.
    const tokenize = await listJobs(PERSON.sam, { operatorSlug: SLUG.one, kind: "tokenize", page: 1 });
    expect([tokenize.headline.counts.jobs, tokenize.filtered.jobs]).toEqual([5, 4]);
    // An operator nobody holds: nothing counted, never every operator's.
    expect((await listJobs(PERSON.sam, { operatorSlug: "r1a-console-nobody", page: 1 })).headline).toEqual({ counts: expect.objectContaining({ jobs: 0 }), oldest: null });
  });

  it("listJobSubjects — Two's one subject with its two steps first to last, its operator named; the attention set the same while one is queued; refused to a person with no seat", async () => {
    const two = await listJobSubjects(PERSON.sam, { operatorSlug: SLUG.two, attention: false, page: 1 });
    expect(two.total).toBe(1);
    expect(two.rows.map((subject) => [subject.operator?.slug, subject.steps.map((step) => step.domainRef)])).toEqual([
      [SLUG.two, ["r1a-console:two-done", "r1a-console:two-queued"]],
    ]);
    expect((await listJobSubjects(PERSON.sam, { operatorSlug: SLUG.two, attention: true, page: 1 })).total).toBe(1);
    expect(two.headline.counts).toMatchObject({ jobs: 2, subjects: 1, attentionSubjects: 1, personSubjects: 0 });
    await expect(listJobSubjects(PERSON.olu, { attention: true, page: 1 })).rejects.toBeInstanceOf(ConsoleRefusal);
  });

  it("THE SEARCH (addendum 1, D): an asset by part of its name, whatever the case; an order by its first eight; a stranger finds nothing — the subjects view and the jobs view alike, the cut and the Show row the search's", async () => {
    const byName = await listJobSubjects(PERSON.sam, { operatorSlug: SLUG_FIVE, q: "riverside NOTES", attention: false, page: 1 });
    expect(byName.rows.map((subject) => subject.about)).toEqual([{ kind: "asset", id: FIVE_ASSET, name: "R1a Console Riverside Notes" }]);
    expect([byName.total, byName.shown.subjects, byName.headline.counts.subjects]).toEqual([1, 1, 2]);
    const byId = await listJobSubjects(PERSON.sam, { q: "C0A5CC01", attention: false, page: 1 });
    expect(byId.rows.map((subject) => subject.about)).toEqual([{ kind: "order", id: ORDER }]);
    expect((await listJobSubjects(PERSON.sam, { operatorSlug: SLUG_FIVE, q: "nobody by this name", attention: false, page: 1 })).rows).toEqual([]);
    const jobs = await listJobs(PERSON.sam, { operatorSlug: SLUG_FIVE, q: "riverside", page: 1 });
    expect(jobs.rows.map((job) => job.domainRef)).toEqual([FIVE_ASSET]);
    expect([jobs.shown.jobs, jobs.headline.counts.jobs]).toEqual([1, 2]);
  });
});

/**
 * CONSOLE CHORE 1, ADDENDUM 3, D (0067) — A SETTLEMENT NAMED BY THE ASSET IT
 * NAMES. Six holds TWO assets on chain and a settlement on each, so a read
 * that guessed the asset by its operator (ruling 30's `limit 1`) names both
 * settlements the same and one of them wrongly (rule 16). Oak's settlement
 * keys its `mediate` by `settlement_id`; Harbour's `affirm` by `domain_ref`
 * alone, the column left empty — both roads the seam takes. Harbour's affirm
 * failed with no retry: the stopped job the first row names. Under the gate
 * alone, where a chain half can be planted.
 *
 * THE REVIEW OF ADDENDUM 3 (rules 15, 16): Six also holds a `mediate` whose
 * reference is no uuid, its settlement column empty — the case the seam's uuid
 * guard exists for, which went unwatched until here (M49 stayed green). And
 * Seven, another operator, holds a job whose `domain_ref` names Six's Harbour
 * settlement — no key stops it — the decoy for both operator pins: the name
 * and the search are the job's own operator's settlement, or nothing.
 */
describe.runIf(UNDER_GATE)("console chore 1, addendum 3, D (0067) — each settlement named by its own asset; the search by an asset's name finds its settlements", () => {
  const SIX = id("0001", "06");
  const SLUG_SIX = "r1a-console-cc1-six";
  const SIX_ENTITY = id("0003", "06");
  const OAK = { asset: id("0004", "06"), settlement: id("0006", "06"), name: "R1a Console Six Oak Notes" };
  const HARBOUR = { asset: id("0004", "07"), settlement: id("0006", "07"), name: "R1a Console Six Harbour Bonds" };
  const VERDICT = id("0007", "06");
  const SEVEN = id("0001", "07");
  const SLUG_SEVEN = "r1a-console-cc1-seven";
  /** A reference that is no uuid, on a kind that keys on its settlement — the uuid guard's case. */
  const NOT_A_UUID = "r1a-console-six";

  beforeAll(async () => {
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'R1a Console Six Ltd', $2), ($3, 'R1a Console Seven Ltd', $4)`, [
      SIX,
      SLUG_SIX,
      SEVEN,
      SLUG_SEVEN,
    ]);
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref) values ($1, $2, 'R1a Console Six Issuer Ltd', 'company', 'GB', 'C0A501E6')`,
      [SIX_ENTITY, SIX],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply) values ($1, $2, $3, $4, 'equity_share', 1000), ($5, $2, $3, $6, 'equity_share', 1000)`,
      [OAK.asset, SIX, SIX_ENTITY, OAK.name, HARBOUR.asset, HARBOUR.name],
    );
    await plantDefaultPolicies(owner, [SIX]);
    // HARBOUR'S HALF AND ITS SETTLEMENT FIRST — the decoy a guessing read meets first in the heap.
    for (const [at, half] of [
      [3, HARBOUR],
      [2, OAK],
    ] as const) {
      await plantChainHalf(owner, { tenantId: SIX, assetId: half.asset, onChainAssetId: ON_CHAIN_SPANS.console.from + at });
      const { rows } = await owner.query<{ id: string }>(`select id from chain_assets where tenant_id = $1 and asset_id = $2`, [SIX, half.asset]);
      await owner.query(`insert into chain_settlements (id, tenant_id, origin, chain_asset_id, domain_state) values ($1, $2, 'external', $3, 'pending')`, [
        half.settlement,
        SIX,
        rows[0]!.id,
      ]);
    }
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, settlement_id, created_at) values
         ($1, 'tokenize', $2, 'done', null, null, now() - interval '3 hours'),
         ($1, 'mediate', $3, 'done', null, $4, now() - interval '2 hours'),
         ($1, 'affirm', $5, 'failed', null, null, now() - interval '1 hour'),
         ($1, 'mediate', $6, 'done', null, null, now() - interval '4 hours'),
         ($7, 'affirm', $8, 'done', null, null, now() - interval '5 hours')`,
      [SIX, OAK.asset, `${OAK.settlement}:${VERDICT}`, OAK.settlement, `${HARBOUR.settlement}:issuer`, `${NOT_A_UUID}:verdict`, SEVEN, `${HARBOUR.settlement}:investor`],
    );
  });

  it("listJobSubjects names each settlement by ITS asset — by settlement_id and by domain_ref alike — and the asset by its own name", async () => {
    const read = await listJobSubjects(PERSON.sam, { operatorSlug: SLUG_SIX, attention: false, page: 1 });
    const about = (subject: string) => read.rows.find((row) => row.subject === subject)?.about;
    expect(about(OAK.settlement)).toEqual({ kind: "settlement", id: OAK.settlement, assetName: OAK.name });
    expect(about(HARBOUR.settlement)).toEqual({ kind: "settlement", id: HARBOUR.settlement, assetName: HARBOUR.name });
    expect(about(OAK.asset)).toEqual({ kind: "asset", id: OAK.asset, name: OAK.name });
  });

  it("listJobs names them on every row, and the headline's oldest — Harbour's stopped affirm, the first row's one job", async () => {
    const jobs = await listJobs(PERSON.sam, { operatorSlug: SLUG_SIX, page: 1 });
    expect(jobs.rows.map((job) => [job.kind, job.about.kind === "settlement" ? job.about.assetName : null])).toEqual([
      ["affirm", HARBOUR.name],
      ["mediate", OAK.name],
      ["tokenize", null],
      // The reference that is no uuid: a settlement the seam cannot key, so nothing named — and no cast raised.
      ["mediate", null],
    ]);
    expect(jobs.headline.oldest).toMatchObject({ kind: "affirm", standing: "stopped", about: { kind: "settlement", id: HARBOUR.settlement, assetName: HARBOUR.name } });
  });

  it("THE SEARCH BY AN ASSET'S NAME FINDS ITS SETTLEMENTS (the body's #6): *harbour* Harbour's settlement alone; *oak* Oak's asset and its settlement — never the other's", async () => {
    const subjects = async (q: string) => (await listJobSubjects(PERSON.sam, { operatorSlug: SLUG_SIX, q, attention: false, page: 1 })).rows.map((row) => row.subject).sort();
    expect(await subjects("HARBOUR")).toEqual([HARBOUR.settlement]);
    expect(await subjects("six oak")).toEqual([OAK.asset, OAK.settlement].sort());
    const jobs = await listJobs(PERSON.sam, { operatorSlug: SLUG_SIX, q: "harbour", page: 1 });
    expect(jobs.rows.map((job) => job.domainRef)).toEqual([`${HARBOUR.settlement}:issuer`]);
  });

  it("THE REVIEW (rules 15, 16): a reference that is no uuid reads as an unnamed settlement, never a raised cast; another operator's job naming Six's settlement is named nothing and found by no search of Six's asset", async () => {
    const six = await listJobSubjects(PERSON.sam, { operatorSlug: SLUG_SIX, attention: false, page: 1 });
    expect(six.rows.find((row) => row.subject === NOT_A_UUID)?.about).toEqual({ kind: "settlement", id: NOT_A_UUID, assetName: null });
    // SEVEN'S DECOY: its reference names Harbour's settlement, which is Six's — so it names nothing here.
    const seven = await listJobs(PERSON.sam, { operatorSlug: SLUG_SEVEN, page: 1 });
    expect(seven.rows.map((job) => job.about)).toEqual([{ kind: "settlement", id: HARBOUR.settlement, assetName: null }]);
    // EVERY OPERATOR SEARCHED BY HARBOUR'S NAME: Six's settlement alone — never Seven's subject of the same text.
    const searched = await listJobSubjects(PERSON.sam, { q: "six harbour", attention: false, page: 1 });
    expect(searched.rows.map((row) => [row.tenantId, row.subject])).toEqual([[SIX, HARBOUR.settlement]]);
  });
});
