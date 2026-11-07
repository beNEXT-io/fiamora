/**
 * SPEC-0005 CHAIN CHORE 5 — THE TWO DOORS, AND THEIR DECOYS (the order's stop
 * 2; addendum 1, B, C; migrations 0068–0069).
 *
 * `platform_retry_job` and `platform_retire_job` are SECURITY DEFINER doors a
 * platform seat walks through to act on a STOPPED job — `failed`, no retry
 * scheduled, not a `mediate` — with a reason. The app holds no write on
 * `chain_job_acts` and no UPDATE on `chain_jobs`: the doors are the one way
 * in, and these tests stand at them.
 *
 * EVERY CALL IN A TRANSACTION THAT ALWAYS ROLLS BACK (rule 10). The refusal IS
 * the assertion, so the attempt has to be made — and a door that regressed
 * would WRITE: a copy of a job, an act. So each call runs inside its own
 * transaction as the app role, reads what it needs there, and rolls back; the
 * file's sweep then asserts it left ZERO rows of its own beyond what it
 * planted.
 *
 * The decoys (rule 20 — each refused case beside the admitted one it differs
 * from by one fact):
 *   - three callers who may not act: an unseated person, a revoked seat, and
 *     nobody at all — refused by both doors, `no_seat`;
 *   - five jobs that are not stopped: a retry due, a done job, a queued one, a
 *     `mediate`'s yield, and an id no job has — `not_stopped`;
 *   - a reason of nine characters — `reason`;
 *   - a stopped `settle` beside a DONE twin of the same reference — retry
 *     refused `superseded`, retire admitted (addendum 1, C);
 *   - a stopped `claim` beside a twin FAILING WITH A RETRY SCHEDULED — live,
 *     since `requeue-due` brings it back to queued, where a copy beside it
 *     would meet the idempotency key and abort the requeue's pass: retry
 *     refused `superseded`, retire admitted (the review before the PR); and
 *     its pair, a stopped `revert` beside a STOPPED twin — nothing live, retry
 *     admitted;
 *   - a stopped `affirm` RETRIED: the copy its source's kind, reference and
 *     params, queued, zero attempts; the act naming the actor, the copy and
 *     the reason; the source untouched;
 *   - a stopped `tokenize` RETIRED: the act alone, the source untouched, no
 *     copy;
 *   - a second act on either — `already_acted`, and the table's own unique
 *     beneath the door's check.
 *
 * This file's own namespace (rule 27): tenant, users and job ids `c5ac0000-…`;
 * every reference begins `c5ac`, and nothing else in the suite does — asserted
 * before anything is planted.
 */
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appPool, ownerPool } from "@/db/__tests__/helpers";

const nid = (group: string, n: string) => `c5ac0000-${group}-4000-8000-0000000000${n}`;
const T = nid("0001", "01");
const PERSON = { seated: nid("0002", "01"), unseated: nid("0002", "02"), revoked: nid("0002", "03") };
const JOB = {
  affirm: nid("0003", "01"),
  tokenize: nid("0003", "02"),
  retryDue: nid("0003", "03"),
  done: nid("0003", "04"),
  queued: nid("0003", "05"),
  mediate: nid("0003", "06"),
  settle: nid("0003", "07"),
  settleTwin: nid("0003", "08"),
  claim: nid("0003", "09"),
  claimFailing: nid("0003", "0a"),
  revert: nid("0003", "0b"),
  revertStopped: nid("0003", "0c"),
  nobody: nid("0003", "ff"),
};
const REASON = "the node is back; run it again";
const NINE = "too short";

let owner: Pool;
let app: Pool;

async function sweep(): Promise<void> {
  await owner.query(`delete from chain_job_acts where tenant_id = $1`, [T]);
  await owner.query(`delete from chain_jobs where tenant_id = $1`, [T]);
  await owner.query(`delete from platform_seats where user_id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from users where id = any($1::uuid[])`, [Object.values(PERSON)]);
  await owner.query(`delete from tenants where id = $1`, [T]);
}

