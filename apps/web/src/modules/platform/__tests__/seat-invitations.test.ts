/**
 * SPEC-0005 W3 — SEAT INVITATIONS, IN `platform`: (d) the mint, (e) the
 * redeem, (f) withdraw and revoke (the order §2, §4.4–4.7; addendum 1,
 * rulings 4, 6, 12, 13).
 *
 *   (d) An owner or an admin invites a professional to ONE seat on ONE asset
 *       of the desk's operator: a pending row, the address lower-cased, the
 *       token minted once and stored only as its SHA-256 — in no row and no
 *       event — seven days to run. A second pending invitation for the same
 *       address, role and asset is refused by the partial index; a live seat
 *       of that role for that address by a read under the desk; an expired
 *       pending row is WITHDRAWN by the mint, "expired — reissued", before
 *       it reissues (ruling 6). A seat holder or a plain member is refused,
 *       and an asset of another operator is nothing there.
 *   (e) The one place that decides: the row by its token's hash, before any
 *       tenant is bound; the session's address against the row's; one
 *       transaction for the seat (`granted_by` the inviter, `note` naming the
 *       invitation) and the invitation's acceptance (`accepted_by`, the seat);
 *       `SeatAccepted` beside it. Idempotent against a live seat. No tenant is
 *       created, and NO VERDICT is written — a seat is not an investor-facing
 *       gate (the order §2). A second use, another address, a withdrawn and an
 *       expired invitation, and a token that names nothing are each refused
 *       by their reason, and write nothing.
 *   (f) Withdraw a pending invitation, revoke a live seat — the owner's or an
 *       admin's, a reason each, an event each. The dead seat is invisible to
 *       `resolveDesk` and gone from `listStanding`; an owner's own seat may
 *       go, and the membership stays. Since desk chore 6 (addendum 1 §5)
 *       each act names its asset, and a row of another asset at the same
 *       operator is nothing there — refused and untouched, last in the file.
 *
 * Every write is the module's own, read back AS THE OWNER (rule 17: what the
 * database holds is this process's to assert). The constraint proofs — the
 * index, the CHECKs, the keys — are the substrate test's (decoy (c)).
 *
 * COMMITTED RED (W3 commit 1): every act is a stub that throws, and the table
 * is 0060's; commits 3 and 4 build them and edit nothing here.
 *
 * This file's own namespace (rule 27): ids `5ea71a7e-…`, slugs `w3-seats-…`,
 * addresses `…@w3-seats.invalid`, names `W3 Seats …`.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool, plantDefaultPolicies } from "@/db/__tests__/helpers";
import {
  type Desk,
  DeskRefusal,
  InvalidRequestError,
  SEAT_ACCEPTED_NOTE,
  SEAT_REISSUED_REASON,
  inviteToSeat,
  listStanding,
  redeemSeatInvitation,
  resolveDesk,
  revokeSeat,
  withdrawSeatInvitation,
} from "@/modules/platform";

const id = (group: string, n: string) => `5ea71a7e-${group}-4000-8000-0000000000${n}`;

const TENANT = { halford: id("0001", "01"), abc: id("0001", "02") };
const SLUG = { halford: "w3-seats-halford", abc: "w3-seats-abc" };
const PERSON = {
  martin: id("0002", "01"),
  rae: id("0002", "02"),
  priya: id("0002", "03"),
  tom: id("0002", "04"),
  nina: id("0002", "05"),
  oli: id("0002", "06"),
  carl: id("0002", "07"),
  ade: id("0002", "08"),
  lee: id("0002", "09"),
} as const;
type Person = keyof typeof PERSON;
const EMAIL = Object.fromEntries(Object.keys(PERSON).map((name) => [name, `${name}@w3-seats.invalid`])) as Record<Person, string>;
const ENTITY = { halford: id("0003", "01"), abc: id("0003", "02") };
const ASSET = { a: id("0004", "0a"), b: id("0004", "0b"), c: id("0004", "0c") };
const SEAT = {
  priyaB: id("0005", "01"),
  tomA: id("0005", "02"),
  martinA: id("0005", "03"),
  carlA: id("0005", "04"),
  adeC: id("0005", "05"),
  /** Revoked at planting: history, never live. */
  revokedA: id("0005", "06"),
};
const TENANTS = Object.values(TENANT);
const PEOPLE = Object.values(PERSON);
const DAY = 24 * 3_600_000;

