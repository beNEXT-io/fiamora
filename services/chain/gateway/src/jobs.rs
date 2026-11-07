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
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub id: Uuid,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub tenant_id: Uuid,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub kind: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub domain_ref: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub attempts: i32,
    /// How many times this job has been EARLY — ruling 36. Never decrements.
    /// See `defer`, and `chain_jobs.deferrals` in migration 0045.
    pub deferrals: i32,
    /// Of those waits, how many were the CHAIN ANSWERING "no such account" —
    /// ruling 45(a). A strict subset of `deferrals`; see `defer_absent`.
    pub absent_reads: i32,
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
pub async fn claim(db: &ChainDb, kind: &str, only: Option<Uuid>) -> Result<Option<Job>> {
    // Step 1 — discovery, cross-tenant.
    //
    // `only` NAMES ONE JOB — a selector, not a scheduler (#121). Without it this
    // is FIFO across the queue, which is right for a worker and exactly wrong for
    // a script that has just enqueued one specific piece of work and wants to
    // watch THAT happen: the walkthrough enqueued its own tokenize, the drain
    // claimed an older stranger's, burst that asset instead, and the walkthrough
    // reported "the burst wrote no chain_assets row" — true, and pointing nowhere
    // near the cause.
    //
    // Ruling 21 made `smoke` tokenize, so stray queued jobs are now routine
    // rather than exceptional and this will recur without a way to say which.
    //
    // Deliberately no priorities and no filtering language. One id or nothing.
    let Some(candidate) = sqlx::query(
        "select id, tenant_id from chain_jobs
          where kind = $1
            and state = 'queued'
            and (next_attempt_at is null or next_attempt_at <= now())
            and ($2::uuid is null or id = $2::uuid)
          order by created_at
          limit 1",
    )
    .bind(kind)
    .bind(only)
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
              returning id, tenant_id, kind, domain_ref, attempts, deferrals,
                        absent_reads, params",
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
                deferrals: r.get("deferrals"),
                absent_reads: r.get("absent_reads"),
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
///
/// AND STOPS AT THE CAP (chain chore 5). A job of any kind but `mediate` whose
/// claim was its [`MAX_ATTEMPTS`]th ends as a yield does — `failed` with no
/// retry scheduled, which `requeue_due` never returns — with
/// `stopped after ⟨attempts⟩ attempts: ⟨why⟩` its record. The console reads it
/// as *stopped* and offers a person *Retry* or *Retire*.
pub async fn failed(db: &ChainDb, job: &Job, why: &str) -> Result<()> {
    // Exponential, capped. Attempt 1 waits 30s, attempt 5 waits 8 minutes, and
    // it stops growing there — a queue that backs off for an hour is a queue
    // nobody notices has stopped.
    let backoff_seconds = 30_i64 * 2_i64.pow((job.attempts.max(1) as u32 - 1).min(4));
    let stopped = stops_at_the_cap(job);
    let id = job.id;
    let line = if stopped {
        format!("stopped after {} attempts: {why}", job.attempts)
    } else {
        why.to_string()
    };
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_jobs
                    set state = 'failed',
                        last_error = $2,
                        next_attempt_at = case when $4 then null
                                               else now() + make_interval(secs => $3) end
                  where id = $1",
            )
            .bind(id)
            .bind(&line)
            .bind(backoff_seconds as f64)
            .bind(stopped)
            .execute(&mut **tx)
            .await
            .context("mark job failed")?;
            Ok(())
        })
    })
    .await
}

