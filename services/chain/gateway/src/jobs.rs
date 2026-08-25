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

/// Reads the supply a `tokenize` job carries — the worker's half of the
/// outbox's type contract.
///
/// EXTRACTED SO IT CAN BE TESTED WITHOUT A CHAIN. It lived inline in the job
/// runner, where the only way to exercise it was a full burst — which is how a
/// type disagreement survived: the producer's contract test asserted the row's
/// shape, and nothing asserted that the consumer could read it. A contract test
/// on one side of a channel does not make the other side agree with it.
pub fn supply_from(params: Option<&serde_json::Value>) -> Result<i64> {
    let raw = params.and_then(|p| p.get("supply")).context(
        "job has no supply in params — tokenize is an operator act CARRYING a supply (C9), \
             and an outbox row without it is half a command",
    )?;
    let supply: i64 = raw
        .as_str()
        .context(
            "params.supply must be a JSON string (iron rule 1: integers or strings, never floats)",
        )?
        .parse()
        .context("params.supply is not a whole number")?;
    Ok(supply)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// THE COMMITTED CONTRACT, read by both sides — C55 re-aimed (#105).
    ///
    /// The same file `seam.test.ts` asserts `enqueue` writes. One fact in one
    /// place, in a format both languages read — the shape `server-error.json`
    /// already uses for the sentinel, and exactly what was missing when the two
    /// sides disagreed about whether `supply` was a string or a number.
    ///
    /// A path rather than `include_str!` because the file lives in `apps/web`;
    /// the test says so plainly if it moves.
    fn committed_contract() -> serde_json::Value {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../apps/web/src/modules/chain/__tests__/fixtures/job-row.json");
        let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
            panic!(
                "the committed job-row contract is unreadable at {}: {e}. \
                 Both sides read this file; if it moved, both sides must know.",
                path.display()
            )
        });
        serde_json::from_str(&text).expect("job-row.json is not valid JSON")
    }

    #[test]
    fn reads_the_supply_from_the_committed_contract() {
        // THE CONSUMER'S WITNESS. Not a hand-written copy of what the producer
        // emits — the producer's own committed shape, so a change to it fails
        // here rather than in production.
        let contract = committed_contract();
        let params = contract.get("params").expect("the contract carries params");
        assert_eq!(supply_from(Some(params)).unwrap(), 1000);
    }

    #[test]
    fn the_contract_carries_the_supply_as_a_string() {
        // Asserted about the FILE, so the two sides cannot quietly agree on a
        // number. `as_i64()` on a JSON string returns None — that disagreement
        // cost a checkpoint, and this is what would have caught it.
        let contract = committed_contract();
        assert!(
            contract["params"]["supply"].is_string(),
            "params.supply must be a JSON string (iron rule 1: integers or strings, never floats)"
        );
    }

    #[test]
    fn reads_the_string_the_seam_writes() {
        assert_eq!(supply_from(Some(&json!({"supply": "1000"}))).unwrap(), 1000);
    }

    #[test]
    fn reads_a_supply_above_2_53() {
        // Why a string rather than a number. This value is exact here and would
        // not be through a JSON number in either language.
        let big = "9007199254740993";
        assert_eq!(
            supply_from(Some(&json!({"supply": big}))).unwrap(),
            9_007_199_254_740_993
        );
    }

    #[test]
    fn refuses_a_json_number_rather_than_coercing_it() {
        // Permissiveness here would hide a contract change. If the producer ever
        // emits a number that is drift, and it should stop the job.
        let err = supply_from(Some(&json!({"supply": 1000}))).expect_err("a number must refuse");
        assert!(format!("{err}").contains("must be a JSON string"), "{err}");
    }

    #[test]
    fn refuses_a_missing_supply_with_the_message_the_checkpoint_saw() {
        let err = supply_from(Some(&json!({}))).expect_err("missing must refuse");
        assert!(format!("{err}").contains("half a command"), "{err}");
        assert!(supply_from(None).is_err());
    }

    #[test]
    fn refuses_a_float_and_a_non_number() {
        assert!(supply_from(Some(&json!({"supply": "1.5"}))).is_err());
        assert!(supply_from(Some(&json!({"supply": "1e9"}))).is_err());
        assert!(supply_from(Some(&json!({"supply": "abc"}))).is_err());
    }
}
