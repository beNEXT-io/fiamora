/**
 * SPEC-0005 W2 — THE MEDIATOR'S SIDE, AS PLATFORM COMPOSES IT: the provisional
 * reading on an undecided referred case (R-21), the hold a decision ended, and
 * the exceptions on a case file — withheld from a party, and the one control
 * a lost event offers (R-22).
 *
 * The decoys (the order's §6; the addendum's rulings by number):
 *
 *   (i) R-21 — the provisional reading for a seated mediator on a referred,
 *       undecided case: the rules' answer, recorded nowhere; absent for a
 *       party, on a decided case, a cleared one, one before W1 and one raised
 *       by others; absent where an attempt that did not complete left its
 *       second run recorded — that run binds any decision (ruling 8); and no
 *       read writes a verdict;
 *   (j) the hold's fourth word — ended by the decision when it fell inside
 *       the hold's window; expired when it fell after; renewed wins;
 *   (k) the case file's exceptions on this settlement, every status, with who
 *       and why; none where none; withheld from a party; and on a decided case
 *       whose `SettlementDecided` was lost, "complete the decision" offered —
 *       its press writes the event once (addendum 4, #2's heal), and with the
 *       event back the control is gone.
 *
 * COMMITTED RED (W2 commit 1): the case file's new fields and the hold's
 * fourth word are W2 commit 7's; the finding its decoy plants is commit 4's.
 *
 * This file's own namespace (rule 27): ids and key bytes `a7e57a03-…`, slugs
 * `w2-mediator-…`, addresses `…@w2-mediator.invalid`, chain codes `W2MED…`,
 * names `W2 Mediator …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import {
  type Desk,
  completeDecided,
  decidedEventReference,
  listMediationQueue,
  readCaseFile,
  recordFinding,
  resolveDesk,
  settlementJudgmentReference,
} from "@/modules/platform";
import { UNDER_GATE } from "@/test/gate";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const W = mediationWorld(
  { prefix: "a7e57a03", slug: "w2-mediator", domain: "w2-mediator.invalid", code: "W2MED", name: "W2 Mediator" },
  Date.now() - 10 * 3_600_000,
);
const B = W.assets.b.id;
const DS = W.desk.settlements;
const DD = W.desk.decisions;
const CURSOR = 8_000_400n;
type Person = keyof typeof W.people;

describe.runIf(UNDER_GATE)("the mediator's side of W2 (SPEC-0005 W2) — under the gate only: the world plants on-chain ids", () => {
  let owner: Pool;
  let held: HeldCursor | undefined;
  const desks = new Map<Person, Desk>();
  const deskOf = async (person: Person) => {
    const found = desks.get(person);
    if (found) return found;
    const desk = await resolveDesk(W.people[person].id, W.tenants.halford.slug);
    desks.set(person, desk);
    return desk;
  };
  const fileFor = async (person: Person, settlementId: string) => readCaseFile(await deskOf(person), B, settlementId, W.people[person].id);
  const verdicts = async () =>
    (await owner.query<{ n: number }>(`select count(*)::int as n from verdicts where tenant_id = $1`, [W.tenants.halford.id])).rows[0]?.n;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    await plantDeskWorld(owner, W);
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepDeskWorld(owner, W);
      expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
    } finally {
      await owner.end();
    }
  });

  describe("(i) R-21 — the provisional reading", () => {
    it("a referred, undecided case, for a seated mediator: the rules' answer now — and recorded nowhere", async () => {
      const before = await verdicts();
      expect(await fileFor("priya", DS.sReferred.id)).toMatchObject({ provisional: { allowed: true, reasons: [] } });
      // LEE'S VERIFICATION HAS LAPSED: the rules would refuse, and say why.
      const lapsed = await fileFor("priya", DS.sLapsed.id);
      expect(lapsed).toMatchObject({ provisional: { allowed: false } });
      expect((lapsed as unknown as { provisional: { reasons: string[] } }).provisional.reasons.length).toBeGreaterThan(0);
      expect(await verdicts(), "no read writes a verdict").toBe(before);
    });

    it("absent for a party, on a decided case, a cleared one, one before W1 and one raised by others", async () => {
      // TOM MEDIATES B AND ORDERED sReferred: the party is withheld it.
      expect(await fileFor("tom", DS.sReferred.id)).toMatchObject({ provisional: null });
      for (const name of ["sAffirmed", "sCleared", "sBeforeW1", "sExternal"] as const) {
        expect(await fileFor("priya", DS[name].id), name).toMatchObject({ provisional: null });
      }
    });

    it("where an attempt that did not complete left its second run recorded, that run is said and no provisional line is printed (ruling 8)", async () => {
      // STAGED AS THE OWNER: the rules' second run recorded under its reference, no decision — the attempt died after it.
      await owner.query(
        `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
         select $1, p.user_id, 'SETTLE', true, '[]'::jsonb, o.ruleset_version, jsonb_build_object('settlementId', $2::text), $3
           from chain_settlements s join orders r on r.id = s.order_id join participations p on p.id = r.participation_id
           join offerings o on o.id = r.offering_id
          where s.id = $2::uuid`,
        [W.tenants.halford.id, DS.sDeadAttempt.id, settlementJudgmentReference(DS.sDeadAttempt.id)],
      );
      expect(await fileFor("priya", DS.sDeadAttempt.id)).toMatchObject({
        provisional: null,
        settlementVerdict: { action: "SETTLE", allowed: true },
        personDecision: null,
      });
    });
  });

  describe("(j) the hold's fourth word", () => {
    it("ended by the decision when it fell inside the window; expired when after it; renewed wins", async () => {
      const seat = await liveSeat(owner, W, "b", "priya", "mediator");
      const plant = async (settlementId: string, from: Date, until: Date) =>
        owner.query(
          `insert into holds (tenant_id, settlement_id, seat_id, user_id, reason_code, note, expires_at, created_at)
           values ($1, $2, $3, $4, 'HOLD_AWAITING_DOCUMENTS', 'staged', $5, $6)`,
          [W.tenants.halford.id, settlementId, seat, W.people.priya.id, until, from],
        );
      const minutes = (at: Date, n: number) => new Date(at.getTime() + n * 60_000);
      // sAffirmed: one hold whose window holds the decision.
      await plant(DS.sAffirmed.id, minutes(DD.sAffirmed.decidedAt, -30), minutes(DD.sAffirmed.decidedAt, 30));
      // sRefused: one hold that ran out before the decision.
      await plant(DS.sRefused.id, minutes(DD.sRefused.decidedAt, -90), minutes(DD.sRefused.decidedAt, -30));
      // sAffirmedQueued: a hold renewed by a second before it ran out — both windows hold the decision.
      await plant(DS.sAffirmedQueued.id, minutes(DD.sAffirmedQueued.decidedAt, -40), minutes(DD.sAffirmedQueued.decidedAt, 20));
      await plant(DS.sAffirmedQueued.id, minutes(DD.sAffirmedQueued.decidedAt, -20), minutes(DD.sAffirmedQueued.decidedAt, 40));
      expect((await fileFor("priya", DS.sAffirmed.id))?.holds.map((h) => h.status)).toEqual(["ended"]);
      expect((await fileFor("priya", DS.sRefused.id))?.holds.map((h) => h.status)).toEqual(["expired"]);
      // NEWEST FIRST: the second, ended; the first, renewed.
      expect((await fileFor("priya", DS.sAffirmedQueued.id))?.holds.map((h) => h.status)).toEqual(["ended", "renewed"]);
    });
  });

  describe("(k) the exceptions on a case file", () => {
    it("this settlement's, every status, with who and why; none where none; withheld from a party", async () => {
      const ivy = await deskOf("ivy");
      await recordFinding(ivy, B, {
        actorUserId: W.people.ivy.id,
        subject: { kind: "settlement", settlementId: DS.sHeld.id },
        note: "the counterparty is new to this asset",
      });
      expect(await fileFor("priya", DS.sHeld.id)).toMatchObject({
        exceptions: [{ kind: "finding", status: "open", by: "ivy@w2-mediator.invalid", note: "the counterparty is new to this asset" }],
      });
      expect(await fileFor("priya", DS.sCleared.id)).toMatchObject({ exceptions: [] });
      // TOM ORDERED sHeld: the party reads that it is withheld, and nothing of it.
      expect(await fileFor("tom", DS.sHeld.id)).toMatchObject({ exceptions: "withheld" });
    });

    it("addendum 2, #7 — a party is also a viewer whose own account is on the settlement's legs: Tom, on the stranger's settlement he sent from, reads its exceptions withheld and no grounds", async () => {
      // TOM MEDIATES B, AND HIS ACCOUNT SENDS sB2's ONE LEG — an external settlement, no order of his.
      const tom = await fileFor("tom", W.settlements.sB2.id);
      expect(tom).toMatchObject({ party: true, exceptions: "withheld" });
      expect(tom?.settlementVerdict).toMatchObject({ reasons: [], withheld: true });
      // AND THE QUEUE SAYS THE SAME OF HIS ROW: a party's, its grounds withheld — one rule in both reads.
      const row = (await listMediationQueue(await deskOf("tom"), B, W.people.tom.id)).rows.find((r) => r.settlementId === W.settlements.sB2.id);
      expect(row).toMatchObject({ party: true, verdict: { reasons: [], withheld: true } });
      // THE CONTROL: Priya, no party, reads them — so their absence for Tom is an absence of something that renders.
      const priya = await fileFor("priya", W.settlements.sB2.id);
      expect(priya).toMatchObject({ party: false });
      expect(Array.isArray(priya?.exceptions) && priya.exceptions.length > 0, "the stranger's settlement carries exceptions").toBe(true);
    });

    it("a decided case whose SettlementDecided was lost offers the control; its press writes the event once, and the control goes", async () => {
      const reference = decidedEventReference(DS.sAffirmed.id);
      // STAGED AS THE OWNER: the decision's event lost. Nothing else is owed on sAffirmed.
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, reference]);
      expect(await fileFor("priya", DS.sAffirmed.id)).toMatchObject({ act: { kind: "complete" } });
      await completeDecided(await deskOf("priya"), B, DS.sAffirmed.id, { actorUserId: W.people.priya.id });
      const { rows } = await owner.query(`select 1 from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, reference]);
      expect(rows, "the event, once").toHaveLength(1);
      expect(await fileFor("priya", DS.sAffirmed.id)).toMatchObject({ act: { kind: "closed" } });
    });
  });
});
