/**
 * SPEC-0005 R2b, STOP 1 — THE AGENT'S PATH THROUGH THE GATES: `decideAsAgent`.
 *
 * The one agent that exists, *rules-mirror v1*, decides a referred case on an asset whose dial is at level 3 through
 * `decide`'s own gates, with three differences and no fourth (the order, stop 1): *seated* is the dial; the actor is
 * nobody; a case a person has touched is a person's. Then as a person's decision: the rules' second run, the act the
 * run's letter, the verdict under the decision's own reference with the agent as its author, the hand and the row in
 * one transaction, the event, the `mediate` raise, a refusal's money.
 *
 * THE AGENT'S TWO INVARIANTS, a test each: a run that refuses never yields an affirm; a case any hand is on is left —
 * a hold live or lapsed, a decision — and left before the second run, so the agent never judges a person's case for
 * them; and a hold laid after its first look is caught under the settlement's lock, in the deciding transaction.
 *
 * THE ISSUER'S FLOOR IS A PERSON'S (addendum 3, A): a case the offering's requirement referred — alone, or beside a
 * condition — is left at level 3 too, before the second run; the same case referred by a condition alone is the
 * agent's. And the agent's refusal whose money is still owed is completed by a mediator, once (addendum 3, C — R5).
 *
 * Read from the rows the act wrote — decisions, hands, verdicts, the outbox, the events, the order — never from what
 * `decideAsAgent` says it did.
 *
 * UNDER THE GATE ONLY, AND NEVER OVER A LIVE GATEWAY: the act raises real `mediate` jobs (decide.test.ts's rule).
 *
 * COMMITTED RED (R2b, commit 1): every test here ran against a throwing stub first.
 *
 * This file's own namespace (rule 27): ids and key bytes `a9e17b01-…`, slugs `r2b-agent-…`, addresses
 * `…@r2b-agent.invalid`, chain codes `R2BAGT…`, names `R2b Agent …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { UNDER_GATE } from "@/test/gate";
import { HEARTBEAT_SQL, heartbeatRefusal } from "@/test/interpreter-cursor";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";
import { AGENT_NAME, DECIDE_REFUSALS, completeDecided, decide, decideAsAgent, listMediationQueue, readCaseFile, resolveDesk } from "../index";

const W = mediationWorld(
  { prefix: "a9e17b01", slug: "r2b-agent", domain: "r2b-agent.invalid", code: "R2BAGT", name: "R2b Agent" },
  Date.now() - 10 * 3_600_000,
);
const D = W.desk;
const S = D.settlements;
const B = W.assets.b.id;
const H = W.tenants.halford.id;

let owner: Pool;
let prepared: Promise<void> | undefined;
const ready = () => (prepared ??= prepare());

async function prepare(): Promise<void> {
  const [beat] = (await owner.query<{ instance: string; age: number }>(HEARTBEAT_SQL)).rows;
  const { rows } = await owner.query<{ name: string }>("select current_database() as name");
  const refused = heartbeatRefusal({
    subject: "R2b's agent tests",
    database: rows[0]!.name,
    heartbeatAgeSeconds: beat?.age ?? null,
    instance: beat?.instance ?? null,
  });
  if (refused) throw new Error(`${refused} — and the agent raises mediate jobs it would claim`);
  await plantMediationWorld(owner, W);
  await plantDeskWorld(owner, W);
  // B AT LEVEL 2 FIRST — the dial's decoy: the same cases, conditions deciding and no agent.
  await plantPolicy(2, "grounds");
}

/** One version of B's policy, as the policy page records one (the owner writes it here; the page's act is R2a's, tested there). */
async function plantPolicy(version: number, referral: "grounds" | "agent"): Promise<void> {
  await owner.query(
    `insert into asset_policies (tenant_id, asset_id, version, duties, referral, referral_grounds, author_user_id, reason)
     values ($1, $2, $3, 'permit', $4, array['first-time'], $5, $6)`,
    [H, B, version, referral, W.people.martin.id, `R2b agent test — level ${referral === "agent" ? 3 : 2}`],
  );
}

