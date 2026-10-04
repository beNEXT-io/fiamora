/**
 * SPEC-0005 C3 — THE AUDIT TAB'S READ: `readAudit`, for the auditor seat on one
 * asset, composed at read time from the register, the settlements with their
 * legs, verdicts and jobs, and their evidence — nothing stored, nothing
 * written (A-1, I-5).
 *
 * The decoys, each named for what it proves (the brief's "What the Builder
 * writes first"; the order's commit 1; the addendum's numbers):
 *
 *   (a) the cap table at a block — D's register at the middle block holds the
 *       first two rows and not the third; the issuer's line is declared − Σ
 *       positions; a key no account of ours holds is listed by its key; the
 *       default block is the interpreter's cursor; above it, refused;
 *   (b) the supply check four ways — the pure rule's cases, without a
 *       database; D's four figures agreeing at the cursor whatever block the
 *       cap table shows; E's register short of its settlements by 47;
 *   (c) verdict coverage — SETTLE judged at settlement time, INVEST level 1,
 *       a settled settlement with no linked verdict an exception;
 *   (d) I-7 — a refusal whose revert job failed is an exception carrying the
 *       job's last error; the sender's revert recorded, or the job done, none;
 *   (e) evidence completeness — the steps the legs imply: a missing
 *       `receiver_claim` and a missing `mediator_affirmation` (the leg says
 *       the mediator affirmed) are exceptions; a stranger's own step is not
 *       ours to evidence;
 *   the exceptions — E's five, NEWEST FIRST by each one's own clock, which is
 *       neither the kinds' order nor the rows' (the world dates them so);
 *   (f) by seat — the auditor's alone, on this asset alone; A's read carries
 *       nothing of B's.
 *
 * COMMITTED RED (C3 commit 1): `readAudit` and `supplyCheck` are throwing
 * stubs; commits 3 and 4 build them.
 *
 * THE CURSOR IS HELD for the file at block 8,000,400 (the harness): one global
 * row, written and put back.
 *
 * This file's own namespace (rule 27): ids and key bytes `c3a5e002-…`, slugs
 * `c3-audit-…`, addresses `…@c3-audit.invalid`, chain codes `C3AUD…`, names
 * `C3 Audit …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { type Desk, DeskRefusal, readAudit, resolveDesk, supplyCheck } from "@/modules/platform";
import { type HeldCursor, holdCursor } from "@/test/interpreter-cursor";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";

const T0 = Date.parse("2026-10-04T08:00:00.000Z");
const W = mediationWorld(
  { prefix: "c3a5e002", slug: "c3-audit", domain: "c3-audit.invalid", code: "C3AUD", name: "C3 Audit" },
  T0,
);
const S = W.settlements;
const CURSOR = 8_000_400n;
const hex = (bytes: Buffer) => `0x${bytes.toString("hex")}`;
const SIX = [
  "create_settlement",
  "sender_affirmation",
  "receiver_affirmation",
  "mediator_affirmation",
  "receiver_claim",
  "sender_update_counter",
];

describe("the supply check, without a database (b) — four ways, and a missing readback never agreement", () => {
  it("agrees only when declared = chain-reported, positions = settled, and positions do not exceed declared", () => {
    expect(supplyCheck({ declared: 1000n, chainReported: 1000n, settled: 65n, inPositions: 65n })).toEqual({
      declared: 1000n, chainReported: 1000n, settled: 65n, inPositions: 65n, agree: true, disagreements: [],
    });
    expect(supplyCheck({ declared: 1000n, chainReported: 900n, settled: 65n, inPositions: 65n })).toMatchObject({
      agree: false, disagreements: ["declared-vs-chain"],
    });
    // NOT YET READ BACK: said, never dressed as agreement — the other three matching changes nothing.
    expect(supplyCheck({ declared: 1000n, chainReported: null, settled: 65n, inPositions: 65n })).toMatchObject({
      agree: false, disagreements: ["readback-missing"],
    });
    expect(supplyCheck({ declared: 500n, chainReported: 500n, settled: 47n, inPositions: 0n })).toMatchObject({
      agree: false, disagreements: ["positions-vs-settled"],
    });
    expect(supplyCheck({ declared: 1000n, chainReported: 1000n, settled: 1200n, inPositions: 1200n })).toMatchObject({
      agree: false, disagreements: ["positions-above-declared"],
    });
    // EVERY WAY AT ONCE, in one order.
    expect(supplyCheck({ declared: 1000n, chainReported: null, settled: 47n, inPositions: 1200n })).toMatchObject({
      agree: false, disagreements: ["readback-missing", "positions-vs-settled", "positions-above-declared"],
    });
  });
});

describe("the Audit tab's read — readAudit, by the auditor seat on one asset (SPEC-0005 C3)", () => {
  let owner: Pool;
  let held: HeldCursor;
  let tom: Desk;
  let martin: Desk;
  let priya: Desk;

  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W);
    held = await holdCursor({ interpreter: { block: CURSOR, at: W.at(7) } });
    tom = await resolveDesk(W.people.tom.id, W.tenants.halford.slug);
    martin = await resolveDesk(W.people.martin.id, W.tenants.halford.slug);
    priya = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
  });

  afterAll(async () => {
    try {
      await held?.release();
      const left = await sweepMediationWorld(owner, W);
      expect(left, "this file leaves nothing behind, counted by its marks").toEqual({
        tenants: 0, users: 0, chain_assets: 0, settlements: 0, investor_accounts: 0, issuer_accounts: 0, verdicts: 0, orders: 0, holdings: 0, jobs: 0,
      });
    } finally {
      await owner.end();
    }
  });

  const tomHolder = (tokens: bigint) => ({ accountKey: hex(W.keys.tom), party: { kind: "investor", name: "Tom T." }, tokens });

  it("(a) the cap table at a block — the middle block holds the first two rows and not the third; the issuer's line is declared − Σ positions", async () => {
    const atMiddle = await readAudit(tom, W.assets.d.id, W.blocks.middle);
    expect(atMiddle).toMatchObject({
      tokenised: true,
      issuer: W.entities.walkthrough.name,
      decimals: 0,
      cursor: { block: CURSOR, at: W.at(7) },
      capTable: { kind: "read", block: W.blocks.middle, basis: "chosen", holders: [tomHolder(65n)], inPositions: 65n, unissued: 935n },
    });

    // BEFORE THE FIRST ROW: no holders, the whole supply unissued.
    expect((await readAudit(tom, W.assets.d.id, W.blocks.first - 1n)) as object).toMatchObject({
      capTable: { kind: "read", block: W.blocks.first - 1n, basis: "chosen", holders: [], inPositions: 0n, unissued: 1000n },
    });
  });

  it("(a) the default block is the interpreter's cursor; a key no account of ours holds is listed by its key; above the cursor, refused", async () => {
    const atCursor = await readAudit(tom, W.assets.d.id);
    expect(atCursor).toMatchObject({
      capTable: {
        kind: "read",
        block: CURSOR,
        basis: "cursor",
        // LARGEST POSITION FIRST; the stranger by its key, never dropped; the issuer's own account never a holder.
        holders: [tomHolder(55n), { accountKey: hex(W.keys.stranger), party: { kind: "unknown" }, tokens: 10n }],
        inPositions: 65n,
        unissued: 935n,
      },
    });

    const above = await readAudit(tom, W.assets.d.id, CURSOR + 1n);
    expect(above).toMatchObject({ capTable: { kind: "refused", reason: "above-cursor", requested: CURSOR + 1n } });
  });

  it("(b) the supply check four ways at the cursor — D's agree whatever block the cap table shows; E's register is short of its settlements by 47", async () => {
    const d = { declared: 1000n, chainReported: 1000n, settled: 65n, inPositions: 65n, agree: true, disagreements: [] };
    expect(await readAudit(tom, W.assets.d.id)).toMatchObject({ supply: d });
    // THE CHECKS STAY AT THE CURSOR: before the first row the cap table holds 0, and the check still 65.
    expect(await readAudit(tom, W.assets.d.id, W.blocks.first - 1n)).toMatchObject({ supply: d });

    expect(await readAudit(tom, W.assets.e.id)).toMatchObject({
      supply: { declared: 500n, chainReported: 500n, settled: 47n, inPositions: 0n, agree: false, disagreements: ["positions-vs-settled"] },
    });
  });

  it("(c) verdict coverage — SETTLE judged at settlement time, INVEST level 1, and a settled settlement with no linked verdict uncovered", async () => {
    expect(await readAudit(tom, W.assets.d.id)).toMatchObject({
      coverage: {
        settled: 2,
        covered: 2,
        rows: [
          { settlementId: S.sD1.id, settlementRef: S.sD1.ref, tokens: 40n, kind: "settlement-time", covered: true, decision: { id: W.verdicts.vSettleD1.id, action: "SETTLE", allowed: true } },
          { settlementId: S.sD2.id, settlementRef: S.sD2.ref, tokens: 25n, kind: "level-1", covered: true, decision: { id: W.orders.oD2.verdict, action: "INVEST", allowed: true } },
        ],
      },
    });
    expect(await readAudit(tom, W.assets.e.id)).toMatchObject({
      coverage: {
        settled: 3,
        covered: 2,
        rows: [
          { settlementId: S.sE1.id, tokens: 20n, kind: "level-1", covered: true, decision: { action: "INVEST" } },
          { settlementId: S.sE2.id, tokens: 15n, kind: null, covered: false, decision: null },
          { settlementId: S.sE3.id, tokens: 12n, kind: "settlement-time", covered: true, decision: { action: "SETTLE" } },
        ],
      },
    });
  });

  it("(d) I-7 — a refusal whose revert job failed carries the job's last error; the sender's revert recorded, or the job done, is complete", async () => {
    expect(await readAudit(tom, W.assets.e.id)).toMatchObject({
      refusals: [
        { settlementId: S.sE4.id, tokens: 7n, revert: "not-completed", job: { state: "failed", attempts: 3, lastError: "no recorded mediator seat" } },
        { settlementId: S.sE5.id, tokens: 6n, revert: "completed", job: null },
        { settlementId: S.sE6.id, tokens: 5n, revert: "completed", job: { state: "done", attempts: 1, lastError: null } },
      ],
    });
    expect(await readAudit(tom, W.assets.d.id)).toMatchObject({ refusals: [] });
  });

  it("(e) evidence completeness — the steps the legs imply: a missing claim and a missing mediator row are gaps; a stranger's own step is not ours", async () => {
    const e = await readAudit(tom, W.assets.e.id);
    expect(e).toMatchObject({ evidence: { settlements: 8, expected: 28, present: 26 } });
    if (!e.tokenised) throw new Error("E is tokenised");
    const rowOf = (id: string) => e.evidence.rows.find((row) => row.settlementId === id);
    expect(rowOf(S.sE1.id)).toEqual({ settlementId: S.sE1.id, settlementRef: S.sE1.ref, expected: SIX, missing: ["receiver_claim"] });
    expect(rowOf(S.sE3.id)).toEqual({ settlementId: S.sE3.id, settlementRef: S.sE3.ref, expected: SIX, missing: ["mediator_affirmation"] });
    // THE STRANGER AFFIRMED AS RECEIVER, and no row of ours says so — rightly: only our sender's step is ours.
    expect(rowOf(S.sE7.id)).toEqual({ settlementId: S.sE7.id, settlementRef: S.sE7.ref, expected: ["sender_affirmation"], missing: [] });
    // A REFUSAL'S STEPS: the mediator's, and our sender's revert — not the affirmation it withdrew.
    expect(rowOf(S.sE5.id)).toEqual({ settlementId: S.sE5.id, settlementRef: S.sE5.ref, expected: ["mediator_affirmation", "sender_revert_affirmation"], missing: [] });
    expect(e.evidence.rows.map((row) => row.settlementId)).toEqual(
      (["sE1", "sE2", "sE3", "sE4", "sE5", "sE6", "sE7", "sE8"] as const).map((name) => S[name].id),
    );

    expect(await readAudit(tom, W.assets.d.id)).toMatchObject({ evidence: { settlements: 2, expected: 12, present: 12 } });
  });

  it("the exceptions — E's five, newest first by each one's own clock, every one open and judged at the cursor; D has none", async () => {
    const e = await readAudit(tom, W.assets.e.id);
    if (!e.tokenised) throw new Error("E is tokenised");
    expect(e.exceptions).toEqual([
      {
        kind: "supply", settlementId: null, settlementRef: null, accountKey: null, block: CURSOR, status: "open", at: W.at(7),
        detail: { kind: "supply", disagreement: "positions-vs-settled", figures: { declared: 500n, chainReported: 500n, settled: 47n, inPositions: 0n } },
      },
      {
        kind: "revert", settlementId: S.sE4.id, settlementRef: S.sE4.ref, accountKey: null, block: CURSOR, status: "open", at: S.sE4.rejectedAt,
        detail: { kind: "revert", job: { state: "failed", attempts: 3, lastError: "no recorded mediator seat" } },
      },
      {
        kind: "evidence", settlementId: S.sE3.id, settlementRef: S.sE3.ref, accountKey: null, block: CURSOR, status: "open", at: S.sE3.createdAt,
        detail: { kind: "evidence", step: "mediator_affirmation" },
      },
      {
        kind: "coverage", settlementId: S.sE2.id, settlementRef: S.sE2.ref, accountKey: null, block: CURSOR, status: "open", at: S.sE2.settledAt,
        detail: { kind: "coverage" },
      },
      {
        kind: "evidence", settlementId: S.sE1.id, settlementRef: S.sE1.ref, accountKey: null, block: CURSOR, status: "open", at: S.sE1.createdAt,
        detail: { kind: "evidence", step: "receiver_claim" },
      },
    ]);
    expect(await readAudit(tom, W.assets.d.id)).toMatchObject({ exceptions: [] });
  });

  it("(f) the auditor's seat on THIS asset alone — another role, another asset's seat, no seat, not an id: one refusal; A's read carries nothing of B's", async () => {
    // Martin issues and mediates D; Priya audits B, not D; Tom audits A, D and E, not B.
    await expect(readAudit(martin, W.assets.d.id)).rejects.toBeInstanceOf(DeskRefusal);
    await expect(readAudit(priya, W.assets.d.id)).rejects.toBeInstanceOf(DeskRefusal);
    await expect(readAudit(tom, W.assets.b.id)).rejects.toBeInstanceOf(DeskRefusal);
    await expect(readAudit(tom, "not-a-uuid")).rejects.toBeInstanceOf(DeskRefusal);

    // THE POSITIVE CONTROL: B's auditor reads B's exceptions — so their absence on A is an absence of something real.
    const b = await readAudit(priya, W.assets.b.id);
    if (!b.tokenised) throw new Error("B has a chain row");
    expect(b.exceptions.map((x) => x.settlementId)).toEqual(expect.arrayContaining([S.sB1.id, S.sB2.id, S.sB3.id]));

    const a = await readAudit(tom, W.assets.a.id);
    if (!a.tokenised) throw new Error("A has a chain row");
    // A's one exception is its own: the chain's supply never read back.
    expect(a.exceptions.map((x) => [x.kind, x.detail.kind === "supply" ? x.detail.disagreement : null])).toEqual([["supply", "readback-missing"]]);
    const seen = JSON.stringify(a, (_, value) => (typeof value === "bigint" ? value.toString() : value));
    for (const name of [...W.byAgeOnB, "sE1", "sD1"] as const) {
      expect(seen).not.toContain(S[name].id);
      expect(seen).not.toContain(S[name].ref.slice(2, 14));
    }
  });
});
