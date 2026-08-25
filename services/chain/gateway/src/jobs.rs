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
    /// The command's own parameters (C29). See `chain_jobs.params`.
    pub params: Option<serde_json::Value>,
}

/// Claims the oldest queued job of a kind, or `None`.
///
/// TWO STEPS, AND THAT IS THE RULING'S SHAPE (#103): *discovery is cross-tenant;
/// action is tenant-scoped.*
///
///   1. **Discover** — a plain SELECT, which `chain_jobs_service_drain` permits
///      across tenants because a queue must be visible to its drain. This is
///      where the worker LEARNS the tenant id; it is a column on the row, and
///      there is no other way to know it.
///   2. **Claim** — a conditional UPDATE inside `with_tenant`, using the id just
///      learned. The drain policy is `FOR SELECT` only, so this write is
///      governed by the tenant policy exactly as every other write is.
///
/// The first draft was one statement, and it did not work: the inner SELECT
/// found the row and the outer UPDATE matched nothing, because an un-contexted
/// UPDATE is filtered by the tenant policy. That failure is the narrowing doing
/// its job — the service can see the whole queue and can still only write inside
/// a tenant.
///
/// STILL ATOMIC, despite being two statements. The UPDATE carries
/// `and state = 'queued'`, so if another worker claimed the row in between, this
/// one affects zero rows and returns `None` rather than double-submitting.
pub async fn claim(db: &ChainDb, kind: &str) -> Result<Option<Job>> {
    // Step 1 — discovery, cross-tenant.
    let Some(candidate) = sqlx::query(
        "select id, tenant_id from chain_jobs
          where kind = $1
            and state = 'queued'
            and (next_attempt_at is null or next_attempt_at <= now())
          order by created_at
          limit 1",
    )
    .bind(kind)
    .fetch_optional(db.untenanted_pool())
    .await
    .context("discover a queued job")?
    else {
        return Ok(None);
    };

    let id: Uuid = candidate.get("id");
    let tenant_id: Uuid = candidate.get("tenant_id");

    // Step 2 — the claim, inside the tenant the row named.
    let kind = kind.to_string();
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            let row = sqlx::query(
                "update chain_jobs
                    set state = 'running',
                        attempts = attempts + 1,
                        last_attempt_at = now()
                  where id = $1
                    and state = 'queued'
              returning id, tenant_id, kind, domain_ref, attempts, params",
            )
            .bind(id)
            .fetch_optional(&mut **tx)
            .await
            .context("claim the discovered job")?;

            let _ = kind;
            Ok(row.map(|r| Job {
                id: r.get("id"),
                tenant_id: r.get("tenant_id"),
                kind: r.get("kind"),
                domain_ref: r.get("domain_ref"),
                attempts: r.get("attempts"),
                params: r.get("params"),
            }))
        })
    })
    .await
}

/// Marks a claimed job done.
pub async fn done(db: &ChainDb, job: &Job) -> Result<()> {
    let id = job.id;
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_jobs set state = 'done', last_error = null where id = $1")
                .bind(id)
                .execute(&mut **tx)
                .await
                .context("mark job done")?;
            Ok(())
        })
    })
    .await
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
    let id = job.id;
    let why = why.to_string();
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_jobs
                    set state = 'failed',
                        last_error = $2,
                        next_attempt_at = now() + make_interval(secs => $3)
                  where id = $1",
            )
            .bind(id)
            .bind(&why)
            .bind(backoff_seconds as f64)
            .execute(&mut **tx)
            .await
            .context("mark job failed")?;
            Ok(())
        })
    })
    .await
}

/// Re-queues a failed job whose backoff has elapsed.
///
/// SEPARATE FROM `claim`, deliberately. A `claim` that also picked up `failed`
/// rows would make "failed" mean "will be retried forever", and the state would
/// stop distinguishing anything. A job becomes eligible again only by this
/// call, which is a decision rather than a default.
pub async fn requeue_due(db: &ChainDb) -> Result<u64> {
    // Same two-step shape as `claim`, for the same reason: discovery is
    // cross-tenant and the write is not.
    let due = sqlx::query(
        "select id, tenant_id from chain_jobs
          where state = 'failed'
            and next_attempt_at is not null
            and next_attempt_at <= now()",
    )
    .fetch_all(db.untenanted_pool())
    .await
    .context("discover due jobs")?;

    let mut requeued = 0u64;
    for row in due {
        let id: Uuid = row.get("id");
        let tenant_id: Uuid = row.get("tenant_id");
        let n = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let r = sqlx::query(
                        "update chain_jobs set state = 'queued' where id = $1 and state = 'failed'",
                    )
                    .bind(id)
                    .execute(&mut **tx)
                    .await?;
                    Ok(r.rows_affected())
                })
            })
            .await?;
        requeued += n;
    }
    Ok(requeued)
}
