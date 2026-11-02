/**
 * SPEC-0005 DESK CHORE 4 — THE ISSUANCE TREE'S THREE NEW READS (the order §5;
 * addendum 1 §1.2): every asset of the operator as a card (`listAssetCards`,
 * the entity page's), the ruleset library's *pinned by* (`listOfferingsByRuleset`)
 * and the Invitations page's rows (`listInvitations`).
 *
 * Each plants the row a careless read would reach, PLANTED TO WIN (rule 16):
 * another operator's asset, offering and invitation whose names and clocks sort
 * FIRST, so a read that escaped its tenant would lead with them; an asset
 * created before its sibling but named after it, so a card list ordered by
 * the clock reads the wrong way round; a draft pinned to nothing; an
 * invitation past its expiry still `pending`, because *expired* is read
 * against the clock where it is shown and never stored.
 *
 * COMMITTED RED behind throwing stubs (commit 1): the three reads exist with
 * their real signatures and throw "desk chore 4: … is not built", so
 * `typecheck` is green and the only red is these tests' own.
 *
 * NO ON-CHAIN ID IS PLANTED (R-6): B's chain row is a burst in flight —
 * `minting`, no id yet — which is the case the Overview must tell from
 * "not tokenised" (addendum 1, B3) and which the card reads as not yet
 * tokenised. The tokenised branch of the shared mapper is `desk.test.ts`'s.
 *
 * THIS FILE'S OWN NAMESPACE (rule 27): every id begins `dc4a11ee-`, every
 * slug `dc4-tree-`, every address ends `@dc4-tree.invalid`, every name
 * begins `DC4 Tree`; the chain code is `DC4TREEB`.
 *
 * Seeded as the owner (ADR-0010), read as `fiamora_app` through the module.
 * The last test sweeps this namespace and counts what is left, with a check
 * broader than the delete (rule 10).
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import { DeskRefusal, listAssetCards, listInvitations, listOfferingsByRuleset, resolveDesk } from "../index";

const id = (group: string, n: string) => `dc4a11ee-${group}-4000-8000-0000000000${n}`;

const T0 = Date.parse("2026-10-01T09:00:00.000Z");
const at = (hours: number) => new Date(T0 + hours * 3_600_000);

const TENANT = { here: id("0001", "01"), elsewhere: id("0001", "02") };
const SLUG = { here: "dc4-tree-here", elsewhere: "dc4-tree-elsewhere" };
const PERSON = {
  owner: id("0002", "01"),
  admin: id("0002", "02"),
  member: id("0002", "03"),
  issuer: id("0002", "04"),
  investor: id("0002", "05"),
  elsewhereOwner: id("0002", "06"),
};
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name.toLowerCase()}@dc4-tree.invalid`])) as Record<Person, string>;
/** The owner and the investor have display names; the admin has none, so the address shows. */
const DISPLAY: Record<Person, string | null> = {
  owner: "Olive O.",
  admin: null,
  member: null,
  issuer: null,
  investor: "Ivy I.",
  elsewhereOwner: null,
};
// ZETA PLANTED FIRST, ALPHA SECOND — the names sort the other way.
const ENTITY = { zeta: id("0003", "01"), alpha: id("0003", "02"), elsewhere: id("0003", "03") };
const ENTITY_NAME = { zeta: "DC4 Tree Zeta Holdings Ltd", alpha: "DC4 Tree Alpha Industries Ltd", elsewhere: "DC4 Tree Elsewhere Ltd" };
// BOND IS OLDER THAN APEX; APEX SORTS FIRST BY NAME. The elsewhere asset sorts before both.
const ASSET = { bond: id("0004", "01"), apex: id("0004", "02"), elsewhere: id("0004", "03") };
const ASSET_NAME = { bond: "DC4 Tree Bond Notes", apex: "DC4 Tree Apex Ordinaries", elsewhere: "DC4 Tree Aardvark Units" };
const VENUE = {
  here: { id: id("0005", "01"), name: "DC4 Tree Market", slug: "dc4-tree-market" },
  elsewhere: { id: id("0005", "02"), name: "DC4 Tree Elsewhere Market", slug: "dc4-tree-elsewhere-market" },
};
const OFFERING = {
  seriesA: id("0006", "01"),
  seriesB: id("0006", "02"),
  draft: id("0006", "03"),
  bond: id("0006", "04"),
  elsewhere: id("0006", "05"),
};
const OFFERING_NAME = {
  seriesA: "DC4 Tree Series A",
  seriesB: "DC4 Tree Series B",
  draft: "DC4 Tree Draft C",
  bond: "DC4 Tree Bond Tranche",
  elsewhere: "DC4 Tree Elsewhere Tranche",
};
const INVITATION = { ivy: id("0007", "01"), otto: id("0007", "02"), nina: id("0007", "03"), elsewhere: id("0007", "04") };
const CHAIN = { bond: id("0008", "01"), code: "DC4TREEB" };
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);

