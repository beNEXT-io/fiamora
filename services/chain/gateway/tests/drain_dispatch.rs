//! THE ONE-SHOT DRAIN RUNS THE JOB IT CLAIMED — rider 2 on #119.
//!
//! # The defect this exists for
//!
//! `serve` dispatched on `job.kind`; `chain-gateway drain-once` still called
//! `run_tokenize_job` directly, a shape left over from when tokenize was the
//! only kind. `claim_next` correctly handed the one-shot channel a
//! `provision_investor_account` job and it was run as a tokenize — refused with
//! "job has no supply in params", under a banner that also said `tokenize`, for
//! a job that was nothing of the sort. The founder's checkpoint met it exactly.
//!
//! Dispatch was not the untested part. THE CHANNEL WAS. `serve` is exercised by
//! the walkthrough end to end; the one-shot path had nothing driving it, and
//! that gap is precisely where this lived.
//!
//! # It drives the core both channels use
//!
//! `claim_and_run` is now the single claim-and-dispatch, called by `serve`'s loop
//! and by `drain-once` alike. A test against a parallel copy would prove the
//! wrong channel, so there is no parallel copy: reverting either channel to a
//! direct call takes this red.
//!
//! # No chain is dialled
//!
//! The planted job is a provision job with a valid participation reference and
//! no params, and the config points at a dead local port. The two runners then
//! fail at DIFFERENT places, which is what makes the assertion sharp:
//!
//!   tokenize  — refuses at `supply_from` BEFORE any connection: "no supply".
//!   provision — parses the participation, derives the label, and only then
//!               reaches out — so it fails on the connection.
//!
//! Reaching the connection at all is therefore proof the provision runner ran.

use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::EnvMasterSeed;

/// ONE TENANT PER TEST. Cargo runs the tests in a file concurrently, and a
/// shared fixture tenant means one test's sweep races the other's seed — which
/// it did, as a duplicate-key panic on `tenants_pkey`.
const TENANT: &str = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const TENANT_SELECTOR: &str = "efefefef-efef-4efe-8efe-efefefefefef";
/// The idempotency key is `(kind, domain_ref)` and is GLOBAL, not per-tenant —
/// so concurrent tests need distinct references as well as distinct tenants.
const PARTICIPATION_SELECTOR: &str = "e2222222-2222-4222-8222-222222222222";
const PARTICIPATION_STRANGER: &str = "e3333333-3333-4333-8333-333333333333";
const PARTICIPATION: &str = "e1111111-1111-4111-8111-111111111111";
/// 32 bytes of nothing. Never used — no derivation completes before the dial fails.
const MASTER: &str = "0000000000000000000000000000000000000000000000000000000000000000";

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

/// The two URLs, or `None` with the skip line printed; under the gate, a panic.
fn urls() -> Option<(String, String)> {
    gate::database_urls().map(|u| (u.chain, u.owner))
}

/// A config pointing nowhere. The dial must fail, and fail locally.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        fail_lookup: None,
        // These tests connect through `urls()`, not through the config — this
        // field exists so a `Config` is never half-built (ruling 35) and is
        // deliberately not a URL anything here dials.
        database_url: "postgres://unused-by-these-tests".into(),
    }
}

