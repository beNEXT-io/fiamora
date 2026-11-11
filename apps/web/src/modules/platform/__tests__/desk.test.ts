/**
 * SPEC-0005 C1b — THE DESK'S DECOYS: the landing, the chooser, the cards, the
 * formatter (`docs/specs/SPEC-0005-briefs/c1b.md`, "What the Builder writes
 * first"; tests 4–10 here, tests 1–3 drive sign-in's completion in
 * `app/sign-in/__tests__/completion.test.tsx`).
 *
 * What C1b retires is the rule that sign-in hands an operator tenant to anyone
 * without a membership, and what it adds is read entirely from a person's own
 * rows: the operators they hold a live seat or a membership at, the venues
 * they hold a participation on, and the one place that standing lands them.
 * Every test here plants the row a careless read would reach — a revoked seat
 * in a third operator, a participation inside an operator's tenant, two
 * membership rows at one operator — and asserts the answer it must not give.
 *
 * COMMITTED RED behind throwing stubs (commit 1): `listDeskCards`,
 * `listStanding`, `landingFor` and `formatTokenAmount` exist with their real
 * signatures and throw "C1b: not built", so `typecheck` is green and the only
 * red is these tests' own. Commits 2 and 3 turn them green without an edit
 * here.
 *
 * THIS FILE'S OWN NAMESPACE (rule 27): every id begins `c1bde5c0-`, every slug
 * `c1b-test-`, every address ends `@c1b-test.invalid`; the chain code is
 * `C1BTESTB`. The design page's fixture in SHAPE — two operators, three
 * assets, four people — under names of its own, so the suite passes beside
 * `pnpm fixture:desk` on the founder's database, plus a THIRD operator and
 * three more people for the decoys this increment needs.
 *
 * THE IDS ARE OUT OF STEP WITH THE CLOCK AND THE NAMES, on purpose: ABC's
 * tenant id and name both sort before Halford's, and Halford is the older —
 * so a chooser that lists by id, or by name, reads ABC first, and only one
 * that lists oldest-first reads as the brief's click 2 does. The venues are
 * planted the same way round.
 *
 * Seeded as the owner (ADR-0010), read as `fiamora_app` through the module.
 * The last test sweeps this namespace and counts what is left, with a check
 * broader than the delete (rule 10).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant, withUser } from "@/db";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { SRC, code } from "@/test/source-scan";
import {
  type Desk,
  DeskRefusal,
  formatTokenAmount,
  landingFor,
  landingOf,
  listDeskCards,
  listStanding,
  parseTokenAmount,
  resolveDesk,
  typedTokenAmount,
} from "../index";

const id = (group: string, n: string) => `c1bde5c0-${group}-4000-8000-0000000000${n}`;

// ABC takes the lower id and the earlier name; Halford is the older operator.
const TENANT = { abc: id("0001", "01"), halford: id("0001", "02"), third: id("0001", "03") };
const SLUG = {
  halford: "c1b-test-halford",
  abc: "c1b-test-abc",
  third: "c1b-test-third",
  nowhere: "c1b-test-no-such-operator",
};
const NAME = {
  halford: "C1b Test Halford Demo Ltd",
  abc: "C1b Test ABC Fintech Ltd",
  third: "C1b Test Third Operator Ltd",
};
const PERSON = {
  martin: id("0002", "01"),
  priya: id("0002", "02"),
  tom: id("0002", "03"),
  ade: id("0002", "04"),
  // Two membership rows at ONE operator and no seat: one operator, not two.
  dee: id("0002", "05"),
  // A participation on one venue and nothing else: the venue, not a desk.
  ivy: id("0002", "06"),
  // Participations on two venues and nothing else: the chooser.
  uma: id("0002", "07"),
  // One seat, revoked: nothing at all.
  rex: id("0002", "08"),
  // A row in `users` and nowhere else.
  nobody: id("0002", "09"),
};
const ENTITY = {
  walkthrough: id("0003", "01"),
  riverside: id("0003", "02"),
  cinecity: id("0003", "03"),
  third: id("0003", "04"),
};
const ASSET = {
  // A, B and C of the design page, ids out of step with the clock (A is the
  // oldest and carries the largest id), and the third operator's D.
  walkthrough: id("0004", "0c"),
  riverside: id("0004", "0a"),
  cinecity: id("0004", "0b"),
  third: id("0004", "0d"),
};
// The venues: Halford's is the OLDER and carries the LATER id and name.
const VENUE = {
  abc: { id: id("0005", "01"), slug: "c1b-test-abc-market", name: "C1b Test ABC Market" },
  halford: { id: id("0005", "02"), slug: "c1b-test-halford-market", name: "C1b Test Halford Market" },
};
const INVITATION = {
  tomAbc: id("0006", "01"),
  ivyAbc: id("0006", "02"),
  umaAbc: id("0006", "03"),
  umaHalford: id("0006", "04"),
};
const PARTICIPATION = {
  tomAbc: id("0007", "01"),
  ivyAbc: id("0007", "02"),
  umaAbc: id("0007", "03"),
  umaHalford: id("0007", "04"),
};
const MEMBERSHIP = {
  martin: id("0009", "01"),
  ade: id("0009", "02"),
  deeHalfordWeaker: id("0009", "03"),
  deeHalford: id("0009", "04"),
};
const CHAIN = { riverside: id("000a", "01") };
const CHAIN_CODE = "C1BTESTB";
const ON_CHAIN_ID = 41;

/** A fixed clock: nothing here reads `now()` for a value an assertion compares. */
const T0 = "2026-10-01T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

