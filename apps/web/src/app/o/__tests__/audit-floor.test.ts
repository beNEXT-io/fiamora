/**
 * SPEC-0005 W3 — A-5'S FLOOR (decoy (h); R-24; the order §2, §4.10;
 * addendum 1, ruling 9): the domain state is a floor under the expected
 * evidence steps.
 *
 * `stepsExpected` derives the expected steps from the legs, and the harvest
 * that makes a step PRESENT is the same harvest that moves a leg — so a
 * settled settlement whose claim and counter never landed read *Nothing
 * missing* (W2's walk, 45 of 45). The floor adds, after the legs' derivation
 * and keeping its `ours`:
 *
 *   settled  ⇒ `receiver_claim` for a receiver of ours, `sender_update_counter`
 *              for a sender of ours;
 *   reverted ⇒ the revert affirmation of each side of ours whose status still
 *              reads affirmed or finalized with no revert recorded — the
 *              revert the chain has not shown yet.
 *
 * The expectation may run ahead of the present; the present never ahead of
 * the expectation. A step the floor alone expects and the chain has not shown
 * is MISSING, an `evidence` exception, open — and its gap line in the tab
 * says so: *⟨ref⟩ · missing ⟨step⟩ — the chain has not shown it yet*. Once
 * harvested, it is present, and nothing is said.
 *
 * THE PAIRS THAT DIVERGE (rule 20): B's sB1 — settled in the domain, its legs
 * still affirmed (R-24's own shape, in the base world) — is the floor's case;
 * a settled settlement fully harvested is the case where the floor must add
 * nothing visible; a STRANGER's settlement settled to Tom is where a floor
 * without `ours` would also expect the stranger's counter; a reverted one
 * whose side of ours never shows its revert is the second rule.
 *
 * UNDER THE GATE ONLY: the audit reads a tokenised asset, and the world's
 * on-chain ids are planted under the gate alone (R-6). Red until commit 6.
 *
 * This file's own namespace (rule 27): ids and key bytes `f100a5e5-…`, slugs
 * `w3-floor-…`, addresses `…@w3-floor.invalid`, chain codes `W3FLOOR…`,
 * names `W3 Floor …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { mediationWorld, plantMediationWorld, sweepMediationWorld } from "@/test/mediation-world";
import { type AuditView, type Desk, readAudit, resolveDesk } from "@/modules/platform";
import { truncate } from "../_components/shared";
import { AUDIT_WORDS, auditLines } from "../_components/words";

const W = mediationWorld(
  { prefix: "f100a5e5", slug: "w3-floor", domain: "w3-floor.invalid", code: "W3FLOOR", name: "W3 Floor" },
  Date.now() - 10 * 3_600_000,
);
const B = W.assets.b;
const id = (n: string) => `f100a5e5-0030-4000-8000-0000000000${n}`;
// THE DISTINGUISHING BYTE LAST: the panels truncate a reference to its first ten characters and its last
// six, so three references that differed only in the middle read as one line (W3 commit 6, declared).
const ref = (n: string) => `0x${"f100a5e5"}${"0".repeat(54)}${n}`;

/** The three settlements this file plants on B, beside the world's — each external, so none needs an order. */
const PLANTED = {
  // HARVESTED IN FULL: settled, Tom to Ivy (both ours), every step evidenced — the floor adds nothing anyone sees.
  harvested: { id: id("01"), ref: ref("f1"), state: "settled", sender: "tom", receiver: "ivy", senderStatus: "affirmed", receiverStatus: "affirmed", mediator: "affirmed" },
  // A STRANGER'S, SETTLED TO TOM: the floor expects Tom's claim — never the stranger's counter.
  strangers: { id: id("02"), ref: ref("f2"), state: "settled", sender: "stranger", receiver: "tom", senderStatus: "affirmed", receiverStatus: "affirmed", mediator: "affirmed" },
  // REVERTED, TOM'S SIDE STILL AFFIRMED AND NO REVERT RECORDED: the floor expects his revert.
  reverted: { id: id("03"), ref: ref("f3"), state: "reverted", sender: "tom", receiver: "stranger", senderStatus: "affirmed", receiverStatus: "pending", mediator: "rejected" },
} as const;
const HARVESTED_STEPS = ["sender_affirmation", "receiver_affirmation", "mediator_affirmation", "receiver_claim", "sender_update_counter"];

let owner: Pool;
let priya: Desk;

type Tokenised = Extract<AuditView, { tokenised: true }>;
/** B's audit — tokenised under the gate, by the world's on-chain ids. */
async function auditOfB(): Promise<Tokenised> {
  const view = await readAudit(priya, B.id);
  if (!view.tokenised) throw new Error("B is tokenised under the gate");
  return view;
}
/** B's evidence row for one settlement. */
const rowOf = (view: Tokenised, settlementId: string) => view.evidence.rows.find((row) => row.settlementId === settlementId);
/** The tab's Evidence completeness lines. */
const evidenceLines = (view: AuditView) => auditLines(view, new Date()).sections.find((section) => section.heading === AUDIT_WORDS.evidence)?.lines ?? [];