/// WHETHER A FAILURE STOPS THE JOB (chain chore 5; addendum 1, A): its claim
/// was its [`MAX_ATTEMPTS`]th, and it is not a `mediate`.
///
/// THE CAP SPARES `mediate`. A `mediate` failed with no retry is the shape a
/// yield to a person's hand takes (`yielded`, above), and every reader of the
/// queue reads that shape on a `mediate` as a person's — the console's
/// *awaiting a mediator*, the desk's case file — so a capped one would read as
/// a hand nobody laid, and no act could clear it. A failing `mediate` keeps
/// its eight-minute retry and reads *failing*; telling a yielded `mediate`
/// apart by its hands is a chain chore's row of its own.
pub fn stops_at_the_cap(job: &Job) -> bool {
    job.kind != "mediate" && job.attempts >= MAX_ATTEMPTS
}

/// Ends a claimed job that yielded to a person's hand — chain chore 4's review.
///
/// `failed` with NO retry scheduled: `requeue_due` reads `next_attempt_at is
/// not null`, so this row never returns to the queue, and the readers that
/// count jobs awaiting a retry do not count it (the app's `serviceHealth`). The
/// line it yielded with is its `last_error`, for the person reading it later.
/// Not `done`: nothing was signed, and a `done` engine job is one the desk
/// reads as the engine's affirmation landed.
pub async fn yielded(db: &ChainDb, job: &Job, line: &str) -> Result<()> {
    let id = job.id;
    let line = line.to_string();
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_jobs
                    set state = 'failed',
                        last_error = $2,
                        next_attempt_at = null
                  where id = $1",
            )
            .bind(id)
            .bind(&line)
            .execute(&mut **tx)
            .await
            .context("mark job yielded")?;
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

/// A HEARTBEAT YOUNGER THAN THIS IS A LIVE PROCESS — the one threshold the
/// fixture's refusal and the cursor harness use (`apps/web/scripts/
/// _gateway-live.mjs`, `LIVE_WITHIN_SECONDS`), bound to it by a test that
/// reads that file (rule 15): two languages, one number.
pub const LIVE_WITHIN: std::time::Duration = std::time::Duration::from_secs(600);

/// THE RETRY CAP — chain chore 5, the founder's ruling 5.1 (b). Twenty-four
/// attempts is about three hours at the ceiling — long enough for a testnet's
/// evening outage (the founder's hardest job took twelve), short enough that a
/// job broken by its own data stops the same afternoon; a person retries or
/// retires it from the console (chain chore 5). A deferral gives its attempt
/// back (`defer`, `defer_absent`), so a wait never counts toward it; a
/// `mediate` is spared (`stops_at_the_cap`).
pub const MAX_ATTEMPTS: i32 = 24;

/// What `serve`'s start did with the jobs a process left `running` (R-23).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reclaim {
    /// Nothing was touched: a `drain-once` beat this many seconds ago, so the
    /// job it claimed may be in flight.
    Skipped {
        /// The one-shot's heartbeat's age, in whole seconds.
        beat_seconds_ago: i64,
    },
    /// This many `running` rows were returned to `queued`.
    Reclaimed(u64),
}

/// The line `serve` prints for a reclaim, or `None` when there was nothing to
/// say — none reclaimed (the order §0.4: nothing printed when none).
pub fn reclaim_report(reclaim: Reclaim) -> Option<String> {
    match reclaim {
        Reclaim::Reclaimed(0) => None,
        Reclaim::Reclaimed(n) => Some(format!(
            "reclaimed {n} job(s) left running by a dead process"
        )),
        Reclaim::Skipped { beat_seconds_ago } => Some(format!(
            "reclaim skipped: drain-once beat {beat_seconds_ago} s ago — its job may be live"
        )),
    }
}

