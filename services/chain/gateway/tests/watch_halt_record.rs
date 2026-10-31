//! R-46's SECOND HALF — THE WATCHER'S HALT, BESIDE THE HEARTBEAT (chain chore
//! 3, migration 0062; addendum 1, B and K5).
//!
//! THE INVARIANT: the three `watch_halt*` columns are non-null exactly while a
//! running `serve` knows its watcher to be halted. So, on one row:
//!
//!   - `record_watch_halt` writes all three — the database's clock, the block
//!     the cursor rests on, the halt's own sentence;
//!   - the full report (`record_status`) and the pulse (`record_heartbeat`)
//!     leave them exactly as they were — a halted watcher's row keeps saying
//!     so while the drain and the pulse carry on;
//!   - `clear_watch_halt` nulls all three, and touches nothing else.
//!
//! THIS FILE'S ROW: instance `test-watch-halt-chain-chore-3` — never the
//! gateway's, which the panel reads (rule 27). Removed before and after.

use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::reconcile::{
    clear_watch_halt, record_heartbeat, record_status, record_watch_halt, ServiceStatus,
};

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

const INSTANCE: &str = "test-watch-halt-chain-chore-3";

/// The row's halt, its pulse and one chain-derived column, as the owner reads them.
#[derive(Debug, PartialEq)]
struct Row {
    halted: bool,
    halted_recently: bool,
    block: Option<i64>,
    text: Option<String>,
    heartbeat: chrono::DateTime<chrono::Utc>,
    last_synced_block: Option<i64>,
}

async fn row(owner: &sqlx::PgPool) -> Row {
    let (halted, halted_recently, block, text, heartbeat, last_synced_block): (
        bool,
        bool,
        Option<i64>,
        Option<String>,
        chrono::DateTime<chrono::Utc>,
        Option<i64>,
    ) = sqlx::query_as(
        "select watch_halted_at is not null,
                coalesce(watch_halted_at > now() - interval '1 minute', false),
                watch_halt_block, watch_halt_text, heartbeat_at, last_synced_block
           from chain_service_status where instance = $1",
    )
    .bind(INSTANCE)
    .fetch_one(owner)
    .await
    .expect("this file's row");
    Row {
        halted,
        halted_recently,
        block,
        text,
        heartbeat,
        last_synced_block,
    }
}

async fn remove(owner: &sqlx::PgPool) {
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(INSTANCE)
        .execute(owner)
        .await
        .expect("remove this file's row");
}

#[tokio::test]
async fn the_halt_is_recorded_kept_through_the_report_and_the_pulse_and_cleared() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");
    remove(&owner).await;
    record_heartbeat(&db, INSTANCE)
        .await
        .expect("a live serve's row");

    // THE HALT — 30 October's, as the watcher raised it.
    let text = "HALTED: block 26495436 executed under runtime 8001030 — neither vendored \
                8001020 nor a proven-compatible prior spec; fix: vendor-metadata against \
                8001030, prove the roster's layouts, commit both";
    record_watch_halt(&db, INSTANCE, 26_495_435, text)
        .await
        .expect("the halt recorded");
    let halted = row(&owner).await;
    assert!(
        halted.halted && halted.halted_recently,
        "the database's clock, now: {halted:?}"
    );
    assert_eq!(
        halted.block,
        Some(26_495_435),
        "the block the cursor rests on"
    );
    assert_eq!(
        halted.text.as_deref(),
        Some(text),
        "the halt's own sentence"
    );

    // THE FULL REPORT AND THE PULSE carry on, and the halt stays said.
    record_status(
        &db,
        &ServiceStatus {
            instance: INSTANCE.to_string(),
            runtime_spec_version: Some(8_001_030),
            dart_rev: Some("76f766f7".to_string()),
            last_synced_block: Some(26_498_901),
            root_matches: Some(true),
            account_root_age_seconds: Some(60),
            asset_root_age_seconds: Some(60),
        },
    )
    .await
    .expect("the full report");
    record_heartbeat(&db, INSTANCE).await.expect("the pulse");
    let kept = row(&owner).await;
    assert_eq!(
        (kept.halted, kept.block, kept.text.as_deref()),
        (true, Some(26_495_435), Some(text)),
        "the report and the pulse leave the halt as it was: {kept:?}"
    );
    assert_eq!(
        kept.last_synced_block,
        Some(26_498_901),
        "while the report lands"
    );
    assert!(kept.heartbeat >= halted.heartbeat, "and the pulse with it");

    // CLEARED — all three, and nothing else.
    clear_watch_halt(&db, INSTANCE).await.expect("cleared");
    let cleared = row(&owner).await;
    remove(&owner).await;
    assert_eq!(
        (cleared.halted, cleared.block, cleared.text),
        (false, None, None),
        "all three nulled"
    );
    assert_eq!(
        (cleared.heartbeat, cleared.last_synced_block),
        (kept.heartbeat, kept.last_synced_block),
        "and nothing else touched"
    );
}

/// The clear is an upsert too: a `serve` whose first act is to clear has no
/// row yet on a cold database, and must not fail for it — nor fake a pulse.
#[tokio::test]
async fn clearing_a_row_that_does_not_exist_writes_one_with_no_halt() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");
    const COLD: &str = "test-watch-halt-chain-chore-3-cold";
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(COLD)
        .execute(&owner)
        .await
        .expect("clear the cold row");
    clear_watch_halt(&db, COLD)
        .await
        .expect("a clear on a cold table");
    let found: Option<(bool, bool)> = sqlx::query_as(
        "select watch_halted_at is null and watch_halt_block is null and watch_halt_text is null,
                heartbeat_at = to_timestamp(0)
           from chain_service_status where instance = $1",
    )
    .bind(COLD)
    .fetch_optional(&owner)
    .await
    .expect("read the cold row");
    sqlx::query("delete from chain_service_status where instance = $1")
        .bind(COLD)
        .execute(&owner)
        .await
        .expect("remove the cold row");
    assert_eq!(
        found,
        Some((true, true)),
        "a row with no halt, and the epoch for a pulse no one beat (PR 10, item 10)"
    );
}