describe.runIf(UNDER_GATE)("W3 (h) — A-5's floor: the domain state is a floor under the expected evidence (R-24) — under the gate only", () => {
  beforeAll(async () => {
    owner = ownerPool();
    await plantMediationWorld(owner, W, { onChainIds: true });
    const at = new Date(Date.now() - 3_600_000);
    for (const s of Object.values(PLANTED)) {
      await owner.query(
        `insert into chain_settlements (id, tenant_id, origin, order_id, chain_asset_id, settlement_ref, domain_state, ingest_disposition, created_at,
                                        settled_at, rejected_at, reverted_at)
         values ($1, $2, 'external', null, $3, $4, $5, 'recorded', $6, $7, $8, $9)`,
        [
          s.id, W.tenants.halford.id, B.chainId, Buffer.from(s.ref.slice(2), "hex"), s.state, at,
          s.state === "settled" ? at : null, s.state === "reverted" ? at : null, s.state === "reverted" ? at : null,
        ],
      );
      await owner.query(
        `insert into chain_settlement_legs (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key, amount,
                                            sender_status, receiver_status, mediator_status, created_at)
         values ($1, $2, 0, $3, $4, 2, $5, $6, $7, $8)`,
        [W.tenants.halford.id, s.id, W.keys[s.sender], W.keys[s.receiver], s.senderStatus, s.receiverStatus, s.mediator, at],
      );
    }
    for (const [n, step] of HARVESTED_STEPS.entries()) {
      const hash = Buffer.from(`${PLANTED.harvested.ref.slice(2, 58)}${n}${"0".repeat(7)}`, "hex");
      await owner.query(
        `insert into chain_evidence (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at, created_at)
         values ($1, $2, $3, $4, $5, $6, 'W3 Floor', $7, $7)`,
        [W.tenants.halford.id, PLANTED.harvested.id, step, hash, (9_000_000 + n).toString(), hash, at],
      );
    }
    priya = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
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

  it("expects a settled settlement's claim and counter whatever its legs say — R-24's own case, sB1 — and names the two the chain has not shown", async () => {
    const view = await auditOfB();
    expect(rowOf(view, W.settlements.sB1.id)).toEqual({
      settlementId: W.settlements.sB1.id,
      settlementRef: W.settlements.sB1.ref,
      expected: ["create_settlement", "sender_affirmation", "receiver_affirmation", "mediator_affirmation", "receiver_claim", "sender_update_counter"],
      missing: ["sender_affirmation", "receiver_affirmation", "receiver_claim", "sender_update_counter"],
      // THE FLOOR'S OWN: missing, and expected by the domain state alone.
      ahead: ["receiver_claim", "sender_update_counter"],
    });
    // EACH IS AN `evidence` EXCEPTION, OPEN, until the harvest lands it.
    const open = view.exceptions
      .filter((x) => x.kind === "evidence" && x.settlementId === W.settlements.sB1.id && x.status === "open")
      .map((x) => (x.detail.kind === "evidence" ? x.detail.step : null));
    expect(open).toEqual(expect.arrayContaining(["receiver_claim", "sender_update_counter"]));
  });

  it("says so on the tab — the floor's gap reads that the chain has not shown it yet; a gap the legs imply reads as before", async () => {
    const lines = evidenceLines(await auditOfB());
    const sB1 = truncate(W.settlements.sB1.ref);
    expect(lines).toContain(`${sB1} · missing receiver_claim — ${AUDIT_WORDS.notShownYet}`);
    expect(lines).toContain(`${sB1} · missing sender_update_counter — ${AUDIT_WORDS.notShownYet}`);
    expect(lines).toContain(`${sB1} · missing sender_affirmation`);
    expect(lines).not.toContain(`${sB1} · missing sender_affirmation — ${AUDIT_WORDS.notShownYet}`);
  });

  it("counts a floor step as present once harvested — expected, present, and nothing said", async () => {
    const view = await auditOfB();
    expect(rowOf(view, PLANTED.harvested.id)).toEqual({
      settlementId: PLANTED.harvested.id,
      settlementRef: PLANTED.harvested.ref,
      expected: HARVESTED_STEPS,
      missing: [],
    });
    expect(evidenceLines(view).join("\n")).not.toContain(truncate(PLANTED.harvested.ref));
  });

  it("keeps `ours` — a stranger's settlement settled to Tom expects Tom's claim and never the stranger's counter", async () => {
    expect(rowOf(await auditOfB(), PLANTED.strangers.id)).toEqual({
      settlementId: PLANTED.strangers.id,
      settlementRef: PLANTED.strangers.ref,
      expected: ["receiver_affirmation", "mediator_affirmation", "receiver_claim"],
      missing: ["receiver_affirmation", "mediator_affirmation", "receiver_claim"],
      ahead: ["receiver_claim"],
    });
  });

  it("expects a reverted settlement's revert on each side of ours still affirmed with no revert recorded", async () => {
    expect(rowOf(await auditOfB(), PLANTED.reverted.id)).toEqual({
      settlementId: PLANTED.reverted.id,
      settlementRef: PLANTED.reverted.ref,
      expected: ["sender_affirmation", "mediator_affirmation", "sender_revert_affirmation"],
      missing: ["sender_affirmation", "mediator_affirmation", "sender_revert_affirmation"],
      ahead: ["sender_revert_affirmation"],
    });
  });
});
