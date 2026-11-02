/**
 * SPEC-0005 C1c — THE ASSET PAGE'S DECOYS, the module's half
 * (`docs/specs/SPEC-0005-briefs/c1c.md`, "What the Builder writes first";
 * tests 1–4, 6 and 7 here, their page halves and test 5 in
 * `app/o/__tests__/asset-page.test.tsx`, test 8 in `desk-page.test.tsx`,
 * test 9 in the five files commit 2 scoped, test 10 the suites around this
 * one).
 *
 * What C1c adds is read entirely under the desk's tenant, by the resolver's
 * seats: who may open an asset's page (a live seat on THAT asset, or a
 * membership of the operator — a seat elsewhere in the operator is not
 * admission), who holds which seat on it, which offerings are its, and which
 * tabs are live. Every test here plants the row a careless read would reach —
 * a revoked seat older than every live one, a seat on the sibling asset, an
 * offering on the sibling asset, a grant order out of step with ids and names
 * — and asserts the answer it must not give.
 *
 * COMMITTED RED behind throwing stubs (commit 3): `resolveAsset`,
 * `listAssetSeats`, `listAssetOfferings` and `tabsFor` exist with their real
 * signatures and throw "C1c: not built", so `typecheck` is green and the only
 * red is these tests' own. Commit 4 turns them green without an edit here.
 *
 * DESK CHORE 4 (the order §0.2, §0.3, §3; addendum 1 §2): the tab rule
 * becomes a STANDING's rule — the seats and the membership — and the tabs six:
 * Overview for anyone the page admits; Offerings and Orders for the owner, an
 * admin or the issuer seat; Settlements for the owner or an admin; Mediate and
 * Audit by their seats. Each tab carries the reason it is a ghost where it is
 * one, and the page opens on the requested live tab, else Overview — which is
 * live for everyone admitted, so nothing is ever left closed. Tests 3 and 4
 * pin it; test 7 pins `listAssetOfferings`' new fields (the pinned version,
 * the price, the currency, the tokens offered — what the Offerings tab's row
 * and the Overview's *Rulesets in use* read). `tabsFor` is called through the
 * new signature's type until commit 4 gives it that signature, so `typecheck`
 * stays green and the red is the call's own.
 *
 * THIS FILE'S OWN NAMESPACE (rule 27): every id begins `a55e7c1c-`, every slug
 * `c1c-asset-`, every address ends `@c1c-asset.invalid`; the chain code is
 * `C1CASSET`, the asset names carry a `C1c ` prefix. The design page's fixture
 * in SHAPE — two operators, three assets, four people — under names of its
 * own, so the suite passes beside `pnpm fixture:desk` on the founder's
 * database, plus three more people for the decoys this increment needs: Zara,
 * an issuer whose grant on B is the oldest and whose name and id sort LAST;
 * Rex, whose seat on B is older still and revoked; Eve, who has no display
 * name and a seat on A only.
 *
 * THE STRIP'S DECOY IS PLANTED TO WIN UNDER THE QUERY'S OWN PLAN (rule 16):
 * B's seats are inserted in REVERSE grant order, so the heap's first row is
 * the newest grant; the oldest grant belongs to the person with the LARGEST
 * user id, so an index walk reads her last too; and the test asserts, before
 * asking the module, that an unordered read does NOT return her first.
 *
 * Seeded as the owner (ADR-0010), read as `fiamora_app` through the module.
 * The last test sweeps this namespace and counts what is left, with a check
 * broader than the delete (rule 10).
 */
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { withTenant } from "@/db";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import {
  DeskRefusal,
  listAssetOfferings,
  listAssetSeats,
  resolveAsset,
  resolveDesk,
  tabsFor,
} from "../index";

const id = (group: string, n: string) => `a55e7c1c-${group}-4000-8000-0000000000${n}`;

/**
 * The five tabs in their order, each with the reason it is a ghost where it is one (desk chore 4) — Mediate folded
 * into Settlements, whose readers are the owner or an admin, the mediator seat and the auditor seat (desk chore 8c, §0.3).
 */