let owner: Pool;

const sha256 = (token: string) => createHash("sha256").update(token).digest("hex");
const deskOf = (person: Person, slug = SLUG.halford): Promise<Desk> => resolveDesk(PERSON[person], slug);
const mint = async (by: Person, assetId: string, email: string, role: "issuer" | "mediator" | "auditor") =>
  inviteToSeat(await deskOf(by), { actorUserId: PERSON[by], assetId, email, role });

async function invitation(invitationId: string) {
  const { rows } = await owner.query(`select * from seat_invitations where id = $1`, [invitationId]);
  return rows[0] as Record<string, unknown> | undefined;
}

async function eventsOn(stream: string, type: string) {
  const { rows } = await owner.query(
    `select type, payload, actor_user_id, reference from events where tenant_id = any($1::uuid[]) and stream = $2 and type = $3 order by created_at, id`,
    [TENANTS, stream, type],
  );
  return rows as { type: string; payload: Record<string, unknown>; actor_user_id: string; reference: string }[];
}

/** What a provisioning or a verdict would write — counted, before and after a redeem. */
async function census() {
  const { rows } = await owner.query(
    `select (select count(*) from tenants)::int as tenants,
            (select count(*) from memberships)::int as memberships,
            (select count(*) from verdicts where tenant_id = any($1::uuid[]))::int as verdicts`,
    [TENANTS],
  );
  return rows[0] as { tenants: number; memberships: number; verdicts: number };
}

async function sweep(): Promise<void> {
  for (const table of ["events", "seat_invitations", "seats", "asset_policies", "assets", "legal_entities", "memberships"]) {
    const { rows } = await owner.query<{ present: boolean }>(`select to_regclass($1) is not null as present`, [`public.${table}`]);
    if (!rows[0]?.present) continue;
    await owner.query(`delete from ${table} where tenant_id = any($1::uuid[])`, [TENANTS]);
  }
  await owner.query(`delete from tenants where id = any($1::uuid[])`, [TENANTS]);
  await owner.query(`delete from users where id = any($1::uuid[]) or email like '%@w3-seats.invalid'`, [PEOPLE]);
}

