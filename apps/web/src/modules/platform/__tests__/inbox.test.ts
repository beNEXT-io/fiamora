/**
 * SPEC-0005 W3 — THE INBOX'S READS (decoy (b), the platform half): everything
 * awaiting a person across one operator's assets, by the mediator seats they
 * hold (the order §2, §4.9; addendum 1, rulings 8, 16, 19).
 *
 *   `listAwaiting(desk, assetIds, viewer)` — the Mediate tab's row-building
 *     over a set of the desk's mediated assets, filtered to what awaits a
 *     person: an act open as `gateOf` says — the decision not made, the
 *     referral `referred`, the domain state `pending`, no verdict carried.
 *     Held and hold-expired rows are open rows with their marker; oldest
 *     first, a hold expired at the top; the viewer's own case without its
 *     grounds, as the tab withholds them.
 *   `inboxFor(desk, viewer)` — the assets where the desk holds a live mediator
 *     seat, `listAwaiting` over them; and for the owner or an admin the
 *     operator's pending, in-date seat invitations, oldest first, and the
 *     strangers' count (`listIngestedForRefusal`, the issuance page's read).
 *   `countAwaiting(desk)` — the shell's narrow count: PINNED EQUAL to the
 *     rows `inboxFor` lists, person by person.
 *
 * THE DECOYS WIN (rule 16), all of them in `plantInboxWorld`: E's referred
 * case is the oldest in the world and Priya does not mediate E; A's rejected
 * case and its case born carrying the order's INVEST are older than every row
 * she should see; C's case is ABC's, where she also mediates; and the
 * invitations planted here put an EXPIRED pending row first, a withdrawn and
 * an accepted one next, and another operator's oldest of all.
 *
 * ONE BUILDER: each Inbox row is asserted equal to the Mediate tab's row for
 * the same settlement, with its asset added — so the two cannot drift.
 *
 * COMMITTED RED (W3 commit 1): the three reads are stubs that throw, and the
 * invitations need 0060's table; commit 5 builds them and edits nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `1b0c5e7a-…`, slugs
 * `w3-inbox-…`, addresses `…@w3-inbox.invalid`, chain codes `W3INBOX…`,
 * names `W3 Inbox …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { liveSeat, mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import {
  type Desk,
  DeskRefusal,
  awaitingInOrder,
  countAwaiting,
  inboxFor,
  listAwaiting,
  listIngestedForRefusal,
  listMediationQueue,
  resolveDesk,
} from "@/modules/platform";

const W = mediationWorld(
  { prefix: "1b0c5e7a", slug: "w3-inbox", domain: "w3-inbox.invalid", code: "W3INBOX", name: "W3 Inbox" },
  Date.now() - 10 * 3_600_000,
);
type Person = keyof typeof W.people;
const S = { ...W.settlements, ...W.desk.settlements, ...W.inbox.settlements };
const H = W.tenants.halford;
const id = (group: string, n: string) => `1b0c5e7a-${group}-4000-8000-0000000000${n}`;
const hash = (n: string) => n.repeat(64).slice(0, 64);
const HOUR = 3_600_000;

/** The seat invitations this file plants — 0060's rows, beside the world. */
const INVITATIONS = {
  // THE DECOY FIRST: pending and past its time — an Inbox that read the state and not the date would list it first.
  expired: { id: id("0020", "01"), tenant: "halford", asset: "a", email: `pat@${W.ns.domain}`, role: "issuer", by: "martin", at: W.at(0.5), expires: -HOUR },
  withdrawn: { id: id("0020", "02"), tenant: "halford", asset: "b", email: `quin@${W.ns.domain}`, role: "auditor", by: "martin", at: W.at(0.6), expires: 7 * 24 * HOUR },
  accepted: { id: id("0020", "03"), tenant: "halford", asset: "a", email: W.people.kai.email, role: "mediator", by: "martin", at: W.at(0.7), expires: 7 * 24 * HOUR },
  // ANOTHER OPERATOR'S, OLDEST OF ALL: never on Halford's Inbox.
  elsewhere: { id: id("0020", "04"), tenant: "abc", asset: "c", email: `rob@${W.ns.domain}`, role: "auditor", by: "ade", at: W.at(0.2), expires: 7 * 24 * HOUR },
  // THE TWO THAT ARE LISTED: B's by Martin, older; A's by Rae, the admin, newer.
  onB: { id: id("0020", "05"), tenant: "halford", asset: "b", email: `nina@${W.ns.domain}`, role: "auditor", by: "martin", at: W.at(1.0), expires: 7 * 24 * HOUR },
  onA: { id: id("0020", "06"), tenant: "halford", asset: "a", email: `oli@${W.ns.domain}`, role: "mediator", by: "rae", at: W.at(1.5), expires: 6 * 24 * HOUR },
} as const;