/**
 * The seats, in the order they are planted. Priya's seat in the OTHER operator
 * goes first; the last two are REVOKED when planted — Priya's in the third
 * operator (test 5's decoy) and Rex's only tie to anyone (test 4's).
 */
const SEATS: ReadonlyArray<readonly [string, string, string, string, string, string, boolean]> = [
  [id("0008", "01"), TENANT.abc, ASSET.cinecity, PERSON.priya, "mediator", PERSON.ade, false],
  [id("0008", "02"), TENANT.halford, ASSET.walkthrough, PERSON.priya, "mediator", PERSON.martin, false],
  [id("0008", "03"), TENANT.halford, ASSET.riverside, PERSON.priya, "mediator", PERSON.martin, false],
  [id("0008", "04"), TENANT.halford, ASSET.riverside, PERSON.priya, "auditor", PERSON.martin, false],
  [id("0008", "05"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "mediator", PERSON.martin, false],
  [id("0008", "06"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "issuer", PERSON.martin, false],
  [id("0008", "07"), TENANT.halford, ASSET.riverside, PERSON.martin, "mediator", PERSON.martin, false],
  [id("0008", "08"), TENANT.halford, ASSET.walkthrough, PERSON.tom, "auditor", PERSON.martin, false],
  [id("0008", "09"), TENANT.third, ASSET.third, PERSON.priya, "mediator", PERSON.ade, true],
  [id("0008", "0a"), TENANT.halford, ASSET.walkthrough, PERSON.rex, "auditor", PERSON.martin, true],
];

const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

let owner: Pool;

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
  return { name: refusal.name, message: refusal.message, carries: Object.fromEntries(Object.entries(refusal)) };
}

/** Deletes this file's rows, children first. Every statement is tried; the first failure is thrown last. */
async function sweep(): Promise<void> {
  const failures: unknown[] = [];
  const run = (text: string, values: unknown[]) =>
    owner.query(text, values).catch((cause: unknown) => void failures.push(cause));
  for (const table of [
    "chain_assets",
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
  for (const [index, [seatId, tenantId, assetId, userId, role, grantedBy, revoked]] of SEATS.entries()) {
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        seatId,
        tenantId,
        assetId,
        userId,
        role,
        grantedBy,
        at(index),
        revoked ? at(50 + index) : null,
        revoked ? grantedBy : null,
      ],
    );
  }
}

beforeAll(async () => {
  owner = ownerPool();
  await sweep();

  await owner.query(
    `insert into tenants (id, name, slug, created_at) values
       ($1, $2, $3, $4), ($5, $6, $7, $8), ($9, $10, $11, $12)`,
    [
      TENANT.halford, NAME.halford, SLUG.halford, at(0),
      TENANT.abc, NAME.abc, SLUG.abc, at(1),
      TENANT.third, NAME.third, SLUG.third, at(2),
    ],
  );
  for (const [name, userId] of Object.entries(PERSON)) {
    await owner.query(`insert into users (id, email) values ($1, $2)`, [userId, `${name}@c1b-test.invalid`]);
  }

  // Dee's weaker row before her stronger one (rule 16, as C1a's test 5).
  for (const [rowId, tenantId, userId, role] of [
    [MEMBERSHIP.deeHalfordWeaker, TENANT.halford, PERSON.dee, "member"],
    [MEMBERSHIP.deeHalford, TENANT.halford, PERSON.dee, "admin"],
    [MEMBERSHIP.martin, TENANT.halford, PERSON.martin, "owner"],
    [MEMBERSHIP.ade, TENANT.abc, PERSON.ade, "owner"],
  ] as const) {
    await owner.query(`insert into memberships (id, tenant_id, user_id, role) values ($1, $2, $3, $4)`, [
      rowId,
      tenantId,
      userId,
      role,
    ]);
  }

  // One issuer of record per asset (ADR-0012), so the card's join is proven by
  // a name that differs from the operator's and from the asset's.
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1, $2, 'C1b Test Walkthrough Holdings Ltd', 'company', 'GB', 'C1B00001'),
            ($3, $2, 'C1b Test Riverside Developments Ltd', 'company', 'GB', 'C1B00002'),
            ($4, $5, 'C1b Test Cinecity Fund LP', 'fund', 'GB', 'C1B00003'),
            ($6, $7, 'C1b Test Third Issuer Ltd', 'company', 'GB', 'C1B00004')`,
    [ENTITY.walkthrough, TENANT.halford, ENTITY.riverside, ENTITY.cinecity, TENANT.abc, ENTITY.third, TENANT.third],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
     values ($1, $2, $3, 'Walkthrough Ordinaries', 'equity_share', 5000, $4),
            ($5, $2, $6, 'Riverside Loan Notes', 'bond_note', 1000, $7),
            ($8, $9, $10, 'Cinecity Fund units', 'fund_unit', 100000, $11),
            ($12, $13, $14, 'Third Operator Shares', 'equity_share', 10, $15)`,
    [
      ASSET.walkthrough, TENANT.halford, ENTITY.walkthrough, at(0),
      ASSET.riverside, ENTITY.riverside, at(1),
      ASSET.cinecity, TENANT.abc, ENTITY.cinecity, at(2),
      ASSET.third, TENANT.third, ENTITY.third, at(3),
    ],
  );
  // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
  await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc, TENANT.third]);
  // B is tokenised; A and C are not — the pair that diverges on the card.
  await owner.query(
    `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state, created_at)
     values ($1, $2, $3, $4, $5, 0, 1000, 'complete', $6)`,
    [CHAIN.riverside, TENANT.halford, ASSET.riverside, ON_CHAIN_ID, CHAIN_CODE, at(5)],
  );

  // The venues — Halford's older, ABC's lower id and earlier name — and the
  // participations: Tom's on ABC (inside ABC's tenant, not a seat), Ivy's one,
  // Uma's two.
  await owner.query(
    `insert into marketplaces (id, tenant_id, name, slug, created_at)
     values ($1, $2, $3, $4, $5), ($6, $7, $8, $9, $10)`,
    [
      VENUE.halford.id, TENANT.halford, VENUE.halford.name, VENUE.halford.slug, at(13),
      VENUE.abc.id, TENANT.abc, VENUE.abc.name, VENUE.abc.slug, at(14),
    ],
  );
  for (const [invitationId, participationId, tenantId, venueId, userId, invitedBy, label] of [
    [INVITATION.tomAbc, PARTICIPATION.tomAbc, TENANT.abc, VENUE.abc.id, PERSON.tom, PERSON.ade, "tom-abc"],
    [INVITATION.ivyAbc, PARTICIPATION.ivyAbc, TENANT.abc, VENUE.abc.id, PERSON.ivy, PERSON.ade, "ivy-abc"],
    [INVITATION.umaAbc, PARTICIPATION.umaAbc, TENANT.abc, VENUE.abc.id, PERSON.uma, PERSON.ade, "uma-abc"],
    [INVITATION.umaHalford, PARTICIPATION.umaHalford, TENANT.halford, VENUE.halford.id, PERSON.uma, PERSON.martin, "uma-halford"],
  ] as const) {
    await owner.query(
      `insert into invitations
         (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by)
       values ($1, $2, $3, $4, $5, $6, $7, 'redeemed', $8, $9)`,
      [invitationId, tenantId, venueId, `${label}@c1b-test.invalid`, `c1b-test-${label}`, at(240), invitedBy, at(3), userId],
    );
    await owner.query(
      `insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id, created_at)
       values ($1, $2, $3, $4, $5, $6)`,
      [participationId, tenantId, venueId, userId, invitationId, at(4)],
    );
  }
});

