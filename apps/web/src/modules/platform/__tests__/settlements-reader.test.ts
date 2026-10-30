/**
 * SPEC-0005 DESK CHORE 8c — THE SETTLEMENTS' READER GATE (the order §0.1,
 * §0.2, §2; addendum 1, A1, §B): one Settlements tab for everyone who may read
 * an asset's settlements — the operator's owner or an admin, the mediator seat
 * on the asset, the auditor seat on it — and the acts by the seat that may take
 * them, exactly where 8a and 8b put them.
 *
 *   `listMediationQueue` and `readCaseFile` take the reader's gate in place of
 *   the mediator seat: the three readers in; an issuer seat, a plain member,
 *   a seat of another asset — each the one `DeskRefusal`, an id that is not one
 *   refused before anything is sent.
 *
 *   THE OWNER UNDER ANOTHER OPERATOR'S ASSET reads nothing (§0.1): the gate
 *   admits by membership, as `admitIssuerOrAdmin` does, and the read runs under
 *   the desk's tenant — the decoy is real, and Priya reads it at ABC.
 *
 *   `CaseFile.act` by the MEDIATOR SEAT, read from the resolver's seats (§0.2):
 *   a reader without it reads `no-seat` on an issuance and on one raised by
 *   others — the external branch through `gateOf` now, so the case file says
 *   what `decide` would throw; the mediator reads 8a's act and 8a's `external`;
 *   a party is still a party. And R-21's provisional reading stays the
 *   mediator's (addendum 1, §B).
 *
 * Seeded as the owner, read as `fiamora_app` through the module. This file's own
 * namespace (rule 27): ids and key bytes `8c5e0a01-…`, slugs `dc8c-reader-…`,
 * addresses `…@dc8c-reader.invalid`, chain codes `DC8CRD…`, names `DC8c Reader …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { mediationWorld, plantDeskWorld, plantInboxWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { type Desk, DeskRefusal, decide, listMediationQueue, readCaseFile, resolveDesk } from "@/modules/platform";

const W = mediationWorld(
  { prefix: "8c5e0a01", slug: "dc8c-reader", domain: "dc8c-reader.invalid", code: "DC8CRD", name: "DC8c Reader" },
  Date.now() - 10 * 3_600_000,
);
type Person = keyof typeof W.people;
const H = W.tenants.halford;
const A = W.assets.a.id;
const B = W.assets.b.id;
const S = W.settlements;
const DS = W.desk.settlements;

/** Lee's issuer seat on B, planted here: a plain member who holds the issuer seat — no reader of the settlements (ruling 6.2). */
const LEE_ISSUER_B = "8c5e0a01-0012-4000-8000-0000000000a1";

let owner: Pool;

const deskOf = (person: Person, slug = H.slug): Promise<Desk> => resolveDesk(W.people[person].id, slug);
const ids = (rows: readonly { settlementId: string }[]) => rows.map((row) => row.settlementId);