describe("W3 (d), (e), (f) — seat invitations in platform: the mint, the redeem, withdraw and revoke", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await sweep();
    await owner.query(`insert into tenants (id, name, slug) values ($1, 'W3 Seats Halford Demo Ltd', $2), ($3, 'W3 Seats ABC Fintech Ltd', $4)`, [
      TENANT.halford, SLUG.halford, TENANT.abc, SLUG.abc,
    ]);
    for (const [name, userId] of Object.entries(PERSON)) {
      await owner.query(`insert into users (id, email, display_name) values ($1, $2, $3)`, [
        userId, EMAIL[name as Person], name === "martin" ? "Martin H." : name === "nina" ? null : `${name[0]?.toUpperCase()}${name.slice(1)} S.`,
      ]);
    }
    // Martin owns Halford, Rae administers it, Lee is a plain member; Ade owns ABC.
    await owner.query(
      `insert into memberships (tenant_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($1, $4, 'member'), ($5, $6, 'owner')`,
      [TENANT.halford, PERSON.martin, PERSON.rae, PERSON.lee, TENANT.abc, PERSON.ade],
    );
    await owner.query(
      `insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
       values ($1, $2, 'W3 Seats Issuer Ltd', 'company', 'GB', 'W3SE0001'), ($3, $4, 'W3 Seats Fund LP', 'fund', 'GB', 'W3SE0002')`,
      [ENTITY.halford, TENANT.halford, ENTITY.abc, TENANT.abc],
    );
    await owner.query(
      `insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
       values ($1, $2, $3, 'W3 Seats Walkthrough Ordinaries', 'equity_share', 5000),
              ($4, $2, $3, 'W3 Seats Riverside Loan Notes', 'bond_note', 1000),
              ($5, $6, $7, 'W3 Seats Cinecity Fund units', 'fund_unit', 100000)`,
      [ASSET.a, TENANT.halford, ENTITY.halford, ASSET.b, ASSET.c, TENANT.abc, ENTITY.abc],
    );
    // W4 (addendum 1, A): each asset's v1, as 0064 would have written it — `permit`, the platform's.
    await plantDefaultPolicies(owner, [TENANT.halford, TENANT.abc]);
    // Priya mediates B; Tom audits A; Martin issues A; Carl audits A and holds nothing else anywhere; Ade issues C at ABC.
    for (const [seatId, tenantId, assetId, userId, role, grantedBy] of [
      [SEAT.priyaB, TENANT.halford, ASSET.b, PERSON.priya, "mediator", PERSON.martin],
      [SEAT.tomA, TENANT.halford, ASSET.a, PERSON.tom, "auditor", PERSON.martin],
      [SEAT.martinA, TENANT.halford, ASSET.a, PERSON.martin, "issuer", PERSON.martin],
      [SEAT.carlA, TENANT.halford, ASSET.a, PERSON.carl, "auditor", PERSON.martin],
      [SEAT.adeC, TENANT.abc, ASSET.c, PERSON.ade, "issuer", PERSON.ade],
    ] as const) {
      await owner.query(`insert into seats (id, tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, $5, $6)`, [
        seatId, tenantId, assetId, userId, role, grantedBy,
      ]);
    }
    await owner.query(
      `insert into seats (id, tenant_id, asset_id, user_id, role, granted_by, granted_at, revoked_at, revoked_by, note)
       values ($1, $2, $3, $4, 'auditor', $5, now() - interval '2 days', now() - interval '1 day', $5, 'planted revoked')`,
      [SEAT.revokedA, TENANT.halford, ASSET.a, PERSON.priya, PERSON.martin],
    );
  });

  afterAll(async () => {
    try {
      await sweep();
      const { rows } = await owner.query(
        `select (select count(*) from tenants where slug like 'w3-seats-%' or id::text like '5ea71a7e-%')::int as tenants,
                (select count(*) from users where email like '%@w3-seats.invalid' or id::text like '5ea71a7e-%')::int as users,
                (select count(*) from seat_invitations where email like '%@w3-seats.invalid')::int as invitations,
                (select count(*) from seats where id::text like '5ea71a7e-%' or tenant_id::text like '5ea71a7e-%')::int as seats`,
      );
      expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, invitations: 0, seats: 0 }]);
    } finally {
      await owner.end();
    }
  });

  describe("(d) the mint", () => {
    it("writes one pending row for one seat on one asset — the address lower-cased, the role, the inviter, seven days — and returns the token once", async () => {
      const before = Date.now();
      const minted = await mint("martin", ASSET.b, "Nina@W3-Seats.invalid", "auditor");
      expect(minted.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const row = await invitation(minted.invitationId);
      expect(row).toMatchObject({
        tenant_id: TENANT.halford,
        asset_id: ASSET.b,
        role: "auditor",
        email: EMAIL.nina,
        token_hash: sha256(minted.token),
        state: "pending",
        invited_by: PERSON.martin,
        accepted_at: null,
        accepted_by: null,
        seat_id: null,
        withdrawn_by: null,
        withdrawn_at: null,
        withdrawn_reason: null,
      });
      const expires = (row?.expires_at as Date).getTime();
      expect(expires).toBe(minted.expiresAt.getTime());
      expect(expires).toBeGreaterThanOrEqual(before + 7 * DAY);
      expect(expires).toBeLessThanOrEqual(Date.now() + 7 * DAY);
    });

    it("stores the token's hash and never the token — in no column of the row and no event of the asset's stream", async () => {
      const minted = await mint("martin", ASSET.b, EMAIL.oli, "mediator");
      expect(JSON.stringify(await invitation(minted.invitationId))).not.toContain(minted.token);
      const invited = await eventsOn(`asset:${ASSET.b}`, "SeatInvited");
      const ours = invited.filter((event) => event.payload.invitationId === minted.invitationId);
      expect(ours).toEqual([
        {
          type: "SeatInvited",
          payload: { invitationId: minted.invitationId, assetId: ASSET.b, role: "mediator", email: EMAIL.oli },
          actor_user_id: PERSON.martin,
          reference: `seat.invited:${minted.invitationId}`,
        },
      ]);
      expect(JSON.stringify(invited)).not.toContain(minted.token);
    });

    it("refuses a second pending invitation for the same address, role and asset — and admits the same address for another role", async () => {
      await mint("rae", ASSET.a, "second@w3-seats.invalid", "auditor");
      await expect(mint("martin", ASSET.a, "SECOND@w3-seats.invalid", "auditor")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "pending" });
      await expect(mint("martin", ASSET.a, "second@w3-seats.invalid", "mediator")).resolves.toMatchObject({ invitationId: expect.any(String) });
      const { rows } = await owner.query(`select role, state from seat_invitations where email = 'second@w3-seats.invalid' order by role`);
      expect(rows).toEqual([
        { role: "auditor", state: "pending" },
        { role: "mediator", state: "pending" },
      ]);
    });

    it("withdraws an expired pending row before it reissues — 'expired — reissued', by the minter, with its event: a row ends, a row begins (ruling 6)", async () => {
      const stale = await mint("martin", ASSET.a, "stale@w3-seats.invalid", "mediator");
      await owner.query(`update seat_invitations set expires_at = now() - interval '1 day' where id = $1`, [stale.invitationId]);
      const fresh = await mint("rae", ASSET.a, "stale@w3-seats.invalid", "mediator");
      expect(fresh.invitationId).not.toBe(stale.invitationId);
      expect(await invitation(stale.invitationId)).toMatchObject({
        state: "withdrawn",
        withdrawn_by: PERSON.rae,
        withdrawn_reason: SEAT_REISSUED_REASON,
        withdrawn_at: expect.any(Date),
      });
      expect(await invitation(fresh.invitationId)).toMatchObject({ state: "pending", invited_by: PERSON.rae });
      const withdrawn = await eventsOn(`asset:${ASSET.a}`, "SeatInvitationWithdrawn");
      expect(withdrawn.filter((event) => event.payload.invitationId === stale.invitationId)).toEqual([
        {
          type: "SeatInvitationWithdrawn",
          payload: { invitationId: stale.invitationId, reason: SEAT_REISSUED_REASON },
          actor_user_id: PERSON.rae,
          reference: `seat.invitation.withdrawn:${stale.invitationId}`,
        },
      ]);
    });

    it("refuses an address that already holds a live seat of that role on that asset — and admits it for a role it does not hold", async () => {
      await expect(mint("martin", ASSET.b, EMAIL.priya, "mediator")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "held" });
      await expect(mint("martin", ASSET.b, EMAIL.priya, "issuer")).resolves.toMatchObject({ invitationId: expect.any(String) });
    });

    it("is the owner's or an admin's: a seat holder and a plain member are refused, and an asset of another operator is nothing there", async () => {
      await expect(mint("priya", ASSET.b, "refused@w3-seats.invalid", "auditor")).rejects.toBeInstanceOf(DeskRefusal);
      await expect(mint("lee", ASSET.b, "refused@w3-seats.invalid", "auditor")).rejects.toBeInstanceOf(DeskRefusal);
      await expect(mint("martin", ASSET.c, "refused@w3-seats.invalid", "auditor")).rejects.toBeInstanceOf(DeskRefusal);
      await expect(mint("martin", id("0004", "ee"), "refused@w3-seats.invalid", "auditor")).rejects.toBeInstanceOf(DeskRefusal);
      const { rows } = await owner.query(`select count(*)::int as n from seat_invitations where email = 'refused@w3-seats.invalid'`);
      expect(rows).toEqual([{ n: 0 }]);
    });

    it("refuses what is not an address or not a seat's role", async () => {
      await expect(mint("martin", ASSET.b, "not an address", "auditor")).rejects.toBeInstanceOf(InvalidRequestError);
      await expect(
        inviteToSeat(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.b, email: "role@w3-seats.invalid", role: "owner" as "auditor" }),
      ).rejects.toBeInstanceOf(InvalidRequestError);
    });
  });

  describe("(e) the redeem — the one place that decides", () => {
    it("accepts the invited address: the seat granted by the inviter and noted, the invitation accepted with its seat and its person, SeatAccepted beside — and lands on the asset", async () => {
      const minted = await mint("martin", ASSET.a, EMAIL.nina, "auditor");
      const before = await census();
      const landed = await redeemSeatInvitation({ token: minted.token, userId: PERSON.nina, email: EMAIL.nina });
      expect(landed).toEqual({ slug: SLUG.halford, assetId: ASSET.a, seatId: expect.any(String), created: true });

      const { rows: seats } = await owner.query(`select * from seats where id = $1`, [landed.seatId]);
      expect(seats[0]).toMatchObject({
        tenant_id: TENANT.halford,
        asset_id: ASSET.a,
        user_id: PERSON.nina,
        role: "auditor",
        granted_by: PERSON.martin,
        note: `${SEAT_ACCEPTED_NOTE} ${minted.invitationId}`,
        revoked_at: null,
      });
      expect(await invitation(minted.invitationId)).toMatchObject({
        state: "accepted",
        accepted_at: expect.any(Date),
        accepted_by: PERSON.nina,
        seat_id: landed.seatId,
      });
      expect((await eventsOn(`asset:${ASSET.a}`, "SeatAccepted")).filter((e) => e.payload.invitationId === minted.invitationId)).toEqual([
        {
          type: "SeatAccepted",
          payload: { invitationId: minted.invitationId, seatId: landed.seatId, userId: PERSON.nina },
          actor_user_id: PERSON.nina,
          reference: `seat.accepted:${minted.invitationId}`,
        },
      ]);
      // NO TENANT, NO MEMBERSHIP, NO VERDICT (the order §2): a seat is not an investor-facing gate.
      expect(await census()).toEqual(before);
      // And the desk opens on it.
      expect((await deskOf("nina")).seats).toEqual([{ assetId: ASSET.a, role: "auditor" }]);
    });

    it("answers a second use by its state and changes nothing", async () => {
      const minted = await mint("martin", ASSET.b, "twice@w3-seats.invalid", "auditor");
      await owner.query(`insert into users (email) values ('twice@w3-seats.invalid')`);
      const { rows } = await owner.query(`select id from users where email = 'twice@w3-seats.invalid'`);
      const twice = (rows[0] as { id: string }).id;
      await redeemSeatInvitation({ token: minted.token, userId: twice, email: "twice@w3-seats.invalid" });
      await expect(redeemSeatInvitation({ token: minted.token, userId: twice, email: "twice@w3-seats.invalid" })).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "accepted" });
      const { rows: held } = await owner.query(`select count(*)::int as n from seats where user_id = $1`, [twice]);
      expect(held).toEqual([{ n: 1 }]);
    });

    it("refuses another address and writes nothing — the address decides, not the session", async () => {
      const minted = await mint("martin", ASSET.b, "elsewhere@w3-seats.invalid", "auditor");
      const before = await census();
      await expect(redeemSeatInvitation({ token: minted.token, userId: PERSON.tom, email: EMAIL.tom })).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "address" });
      expect(await invitation(minted.invitationId)).toMatchObject({ state: "pending", seat_id: null, accepted_by: null });
      const { rows } = await owner.query(`select count(*)::int as n from seats where user_id = $1 and asset_id = $2`, [PERSON.tom, ASSET.b]);
      expect(rows).toEqual([{ n: 0 }]);
      expect(await census()).toEqual(before);
    });

    it("judges expiry at redemption, answers a withdrawn invitation by its state, and reads a token that names nothing as no invitation", async () => {
      const late = await mint("martin", ASSET.b, "late@w3-seats.invalid", "auditor");
      await owner.query(`update seat_invitations set expires_at = now() - interval '1 minute' where id = $1`, [late.invitationId]);
      await expect(redeemSeatInvitation({ token: late.token, userId: PERSON.oli, email: "late@w3-seats.invalid" })).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "expired" });

      const gone = await mint("martin", ASSET.b, "gone@w3-seats.invalid", "auditor");
      await withdrawSeatInvitation(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.b, invitationId: gone.invitationId, reason: "sent in error" });
      await expect(redeemSeatInvitation({ token: gone.token, userId: PERSON.oli, email: "gone@w3-seats.invalid" })).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "withdrawn" });

      await expect(
        redeemSeatInvitation({ token: "x".repeat(43), userId: PERSON.oli, email: EMAIL.oli }),
      ).rejects.toMatchObject({ name: "SeatRedeemRefusal", reason: "unknown" });
    });

    it("is idempotent against a live seat: accepted with that seat, no second written, the same landing", async () => {
      const minted = await mint("martin", ASSET.b, EMAIL.oli, "issuer");
      // THE RACE THE ORDER NAMES: a live seat of that role arrives between the mint's read and the acceptance.
      await owner.query(`insert into seats (id, tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, 'issuer', $5)`, [
        id("0005", "aa"), TENANT.halford, ASSET.b, PERSON.oli, PERSON.martin,
      ]);
      const landed = await redeemSeatInvitation({ token: minted.token, userId: PERSON.oli, email: EMAIL.oli });
      expect(landed).toEqual({ slug: SLUG.halford, assetId: ASSET.b, seatId: id("0005", "aa"), created: false });
      expect(await invitation(minted.invitationId)).toMatchObject({ state: "accepted", seat_id: id("0005", "aa"), accepted_by: PERSON.oli });
      const { rows } = await owner.query(
        `select count(*)::int as n from seats where user_id = $1 and asset_id = $2 and role = 'issuer' and revoked_at is null`,
        [PERSON.oli, ASSET.b],
      );
      expect(rows).toEqual([{ n: 1 }]);
    });
  });

  describe("(f) withdraw and revoke", () => {
    it("withdraws a pending invitation with its reason — who, when, why — and its event", async () => {
      const minted = await mint("martin", ASSET.a, "withdrawn@w3-seats.invalid", "mediator");
      await withdrawSeatInvitation(await deskOf("rae"), { actorUserId: PERSON.rae, assetId: ASSET.a, invitationId: minted.invitationId, reason: "the engagement fell through" });
      expect(await invitation(minted.invitationId)).toMatchObject({
        state: "withdrawn",
        withdrawn_by: PERSON.rae,
        withdrawn_at: expect.any(Date),
        withdrawn_reason: "the engagement fell through",
      });
      expect((await eventsOn(`asset:${ASSET.a}`, "SeatInvitationWithdrawn")).filter((e) => e.payload.invitationId === minted.invitationId)).toEqual([
        {
          type: "SeatInvitationWithdrawn",
          payload: { invitationId: minted.invitationId, reason: "the engagement fell through" },
          actor_user_id: PERSON.rae,
          reference: `seat.invitation.withdrawn:${minted.invitationId}`,
        },
      ]);
    });

    it("requires a reason, withdraws only what is pending, and only for the owner or an admin", async () => {
      const minted = await mint("martin", ASSET.a, "unwithdrawn@w3-seats.invalid", "auditor");
      const as = async (person: Person, invitationId: string, reason: string) =>
        withdrawSeatInvitation(await deskOf(person), { actorUserId: PERSON[person], assetId: ASSET.a, invitationId, reason });
      await expect(as("martin", minted.invitationId, "   ")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "reason" });
      await expect(as("priya", minted.invitationId, "not mine to withdraw")).rejects.toBeInstanceOf(DeskRefusal);
      expect(await invitation(minted.invitationId)).toMatchObject({ state: "pending" });
      await as("martin", minted.invitationId, "done with it now");
      // AN INVITATION NO LONGER PENDING, AND ONE THAT IS NOBODY'S HERE, ARE THE SAME ANSWER — each reason past the floor
      // (desk chore 10: the reason is judged before the row is read), so each answers for the invitation, not the reason.
      await expect(as("martin", minted.invitationId, "again, from a stale page")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-pending" });
      await expect(as("martin", id("0006", "ee"), "nobody's invitation")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-pending" });
    });

    it("revokes a live seat with its reason — revoked_at, revoked_by, the note; SeatRevoked — and the seat is dead to resolveDesk and gone from listStanding", async () => {
      expect((await listStanding(PERSON.carl)).operators.map((o) => o.slug)).toEqual([SLUG.halford]);
      await revokeSeat(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.a, seatId: SEAT.carlA, reason: "engagement ended" });
      const { rows } = await owner.query(`select revoked_at, revoked_by, note from seats where id = $1`, [SEAT.carlA]);
      expect(rows).toEqual([{ revoked_at: expect.any(Date), revoked_by: PERSON.martin, note: "engagement ended" }]);
      expect((await eventsOn(`asset:${ASSET.a}`, "SeatRevoked")).filter((e) => e.payload.seatId === SEAT.carlA)).toEqual([
        {
          type: "SeatRevoked",
          payload: { seatId: SEAT.carlA, reason: "engagement ended" },
          actor_user_id: PERSON.martin,
          reference: `seat.revoked:${SEAT.carlA}`,
        },
      ]);
      // HIS ONLY STANDING AT HALFORD: the desk refuses, the chooser lists nothing.
      await expect(deskOf("carl")).rejects.toBeInstanceOf(DeskRefusal);
      expect((await listStanding(PERSON.carl)).operators).toEqual([]);
    });

    it("requires a reason, revokes only a live seat of the desk's own operator, and only for the owner or an admin", async () => {
      const as = async (person: Person, seatId: string, reason: string, slug = SLUG.halford, assetId: string = ASSET.a) =>
        revokeSeat(await deskOf(person, slug), { actorUserId: PERSON[person], assetId, seatId, reason });
      await expect(as("martin", SEAT.tomA, "")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "reason" });
      await expect(as("priya", SEAT.tomA, "not mine to revoke")).rejects.toBeInstanceOf(DeskRefusal);
      // Another operator's seat is not live HERE; a revoked one is not live at all.
      // Each reason past the floor (desk chore 10), so each answers for the seat, not the reason.
      await expect(as("martin", SEAT.adeC, "not ours to revoke", SLUG.halford, ASSET.c)).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-live" });
      await expect(as("martin", SEAT.revokedA, "again, from a stale page")).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-live" });
      const { rows } = await owner.query(`select id from seats where id = any($1::uuid[]) and revoked_at is null order by id`, [[SEAT.tomA, SEAT.adeC]]);
      expect(rows.map((row: { id: string }) => row.id)).toEqual([SEAT.tomA, SEAT.adeC].sort());
    });

    it("lets an owner revoke their own seat — the membership untouched: seats and memberships are different nouns", async () => {
      await revokeSeat(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.a, seatId: SEAT.martinA, reason: "handing the issuance on" });
      const desk = await deskOf("martin");
      expect(desk.membership).toBe("owner");
      expect(desk.seats).toEqual([]);
    });

    // DESK CHORE 6 (addendum 1 §5): THE THING ACTED ON IS THIS ASSET'S. The acts are posted from an asset's own pages, so
    // a row of another asset at the same operator — the same authority, the same tenant — is nothing here. Last in the
    // file: a regression here writes, and no test after it must stand on what it wrote.
    it("revokes a seat only under its own asset: a live seat of another asset at the same operator is not live here — refused, and untouched", async () => {
      await expect(
        revokeSeat(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.a, seatId: SEAT.priyaB, reason: "not this asset's" }),
      ).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-live" });
      const { rows } = await owner.query(`select revoked_at, revoked_by from seats where id = $1`, [SEAT.priyaB]);
      expect(rows).toEqual([{ revoked_at: null, revoked_by: null }]);
    });

    it("withdraws an invitation only under its own asset: a pending one of another asset at the same operator is not pending here — refused, and untouched", async () => {
      // AN ADDRESS OF ITS OWN (rule 27): (e) leaves elsewhere@ pending on B, and a second mint of it would be refused as pending.
      const minted = await mint("martin", ASSET.b, "other-asset@w3-seats.invalid", "auditor");
      await expect(
        withdrawSeatInvitation(await deskOf("martin"), { actorUserId: PERSON.martin, assetId: ASSET.a, invitationId: minted.invitationId, reason: "not this asset's" }),
      ).rejects.toMatchObject({ name: "SeatActRefusal", reason: "not-pending" });
      expect(await invitation(minted.invitationId)).toMatchObject({ state: "pending", withdrawn_by: null, withdrawn_reason: null });
    });
  });
});