async fn sweep_tenant(owner: &sqlx::PgPool, tenant: &str) {
    for t in ["chain_jobs", "tenants"] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

async fn sweep(owner: &sqlx::PgPool) {
    sweep_tenant(owner, TENANT).await;
}

#[tokio::test]
async fn the_one_shot_drain_reaches_the_provision_runner() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    sweep(&owner).await;
    sqlx::query(
        "insert into tenants (id, name, slug) values ($1::uuid,'Dispatch Co','dispatch-119')",
    )
    .bind(TENANT)
    .execute(&owner)
    .await
    .expect("seed tenant");

    // THE CHECKPOINT'S JOB, planted: a provision job with no params, exactly as
    // `provisionInvestorAccount` enqueues it.
    // NAMED, like the selector test beside it. `claim_and_run(None)` claims across
    // the WHOLE queue, tenants included — so an unnamed drain here could take the
    // other test's stranger job and leave it not-as-found. It did, in CI, where
    // the two tests interleaved differently than they do locally.
    //
    // Naming it costs this test nothing: the dispatch it exists to prove still
    // runs through `claim_and_run` and `run_job`.
    let job_id: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1::uuid, 'provision_investor_account', $2, 'queued') returning id",
    )
    .bind(TENANT)
    .bind(PARTICIPATION)
    .fetch_one(&owner)
    .await
    .expect("enqueue the provision job");

    let db = ChainDb::connect(&chain_url)
        .await
        .expect("connect as fiamora_chain");
    let ran = fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-119",
        Some(job_id),
    )
    .await
    .expect("the drain itself succeeds; the job inside it is what fails");

    let job = ran.expect("a queued job was there to claim");
    assert_eq!(job.kind, "provision_investor_account");

    let err: Option<String> = sqlx::query_scalar("select last_error from chain_jobs where id = $1")
        .bind(job.id)
        .fetch_one(&owner)
        .await
        .expect("read the recorded failure");
    let err = err.expect("the job failed against a dead node, and recorded why");

    // THE ASSERTION, both ways round.
    assert!(
        !err.contains("supply"),
        "the one-shot channel ran a provision job through the TOKENIZE runner — \
         rider 2's defect, and this is its exact message: {err}"
    );
    assert!(
        err.contains("connect") || err.contains("127.0.0.1"),
        "the provision runner should have reached the node and failed to dial it; \
         instead it stopped somewhere else: {err}"
    );

    sweep(&owner).await;
}

/// A NAMED CLAIM SKIPS AN OLDER STRANGER'S JOB — #121.
///
/// `drain-once` is FIFO across the whole queue, which is right for a worker and
/// wrong for a script that has just enqueued one specific piece of work. The
/// walkthrough enqueued its own tokenize, the drain claimed an older one
/// belonging to another tenant, burst that asset instead, and the walkthrough
/// then reported "the burst wrote no chain_assets row" — true, and pointing
/// nowhere near the cause.
///
/// Ruling 21 made `smoke` tokenize, so a stray queued job is now the normal case
/// rather than the exceptional one.
///
/// THE OLDER JOB IS PLANTED FIRST AND IS ALSO DRAINABLE. A test whose stranger
/// was of an undrainable kind would pass with no selector at all.
#[tokio::test]
async fn a_named_claim_skips_an_older_queued_job() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    sweep_tenant(&owner, TENANT_SELECTOR).await;
    sqlx::query(
        "insert into tenants (id, name, slug) values ($1::uuid,'Selector Co','selector-121')",
    )
    .bind(TENANT_SELECTOR)
    .execute(&owner)
    .await
    .expect("seed tenant");

    // The stranger, enqueued FIRST so FIFO would reach it first.
    let stranger: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1::uuid, 'provision_investor_account', $2, 'queued') returning id",
    )
    .bind(TENANT_SELECTOR)
    .bind(PARTICIPATION_STRANGER)
    .fetch_one(&owner)
    .await
    .expect("enqueue the stranger");

    // Ours, enqueued second.
    let mine: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1::uuid, 'provision_investor_account', $2, 'queued') returning id",
    )
    .bind(TENANT_SELECTOR)
    .bind(PARTICIPATION_SELECTOR)
    .fetch_one(&owner)
    .await
    .expect("enqueue ours");

    let db = ChainDb::connect(&chain_url)
        .await
        .expect("connect as fiamora_chain");
    let ran = fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-121",
        Some(mine),
    )
    .await
    .expect("the drain itself succeeds");

    let job = ran.expect("the named job was claimable");
    assert_eq!(
        job.id, mine,
        "a named claim must run the job it was given, not the oldest"
    );

    // AND THE STRANGER IS UNTOUCHED. Claiming the right job is half the property;
    // leaving the wrong one alone is the other half, and it is the half that was
    // actually violated — the stranger's asset got minted.
    let stranger_state: String = sqlx::query_scalar("select state from chain_jobs where id = $1")
        .bind(stranger)
        .fetch_one(&owner)
        .await
        .expect("read the stranger");
    assert_eq!(
        stranger_state, "queued",
        "the older job must be left exactly as it was found"
    );

    sweep_tenant(&owner, TENANT_SELECTOR).await;
}