afterAll(async () => {
  try {
    await sweep();
  } finally {
    await owner.end();
  }
});

const seats = (issuer: number, mediator: number, auditor: number) => ({ issuer, mediator, auditor });

describe("the landing — where a person's standing sends them after sign-in (SPEC-0005 C1b)", () => {
  beforeEach(plantSeats);

  it("4 · the landings — one operator is its desk, several the chooser, a venue alone the venue, nothing the chooser too (desk chore 1)", async () => {
    // THE DECOY IS WITHIN REACH: Rex's revoked seat is a row of his own, and a
    // read under his context that forgets `revoked_at` finds it — and would
    // send him to a desk he has no seat at.
    const forgetful = await withUser(PERSON.rex, (tx) =>
      tx.execute(sql`select tenant_id, revoked_at from seats where user_id = ${PERSON.rex}`),
    );
    expect(forgetful.rows).toHaveLength(1);
    expect((forgetful.rows[0] as { revoked_at: Date | null }).revoked_at).not.toBeNull();

    // Seats at two operators: the chooser.
    expect(await landingFor(PERSON.priya)).toBe("/o");
    // A seat at one operator and a participation elsewhere: the desk — the
    // participation is not a second operator.
    expect(await landingFor(PERSON.tom)).toBe(`/o/${SLUG.halford}/desk`);
    // A membership and no seat: that operator's desk, which opens empty.
    expect(await landingFor(PERSON.ade)).toBe(`/o/${SLUG.abc}/desk`);
    // Several rows — three seats and a membership — at ONE operator: its desk.
    expect(await landingFor(PERSON.martin)).toBe(`/o/${SLUG.halford}/desk`);
    // Two membership rows at one operator: one operator.
    expect(await landingFor(PERSON.dee)).toBe(`/o/${SLUG.halford}/desk`);
    // A participation on one venue and nothing else: the venue.
    expect(await landingFor(PERSON.ivy)).toBe(`/m/${VENUE.abc.slug}`);
    // Participations on two venues: the chooser.
    expect(await landingFor(PERSON.uma)).toBe("/o");
    // A revoked seat is not standing; a person with no rows has none — and the
    // chooser, which renders its empty state, is where nothing lands (desk chore 1).
    expect(await landingFor(PERSON.rex)).toBe("/o");
    expect(await landingFor(PERSON.nobody)).toBe("/o");
  });

  it("4b · landingOf is the landing of a standing already read — null for none at all, landingFor's answer for everyone else (desk chore 1, addendum 1 item 13)", async () => {
    // Pure: no read, and the empty standing is the one null.
    expect(landingOf({ operators: [], venues: [], platform: false })).toBeNull();
    expect(landingOf(await listStanding(PERSON.rex))).toBeNull();
    expect(landingOf(await listStanding(PERSON.nobody))).toBeNull();
    for (const person of ["priya", "tom", "ade", "martin", "dee", "ivy", "uma"] as const) {
      const standing = await listStanding(PERSON[person]);
      expect(landingOf(standing), person).not.toBeNull();
      expect(landingOf(standing), person).toBe(await landingFor(PERSON[person]));
    }
  });
});

