/**
 * SPEC-0005 CHAIN CHORE 5 — THE CONSOLE'S TWO ACTS, AS THE MODULE TAKES THEM (the order's stop 3 (d); addendum 1, C, F):
 * `retryJob` and `retireJob` — the console's seat resolved, the request held (an id that is a uuid, a reason at the
 * floor), the door through the seam, its word as one typed refusal, `JobActRefusal`: `not_stopped` (with `acted` where
 * an act already stands), `reason`, `superseded`. And `readJobForAct`, the act page's read — null for a job not
 * stopped or acted on (addendum 1, F) — and `readJobActBanner`, the jobs page's banner's.
 *
 * These acts COMMIT — they are the product's own writes, made the way a page makes them. So the file plants its own
 * operator, sweeps everything it made (acts first, then jobs) and asserts it left nothing behind. The doors' refusals
 * proper, each in a transaction that rolls back, are `modules/chain/__tests__/job-acts.test.ts`'.
 *
 * This file's own namespace (rule 27): tenant, users and job ids `c5ae0000-…`; every reference begins `c5ae`.
 */
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerPool } from "@/db/__tests__/helpers";
import { ConsoleRefusal, JobActRefusal, listJobs, readJobActBanner, readJobForAct, retireJob, retryJob } from "../index";

const nid = (group: string, n: string) => `c5ae0000-${group}-4000-8000-0000000000${n}`;
const T = nid("0001", "01");
const SLUG = "cc5-act-console";
const PERSON = { seated: nid("0002", "01"), unseated: nid("0002", "02") };
const JOB = {
  tokenize: nid("0003", "01"),
  affirm: nid("0003", "02"),
  done: nid("0003", "03"),
  settle: nid("0003", "04"),
  settleTwin: nid("0003", "05"),
};
const REASON = "the node is back and the data is right";
const STOPPED_LINE = "stopped after 24 attempts: NodeUnreachable";

let owner: Pool;

async function sweep(): Promise<void> {
  await owner.query(`delete from chain_job_acts where tenant_id = $1`, [T]);
  await owner.query(`delete from chain_jobs where tenant_id = $1`, [T]);
  await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from tenants where id = $1`, [T]);
}

async function plant(id: string, kind: string, domainRef: string, state: string) {
  await owner.query(
    `insert into chain_jobs (id, tenant_id, kind, domain_ref, state, attempts, last_attempt_at, next_attempt_at, last_error)
     values ($1, $2, $3, $4, $5, 24, now() - interval '1 hour', null, $6)`,
    [id, T, kind, domainRef, state, state === "failed" ? STOPPED_LINE : null],
  );
}

/** The refusal an act throws, as `[name, code, acted]` — or `admitted`. */
async function refusalOf(act: Promise<unknown>): Promise<unknown> {
  try {
    await act;
    return "admitted";
  } catch (error) {
    if (error instanceof JobActRefusal) return ["JobActRefusal", error.code, error.acted];
    if (error instanceof ConsoleRefusal) return ["ConsoleRefusal"];
    throw error;
  }
}

beforeAll(async () => {
  owner = ownerPool();
  await sweep();
  const { rows } = await owner.query(`select count(*)::int as n from chain_jobs where domain_ref like 'c5ae%'`);
  expect(rows, "THE PARTITION (rule 27): no other file's reference begins c5ae").toEqual([{ n: 0 }]);
  await owner.query(`insert into tenants (id, name, slug) values ($1, 'Chain Chore Five Console', $2)`, [T, SLUG]);
  await owner.query(`insert into users (id, email) values ($1, 'seated@cc5-console.invalid'), ($2, 'unseated@cc5-console.invalid')`, [PERSON.seated, PERSON.unseated]);
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the chain chore 5 console test')`, [PERSON.seated]);
  await plant(JOB.tokenize, "tokenize", "c5ae00a0-0000-4000-8000-000000000001", "failed");
  await plant(JOB.affirm, "affirm", "c5ae00b0-0000-4000-8000-000000000001:issuer", "failed");
  await plant(JOB.done, "tokenize", "c5ae00c0-0000-4000-8000-000000000001", "done");
  await plant(JOB.settle, "settle", "c5ae00d0-0000-4000-8000-000000000001", "failed");
  await plant(JOB.settleTwin, "settle", "c5ae00d0-0000-4000-8000-000000000001", "done");
});

afterAll(async () => {
  try {
    await sweep();
    const { rows } = await owner.query(
      `select (select count(*) from tenants where id::text like 'c5ae0000-%')::int as tenants,
              (select count(*) from users where id::text like 'c5ae0000-%')::int as users,
              (select count(*) from chain_jobs where domain_ref like 'c5ae%')::int as jobs,
              (select count(*) from chain_job_acts where tenant_id = $1)::int as acts`,
      [T],
    );
    expect(rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0, acts: 0 }]);
  } finally {
    await owner.end();
  }
});