/// JOBS LEFT `running` BY A DEAD PROCESS, RETURNED TO THE QUEUE AT `serve`'s
/// START — R-23 (chain chore 3; addendum 1, C).
///
/// One `serve` runs, so at its start a `running` row is a dead process's by
/// construction — a `serve` killed mid-job, whose claim nothing would ever
/// release. `attempts` already counted that claim (`claim`, above), so the
/// reclaim adds none: the row goes back to `queued` as it stands.
///
/// EXCEPT WHILE A ONE-SHOT IS LIVE. `drain-once` claims through the same
/// `claim` with `serve` off (the README's hand-drain sequence), and a `serve`
/// started during one would hand its live claim back to the queue and then
/// claim it again — a second submission of a job in flight. So the one-shot's
/// heartbeat is read first (`once_instance`, `INSTANCE_ONCE` in production):
/// younger than `LIVE_WITHIN` and nothing is reclaimed, and `serve` says why.
///
/// The two-step shape of `requeue_due`: discovery untenanted, each write under
/// the tenant its row names.
pub async fn reclaim_running(db: &ChainDb, once_instance: &str) -> Result<Reclaim> {
    // THE ONE-SHOT'S PULSE FIRST: its age in whole seconds, or nothing where
    // it has never beaten.
    let beat: Option<i64> = sqlx::query_scalar(
        "select extract(epoch from (now() - heartbeat_at))::bigint
           from chain_service_status where instance = $1",
    )
    .bind(once_instance)
    .fetch_optional(db.untenanted_pool())
    .await
    .context("read the one-shot's heartbeat")?;
    let live = i64::try_from(LIVE_WITHIN.as_secs()).unwrap_or(i64::MAX);
    if let Some(age) = beat.filter(|age| *age < live) {
        return Ok(Reclaim::Skipped {
            beat_seconds_ago: age,
        });
    }

    let running = sqlx::query("select id, tenant_id from chain_jobs where state = 'running'")
        .fetch_all(db.untenanted_pool())
        .await
        .context("discover jobs left running")?;

    let mut reclaimed = 0u64;
    for row in running {
        let id: Uuid = row.get("id");
        let tenant_id: Uuid = row.get("tenant_id");
        let n = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let r = sqlx::query(
                        "update chain_jobs set state = 'queued'
                          where id = $1 and state = 'running'",
                    )
                    .bind(id)
                    .execute(&mut **tx)
                    .await?;
                    Ok(r.rows_affected())
                })
            })
            .await
            .with_context(|| format!("reclaim job {id} under tenant {tenant_id}"))?;
        reclaimed += n;
    }
    Ok(Reclaim::Reclaimed(reclaimed))
}

/// Returns a claimed job to the queue because a PRECONDITION is not met yet.
///
/// # A wait is not a failure, and must not become one
///
/// A `settle` job can outrun the `provision_investor_account` job it depends on:
/// drain order helps, it does not guarantee, and a job may legitimately arrive
/// long after its order. Neither case is an error — the work is simply not ready.
///
/// Marking it `failed` would be actively harmful. Ruling 20 made failed rows fall
/// out of the idempotency key so a raise can heal them; spending that on a
/// routine wait would let every re-raise insert ANOTHER row for work that is
/// merely early, and the queue would fill with duplicates of one obligation.
///
/// THE ATTEMPT IS GIVEN BACK. `claim` increments `attempts` before the runner
/// sees the job, and a wait was not an attempt at the work — leaving it counted
/// would burn the retry budget and lengthen the backoff of a job that has not
/// failed at anything.
///
/// THE WAIT IS COUNTED INSTEAD — ruling 36, migration 0045. `deferrals` goes up
/// where `attempts` goes back down, and it never decrements. The two say
/// different things and both are needed: `attempts` is "how many times has this
/// been TRIED", `deferrals` is "how many times has it been EARLY". Nothing
/// counted the second, so a job that had waited two hundred times looked exactly
/// like one that waited once — and R36's bound is a bound on waiting.
///
/// `last_error` carries the reason. On a `queued` row it reads as "waiting
/// because", not "failed because" — the state column is what disambiguates, and
/// an operator with psql needs to see why a job keeps coming back.
pub async fn defer(db: &ChainDb, job: &Job, why: &str) -> Result<()> {
    let id = job.id;
    let why = why.to_string();
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_jobs
                    set state = 'queued',
                        attempts = greatest(attempts - 1, 0),
                        deferrals = deferrals + 1,
                        next_attempt_at = now() + interval '30 seconds',
                        last_error = $2
                  where id = $1",
            )
            .bind(id)
            .bind(&why)
            .execute(&mut **tx)
            .await
            .context("defer a job whose precondition is not met")?;
            Ok(())
        })
    })
    .await
}