describe("the chooser — the two lists a person stands in", () => {
  beforeEach(plantSeats);

  it("5 · Priya's operators are the two she holds live seats at, oldest first — never the third, where her only seat is revoked", async () => {
    // THE DECOY IS WITHIN REACH: her revoked seat in the third operator is a
    // row of her own, and a read that forgets `revoked_at` lists three tenants.
    const forgetful = await withUser(PERSON.priya, (tx) =>
      tx.execute(sql`select distinct tenant_id from seats where user_id = ${PERSON.priya}`),
    );
    expect((forgetful.rows as { tenant_id: string }[]).map((row) => row.tenant_id).sort()).toEqual(
      [TENANT.abc, TENANT.halford, TENANT.third].sort(),
    );

    expect(await listStanding(PERSON.priya)).toEqual({
      operators: [
        { tenantId: TENANT.halford, name: NAME.halford, slug: SLUG.halford, seats: seats(0, 2, 1), membership: null },
        { tenantId: TENANT.abc, name: NAME.abc, slug: SLUG.abc, seats: seats(0, 1, 0), membership: null },
      ],
      venues: [],
      platform: false,
    });

    // Martin: his seats counted by role, and his membership beside them.
    expect(await listStanding(PERSON.martin)).toEqual({
      operators: [
        { tenantId: TENANT.halford, name: NAME.halford, slug: SLUG.halford, seats: seats(1, 2, 0), membership: "owner" },
      ],
      venues: [],
      platform: false,
    });

    // Dee: a membership is standing with no seat, the strongest of her rows
    // (the heap's first is her weaker one — C1a's test 5 proves the plan).
    expect(await listStanding(PERSON.dee)).toEqual({
      operators: [
        { tenantId: TENANT.halford, name: NAME.halford, slug: SLUG.halford, seats: seats(0, 0, 0), membership: "admin" },
      ],
      venues: [],
      platform: false,
    });

    // And nobody stands nowhere.
    expect(await listStanding(PERSON.nobody)).toEqual({ operators: [], venues: [], platform: false });
    expect(await listStanding(PERSON.rex)).toEqual({ operators: [], venues: [], platform: false });
  });

  it("6 · Tom's venue is where he invests, never where he holds seats — and Uma's two venues read oldest first", async () => {
    // The decoy, within his own reach: a row of Tom's inside ABC's tenant.
    const own = await withUser(PERSON.tom, (tx) =>
      tx.execute(sql`select tenant_id from participations where user_id = ${PERSON.tom}`),
    );
    expect(own.rows).toEqual([{ tenant_id: TENANT.abc }]);

    const tom = await listStanding(PERSON.tom);
    expect(tom).toEqual({
      operators: [
        { tenantId: TENANT.halford, name: NAME.halford, slug: SLUG.halford, seats: seats(0, 0, 1), membership: null },
      ],
      venues: [{ marketplaceId: VENUE.abc.id, name: VENUE.abc.name, slug: VENUE.abc.slug }],
      platform: false,
    });
    expect(tom.operators.map((operator) => operator.tenantId)).not.toContain(TENANT.abc);

    // Halford's venue is older; ABC's has the lower id and the earlier name.
    expect(await listStanding(PERSON.uma)).toEqual({
      operators: [],
      venues: [
        { marketplaceId: VENUE.halford.id, name: VENUE.halford.name, slug: VENUE.halford.slug },
        { marketplaceId: VENUE.abc.id, name: VENUE.abc.name, slug: VENUE.abc.slug },
      ],
      platform: false,
    });
  });
});