/**
 * B TURNED TO LEVEL 3 — once, whichever test asks first — and the cases the agent is to meet REFERRED UNDER IT: their
 * rows re-pointed at v3, above the threshold, as an order referred while B was at level 3 records (the review's D2: the
 * agent decides only what level 3 referred). `sLapseAfterHold` keeps its row from before R2a — v1, *the offering
 * decides* — the decoy of a case the dial's turning does not make the agent's.
 */
const AT_LEVEL_3 = ["sReferred", "sLapsed", "sHeld", "sHoldExpired", "sRefuseTarget", "sDeadAttempt"] as const;
let turned: Promise<void> | undefined;
const level3 = async () => {
  await ready();
  return (turned ??= (async () => {
    await plantPolicy(3, "agent");
    await owner.query(
      `update referrals r set policy_asset_id = $1, policy_version = 3, grounds = array['threshold']
         from chain_settlements s where s.order_id = r.order_id and s.id = any($2::uuid[])`,
      [B, AT_LEVEL_3.map((key) => S[key].id)],
    );
  })());
};

const agent = (settlementId: string, extra: { dryRun?: boolean; agent?: string } = {}) =>
  decideAsAgent(H, B, settlementId, { agent: AGENT_NAME, ...extra });

/** Each act the tests read twice, made once. */
let affirmedOnce: ReturnType<typeof agent> | undefined;
const affirmed = async () => {
  await level3();
  return (affirmedOnce ??= agent(S.sReferred.id));
};
let refusedOnce: ReturnType<typeof agent> | undefined;
const refused = async () => {
  await level3();
  return (refusedOnce ??= agent(S.sLapsed.id));
};

/** Everything the agent could write about one settlement — what "nothing written" compares. */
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

const refusal = (key: keyof typeof DECIDE_REFUSALS, message?: string | RegExp) => ({
  name: "DecideRefusal",
  key,
  message: message ?? DECIDE_REFUSALS[key],
});

/** "held by Priya P. until 2026-11-13 09:00 UTC" — who has it, and until when, as the refusal names it. */
const HELD_BY_PRIYA = /^a person has it \(held by Priya P\. until \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC\)$/;

