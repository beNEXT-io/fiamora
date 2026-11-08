/**
 * SPEC-0005 W1, ADDENDUM 2 — A DECISION'S MEDIATE JOB, FOUND BY ITS REFERENCE.
 *
 * The decision names no job: the settlement and the verdict it names ARE the
 * job's reference — `<settlement>:<verdict>`, as `mediate` composes it (C24:
 * the reference is the key). `chain_jobs_idempotency_key` is PARTIAL (`state
 * <> 'failed'`, 0032), so one reference can name a failed row and a live one:
 *
 *   the live row is the job, and the failed rows are its history, newest
 *   first — read under the settlement's tenant, Postgres only;
 *   with no live row there is no job, only history; with no row at all,
 *   neither — the raise a decision still owes;
 *   a job under another verdict on the same settlement is no part of it;
 *   another tenant reads nothing.
 *
 * THE DECOY WINS (rule 16): the world plants `sAffirmedQueued`'s failed row
 * FIRST and dated LATER, and this file asserts, as the app role under the
 * tenant, that a pick by heap order or by newest would reach it.
 *
 * UNDER THE GATE ONLY: the desk's rows are migration 0058's, and the world
 * plants chain rows.
 *
 * COMMITTED RED (W1 commit 1b): `mediateJobFor` is a throwing stub; W1 commit
 * 5 builds it.
 *
 * This file's own namespace (rule 27): ids and key bytes `dec1de03-…`, slugs
 * `w1-mediate-job-…`, addresses `…@w1-mediate-job.invalid`, chain codes
 * `W1MJOB…`, names `W1 Mediate Job …`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appPool, ownerPool } from "@/db/__tests__/helpers";
import { ChainSeam } from "@/modules/chain";
import { UNDER_GATE } from "@/test/gate";
import { mediationWorld, plantDeskWorld, plantMediationWorld, sweepDeskWorld } from "@/test/mediation-world";

const W = mediationWorld(
  { prefix: "dec1de03", slug: "w1-mediate-job", domain: "w1-mediate-job.invalid", code: "W1MJOB", name: "W1 Mediate Job" },
  Date.now() - 10 * 3_600_000,
);
const D = W.desk;
const S = D.settlements;
const H = W.tenants.halford.id;
const ref = (key: keyof typeof S) => ({ tenantId: H, settlementId: S[key].id });

describe.runIf(UNDER_GATE)("ChainSeam.mediateJobFor — the live row is the job, the failed rows its history (SPEC-0005 W1, addendum 2) — under the gate only", () => {
  let owner: Pool;
  let app: Pool;
  const seam = new ChainSeam();
  let prepared: Promise<void> | undefined;
  const ready = () => (prepared ??= (async () => {
    await plantMediationWorld(owner, W);
    await plantDeskWorld(owner, W);
  })());

  /** What a guess would pick, asked as the app under the tenant — read-only, and rolled back. */
  async function guess(sql: string, params: unknown[]): Promise<string | undefined> {
    const client = await app.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('app.tenant_id', $1, true)", [H]);
      return (await client.query<{ id: string }>(sql, params)).rows[0]?.id;
    } finally {
      await client.query("rollback");
      client.release();
    }
  }
  const jobsUnder = async (domainRef: string) =>
    (
      await owner.query<{ id: string; state: string }>(
        `select id, state from chain_jobs where tenant_id = $1 and kind = 'mediate' and domain_ref = $2 order by created_at desc`,
        [H, domainRef],
      )
    ).rows;

  beforeAll(() => {
    owner = ownerPool();
    app = appPool();
  });

  afterAll(async () => {
    try {
      if (prepared) {
        const left = await sweepDeskWorld(owner, W);
        expect(Object.entries(left).filter(([, n]) => n !== 0), "this file leaves nothing behind, counted by its marks").toEqual([]);
      }
    } finally {
      await app.end();
      await owner.end();
    }
  });

  it("a failed row and a live row under one reference: the live one is the job, the failed one its history — where a guess by heap or by newest reaches the failed one", async () => {
    await ready();
    const verdict = D.verdicts.vDecideAffirmedQueued;
    const domainRef = `${S.sAffirmedQueued.id}:${verdict.id}`;
    const [failed, live] = [(await jobsUnder(domainRef)).find((j) => j.state === "failed")!, (await jobsUnder(domainRef)).find((j) => j.state !== "failed")!];
    expect(failed, "the world planted the failed attempt").toBeDefined();
    expect(live, "and the live job beside it").toBeDefined();

    // THE DECOY WINS BOTH GUESSES — so a read that guessed would have read history as the job.
    expect(await guess(`select id from chain_jobs where kind = 'mediate' and domain_ref = $1 limit 1`, [domainRef]), "by heap").toBe(failed.id);
    expect(
      await guess(`select id from chain_jobs where kind = 'mediate' and domain_ref = $1 order by created_at desc limit 1`, [domainRef]),
      "by newest",
    ).toBe(failed.id);

    const read = await seam.mediateJobFor(ref("sAffirmedQueued"), { tenantId: H, verdictId: verdict.id });
    expect(read.job).toMatchObject({ id: live.id, state: "queued", attempts: 0, lastError: null });
    expect(read.history).toEqual([expect.objectContaining({ id: failed.id, state: "failed", attempts: 3, lastError: D.errors.notReady })]);
  });

  it("only failed rows: no job — and the history newest first", async () => {
    await ready();
    const verdict = D.verdicts.vDecideAffirmedFailed;
    const domainRef = `${S.sAffirmedFailed.id}:${verdict.id}`;
    // AN EARLIER FAILURE BESIDE THE WORLD'S, dated before it.
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts, last_error, created_at)
       values ($1, 'mediate', $2, $3::jsonb, 'failed', $4, 1, 'an earlier refusal', now() - interval '20 hours')`,
      [H, domainRef, JSON.stringify({ verdictId: verdict.id, outcome: "approved" }), S.sAffirmedFailed.id],
    );
    const read = await seam.mediateJobFor(ref("sAffirmedFailed"), { tenantId: H, verdictId: verdict.id });
    expect(read.job).toBeNull();
    expect(read.history.map((j) => [j.state, j.lastError])).toEqual([
      ["failed", D.errors.noSeat],
      ["failed", "an earlier refusal"],
    ]);
  });

  it("no row at all: no job and no history — the raise a decision still owes", async () => {
    await ready();
    expect(await seam.mediateJobFor(ref("sAffirmedUnraised"), { tenantId: H, verdictId: D.verdicts.vDecideAffirmedUnraised.id })).toEqual({ job: null, history: [] });
  });

  it("a job under ANOTHER verdict on the same settlement is no part of this reference — and is found under its own", async () => {
    await ready();
    const other = D.orders.oAffirmedQueued.verdict;
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts, created_at)
       values ($1, 'mediate', $2, $3::jsonb, 'done', $4, 1, now())`,
      [H, `${S.sAffirmedQueued.id}:${other}`, JSON.stringify({ verdictId: other, outcome: "approved" }), S.sAffirmedQueued.id],
    );
    const mine = await seam.mediateJobFor(ref("sAffirmedQueued"), { tenantId: H, verdictId: D.verdicts.vDecideAffirmedQueued.id });
    expect(mine.job?.state).toBe("queued");
    expect(mine.history).toHaveLength(1);
    const theirs = await seam.mediateJobFor(ref("sAffirmedQueued"), { tenantId: H, verdictId: other });
    expect(theirs.job?.state).toBe("done");
    expect(theirs.history).toEqual([]);
  });

  it("under the settlement's own tenant only — another tenant reads nothing of it", async () => {
    await ready();
    const read = await seam.mediateJobFor(
      { tenantId: W.tenants.abc.id, settlementId: S.sAffirmedQueued.id },
      { tenantId: W.tenants.abc.id, verdictId: D.verdicts.vDecideAffirmedQueued.id },
    );
    expect(read).toEqual({ job: null, history: [] });
  });

  /**
   * SPEC-0005 R2a (stop 4 (c); the reading's F11) — THE ENGINE'S LANDINGS IN ONE READ: `mediationsLanded` answers,
   * for a page of cases, which settlements' `mediate` under `<settlement>:<verdict>` is DONE — a queued or failed row
   * is no landing, a done job under another verdict on the same settlement is no part of the pair asked, and another
   * tenant reads nothing.
   */
  it("R2a: mediationsLanded — the done ones among the pairs asked, in one read; queued, failed, none and another verdict's done job are not", async () => {
    await ready();
    // THE DECOY: a done job on sAffirmedFailed under ANOTHER verdict — its order's — beside the world's failed one under its decision's.
    const orderVerdict = D.orders.oAffirmedFailed.verdict;
    await owner.query(
      `insert into chain_jobs (tenant_id, kind, domain_ref, params, state, settlement_id, attempts, created_at)
       values ($1, 'mediate', $2, $3::jsonb, 'done', $4, 1, now())`,
      [H, `${S.sAffirmedFailed.id}:${orderVerdict}`, JSON.stringify({ verdictId: orderVerdict, outcome: "approved" }), S.sAffirmedFailed.id],
    );
    const asked = [
      { settlementId: S.sAffirmed.id, verdictId: D.verdicts.vDecideAffirmed.id },
      { settlementId: S.sRefusedOwed.id, verdictId: D.verdicts.vDecideRefusedOwed.id },
      { settlementId: S.sAffirmedQueued.id, verdictId: D.verdicts.vDecideAffirmedQueued.id },
      { settlementId: S.sAffirmedFailed.id, verdictId: D.verdicts.vDecideAffirmedFailed.id },
      { settlementId: S.sAffirmedUnraised.id, verdictId: D.verdicts.vDecideAffirmedUnraised.id },
    ];
    expect([...(await seam.mediationsLanded(H, asked))].sort()).toEqual([S.sAffirmed.id, S.sRefusedOwed.id].sort());
    // UNDER ITS OWN VERDICT, the decoy's done job is a landing.
    expect([...(await seam.mediationsLanded(H, [{ settlementId: S.sAffirmedFailed.id, verdictId: orderVerdict }]))]).toEqual([S.sAffirmedFailed.id]);
    // ANOTHER TENANT, and nothing asked: nothing.
    expect(await seam.mediationsLanded(W.tenants.abc.id, asked)).toEqual(new Set());
    expect(await seam.mediationsLanded(H, [])).toEqual(new Set());
  });
});
