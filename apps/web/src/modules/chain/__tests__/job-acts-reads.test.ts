/**
 * SPEC-0005 CHAIN CHORE 5 — THE SEAM READS A STOPPED JOB BY ITS ACT (the order's stop 3 (a)–(c); 0069), under
 * `withUser`, admitted by the seat.
 *
 * Four subjects, each a settlement's `affirm` the gateway stopped:
 *   SA — retired, beside a done `settle`: the step reads *retired*; the subject's work is over.
 *   SB — retried, its copy QUEUED: the old step *retried*, the new one queued — the subject needs attention again.
 *   SC — retried, its copy DONE: *retried* and done.
 *   SD — THE DECOY (rule 20): stopped, with NO act. A `STOPPED` that forgot the act would count all four; one that
 *        read an act everywhere would count none. Only SD is stopped, and it alone is the oldest a person answers.
 *
 * The acts are planted by the owner — the app holds no write on `chain_job_acts`; the doors are `job-acts.test.ts`'.
 *
 * This file's own namespace (rule 27): tenant, users and job ids `c5ad0000-…`; every reference begins `c5ad`, and
 * nothing else in the suite does — asserted before anything is planted.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { ChainSeam } from "../seam";

const nid = (group: string, n: string) => `c5ad0000-${group}-4000-8000-0000000000${n}`;
const T = nid("0001", "01");
const VIEWER = { seated: nid("0002", "01"), unseated: nid("0002", "02") };
const S = {
  a: "c5ad00a0-0000-4000-8000-000000000001",
  b: "c5ad00b0-0000-4000-8000-000000000001",
  c: "c5ad00c0-0000-4000-8000-000000000001",
  d: "c5ad00d0-0000-4000-8000-000000000001",
};
const JOB = {
  settleA: nid("0003", "a0"),
  a1: nid("0003", "a1"),
  b1: nid("0003", "b1"),
  b2: nid("0003", "b2"),
  c1: nid("0003", "c1"),
  c2: nid("0003", "c2"),
  d1: nid("0003", "d1"),
};
const REASON = "the settlement was planted by a script";
const STOPPED_LINE = "stopped after 24 attempts: NodeUnreachable";

let owner: Pool;
let seam: ChainSeam;

async function sweep(): Promise<void> {
  await owner.query(`delete from chain_job_acts where tenant_id = $1`, [T]);
  await owner.query(`delete from chain_jobs where tenant_id = $1`, [T]);
  await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(VIEWER)]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(VIEWER)]);
  await owner.query(`delete from tenants where id = $1`, [T]);
}

async function job(id: string, kind: string, domainRef: string, state: string, created: string, error: string | null = null) {
  await owner.query(
    `insert into chain_jobs (id, tenant_id, kind, domain_ref, state, attempts, created_at, last_attempt_at, next_attempt_at, last_error)
     values ($1, $2, $3, $4, $5, $6, now() - $7::interval, now() - $7::interval, null, $8)`,
    [id, T, kind, domainRef, state, state === "queued" ? 0 : state === "failed" ? 24 : 1, created, error],
  );
}

async function act(jobId: string, which: "retry" | "retire", retriedAs: string | null) {
  await owner.query(`insert into chain_job_acts (tenant_id, job_id, act, retried_as, by_user_id, reason) values ($1, $2, $3, $4, $5, $6)`, [
    T,
    jobId,
    which,
    retriedAs,
    VIEWER.seated,
    REASON,
  ]);
}

beforeAll(async () => {
  owner = ownerPool();
  seam = new ChainSeam();
  await sweep();
  const { rows } = await owner.query(`select count(*)::int as n from chain_jobs where domain_ref like 'c5ad%'`);
  expect(rows, "THE PARTITION (rule 27): no other file's reference begins c5ad").toEqual([{ n: 0 }]);
  await owner.query(`insert into tenants (id, name, slug) values ($1, 'Chain Chore Five Reads', 'cc5-act-reads')`, [T]);
  await owner.query(`insert into users (id, email) values ($1, 'seated@cc5-reads.invalid'), ($2, 'unseated@cc5-reads.invalid')`, [VIEWER.seated, VIEWER.unseated]);
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the chain chore 5 reads test')`, [VIEWER.seated]);
  await job(JOB.settleA, "settle", S.a, "done", "5 hours");
  await job(JOB.a1, "affirm", `${S.a}:issuer`, "failed", "4 hours", STOPPED_LINE);
  await job(JOB.b1, "affirm", `${S.b}:issuer`, "failed", "3 hours", STOPPED_LINE);
  await job(JOB.c1, "affirm", `${S.c}:issuer`, "failed", "2 hours", STOPPED_LINE);
  await job(JOB.c2, "affirm", `${S.c}:issuer`, "done", "90 minutes");
  await job(JOB.b2, "affirm", `${S.b}:issuer`, "queued", "1 hour");
  await job(JOB.d1, "affirm", `${S.d}:issuer`, "failed", "30 minutes", STOPPED_LINE);
  await act(JOB.a1, "retire", null);
  await act(JOB.b1, "retry", JOB.b2);
  await act(JOB.c1, "retry", JOB.c2);
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where id::text like 'c5ad0000-%')::int as tenants,
              (select count(*) from users where id::text like 'c5ad0000-%')::int as users,
              (select count(*) from chain_jobs where domain_ref like 'c5ad%')::int as jobs,
              (select count(*) from chain_job_acts where tenant_id = $1)::int as acts`,
      [T],
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0, acts: 0 }]);
  } finally {
    await owner.end();
  }
});

const P = { tenantId: T };
const page = { limit: 100, offset: 0 };

describe("chain chore 5 — a stopped job reads by its act: retired, retried, or still stopped", () => {
  it("each step's standing: the act before the state — retired, retried — and the decoy with no act still stopped", async () => {
    const read = await seam.jobsAcrossOperators(VIEWER.seated, P, page);
    expect(new Map(read.rows.map((row) => [row.id, row.standing]))).toEqual(
      new Map([
        [JOB.settleA, "done"],
        [JOB.a1, "retired"],
        [JOB.b1, "retried"],
        [JOB.b2, "queued"],
        [JOB.c1, "retried"],
        [JOB.c2, "done"],
        [JOB.d1, "stopped"],
      ]),
    );
  });

  it("the rows carry the act — who, when, why, and the job a retry made; none on a job no one acted on", async () => {
    const read = await seam.jobsAcrossOperators(VIEWER.seated, P, page);
    const of = (id: string) => read.rows.find((row) => row.id === id)?.act;
    expect(of(JOB.a1)).toMatchObject({ act: "retire", byUserId: VIEWER.seated, reason: REASON, retriedAs: null });
    expect(of(JOB.a1)?.at).toBeInstanceOf(Date);
    expect(of(JOB.b1)).toMatchObject({ act: "retry", retriedAs: JOB.b2 });
    expect(of(JOB.c1)).toMatchObject({ act: "retry", retriedAs: JOB.c2 });
    expect([of(JOB.b2), of(JOB.d1), of(JOB.settleA)]).toEqual([null, null, null]);
  });

  it("the counts: stopped is the decoy alone; retired 1, retried 2; the done row's subjects take the acted ones; the oldest a person answers is the decoy", async () => {
    const counts = await seam.jobCountsAcrossOperators(VIEWER.seated, P);
    expect(counts).toMatchObject({
      jobs: 7,
      stopped: 1,
      retired: 1,
      retried: 2,
      done: 2,
      queued: 1,
      // SA (done and retired), SB (retried), SC (retried and done) — the jobs that will not move again.
      doneSubjects: 3,
      // SB's queued copy and SD's stopped step.
      attentionSubjects: 2,
      stoppedSubjects: 1,
      personSubjects: 1,
    });
    expect(counts.oldest).toMatchObject({ kind: "affirm", subject: S.d, standing: "stopped" });
    // THE ROWS STILL ADD UP: stopped + awaiting + moving + done + retired + retried = every job (no decided yield here).
    expect(counts.stopped + counts.awaiting + counts.queued + counts.running + counts.failing + counts.done + counts.retired + counts.retried).toBe(counts.jobs);
  });

  it("THE HOME CARD'S *stopped* (`queueAcrossOperators`): of this tenant's four stopped jobs, the decoy alone — the three a seat acted on leave it, as the walk reads *stopped · 0* after a retirement", async () => {
    // The card reads every operator, so the others' stopped jobs are counted apart and taken off — this tenant's share
    // is the assertion, and three acted jobs counted would make it four.
    const { rows } = await owner.query(
      `select count(*)::int as n from chain_jobs j
        where j.tenant_id <> $1 and j.state = 'failed' and j.next_attempt_at is null and j.kind <> 'mediate'
          and not exists (select 1 from chain_job_acts a where a.tenant_id = j.tenant_id and a.job_id = j.id)`,
      [T],
    );
    const queue = await seam.queueAcrossOperators(VIEWER.seated);
    expect(queue.stopped - (rows[0] as { n: number }).n, "this tenant's stopped on the home card").toBe(1);
  });

  it("the standing links' filters: retired, retried and stopped list their own", async () => {
    const ids = async (standing: "retired" | "retried" | "stopped") =>
      (await seam.jobsAcrossOperators(VIEWER.seated, { ...P, standing }, page)).rows.map((row) => row.id).sort();
    expect(await ids("retired")).toEqual([JOB.a1]);
    expect(await ids("retried")).toEqual([JOB.b1, JOB.c1].sort());
    expect(await ids("stopped")).toEqual([JOB.d1]);
  });

  it("the subjects: the attention set is SD (stopped) and SB (its copy queued); SA and SC are settled — ranked with done", async () => {
    const all = (await seam.subjectsAcrossOperators(VIEWER.seated, P, page)).rows.map((row) => row.subject);
    expect(all.slice(0, 2)).toEqual([S.d, S.b]);
    expect(all.slice(2).sort()).toEqual([S.a, S.c].sort());
    expect((await seam.subjectsAcrossOperators(VIEWER.seated, { ...P, attention: true }, page)).rows.map((row) => row.subject)).toEqual([S.d, S.b]);
  });

  it("one job for its act's page: the job and its subject's steps first to last; nothing for an id no job has, or a reader with no seat", async () => {
    const read = await seam.jobForAct(VIEWER.seated, JOB.a1);
    expect(read?.job).toMatchObject({ id: JOB.a1, standing: "retired", subject: S.a });
    expect(read?.steps.map((step) => [step.id, step.standing])).toEqual([
      [JOB.settleA, "done"],
      [JOB.a1, "retired"],
    ]);
    expect(await seam.jobForAct(VIEWER.seated, "not-a-uuid")).toBeNull();
    expect(await seam.jobForAct(VIEWER.seated, nid("0003", "ff"))).toBeNull();
    expect(await seam.jobForAct(VIEWER.unseated, JOB.a1), "the console's read, admitted by the seat alone").toBeNull();
  });
});