/// P15 — EVERY KIND THE DATABASE ALLOWS HAS A PLACE IN THE QUEUE.
///
/// # Not a mirror (rule 15)
///
/// Both sides are asked for themselves: the kinds come out of the
/// `chain_jobs_kind_check` Postgres is enforcing, and the drainable list comes
/// out of the binary. A kind added to the CHECK with no runner would be
/// claimable but not executable — a job marked `done` that nobody ran, which is
/// the worst outcome this dispatcher has — and a runner with no place in the
/// queue is work that never happens. Either way this fails.
///
/// It is what makes "each kind lands with its runner" a mechanism instead of a
/// habit: the migration and the runner have to arrive in the same commit or the
/// gate is red.
#[tokio::test]
async fn every_kind_the_check_allows_is_drainable() {
    let Some((_, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let body: String = sqlx::query_scalar(
        "select pg_get_constraintdef(c.oid) from pg_constraint c
           join pg_class t on t.oid = c.conrelid
          where t.relname = 'chain_jobs' and c.conname = 'chain_jobs_kind_check'",
    )
    .fetch_one(&owner)
    .await
    .expect("the kind CHECK the database is enforcing");

    // The quoted words inside the CHECK body, which is where the kinds are.
    let mut from_check: Vec<String> = body
        .split('\'')
        .skip(1)
        .step_by(2)
        .map(|s| s.to_string())
        .collect();
    from_check.sort();
    from_check.dedup();
    assert!(
        from_check.len() > 5,
        "parsed {from_check:?} out of {body:?} — a parse that finds nothing agrees with \
         everything"
    );

    let mut drainable: Vec<String> = fiamora_chain_gateway::chain::drainable_kinds()
        .iter()
        .map(|k| k.to_string())
        .collect();
    drainable.sort();

    assert_eq!(
        from_check, drainable,
        "the kinds the database allows and the kinds a drain will claim have diverged"
    );
}

/// 22g.4 — `requeue-due` RETURNS A FAILED JOB WHOSE BACKOFF ELAPSED TO THE
/// QUEUE, and says so in one line; with nothing due it says that. The same
/// `jobs::requeue_due` `serve` runs every tick, through the same report text.
#[tokio::test]
async fn requeue_due_returns_an_elapsed_failed_job_and_names_the_count() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    const TENANT_REQUEUE: &str = "e4444444-4444-4444-8444-444444444444";
    sweep_tenant(&owner, TENANT_REQUEUE).await;
    sqlx::query(
        "insert into tenants (id, name, slug) values ($1::uuid,'Requeue Co','requeue-22g')",
    )
    .bind(TENANT_REQUEUE)
    .execute(&owner)
    .await
    .expect("tenant");
    // A failed job whose backoff has elapsed, and one whose backoff has not.
    let due: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, last_error)
         values ($1::uuid, 'provision_investor_account', $2, 'failed', now() - interval '1 minute', 'x')
         returning id",
    )
    .bind(TENANT_REQUEUE)
    .bind("e4444444-4444-4444-8444-000000000001")
    .fetch_one(&owner)
    .await
    .expect("due job");
    let later: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, next_attempt_at, last_error)
         values ($1::uuid, 'provision_investor_account', $2, 'failed', now() + interval '1 hour', 'x')
         returning id",
    )
    .bind(TENANT_REQUEUE)
    .bind("e4444444-4444-4444-8444-000000000002")
    .fetch_one(&owner)
    .await
    .expect("later job");

    let db = ChainDb::connect(&chain_url).await.expect("chain");
    let n = fiamora_chain_gateway::jobs::requeue_due(&db)
        .await
        .expect("requeue");
    assert!(
        n >= 1,
        "at least the elapsed job (other suites' due jobs may ride along): {n}"
    );
    let states: Vec<(uuid::Uuid, String)> = sqlx::query_as(
        "select id, state from chain_jobs where tenant_id = $1::uuid order by domain_ref",
    )
    .bind(TENANT_REQUEUE)
    .fetch_all(&owner)
    .await
    .expect("states");
    assert_eq!(
        states,
        vec![(due, "queued".to_string()), (later, "failed".to_string())]
    );

    assert_eq!(
        fiamora_chain_gateway::chain::requeue_report(0),
        "nothing due"
    );
    assert_eq!(
        fiamora_chain_gateway::chain::requeue_report(2),
        "requeued 2 job(s) whose backoff elapsed"
    );
    sweep_tenant(&owner, TENANT_REQUEUE).await;
}
