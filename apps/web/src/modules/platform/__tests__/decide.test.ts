/**
 * SPEC-0005 W1 — THE ACT: `decide` — the brief's decoys (d), (e) and (f).
 *
 *   (d) THE GATES, in the brief's order — the mediator seat on THIS asset, read
 *       live (a mediator on another asset, an auditor, an issuer alone, a seat
 *       revoked after the desk was resolved); the settlement found among the
 *       asset's own, ours, referred and undecided (another asset's, a cleared
 *       case, a pre-W1 case, a decided one, one raised by others); and the
 *       person not a party to it (I-6). Each refused with its own sentence —
 *       the page's (decoy (g) renders them) — and nothing written.
 *   (e) THE ACT — a hold writes its row and raises nothing; an affirm records
 *       DECIDE_SETTLEMENT, then the decision, then ONE mediate job (approved,
 *       `<settlement>:<verdict>`); a refusal the same with rejected and the
 *       ledger's `order.refused` posting mirroring `order.accepted` once; the
 *       rules' second run recorded once across a hold and a decision; a second
 *       decision refused — and what a decision still owes completed by the
 *       next attempt (addendum 2): a raise never made is made, once; a raise
 *       that failed, or one live, stands as it is; a refusal's money is
 *       returned, never posted twice.
 *   (f) THE RATCHET (I-14) — Lee's verification has lapsed, so the second run
 *       refuses: an affirm is refused with the codes, a refusal admitted.
 *
 * Read from the rows the act wrote — verdicts, decisions, holds, the outbox,
 * the ledger, the events — never from what `decide` says it did.
 *
 * UNDER THE GATE ONLY, AND NEVER OVER A LIVE GATEWAY: the act raises real
 * `mediate` jobs, which a gateway watching the database would claim and try
 * to sign (the order's rule 5; C3's addendum 2). The set-up is awaited by each
 * test rather than run in a hook (C1a's lesson): a failed hook reports every
 * test beneath it as skipped, and under the gate skipped is failed (rule 28).
 *
 * COMMITTED RED (W1 commit 1): `decide` is a throwing stub, and the world's
 * desk is migration 0058's; W1 commits 2 and 5 turn it green.
 *
 * This file's own namespace (rule 27): ids and key bytes `dec1de01-…`, slugs
 * `w1-decide-…`, addresses `…@w1-decide.invalid`, chain codes `W1DCDE…`,
 * names `W1 Decide …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { HEARTBEAT_SQL, heartbeatRefusal } from "@/test/interpreter-cursor";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { post } from "@/modules/ledger";
import {
  REFERRED_BY_HAND,
  assertNotReferred,
  completeDecided,
  decide,
  decidedEventReference,
  judgeSettlement,
  readCaseFile,
  resolveDesk,
  returnedEventReference,
} from "../index";

const W = mediationWorld(
  { prefix: "dec1de01", slug: "w1-decide", domain: "w1-decide.invalid", code: "W1DCDE", name: "W1 Decide" },
  Date.now() - 10 * 3_600_000,
);
const D = W.desk;
const B = W.assets.b.id;
type Person = keyof typeof W.people;

let owner: Pool;
let prepared: Promise<void> | undefined;
const ready = () => (prepared ??= prepare());

async function prepare(): Promise<void> {
  const [beat] = (await owner.query<{ instance: string; age: number }>(HEARTBEAT_SQL)).rows;
  const { rows } = await owner.query<{ name: string }>("select current_database() as name");
  const refused = heartbeatRefusal({
    subject: "W1's act tests",
    database: rows[0]!.name,
    heartbeatAgeSeconds: beat?.age ?? null,
    instance: beat?.instance ?? null,
  });
  if (refused) throw new Error(`${refused} — and the act raises mediate jobs it would claim`);
  await plantMediationWorld(owner, W);
  await plantDeskWorld(owner, W);
}

const deskOf = (person: Person) => resolveDesk(W.people[person].id, W.tenants.halford.slug);
const act = async (person: Person, settlementId: string, input: { act: "affirm" | "refuse" | "hold"; reasonCode: string; note?: string; holdHours?: number }, desk?: Awaited<ReturnType<typeof deskOf>>) =>
  decide(desk ?? (await deskOf(person)), B, settlementId, { actorUserId: W.people[person].id, note: "", ...input });

/** Everything the act could write about one settlement — what "nothing written" compares. */
async function footprint(settlementId: string) {
  const { rows } = await owner.query(
    `select (select count(*) from holds where settlement_id = $1::uuid)::int as holds,
            (select count(*) from chain_mediation_hands where settlement_id = $1::uuid)::int as hands,
            (select count(*) from decisions where settlement_id = $1::uuid)::int as decisions,
            (select count(*) from verdicts where reference = 'settlement.judged:' || $1::text or reference like 'settlement.decided:' || $1::text || '%')::int as verdicts,
            (select count(*) from chain_jobs where settlement_id = $1::uuid)::int as jobs,
            (select count(*) from events where stream = 'settlement:' || $1::text)::int as events,
            (select verdict_id from chain_settlements where id = $1::uuid) as linked`,
    [settlementId],
  );
  return rows[0] as Record<string, unknown>;
}

/** The ledger's legs under one posting reference, by account. */
async function legs(reference: string) {
  const { rows } = await owner.query<{ kind: string; external_ref: string; direction: string; amount: string; currency: string }>(
    `select a.kind, a.external_ref, e.direction, e.amount_minor::text as amount, e.currency
       from ledger_entries e join ledger_accounts a on a.id = e.account_id
      where e.tenant_id = $1 and e.reference in ($2 || '#debit', $2 || '#credit')
      order by a.kind`,
    [W.tenants.halford.id, reference],
  );
  return rows;
}

const S = D.settlements;
const NO_SEAT = "no mediator seat on this asset";

/** The `OrderReturned` events on an order's stream (addendum 4, #2). */
async function returnedEvents(orderId: string) {
  const { rows } = await owner.query<{ reference: string; actor_user_id: string; payload: Record<string, unknown> }>(
    `select reference, actor_user_id, payload from events where stream = $1 and type = 'OrderReturned'`,
    [`order:${orderId}`],
  );
  return rows;
}

/** An order's status and its verdict, as the row holds them. */
async function statusOf(orderId: string): Promise<{ status: string; verdict_id: string | null }> {
  const { rows } = await owner.query<{ status: string; verdict_id: string | null }>(`select status, verdict_id from orders where id = $1`, [orderId]);
  return rows[0]!;
}

