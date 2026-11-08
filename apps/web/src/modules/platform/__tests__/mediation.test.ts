/**
 * SPEC-0005 C2 — THE MEDIATE TAB'S READS: the queue (charter M-1) and the case
 * file (M-2), as `platform` composes them through `chain`'s seam and
 * `compliance`'s verdicts, under the asset's own tenant.
 *
 * The decoys, each named for what it proves (the brief's "What the Builder
 * writes first"; decoy (a), the R-10 invariant, was withdrawn by the founder's
 * ruling of 3 Oct — R-10 goes to the chain PR after C2):
 *
 *   (d) a mediator of asset X sees no row of asset Y — the seat scopes the
 *       queue: B's oldest row is older than A's only one, so a read scoped by
 *       tenant rather than by asset would put it first on A's queue;
 *   (e) the queue is ordered by age, nothing hidden — every state, both
 *       kinds, oldest first, the heap's order and the ids' order both planted
 *       to lose;
 *   (c) the case file composes the M-2 fields for one settlement — both
 *       verdicts with their codes and ruleset versions, the drift between them,
 *       the legs and their three affirmations, the evidence (the latest row per
 *       step, the correction counted) — and, for a settlement raised by others,
 *       the chain's answer kept apart from ours;
 *   (g) R-11 (SPEC-0005 C3) — a case's DECISION, the verdict the mediator
 *       signed or will sign against, told apart from its SETTLEMENT-TIME
 *       verdict: born under the order's INVEST, a case has the first and not
 *       the second, so no drift is assessed; judged under SETTLE, both.
 *
 * The M-1 fields are pinned here row by row; the tab that renders them, and
 * decoy (b) — the queue for the mediator, the ghost for anyone else — is
 * `app/o/__tests__/mediate-tab.test.tsx`.
 *
 * THE PAIRS THAT DIVERGE (rule 20): Tom has a display name and Ivy none, so a
 * party's name and its fallback to the address are both proven; sB3's refusal
 * is recorded under its reference and NOT linked, so a read of the linked
 * verdict alone would call it "awaiting" — it must say refused; sB1's
 * settlement-time verdict names a ruleset other than its order's, so the drift
 * line has something to say.
 *
 * COMMITTED RED (C2 commit 1): `listMediationQueue`, `readCaseFile`,
 * `raisedClock` and `oldestFirst` are throwing stubs; commits 2 and 3 build
 * them and edit nothing here.
 *
 * This file's own namespace (rule 27): ids and key bytes `c2a5e001-…`, slugs
 * `c2-med-platform-…`, addresses `…@c2-med-platform.invalid`, chain codes
 * `C2MEDP…`, names `C2 Med …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import {
  type Desk,
  DeskRefusal,
  listMediationQueue,
  oldestFirst,
  raisedClock,
  readCaseFile,
  resolveDesk,
} from "@/modules/platform";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const T0 = Date.parse("2026-10-03T08:00:00.000Z");
const W = mediationWorld(
  { prefix: "c2a5e001", slug: "c2-med-platform", domain: "c2-med-platform.invalid", code: "C2MEDP", name: "C2 Med" },
  T0,
);
const S = W.settlements;

describe("the queue's clock and order, without a database (M-1)", () => {
  it("raisedClock — the chain's block time when the harvest carries one, else our own record's, and it says which", () => {
    // AN EXTERNAL SETTLEMENT IS RAISED ON CHAIN BEFORE WE RECORD IT: the two clocks disagree, and the chain's wins.
    const chain = W.at(1);
    const ours = W.at(3);
    expect(raisedClock(chain, ours)).toEqual({ at: chain, clock: "chain" });
    expect(raisedClock(null, ours)).toEqual({ at: ours, clock: "ours" });
  });

  it("oldestFirst — by the clock each row shows, then by id; the input's order and the ids' order both lose, and nothing is dropped (e)", () => {
    const rows = [
      { settlementId: "c", raisedAt: W.at(3) },
      { settlementId: "a", raisedAt: W.at(2) },
      { settlementId: "b", raisedAt: W.at(1) },
      { settlementId: "d", raisedAt: W.at(2) },
    ];
    const sorted = oldestFirst(rows);
    expect(sorted.map((row) => row.settlementId)).toEqual(["b", "a", "d", "c"]);
    // A pure function: the caller's list is left as it was.
    expect(rows.map((row) => row.settlementId)).toEqual(["c", "a", "b", "d"]);
  });
});

describe("the Mediate tab's reads — the queue by seat (M-1) and the case file (M-2)", () => {
  let owner: Pool;
  let martin: Desk;
  let priya: Desk;
  let priyaAtAbc: Desk;
  let tom: Desk;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    martin = await resolveDesk(W.people.martin.id, W.tenants.halford.slug);
    priya = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
    priyaAtAbc = await resolveDesk(W.people.priya.id, W.tenants.abc.slug);
    tom = await resolveDesk(W.people.tom.id, W.tenants.halford.slug);
  });

  afterAll(async () => {
    try {
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  it("(d) a mediator of asset X sees no row of asset Y — the seat scopes the queue, and a seat that is not the mediator's opens none", async () => {
    // THE DECOY IS PLANTED TO WIN: B's oldest row predates A's only one.
    expect(S.sB2.createdAt.getTime()).toBeLessThan(S.sA1.createdAt.getTime());

    const a = (await listMediationQueue(martin, W.assets.a.id, null)).rows;
    expect(a.map((row) => row.settlementId)).toEqual([S.sA1.id]);

    // Martin is B's issuer, not its mediator — no reader of the settlements (desk chore 8c, ruling 6.2).
    await expect(listMediationQueue(martin, W.assets.b.id, null)).rejects.toBeInstanceOf(DeskRefusal);
    // DESK CHORE 8c (§0.1; ruling 6.1): TOM AUDITS A, and the auditor seat reads A's queue — A's own rows, nothing of B's;
    // his seat on A opens nothing on B.
    expect((await listMediationQueue(tom, W.assets.a.id, null)).rows.map((row) => row.settlementId)).toEqual([S.sA1.id]);
    await expect(listMediationQueue(tom, W.assets.b.id, null)).rejects.toBeInstanceOf(DeskRefusal);

    // Priya mediates B at Halford and C at ABC: each queue is its own asset's.
    const b = (await listMediationQueue(priya, W.assets.b.id, null)).rows;
    expect(b.map((row) => row.settlementId)).not.toContain(S.sA1.id);
    expect(b.map((row) => row.settlementId)).not.toContain(S.sC1.id);
    const c = (await listMediationQueue(priyaAtAbc, W.assets.c.id, null)).rows;
    expect(c.map((row) => row.settlementId)).toEqual([S.sC1.id]);
    // Under ABC's desk, B is another operator's asset: no seat there, refused.
    await expect(listMediationQueue(priyaAtAbc, W.assets.b.id, null)).rejects.toBeInstanceOf(DeskRefusal);
  });

  it("(e) the queue is ordered by age, nothing hidden — every state and both kinds, oldest first", async () => {
    // THE DECOYS: neither the insertion order nor the ids' order is the age order.
    const byAge = W.byAgeOnB.map((name) => S[name].id);
    const inserted = W.insertOrder.filter((name) => S[name].asset === "b").map((name) => S[name].id);
    const byId = [...byAge].sort();
    expect(inserted).not.toEqual(byAge);
    expect(byId).not.toEqual(byAge);

    const b = (await listMediationQueue(priya, W.assets.b.id, null)).rows;
    expect(b.map((row) => row.settlementId)).toEqual(byAge);
    expect(new Set(b.map((row) => row.state))).toEqual(new Set(["pending", "settled", "rejected", "reverted"]));
    expect(new Set(b.map((row) => row.kind))).toEqual(new Set(["issuance", "external"]));
  });

  it("M-1, row by row — the kind, the parties as the platform knows them, the amount, the verdict that decides, the clock, held by nobody", async () => {
    const [a] = (await listMediationQueue(martin, W.assets.a.id, null)).rows;
    expect(a).toEqual({
      settlementId: S.sA1.id,
      kind: "issuance",
      state: "pending",
      parties: {
        from: { kind: "entity", name: W.entities.walkthrough.name },
        to: { kind: "investor", name: "Tom T." },
      },
      moreLegs: 0,
      tokens: 100n,
      consideration: { amountMinor: 15_000n, currency: "GBP" },
      // R-10's SHAPE: both parties affirmed, nothing judged at settlement time.
      verdict: null,
      raisedAt: S.sA1.createdAt,
      clock: "ours",
      // W1 (commit 6, declared): a case born before W1 has no referral row, and nobody has it.
      referral: null,
      // R2a: no referral row, so no record of what held.
      record: null,
      holder: { kind: "not-held" },
      // ADDENDUM 3 (#8, declared): no viewer named, so no row is a party's.
      party: false,
    });

    const b = new Map(((await listMediationQueue(priya, W.assets.b.id, null)).rows).map((row) => [row.settlementId, row]));
    // IVY HAS NO DISPLAY NAME: her address stands in for it.
    expect(b.get(S.sB1.id)).toMatchObject({
      kind: "issuance",
      state: "settled",
      parties: { from: { kind: "entity", name: W.entities.riverside.name }, to: { kind: "investor", name: W.people.ivy.email } },
      tokens: 40n,
      consideration: { amountMinor: 10_000n, currency: "GBP" },
      verdict: { id: W.verdicts.vSettleB1.id, action: "SETTLE", allowed: true, reasons: [], rulesetVersion: W.rulesets.settlement },
    });
    expect(b.get(S.sB2.id)).toMatchObject({
      kind: "external",
      state: "rejected",
      parties: { from: { kind: "investor", name: "Tom T." }, to: { kind: "unknown" } },
      tokens: 25n,
      consideration: null,
      verdict: { id: W.verdicts.vRefuseB2.id, action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null },
    });
    // RECORDED UNDER ITS REFERENCE, NOT YET LINKED: still the refusal, never "awaiting".
    expect(b.get(S.sB3.id)).toMatchObject({
      kind: "external",
      state: "pending",
      tokens: 7n,
      verdict: { id: W.verdicts.vRefuseB3.id, action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"] },
    });
    // NOT YET INGESTED: no legs, so no parties and no amount — said, not invented.
    expect(b.get(S.sB4.id)).toMatchObject({ kind: "external", state: "pending", parties: null, tokens: null, verdict: null });
    for (const row of b.values()) expect(row.holder).toEqual({ kind: "not-held" });
  });

  it("(c) the case file composes M-2 for one settlement — both verdicts, the drift, the legs and their affirmations, the evidence", async () => {
    const settled = await readCaseFile(priya, W.assets.b.id, S.sB1.id, null);
    expect(settled).toEqual({
      settlementId: S.sB1.id,
      kind: "issuance",
      state: "settled",
      settlementRef: S.sB1.ref,
      raisedAt: S.sB1.createdAt,
      clock: "ours",
      chainStatus: null,
      order: { tokens: 40n, consideration: { amountMinor: 10_000n, currency: "GBP" }, investor: W.people.ivy.email, placedAt: W.orders.oB1.createdAt },
      orderVerdict: {
        id: W.orders.oB1.verdict, action: "INVEST", allowed: true, reasons: [], rulesetVersion: W.rulesets.order, recordedAt: W.orders.oB1.createdAt,
      },
      settlementVerdict: {
        id: W.verdicts.vSettleB1.id, action: "SETTLE", allowed: true, reasons: [], rulesetVersion: W.rulesets.settlement, recordedAt: W.verdicts.vSettleB1.createdAt,
      },
      // THE DECISION (C3, R-11) — the verdict the mediator signed against; here the settlement-time one.
      decision: {
        id: W.verdicts.vSettleB1.id, action: "SETTLE", allowed: true, reasons: [], rulesetVersion: W.rulesets.settlement, recordedAt: W.verdicts.vSettleB1.createdAt,
      },
      // THE PAIR THAT DIVERGES: the same reasons under another ruleset.
      drift: { reasons: false, ruleset: true },
      legs: [
        {
          legId: 0, tokens: 40n,
          from: { kind: "entity", name: W.entities.riverside.name },
          to: { kind: "investor", name: W.people.ivy.email },
          senderStatus: "affirmed", receiverStatus: "affirmed", mediatorStatus: "affirmed",
        },
      ],
      evidence: [
        expect.objectContaining({ step: "create_settlement", blockNumber: 7_000_010n, superseded: 1, firstObservedAt: W.at(3), observedAt: W.at(3.1) }),
        expect.objectContaining({ step: "mediator_affirmation", blockNumber: 7_000_011n, superseded: 0 }),
      ],
      chainAnswer: null,
      // W1 (commit 6, declared): accepted before W1, so no referral; no hold, no
      // person's decision; and no viewer was named, so no act is offered.
      referral: { kind: "before-w1" },
      holds: [],
      personDecision: null,
      act: null,
      // ADDENDUM 3 (declared): no viewer, so no party (#8); no decision, so nothing completed (#3).
      party: false,
      completion: null,
      // W2 (commit 7, declared): no exception on sB1, and no provisional reading — it is no referred case.
      exceptions: [],
      provisional: null,
      recordedRunBinds: false,
    });

    // RAISED BY OTHERS: one verdict, no order, and the chain's answer beside ours.
    const rejected = await readCaseFile(priya, W.assets.b.id, S.sB2.id, null);
    expect(rejected).toMatchObject({
      kind: "external",
      state: "rejected",
      order: null,
      orderVerdict: null,
      settlementVerdict: { action: "REFUSE_SETTLEMENT", allowed: false, reasons: ["UNKNOWN_COUNTERPARTY"], rulesetVersion: null },
      drift: null,
      legs: [
        {
          legId: 0, tokens: 25n,
          from: { kind: "investor", name: "Tom T." },
          to: { kind: "unknown" },
          senderStatus: "affirmed", receiverStatus: "pending", mediatorStatus: "rejected",
        },
      ],
      evidence: [expect.objectContaining({ step: "mediator_affirmation", blockNumber: 7_000_020n })],
      chainAnswer: {
        verdictAllowed: false,
        rejectedAt: S.sB2.rejectedAt,
        reject: expect.objectContaining({ blockNumber: 7_000_020n, superseded: 0 }),
      },
    });

    // OURS RECORDED, THE CHAIN'S NOT YET: the refusal stands under its reference, nothing on chain.
    const recorded = await readCaseFile(priya, W.assets.b.id, S.sB3.id, null);
    expect(recorded).toMatchObject({
      settlementVerdict: { id: W.verdicts.vRefuseB3.id, allowed: false },
      chainAnswer: { verdictAllowed: false, rejectedAt: null, reject: null },
      evidence: [],
    });

    // R-10'S CASE, AS IT STANDS: both parties affirmed, no settlement-time verdict, so no drift to assess.
    const pending = await readCaseFile(martin, W.assets.a.id, S.sA1.id, null);
    expect(pending).toMatchObject({
      kind: "issuance",
      state: "pending",
      settlementVerdict: null,
      drift: null,
      legs: [expect.objectContaining({ senderStatus: "affirmed", receiverStatus: "affirmed", mediatorStatus: "pending" })],
    });
    expect(pending?.evidence.map((row) => row.step)).toEqual(["create_settlement", "sender_affirmation", "receiver_affirmation"]);
  });

  it("(g) R-11 — the decision is told apart from the settlement-time verdict: born under INVEST, a case has its decision and no settlement-time verdict, so no drift; under SETTLE, both", async () => {
    // BORN CARRYING THE ORDER'S OWN VERDICT (chain chore 1): that verdict is the decision, and nothing judged it at settlement time.
    const invest = await readCaseFile(martin, W.assets.e.id, S.sE8.id, null);
    expect(invest).toMatchObject({
      kind: "issuance",
      state: "pending",
      orderVerdict: { id: W.orders.oE8.verdict, action: "INVEST", allowed: true },
      decision: { id: W.orders.oE8.verdict, action: "INVEST", allowed: true, rulesetVersion: W.rulesets.order },
      settlementVerdict: null,
      drift: null,
    });
    // JUDGED AT SETTLEMENT TIME: the decision IS the settlement-time verdict, and the drift is assessed against it.
    const settle = await readCaseFile(martin, W.assets.e.id, S.sE3.id, null);
    expect(settle).toMatchObject({
      decision: { id: W.verdicts.vSettleE3.id, action: "SETTLE", allowed: true },
      settlementVerdict: { id: W.verdicts.vSettleE3.id, action: "SETTLE", allowed: true },
      drift: { reasons: false, ruleset: true },
    });
    // THE QUEUE'S VERDICT IS THE DECISION, so its grounds can say which judgment it was.
    const queue = new Map(((await listMediationQueue(martin, W.assets.e.id, null)).rows).map((row) => [row.settlementId, row]));
    expect(queue.get(S.sE8.id)?.verdict).toMatchObject({ id: W.orders.oE8.verdict, action: "INVEST", allowed: true });
    expect(queue.get(S.sE3.id)?.verdict).toMatchObject({ id: W.verdicts.vSettleE3.id, action: "SETTLE", allowed: true });
  });

  it("(c) a case is opened only on its own asset, by its mediator — another asset's settlement, another operator's and an id that is not one open nothing", async () => {
    expect(await readCaseFile(priya, W.assets.b.id, S.sA1.id, null)).toBeNull();
    expect(await readCaseFile(martin, W.assets.a.id, S.sB1.id, null)).toBeNull();
    expect(await readCaseFile(martin, W.assets.a.id, "not-a-uuid", null)).toBeNull();
    expect(await readCaseFile(priyaAtAbc, W.assets.c.id, S.sB1.id, null)).toBeNull();
    await expect(readCaseFile(martin, W.assets.b.id, S.sB1.id, null)).rejects.toBeInstanceOf(DeskRefusal);
  });
});