let owner: Pool;

const deskOf = (person: Person, slug = H.slug): Promise<Desk> => resolveDesk(W.people[person].id, slug);

/** The ids of an Inbox's rows, in order. */
const ids = (rows: readonly { settlementId: string }[]) => rows.map((row) => row.settlementId);

/** Priya's Inbox at Halford, by name: a hold expired at the top, then oldest first — B's seven, then A's one. */
const PRIYA = [S.sHoldExpired, S.sReferred, S.sHeld, S.sLapsed, S.sRefuseTarget, S.sDeadAttempt, S.sLapseAfterHold, S.sA1].map((s) => s.id);
/** B's seven, as every mediator of B reads them. */
const ON_B = PRIYA.slice(0, 7);

describe("W3 (b) — the Inbox's reads: what awaits a person across an operator's assets, and its count", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    await plantInboxWorld(owner, W);
    // Kai's mediator seat on A is the seat the accepted invitation became.
    for (const inv of Object.values(INVITATIONS)) {
      const accepted = inv === INVITATIONS.accepted;
      const withdrawn = inv === INVITATIONS.withdrawn;
      await owner.query(
        `insert into seat_invitations (id, tenant_id, asset_id, role, email, token_hash, expires_at, state, invited_by, invited_at,
                                       accepted_at, accepted_by, seat_id, withdrawn_by, withdrawn_at, withdrawn_reason)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [
          inv.id, W.tenants[inv.tenant].id, W.assets[inv.asset].id, inv.role, inv.email, hash(inv.id.slice(-2)),
          new Date(Date.now() + inv.expires), accepted ? "accepted" : withdrawn ? "withdrawn" : "pending", W.people[inv.by].id, inv.at,
          accepted ? W.at(0.8) : null, accepted ? W.people.kai.id : null, accepted ? W.desk.seats.kaiMediatorA.id : null,
          withdrawn ? W.people.martin.id : null, withdrawn ? W.at(0.9) : null, withdrawn ? "no longer needed" : null,
        ],
      );
    }
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("lists, across the two assets Priya mediates, every case awaiting her — a hold expired at the top, then oldest first — and nothing of E, of ABC, or what the gate would refuse", async () => {
    const inbox = await inboxFor(await deskOf("priya"), W.people.priya.id);
    expect(ids(inbox.rows)).toEqual(PRIYA);
    // Each row names its asset.
    expect(inbox.rows.map((row) => [row.assetId, row.assetName])).toEqual([
      ...ON_B.map(() => [W.assets.b.id, W.assets.b.name]),
      [W.assets.a.id, W.assets.a.name],
    ]);
    // THE DECOYS: E's case (the oldest of all), A's rejected case and A's case born under its INVEST.
    for (const decoy of [S.sInboxE, S.sInboxRejected, S.sInboxCarries, S.sC1]) expect(ids(inbox.rows)).not.toContain(decoy.id);
    // A seat holder is not offered the operator's two lines.
    expect(inbox.invitations).toBeNull();
    expect(inbox.strangers).toBeNull();
  });

  it("marks a held case and an expired hold as the tab does, and withholds the grounds on the viewer's own case", async () => {
    const priya = await inboxFor(await deskOf("priya"), W.people.priya.id);
    const held = priya.rows.find((row) => row.settlementId === S.sHeld.id);
    expect(held?.holder).toEqual({ kind: "held", by: "Priya P.", until: W.desk.holds.live.expiresAt, reasonCode: W.desk.holds.live.reason });
    expect(priya.rows[0]?.holder).toEqual({ kind: "hold-expired", by: "Priya P.", expiredAt: W.desk.holds.expired.expiresAt });

    // TOM MEDIATES B AND PLACED TWO OF ITS ORDERS: his own rows are listed, without their grounds.
    const tom = await inboxFor(await deskOf("tom"), W.people.tom.id);
    expect(ids(tom.rows)).toEqual(ON_B);
    const own = tom.rows.filter((row) => row.party).map((row) => row.settlementId);
    expect(own).toEqual([S.sReferred.id, S.sHeld.id]);
    expect(tom.rows.find((row) => row.settlementId === S.sHeld.id)?.holder).toEqual({
      kind: "held",
      by: "Priya P.",
      until: W.desk.holds.live.expiresAt,
      reasonCode: null,
    });
  });

  it("builds each row as the Mediate tab builds it — one builder — with its asset in front", async () => {
    const desk = await deskOf("priya");
    const inbox = await inboxFor(desk, W.people.priya.id);
    for (const assetId of [W.assets.a.id, W.assets.b.id]) {
      const tab = await listMediationQueue(desk, assetId, W.people.priya.id);
      for (const row of inbox.rows.filter((r) => r.assetId === assetId)) {
        const asTheTab = Object.fromEntries(Object.entries(row).filter(([key]) => key !== "assetId" && key !== "assetName"));
        expect(tab.rows.find((r) => r.settlementId === row.settlementId), row.settlementId).toEqual(asTheTab);
      }
    }
    // THE TAB HIDES NOTHING: A's rejected and INVEST-born cases stay on A's queue.
    const a = await listMediationQueue(desk, W.assets.a.id, W.people.priya.id);
    expect(ids(a.rows)).toEqual(expect.arrayContaining([S.sA1.id, S.sInboxRejected.id, S.sInboxCarries.id]));
  });

  it("reads each person's own mediated assets — Martin's A and E, Kai's A; an auditor's and a plain member's nothing", async () => {
    expect(ids((await inboxFor(await deskOf("martin"), W.people.martin.id)).rows)).toEqual([S.sInboxE.id, S.sA1.id]);
    expect(ids((await inboxFor(await deskOf("kai"), W.people.kai.id)).rows)).toEqual([S.sA1.id]);
    // Ivy audits B: nothing ever waits for an auditor. Lee is a plain member: no seat at all.
    expect((await inboxFor(await deskOf("ivy"), W.people.ivy.id)).rows).toEqual([]);
    expect(await inboxFor(await deskOf("lee"), W.people.lee.id)).toEqual({ rows: [], invitations: null, strangers: null });
    // At ABC Priya mediates C, whose one settlement is a stranger's.
    expect((await inboxFor(await deskOf("priya", W.tenants.abc.slug), W.people.priya.id)).rows).toEqual([]);
  });

  it("refuses a set naming an asset the desk does not mediate — listAwaiting takes the desk's own assets only", async () => {
    const desk = await deskOf("priya");
    expect(ids(await listAwaiting(desk, [W.assets.a.id], W.people.priya.id))).toEqual([S.sA1.id]);
    await expect(listAwaiting(desk, [W.assets.e.id], W.people.priya.id)).rejects.toBeInstanceOf(DeskRefusal);
    await expect(listAwaiting(desk, [W.assets.a.id, W.assets.c.id], W.people.priya.id)).rejects.toBeInstanceOf(DeskRefusal);
  });

  it("gives the owner and an admin the operator's pending, in-date seat invitations, oldest first, and the strangers awaiting their verdict as rows (desk chore 8c)", async () => {
    // DESK CHORE 8c (§0.6; addendum 1, A2): THE ACT'S OWN SET — external, no verdict linked, no refusal recorded —
    // read from the operator's own queue, each row its asset, its settlement and its clock, oldest first.
    const awaiting = await listIngestedForRefusal(H.id);
    const set = awaiting.filter((row) => !row.refusalRecorded);
    // A ZERO WOULD PROVE NOTHING (rule 20): the world raises some — and THE DECOY, a refusal recorded and not yet
    // linked, is in the same read: a set that did not ask for it would list it.
    expect(set.length).toBeGreaterThan(0);
    expect(awaiting.some((row) => row.refusalRecorded), "the operator's queue holds a refusal recorded and not yet linked").toBe(true);
    const nameOf = new Map(Object.values(W.assets).map((asset) => [asset.id, asset.name]));
    const strangers = set
      .map((row) => ({
        kind: "stranger",
        assetId: row.settlement.assetId,
        assetName: nameOf.get(row.settlement.assetId),
        settlementId: row.settlement.id,
        raisedAt: row.settlement.raisedAt ?? row.settlement.createdAt,
        clock: row.settlement.raisedAt ? "chain" : "ours",
      }))
      .sort((a, b) => a.raisedAt.getTime() - b.raisedAt.getTime() || (a.settlementId < b.settlementId ? -1 : 1));
    const listed = [
      {
        invitationId: INVITATIONS.onB.id, assetId: W.assets.b.id, assetName: W.assets.b.name, email: INVITATIONS.onB.email, role: "auditor",
        invitedBy: W.people.martin.email, invitedAt: INVITATIONS.onB.at,
      },
      {
        invitationId: INVITATIONS.onA.id, assetId: W.assets.a.id, assetName: W.assets.a.name, email: INVITATIONS.onA.email, role: "mediator",
        invitedBy: "Rae R.", invitedAt: INVITATIONS.onA.at,
      },
    ];
    for (const person of ["martin", "rae"] as const) {
      const inbox = await inboxFor(await deskOf(person), W.people[person].id);
      expect(inbox.invitations, person).toEqual(listed);
      expect(inbox.strangers, person).toEqual(strangers);
    }
    // Ade owns ABC: ABC's one pending invitation, and nothing of Halford's.
    const ade = await inboxFor(await deskOf("ade", W.tenants.abc.slug), W.people.ade.id);
    expect(ade.invitations?.map((inv) => inv.invitationId)).toEqual([INVITATIONS.elsewhere.id]);
  });

  it("counts exactly what the Desk lists, person by person — the mediator's rows and, for the owner or an admin, the strangers awaiting their verdict; the shell's count and the page cannot disagree (desk chore 8c, addendum 1, A2)", async () => {
    // THE STRANGERS ARE THE OPERATOR'S: Halford's set for its owner and its admin, ABC's for its owner.
    const strangersAt = async (tenantId: string) => (await listIngestedForRefusal(tenantId)).filter((row) => !row.refusalRecorded).length;
    const halford = await strangersAt(H.id);
    const abc = await strangersAt(W.tenants.abc.id);
    expect([halford, abc].every((n) => n > 0), "both operators hold strangers awaiting a verdict — a zero proves nothing").toBe(true);
    const counted: [Person, string, number, number][] = [
      ["priya", H.slug, 8, 0],
      ["tom", H.slug, 7, 0],
      ["rae", H.slug, 7, halford],
      ["martin", H.slug, 2, halford],
      ["kai", H.slug, 1, 0],
      ["ivy", H.slug, 0, 0],
      ["lee", H.slug, 0, 0],
      ["priya", W.tenants.abc.slug, 0, 0],
      ["ade", W.tenants.abc.slug, 0, abc],
    ];
    for (const [person, slug, rows, strangers] of counted) {
      const desk = await deskOf(person, slug);
      const inbox = await inboxFor(desk, W.people[person].id);
      expect([person, slug, inbox.rows.length], "the mediator's rows").toEqual([person, slug, rows]);
      expect([person, slug, inbox.strangers?.length ?? 0], "the strangers awaiting the operator's verdict").toEqual([person, slug, strangers]);
      // ONE MAKER, TWO READERS (A2's condition): the shell's count is the Desk's both kinds.
      expect([person, slug, await countAwaiting(desk)], "the shell's count").toEqual([person, slug, rows + strangers]);
    }
  });

  it("the Desk's one list — the mediator's cases and the strangers in the queue's order across both kinds, a hold expired at the top, then oldest first (desk chore 8c, §0.6)", async () => {
    const desk = await deskOf("rae");
    const inbox = await inboxFor(desk, W.people.rae.id);
    expect(inbox.rows.length, "Rae mediates B").toBeGreaterThan(0);
    expect(inbox.strangers?.length ?? 0, "and holds Halford's strangers as its admin").toBeGreaterThan(0);
    const both = [...inbox.rows.map((row) => ({ ...row, expired: row.holder.kind === "hold-expired" })), ...(inbox.strangers ?? []).map((row) => ({ ...row, expired: false }))];
    const expected = [...both]
      .sort((a, b) => a.raisedAt.getTime() - b.raisedAt.getTime() || (a.settlementId < b.settlementId ? -1 : a.settlementId > b.settlementId ? 1 : 0))
      .sort((a, b) => (a.expired === b.expired ? 0 : a.expired ? -1 : 1))
      .map((row) => row.settlementId);
    // THE DECOY WINS UNLESS THE ORDER IS ACROSS BOTH: the strangers appended after the mediator's rows read otherwise.
    expect([...inbox.rows, ...(inbox.strangers ?? [])].map((row) => row.settlementId)).not.toEqual(expected);
    expect(awaitingInOrder(inbox).map((row) => row.settlementId)).toEqual(expected);
  });

  /**
   * CHAIN CHORE 4 (addendum 1, C) — A CLEARED CASE A PERSON HAS TAKEN IS THEIRS
   * TO FINISH. A cleared case is the engine's until a person lays a hand, and a
   * laid hand is final (ruling 9.3), so a held cleared case — its hold in force
   * or lapsed — is in nobody's queue unless it is in the Desk's *Awaiting you*.
   * One test, one decoy: not listed before the hold, listed once held, listed
   * still when the hold has lapsed — a lapsed one in the expired block at the
   * top, as `queueOrder` orders — and counted with them. Read from `holds`, the
   * desk's own rows (the function's reads stay `platform`'s); planted as the act
   * writes them, under Priya's seat.
   */
  it("chain chore 4 — a cleared case: not awaiting anyone before a hold; awaiting once held; awaiting still when the hold has lapsed — and counted (addendum 1, C)", async () => {
    const desk = await deskOf("priya");
    const before = await inboxFor(desk, W.people.priya.id);
    for (const s of [S.sCleared, S.sClearedPreW1]) expect(ids(before.rows), "the engine's, until a person takes it").not.toContain(s.id);
    const countBefore = await countAwaiting(desk);

    const seat = await liveSeat(owner, W, "b", "priya", "mediator");
    const hold = (settlementId: string, createdAt: Date, expiresAt: Date) =>
      owner.query(
        `insert into holds (tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
         values ($1, $2, $3, $4, 'HOLD_ESCALATED', null, $5, $6)`,
        [H.id, settlementId, seat, W.people.priya.id, expiresAt, createdAt],
      );
    // IN FORCE on `sCleared`; LAPSED on `sClearedPreW1` — a lapsed hand is still a hand.
    await hold(S.sCleared.id, new Date(Date.now() - HOUR), new Date(Date.now() + HOUR));
    await hold(S.sClearedPreW1.id, new Date(Date.now() - 3 * HOUR), new Date(Date.now() - 2 * HOUR));

    const after = await inboxFor(desk, W.people.priya.id);
    expect(after.rows.length, "the two held cleared cases, added").toBe(before.rows.length + 2);
    const held = after.rows.find((row) => row.settlementId === S.sCleared.id);
    const lapsed = after.rows.find((row) => row.settlementId === S.sClearedPreW1.id);
    expect(held?.holder.kind, "held, and awaiting her").toBe("held");
    expect(lapsed?.holder.kind, "lapsed, and awaiting her still").toBe("hold-expired");
    // THE LAPSED ONE IN THE EXPIRED BLOCK AT THE TOP.
    const firstOpen = after.rows.findIndex((row) => row.holder.kind !== "hold-expired");
    expect(after.rows.findIndex((row) => row.settlementId === S.sClearedPreW1.id)).toBeLessThan(firstOpen);
    expect(await countAwaiting(desk), "and counted as listed").toBe(countBefore + 2);
  });
});