describe.runIf(UNDER_GATE)("decide — the gates, the act, the ratchet (SPEC-0005 W1, decoys d, e, f) — under the gate only, never over a live gateway", () => {
  beforeAll(() => {
    owner = ownerPool();
  });

  afterAll(async () => {
    try {
      if (prepared) {
        const left = await sweepDeskWorld(owner, W);
        expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
      }
    } finally {
      await owner.end();
    }
  });

  describe("(d) the gates — each refused with its own sentence, and nothing written", () => {
    it("a mediator on ANOTHER asset, an auditor, an issuer alone: no mediator seat on this asset", async () => {
      await ready();
      const before = await footprint(S.sReferred.id);
      for (const person of ["kai", "ivy", "martin"] as const) {
        await expect(act(person, S.sReferred.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN" }), person).rejects.toMatchObject({
          name: "DecideRefusal",
          message: NO_SEAT,
        });
      }
      expect(await footprint(S.sReferred.id)).toEqual(before);
    });

    it("a seat revoked after the desk was resolved: the seat is read LIVE, not trusted from the desk", async () => {
      await ready();
      const desk = await deskOf("rae");
      expect(desk.seats, "the desk was resolved while Rae mediated B").toContainEqual({ assetId: B, role: "mediator" });
      await owner.query(`update seats set revoked_at = now(), revoked_by = $2 where id = $1`, [D.seats.raeMediatorB.id, W.people.martin.id]);
      const before = await footprint(S.sReferred.id);
      await expect(act("rae", S.sReferred.id, { act: "hold", reasonCode: "HOLD_ESCALATED" }, desk)).rejects.toMatchObject({
        name: "DecideRefusal",
        message: NO_SEAT,
      });
      expect(await footprint(S.sReferred.id)).toEqual(before);
    });

    it("the investor behind the order, seated as a mediator on its asset: you are a party to this settlement (I-6)", async () => {
      await ready();
      const before = await footprint(S.sReferred.id);
      await expect(act("tom", S.sReferred.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "you are a party to this settlement",
      });
      // AND A HOLD IS NO DIFFERENT: a party does not take the case either.
      await expect(act("tom", S.sReferred.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({
        message: "you are a party to this settlement",
      });
      expect(await footprint(S.sReferred.id)).toEqual(before);
    });

    it("the operator's cases: before W1, raised by others — each its own sentence (a cleared case is a person's to take since chain chore 4: below)", async () => {
      await ready();
      for (const [key, sentence] of [
        // CHAIN CHORE 4 (addendum 2, B — R-50): the gate stays, and its one sentence is true of both kinds.
        ["sBeforeW1", "before W1 — not a person's: the engine's where it carries a verdict, the operator's recovery where it carries none"],
        ["sExternal", "raised by others — the operator's to refuse"],
      ] as const) {
        const before = await footprint(S[key].id);
        for (const which of ["affirm", "refuse", "hold"] as const) {
          await expect(
            act("priya", S[key].id, { act: which, reasonCode: which === "hold" ? "HOLD_ESCALATED" : which === "affirm" ? "DECISION_REVIEWED_NO_CONCERN" : "DECISION_SANCTIONS_CONCERN" }),
            `${key} · ${which}`,
          ).rejects.toMatchObject({ name: "DecideRefusal", message: sentence });
        }
        expect(await footprint(S[key].id), key).toEqual(before);
      }
    });

    it("the gate's two rows from before W1 (addendum 2, B — R-50): a SETTLED case says not-pending, ahead of before-w1; a PENDING one, before-w1", async () => {
      // THE PAIR THAT DIVERGES (rule 20): the same settlement, pending and then settled, each answered by its own key —
      // with before-w1 ahead of not-pending, the settled one would print the before-W1 sentence, false twice over.
      await ready();
      const s = S.sBeforeW1;
      const before = await footprint(s.id);
      const REASON = { hold: "HOLD_ESCALATED", affirm: "DECISION_REVIEWED_NO_CONCERN", refuse: "DECISION_SANCTIONS_CONCERN" } as const;
      await expect(act("priya", s.id, { act: "hold", reasonCode: REASON.hold }), "pending").rejects.toMatchObject({ name: "DecideRefusal", key: "before-w1" });
      try {
        await owner.query(`update chain_settlements set domain_state = 'settled', settled_at = now() where id = $1`, [s.id]);
        for (const which of ["hold", "affirm", "refuse"] as const) {
          await expect(act("priya", s.id, { act: which, reasonCode: REASON[which] }), `settled · ${which}`).rejects.toMatchObject({
            name: "DecideRefusal",
            key: "not-pending",
            message: "no longer pending — nothing is left to decide",
          });
        }
      } finally {
        await owner.query(`update chain_settlements set domain_state = 'pending', settled_at = null where id = $1`, [s.id]);
      }
      expect(await footprint(s.id), "nothing written").toEqual(before);
    });

    it("a decided case: decided already — and another asset's settlement is no case of this asset's", async () => {
      await ready();
      const before = await footprint(S.sAffirmed.id);
      await expect(act("priya", S.sAffirmed.id, { act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "decided already",
      });
      expect(await footprint(S.sAffirmed.id)).toEqual(before);
      // A's OWN SETTLEMENT, asked on B — it exists, and it is not B's.
      const elsewhere = W.settlements.sA1.id;
      const beforeA = await footprint(elsewhere);
      await expect(act("priya", elsewhere, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "no such settlement on this asset",
      });
      expect(await footprint(elsewhere)).toEqual(beforeA);
    });
  });

  describe("(f) the ratchet — a settlement-time refusal closes affirm and leaves refuse and hold (I-14)", () => {
    it("Lee's verification has lapsed: an affirm is refused with the codes in the sentence, and only the second run is written", async () => {
      await ready();
      await expect(act("priya", S.sLapsed.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "the settlement-time verdict refused (SUBJECT_JURISDICTION_UNDECLARED, SUBJECT_NOT_VERIFIED) — affirm is closed; refuse or hold",
      });
      const { rows } = await owner.query(
        `select action, allowed, reasons from verdicts where tenant_id = $1 and reference = $2`,
        [W.tenants.halford.id, `settlement.judged:${S.sLapsed.id}`],
      );
      expect(rows, "the rules' second run, recorded — and refusing").toEqual([
        { action: "SETTLE", allowed: false, reasons: ["SUBJECT_JURISDICTION_UNDECLARED", "SUBJECT_NOT_VERIFIED"] },
      ]);
      expect(await footprint(S.sLapsed.id)).toMatchObject({ holds: 0, decisions: 0, verdicts: 1, jobs: 0, linked: null });
    });

    it("…and a refusal is admitted, against the same second run", async () => {
      await ready();
      await act("priya", S.sLapsed.id, { act: "refuse", reasonCode: "DECISION_DOCUMENTS_MISSING", note: "no current verification" });
      const { rows } = await owner.query<{ action: string; allowed: boolean }>(
        `select action, allowed from verdicts where tenant_id = $1 and (reference = $2 or reference like $3) order by created_at`,
        [W.tenants.halford.id, `settlement.judged:${S.sLapsed.id}`, `settlement.decided:${S.sLapsed.id}:%`],
      );
      expect(rows).toEqual([
        { action: "SETTLE", allowed: false },
        { action: "DECIDE_SETTLEMENT", allowed: false },
      ]);
      expect(await footprint(S.sLapsed.id)).toMatchObject({ decisions: 1, jobs: 1 });
    });
  });

  describe("(e) the act — hold, affirm, refuse, in the order verdict → row → raise → reversal", () => {
    it("a hold writes its row under the person's seat and raises NOTHING — no job, and no second run: that runs when a decision is made (addendum 3, #4)", async () => {
      await ready();
      const priyaSeat = await liveSeat(owner, W, "b", "priya", "mediator");
      const before = Date.now();
      const result = await act("priya", S.sReferred.id, { act: "hold", reasonCode: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds", holdHours: 1 });
      expect(result.act).toBe("hold");
      expect(result.settlementVerdictId, "nothing judged at a hold").toBeNull();
      const { rows: holds } = await owner.query(
        `select id, seat_id, user_id, reason_code, note, expires_at from holds where settlement_id = $1`,
        [S.sReferred.id],
      );
      expect(holds).toHaveLength(1);
      expect(holds[0]).toMatchObject({ id: result.holdId, seat_id: priyaSeat, user_id: W.people.priya.id, reason_code: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds" });
      const lasts = (holds[0].expires_at as Date).getTime() - before;
      expect(lasts, "an hour, as asked").toBeGreaterThan(3_590_000);
      expect(lasts).toBeLessThan(3_660_000);
      // A NOTE FOR PEOPLE, NEVER A LOCK ON THE CHAIN: no job, no verdict linked —
      // and NO SETTLE verdict: the rules' second run is the decision's (addendum 3, #4).
      expect(await footprint(S.sReferred.id)).toMatchObject({ holds: 1, decisions: 0, verdicts: 0, jobs: 0, linked: null });
      const { rows: events } = await owner.query(`select type from events where stream = $1`, [`settlement:${S.sReferred.id}`]);
      expect(events.map((e) => e.type)).toEqual(["SettlementHeld"]);
    });

    it("an affirm records DECIDE_SETTLEMENT, then the decision, then ONE mediate job — approved, keyed <settlement>:<verdict> — and the second run is still once", async () => {
      await ready();
      const priyaSeat = await liveSeat(owner, W, "b", "priya", "mediator");
      const order = D.orders.oReferred;
      const result = await act("priya", S.sReferred.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "checked against the register" });

      const { rows: verdicts } = await owner.query(
        `select id, subject_id, action, allowed, reasons, ruleset_version, context, reference, created_at from verdicts where tenant_id = $1 and reference like $2`,
        [W.tenants.halford.id, `settlement.decided:${S.sReferred.id}%`],
      );
      expect(verdicts).toHaveLength(1);
      const verdict = verdicts[0];
      expect(verdict).toMatchObject({
        id: result.verdictId,
        // ITS OWN DECISION'S REFERENCE (addendum 3, #1): one per attempt, minted before the verdict.
        reference: `settlement.decided:${S.sReferred.id}:${result.decisionId}`,
        subject_id: W.people.tom.id,
        action: "DECIDE_SETTLEMENT",
        allowed: true,
        reasons: ["DECISION_REVIEWED_NO_CONCERN"],
        ruleset_version: W.rulesets.order,
      });
      expect(verdict.context).toMatchObject({
        settlementId: S.sReferred.id,
        orderId: order.id,
        offeringId: D.offerings.required.id,
        referralId: D.referrals.oReferred.id,
        decisionId: result.decisionId,
        author: { kind: "person", seatId: priyaSeat, userId: W.people.priya.id },
        note: "checked against the register",
      });

      const { rows: decisions } = await owner.query(
        `select id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code, note, decided_at from decisions where settlement_id = $1`,
        [S.sReferred.id],
      );
      expect(decisions).toEqual([
        {
          id: result.decisionId, verdict_id: verdict.id, verdict_allowed: true, author_kind: "person", seat_id: priyaSeat, user_id: W.people.priya.id,
          act: "affirm", reason_code: "DECISION_REVIEWED_NO_CONCERN", note: "checked against the register", decided_at: expect.any(Date),
        },
      ]);

      const { rows: jobs } = await owner.query(
        `select id, kind, domain_ref, params, state, created_at from chain_jobs where settlement_id = $1`,
        [S.sReferred.id],
      );
      expect(jobs.map((j) => [j.kind, j.domain_ref, j.params, j.state])).toEqual([
        ["mediate", `${S.sReferred.id}:${verdict.id}`, { verdictId: verdict.id, outcome: "approved" }, "queued"],
      ]);
      expect(result.mediateJobId).toBe(jobs[0].id);
      // VERDICT, THEN ROW, THEN RAISE — the safety property `recordVerdict` names.
      expect((verdict.created_at as Date).getTime()).toBeLessThanOrEqual((decisions[0].decided_at as Date).getTime());
      expect((decisions[0].decided_at as Date).getTime()).toBeLessThanOrEqual((jobs[0].created_at as Date).getTime());

      // THE SECOND RUN, ONCE, AT THIS DECISION — the hold above ran none — and nothing posted for an affirm.
      expect(await footprint(S.sReferred.id)).toMatchObject({ holds: 1, decisions: 1, verdicts: 2, jobs: 1 });
      const { rows: judged } = await owner.query(`select created_at from verdicts where tenant_id = $1 and reference = $2`, [
        W.tenants.halford.id,
        `settlement.judged:${S.sReferred.id}`,
      ]);
      expect((judged[0].created_at as Date).getTime(), "the second run is the decision's, after the hold").toBeLessThanOrEqual((verdict.created_at as Date).getTime());
      expect(await legs(`order.refused:${order.id}`)).toEqual([]);
      const { rows: events } = await owner.query(`select type from events where stream = $1 order by created_at`, [`settlement:${S.sReferred.id}`]);
      expect(events.map((e) => e.type)).toEqual(["SettlementHeld", "SettlementDecided"]);
    });

    it("a second decision is refused — decided already — and writes nothing", async () => {
      await ready();
      const before = await footprint(S.sReferred.id);
      await expect(act("priya", S.sReferred.id, { act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "decided already",
      });
      expect(await footprint(S.sReferred.id)).toEqual(before);
    });

    it("a refusal: DECIDE_SETTLEMENT refused, the decision, one mediate job — rejected — and the ledger's order.refused mirroring order.accepted", async () => {
      await ready();
      const order = D.orders.oRefuseTarget;
      const result = await act("priya", S.sRefuseTarget.id, { act: "refuse", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR", note: "the source of funds was not shown" });

      const { rows: verdicts } = await owner.query(`select id, action, allowed, reasons, reference from verdicts where tenant_id = $1 and reference like $2`, [
        W.tenants.halford.id,
        `settlement.decided:${S.sRefuseTarget.id}%`,
      ]);
      expect(verdicts).toEqual([
        {
          id: result.verdictId, action: "DECIDE_SETTLEMENT", allowed: false, reasons: ["DECISION_SOURCE_OF_FUNDS_UNCLEAR"],
          reference: `settlement.decided:${S.sRefuseTarget.id}:${result.decisionId}`,
        },
      ]);
      const { rows: row } = await owner.query(`select verdict_allowed from decisions where id = $1`, [result.decisionId]);
      expect(row, "the row carries its verdict's letter").toEqual([{ verdict_allowed: false }]);
      const { rows: jobs } = await owner.query(`select kind, domain_ref, params from chain_jobs where settlement_id = $1`, [S.sRefuseTarget.id]);
      expect(jobs).toEqual([
        { kind: "mediate", domain_ref: `${S.sRefuseTarget.id}:${result.verdictId}`, params: { verdictId: result.verdictId, outcome: "rejected" } },
      ]);

      // THE MIRROR: each account's leg reversed, the same amount — £125.00, 50 at 250p.
      const accepted = await legs(`order.accepted:${order.id}`);
      const refused = await legs(`order.refused:${order.id}`);
      expect(accepted.map((l) => [l.kind, l.direction, l.amount, l.currency])).toEqual([
        ["offering_subscription", "credit", "12500", "GBP"],
        ["participant_commitment", "debit", "12500", "GBP"],
      ]);
      expect(refused.map((l) => [l.kind, l.external_ref, l.direction, l.amount, l.currency])).toEqual([
        ["offering_subscription", D.offerings.required.id, "debit", "12500", "GBP"],
        ["participant_commitment", W.participations.ivy.id, "credit", "12500", "GBP"],
      ]);
      // AND THE ORDER READS RETURNED beside its money (addendum 3, #5): its INVEST verdict stays, and the tranche frees.
      expect(await statusOf(order.id)).toEqual({ status: "returned", verdict_id: order.verdict });
      // …AND SAYS SO ON ITS OWN STREAM (addendum 4, #2): `OrderReturned`, once, in the decider's name.
      expect(await returnedEvents(order.id)).toEqual([
        {
          reference: returnedEventReference(order.id),
          actor_user_id: W.people.priya.id,
          payload: { orderId: order.id, settlementId: S.sRefuseTarget.id, decisionId: result.decisionId, posting: `order.refused:${order.id}` },
        },
      ]);
    });

    it("a second refusal is refused and posts nothing — the reversal is posted once, by its reference", async () => {
      await ready();
      const order = D.orders.oRefuseTarget;
      const before = await footprint(S.sRefuseTarget.id);
      await expect(act("priya", S.sRefuseTarget.id, { act: "refuse", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR" })).rejects.toMatchObject({
        name: "DecideRefusal",
        message: "decided already",
      });
      expect(await footprint(S.sRefuseTarget.id)).toEqual(before);
      expect(await legs(`order.refused:${order.id}`), "one mirror").toHaveLength(2);
    });

    it("the money a refusal owes is returned by the next attempt — the decision stands, the reversal lands once", async () => {
      // THE POSTING THAT NEVER LANDED, staged by removing it as the owner: the
      // decision and its verdict stand, the money is owed (the brief: loud, never
      // a silent debit) — and the next attempt, refused as decided, completes it.
      await ready();
      const order = D.orders.oRefuseTarget;
      await owner.query(`delete from ledger_entries where tenant_id = $1 and reference like $2`, [W.tenants.halford.id, `order.refused:${order.id}#%`]);
      await owner.query(`update orders set status = 'accepted' where id = $1`, [order.id]);
      expect(await legs(`order.refused:${order.id}`)).toEqual([]);
      await expect(act("priya", S.sRefuseTarget.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({ message: "decided already" });
      expect(await legs(`order.refused:${order.id}`), "the money returned, once").toHaveLength(2);
      expect((await statusOf(order.id)).status, "and the order returned with it").toBe("returned");
      expect(await returnedEvents(order.id), "its event, still once").toHaveLength(1);
      expect(await footprint(S.sRefuseTarget.id)).toMatchObject({ holds: 0, decisions: 1, jobs: 1 });
    });

    it("a raise the decision still owes is made by the next attempt — once, approved, under the decision's own reference (addendum 2)", async () => {
      await ready();
      const s = S.sAffirmedUnraised;
      const verdict = D.verdicts.vDecideAffirmedUnraised;
      expect(await footprint(s.id)).toMatchObject({ decisions: 1, jobs: 0 });
      for (const attempt of [1, 2]) {
        await expect(act("priya", s.id, { act: "hold", reasonCode: "HOLD_ESCALATED" }), `attempt ${attempt}`).rejects.toMatchObject({
          message: "decided already",
        });
      }
      const { rows: jobs } = await owner.query(`select kind, domain_ref, params, state from chain_jobs where settlement_id = $1`, [s.id]);
      expect(jobs).toEqual([
        { kind: "mediate", domain_ref: `${s.id}:${verdict.id}`, params: { verdictId: verdict.id, outcome: "approved" }, state: "queued" },
      ]);
      expect(await footprint(s.id), "a raise completed, and nothing else written").toMatchObject({ holds: 0, decisions: 1, verdicts: 2 });
    });

    it("a raise that FAILED is the chain's answer, and one that is live is under way — the next attempt raises nothing beside either", async () => {
      await ready();
      for (const key of ["sAffirmedFailed", "sAffirmedQueued"] as const) {
        const before = await footprint(S[key].id);
        await expect(act("priya", S[key].id, { act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN" }), key).rejects.toMatchObject({
          message: "decided already",
        });
        expect(await footprint(S[key].id), key).toEqual(before);
      }
    });

    it("a refusal's money still owed is returned by the next attempt — the world's own owed case, posted once", async () => {
      await ready();
      const order = D.orders.oRefusedOwed;
      expect(await legs(`order.refused:${order.id}`), "owed").toEqual([]);
      for (const attempt of [1, 2]) {
        await expect(act("priya", S.sRefusedOwed.id, { act: "hold", reasonCode: "HOLD_ESCALATED" }), `attempt ${attempt}`).rejects.toMatchObject({
          message: "decided already",
        });
      }
      expect((await legs(`order.refused:${order.id}`)).map((l) => [l.kind, l.direction, l.amount])).toEqual([
        ["offering_subscription", "debit", "2250"],
        ["participant_commitment", "credit", "2250"],
      ]);
    });

    it("a refusal returns the acceptance AS POSTED — where none landed, nothing goes back and the money is owed; where it lands, exactly that comes back (the W1 review's #12)", async () => {
      // THE ACCEPTANCE'S POSTING THAT HAS NOT LANDED — an order stands accepted
      // while `submitOrder`'s resume still owes its posting — staged as the
      // owner. A refusal recomputing the consideration from the order's terms
      // would return money that was never taken.
      await ready();
      const order = D.orders.oHoldExpired;
      const H = W.tenants.halford.id;
      await owner.query(`delete from ledger_entries where tenant_id = $1 and reference like $2`, [H, `order.accepted:${order.id}#%`]);
      const result = await act("priya", S.sHoldExpired.id, { act: "refuse", reasonCode: "DECISION_DOCUMENTS_MISSING", note: "no current documents" });
      expect(result.owed, "the decision stands; the money is owed").toEqual({ raise: false, money: true });
      expect(await legs(`order.refused:${order.id}`), "nothing returned that was never taken").toEqual([]);
      expect((await statusOf(order.id)).status, "not returned while nothing went back").toBe("accepted");
      expect(await footprint(S.sHoldExpired.id)).toMatchObject({ decisions: 1, jobs: 1 });

      // THE ACCEPTANCE LANDS — at seven pence, deliberately NOT the order's
      // terms (30 tokens), so the pair diverges (rule 20): a mirror returns what
      // the ledger says was taken, and a recomputation could not produce 7.
      await post({
        tenantId: H,
        reference: `order.accepted:${order.id}`,
        kind: "order.accepted",
        legs: [
          { account: { kind: "participant_commitment", externalRef: W.participations.ivy.id }, direction: "debit", money: { amount: 7n, currency: "GBP" } },
          { account: { kind: "offering_subscription", externalRef: D.offerings.required.id }, direction: "credit", money: { amount: 7n, currency: "GBP" } },
        ],
      });
      await expect(act("priya", S.sHoldExpired.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({ message: "decided already" });
      expect((await legs(`order.refused:${order.id}`)).map((l) => [l.kind, l.external_ref, l.direction, l.amount, l.currency])).toEqual([
        ["offering_subscription", D.offerings.required.id, "debit", "7", "GBP"],
        ["participant_commitment", W.participations.ivy.id, "credit", "7", "GBP"],
      ]);
      expect((await statusOf(order.id)).status, "returned beside its money").toBe("returned");
    });

    it("a decision whose event was lost is given it by the next attempt — once, and in the DECIDER's name, whoever attempts (the W1 review's #6)", async () => {
      // THE EVENT THAT NEVER LANDED, staged as the owner: the decision, its
      // verdict and its job stand. Tom attempts — a mediator on B and no party
      // to Ivy's order — so the event's author and the attempt's diverge.
      await ready();
      const s = S.sRefusedOwed;
      const decision = D.decisions.sRefusedOwed;
      const reference = decidedEventReference(s.id);
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [W.tenants.halford.id, reference]);
      for (const attempt of [1, 2]) {
        await expect(act("tom", s.id, { act: "hold", reasonCode: "HOLD_ESCALATED" }), `attempt ${attempt}`).rejects.toMatchObject({
          message: "decided already",
          faults: [],
        });
      }
      const { rows } = await owner.query(`select type, stream, actor_user_id, payload from events where tenant_id = $1 and reference = $2`, [
        W.tenants.halford.id,
        reference,
      ]);
      const seat = await liveSeat(owner, W, "b", "priya", "mediator");
      expect(rows).toEqual([
        {
          type: "SettlementDecided",
          stream: `settlement:${s.id}`,
          actor_user_id: W.people.priya.id,
          payload: {
            settlementId: s.id, decisionId: decision.id, verdictId: D.verdicts.vDecideRefusedOwed.id, act: "refuse",
            reasonCode: "DECISION_SANCTIONS_CONCERN", seatId: seat, note: "a name close to one on the list",
            // R2b: WHO DECIDED, from the row — the person by seat and self (the agent's own event names the agent).
            author: { kind: "person", seatId: seat, userId: W.people.priya.id },
          },
        },
      ]);
    });

    it("a fault in what a decision owes is RETURNED, never swallowed — on the act's result, and on the refusal a later attempt meets (the W1 review's #3 and #6)", async () => {
      // AN ACCEPTANCE THE LEDGER ITSELF WOULD REFUSE, staged as the owner: its
      // credit leg moved to another currency, so its mirror cannot balance and
      // `post` says so — a fault, not a refusal of the act.
      await ready();
      const order = D.orders.oHeld;
      await owner.query(`update ledger_entries set currency = 'EUR' where tenant_id = $1 and reference = $2`, [
        W.tenants.halford.id,
        `order.accepted:${order.id}#credit`,
      ]);
      const result = await act("priya", S.sHeld.id, { act: "refuse", reasonCode: "DECISION_SANCTIONS_CONCERN" });
      expect(result.owed).toEqual({ raise: false, money: true });
      expect(result.faults).toEqual([expect.objectContaining({ name: "MixedCurrencyError" })]);
      expect(await legs(`order.refused:${order.id}`)).toEqual([]);
      expect((await statusOf(order.id)).status, "not returned while the money is owed").toBe("accepted");
      await expect(act("priya", S.sHeld.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({
        message: "decided already",
        faults: [expect.objectContaining({ name: "MixedCurrencyError" })],
      });
    });
  });

  describe("addendum 3 — a reference per attempt (#1), the second run at the decision (#4)", () => {
    it("a DEAD ATTEMPT's verdict is adopted by nobody: another person's attempt the other way is admitted, records its own verdict under its own decision's reference, and cites it", async () => {
      // THE DEAD ATTEMPT, staged as the owner: Tom affirmed, his verdict was
      // recorded under his decision's reference, and the attempt died before
      // its row. One reference for every attempt would hand Priya's refusal
      // that verdict — Tom's letter, Tom's grounds, under Priya's name.
      await ready();
      const s = S.sDeadAttempt;
      const order = D.orders.oDeadAttempt;
      const H = W.tenants.halford.id;
      const dead = { decision: "dec1de01-0017-4000-8000-000000000001", verdict: "dec1de01-0017-4000-8000-000000000002" };
      // AND A SECOND DEAD ONE AT THE SETTLEMENT-WIDE REFERENCE (addendum 4, #11) —
      // what one reference for every attempt would adopt, so the ruled mutation
      // fails by adoption, not merely by the reference's spelling.
      const wide = { verdict: "dec1de01-0017-4000-8000-000000000003" };
      const plantDead = (id: string, decisionId: string | null, reference: string) =>
        owner.query(
          `insert into verdicts (id, tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
           values ($1, $2, $3, 'DECIDE_SETTLEMENT', true, '["DECISION_REVIEWED_NO_CONCERN"]'::jsonb, $4, $5::jsonb, $6)`,
          [
            id, H, W.people.ivy.id, W.rulesets.order,
            JSON.stringify({
              settlementId: s.id, orderId: order.id, ...(decisionId ? { decisionId } : {}),
              author: { kind: "person", seatId: D.seats.tomMediatorB.id, userId: W.people.tom.id }, note: "",
            }),
            reference,
          ],
        );
      await plantDead(wide.verdict, null, `settlement.decided:${s.id}`);
      await plantDead(dead.verdict, dead.decision, `settlement.decided:${s.id}:${dead.decision}`);

      const result = await act("priya", s.id, { act: "refuse", reasonCode: "DECISION_SOURCE_OF_FUNDS_UNCLEAR", note: "the source of funds was not shown" });

      // ITS OWN VERDICT, under its own decision's reference, and the row cites it.
      const { rows: verdicts } = await owner.query(
        `select id, allowed, reasons, reference, context from verdicts where tenant_id = $1 and reference like $2 order by created_at`,
        [H, `settlement.decided:${s.id}%`],
      );
      expect(verdicts.map((v) => v.id), "the two dead verdicts, then Priya's own").toEqual([wide.verdict, dead.verdict, result.verdictId]);
      expect(verdicts[2]).toMatchObject({
        allowed: false,
        reasons: ["DECISION_SOURCE_OF_FUNDS_UNCLEAR"],
        reference: `settlement.decided:${s.id}:${result.decisionId}`,
        context: { decisionId: result.decisionId, author: { kind: "person", userId: W.people.priya.id }, note: "the source of funds was not shown" },
      });
      const { rows: decisions } = await owner.query(`select id, verdict_id, verdict_allowed, act, user_id from decisions where settlement_id = $1`, [s.id]);
      expect(decisions).toEqual([{ id: result.decisionId, verdict_id: result.verdictId, verdict_allowed: false, act: "refuse", user_id: W.people.priya.id }]);

      // NEITHER DEAD VERDICT LEADS ANYWHERE: no row, no job and no settlement names either.
      for (const id of [wide.verdict, dead.verdict]) {
        const { rows: naming } = await owner.query(
          `select (select count(*) from decisions where verdict_id = $1)::int as decisions,
                  (select count(*) from chain_jobs where domain_ref like '%' || $1::text or params->>'verdictId' = $1::text)::int as jobs,
                  (select count(*) from chain_settlements where verdict_id = $1::uuid)::int as settlements`,
          [id],
        );
        expect(naming, id).toEqual([{ decisions: 0, jobs: 0, settlements: 0 }]);
      }
      const { rows: jobs } = await owner.query(`select domain_ref, params from chain_jobs where settlement_id = $1`, [s.id]);
      expect(jobs).toEqual([{ domain_ref: `${s.id}:${result.verdictId}`, params: { verdictId: result.verdictId, outcome: "rejected" } }]);
    });

    it("an affirm after a hold, with the investor's verification lapsed in between, is refused by the ratchet — the second run is the decision's, never the hold's", async () => {
      await ready();
      const s = S.sLapseAfterHold;
      await act("priya", s.id, { act: "hold", reasonCode: "HOLD_AWAITING_DOCUMENTS", holdHours: 2 });
      expect(await footprint(s.id), "a hold judges nothing").toMatchObject({ holds: 1, verdicts: 0 });

      // THE LAPSE, between the hold and the decision — restored however the act answers.
      const ivy = W.participations.ivy.id;
      const { rows: was } = await owner.query<{ verified_at: Date; jurisdiction: string }>(
        `select verified_at, jurisdiction from participations where id = $1`,
        [ivy],
      );
      try {
        await owner.query(`update participations set verified_at = null, jurisdiction = null where id = $1`, [ivy]);
        await expect(act("priya", s.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN" })).rejects.toMatchObject({
          name: "DecideRefusal",
          key: "ratchet",
          message: "the settlement-time verdict refused (SUBJECT_JURISDICTION_UNDECLARED, SUBJECT_NOT_VERIFIED) — affirm is closed; refuse or hold",
        });
      } finally {
        await owner.query(`update participations set verified_at = $2, jurisdiction = $3 where id = $1`, [ivy, was[0]!.verified_at, was[0]!.jurisdiction]);
      }
      // THE SECOND RUN, recorded at the decision — refusing — and nothing else written.
      expect(await footprint(s.id)).toMatchObject({ holds: 1, decisions: 0, verdicts: 1, jobs: 0, linked: null });
      const { rows } = await owner.query(`select action, allowed from verdicts where tenant_id = $1 and reference = $2`, [
        W.tenants.halford.id,
        `settlement.judged:${s.id}`,
      ]);
      expect(rows).toEqual([{ action: "SETTLE", allowed: false }]);
    });
  });

  describe("addendum 3, #2 — the hand scripts' guard: a referred case is the Mediate tab's", () => {
    const H = W.tenants.halford.id;

    it("refuses a settlement whose order the requirement referred to a person — decided or not — in the ruled sentence", async () => {
      await ready();
      for (const order of [D.orders.oReferred, D.orders.oAffirmed]) {
        await expect(assertNotReferred(H, order.id)).rejects.toMatchObject({ name: "ReferredSettlementError", message: REFERRED_BY_HAND });
      }
      expect(REFERRED_BY_HAND).toBe(
        "this settlement is referred to a person under its offering's requirement — the Mediate tab decides it (W1); the hand acts only on settlements born before W1 or raised by others",
      );
    });

    it("lets the hand act on one born before W1, one cleared, and one raised by others", async () => {
      await ready();
      for (const orderId of [D.orders.oBeforeW1.id, D.orders.oCleared.id, null]) {
        await expect(assertNotReferred(H, orderId), String(orderId)).resolves.toBeUndefined();
      }
    });
  });

  /**
   * ADDENDUM 3, #3 — "complete the decision": `completeDecision` alone, behind
   * the mediator seat and the party gates, for a decided case that still owes
   * a raise or the money. Each case's owing is staged as the owner — the job or
   * the posting removed, the order put back — because the (e) tests above have
   * already completed the world's own.
   */
  describe("addendum 3, #3 — complete the decision: what a decision still owes, completed on its own", () => {
    const H = W.tenants.halford.id;
    const complete = async (person: Person, settlementId: string) =>
      completeDecided(await deskOf(person), B, settlementId, { actorUserId: W.people[person].id });
    const attempts = async (settlementId: string) =>
      (
        await owner.query(`select actor_user_id, payload from events where stream = $1 and type = 'DecisionCompletionAttempted' order by created_at`, [
          `settlement:${settlementId}`,
        ])
      ).rows;
    /** The raise owed again: the decision's mediate job removed. */
    const owingTheRaise = (settlementId: string) => owner.query(`delete from chain_jobs where settlement_id = $1 and kind = 'mediate'`, [settlementId]);
    /** The money owed again: the reversal removed, and the order back to accepted. */
    const owingTheMoney = async (orderId: string) => {
      await owner.query(`delete from ledger_entries where tenant_id = $1 and reference like $2`, [H, `order.refused:${orderId}#%`]);
      await owner.query(`update orders set status = 'accepted' where id = $1`, [orderId]);
    };

    it("the gates: no mediator seat, a party, a case nobody decided — each refused in its sentence, nothing written", async () => {
      await ready();
      await owingTheRaise(S.sAffirmedUnraised.id);
      const before = await footprint(S.sAffirmedUnraised.id);
      await expect(complete("kai", S.sAffirmedUnraised.id)).rejects.toMatchObject({ name: "DecideRefusal", message: NO_SEAT });
      // TOM'S OWN ORDER: a party completes nothing, as a party decides nothing (I-6).
      await expect(complete("tom", S.sAffirmedUnraised.id)).rejects.toMatchObject({ name: "DecideRefusal", message: "you are a party to this settlement" });
      expect(await footprint(S.sAffirmedUnraised.id)).toEqual(before);
      await expect(complete("priya", S.sCleared.id)).rejects.toMatchObject({ name: "DecideRefusal", message: "no decision yet — there is nothing to complete" });
      expect(await attempts(S.sAffirmedUnraised.id)).toEqual([]);
    });

    it("a raise owed is raised — once, approved, under the decision's own reference — and the attempt is recorded in the person's name", async () => {
      await ready();
      const s = S.sAffirmedUnraised;
      const verdict = D.verdicts.vDecideAffirmedUnraised;
      await owingTheRaise(s.id);
      const result = await complete("priya", s.id);
      expect(result).toMatchObject({ completed: { raise: true, money: false }, owed: { raise: false, money: false }, why: null, faults: [] });
      const { rows: jobs } = await owner.query(`select kind, domain_ref, params, state from chain_jobs where settlement_id = $1`, [s.id]);
      expect(jobs).toEqual([{ kind: "mediate", domain_ref: `${s.id}:${verdict.id}`, params: { verdictId: verdict.id, outcome: "approved" }, state: "queued" }]);
      const [attempt] = await attempts(s.id);
      expect(attempt).toMatchObject({ payload: { completed: { raise: true, money: false }, owed: { raise: false, money: false }, why: null } });
      // AND AGAIN: nothing owed, nothing raised beside the live job.
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false } });
      expect((await owner.query(`select count(*)::int as n from chain_jobs where settlement_id = $1`, [s.id])).rows[0].n).toBe(1);
    });

    it("the money owed is returned and the order returned with it — and a fault is said in its first line, never swallowed", async () => {
      await ready();
      const s = S.sRefusedOwed;
      const order = D.orders.oRefusedOwed;
      await owingTheMoney(order.id);
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: true }, owed: { raise: false, money: false }, why: null });
      expect((await legs(`order.refused:${order.id}`)).map((l) => [l.kind, l.direction, l.amount])).toEqual([
        ["offering_subscription", "debit", "2250"],
        ["participant_commitment", "credit", "2250"],
      ]);
      expect((await statusOf(order.id)).status).toBe("returned");

      // A FAULT: the acceptance moved to another currency, so its mirror cannot balance.
      await owingTheMoney(order.id);
      await owner.query(`update ledger_entries set currency = 'EUR' where tenant_id = $1 and reference = $2`, [H, `order.accepted:${order.id}#credit`]);
      const stuck = await complete("priya", s.id);
      expect(stuck).toMatchObject({
        completed: { raise: false, money: false },
        owed: { raise: false, money: true },
        why: "Cannot combine GBP with EUR: amounts sum only within one currency.",
        faults: [expect.objectContaining({ name: "MixedCurrencyError" })],
      });
      expect((await statusOf(order.id)).status, "not returned while owed").toBe("accepted");
      const recorded = await attempts(s.id);
      expect(recorded.at(-1)).toMatchObject({
        actor_user_id: W.people.priya.id,
        payload: { owed: { raise: false, money: true }, why: "Cannot combine GBP with EUR: amounts sum only within one currency." },
      });
    });

    it("the gates it shares with the act: a seat revoked after the desk resolved, another asset's settlement, a stranger's — each refused, nothing written (addendum 4, #4)", async () => {
      await ready();
      const s = S.sAffirmedUnraised;
      await owingTheRaise(s.id);
      // A SEAT GRANTED, THE DESK RESOLVED WITH IT, THEN REVOKED — read live, never trusted from the desk.
      const { rows: granted } = await owner.query<{ id: string }>(
        `insert into seats (tenant_id, asset_id, user_id, role, granted_by) values ($1, $2, $3, 'mediator', $4) returning id`,
        [H, B, W.people.kai.id, W.people.martin.id],
      );
      const desk = await deskOf("kai");
      expect(desk.seats, "the desk was resolved while Kai mediated B").toContainEqual({ assetId: B, role: "mediator" });
      await owner.query(`update seats set revoked_at = now(), revoked_by = $2 where id = $1`, [granted[0]!.id, W.people.martin.id]);
      const before = await footprint(s.id);
      const attemptsBefore = (await attempts(s.id)).length;
      await expect(completeDecided(desk, B, s.id, { actorUserId: W.people.kai.id })).rejects.toMatchObject({ name: "DecideRefusal", message: NO_SEAT });
      expect(await footprint(s.id), "nothing written").toEqual(before);
      // ANOTHER ASSET'S SETTLEMENT, asked on B; and ONE RAISED BY OTHERS on B.
      await expect(complete("priya", W.settlements.sA1.id)).rejects.toMatchObject({ name: "DecideRefusal", message: "no such settlement on this asset" });
      await expect(complete("priya", S.sExternal.id)).rejects.toMatchObject({ name: "DecideRefusal", message: "raised by others — the operator's to refuse" });
      expect((await attempts(s.id)).length, "no attempt recorded behind a gate").toBe(attemptsBefore);
    });

    it("a second press after the money posted: nothing owed — its own attempt recorded, no second posting, the return's event still once (addendum 4, #4)", async () => {
      await ready();
      const s = S.sRefusedOwed;
      const order = D.orders.oRefusedOwed;
      await owingTheMoney(order.id);
      await owner.query(`update ledger_entries set currency = 'GBP' where tenant_id = $1 and reference = $2`, [H, `order.accepted:${order.id}#credit`]);
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: true }, owed: { raise: false, money: false } });
      const pressed = (await attempts(s.id)).length;
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false }, why: null });
      expect(await legs(`order.refused:${order.id}`), "one posting").toHaveLength(2);
      expect(await returnedEvents(order.id), "the return's event, once").toHaveLength(1);
      expect((await attempts(s.id)).length, "the second press's own attempt").toBe(pressed + 1);
      // AND THE CASE FILE'S CLOCK (addendum 4, #5): "completed" is the FIRST attempt
      // after which nothing was owed — the second press, finding nothing owed, is the
      // latest attempt and does not move it.
      const stamps = (
        await owner.query<{ created_at: Date; payload: { owed: { raise: boolean; money: boolean } } }>(
          `select created_at, payload from events where stream = $1 and type = 'DecisionCompletionAttempted' order by created_at`,
          [`settlement:${s.id}`],
        )
      ).rows;
      const firstDone = stamps.find((event) => !event.payload.owed.raise && !event.payload.owed.money);
      const file = await readCaseFile(await deskOf("priya"), B, s.id, W.people.priya.id);
      expect(file?.completion?.at, "the latest attempt's clock").toEqual(stamps.at(-1)?.created_at);
      expect(file?.completion?.completedAt, "completed: the first attempt that owed nothing").toEqual(firstDone?.created_at);
      expect(file?.completion?.completedAt?.getTime(), "earlier than the second press").toBeLessThan(file?.completion?.at.getTime() ?? 0);
      // HEALED BY THE NEXT ATTEMPT IF LOST (addendum 4, #2): the return's event removed,
      // staged as the owner; the next press writes it again — once, and nothing else.
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [H, returnedEventReference(order.id)]);
      expect(await returnedEvents(order.id), "staged: lost").toHaveLength(0);
      // R-42 (chain chore 3; addendum 1, G): the attempt SAYS what it wrote — the order's return, and nothing else.
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false }, wrote: ["OrderReturned"] });
      expect(await returnedEvents(order.id), "healed, once").toHaveLength(1);
      expect(await legs(`order.refused:${order.id}`), "still one posting").toHaveLength(2);
    });

    it("nothing owed: nothing to complete, nothing written but the attempt", async () => {
      await ready();
      const before = await footprint(S.sAffirmed.id);
      expect(await complete("priya", S.sAffirmed.id)).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false }, why: null, wrote: [] });
      expect(await footprint(S.sAffirmed.id), "the attempt is an event; no row, no job, no verdict").toMatchObject({
        holds: before.holds, decisions: before.decisions, verdicts: before.verdicts, jobs: before.jobs,
      });
    });

    it("R-42 (chain chore 3; addendum 1, G) — a decision whose event was lost: the attempt writes it, once, and SAYS so — `wrote` names it; the next press wrote nothing", async () => {
      await ready();
      const s = S.sAffirmed;
      const reference = decidedEventReference(s.id);
      // THE EVENT THAT NEVER LANDED, staged as the owner: the decision stands, its event does not.
      await owner.query(`delete from events where tenant_id = $1 and reference = $2`, [H, reference]);
      expect(await complete("priya", s.id)).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false }, wrote: ["SettlementDecided"] });
      const decided = async () => (await owner.query(`select count(*)::int as n from events where tenant_id = $1 and reference = $2`, [H, reference])).rows[0]?.n;
      expect(await decided(), "written, once").toBe(1);
      expect(await complete("priya", s.id), "the next press: already there").toMatchObject({ wrote: [] });
      expect(await decided(), "still once").toBe(1);
    });
  });

  /**
   * SPEC-0005 CHAIN CHORE 4 — A MEDIATOR MAY TAKE A CLEARED CASE (ruling 9.4),
   * AND EVERY ACT LAYS ITS HAND (9.2) WITH ITS ROW, under the settlement's lock
   * (9.5). The gate's table after `decided`: `not-pending`, then `before-w1`
   * (above; addendum 2, B), `carries-verdict` for a REFERRED case only, `engine-mediating` for a cleared
   * one whose engine job is live — `queued`, or `done`; a `failed` one admits
   * (addendum 1, I) — then admitted. Each staged state is put back however the
   * act answers.
   *
   * LAST IN THE FILE, ON PURPOSE: it decides `sCleared` and `sClearedPreW1`,
   * which the describes above read undecided.
   */
  describe("chain chore 4 — a cleared case is a person's to take; every act lays its hand with its row", () => {
    const H = W.tenants.halford.id;
    const REASON = { hold: "HOLD_ESCALATED", affirm: "DECISION_REVIEWED_NO_CONCERN", refuse: "DECISION_SANCTIONS_CONCERN" } as const;
    const ENGINE = "the engine's affirmation is in flight — too late to take it";
    const handsOn = async (settlementId: string) =>
      (
        await owner.query<{ kind: string; verdict_id: string | null; until: Date | null; seat_id: string; user_id: string }>(
          `select kind, verdict_id, until, seat_id, user_id from chain_mediation_hands where settlement_id = $1 order by laid_at, id`,
          [settlementId],
        )
      ).rows;

    it("not-pending FIRST on a cleared case the chain has settled — the true thing said before any verdict clause; nothing written", async () => {
      await ready();
      const s = S.sCleared;
      const before = await footprint(s.id);
      try {
        await owner.query(`update chain_settlements set domain_state = 'settled', settled_at = now() where id = $1`, [s.id]);
        for (const which of ["hold", "affirm", "refuse"] as const) {
          await expect(act("priya", s.id, { act: which, reasonCode: REASON[which] }), which).rejects.toMatchObject({
            name: "DecideRefusal",
            message: "no longer pending — nothing is left to decide",
          });
        }
      } finally {
        await owner.query(`update chain_settlements set domain_state = 'pending', settled_at = null where id = $1`, [s.id]);
      }
      expect(await footprint(s.id)).toEqual(before);
    });

    it("carries-verdict still refuses a REFERRED case that carries one — its key has its answer; nothing written", async () => {
      await ready();
      const s = S.sLapseAfterHold;
      const order = D.orders.oLapseAfterHold;
      const before = await footprint(s.id);
      try {
        await owner.query(`update chain_settlements set verdict_id = $2, verdict_allowed = true where id = $1`, [s.id, order.verdict]);
        await expect(act("priya", s.id, { act: "hold", reasonCode: REASON.hold })).rejects.toMatchObject({
          name: "DecideRefusal",
          message: "it carries a verdict already — the key has its answer",
        });
      } finally {
        await owner.query(`update chain_settlements set verdict_id = null, verdict_allowed = null where id = $1`, [s.id]);
      }
      expect(await footprint(s.id)).toEqual(before);
    });

    it("a HOLD on a cleared case is admitted: its row and its hand, laid together — the hand's until the hold's own instant", async () => {
      await ready();
      const s = S.sCleared;
      const seat = await liveSeat(owner, W, "b", "priya", "mediator");
      const result = await act("priya", s.id, { act: "hold", reasonCode: REASON.hold, holdHours: 2 });
      expect(result.act).toBe("hold");
      const { rows: held } = await owner.query<{ expires_at: Date }>(`select expires_at from holds where id = $1`, [result.holdId]);
      expect(await handsOn(s.id)).toEqual([{ kind: "hold", verdict_id: null, until: held[0]!.expires_at, seat_id: seat, user_id: W.people.priya.id }]);
      expect(await footprint(s.id)).toMatchObject({ holds: 1, hands: 1, decisions: 0, jobs: 0 });
    });

    it("…and an AFFIRM after it is admitted: DECIDE_SETTLEMENT, the decision, one mediate under the PERSON's verdict — and a second hand, naming it", async () => {
      await ready();
      const s = S.sCleared;
      const seat = await liveSeat(owner, W, "b", "priya", "mediator");
      const result = await act("priya", s.id, { act: "affirm", reasonCode: REASON.affirm, note: "checked against the register" });
      expect(result.act).toBe("affirm");
      const hands = await handsOn(s.id);
      expect(hands.map((h) => h.kind)).toEqual(["hold", "decision"]);
      expect(hands[1]).toEqual({ kind: "decision", verdict_id: result.verdictId, until: null, seat_id: seat, user_id: W.people.priya.id });
      const { rows: jobs } = await owner.query(`select kind, domain_ref, params, state from chain_jobs where settlement_id = $1`, [s.id]);
      expect(jobs).toEqual([{ kind: "mediate", domain_ref: `${s.id}:${result.verdictId}`, params: { verdictId: result.verdictId, outcome: "approved" }, state: "queued" }]);
    });

    it("engine-mediating while the engine's own mediate is LIVE — queued, then done — for all three acts; a FAILED one admits, and the refusal lays its hand", async () => {
      await ready();
      const s = S.sClearedPreW1;
      const birth = D.orders.oClearedPreW1.verdict;
      const { rows: job } = await owner.query<{ id: string }>(
        `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts, created_at)
         values ($1, 'mediate', $2, $3::jsonb, 'queued', $4, 0, now()) returning id`,
        [H, `${s.id}:${birth}`, JSON.stringify({ verdictId: birth, outcome: "approved" }), s.id],
      );
      const before = await footprint(s.id);
      for (const which of ["hold", "affirm", "refuse"] as const) {
        await expect(act("priya", s.id, { act: which, reasonCode: REASON[which] }), `queued · ${which}`).rejects.toMatchObject({
          name: "DecideRefusal",
          key: "engine-mediating",
          message: ENGINE,
        });
      }
      // THE CASE PAGE READS THE SAME GATE, on its own — the seam's refusal stands behind the act, never behind the page:
      // the forms appear exactly where the act is admitted.
      const actOf = async () => (await readCaseFile(await deskOf("priya"), B, s.id, W.people.priya.id))?.act;
      expect(await actOf(), "queued: the page closes the act").toEqual({ kind: "closed", refusal: "engine-mediating" });
      // DONE: its affirmation has landed, and the settlement's state follows the watcher (addendum 1, I).
      await owner.query(`update chain_jobs set state = 'done', attempts = 1 where id = $1`, [job[0]!.id]);
      await expect(act("priya", s.id, { act: "hold", reasonCode: REASON.hold }), "done").rejects.toMatchObject({ key: "engine-mediating", message: ENGINE });
      expect(await actOf(), "done: the page closes the act").toEqual({ kind: "closed", refusal: "engine-mediating" });
      expect(await footprint(s.id), "nothing written while the engine had it").toEqual(before);

      // FAILED: the engine's answer was no answer, and a person's hand is right there.
      await owner.query(`update chain_jobs set state = 'failed', attempts = 3, last_error = 'the node answered 1010' where id = $1`, [job[0]!.id]);
      expect(await actOf(), "failed: the page opens the act").toEqual({ kind: "open", acts: ["affirm", "refuse", "hold"] });
      const result = await act("priya", s.id, { act: "refuse", reasonCode: REASON.refuse });
      expect(result.act).toBe("refuse");
      expect(await handsOn(s.id)).toEqual([
        { kind: "decision", verdict_id: result.verdictId, until: null, seat_id: await liveSeat(owner, W, "b", "priya", "mediator"), user_id: W.people.priya.id },
      ]);
    });

    it("the second run is made OVER A BIRTH VERDICT alone — a settlement carrying any other verdict still refuses it, with the option or without; nothing recorded", async () => {
      // THE GUARD THE CLEARED PATH NARROWED (chain chore 4): `evaluateSettlement` refused every settlement carrying
      // a verdict, and a cleared case carries its order's own. Staged on `sBeforeW1`, born under its order's INVEST:
      // the birth verdict without the option, and a person's verdict with it, are each a judgment made.
      await ready();
      const s = S.sBeforeW1;
      const order = D.orders.oBeforeW1;
      const judgedBefore = await footprint(s.id);
      await expect(judgeSettlement(H, order.id), "the birth verdict, without the option").rejects.toThrow(/already carries verdict/);
      try {
        await owner.query(`update chain_settlements set verdict_id = $2, verdict_allowed = true where id = $1`, [s.id, D.verdicts.vDecideAffirmed.id]);
        await expect(judgeSettlement(H, order.id, { overBirthVerdict: true }), "another verdict, with the option").rejects.toThrow(
          `settlement ${s.id} already carries verdict ${D.verdicts.vDecideAffirmed.id} — a second judgment is not this act's to make`,
        );
      } finally {
        await owner.query(`update chain_settlements set verdict_id = $2, verdict_allowed = true where id = $1`, [s.id, order.verdict]);
      }
      expect(await footprint(s.id), "nothing recorded").toEqual(judgedBefore);
    });

    it("the REFERRED path lays its hands too — one path: sReferred's hold and its decision, each with its datum", async () => {
      await ready();
      const s = S.sReferred;
      const { rows: hold } = await owner.query<{ expires_at: Date }>(`select expires_at from holds where settlement_id = $1`, [s.id]);
      const { rows: decision } = await owner.query<{ verdict_id: string }>(`select verdict_id from decisions where settlement_id = $1`, [s.id]);
      expect((await handsOn(s.id)).map(({ kind, verdict_id, until }) => ({ kind, verdict_id, until }))).toEqual([
        { kind: "hold", verdict_id: null, until: hold[0]!.expires_at },
        { kind: "decision", verdict_id: decision[0]!.verdict_id, until: null },
      ]);
    });

    it("NO HAND when the decision conflicts: a decision landing while the act waits on the lock wins — the act is refused as decided, and its hand goes back with its transaction", async () => {
      await ready();
      const s = S.sLapseAfterHold;
      const order = D.orders.oLapseAfterHold;
      const seat = await liveSeat(owner, W, "b", "priya", "mediator");
      const handsBefore = await handsOn(s.id);
      const holder = await owner.connect();
      try {
        await holder.query("begin");
        await holder.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [s.id]);
        let finished = false;
        const acting = act("priya", s.id, { act: "refuse", reasonCode: REASON.refuse }).finally(() => {
          finished = true;
        });
        acting.catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(finished, "the act waits on the settlement's lock").toBe(false);
        // THE OTHER DECISION, landing first — the order's own allowing verdict, so its letter binds.
        await holder.query(
          `insert into decisions (tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, seat_id, user_id, act, reason_code)
           values ($1, $2, $3, true, 'person', $4, $5, 'affirm', 'DECISION_REVIEWED_NO_CONCERN')`,
          [H, s.id, order.verdict, seat, W.people.priya.id],
        );
        await holder.query("commit");
        await expect(acting).rejects.toMatchObject({ name: "DecideRefusal", message: "decided already" });
      } finally {
        await holder.query("rollback").catch(() => {});
        holder.release();
      }
      expect(await handsOn(s.id), "the losing act's hand rolled back with it").toEqual(handsBefore);
    });
  });
});
