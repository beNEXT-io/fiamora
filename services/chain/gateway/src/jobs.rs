//! DRAINING THE OUTBOX — SPEC-0004 C25, C30, and the other half of migration 0027.
//!
//! The app writes intent to `chain_jobs` in its own transaction and returns; this
//! is what picks the intent up. Those are two processes and two transactions on
//! purpose — "tokenize succeeds with the sidecar dead" is the outbox pattern's
//! acceptance test, and it only means something because nothing here runs
//! inside the app's request.
//!
//! # What the service may and may not do to a job
//!
//! `fiamora_chain` holds `SELECT`, `INSERT` and `UPDATE` on `chain_jobs`; the app
//! holds `INSERT` alone. So the state machine `queued → running → done | failed`
//! belongs entirely to this process, and the app cannot move a job even by
//! accident. That is C23 as a grant rather than a convention.
//!
//! # Claiming, and why it is a single statement
//!
//! `update … set state = 'running' … where state = 'queued' … returning` claims
//! atomically. A read-then-write would let two workers claim the same job
//! between the two statements, and the second would submit a duplicate extrinsic
//! — paying a fee to discover the pallet's own idempotency.
//!
//! `for update skip locked` is deliberately absent: there is one worker today,
//! and the conditional update is already correct for many. It goes in when a
//! second worker does, not before.

use anyhow::{Context, Result};
use sqlx::Row;
use uuid::Uuid;

use crate::db::ChainDb;

/// A claimed unit of work.
#[derive(Debug, Clone)]
pub struct Job {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub kind: String,
    pub domain_ref: String,
    pub attempts: i32,
}

/// Claims the oldest queued job of a kind, or `None`.
///
/// UNTENANTED BY NECESSITY, and this is the one place that is correct. A worker
/// does not know which tenant has work until it looks, so it cannot set the
/// tenant context first — the context comes FROM the row. Everything the job
/// then does runs inside `with_tenant` using the id this returns.
///
/// That is safe because the query names no tenant-scoped data beyond the job
/// itself, and unsafe to imitate: any read of the other six tables without a
/// context returns nothing, silently.
pub async fn claim(db: &ChainDb, kind: &str) -> Result<Option<Job>> {
    let row = sqlx::query(
        "update chain_jobs
            set state = 'running',
                attempts = attempts + 1,
                last_attempt_at = now()
          where id = (
                select id from chain_jobs
                 where kind = $1
                   and state = 'queued'
                   and (next_attempt_at is null or next_attempt_at <= now())
                 order by created_at
                 limit 1
          )
      returning id, tenant_id, kind, domain_ref, attempts",
    )
    .bind(kind)
    .fetch_optional(db.untenanted_pool())
    .await
    .context("claim a job")?;

    Ok(row.map(|r| Job {
        id: r.get("id"),
        tenant_id: r.get("tenant_id"),
        kind: r.get("kind"),
        domain_ref: r.get("domain_ref"),
        attempts: r.get("attempts"),
    }))
}

/// Marks a claimed job done.
pub async fn done(db: &ChainDb, job: &Job) -> Result<()> {
    sqlx::query("update chain_jobs set state = 'done', last_error = null where id = $1")
        .bind(job.id)
        .execute(db.untenanted_pool())
        .await
        .context("mark job done")?;
    Ok(())
}

/// Marks a claimed job failed, recording why.
///
/// `last_error` holds "a typed refusal code or a fault sentinel" (the column's
/// own note). Whatever is written here is read by a person with `psql`, so it
/// carries the message and not a stack.
///
/// BACKS OFF RATHER THAN SPINNING. A job that failed because the node was
/// unreachable will fail again a second later, and a worker that retried
/// immediately would burn attempts and fees against a chain that is down.
pub async fn failed(db: &ChainDb, job: &Job, why: &str) -> Result<()> {
    // Exponential, capped. Attempt 1 waits 30s, attempt 5 waits 8 minutes, and
    // it stops growing there — a queue that backs off for an hour is a queue
    // nobody notices has stopped.
    let backoff_seconds = 30_i64 * 2_i64.pow((job.attempts.max(1) as u32 - 1).min(4));
    sqlx::query(
        "update chain_jobs
            set state = 'failed',
                last_error = $2,
                next_attempt_at = now() + make_interval(secs => $3)
          where id = $1",
    )
    .bind(job.id)
    .bind(why)
    .bind(backoff_seconds as f64)
    .execute(db.untenanted_pool())
    .await
    .context("mark job failed")?;
    Ok(())
}

/// Re-queues a failed job whose backoff has elapsed.
///
/// SEPARATE FROM `claim`, deliberately. A `claim` that also picked up `failed`
/// rows would make "failed" mean "will be retried forever", and the state would
/// stop distinguishing anything. A job becomes eligible again only by this
/// call, which is a decision rather than a default.
pub async fn requeue_due(db: &ChainDb) -> Result<u64> {
    let result = sqlx::query(
        "update chain_jobs
            set state = 'queued'
          where state = 'failed'
            and next_attempt_at is not null
            and next_attempt_at <= now()",
    )
    .execute(db.untenanted_pool())
    .await
    .context("requeue due jobs")?;
    Ok(result.rows_affected())
}