describe("chain chore 5 — the console's two acts and the act page's read", () => {
  it("refused before the door: a person with no seat, the console's one refusal; an id that is no uuid, not_stopped; a reason under the floor, reason", async () => {
    expect(await refusalOf(retryJob(PERSON.unseated, { jobId: JOB.affirm, reason: REASON }))).toEqual(["ConsoleRefusal"]);
    expect(await refusalOf(retryJob(PERSON.seated, { jobId: "not-a-job", reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", false]);
    expect(await refusalOf(retireJob(PERSON.seated, { jobId: JOB.tokenize, reason: "  too short  " }))).toEqual(["JobActRefusal", "reason", false]);
  });

  it("refused by the door, by name: a done job, not_stopped; a stopped settle beside a done twin, retry superseded", async () => {
    expect(await refusalOf(retryJob(PERSON.seated, { jobId: JOB.done, reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", false]);
    expect(await refusalOf(retireJob(PERSON.seated, { jobId: JOB.done, reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", false]);
    expect(await refusalOf(retryJob(PERSON.seated, { jobId: JOB.settle, reason: REASON }))).toEqual(["JobActRefusal", "superseded", false]);
  });

  it("the act page's read: a stopped job named as the jobs page names it, with its operator and no act; a job that is not stopped, nothing", async () => {
    const read = await readJobForAct(PERSON.seated, JOB.affirm);
    expect(read?.job).toMatchObject({ id: JOB.affirm, standing: "stopped", act: null, operator: { name: "Chain Chore Five Console", slug: SLUG } });
    expect(read?.job.about).toEqual({ kind: "settlement", id: "c5ae00b0-0000-4000-8000-000000000001", assetName: null });
    expect(await readJobForAct(PERSON.seated, JOB.done)).toBeNull();
    expect(await readJobForAct(PERSON.seated, "not-a-job")).toBeNull();
    await expect(readJobForAct(PERSON.unseated, JOB.affirm)).rejects.toBeInstanceOf(ConsoleRefusal);
    // NO BANNER BEFORE AN ACT: a stopped job is neither retired nor any job's copy.
    expect(await readJobActBanner(PERSON.seated, "retire", JOB.affirm)).toBeNull();
    expect(await readJobActBanner(PERSON.seated, "retry", JOB.affirm)).toBeNull();
  });

  it("RETRY: the new job's id, queued under the same reference; the old one reads retried, its act naming the person and the reason, trimmed; its act page has nothing to draw (addendum 1, F); a second act refused, not_stopped and acted", async () => {
    const { retriedAs } = await retryJob(PERSON.seated, { jobId: JOB.affirm, reason: `  ${REASON}  ` });
    expect(retriedAs).toMatch(/^[0-9a-f-]{36}$/);
    expect(await readJobForAct(PERSON.seated, JOB.affirm), "a retried job has no act to take").toBeNull();
    const jobs = await listJobs(PERSON.seated, { operatorSlug: SLUG, subject: "c5ae00b0-0000-4000-8000-000000000001", page: 1 });
    expect(jobs.rows.map((row) => [row.id, row.standing, row.attempts])).toEqual(
      expect.arrayContaining([
        [retriedAs, "queued", 0],
        [JOB.affirm, "retried", 24],
      ]),
    );
    expect(jobs.rows.find((row) => row.id === JOB.affirm)).toMatchObject({
      act: { act: "retry", retriedAs, reason: REASON, byUserId: PERSON.seated },
      actor: { email: "seated@cc5-console.invalid" },
    });
    // THE BANNER BY THE NEW JOB'S ID — and only by it: the source's id is no copy, so `retry` names nothing by it.
    expect(await readJobActBanner(PERSON.seated, "retry", retriedAs)).toEqual({
      about: { kind: "settlement", id: "c5ae00b0-0000-4000-8000-000000000001", assetName: null },
      operator: { name: "Chain Chore Five Console", slug: SLUG },
    });
    expect(await readJobActBanner(PERSON.seated, "retry", JOB.affirm)).toBeNull();
    expect(await readJobActBanner(PERSON.seated, "retire", retriedAs), "a copy is not retired").toBeNull();
    expect(await refusalOf(retryJob(PERSON.seated, { jobId: JOB.affirm, reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", true]);
    expect(await refusalOf(retireJob(PERSON.seated, { jobId: JOB.affirm, reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", true]);
  });

  it("RETIRE: the act alone — the job reads retired, its act and person on the row; its act page has nothing to draw; the banner by its id; a second act refused, acted; retire stays open on a stopped job with a live twin", async () => {
    expect(await refusalOf(retireJob(PERSON.seated, { jobId: JOB.tokenize, reason: REASON }))).toBe("admitted");
    expect(await readJobForAct(PERSON.seated, JOB.tokenize), "a retired job has no act to take").toBeNull();
    const jobs = await listJobs(PERSON.seated, { operatorSlug: SLUG, subject: "c5ae00a0-0000-4000-8000-000000000001", page: 1 });
    expect(jobs.rows.find((row) => row.id === JOB.tokenize)).toMatchObject({
      standing: "retired",
      act: { act: "retire", retriedAs: null },
      actor: { email: "seated@cc5-console.invalid" },
    });
    expect(await readJobActBanner(PERSON.seated, "retire", JOB.tokenize)).toMatchObject({ operator: { name: "Chain Chore Five Console", slug: SLUG } });
    expect(await readJobActBanner(PERSON.seated, "retry", JOB.tokenize), "a retired job is no copy").toBeNull();
    expect(await readJobActBanner(PERSON.seated, "retire", "c5ae0000-ffff-4000-8000-000000000000"), "a stranger's id, silent").toBeNull();
    expect(await refusalOf(retryJob(PERSON.seated, { jobId: JOB.tokenize, reason: REASON }))).toEqual(["JobActRefusal", "not_stopped", true]);
    expect(await refusalOf(retireJob(PERSON.seated, { jobId: JOB.settle, reason: REASON }))).toBe("admitted");
  });
});
