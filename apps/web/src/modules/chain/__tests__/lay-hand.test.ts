/**
 * SPEC-0005 CHAIN CHORE 4 — `ChainSeam.layHand`: A PERSON'S HAND ON A
 * SETTLEMENT, laid under the settlement's lock (rulings 9.2, 9.5).
 *
 *   the hand lands in the act's own transaction — a hold with its `until`, a
 *   decision naming the person's verdict — and a throw after it in that
 *   transaction takes it back with everything else;
 *   the seam asks one question of its own tables: is the engine already
 *   mediating? A live `mediate` row under `<settlement>:<verdict>` refuses
 *   `EngineMediating` — `queued`, and `done` too (its affirmation has landed);
 *   a `failed` one admits (addendum 1, I); a settlement with no verdict checks
 *   nothing (Q9);
 *   a settlement not in the tenant is `UnknownSettlement`;
 *   and THE LOCK, THE DESK'S SIDE (addendum 1, B): with the settlement's lock
 *   held elsewhere, `layHand` waits — still running after 300 ms, a floor and
 *   not a measurement — and lands once the holder commits. With the lock gone
 *   from the seam, it lands at once: this test goes red.
 *
 * THE DECOY WINS (rule 16): `sAffirmedQueued` carries a FAILED row beside its
 * live one, planted first and dated later, so a check that took the first or
 * the newest row would read the failed one and admit.
 *
 * UNDER THE GATE ONLY: the world plants chain rows and the desk's, and
 * `chain_mediation_hands` is migration 0063's.
 *
 * COMMITTED RED (chain chore 4, commit 0): `layHand` is a throwing stub;
 * commit 2 builds it.
 *
 * This file's own namespace (rule 27): ids and key bytes `dec1de0c-…`, slugs
 * `cc4-lay-hand-…`, addresses `…@cc4-lay-hand.invalid`, chain codes `CC4LAY…`,
 * names `CC4 Lay Hand …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/db";
import { ownerPool } from "@/db/__tests__/helpers";
import { ChainSeam } from "@/modules/chain";
import type { LaidHand, MediationHand } from "@/modules/chain";
import { UNDER_GATE } from "@/test/gate";
import { liveSeat, mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const W = mediationWorld(
  { prefix: "dec1de0c", slug: "cc4-lay-hand", domain: "cc4-lay-hand.invalid", code: "CC4LAY", name: "CC4 Lay Hand" },
  Date.now() - 10 * 3_600_000,
);
const D = W.desk;
const S = D.settlements;
const H = W.tenants.halford.id;
const ref = (key: keyof typeof S) => ({ tenantId: H, settlementId: S[key].id });

describe.runIf(UNDER_GATE)("ChainSeam.layHand — a person's hand, laid under the settlement's lock, refused while the engine mediates (SPEC-0005 chain chore 4) — under the gate only", () => {
  let owner: Pool;
  const seam = new ChainSeam();
  let prepared: Promise<void> | undefined;
  const ready = () => (prepared ??= (async () => {
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
  })());

  /** Priya's hand, of either kind, under her mediator seat on B. */
  const priyas = async (hand: { kind: "hold"; until: Date } | { kind: "decision"; verdictId: string }): Promise<MediationHand> => ({
    ...hand,
    seatId: await liveSeat(owner, W, "b", "priya", "mediator"),
    userId: W.people.priya.id,
  });
  const lay = (key: keyof typeof S, hand: MediationHand): Promise<LaidHand> => withTenant(H, (tx) => seam.layHand(tx, ref(key), hand));
  const handsOn = async (settlementId: string) =>
    (
      await owner.query<{ id: string; kind: string; verdict_id: string | null; until: Date | null; seat_id: string; user_id: string }>(
        `select id, kind, verdict_id, until, seat_id, user_id from chain_mediation_hands where settlement_id = $1 order by laid_at, id`,
        [settlementId],
      )
    ).rows;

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

  it("lays a hold on a cleared case the engine has not raised — its until, its seat, its person — and a decision beside it, naming the person's verdict", async () => {
    await ready();
    const until = new Date(Date.now() + 3_600_000);
    const held = await lay("sCleared", await priyas({ kind: "hold", until }));
    expect(held.outcome, JSON.stringify(held)).toBe("laid");
    const verdictId = D.verdicts.vDecideAffirmed.id;
    const decided = await lay("sCleared", await priyas({ kind: "decision", verdictId }));
    expect(decided.outcome, JSON.stringify(decided)).toBe("laid");
    const seat = await liveSeat(owner, W, "b", "priya", "mediator");
    expect(await handsOn(S.sCleared.id)).toEqual([
      { id: held.outcome === "laid" ? held.handId : null, kind: "hold", verdict_id: null, until, seat_id: seat, user_id: W.people.priya.id },
      { id: decided.outcome === "laid" ? decided.handId : null, kind: "decision", verdict_id: verdictId, until: null, seat_id: seat, user_id: W.people.priya.id },
    ]);
  });

  it("refuses EngineMediating where the engine's mediate is live — queued, beside a failed decoy a guess would read — and where it is done; nothing laid", async () => {
    await ready();
    for (const key of ["sAffirmedQueued", "sAffirmed"] as const) {
      const result = await lay(key, await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) }));
      expect(result.outcome === "refused" && result.code, key).toBe("EngineMediating");
      if (result.outcome !== "refused") throw new Error("unreachable");
      expect(result.message, key).toBe("the engine's affirmation is in flight");
      expect(await handsOn(S[key].id), key).toEqual([]);
    }
  });

  it("admits where the engine's only mediate FAILED — its answer was no answer — and where the settlement carries no verdict, checks nothing", async () => {
    await ready();
    for (const key of ["sAffirmedFailed", "sReferred"] as const) {
      const result = await lay(key, await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) }));
      expect(result.outcome, `${key}: ${JSON.stringify(result)}`).toBe("laid");
      expect(await handsOn(S[key].id), key).toHaveLength(1);
    }
  });

  it("refuses UnknownSettlement for a settlement not in the tenant — another tenant's, or none — and lays nothing", async () => {
    await ready();
    const hand = await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) });
    const none = await withTenant(H, (tx) => seam.layHand(tx, { tenantId: H, settlementId: "dec1de0c-00ff-4000-8000-0000000000ff" }, hand));
    expect(none.outcome === "refused" && none.code).toBe("UnknownSettlement");
    const elsewhere = await withTenant(W.tenants.abc.id, (tx) => seam.layHand(tx, { tenantId: W.tenants.abc.id, settlementId: S.sClearedPreW1.id }, hand));
    expect(elsewhere.outcome === "refused" && elsewhere.code).toBe("UnknownSettlement");
    expect(await handsOn(S.sClearedPreW1.id)).toEqual([]);
  });

  it("rides the act's transaction: a throw after the hand takes it back with everything else", async () => {
    await ready();
    const hand = await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) });
    await expect(
      withTenant(H, async (tx) => {
        const laid = await seam.layHand(tx, ref("sClearedPreW1"), hand);
        expect(laid.outcome).toBe("laid");
        throw new Error("the act's own row refused");
      }),
    ).rejects.toThrow("the act's own row refused");
    expect(await handsOn(S.sClearedPreW1.id), "rolled back with the act").toEqual([]);
  });

  it("THE LOCK, THE DESK'S SIDE: with the settlement's lock held elsewhere, layHand waits — and lands once the holder commits", async () => {
    await ready();
    const hand = await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) });
    const holder = await owner.connect();
    try {
      await holder.query("begin");
      await holder.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [S.sClearedPreW1.id]);
      let finished = false;
      const laying = lay("sClearedPreW1", hand).finally(() => {
        finished = true;
      });
      // Handled here so a refusal before the wait ends is this test's red, not an unhandled rejection.
      laying.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(finished, "layHand waits on the settlement's lock while another holds it").toBe(false);
      expect(await handsOn(S.sClearedPreW1.id), "and has laid nothing while it waits").toEqual([]);
      await holder.query("commit");
      const laid = await laying;
      expect(laid.outcome, JSON.stringify(laid)).toBe("laid");
      expect(await handsOn(S.sClearedPreW1.id)).toHaveLength(1);
    } finally {
      await holder.query("rollback").catch(() => {});
      holder.release();
    }
  });

  /**
   * …AND READS WHAT THE HOLDER COMMITTED (chain chore 4's review). Waiting is half the lock; the other half is
   * that every read the seam makes comes AFTER the wait. The holder here is the interpreter's side: under the
   * lock it raises the engine's `mediate` and commits. A seam that read the outbox before taking the lock would
   * have seen no job, waited, and laid a hand beside the engine's affirmation; this one refuses it.
   */
  it("THE LOCK, READ AFTER THE WAIT: the engine's mediate raised under the lock while layHand waits is the one it refuses — no hand laid", async () => {
    await ready();
    const s = S.sClearedPreW1;
    const birth = D.orders.oClearedPreW1.verdict;
    const hand = await priyas({ kind: "hold", until: new Date(Date.now() + 3_600_000) });
    const handsBefore = await handsOn(s.id);
    const holder = await owner.connect();
    try {
      await holder.query("begin");
      await holder.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [s.id]);
      let finished = false;
      const laying = lay("sClearedPreW1", hand).finally(() => {
        finished = true;
      });
      laying.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(finished, "layHand waits on the settlement's lock").toBe(false);
      await holder.query(
        `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts)
         values ($1, 'mediate', $2, $3::jsonb, 'queued', $4, 0)`,
        [H, `${s.id}:${birth}`, JSON.stringify({ verdictId: birth, outcome: "approved" }), s.id],
      );
      await holder.query("commit");
      const laid = await laying;
      expect(laid.outcome === "refused" && laid.code, "the engine's job, committed during the wait, is the one it reads").toBe("EngineMediating");
      expect(await handsOn(s.id), "no hand beside the engine's affirmation").toEqual(handsBefore);
    } finally {
      await holder.query("rollback").catch(() => {});
      holder.release();
    }
  });
});