/// A wait caused by the CHAIN ANSWERING that it has no such account.
///
/// # Why this is not a flag on `defer`
///
/// Ruling 45(a). `defer` counts waits; this counts the one KIND of wait that is
/// evidence about the chain. The ingest's bound reads `absent_reads`, so a node
/// outage — however long — can never spend it: three refused sockets say nothing
/// whatsoever about whether a party is registered, and recording `unindexed`
/// from them is a false statement about a party who may be perfectly well known.
///
/// Every absent read is also a deferral, which is why this increments both and
/// why the CHECK `absent_reads <= deferrals` holds.
pub async fn defer_absent(db: &ChainDb, job: &Job, why: &str) -> Result<()> {
    let id = job.id;
    let why = why.to_string();
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_jobs
                    set state = 'queued',
                        attempts = greatest(attempts - 1, 0),
                        deferrals = deferrals + 1,
                        absent_reads = absent_reads + 1,
                        next_attempt_at = now() + interval '30 seconds',
                        last_error = $2
                  where id = $1",
            )
            .bind(id)
            .bind(&why)
            .execute(&mut **tx)
            .await
            .context("defer a job whose party the chain says it does not know")?;
            Ok(())
        })
    })
    .await
}

/// Records the settlement a job produced — ruling 38.
///
/// # Why a job needs to name its own outcome
///
/// `tenant_of_settlement` must find a settlement's tenant from `chain_jobs`,
/// because that is the only table this role reads without a tenant context
/// (#103) — `chain_settlements` is FORCE-RLS'd, so an un-contexted read of it
/// returns zero rows and no error at all.
///
/// A job's `domain_ref` is its IDENTITY, the reference it is idempotent on.
/// `revert` and `ingest` key theirs on the settlement and `mediate` on
/// `settlement:verdict`, so those are findable by accident of their idempotency.
/// `settle` keys on the ORDER — correctly, since one order raises exactly one
/// settlement (C32) — so nothing named the settlement and the lookup refused a
/// freshly settled row.
///
/// # Written inside the tenant, read outside it
///
/// The write goes through `with_tenant` like every other job write; the read is
/// un-contexted by necessity. The composite FK `(tenant_id, settlement_id)` is
/// what makes that safe: a job cannot name another tenant's settlement, so the
/// tenant this lookup returns is the settlement's own.
///
/// Idempotent: `begin_settlement` converges on one row, so a retried settle job
/// records the same id.
pub async fn record_settlement(db: &ChainDb, job: &Job, settlement_id: Uuid) -> Result<()> {
    let id = job.id;
    db.with_tenant(job.tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_jobs set settlement_id = $2 where id = $1")
                .bind(id)
                .bind(settlement_id)
                .execute(&mut **tx)
                .await
                .context("record the settlement this job produced")?;
            Ok(())
        })
    })
    .await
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

/// Reads one STRING parameter from a job's params — the outbox's type contract.
///
/// STRINGS, NEVER NUMBERS, and the refusal is deliberate rather than
/// permissive. `as_i64()` on a JSON string returns `None`, and that disagreement
/// between the two sides of this seam cost a founder checkpoint (#106): the
/// producer wrote `"1000"`, the consumer asked for a number and got nothing.
///
/// So a number here is drift and stops the job, exactly as `supply_from` does.
/// Amounts cross this boundary as integers or strings and never as floats
/// (C26, iron rule 1) — and a `bigint` does not survive `JSON.stringify` at all,
/// so the alternative to a string is not "a number", it is a lossy one.
pub fn string_param<'a>(params: Option<&'a serde_json::Value>, name: &str) -> Result<&'a str> {
    let raw = params.and_then(|p| p.get(name)).with_context(|| {
        format!("job has no {name} in params — an outbox row without it is half a command")
    })?;
    raw.as_str().with_context(|| {
        format!(
            "params.{name} must be a JSON string (iron rule 1: integers or strings, never floats)"
        )
    })
}