/** The six tabs' row (desk chore 9: Holders between Orders and Settlements). */
const SIX = (live: Record<"overview" | "offerings" | "orders" | "holders" | "settlements" | "audit", boolean>) => [
  { id: "overview", live: live.overview, reason: null },
  { id: "offerings", live: live.offerings, reason: "issuer-or-admin" },
  { id: "orders", live: live.orders, reason: "issuer-or-admin" },
  { id: "holders", live: live.holders, reason: "issuer-auditor-or-admin" },
  { id: "settlements", live: live.settlements, reason: "owner-mediator-or-auditor" },
  { id: "audit", live: live.audit, reason: "no-seat" },
];

// ABC takes the lower id; Halford is the older operator.
const TENANT = { abc: id("0001", "01"), halford: id("0001", "02") };
const SLUG = { halford: "c1c-asset-halford", abc: "c1c-asset-abc", nowhere: "c1c-asset-no-such-operator" };
const NAME = { halford: "C1c Asset Halford Demo Ltd", abc: "C1c Asset ABC Fintech Ltd" };
const PERSON = {
  martin: id("0002", "01"),
  priya: id("0002", "02"),
  tom: id("0002", "03"),
  // The oldest grant on B, the largest id among B's holders, the last name.
  zara: id("0002", "04"),
  ade: id("0002", "05"),
  // A seat on B older than every live one — revoked.
  rex: id("0002", "06"),
  // No display name; a seat on A only.
  eve: id("0002", "07"),
};
const DISPLAY: Record<keyof typeof PERSON, string | null> = {
  martin: "Martin H.",
  priya: "Priya S.",
  tom: "Tom R.",
  zara: "Zara I.",
  ade: "Ade O.",
  rex: null,
  eve: null,
};
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@c1c-asset.invalid`])) as Record<
  keyof typeof PERSON,
  string
>;
const ENTITY = { walkthrough: id("0003", "01"), riverside: id("0003", "02"), cinecity: id("0003", "03") };
const ASSET = {
  walkthrough: id("0004", "0a"),
  riverside: id("0004", "0b"),
  cinecity: id("0004", "0c"),
  // An id that is nobody's.
  nobody: id("0004", "ee"),
};
const ASSET_NAME = {
  walkthrough: "C1c Walkthrough Ordinaries",
  riverside: "C1c Riverside Loan Notes",
  cinecity: "C1c Cinecity Fund units",
};
const VENUE = {
  halford: { id: id("0005", "01"), slug: "c1c-asset-halford-market", name: "C1c Asset Halford Market" },
  abc: { id: id("0005", "02"), slug: "c1c-asset-abc-market", name: "C1c Asset ABC Market" },
};
const OFFERING = { a: id("0006", "0a"), b: id("0006", "0b") };
const CHAIN = { riverside: id("0007", "01") };
const CHAIN_CODE = "C1CASSET";
const ON_CHAIN_ID = 43;
const MEMBERSHIP = { martin: id("0008", "01"), ade: id("0008", "02") };

/** A fixed clock: nothing here reads `now()` for a value an assertion compares. */
const T0 = "2026-10-02T09:00:00.000Z";
const at = (hours: number) => new Date(Date.parse(T0) + hours * 3_600_000).toISOString();

/**
 * The seats, IN THE ORDER THEY ARE INSERTED — which is not the order they were
 * granted. B's live seats go in newest-first, so the heap's first row is
 * Martin's (the 4th grant) and the oldest grant, Zara's, is the last row; Rex's
 * revoked seat on B is older than all of them. On A, Martin's mediator seat is
 * granted BEFORE his issuer seat, so roles read by grant order would say
 * "mediator, issuer".
 */
const SEATS: ReadonlyArray<readonly [string, string, string, string, string, string, number, boolean]> = [
  // [id, tenant, asset, user, role, grantedBy, grantedAt (hours), revoked]
  [id("0009", "05"), TENANT.halford, ASSET.riverside, PERSON.martin, "mediator", PERSON.martin, 13, false],
  [id("0009", "04"), TENANT.halford, ASSET.riverside, PERSON.priya, "auditor", PERSON.martin, 12, false],
  [id("0009", "03"), TENANT.halford, ASSET.riverside, PERSON.priya, "mediator", PERSON.martin, 11, false],
  [id("0009", "02"), TENANT.halford, ASSET.riverside, PERSON.zara, "issuer", PERSON.martin, 10, false],
  [id("0009", "06"), TENANT.halford, ASSET.riverside, PERSON.rex, "auditor", PERSON.martin, 9, true],
  [id("0009", "07"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "mediator", PERSON.martin, 1, false],
  [id("0009", "08"), TENANT.halford, ASSET.walkthrough, PERSON.martin, "issuer", PERSON.martin, 2, false],
  [id("0009", "09"), TENANT.halford, ASSET.walkthrough, PERSON.priya, "mediator", PERSON.martin, 3, false],
  [id("0009", "0a"), TENANT.halford, ASSET.walkthrough, PERSON.tom, "auditor", PERSON.martin, 4, false],
  [id("0009", "0b"), TENANT.halford, ASSET.walkthrough, PERSON.eve, "auditor", PERSON.martin, 5, false],
  [id("0009", "0c"), TENANT.abc, ASSET.cinecity, PERSON.priya, "mediator", PERSON.ade, 20, false],
  [id("0009", "0d"), TENANT.abc, ASSET.cinecity, PERSON.zara, "issuer", PERSON.ade, 21, false],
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
  for (const table of ["chain_assets", "seats", "offerings", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await run(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await run(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await run(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
  if (failures.length > 0) throw failures[0];
}

async function plantSeats(): Promise<void> {
  await owner.query(`delete from seats where tenant_id = any($1::uuid[])`, [TENANTS]);
  for (const [seatId, tenantId, assetId, userId, role, grantedBy, hours, revoked] of SEATS) {
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [seatId, tenantId, assetId, userId, role, grantedBy, at(hours), revoked ? at(50 + hours) : null, revoked ? grantedBy : null],
    );
  }
}

beforeAll(async () => {
  owner = ownerPool();
  await sweep();

  await owner.query(
    `insert into tenants (id, name, slug, created_at) values ($1, $2, $3, $4), ($5, $6, $7, $8)`,
    [TENANT.halford, NAME.halford, SLUG.halford, at(0), TENANT.abc, NAME.abc, SLUG.abc, at(1)],
  );
  for (const [name, userId] of Object.entries(PERSON) as [keyof typeof PERSON, string][]) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
      userId,
      EMAIL[name],
      DISPLAY[name],
    ]);
  }
  for (const [rowId, tenantId, userId] of [
    [MEMBERSHIP.martin, TENANT.halford, PERSON.martin],
    [MEMBERSHIP.ade, TENANT.abc, PERSON.ade],
  ] as const) {
    await owner.query(`insert into memberships (id, tenant_id, user_id, role) values ($1, $2, $3, 'owner')`, [
      rowId,
      tenantId,
      userId,
    ]);
  }
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1, $2, 'C1c Asset Walkthrough Holdings Ltd', 'company', 'GB', 'C1CA0001'),
            ($3, $2, 'C1c Asset Riverside Developments Ltd', 'company', 'GB', 'C1CA0002'),
            ($4, $5, 'C1c Asset Cinecity Fund LP', 'fund', 'GB', 'C1CA0003')`,
    [ENTITY.walkthrough, TENANT.halford, ENTITY.riverside, ENTITY.cinecity, TENANT.abc],
  );
  // THE DENOMINATIONS DIVERGE (desk chore 4, addendum 3; rule 20): A and B in
  // the default, C in EUR — a read that printed the default would pass A and
  // fail C, so C's is the one that proves the column is read.
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, denomination_currency, created_at)
     values ($1, $2, $3, $4, 'equity_share', 5000, 'GBP', $5),
            ($6, $2, $7, $8, 'bond_note', 1000, 'GBP', $9),
            ($10, $11, $12, $13, 'fund_unit', 100000, 'EUR', $14)`,
    [
      ASSET.walkthrough, TENANT.halford, ENTITY.walkthrough, ASSET_NAME.walkthrough, at(0),
      ASSET.riverside, ENTITY.riverside, ASSET_NAME.riverside, at(1),
      ASSET.cinecity, TENANT.abc, ENTITY.cinecity, ASSET_NAME.cinecity, at(2),
    ],
  );
  // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
  await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);
  // B is tokenised; A and C are not — the pair that diverges on the facts line
  // and on whether the Overview carries the chain panel.
  await owner.query(
    `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state, created_at)
     values ($1, $2, $3, $4, $5, 0, 1000, 'complete', $6)`,
    [CHAIN.riverside, TENANT.halford, ASSET.riverside, ON_CHAIN_ID, CHAIN_CODE, at(5)],
  );
  await owner.query(
    `insert into marketplaces (id, tenant_id, name, slug, created_at)
     values ($1, $2, $3, $4, $5), ($6, $7, $8, $9, $10)`,
    [
      VENUE.halford.id, TENANT.halford, VENUE.halford.name, VENUE.halford.slug, at(13),
      VENUE.abc.id, TENANT.abc, VENUE.abc.name, VENUE.abc.slug, at(14),
    ],
  );
  // One offering on each of Halford's assets — A's is the sibling decoy for
  // B's list, and the two differ in status so a list that read the wrong
  // asset's row would say so. C has none.
  await owner.query(
    `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
     values ($1, $2, $3, $4, 'C1c A Tranche', 'live', 150, 'GBP', 100, 'c1c.1', $5),
            ($6, $2, $7, $4, 'C1c B Tranche', 'draft', 250, 'GBP', 10, null, $8)`,
    [OFFERING.a, TENANT.halford, ASSET.walkthrough, VENUE.halford.id, at(15), OFFERING.b, ASSET.riverside, at(16)],
  );
});

afterAll(async () => {
  try {
    await sweep();
  } finally {
    await owner.end();
  }
});

describe("who may open an asset's page (SPEC-0005 C1c)", () => {
  beforeEach(plantSeats);

  it("1 · the forged route — another operator's asset, an id that is nobody's and an id that is not one are refused exactly as an unknown slug", async () => {
    // THE POLICY. Under ABC's tenant, as the app role, A is not a row — and
    // under Halford's it is, so the read is not simply blind (C1a's decoy 3).
    const forged = await withTenant(TENANT.abc, (tx) =>
      tx.execute(sql`select id from assets where id = ${ASSET.walkthrough}`),
    );
    expect(forged.rows).toEqual([]);
    const real = await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`select id from assets where id = ${ASSET.walkthrough}`),
    );
    expect(real.rows).toEqual([{ id: ASSET.walkthrough }]);

    const unknownSlug = await refusalOf(() => resolveDesk(PERSON.priya, SLUG.nowhere));
    const priyaAtAbc = await resolveDesk(PERSON.priya, SLUG.abc);
    // Priya holds a seat on A — in Halford. Her desk at ABC has nothing of it.
    expect(await refusalOf(() => resolveAsset(priyaAtAbc, ASSET.walkthrough))).toEqual(unknownSlug);
    expect(await refusalOf(() => resolveAsset(priyaAtAbc, ASSET.nobody))).toEqual(unknownSlug);
    // Not an id at all: refused in the same words, and never sent to the database.
    expect(await refusalOf(() => resolveAsset(priyaAtAbc, "not-an-id"))).toEqual(unknownSlug);
    // A MEMBERSHIP OPENS ONLY THE OPERATOR'S OWN ASSETS: Ade owns ABC, and A
    // under ABC's context is not a row — the key and the policy, not an `if`.
    const adeAtAbc = await resolveDesk(PERSON.ade, SLUG.abc);
    expect(await refusalOf(() => resolveAsset(adeAtAbc, ASSET.walkthrough))).toEqual(unknownSlug);

    // And the same id opens under the operator it belongs to.
    const priyaAtHalford = await resolveDesk(PERSON.priya, SLUG.halford);
    expect((await resolveAsset(priyaAtHalford, ASSET.walkthrough)).name).toBe(ASSET_NAME.walkthrough);
  });

  it("2 · a seat elsewhere in the operator does not open the page — Tom, auditor on A, is refused on B as on an unknown slug", async () => {
    const tomAtHalford = await resolveDesk(PERSON.tom, SLUG.halford);
    // THE DECOY IS WITHIN REACH: his desk is real and holds a seat — on A.
    expect(tomAtHalford.seats).toEqual([{ assetId: ASSET.walkthrough, role: "auditor" }]);
    expect(tomAtHalford.membership).toBeNull();

    expect(await refusalOf(() => resolveAsset(tomAtHalford, ASSET.riverside))).toEqual(
      await refusalOf(() => resolveDesk(PERSON.tom, SLUG.nowhere)),
    );
    // A opens, by that seat.
    expect(await resolveAsset(tomAtHalford, ASSET.walkthrough)).toMatchObject({
      assetId: ASSET.walkthrough,
      roles: ["auditor"],
      membership: null,
      denominationCurrency: "GBP",
    });
  });

  it("3 · a membership opens the page with no seat — Ade on C: no roles; as the owner, Overview, Offerings, Orders and Settlements live, the two seats' tabs ghosts (desk chore 4)", async () => {
    const adeAtAbc = await resolveDesk(PERSON.ade, SLUG.abc);
    expect(adeAtAbc.seats).toEqual([]);

    expect(await resolveAsset(adeAtAbc, ASSET.cinecity)).toEqual({
      tenantId: TENANT.abc,
      assetId: ASSET.cinecity,
      name: ASSET_NAME.cinecity,
      issuerOfRecord: "C1c Asset Cinecity Fund LP",
      instrument: "fund units",
      supply: "100,000",
      chain: null,
      roles: [],
      membership: "owner",
      legalEntityId: ENTITY.cinecity,
      totalSupply: 100000n,
      // THE ASSET'S OWN DENOMINATION, read from its column — never the default (desk chore 4, addendum 3).
      denominationCurrency: "EUR",
    });
    expect(tabsFor({ roles: [], holdsOperator: true })).toEqual({
      tabs: SIX({ overview: true, offerings: true, orders: true, holders: true, settlements: true, audit: false }),
      open: "overview",
    });
    // A PLAIN MEMBER — standing, no seat, not the operator's owner or an admin: Overview alone, and it is open.
    expect(tabsFor({ roles: [], holdsOperator: false })).toEqual({
      tabs: SIX({ overview: true, offerings: false, orders: false, holders: false, settlements: false, audit: false }),
      open: "overview",
    });
  });

  it("4 · tabs by seats and standing — Priya on B: Overview, Settlements and Audit; Martin on A: all but Audit; a ghost, a retired tab or nonsense asked for by name opens Overview", async () => {
    const priyaAtHalford = await resolveDesk(PERSON.priya, SLUG.halford);
    const b = await resolveAsset(priyaAtHalford, ASSET.riverside);
    expect(b).toEqual({
      tenantId: TENANT.halford,
      assetId: ASSET.riverside,
      name: ASSET_NAME.riverside,
      issuerOfRecord: "C1c Asset Riverside Developments Ltd",
      instrument: "loan notes",
      supply: "1,000",
      chain: { onChainAssetId: ON_CHAIN_ID, code: CHAIN_CODE },
      roles: ["mediator", "auditor"],
      membership: null,
      legalEntityId: ENTITY.riverside,
      totalSupply: 1000n,
      denominationCurrency: "GBP",
    });
    // A MEDIATOR AND AUDITOR ON B, no membership: Overview, Settlements and Audit; the issuer's tabs ghosts (desk chore 8c).
    const priyaOnB = { roles: b.roles, holdsOperator: false };
    expect(tabsFor(priyaOnB)).toEqual({
      tabs: SIX({ overview: true, offerings: false, orders: false, holders: true, settlements: true, audit: true }),
      open: "overview",
    });
    // Asked for by name: a live tab opens; a ghost, a retired tab or nonsense falls back to Overview.
    expect(tabsFor(priyaOnB, "audit").open).toBe("audit");
    expect(tabsFor(priyaOnB, "settlements").open).toBe("settlements");
    expect(tabsFor(priyaOnB, "offerings").open).toBe("overview");
    expect(tabsFor(priyaOnB, "issue").open).toBe("overview");
    // DESK CHORE 8c (§0.3): MEDIATE IS RETIRED, as Issue is — asked for by name, Overview, whoever asks.
    expect(tabsFor(priyaOnB, "mediate").open).toBe("overview");
    expect(tabsFor({ roles: ["issuer", "mediator", "auditor"], holdsOperator: true }, "mediate").open).toBe("overview");
    expect(tabsFor(priyaOnB, "nonsense").open).toBe("overview");
    expect(tabsFor(priyaOnB, null).open).toBe("overview");

    // Martin was granted mediator on A BEFORE issuer: the roles read in the
    // order of the roles. He owns Halford, so the operator's tabs are his too.
    const martinAtHalford = await resolveDesk(PERSON.martin, SLUG.halford);
    const a = await resolveAsset(martinAtHalford, ASSET.walkthrough);
    expect(a).toMatchObject({
      roles: ["issuer", "mediator"],
      membership: "owner",
      chain: null,
      supply: "5,000",
      totalSupply: 5000n,
      legalEntityId: ENTITY.walkthrough,
    });
    expect(tabsFor({ roles: a.roles, holdsOperator: true })).toEqual({
      tabs: SIX({ overview: true, offerings: true, orders: true, holders: true, settlements: true, audit: false }),
      open: "overview",
    });
    expect(tabsFor({ roles: a.roles, holdsOperator: true }, "offerings").open).toBe("offerings");
    // THE ISSUER SEAT ALONE — not the operator's, no reader of the settlements (ruling 6.2): Offerings and Orders, never Settlements.
    expect(tabsFor({ roles: ["issuer"], holdsOperator: false })).toEqual({
      tabs: SIX({ overview: true, offerings: true, orders: true, holders: true, settlements: false, audit: false }),
      open: "overview",
    });
    // EACH OF THE THREE READERS ALONE OPENS SETTLEMENTS (desk chore 8c, §0.3; ruling 6.1): the mediator seat, the auditor seat, the operator.
    expect(tabsFor({ roles: ["mediator"], holdsOperator: false }).tabs.filter((tab) => tab.live).map((tab) => tab.id)).toEqual(["overview", "settlements"]);
    // THE AUDITOR SEAT ALSO READS THE HOLDERS (desk chore 9, ruling 9.1).
    expect(tabsFor({ roles: ["auditor"], holdsOperator: false }).tabs.filter((tab) => tab.live).map((tab) => tab.id)).toEqual([
      "overview",
      "holders",
      "settlements",
      "audit",
    ]);
    expect(tabsFor({ roles: [], holdsOperator: true }).tabs.find((tab) => tab.id === "settlements")?.live).toBe(true);
    // Every seat and the operator: all six.
    expect(tabsFor({ roles: ["issuer", "mediator", "auditor"], holdsOperator: true }).tabs.every((tab) => tab.live)).toBe(true);
  });
});

/**
 * DESK CHORE 9 (the order §0.4; ruling 9.1; addendum 1, E): SIX TABS BY STANDING — Holders between Orders and
 * Settlements, live for the owner or an admin, the issuer seat or the auditor seat, the mediator's ghost saying why
 * (`issuer-auditor-or-admin`). Every standing the resolver can return — the operator held or not, each of the eight
 * sets of seats — and the whole row for each, so a rule that moved any tab is seen.
 */
describe("six tabs by standing (desk chore 9) — every standing, the whole row", () => {
  const ROLES = ["issuer", "mediator", "auditor"] as const;
  const standings = [false, true].flatMap((holdsOperator) =>
    Array.from({ length: 8 }, (_, mask) => ({ holdsOperator, roles: ROLES.filter((_, i) => (mask >> i) & 1) })),
  );
  it.each(standings)("%j", (standing) => {
    const has = (role: (typeof ROLES)[number]) => standing.roles.includes(role);
    const op = standing.holdsOperator;
    expect(tabsFor(standing).tabs.map((tab) => [tab.id, tab.live, tab.reason])).toEqual([
      ["overview", true, null],
      ["offerings", op || has("issuer"), "issuer-or-admin"],
      ["orders", op || has("issuer"), "issuer-or-admin"],
      ["holders", op || has("issuer") || has("auditor"), "issuer-auditor-or-admin"],
      ["settlements", op || has("mediator") || has("auditor"), "owner-mediator-or-auditor"],
      ["audit", has("auditor"), "no-seat"],
    ]);
    // ASKED FOR BY NAME: Holders opens where it is live, and Overview where it is a ghost.
    expect(tabsFor(standing, "holders").open).toBe(op || has("issuer") || has("auditor") ? "holders" : "overview");
  });
});

describe("the strip and the asset's offerings", () => {
  beforeEach(plantSeats);

  it("6 · the strip lists every live seat on the asset, oldest grant first, by name else address — never a revoked one, never a seat on another asset", async () => {
    // THE DECOYS ARE WITHIN REACH, under the tenant as the app role: a read
    // that forgets `revoked_at` finds Rex, older than every live grant …
    const forgetful = await withTenant(TENANT.halford, (tx) =>
      tx.execute(
        sql`select user_id from seats where asset_id = ${ASSET.riverside} order by granted_at limit 1`,
      ),
    );
    expect(forgetful.rows).toEqual([{ user_id: PERSON.rex }]);
    // … and a read that forgets to ORDER does not return the oldest grant
    // first, under whatever plan it takes — Zara's row is the last in the
    // heap and hers is the largest user id (rule 16: the decoy wins).
    const unordered = await withTenant(TENANT.halford, (tx) =>
      tx.execute(
        sql`select user_id from seats where tenant_id = ${TENANT.halford} and asset_id = ${ASSET.riverside} and revoked_at is null`,
      ),
    );
    expect(unordered.rows).toHaveLength(4);
    expect((unordered.rows[0] as { user_id: string }).user_id).not.toBe(PERSON.zara);

    const priyaAtHalford = await resolveDesk(PERSON.priya, SLUG.halford);
    expect(await listAssetSeats(priyaAtHalford, ASSET.riverside)).toEqual([
      { userId: PERSON.zara, name: "Zara I.", roles: ["issuer"] },
      { userId: PERSON.priya, name: "Priya S.", roles: ["mediator", "auditor"] },
      { userId: PERSON.martin, name: "Martin H.", roles: ["mediator"] },
    ]);
    // A: Martin's roles in the order of the roles (mediator was granted
    // first); Eve by her address, having no display name; nobody from B.
    expect(await listAssetSeats(priyaAtHalford, ASSET.walkthrough)).toEqual([
      { userId: PERSON.martin, name: "Martin H.", roles: ["issuer", "mediator"] },
      { userId: PERSON.priya, name: "Priya S.", roles: ["mediator"] },
      { userId: PERSON.tom, name: "Tom R.", roles: ["auditor"] },
      { userId: PERSON.eve, name: EMAIL.eve, roles: ["auditor"] },
    ]);
    // C, under ABC's desk.
    const priyaAtAbc = await resolveDesk(PERSON.priya, SLUG.abc);
    expect(await listAssetSeats(priyaAtAbc, ASSET.cinecity)).toEqual([
      { userId: PERSON.priya, name: "Priya S.", roles: ["mediator"] },
      { userId: PERSON.zara, name: "Zara I.", roles: ["issuer"] },
    ]);
    // And another operator's asset, under this desk, has no seats to list.
    expect(await listAssetSeats(priyaAtAbc, ASSET.riverside)).toEqual([]);

    // Revoke Priya's auditor seat on B — an UPDATE by the app role under the
    // tenant — and the strip loses that role and nothing else.
    await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`
        update seats set revoked_at = ${at(100)}, revoked_by = ${PERSON.martin}
         where asset_id = ${ASSET.riverside} and user_id = ${PERSON.priya} and role = 'auditor'
           and revoked_at is null`),
    );
    expect(await listAssetSeats(priyaAtHalford, ASSET.riverside)).toEqual([
      { userId: PERSON.zara, name: "Zara I.", roles: ["issuer"] },
      { userId: PERSON.priya, name: "Priya S.", roles: ["mediator"] },
      { userId: PERSON.martin, name: "Martin H.", roles: ["mediator"] },
    ]);
  });

  it("7 · the Offerings tab's offerings are this asset's only — the sibling's offering in the same tenant does not appear — and the chain facts are the asset's own", async () => {
    const priyaAtHalford = await resolveDesk(PERSON.priya, SLUG.halford);
    // THE DECOY IS WITHIN REACH: both offerings are rows under this tenant.
    const both = await withTenant(TENANT.halford, (tx) =>
      tx.execute(sql`select asset_id from offerings order by created_at`),
    );
    expect(both.rows).toEqual([{ asset_id: ASSET.walkthrough }, { asset_id: ASSET.riverside }]);

    // DESK CHORE 4 (the order §0.3): the pinned version, and the price and tokens the Offerings tab's row shows.
    expect(await listAssetOfferings(priyaAtHalford, ASSET.riverside)).toEqual([
      // A DRAFT STATES NO REQUIREMENT YET (W1): it is chosen when it publishes — and pins no version.
      {
        id: OFFERING.b,
        name: "C1c B Tranche",
        marketplace: VENUE.halford.name,
        status: "draft",
        requirement: null,
        rulesetVersion: null,
        pricePerTokenMinor: 250n,
        currency: "GBP",
        tokensOffered: 10n,
      },
    ]);
    expect(await listAssetOfferings(priyaAtHalford, ASSET.walkthrough)).toEqual([
      // LIVE SINCE BEFORE W1: its columns at their defaults, so it stated none.
      {
        id: OFFERING.a,
        name: "C1c A Tranche",
        marketplace: VENUE.halford.name,
        status: "live",
        requirement: { kind: "before-w1" },
        rulesetVersion: "c1c.1",
        pricePerTokenMinor: 150n,
        currency: "GBP",
        tokensOffered: 100n,
      },
    ]);
    const zaraAtAbc = await resolveDesk(PERSON.zara, SLUG.abc);
    expect(await listAssetOfferings(zaraAtAbc, ASSET.cinecity)).toEqual([]);
    // Another operator's asset, under this desk: nothing — the policy, not a filter.
    expect(await listAssetOfferings(zaraAtAbc, ASSET.riverside)).toEqual([]);

    // The chain facts come with the asset: B's row, through the seam; A has none.
    const zaraAtHalford = await resolveDesk(PERSON.zara, SLUG.halford);
    expect((await resolveAsset(zaraAtHalford, ASSET.riverside)).chain).toEqual({
      onChainAssetId: ON_CHAIN_ID,
      code: CHAIN_CODE,
    });
    expect((await resolveAsset(priyaAtHalford, ASSET.walkthrough)).chain).toBeNull();
  });
});

describe("the sweep", () => {
  it("10 · leaves nothing behind — a check broader than the delete (rule 10)", async () => {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants
                where slug like 'c1c-asset-%' or id::text like 'a55e7c1c-%')::int as tenants,
              (select count(*) from marketplaces where slug like 'c1c-asset-%')::int as marketplaces,
              (select count(*) from users
                where email like '%@c1c-asset.invalid' or id::text like 'a55e7c1c-%')::int as users,
              (select count(*) from seats
                where id::text like 'a55e7c1c-%' or tenant_id::text like 'a55e7c1c-%'
                   or user_id::text like 'a55e7c1c-%' or granted_by::text like 'a55e7c1c-%')::int as seats,
              (select count(*) from offerings where id::text like 'a55e7c1c-%' or name like 'C1c % Tranche')::int as offerings,
              (select count(*) from chain_assets where code = $1 or id::text like 'a55e7c1c-%')::int as chain`,
      [CHAIN_CODE],
    );
    expect(rows).toEqual([{ tenants: 0, marketplaces: 0, users: 0, seats: 0, offerings: 0, chain: 0 }]);
  });
});