let owner: Pool;

async function sweep(): Promise<void> {
  for (const table of ["chain_assets", "seats", "invitations", "offerings", "marketplaces", "asset_policies", "assets", "legal_entities", "memberships"]) {
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [PEOPLE]);
}

beforeAll(async () => {
  owner = ownerPool();
  await sweep();

  await owner.query(`insert into tenants (id, name, slug, created_at) values ($1, 'DC4 Tree Here Ltd', $2, $3), ($4, 'DC4 Tree Elsewhere Operator Ltd', $5, $6)`, [
    TENANT.here,
    SLUG.here,
    at(-48),
    TENANT.elsewhere,
    SLUG.elsewhere,
    at(-24),
  ]);
  for (const [name, userId] of Object.entries(PERSON) as [Person, string][]) {
    await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [userId, EMAIL[name], DISPLAY[name]]);
  }
  for (const [tenantId, userId, role] of [
    [TENANT.here, PERSON.owner, "owner"],
    [TENANT.here, PERSON.admin, "admin"],
    [TENANT.here, PERSON.member, "member"],
    [TENANT.elsewhere, PERSON.elsewhereOwner, "owner"],
  ] as const) {
    await owner.query(`insert into memberships (tenant_id, user_id, role) values ($1, $2, $3)`, [tenantId, userId, role]);
  }
  await owner.query(
    `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
     values ($1, $2, $3, 'company', 'GB', 'DC4T0001'), ($4, $2, $5, 'company', 'GB', 'DC4T0002'), ($6, $7, $8, 'fund', 'GB', 'DC4T0003')`,
    [ENTITY.zeta, TENANT.here, ENTITY_NAME.zeta, ENTITY.alpha, ENTITY_NAME.alpha, ENTITY.elsewhere, TENANT.elsewhere, ENTITY_NAME.elsewhere],
  );
  await owner.query(
    `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply, created_at)
     values ($1, $2, $3, $4, 'bond_note', 1000, $5),
            ($6, $2, $7, $8, 'equity_share', 5000, $9),
            ($10, $11, $12, $13, 'fund_unit', 100, $14)`,
    [
      ASSET.bond, TENANT.here, ENTITY.alpha, ASSET_NAME.bond, at(0),
      ASSET.apex, ENTITY.zeta, ASSET_NAME.apex, at(1),
      ASSET.elsewhere, TENANT.elsewhere, ENTITY.elsewhere, ASSET_NAME.elsewhere, at(-1),
    ],
  );
  // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
  await plantDefaultPolicies(owner, [TENANT.here, TENANT.elsewhere]);
  // B'S BURST IN FLIGHT: a chain row, no on-chain id yet (R-6 — nothing a gateway's catalogue could read).
  await owner.query(
    `insert into chain_assets (id, tenant_id, asset_id, on_chain_asset_id, code, decimals, supply, burst_state)
     values ($1, $2, $3, null, $4, 0, 1000, 'minting')`,
    [CHAIN.bond, TENANT.here, ASSET.bond, CHAIN.code],
  );
  // The issuer seat on Bond; the owner's mediator seat on Apex.
  for (const [assetId, userId, role] of [
    [ASSET.bond, PERSON.issuer, "issuer"],
    [ASSET.apex, PERSON.owner, "mediator"],
  ] as const) {
    await owner.query(`insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5)`, [
      TENANT.here,
      assetId,
      userId,
      role,
      PERSON.owner,
    ]);
  }
  await owner.query(`insert into marketplaces (id, tenant_id, name, slug) values ($1, $2, $3, $4), ($5, $6, $7, $8)`, [
    VENUE.here.id,
    TENANT.here,
    VENUE.here.name,
    VENUE.here.slug,
    VENUE.elsewhere.id,
    TENANT.elsewhere,
    VENUE.elsewhere.name,
    VENUE.elsewhere.slug,
  ]);
  // SERIES B INSERTED BEFORE SERIES A, the clock the other way; the elsewhere
  // tranche older than both and pinned to the same version — first, if it leaked.
  await owner.query(
    `insert into offerings (id, tenant_id, asset_id, marketplace_id, name, status, price_per_token_minor, currency, tokens_offered, ruleset_version, created_at)
     values ($1, $2, $3, $4, $5, 'live', 150, 'GBP', 100, 'dc4.1', $6),
            ($7, $2, $3, $4, $8, 'live', 175, 'GBP', 50, 'dc4.1', $9),
            ($10, $2, $3, $4, $11, 'draft', 200, 'GBP', 10, null, $12),
            ($13, $2, $14, $4, $15, 'live', 1000, 'GBP', 20, 'dc4.2', $16),
            ($17, $18, $19, $20, $21, 'live', 100, 'GBP', 5, 'dc4.1', $22)`,
    [
      OFFERING.seriesB, TENANT.here, ASSET.apex, VENUE.here.id, OFFERING_NAME.seriesB, at(3),
      OFFERING.seriesA, OFFERING_NAME.seriesA, at(2),
      OFFERING.draft, OFFERING_NAME.draft, at(4),
      OFFERING.bond, ASSET.bond, OFFERING_NAME.bond, at(5),
      OFFERING.elsewhere, TENANT.elsewhere, ASSET.elsewhere, VENUE.elsewhere.id, OFFERING_NAME.elsewhere, at(1),
    ],
  );
  // IVY REDEEMED; OTTO PENDING PAST HIS EXPIRY; NINA PENDING AND CURRENT; the
  // elsewhere invitation the newest of all — first, if it leaked.
  for (const [invitationId, tenantId, venueId, email, expiresAt, invitedBy, status, redeemedBy, createdAt] of [
    [INVITATION.ivy, TENANT.here, VENUE.here.id, "ivy@dc4-tree.invalid", at(200), PERSON.owner, "redeemed", PERSON.investor, at(1)],
    [INVITATION.otto, TENANT.here, VENUE.here.id, "otto@dc4-tree.invalid", at(2.5), PERSON.admin, "pending", null, at(2)],
    [INVITATION.nina, TENANT.here, VENUE.here.id, "nina@dc4-tree.invalid", new Date(Date.now() + 7 * 86_400_000), PERSON.owner, "pending", null, at(3)],
    [INVITATION.elsewhere, TENANT.elsewhere, VENUE.elsewhere.id, "decoy@dc4-tree.invalid", at(300), PERSON.elsewhereOwner, "pending", null, at(4)],
  ] as const) {
    await owner.query(
      `insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by, status, redeemed_at, redeemed_by, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        invitationId,
        tenantId,
        venueId,
        email,
        `dc4-tree-${invitationId}`,
        expiresAt,
        invitedBy,
        status,
        status === "redeemed" ? at(1.5) : null,
        redeemedBy,
        createdAt,
      ],
    );
  }
});

afterAll(async () => {
  await owner.end();
});

describe("listAssetCards — every asset of the operator as a card, for its owner or an admin (desk chore 4)", () => {
  it("returns the operator's assets by NAME, each built as the Desk builds a card — the person's roles, the burst in flight read as not yet tokenised", async () => {
    // THE CLOCK READS THE OTHER WAY ROUND: Bond is the older asset, so by-name is a decision, not the heap.
    const { rows } = await owner.query(`select name from assets where tenant_id = $1 order by created_at`, [TENANT.here]);
    expect(rows.map((row: { name: string }) => row.name)).toEqual([ASSET_NAME.bond, ASSET_NAME.apex]);

    const desk = await resolveDesk(PERSON.owner, SLUG.here);
    expect(await listAssetCards(desk)).toEqual([
      {
        assetId: ASSET.apex,
        name: ASSET_NAME.apex,
        issuerOfRecord: ENTITY_NAME.zeta,
        instrument: "ordinary shares",
        supply: "5,000",
        chain: null,
        // HIS OWN ROLE on it: the mediator seat he holds.
        roles: ["mediator"],
      },
      {
        assetId: ASSET.bond,
        name: ASSET_NAME.bond,
        issuerOfRecord: ENTITY_NAME.alpha,
        instrument: "loan notes",
        supply: "1,000",
        // A CHAIN ROW WITHOUT ITS ID IS A BURST IN FLIGHT: not yet tokenised.
        chain: null,
        // No seat of his on it: a card all the same — the owner's view is every asset.
        roles: [],
      },
    ]);
  });

  it("gives an admin the same cards, with an admin's own roles — none", async () => {
    const desk = await resolveDesk(PERSON.admin, SLUG.here);
    const cards = await listAssetCards(desk);
    expect(cards.map((card) => card.name)).toEqual([ASSET_NAME.apex, ASSET_NAME.bond]);
    expect(cards.every((card) => card.roles.length === 0)).toBe(true);
  });

  it("refuses a seat holder and a plain member — the operator's every asset is the owner's or an admin's view", async () => {
    for (const person of ["issuer", "member"] as const) {
      const desk = await resolveDesk(PERSON[person], SLUG.here);
      await expect(listAssetCards(desk), person).rejects.toBeInstanceOf(DeskRefusal);
    }
  });
});

describe("listOfferingsByRuleset — who uses each version (desk chore 4, the founder's ruling)", () => {
  it("keys the live offerings by the version they pin, each with its asset, oldest first — no draft, nothing of another operator's", async () => {
    const pinned = await listOfferingsByRuleset(TENANT.here);
    expect([...pinned.keys()].sort()).toEqual(["dc4.1", "dc4.2"]);
    expect(pinned.get("dc4.1")).toEqual([
      // SERIES A IS THE OLDER, though inserted second.
      { offeringId: OFFERING.seriesA, offeringName: OFFERING_NAME.seriesA, assetId: ASSET.apex, assetName: ASSET_NAME.apex },
      { offeringId: OFFERING.seriesB, offeringName: OFFERING_NAME.seriesB, assetId: ASSET.apex, assetName: ASSET_NAME.apex },
    ]);
    expect(pinned.get("dc4.2")).toEqual([
      { offeringId: OFFERING.bond, offeringName: OFFERING_NAME.bond, assetId: ASSET.bond, assetName: ASSET_NAME.bond },
    ]);
    // THE NEGATIVE SWEEP: the draft and the other operator's tranche on dc4.1 are nowhere.
    const everyId = [...pinned.values()].flat().map((row) => row.offeringId);
    expect(everyId).not.toContain(OFFERING.draft);
    expect(everyId).not.toContain(OFFERING.elsewhere);
  });

  it("gives the other operator its own live tranche and nothing of this one's", async () => {
    const elsewhere = await listOfferingsByRuleset(TENANT.elsewhere);
    // The elsewhere tranche IS live and pinned — its own operator sees it, and only it.
    expect(elsewhere.get("dc4.1")).toEqual([
      { offeringId: OFFERING.elsewhere, offeringName: OFFERING_NAME.elsewhere, assetId: ASSET.elsewhere, assetName: ASSET_NAME.elsewhere },
    ]);
    expect(elsewhere.get("dc4.2")).toBeUndefined();
  });
});

describe("listInvitations — the operator's investor invitations, newest first (desk chore 4)", () => {
  it("lists each with its venue's name, its address, its stored status and clocks, and the people by name — newest first, nothing of another operator's", async () => {
    const rows = await listInvitations(TENANT.here);
    expect(rows.map((row) => row.id)).toEqual([INVITATION.nina, INVITATION.otto, INVITATION.ivy]);
    expect(rows[0]).toEqual({
      id: INVITATION.nina,
      marketplace: VENUE.here.name,
      email: "nina@dc4-tree.invalid",
      status: "pending",
      expiresAt: expect.any(Date),
      redeemedAt: null,
      redeemedBy: null,
      // BY DISPLAY NAME where there is one.
      invitedBy: DISPLAY.owner,
      createdAt: at(3),
    });
    expect(rows[1]).toEqual({
      id: INVITATION.otto,
      marketplace: VENUE.here.name,
      email: "otto@dc4-tree.invalid",
      // STORED AS IT IS: past its expiry and still `pending` — expired is the page's word, read against the clock.
      status: "pending",
      expiresAt: at(2.5),
      redeemedAt: null,
      redeemedBy: null,
      // BY ADDRESS where there is no name.
      invitedBy: EMAIL.admin,
      createdAt: at(2),
    });
    expect(rows[2]).toEqual({
      id: INVITATION.ivy,
      marketplace: VENUE.here.name,
      email: "ivy@dc4-tree.invalid",
      status: "redeemed",
      expiresAt: at(200),
      redeemedAt: at(1.5),
      redeemedBy: DISPLAY.investor,
      invitedBy: DISPLAY.owner,
      createdAt: at(1),
    });
    expect(rows.map((row) => row.email)).not.toContain("decoy@dc4-tree.invalid");
  });
});

describe("the sweep", () => {
  it("leaves nothing behind — a check broader than the delete (rule 10)", async () => {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where slug like 'dc4-tree-%' or id::text like 'dc4a11ee-%')::int as tenants,
              (select count(*) from users where email like '%@dc4-tree.invalid' or id::text like 'dc4a11ee-%')::int as users,
              (select count(*) from legal_entities where legal_name like 'DC4 Tree%')::int as entities,
              (select count(*) from chain_assets where code = $1 or id::text like 'dc4a11ee-%')::int as chain,
              (select count(*) from invitations where email like '%@dc4-tree.invalid')::int as invitations`,
      [CHAIN.code],
    );
    expect(rows).toEqual([{ tenants: 0, users: 0, entities: 0, chain: 0, invitations: 0 }]);
  });
});
