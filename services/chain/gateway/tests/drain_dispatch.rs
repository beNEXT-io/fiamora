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

const TENANT: &str = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PARTICIPATION: &str = "e1111111-1111-4111-8111-111111111111";
/// 32 bytes of nothing. Never used — no derivation completes before the dial fails.
const MASTER: &str = "0000000000000000000000000000000000000000000000000000000000000000";

fn urls() -> Option<(String, String)> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();
    let chain = std::env::var("CHAIN_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());
    let owner = std::env::var("CHAIN_TEST_OWNER_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());
    if (chain.is_none() || owner.is_none()) && std::env::var("CI").is_ok() {
        panic!(
            "CI must provide CHAIN_DATABASE_URL and CHAIN_TEST_OWNER_DATABASE_URL; the \
             one-shot dispatch guard must not skip here — it is the only thing driving \
             the channel rider 2's defect lived in."
        );
    }
    Some((chain?, owner?))
}

/// A config pointing nowhere. The dial must fail, and fail locally.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
    }
}

async fn sweep(owner: &sqlx::PgPool) {
    for t in ["chain_jobs", "tenants"] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(TENANT)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

#[tokio::test]
async fn the_one_shot_drain_reaches_the_provision_runner() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL / CHAIN_TEST_OWNER_DATABASE_URL not set");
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
    sqlx::query(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1::uuid, 'provision_investor_account', $2, 'queued')",
    )
    .bind(TENANT)
    .bind(PARTICIPATION)
    .execute(&owner)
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