describe("the cards — what /o/[slug]/desk renders by", () => {
  beforeEach(plantSeats);

  it("7 · the cards are the resolver's seats — issuer of record, instrument, supply, tokenised or not, the roles as pills; a revoked seat is gone", async () => {
    const priyaAtHalford = {
      walkthrough: {
        assetId: ASSET.walkthrough,
        name: "Walkthrough Ordinaries",
        issuerOfRecord: "C1b Test Walkthrough Holdings Ltd",
        instrument: "ordinary shares",
        supply: "5,000",
        chain: null,
        roles: ["mediator"],
      },
      riverside: {
        assetId: ASSET.riverside,
        name: "Riverside Loan Notes",
        issuerOfRecord: "C1b Test Riverside Developments Ltd",
        instrument: "loan notes",
        supply: "1,000",
        chain: { onChainAssetId: ON_CHAIN_ID, code: CHAIN_CODE },
        roles: ["mediator", "auditor"],
      },
    };
    // Oldest asset first — A carries the largest id and sorts last by name.
    expect(await listDeskCards(await resolveDesk(PERSON.priya, SLUG.halford))).toEqual([
      priyaAtHalford.walkthrough,
      priyaAtHalford.riverside,
    ]);
    expect(await listDeskCards(await resolveDesk(PERSON.priya, SLUG.abc))).toEqual([
      {
        assetId: ASSET.cinecity,
        name: "Cinecity Fund units",
        issuerOfRecord: "C1b Test Cinecity Fund LP",
        instrument: "fund units",
        supply: "100,000",
        chain: null,
        roles: ["mediator"],
      },
    ]);
    // Martin was granted mediator on A before issuer: the pills read in the
    // order of the roles, not of the grants.
    expect(
      (await listDeskCards(await resolveDesk(PERSON.martin, SLUG.halford))).map((card) => [card.name, card.roles]),
    ).toEqual([
      ["Walkthrough Ordinaries", ["issuer", "mediator"]],
      ["Riverside Loan Notes", ["mediator"]],
    ]);

    // Revoke B's auditor seat — an UPDATE by the app role under the tenant —
    // and B stays on her desk by the mediator's, one pill fewer.
    await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`
        update seats set revoked_at = ${at(100)}, revoked_by = ${PERSON.martin}
         where asset_id = ${ASSET.riverside} and user_id = ${PERSON.priya} and role = 'auditor'
           and revoked_at is null`),
    );
    expect(await listDeskCards(await resolveDesk(PERSON.priya, SLUG.halford))).toEqual([
      priyaAtHalford.walkthrough,
      { ...priyaAtHalford.riverside, roles: ["mediator"] },
    ]);

    // A member with no seat has no cards, and the empty desk is not a refusal.
    expect(await listDeskCards(await resolveDesk(PERSON.ade, SLUG.abc))).toEqual([]);
  });

  it("8 · a desk forged to carry another tenant's asset is refused in the one sentence, with the issuer of record joined in", async () => {
    const real = await resolveDesk(PERSON.priya, SLUG.abc);
    const forged: Desk = { ...real, seats: [...real.seats, { assetId: ASSET.walkthrough, role: "mediator" }] };
    // A's issuer of record exists — in Halford. The join must not find it
    // from under ABC's context, and the refusal must not say so.
    expect(await refusalOf(() => listDeskCards(forged))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.priya, SLUG.nowhere)),
    );
    // And the same for an asset that is nobody's.
    const nowhere: Desk = { ...real, seats: [{ assetId: id("0004", "ee"), role: "auditor" }] };
    expect(await refusalOf(() => listDeskCards(nowhere))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.priya, SLUG.nowhere)),
    );
  });
});

