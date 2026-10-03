//! R-9 — THE HEARTBEAT BEATS ON ITS OWN CLOCK (chain chore 1, decoy (d)).
//!
//! `serve` wrote the heartbeat once per lap, at the lap's top. A lap that runs
//! long — a catch-up harvest, a two-extrinsic job — therefore starved it, and
//! the panel said the worker was not draining while it plainly was. The pulse
//! is now a task of its own that writes every interval for the life of the
//! process, whatever the lap is doing.
//!
//! THE LAP, HELD OPEN, is this test's own task doing nothing while the pulse
//! runs: fifteen pulse intervals pass in which only the pulse can write. The
//! panel's threshold is 120 s against a 5 s pulse; here it is scaled to the
//! test's 100 ms, and the property is the same — the heartbeat advances while
//! the lap does not.
//!
//! THIS FILE'S ROW: instance `test-pulse-chain-chore-1` — never the gateway's,
//! which the panel reads. Removed before and after.

use std::time::Duration;

use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::reconcile::spawn_pulse;

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

const INSTANCE: &str = "test-pulse-chain-chore-1";

async fn heartbeat(owner: &sqlx::PgPool) -> chrono::DateTime<chrono::Utc> {
    sqlx::query_scalar("select heartbeat_at from chain_service_status where instance = $1")
        .bind(INSTANCE)
        .fetch_one(owner)
        .await
        .expect("the pulse has written its row")
}

#[tokio::test]
async fn the_heartbeat_advances_while_a_lap_is_held_open() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(INSTANCE)
        .execute(&owner)
        .await
        .expect("clear this file's row");

    let pulse = spawn_pulse(db, INSTANCE.to_string(), Duration::from_millis(100));
    tokio::time::sleep(Duration::from_millis(400)).await;
    let first = heartbeat(&owner).await;

    // THE LAP, HELD OPEN: nothing in this task writes for fifteen intervals.
    tokio::time::sleep(Duration::from_millis(1500)).await;
    let second = heartbeat(&owner).await;

    pulse.abort();
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(INSTANCE)
        .execute(&owner)
        .await
        .expect("remove this file's row");
    assert!(
        second > first,
        "the pulse advanced while the lap was held: {first} then {second}"
    );
}