describe.runIf(UNDER_GATE)("decideAsAgent — the agent's path through the gates (SPEC-0005 R2b, stop 1) — under the gate only, never over a live gateway", () => {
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

  it("THE DIAL: at level 2 no agent decides — not-at-agent, nothing written; the same case is the agent's at level 3 (below)", async () => {
    await ready();
    expect(turned, "this runs before B is turned to level 3").toBeUndefined();
    const before = await footprint(S.sReferred.id);
    await expect(agent(S.sReferred.id)).rejects.toMatchObject(refusal("not-at-agent"));
    // AND THE DRY RUN MEETS THE SAME GATE.
    await expect(agent(S.sReferred.id, { dryRun: true })).rejects.toMatchObject(refusal("not-at-agent"));
    expect(await footprint(S.sReferred.id)).toEqual(before);
  });

  it("AFFIRM — a referred case the second run allows: the run's letter; the agent's row, hand and verdict; its event; ONE mediate job", async () => {
    const result = await affirmed();
    const s = S.sReferred.id;
    expect(result).toMatchObject({ act: "affirm", dryRun: false, owed: { raise: false, money: false }, faults: [] });
    expect(result.verdictId && result.decisionId && result.settlementVerdictId && result.mediateJobId).toBeTruthy();

    // THE ROW: the agent by name, no seat, no person; the run's code; the verdict's letter carried.
    const { rows: decided } = await owner.query(
      `select id, author_kind, agent, seat_id, user_id, act, reason_code, note, verdict_id, verdict_allowed from decisions where settlement_id = $1`,
      [s],
    );
    expect(decided).toEqual([
      {
        id: result.decisionId, author_kind: "agent", agent: AGENT_NAME, seat_id: null, user_id: null, act: "affirm",
        reason_code: "DECISION_RULES_ALLOWED", note: null, verdict_id: result.verdictId, verdict_allowed: true,
      },
    ]);
    // THE HAND: the agent's, naming the decision's verdict.
    const { rows: hands } = await owner.query(
      `select kind, verdict_id, until, seat_id, user_id, agent from chain_mediation_hands where settlement_id = $1 order by laid_at, id`,
      [s],
    );
    expect(hands).toEqual([{ kind: "decision", verdict_id: result.verdictId, until: null, seat_id: null, user_id: null, agent: AGENT_NAME }]);
    // THE VERDICTS: the second run under its reference, allowed; the decision's under its own, the agent its author.
    const { rows: verdicts } = await owner.query<{ id: string; action: string; allowed: boolean; reasons: string[]; reference: string; context: Record<string, unknown> }>(
      `select id, action, allowed, reasons, reference, context from verdicts where reference = 'settlement.judged:' || $1::text or reference like 'settlement.decided:' || $1::text || '%' order by created_at, id`,
      [s],
    );
    expect(verdicts.map((v) => [v.action, v.allowed, v.reasons, v.reference])).toEqual([
      ["SETTLE", true, [], `settlement.judged:${s}`],
      ["DECIDE_SETTLEMENT", true, ["DECISION_RULES_ALLOWED"], `settlement.decided:${s}:${result.decisionId}`],
    ]);
    expect(verdicts[0]!.id).toBe(result.settlementVerdictId);
    expect(verdicts[1]!.id).toBe(result.verdictId);
    expect(verdicts[1]!.context).toMatchObject({ settlementId: s, decisionId: result.decisionId, author: { kind: "agent", agent: AGENT_NAME } });
    // WHAT AUTHORISED IT (the review's R4): the run it mirrors, the version that put the case at level 3, the run's codes.
    expect(verdicts[1]!.context).toMatchObject({ settlementVerdictId: result.settlementVerdictId, policyVersion: 3, codes: [] });
    // ONE MEDIATE JOB, approved, under `<settlement>:<verdict>` — the same raise as a person's.
    const { rows: jobs } = await owner.query<{ id: string; kind: string; domain_ref: string; params: Record<string, unknown> }>(
      `select id, kind, domain_ref, params from chain_jobs where settlement_id = $1`,
      [s],
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ id: result.mediateJobId, kind: "mediate", domain_ref: `${s}:${result.verdictId}`, params: { outcome: "approved" } });
    // THE EVENT, in no person's name: the agent is its author.
    const { rows: events } = await owner.query<{ actor_user_id: string | null; payload: Record<string, unknown> }>(
      `select actor_user_id, payload from events where stream = $1 and type = 'SettlementDecided'`,
      [`settlement:${s}`],
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.actor_user_id).toBeNull();
    expect(events[0]!.payload).toMatchObject({ decisionId: result.decisionId, act: "affirm", reasonCode: "DECISION_RULES_ALLOWED", author: { kind: "agent", agent: AGENT_NAME } });
  });

  it("REFUSE — a referred case the second run refuses: the run's letter, its codes in the note, the money returned", async () => {
    const result = await refused();
    const s = S.sLapsed.id;
    expect(result).toMatchObject({ act: "refuse", dryRun: false });
    expect(result.codes.length, "the run that refused says why").toBeGreaterThan(0);
    const { rows: decided } = await owner.query(`select author_kind, agent, act, reason_code, note, verdict_allowed from decisions where settlement_id = $1`, [s]);
    expect(decided).toEqual([
      { author_kind: "agent", agent: AGENT_NAME, act: "refuse", reason_code: "DECISION_RULES_REFUSED", note: result.codes.join(", "), verdict_allowed: false },
    ]);
    const { rows: jobs } = await owner.query<{ params: Record<string, unknown> }>(`select params from chain_jobs where settlement_id = $1`, [s]);
    expect(jobs.map((j) => j.params.outcome)).toEqual(["rejected"]);
    const { rows: order } = await owner.query<{ status: string }>(`select status from orders where id = $1`, [D.orders.oLapsed.id]);
    expect(order[0]!.status, "a refusal's money returned, as a person's").toBe("returned");
    expect(result.owed).toEqual({ raise: false, money: false });
  });

  it("INVARIANT ONE — a run that refuses never yields an affirm: the act is the run's letter, and an affirm planted against the refusing verdict is no row", async () => {
    const result = await refused();
    const { rows: settle } = await owner.query<{ allowed: boolean }>(`select allowed from verdicts where id = $1`, [result.settlementVerdictId]);
    expect(settle[0]!.allowed, "the second run refused").toBe(false);
    expect(result.act).toBe("refuse");
    // AND W1'S SCHEMA HOLDS FOR AN AGENT'S ROW TOO, whoever writes: an agent's affirm against its own refusing verdict,
    // inside a transaction that always rolls back (rule 10) — refused by the CHECK claiming the letter, and by the key
    // claiming the other. (W1's binding of a decision to its verdict, re-proved for the agent's kind; no constraint ties a
    // decision to the settlement-time run — the act's letter above is that guard, and its mutation is the proof.)
    const client = await owner.connect();
    try {
      for (const [claimed, constraint] of [[false, /decisions_act_matches_verdict/], [true, /decisions_tenant_verdict_fk/]] as const) {
        await client.query("begin");
        try {
          await expect(
            client.query(
              `insert into decisions (tenant_id, settlement_id, verdict_id, verdict_allowed, author_kind, agent, act, reason_code)
               values ($1, $2, $3, $4, 'agent', $5, 'affirm', 'DECISION_RULES_ALLOWED')`,
              [H, S.sDeadAttempt.id, result.verdictId, claimed, AGENT_NAME],
            ),
          ).rejects.toThrow(constraint);
        } finally {
          await client.query("rollback");
        }
      }
    } finally {
      client.release();
    }
    expect((await footprint(S.sDeadAttempt.id)).decisions, "the rollback held — rule 10").toBe(0);
  });

  it("THE AGENT'S REFUSAL WITH ITS MONEY STILL OWED is completed by a mediator's *complete the decision* — the money returned once (addendum 3, C — the review's R5)", async () => {
    await refused();
    const s = S.sLapsed.id;
    const order = D.orders.oLapsed.id;
    const postings = async () =>
      (await owner.query<{ n: number }>(`select count(*)::int as n from ledger_entries where tenant_id = $1 and reference like $2`, [H, `order.refused:${order}#%`])).rows[0]!.n;
    const returnedEvents = async () =>
      (await owner.query<{ n: number }>(`select count(*)::int as n from events where stream = $1 and type = 'OrderReturned'`, [`order:${order}`])).rows[0]!.n;
    const status = async () => (await owner.query<{ status: string }>(`select status from orders where id = $1`, [order])).rows[0]!.status;
    expect(await postings(), "the agent's refusal returned the money, its two legs").toBe(2);
    // THE MONEY OWED AGAIN — staged as the owner, as decide.test stages a person's: the reversal gone, the order put back.
    await owner.query(`delete from ledger_entries where tenant_id = $1 and reference like $2`, [H, `order.refused:${order}#%`]);
    await owner.query(`update orders set status = 'accepted' where id = $1`, [order]);
    const priya = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
    const complete = () => completeDecided(priya, B, s, { actorUserId: W.people.priya.id });
    expect(await complete()).toMatchObject({ completed: { raise: false, money: true }, owed: { raise: false, money: false }, why: null, faults: [] });
    expect(await postings(), "returned — one posting, its two legs").toBe(2);
    expect(await status()).toBe("returned");
    // A SECOND PRESS: nothing owed — nothing posted twice, and the return's event still once.
    expect(await complete()).toMatchObject({ completed: { raise: false, money: false }, owed: { raise: false, money: false } });
    expect(await postings(), "still one posting").toBe(2);
    expect(await returnedEvents(), "the return's event, once").toBe(1);
  });

  it("INVARIANT TWO — a case any hand is on is left: a hold live, a hold lapsed — touched, naming who and until; NOTHING written, not even the second run", async () => {
    await level3();
    for (const key of ["sHeld", "sHoldExpired"] as const) {
      const before = await footprint(S[key].id);
      await expect(agent(S[key].id), key).rejects.toMatchObject(refusal("touched", HELD_BY_PRIYA));
      // THE DRY RUN LEAVES IT TOO — the same gates.
      await expect(agent(S[key].id, { dryRun: true }), `${key} · dry run`).rejects.toMatchObject(refusal("touched", HELD_BY_PRIYA));
      // NO SETTLEMENT-TIME VERDICT: a run the agent made would stand as the person's second run (the reading, gap 3).
      expect(await footprint(S[key].id), key).toEqual(before);
    }
    // A DECISION'S HAND: the case is decided, said in its more exact word.
    const before = await footprint(S.sAffirmed.id);
    await expect(agent(S.sAffirmed.id)).rejects.toMatchObject(refusal("decided"));
    expect(await footprint(S.sAffirmed.id)).toEqual(before);
  });

  it("A HOLD LAID AFTER THE AGENT'S FIRST LOOK is caught under the settlement's lock, in the deciding transaction: touched — no hand, no row, no job of the agent's", async () => {
    await level3();
    const s = S.sRefuseTarget.id;
    const seat = await liveSeat(owner, W, "b", "priya", "mediator");
    const before = await footprint(s);
    // A PERSON'S HOLD, LAID UNDER THE LOCK AND NOT YET COMMITTED: the agent's first look cannot see it.
    const client = await owner.connect();
    let outcome: unknown;
    try {
      await client.query("begin");
      await client.query(`select pg_advisory_xact_lock(hashtextextended($1::uuid::text, 0))`, [s]);
      await client.query(
        `insert into chain_mediation_hands (tenant_id, settlement_id, kind, until, seat_id, user_id) values ($1, $2, 'hold', now() + interval '1 hour', $3, $4)`,
        [H, s, seat, W.people.priya.id],
      );
      const pending = agent(s).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      );
      // THE AGENT REACHES ITS DECIDING TRANSACTION AND WAITS ON THIS SETTLEMENT'S LOCK — seen in `pg_locks` by the
      // lock's own key, never slept on and never another file's wait (the key is the settlement id's hash, split
      // into `classid` and `objid` as Postgres stores a bigint advisory key).
      let waiting = false;
      for (let i = 0; i < 200 && !waiting; i++) {
        const { rows } = await owner.query<{ n: number }>(
          `select count(*)::int as n from pg_locks
            where locktype = 'advisory' and not granted and objsubid = 1
              and ((classid::bigint << 32) | objid::bigint) = hashtextextended($1::uuid::text, 0)`,
          [s],
        );
        waiting = rows[0]!.n > 0;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 50));
      }
      expect(waiting, "the agent waits on the settlement's lock in its deciding transaction").toBe(true);
      await client.query("commit");
      outcome = await pending;
    } finally {
      await client.query("rollback").catch(() => {});
      client.release();
    }
    expect(outcome).toMatchObject({ error: refusal("touched", HELD_BY_PRIYA) });
    const after = await footprint(s);
    // THE PERSON'S HAND ALONE; no decision, no job. The rules' second run and the agent's verdict were made before the
    // lock — inert, no row names the verdict; the settlement-time run now stands for the person (R-21's shape, said).
    expect(after).toMatchObject({ hands: (before.hands as number) + 1, decisions: 0, jobs: 0, linked: null });
    expect(after.verdicts).toBe((before.verdicts as number) + 2);
  });

  it("the decoys — a cleared case, one carrying a verdict, another asset's, one raised by others, one before W1: each its own refusal, nothing written", async () => {
    await level3();
    for (const [key, which] of [
      ["sCleared", "not-referred"],
      ["sExternal", "external"],
      ["sBeforeW1", "before-w1"],
    ] as const) {
      const before = await footprint(S[key].id);
      await expect(agent(S[key].id), key).rejects.toMatchObject(refusal(which));
      expect(await footprint(S[key].id), key).toEqual(before);
    }
    // A's OWN SETTLEMENT, asked on B — it exists, and it is not B's.
    const elsewhere = W.settlements.sA1.id;
    const beforeA = await footprint(elsewhere);
    await expect(agent(elsewhere)).rejects.toMatchObject(refusal("unknown"));
    expect(await footprint(elsewhere)).toEqual(beforeA);
    // A REFERRED CASE CARRYING A VERDICT: its key has its answer.
    const s = S.sLapseAfterHold;
    const before = await footprint(s.id);
    try {
      await owner.query(`update chain_settlements set verdict_id = $2, verdict_allowed = true where id = $1`, [s.id, D.orders.oLapseAfterHold.verdict]);
      await expect(agent(s.id)).rejects.toMatchObject(refusal("carries-verdict"));
    } finally {
      await owner.query(`update chain_settlements set verdict_id = null, verdict_allowed = null where id = $1`, [s.id]);
    }
    expect(await footprint(s.id)).toEqual(before);
  });

  it("THE WORDS FROM THE ROW (stop 3): the case file and the queue name the agent where a person's name stands — to a party, the agent and no grounds", async () => {
    await affirmed();
    const s = S.sReferred.id;
    const priya = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
    const file = await readCaseFile(priya, B, s, W.people.priya.id);
    expect(file?.personDecision).toMatchObject({ act: "affirm", by: "the agent rules-mirror v1", byAgent: true, reasonCode: "DECISION_RULES_ALLOWED", note: null });
    const queue = await listMediationQueue(priya, B, W.people.priya.id);
    expect(queue.rows.find((row) => row.settlementId === s)?.holder).toEqual({
      kind: "decided", act: "affirm", by: "the agent rules-mirror v1", byAgent: true, reasonCode: "DECISION_RULES_ALLOWED",
    });
    // TOM IS THE PARTY (I-6): who decided, and no grounds — as for a person's decision.
    const tom = await resolveDesk(W.people.tom.id, W.tenants.halford.slug);
    const partys = await readCaseFile(tom, B, s, W.people.tom.id);
    expect(partys?.personDecision).toMatchObject({ by: "the agent rules-mirror v1", byAgent: true, reasonCode: null, note: null });
  });

  it("a second call on the case it decided: decided already — nothing written twice", async () => {
    await affirmed();
    const before = await footprint(S.sReferred.id);
    await expect(agent(S.sReferred.id)).rejects.toMatchObject(refusal("decided"));
    expect(await footprint(S.sReferred.id)).toEqual(before);
  });

  it("THE DRY RUN writes nothing — the same gates, the rules read and recorded nowhere", async () => {
    await level3();
    const s = S.sDeadAttempt.id;
    const before = await footprint(s);
    const result = await agent(s, { dryRun: true });
    expect(result).toMatchObject({ dryRun: true, settlementVerdictId: null, verdictId: null, decisionId: null, mediateJobId: null });
    expect(["affirm", "refuse"]).toContain(result.act);
    expect(await footprint(s)).toEqual(before);
  });

  it("THE ISSUER'S FLOOR IS A PERSON'S (addendum 3, A): referred by the floor alone, or by the floor and a condition — floor, NOTHING written, not even the second run; the dry run too", async () => {
    // BEFORE R1's test below: no second run is stored on this case yet, so *not even the second run* reads as nought.
    await level3();
    const s = S.sDeadAttempt.id;
    const judged = async () => (await owner.query<{ n: number }>(`select count(*)::int as n from verdicts where reference = $1`, [`settlement.judged:${s}`])).rows[0]!.n;
    const referBy = (grounds: readonly string[]) =>
      owner.query(`update referrals r set grounds = $2::text[] from chain_settlements s where s.order_id = r.order_id and s.id = $1`, [s, grounds]);
    // THE DECOY FIRST (rule 20): referred by a condition alone, the same case is the agent's — its dry run decides it.
    expect((await agent(s, { dryRun: true })).act).toBe("affirm");
    try {
      for (const grounds of [["offering"], ["offering", "threshold"]] as const) {
        await referBy(grounds);
        const before = await footprint(s);
        await expect(agent(s), grounds.join(" + ")).rejects.toMatchObject(refusal("floor"));
        await expect(agent(s, { dryRun: true }), `${grounds.join(" + ")} · dry run`).rejects.toMatchObject(refusal("floor"));
        expect(await footprint(s), grounds.join(" + ")).toEqual(before);
        expect(await judged(), `${grounds.join(" + ")}: no settlement-time verdict of the agent's on the floor's case`).toBe(0);
      }
    } finally {
      await referBy(["threshold"]);
    }
  });

  it("THE DRY RUN TAKES THE STORED SECOND RUN where one is recorded (the review's R1): a refused run left by an earlier attempt, the letter the real run would take", async () => {
    await level3();
    const s = S.sDeadAttempt.id;
    // THE DECOY FIRST (rule 20): no stored run — the fresh reading allows.
    expect((await agent(s, { dryRun: true })).act).toBe("affirm");
    // A REFUSED RUN UNDER `settlement.judged:<id>`, as a person's attempt the ratchet refused would leave one.
    const { rows: subject } = await owner.query<{ user_id: string }>(
      `select p.user_id from chain_settlements s join orders o on o.id = s.order_id join participations p on p.id = o.participation_id where s.id = $1`,
      [s],
    );
    await owner.query(
      `insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
       values ($1, $2, 'SETTLE', false, '["SUBJECT_NOT_VERIFIED"]'::jsonb, $3, $4::jsonb, $5)`,
      [H, subject[0]!.user_id, W.rulesets.settlement, JSON.stringify({ settlementId: s }), `settlement.judged:${s}`],
    );
    const before = await footprint(s);
    expect(await agent(s, { dryRun: true })).toMatchObject({ act: "refuse", codes: ["SUBJECT_NOT_VERIFIED"], dryRun: true });
    expect(await footprint(s), "the dry run still writes nothing").toEqual(before);
  });

  it("THE VERSION THE CASE WAS REFERRED UNDER (the review's D2): referred under v1, the offering decides, it is not the agent's — though the dial is at level 3 now", async () => {
    await level3();
    const s = S.sLapseAfterHold.id;
    const before = await footprint(s);
    await expect(agent(s)).rejects.toMatchObject(
      refusal("not-at-agent", "referred under policy v1, which is not level 3 — the agent decides only what level 3 referred"),
    );
    await expect(agent(s, { dryRun: true })).rejects.toMatchObject({ key: "not-at-agent" });
    expect(await footprint(s)).toEqual(before);
  });

  it("A PERSON'S ACT is never offered the agent's codes: choose a reason from this act's own list — nothing written", async () => {
    await ready();
    const s = S.sDeadAttempt.id;
    const desk = await resolveDesk(W.people.priya.id, W.tenants.halford.slug);
    const before = await footprint(s);
    for (const [which, code] of [["affirm", "DECISION_RULES_ALLOWED"], ["refuse", "DECISION_RULES_REFUSED"]] as const) {
      await expect(decide(desk, B, s, { actorUserId: W.people.priya.id, act: which, reasonCode: code, note: "" }), code).rejects.toMatchObject(refusal("reason"));
    }
    expect(await footprint(s)).toEqual(before);
  });

  it("ONE AGENT EXISTS: any other name is no author — refused before anything is read or written", async () => {
    await level3();
    const before = await footprint(S.sDeadAttempt.id);
    // THE REQUEST NOT UNDERSTOOD — `InvalidRequestError` naming the field — never a refusal, never a row.
    await expect(agent(S.sDeadAttempt.id, { agent: "rules-mirror v2" })).rejects.toMatchObject({ name: "InvalidRequestError", message: /^Invalid request: agent / });
    expect(await footprint(S.sDeadAttempt.id)).toEqual(before);
  });

  it("AN AGENT'S HAND IS NO PERSON'S TOUCH (the review's N2): a hand of the agent's own on the case — a second run's, racing the first — never reads *a person has it*", async () => {
    // LAST: it decides sDeadAttempt, which the tests above need undecided. The stored run R1's test planted refuses.
    await level3();
    const s = S.sDeadAttempt.id;
    const { rows } = await owner.query<{ id: string }>(`select id from verdicts where reference = $1`, [`settlement.judged:${s}`]);
    await owner.query(`insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, agent) values ($1, $2, 'decision', $3, $4)`, [
      H,
      s,
      rows[0]!.id,
      AGENT_NAME,
    ]);
    expect(await agent(s)).toMatchObject({ act: "refuse", codes: ["SUBJECT_NOT_VERIFIED"], dryRun: false });
  });
});