describe("the formatter — (amount, decimals) through integers only (I-13)", () => {
  it("9 · prints exactly `decimals` places and groups the whole part — 5,000 · 1.234567 · 5.000000", () => {
    expect(formatTokenAmount(5000n, 0)).toBe("5,000");
    expect(formatTokenAmount(1234567n, 6)).toBe("1.234567");
    expect(formatTokenAmount(5000000n, 6)).toBe("5.000000");
    // The edges: nothing, less than one unit, a grouped whole with places, and
    // a count past 2^53 that a float would have rounded.
    expect(formatTokenAmount(0n, 0)).toBe("0");
    expect(formatTokenAmount(0n, 6)).toBe("0.000000");
    expect(formatTokenAmount(5n, 6)).toBe("0.000005");
    expect(formatTokenAmount(1234567890123n, 2)).toBe("12,345,678,901.23");
    expect(formatTokenAmount(100000000n, 0)).toBe("100,000,000");
    expect(formatTokenAmount(9007199254740993n, 0)).toBe("9,007,199,254,740,993");
    expect(formatTokenAmount(9007199254740993n, 3)).toBe("9,007,199,254,740.993");
    // Refused, never guessed: a negative quantity, a fractional or negative
    // exponent, and a float where a bigint belongs.
    expect(() => formatTokenAmount(-1n, 0)).toThrow();
    expect(() => formatTokenAmount(1n, -1)).toThrow();
    expect(() => formatTokenAmount(1n, 1.5)).toThrow();
    expect(() => formatTokenAmount(1 as unknown as bigint, 0)).toThrow();
  });

  it("9 · R2a, the one parser (F7): whole units as typed → minor units at the exponent, and back through the field's form — anything else is null, never a guess", () => {
    expect(parseTokenAmount("25000", 0)).toBe(25_000n);
    expect(parseTokenAmount(" 50 ", 0), "trimmed").toBe(50n);
    // A NUMBER FIELD POSTS DIGITS ALONE: the formatter's grouped `25,000` is the formatter's, refused as any comma is.
    expect(parseTokenAmount("25,000", 0), "grouped as the formatter prints it").toBeNull();
    expect(parseTokenAmount("25000", 6), "the point put back by the exponent").toBe(25_000_000_000n);
    expect(parseTokenAmount("9223372036854775807", 0), "the column's largest").toBe(9223372036854775807n);
    for (const typed of ["", "0x10", "-5", "+5", "1.5", "25 000", "2,50", "25,0000", "1e3", "abc", "9223372036854775808", "1".repeat(40)]) {
      expect(parseTokenAmount(typed, 0), JSON.stringify(typed)).toBeNull();
    }
    // PAST THE COLUMN ONLY ONCE SCALED: whole units that fit, times the exponent, may not.
    expect(parseTokenAmount("9223372036854775807", 1)).toBeNull();
    expect(() => parseTokenAmount("5", -1)).toThrow();
    // THE FIELD'S FORM, the parser's input: round trips both ways, and a count that is not whole units is no field's.
    expect(typedTokenAmount(25_000n, 0)).toBe("25000");
    expect(typedTokenAmount(25_000_000_000n, 6)).toBe("25000");
    expect(parseTokenAmount(typedTokenAmount(123_456_000n, 3) ?? "", 3)).toBe(123_456_000n);
    expect(typedTokenAmount(1_234_567n, 6), "1.234567 units is not a whole count").toBeNull();
  });

  it("9 · and its source reaches for no float — read from the file, comments stripped", () => {
    const file = path.join(SRC, "modules", "platform", "token-amount.ts");
    const source = code(readFileSync(file, "utf8"));
    expect(source, "the formatter lives in its own file, so this scan reads the right one").toContain(
      "export function formatTokenAmount",
    );
    // The tokens are spelled in pieces: the tracked-file money scan reads
    // this file too, and would flag them written whole.
    const forbidden = [
      ["\\b", "Num", "ber\\s*\\("],
      ["\\b", "parse", "Float\\b"],
      ["\\b", "to", "Fixed\\b"],
      ["\\b", "Math\\.", "round\\b"],
      ["\\b", "\\d+\\.", "\\d+\\b"],
      ["\\b", "parse", "Int\\b"],
    ].map((parts) => new RegExp(parts.join("")));
    for (const rule of forbidden) {
      expect(rule.test(source), `${file} matches ${rule}`).toBe(false);
    }
  });
});

describe("the sweep", () => {
  it("10 · leaves nothing behind — a check broader than the delete (rule 10)", async () => {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants
                where slug like 'c1b-test-%' or id::text like 'c1bde5c0-%')::int as tenants,
              (select count(*) from marketplaces where slug like 'c1b-test-%')::int as marketplaces,
              (select count(*) from users
                where email like '%@c1b-test.invalid' or id::text like 'c1bde5c0-%')::int as users,
              (select count(*) from seats
                where id::text like 'c1bde5c0-%' or tenant_id::text like 'c1bde5c0-%'
                   or user_id::text like 'c1bde5c0-%' or granted_by::text like 'c1bde5c0-%')::int as seats,
              (select count(*) from chain_assets where code = $1 or id::text like 'c1bde5c0-%')::int as chain`,
      [CHAIN_CODE],
    );
    expect(rows).toEqual([{ tenants: 0, marketplaces: 0, users: 0, seats: 0, chain: 0 }]);
  });
});
