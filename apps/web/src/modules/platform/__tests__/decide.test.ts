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
import { decide, resolveDesk } from "../index";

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
            (select count(*) from decisions where settlement_id = $1::uuid)::int as decisions,
            (select count(*) from verdicts where reference in ('settlement.judged:' || $1::text, 'settlement.decided:' || $1::text))::int as verdicts,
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

    it("the engine's cases and the operator's: cleared, before W1, raised by others — each its own sentence", async () => {
      await ready();
      for (const [key, sentence] of [
        ["sCleared", "cleared — the engine's to affirm"],
        // CLEARED UNDER AN OFFERING OF THE PAST: the referral row is what says so, not the offering's age.
        ["sClearedPreW1", "cleared — the engine's to affirm"],
        ["sBeforeW1", "before W1 — the engine's"],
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
        `select action, allowed from verdicts where tenant_id = $1 and reference in ($2, $3) order by created_at`,
        [W.tenants.halford.id, `settlement.judged:${S.sLapsed.id}`, `settlement.decided:${S.sLapsed.id}`],
      );
      expect(rows).toEqual([
        { action: "SETTLE", allowed: false },
        { action: "DECIDE_SETTLEMENT", allowed: false },
      ]);
      expect(await footprint(S.sLapsed.id)).toMatchObject({ decisions: 1, jobs: 1 });
    });
  });

  describe("(e) the act — hold, affirm, refuse, in the order verdict → row → raise → reversal", () => {
    it("a hold writes its row under the person's seat, records the rules' second run, and raises NOTHING", async () => {
      await ready();
      const priyaSeat = await liveSeat(owner, W, "b", "priya", "mediator");
      const before = Date.now();
      const result = await act("priya", S.sReferred.id, { act: "hold", reasonCode: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds", holdHours: 1 });
      expect(result.act).toBe("hold");
      const { rows: holds } = await owner.query(
        `select id, seat_id, user_id, reason_code, note, expires_at from holds where settlement_id = $1`,
        [S.sReferred.id],
      );
      expect(holds).toHaveLength(1);
      expect(holds[0]).toMatchObject({ id: result.holdId, seat_id: priyaSeat, user_id: W.people.priya.id, reason_code: "HOLD_AWAITING_DOCUMENTS", note: "asked for the source of funds" });
      const lasts = (holds[0].expires_at as Date).getTime() - before;
      expect(lasts, "an hour, as asked").toBeGreaterThan(3_590_000);
      expect(lasts).toBeLessThan(3_660_000);
      // A NOTE FOR PEOPLE, NEVER A LOCK ON THE CHAIN: no job, no verdict linked.
      expect(await footprint(S.sReferred.id)).toMatchObject({ holds: 1, decisions: 0, verdicts: 1, jobs: 0, linked: null });
      const { rows: events } = await owner.query(`select type from events where stream = $1`, [`settlement:${S.sReferred.id}`]);
      expect(events.map((e) => e.type)).toEqual(["SettlementHeld"]);
    });

    it("an affirm records DECIDE_SETTLEMENT, then the decision, then ONE mediate job — approved, keyed <settlement>:<verdict> — and the second run is still once", async () => {
      await ready();
      const priyaSeat = await liveSeat(owner, W, "b", "priya", "mediator");
      const order = D.orders.oReferred;
      const result = await act("priya", S.sReferred.id, { act: "affirm", reasonCode: "DECISION_REVIEWED_NO_CONCERN", note: "checked against the register" });

      const { rows: verdicts } = await owner.query(
        `select id, subject_id, action, allowed, reasons, ruleset_version, context, created_at from verdicts where tenant_id = $1 and reference = $2`,
        [W.tenants.halford.id, `settlement.decided:${S.sReferred.id}`],
      );
      expect(verdicts).toHaveLength(1);
      const verdict = verdicts[0];
      expect(verdict).toMatchObject({
        id: result.verdictId,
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
        author: { kind: "person", seatId: priyaSeat, userId: W.people.priya.id },
        note: "checked against the register",
      });

      const { rows: decisions } = await owner.query(
        `select id, verdict_id, author_kind, seat_id, user_id, act, reason_code, note, decided_at from decisions where settlement_id = $1`,
        [S.sReferred.id],
      );
      expect(decisions).toEqual([
        {
          id: result.decisionId, verdict_id: verdict.id, author_kind: "person", seat_id: priyaSeat, user_id: W.people.priya.id,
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

      // THE SECOND RUN ONCE, across the hold above and this decision; nothing posted for an affirm.
      expect(await footprint(S.sReferred.id)).toMatchObject({ holds: 1, decisions: 1, verdicts: 2, jobs: 1 });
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

      const { rows: verdicts } = await owner.query(`select id, action, allowed, reasons from verdicts where tenant_id = $1 and reference = $2`, [
        W.tenants.halford.id,
        `settlement.decided:${S.sRefuseTarget.id}`,
      ]);
      expect(verdicts).toEqual([{ id: result.verdictId, action: "DECIDE_SETTLEMENT", allowed: false, reasons: ["DECISION_SOURCE_OF_FUNDS_UNCLEAR"] }]);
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
      expect(await legs(`order.refused:${order.id}`)).toEqual([]);
      await expect(act("priya", S.sRefuseTarget.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({ message: "decided already" });
      expect(await legs(`order.refused:${order.id}`), "the money returned, once").toHaveLength(2);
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
    });

    it("a decision whose event was lost is given it by the next attempt — once, and in the DECIDER's name, whoever attempts (the W1 review's #6)", async () => {
      // THE EVENT THAT NEVER LANDED, staged as the owner: the decision, its
      // verdict and its job stand. Tom attempts — a mediator on B and no party
      // to Ivy's order — so the event's author and the attempt's diverge.
      await ready();
      const s = S.sRefusedOwed;
      const decision = D.decisions.sRefusedOwed;
      const reference = `settlement.decided:${s.id}`;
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
      expect(rows).toEqual([
        {
          type: "SettlementDecided",
          stream: `settlement:${s.id}`,
          actor_user_id: W.people.priya.id,
          payload: {
            settlementId: s.id, decisionId: decision.id, verdictId: D.verdicts.vDecideRefusedOwed.id, act: "refuse",
            reasonCode: "DECISION_SANCTIONS_CONCERN", seatId: await liveSeat(owner, W, "b", "priya", "mediator"), note: "a name close to one on the list",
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
      await expect(act("priya", S.sHeld.id, { act: "hold", reasonCode: "HOLD_ESCALATED" })).rejects.toMatchObject({
        message: "decided already",
        faults: [expect.objectContaining({ name: "MixedCurrencyError" })],
      });
    });
  });
});