describe("desk chore 8c — the settlements' reader gate: the owner or an admin, the mediator seat, the auditor seat; the act by the mediator seat", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
    // THE INBOX WORLD'S MEMBERSHIPS: Martin owns Halford, Rae is its admin, Lee a plain member.
    await plantInboxWorld(owner, W);
    await owner.query(`insert into seats (id, tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, $4, 'issuer', $5)`, [
      LEE_ISSUER_B,
      H.id,
      B,
      W.people.lee.id,
      W.people.martin.id,
    ]);
  });

  afterAll(async () => {
    try {
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  it("the three readers read the queue — the owner and an admin without a seat, the auditor seat — the very rows the mediator reads", async () => {
    // THE POSITIVE CONTROL: the mediator's queue on each asset, as 8a read it.
    const onB = ids((await listMediationQueue(await deskOf("priya"), B, W.people.priya.id)).rows);
    const onA = ids((await listMediationQueue(await deskOf("martin"), A, W.people.martin.id)).rows);
    expect(onB.length, "B holds settlements of both kinds").toBeGreaterThan(5);
    expect(onA.length).toBeGreaterThan(0);
    // MARTIN OWNS HALFORD and holds no mediator seat on B — its issuer only.
    expect(ids((await listMediationQueue(await deskOf("martin"), B, W.people.martin.id)).rows)).toEqual(onB);
    // RAE IS ITS ADMIN and holds no seat on A.
    expect(ids((await listMediationQueue(await deskOf("rae"), A, W.people.rae.id)).rows)).toEqual(onA);
    // IVY AUDITS B, and nothing else there (ruling 6.1); Tom audits A.
    expect(ids((await listMediationQueue(await deskOf("ivy"), B, W.people.ivy.id)).rows)).toEqual(onB);
    expect(ids((await listMediationQueue(await deskOf("tom"), A, W.people.tom.id)).rows)).toEqual(onA);
  });

  it("everyone else is the one refusal — an issuer seat, a plain member, a seat of another asset — and an id that is not one is refused before it is sent", async () => {
    for (const [person, assetId, why] of [
      ["lee", B, "an issuer seat on B, and a plain member (ruling 6.2)"],
      ["lee", A, "a plain member with no seat on A"],
      ["kai", B, "a mediator of A alone"],
      ["ivy", A, "an auditor of B alone"],
      ["martin", "not-an-id", "an id that is not one"],
    ] as const) {
      await expect(listMediationQueue(await deskOf(person), assetId, W.people[person].id), why).rejects.toBeInstanceOf(DeskRefusal);
      await expect(readCaseFile(await deskOf(person), assetId, DS.sReferred.id, W.people[person].id), why).rejects.toBeInstanceOf(DeskRefusal);
    }
  });

  it("the owner under another operator's asset reads nothing — the gate admits by membership, the read runs under the desk's tenant; the decoy is real", async () => {
    const C = W.assets.c.id;
    // THE DECOY IS REAL: ABC's settlement, read by ABC's mediator at ABC.
    const atAbc = await deskOf("priya", W.tenants.abc.slug);
    expect(ids((await listMediationQueue(atAbc, C, W.people.priya.id)).rows)).toEqual([S.sC1.id]);
    expect((await readCaseFile(atAbc, C, S.sC1.id, W.people.priya.id))?.settlementId).toBe(S.sC1.id);
    // MARTIN OWNS HALFORD, and asks for ABC's asset under Halford's slug: the queue is the desk's one refusal — the
    // read finds no such asset under Halford's tenant (`caseNames`, the tree's own answer, stronger than the reading's
    // "reads nothing": commit 2 found it) — and the case is nothing.
    const martin = await deskOf("martin");
    await expect(listMediationQueue(martin, C, W.people.martin.id)).rejects.toBeInstanceOf(DeskRefusal);
    expect(await readCaseFile(martin, C, S.sC1.id, W.people.martin.id)).toBeNull();
    // AND AN ID THAT IS NOBODY'S: the same refusal.
    await expect(listMediationQueue(martin, "8c5e0a01-ffff-4000-8000-0000000000ff", W.people.martin.id)).rejects.toBeInstanceOf(DeskRefusal);
  });

  it("the act by the mediator seat — an issuance: the mediator's acts; no-seat for the owner without the seat and for the auditor; a party still a party", async () => {
    const file = async (person: Person, settlementId: string) => readCaseFile(await deskOf(person), B, settlementId, W.people[person].id);
    expect((await file("priya", DS.sReferred.id))?.act).toEqual({ kind: "open", acts: ["affirm", "refuse", "hold"] });
    expect((await file("martin", DS.sReferred.id))?.act).toEqual({ kind: "closed", refusal: "no-seat" });
    expect((await file("ivy", DS.sReferred.id))?.act).toEqual({ kind: "closed", refusal: "no-seat" });
    // A DECIDED CASE: the mediator's ratchet as 8a had it — the owner and the auditor read no-seat, which comes first.
    expect((await file("priya", DS.sAffirmed.id))?.act).toEqual({ kind: "closed", refusal: "decided" });
    expect((await file("martin", DS.sAffirmed.id))?.act).toEqual({ kind: "closed", refusal: "no-seat" });
    // TOM MEDIATES B AND PLACED THE ORDER: a party is still a party.
    expect((await file("tom", DS.sReferred.id))?.act).toEqual({ kind: "closed", refusal: "party" });
    // AND THE ACT ITSELF DID NOT MOVE: the owner without the seat is refused by `decide`, as before.
    await expect(
      decide(await deskOf("martin"), B, DS.sReferred.id, { actorUserId: W.people.martin.id, act: "hold", reasonCode: "HOLD_AWAITING_DOCUMENTS", note: "" }),
    ).rejects.toMatchObject({ name: "DecideRefusal", key: "no-seat" });
  });

  it("one raised by others through gateOf — the mediator reads `external`; the owner without the seat and the auditor read `no-seat`, which comes first", async () => {
    const file = async (person: Person) => readCaseFile(await deskOf(person), B, DS.sExternal.id, W.people[person].id);
    expect((await file("priya"))?.act).toEqual({ kind: "closed", refusal: "external" });
    expect((await file("martin"))?.act).toEqual({ kind: "closed", refusal: "no-seat" });
    expect((await file("ivy"))?.act).toEqual({ kind: "closed", refusal: "no-seat" });
  });

  it("R-21's provisional reading stays the mediator's — the owner and the auditor read none on the referred case nobody has decided (addendum 1, §B)", async () => {
    const provisional = async (person: Person) => (await readCaseFile(await deskOf(person), B, DS.sReferred.id, W.people[person].id))?.provisional;
    // THE CONTROL: the mediator who is no party reads it.
    expect(await provisional("priya")).not.toBeNull();
    expect(await provisional("martin")).toBeNull();
    expect(await provisional("ivy")).toBeNull();
  });
});
