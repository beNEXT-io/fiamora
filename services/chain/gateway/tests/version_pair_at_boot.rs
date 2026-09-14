//! PR 9b, the architect's §3 — THE VERSION PAIR UNDER A HAND DRIVE.
//!
//! Sitting Five's panel read `Version pair not recorded` for a whole day while
//! the pair sat under a `-once` instance the panel filters out, and then the
//! testnet upgraded under it. Every node-dialling command now writes the pair
//! onto the CONTINUOUS row at boot — the node's spec, the vendored spec, the
//! dart rev, its own name and the pair's own clock — before the P29 refusal
//! decides. Two things the write must never do: fake a worker's pulse (the
//! heartbeat is the epoch on insert and untouched on conflict), and be a
//! refusal (a failed write is a printed warning; the prologue's posture).
//!
//! Database-backed, so it runs under the gate against the scratch database and
//! skips off it (R51: under the gate a skip is a failure).
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::reconcile::record_version_pair;
use sqlx::Row;

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

const DART: &str = "bbfb31e3b1edacb860ba87d5862437b67aac391a";

/// The writer leaves the row a hand command should leave: the pair and its
/// clock on the continuous instance, the pulse at the epoch — after the insert
/// AND after the conflict branch — and a live worker's pulse untouched.
///
/// The mutation the architect named: the conflict branch also setting
/// `heartbeat_at = now()` turns the epoch assertion red alone.
#[tokio::test]
async fn a_dialling_command_records_the_pair_without_faking_a_pulse() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("connect as the owner");
    sqlx::query("delete from chain_service_status")
        .execute(&owner)
        .await
        .expect("a clean table");

    // The insert branch: a cold table gets the pair and an epoch pulse.
    record_version_pair(&db, 8_001_010, 8_001_000, DART, "emit-signer-json")
        .await
        .expect("the first write");
    // The conflict branch: the pair moves, the pulse does not.
    record_version_pair(&db, 8_001_010, 8_001_010, DART, "watch-once")
        .await
        .expect("the second write");

    let row = sqlx::query(
        "select runtime_spec_version, vendored_spec_version, dart_rev, version_pair_by,
                extract(epoch from heartbeat_at)::bigint as pulse,
                version_pair_at > now() - interval '5 minutes' as fresh
           from chain_service_status where instance = $1",
    )
    .bind(fiamora_chain_gateway::chain::instance_name())
    .fetch_one(&owner)
    .await
    .expect("the continuous row");
    assert_eq!(
        row.get::<Option<i64>, _>("runtime_spec_version"),
        Some(8_001_010)
    );
    assert_eq!(
        row.get::<Option<i64>, _>("vendored_spec_version"),
        Some(8_001_010),
        "the second write moved the pair"
    );
    assert_eq!(
        row.get::<Option<String>, _>("dart_rev").as_deref(),
        Some(DART)
    );
    assert_eq!(
        row.get::<Option<String>, _>("version_pair_by").as_deref(),
        Some("watch-once")
    );
    assert!(
        row.get::<Option<bool>, _>("fresh").unwrap_or(false),
        "the pair carries its own clock"
    );
    assert_eq!(
        row.get::<i64, _>("pulse"),
        0,
        "the boot write must not claim a worker is alive — the pulse is the epoch after \
         both writes"
    );

    // A live worker's pulse survives a hand command's write.
    sqlx::query("update chain_service_status set heartbeat_at = now() where instance = $1")
        .bind(fiamora_chain_gateway::chain::instance_name())
        .execute(&owner)
        .await
        .expect("a live pulse");
    record_version_pair(&db, 8_001_010, 8_001_010, DART, "sender-state")
        .await
        .expect("the third write");
    let recent: bool = sqlx::query_scalar(
        "select heartbeat_at > now() - interval '1 minute' from chain_service_status \
         where instance = $1",
    )
    .bind(fiamora_chain_gateway::chain::instance_name())
    .fetch_one(&owner)
    .await
    .expect("read the pulse");
    assert!(recent, "the conflict branch never touches heartbeat_at");

    sqlx::query("delete from chain_service_status")
        .execute(&owner)
        .await
        .expect("cleanup");
}