/// Reads the issuing legal entity a `tokenize` job carries — the other half of
/// the outbox's type contract (#111).
///
/// WHY THE JOB CARRIES IT AT ALL. C16 anchors the issuer's confidential account
/// to the legal entity, and this service cannot look the entity up: C21 grants
/// the chain role nothing on `assets`, which is that clause working rather than
/// a gap to route around. The outbox is the only channel, so the entity travels
/// in it exactly as the supply does.
///
/// PARSED AS A UUID, NOT PASSED THROUGH AS TEXT. The value becomes a derivation
/// label, and a label is a key: `issuer/<whatever>` derives a *different*
/// confidential account for every distinct string. Accepting an unvalidated
/// string would make `"E1111111-…"` and `"e1111111-…"` two issuers for one
/// entity, each holding assets the other cannot see, discovered only on chain.
/// The refusal is cheap here and unrecoverable there.
pub fn legal_entity_from(params: Option<&serde_json::Value>) -> Result<uuid::Uuid> {
    let raw = params.and_then(|p| p.get("legalEntityId")).context(
        "job has no legalEntityId in params — the issuer account is anchored to the legal \
             entity (C16) and this service cannot look it up (C21), so an outbox row without \
             it is half a command",
    )?;
    let text = raw
        .as_str()
        .context("params.legalEntityId must be a JSON string")?;
    // Rendered lowercase-hyphenated by `Uuid`, so the label is canonical no
    // matter how the producer spelled it.
    text.parse::<uuid::Uuid>()
        .with_context(|| format!("params.legalEntityId {text:?} is not a uuid"))
}