/** One job as the gateway leaves it; a stopped one is `failed` with no retry, the cap's line its record. */
async function plant(id: string, kind: string, domainRef: string, state: string, next: string | null, error: string | null) {
  await owner.query(
    `insert into chain_jobs (id, tenant_id, kind, domain_ref, params, state, attempts, last_attempt_at, next_attempt_at, last_error)
     values ($1, $2, $3, $4, $5::jsonb, $6, $7, now() - interval '1 hour', now() + $8::interval, $9)`,
    [id, T, kind, domainRef, JSON.stringify({ planted: "cc5", kind }), state, state === "queued" ? 0 : 24, next, error],
  );
}

/** A transaction as the app role, `app.user_id` set (or not), that ALWAYS rolls back (rule 10). */
async function asPerson<R>(userId: string | null, read: (client: PoolClient) => Promise<R>): Promise<R> {
  const client = await app.connect();
  try {
    await client.query("begin");
    if (userId !== null) await client.query("select set_config('app.user_id', $1, true)", [userId]);
    return await read(client);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

type Door = "platform_retry_job" | "platform_retire_job";
/** A door's answer: `admitted`, or the one word it refused with. */
const answer = (userId: string | null, door: Door, jobId: string, reason = REASON) =>
  asPerson(userId, async (client) => {
    try {
      await client.query(`select ${door}($1::uuid, $2)`, [jobId, reason]);
      return "admitted";
    } catch (error) {
      return (error as { message: string }).message;
    }
  });

beforeAll(async () => {
  owner = ownerPool();
  app = appPool();
  await sweep();
  const { rows } = await owner.query(`select count(*)::int as n from chain_jobs where domain_ref like 'c5ac%'`);
  expect(rows, "THE PARTITION (rule 27): no other file's reference begins c5ac").toEqual([{ n: 0 }]);
  await owner.query(`insert into tenants (id, name, slug) values ($1, 'Chain Chore Five Acts', 'cc5-job-acts')`, [T]);
  await owner.query(`insert into users (id, email) values ($1, 'seated@cc5-acts.invalid'), ($2, 'unseated@cc5-acts.invalid'), ($3, 'revoked@cc5-acts.invalid')`, [
    PERSON.seated,
    PERSON.unseated,
    PERSON.revoked,
  ]);
  await owner.query(`insert into platform_seats (user_id, note) values ($1, 'the chain chore 5 doors test')`, [PERSON.seated]);
  await owner.query(
    `insert into platform_seats (user_id, granted_by, note, revoked_at, revoked_by, revoke_note)
     values ($1, $2, 'the chain chore 5 doors test', now(), $2, 'left the platform team')`,
    [PERSON.revoked, PERSON.seated],
  );
  const STOPPED = "stopped after 24 attempts: NodeUnreachable";
  await plant(JOB.affirm, "affirm", "c5ac00a0-0000-4000-8000-000000000001:issuer", "failed", null, STOPPED);
  await plant(JOB.tokenize, "tokenize", "c5ac00b0-0000-4000-8000-000000000001", "failed", null, STOPPED);
  await plant(JOB.retryDue, "tokenize", "c5ac00c0-0000-4000-8000-000000000001", "failed", "8 minutes", "NodeUnreachable");
  await plant(JOB.done, "tokenize", "c5ac00d0-0000-4000-8000-000000000001", "done", null, null);
  await plant(JOB.queued, "tokenize", "c5ac00e0-0000-4000-8000-000000000001", "queued", null, null);
  await plant(JOB.mediate, "mediate", "c5ac00f0-0000-4000-8000-000000000001:verdict", "failed", null, "mediate job yields — a person's hand");
  // THE LIVE TWIN (addendum 1, C): a stopped settle, and a done one of the same reference its producer raised after
  // the stop — the partial index admits it because the first is failed.
  await plant(JOB.settle, "settle", "c5ac0100-0000-4000-8000-000000000001", "failed", null, STOPPED);
  await plant(JOB.settleTwin, "settle", "c5ac0100-0000-4000-8000-000000000001", "done", null, null);
  // THE FAILING TWIN (the review before the PR): failed WITH a retry scheduled is live — `requeue-due` brings it back.
  // And its pair, a STOPPED twin: two stopped rows of one reference, nothing live beside either.
  await plant(JOB.claim, "claim", "c5ac0110-0000-4000-8000-000000000001", "failed", null, STOPPED);
  await plant(JOB.claimFailing, "claim", "c5ac0110-0000-4000-8000-000000000001", "failed", "8 minutes", "NodeUnreachable");
  await plant(JOB.revert, "revert", "c5ac0120-0000-4000-8000-000000000001", "failed", null, STOPPED);
  await plant(JOB.revertStopped, "revert", "c5ac0120-0000-4000-8000-000000000001", "failed", null, STOPPED);
});

afterAll(async () => {
  try {
    // ZERO ROWS OF ITS OWN (rule 10): every door call rolled back, so the jobs are the twelve planted and no act stands.
    const { rows } = await owner.query(
      `select (select count(*) from chain_jobs where tenant_id = $1)::int as jobs,
              (select count(*) from chain_job_acts where tenant_id = $1)::int as acts`,
      [T],
    );
    expect(rows, "every door call rolled back: the planted jobs and no act").toEqual([{ jobs: 12, acts: 0 }]);
    await sweep();
    const left = await owner.query(
      `select (select count(*) from tenants where id::text like 'c5ac0000-%')::int as tenants,
              (select count(*) from users where id::text like 'c5ac0000-%')::int as users,
              (select count(*) from chain_jobs where domain_ref like 'c5ac%')::int as jobs`,
    );
    expect(left.rows, "this file leaves nothing behind").toEqual([{ tenants: 0, users: 0, jobs: 0 }]);
  } finally {
    await owner.end();
    await app.end();
  }
});

describe("chain chore 5 — the doors: a platform seat retries or retires a STOPPED job with a reason, and nothing else gets through", () => {
  it("three callers who may not act — unseated, revoked, nobody — refused by both doors, no_seat", async () => {
    for (const door of ["platform_retry_job", "platform_retire_job"] as const) {
      expect([await answer(PERSON.unseated, door, JOB.affirm), await answer(PERSON.revoked, door, JOB.affirm), await answer(null, door, JOB.affirm)], door).toEqual([
        "no_seat",
        "no_seat",
        "no_seat",
      ]);
    }
  });

  it("a job that is not stopped — a retry due, done, queued, a mediate's yield, no job at all — refused by both, not_stopped", async () => {
    for (const door of ["platform_retry_job", "platform_retire_job"] as const) {
      const answers = [];
      for (const job of [JOB.retryDue, JOB.done, JOB.queued, JOB.mediate, JOB.nobody]) answers.push(await answer(PERSON.seated, door, job));
      expect(answers, door).toEqual(["not_stopped", "not_stopped", "not_stopped", "not_stopped", "not_stopped"]);
    }
  });

  it("a reason of nine characters — refused by both, reason; the stopped job admitted with ten", async () => {
    expect(NINE.length).toBe(9);
    expect([await answer(PERSON.seated, "platform_retry_job", JOB.affirm, NINE), await answer(PERSON.seated, "platform_retire_job", JOB.tokenize, NINE)]).toEqual([
      "reason",
      "reason",
    ]);
    expect(await answer(PERSON.seated, "platform_retire_job", JOB.tokenize, "ten chars.")).toBe("admitted");
  });

  it("a stopped settle beside a done twin of its reference — retry refused, superseded; retire admitted (addendum 1, C)", async () => {
    expect(await answer(PERSON.seated, "platform_retry_job", JOB.settle)).toBe("superseded");
    expect(await answer(PERSON.seated, "platform_retire_job", JOB.settle)).toBe("admitted");
  });

  it("a stopped claim beside a twin FAILING WITH A RETRY — live, since requeue-due brings it back: retry refused, superseded; retire admitted. Beside a STOPPED twin, nothing is live: retry admitted", async () => {
    expect(await answer(PERSON.seated, "platform_retry_job", JOB.claim)).toBe("superseded");
    expect(await answer(PERSON.seated, "platform_retire_job", JOB.claim)).toBe("admitted");
    expect(await answer(PERSON.seated, "platform_retry_job", JOB.revert)).toBe("admitted");
  });

  it("a stopped affirm RETRIED: a new row, its source's kind, reference and params, queued with nothing counted; the act names the actor, the copy and the reason; the source untouched", async () => {
    const seen = await asPerson(PERSON.seated, async (client) => {
      const { rows } = await client.query<{ id: string }>(`select platform_retry_job($1::uuid, $2) as id`, [JOB.affirm, `  ${REASON}  `]);
      const copyId = rows[0]?.id ?? "";
      const job = async (id: string) =>
        (
          await client.query(
            `select kind, domain_ref, params, settlement_id, state, attempts, deferrals, next_attempt_at, last_attempt_at, last_error from chain_jobs where id = $1`,
            [id],
          )
        ).rows[0];
      const acts = (await client.query(`select job_id, act, retried_as, by_user_id, reason from chain_job_acts where tenant_id = $1`, [T])).rows;
      const second = await client.query(`savepoint again`).then(async () => {
        try {
          await client.query(`select platform_retire_job($1::uuid, $2)`, [JOB.affirm, REASON]);
          return "admitted";
        } catch (error) {
          await client.query(`rollback to savepoint again`);
          return (error as { message: string }).message;
        }
      });
      return { copyId, copy: await job(copyId), source: await job(JOB.affirm), acts, second };
    });
    expect(seen.copyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(seen.copyId).not.toBe(JOB.affirm);
    expect(seen.copy).toEqual({
      kind: "affirm",
      domain_ref: "c5ac00a0-0000-4000-8000-000000000001:issuer",
      params: { planted: "cc5", kind: "affirm" },
      settlement_id: null,
      state: "queued",
      attempts: 0,
      deferrals: 0,
      next_attempt_at: null,
      last_attempt_at: null,
      last_error: null,
    });
    expect(seen.source).toMatchObject({ state: "failed", attempts: 24, next_attempt_at: null, last_error: "stopped after 24 attempts: NodeUnreachable" });
    // THE REASON TRIMMED, as the seats' acts trim theirs.
    expect(seen.acts).toEqual([{ job_id: JOB.affirm, act: "retry", retried_as: seen.copyId, by_user_id: PERSON.seated, reason: REASON }]);
    expect(seen.second, "a second act on a retried job").toBe("already_acted");
  });

  it("a stopped tokenize RETIRED: the act alone — no copy, the source as the worker left it; a second act refused", async () => {
    const seen = await asPerson(PERSON.seated, async (client) => {
      await client.query(`select platform_retire_job($1::uuid, $2)`, [JOB.tokenize, REASON]);
      const source = (await client.query(`select state, attempts, next_attempt_at, last_error from chain_jobs where id = $1`, [JOB.tokenize])).rows[0];
      const twins = (await client.query(`select count(*)::int as n from chain_jobs where kind = 'tokenize' and domain_ref = $1`, ["c5ac00b0-0000-4000-8000-000000000001"])).rows[0];
      const acts = (await client.query(`select job_id, act, retried_as, by_user_id, reason from chain_job_acts where tenant_id = $1`, [T])).rows;
      await client.query(`savepoint again`);
      const second = [];
      for (const door of ["platform_retire_job", "platform_retry_job"]) {
        try {
          await client.query(`select ${door}($1::uuid, $2)`, [JOB.tokenize, REASON]);
          second.push("admitted");
        } catch (error) {
          await client.query(`rollback to savepoint again`);
          second.push((error as { message: string }).message);
        }
      }
      return { source, twins, acts, second };
    });
    expect(seen.source).toEqual({ state: "failed", attempts: 24, next_attempt_at: null, last_error: "stopped after 24 attempts: NodeUnreachable" });
    expect(seen.twins, "no copy").toEqual({ n: 1 });
    expect(seen.acts).toEqual([{ job_id: JOB.tokenize, act: "retire", retried_as: null, by_user_id: PERSON.seated, reason: REASON }]);
    expect(seen.second, "a retired job is final").toEqual(["already_acted", "already_acted"]);
  });

  it("ONE ACT PER JOB IS THE TABLE'S OWN, beneath the door's check — a second row refused by the unique (as the owner, rolled back)", async () => {
    const client = await owner.connect();
    try {
      await client.query("begin");
      const insert = (act: string) =>
        client.query(`insert into chain_job_acts (tenant_id, job_id, act, by_user_id, reason) values ($1, $2, $3, $4, $5)`, [T, JOB.tokenize, act, PERSON.seated, REASON]);
      await insert("retire");
      await expect(insert("retire")).rejects.toMatchObject({ constraint: "chain_job_acts_job_key" });
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});
