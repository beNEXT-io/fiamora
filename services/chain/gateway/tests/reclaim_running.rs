//! R-23 — JOBS LEFT `running` BY A DEAD PROCESS, RECLAIMED AT `serve`'s START
//! (chain chore 3; addendum 1, C).
//!
//! A `chain_jobs` row left `running` by a process that died mid-job had no
//! reclaim: nothing would ever release the claim, and the job sat there. At
//! `serve`'s start every `running` row goes back to `queued`, its attempts as
//! they stand — the dead claim already counted one.
//!
//! TWO TENANTS (rule 16): the discovery is untenanted and each write is under
//! the tenant its row names, so a row under a second tenant is the one a write
//! made under the first tenant's context would miss. Both must come back.
//!
//! AND NOT WHILE A ONE-SHOT IS LIVE: `drain-once` claims through the same
//! `claim` with `serve` off, so a `serve` started during one would hand its live
//! claim back to the queue. With the one-shot's heartbeat fresh, nothing is
//! touched and the skip says how old the beat is.
//!
//! The reclaim is GLOBAL — every `running` row on the database, as `serve`'s is.
//! On the gate's database a row another file left running would be reclaimed
//! too; this file asserts only its own rows' fate and never a total.
//!
//! THIS FILE'S NAMESPACE (rule 27): ids `7ec1a100-{lane:04}-4000-8000-{slot:012}`,
//! slugs `reclaim-running-{lane}`, the one-shot instance
//! `test-reclaim-once-chain-chore-3`. Swept before and after.

use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::jobs::{reclaim_running, Reclaim};
use uuid::Uuid;

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

const ONCE: &str = "test-reclaim-once-chain-chore-3";

fn id(lane: u8, slot: u8) -> String {
    format!("7ec1a100-{lane:04}-4000-8000-{slot:012}")
}

async fn sweep(owner: &sqlx::PgPool, lane: u8) {
    let tenant = id(lane, 1);
    for t in ["chain_jobs", "tenants"] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(&tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

/// A tenant with one job a dead process left `running`, its one claim counted.
async fn plant(owner: &sqlx::PgPool, lane: u8) -> Uuid {
    sweep(owner, lane).await;
    let tenant = id(lane, 1);
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid, 'Reclaim Co', $2)")
        .bind(&tenant)
        .bind(format!("reclaim-running-{lane}"))
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, attempts, last_attempt_at)
         values ($1::uuid, 'tokenize', $2, 'running', 1, now() - interval '1 hour')
         returning id",
    )
    .bind(&tenant)
    .bind(id(lane, 3))
    .fetch_one(owner)
    .await
    .expect("a job left running")
}

async fn state(owner: &sqlx::PgPool, job: Uuid) -> (String, i32) {
    sqlx::query_as("select state, attempts from chain_jobs where id = $1")
        .bind(job)
        .fetch_one(owner)
        .await
        .expect("the job")
}

async fn beat(owner: &sqlx::PgPool, seconds_ago: i64) {
    sqlx::query(
        "insert into chain_service_status (instance, heartbeat_at, updated_at)
         values ($1, now() - make_interval(secs => $2), now())
         on conflict (instance) do update set heartbeat_at = excluded.heartbeat_at",
    )
    .bind(ONCE)
    .bind(seconds_ago as f64)
    .execute(owner)
    .await
    .expect("the one-shot's heartbeat");
}

async fn unbeat(owner: &sqlx::PgPool) {
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(ONCE)
        .execute(owner)
        .await
        .expect("remove the one-shot's row");
}

#[tokio::test]
async fn running_jobs_are_reclaimed_under_their_own_tenants_unless_a_one_shot_is_live() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");

    // A ONE-SHOT THAT BEAT 30 s AGO: live — nothing is touched.
    let first = plant(&owner, 1).await;
    let second = plant(&owner, 2).await;
    beat(&owner, 30).await;
    let skipped = reclaim_running(&db, ONCE).await.expect("the reclaim");
    let held = (state(&owner, first).await, state(&owner, second).await);

    // A ONE-SHOT THAT BEAT ELEVEN MINUTES AGO: gone — both rows come back.
    beat(&owner, 660).await;
    let reclaimed = reclaim_running(&db, ONCE).await.expect("the reclaim");
    let back = (state(&owner, first).await, state(&owner, second).await);

    // NO ONE-SHOT ROW AT ALL: nothing has ever beaten there, so nothing is live.
    unbeat(&owner).await;
    let third = plant(&owner, 3).await;
    let unbeaten = reclaim_running(&db, ONCE).await.expect("the reclaim");
    let third_back = state(&owner, third).await;

    sweep(&owner, 1).await;
    sweep(&owner, 2).await;
    sweep(&owner, 3).await;

    // A one-shot beat 30 s ago: skipped, saying how old the beat is.
    let Reclaim::Skipped { beat_seconds_ago } = skipped else {
        panic!("a one-shot beat 30 s ago: the reclaim must skip — {skipped:?}");
    };
    assert!(
        (29..=40).contains(&beat_seconds_ago),
        "{beat_seconds_ago} s"
    );
    let running = ("running".to_string(), 1);
    assert_eq!(held, (running.clone(), running), "and nothing was touched");

    // A stale one-shot: both rows reclaimed (and any other file's left running).
    let Reclaim::Reclaimed(n) = reclaimed else {
        panic!("a one-shot eleven minutes old is not live — {reclaimed:?}");
    };
    assert!(n >= 2, "both of this file's rows at least: {n}");
    let queued = ("queued".to_string(), 1);
    assert_eq!(
        back,
        (queued.clone(), queued.clone()),
        "each under its own tenant, its one counted attempt as it stood"
    );

    // No one-shot row at all: reclaimed.
    let Reclaim::Reclaimed(n) = unbeaten else {
        panic!("no one-shot has ever beaten — {unbeaten:?}");
    };
    assert!(n >= 1, "this file's third row at least: {n}");
    assert_eq!(third_back, queued, "the row a dead process left");
}