/// THE COMMITTED CONTRACT, read by both sides — C55 re-aimed (#105).
///
/// The same file `seam.test.ts` asserts `enqueue` writes. One fact in one place,
/// in a format both languages read — the shape `server-error.json` already uses
/// for the sentinel, and exactly what was missing when the two sides disagreed
/// about whether `supply` was a string or a number.
///
/// A path rather than `include_str!` because the file lives in `apps/web`; the
/// test says so plainly if it moves.
///
/// CRATE-VISIBLE, not private to this module's tests (#111). `burst`'s issuer-label
/// guard reads the same contract, and the obvious way to give it one was a second
/// copy of this function — which is the mirror shape iron rule 15 forbids: two
/// readers of one file agree with each other forever, including about a path that
/// has stopped existing.
#[cfg(test)]
pub mod tests_support {
    /// The committed job-row contract, `apps/web/src/modules/chain/__tests__/
    /// fixtures/job-row.json`, parsed — the one file both the web and the
    /// gateway tests read to agree on a job row's shape.
    pub fn committed_contract() -> serde_json::Value {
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    use super::tests_support::committed_contract;

    /// R-23 (chain chore 3; addendum 1, C) — ONE THRESHOLD, TWO LANGUAGES. The
    /// reclaim's "a one-shot is live" and the web harness's "a gateway is
    /// live" are the same rule, so the number is asked of the JS file itself
    /// (rule 15), not retyped: `export const LIVE_WITHIN_SECONDS = N;` in
    /// `apps/web/scripts/_gateway-live.mjs`, and its one use.
    #[test]
    fn the_live_threshold_is_the_web_harness_own() {
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../apps/web/scripts/_gateway-live.mjs");
        let text = std::fs::read_to_string(&path)
            .unwrap_or_else(|e| panic!("{} is unreadable: {e}", path.display()));
        let declared: Vec<u64> = text
            .lines()
            .filter_map(|line| {
                line.trim()
                    .strip_prefix("export const LIVE_WITHIN_SECONDS = ")
            })
            .filter_map(|rest| rest.trim_end_matches(';').trim().parse().ok())
            .collect();
        assert_eq!(
            declared,
            vec![LIVE_WITHIN.as_secs()],
            "_gateway-live.mjs declares LIVE_WITHIN_SECONDS once, and it is ours"
        );
        assert!(
            text.contains("heartbeatAgeSeconds < LIVE_WITHIN_SECONDS"),
            "and the web harness judges a heartbeat by it, not by a literal of its own"
        );
    }

    /// R-23 — THE START'S LINE: the reclaimed count, the reason a reclaim was
    /// skipped, and nothing at all when nothing was left running.
    #[test]
    fn the_reclaim_says_what_it_did_or_nothing() {
        assert_eq!(reclaim_report(Reclaim::Reclaimed(0)), None);
        assert_eq!(
            reclaim_report(Reclaim::Reclaimed(1)).as_deref(),
            Some("reclaimed 1 job(s) left running by a dead process")
        );
        assert_eq!(
            reclaim_report(Reclaim::Reclaimed(3)).as_deref(),
            Some("reclaimed 3 job(s) left running by a dead process")
        );
        assert_eq!(
            reclaim_report(Reclaim::Skipped {
                beat_seconds_ago: 42
            })
            .as_deref(),
            Some("reclaim skipped: drain-once beat 42 s ago — its job may be live")
        );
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
    fn reads_the_legal_entity_from_the_committed_contract() {
        // THE CONSUMER'S WITNESS for the field #111 added. Same file, same
        // shape: the producer's `seam.test.ts` asserts what `enqueue` writes and
        // this asserts the worker can read it.
        let contract = committed_contract();
        let params = contract.get("params").expect("the contract carries params");
        assert_eq!(
            legal_entity_from(Some(params)).unwrap().to_string(),
            "e1111111-1111-4111-8111-111111111111"
        );
    }

    #[test]
    fn the_contract_carries_the_entity_as_a_uuid_string() {
        // Asserted about the FILE. If the producer ever stops writing it, or
        // writes it as something other than a uuid string, this fails at the
        // contract rather than at a derivation nobody can undo.
        let contract = committed_contract();
        let field = &contract["params"]["legalEntityId"];
        assert!(
            field.is_string(),
            "params.legalEntityId must be a JSON string"
        );
        assert!(
            field.as_str().unwrap().parse::<uuid::Uuid>().is_ok(),
            "params.legalEntityId must parse as a uuid — it becomes a derivation label"
        );
    }

    #[test]
    fn canonicalises_case_so_one_entity_is_one_issuer() {
        // The reason this parses rather than passes text through. Two spellings
        // of one uuid must not become two confidential accounts.
        let upper = json!({"legalEntityId": "E1111111-1111-4111-8111-111111111111"});
        let lower = json!({"legalEntityId": "e1111111-1111-4111-8111-111111111111"});
        assert_eq!(
            legal_entity_from(Some(&upper)).unwrap(),
            legal_entity_from(Some(&lower)).unwrap()
        );
    }

    #[test]
    fn refuses_a_missing_or_malformed_entity() {
        let err = legal_entity_from(Some(&json!({}))).expect_err("missing must refuse");
        assert!(format!("{err}").contains("half a command"), "{err}");
        assert!(legal_entity_from(None).is_err());
        assert!(legal_entity_from(Some(&json!({"legalEntityId": "platform"}))).is_err());
        assert!(legal_entity_from(Some(&json!({"legalEntityId": 1}))).is_err());
    }

    #[test]
    fn refuses_a_float_and_a_non_number() {
        assert!(supply_from(Some(&json!({"supply": "1.5"}))).is_err());
        assert!(supply_from(Some(&json!({"supply": "1e9"}))).is_err());
        assert!(supply_from(Some(&json!({"supply": "abc"}))).is_err());
    }
}
