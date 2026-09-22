//! P26 — `mediator-reject --force` MEASURES THE PALLET, NOT US (Checkpoint C 21b).
//!
//! Compiled only with `--features harness`; the release binary has neither the
//! command nor this file's subject. Offline: our guard is decided from our own
//! database, and with `--force` the act reaches the submit path and fails at a
//! dead socket — proof that what stopped it was the chain's absence, not our
//! guard. The pallet's refusal line and whether it consumes a nonce stay a live
//! measurement.
#![cfg(feature = "harness")]

use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::EnvMasterSeed;

const MASTER: &str = "5555555555555555555555555555555555555555555555555555555555555555";

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

/// The two URLs, or `None` with the skip line printed; under the gate, a panic.
fn urls() -> Option<(String, String)> {
    gate::database_urls().map(|u| (u.chain, u.owner))
}

fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        fail_lookup: None,
        database_url: "postgres://unused-by-these-tests".into(),
    }
}

struct Fixture {
    tenant: String,
    settlement: uuid::Uuid,
    settlement_ref: Vec<u8>,
    owner: sqlx::PgPool,
}

async fn sweep(owner: &sqlx::PgPool, tenant: &str, settlement_ref: &[u8]) {
    sqlx::query("delete from chain_events where settlement_ref = $1")
        .bind(settlement_ref)
        .execute(owner)
        .await
        .expect("sweep events");
    for t in [
        "chain_jobs",
        "chain_settlements",
        "chain_asset_seats",
        "chain_assets",
        "assets",
        "legal_entities",
        "tenants",
    ] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

/// A settlement of ours with a reference, our mediator seat on its asset, and a
/// job naming it (so the tenant resolves). `status` plants the harvest's last
/// SettlementStatusUpdated byte, or nothing.
async fn seed(owner: sqlx::PgPool, n: u8, status: Option<u8>) -> Fixture {
    let f = |slot: u8| format!("8b0e0000-{n:04}-4000-8000-{slot:012}");
    let tenant = f(1);
    let mut settlement_ref = vec![0u8; 32];
    settlement_ref[0] = 0x8b;
    settlement_ref[1] = n;
    sweep(&owner, &tenant, &settlement_ref).await;

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Reject Co',$2)")
        .bind(&tenant)
        .bind(format!("reject-p26-{n}"))
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Reject Ltd','company','GB',$3)")
        .bind(f(2)).bind(&tenant).bind(format!("RJCT{n:03}"))
        .execute(&owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Reject Ordinaries','equity_share',1000)",
    )
    .bind(f(3))
    .bind(&tenant)
    .bind(f(2))
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .bind(format!("ZZREJECT{n:03}"))
    .bind(9500_i64 + i64::from(n))
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    sqlx::query(
        "insert into chain_asset_seats
             (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
              is_mediator, is_auditor, observed_at)
         values ($1::uuid,$2,0,decode(repeat($3,32),'hex'),decode(repeat($3,32),'hex'),true,true,now())",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(format!("{:02x}", 0xd0 + n))
    .execute(&owner)
    .await
    .expect("seat");
    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id, origin, chain_asset_id, settlement_ref)
         values ($1::uuid,'external',$2,$3) returning id",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(&settlement_ref)
    .fetch_one(&owner)
    .await
    .expect("settlement");
    sqlx::query(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
         values ($1::uuid,'claim',$2,'done',$3)",
    )
    .bind(&tenant)
    .bind(settlement.to_string())
    .bind(settlement)
    .execute(&owner)
    .await
    .expect("a job naming it");
    if let Some(byte) = status {
        let mut payload = vec![70u8, 16];
        payload.extend_from_slice(&settlement_ref);
        payload.push(byte);
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, payload)
             values ($1, 0, 'ConfidentialAssets.SettlementStatusUpdated', $2, $3)",
        )
        .bind(870_000_i64 + i64::from(n))
        .bind(&settlement_ref)
        .bind(&payload)
        .execute(&owner)
        .await
        .expect("status event");
    }
    Fixture {
        tenant,
        settlement,
        settlement_ref,
        owner,
    }
}

async fn reject(chain_url: &str, f: &Fixture, force: bool) -> anyhow::Result<()> {
    let db = ChainDb::connect(chain_url).await.expect("chain pool");
    fiamora_chain_gateway::chain::mediator_reject_inner(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        f.settlement,
        force,
    )
    .await
}

/// WITHOUT `--force`, OUR GUARD REFUSES BEFORE ANY DIAL.
#[tokio::test]
async fn an_executed_settlement_is_refused_by_our_guard_before_any_dial() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 1, Some(1)).await;
    let err = reject(&chain_url, &f, false)
        .await
        .expect_err("our guard refuses");
    let text = format!("{err:#}");
    assert!(text.starts_with("REFUSING: settlement"), "{text}");
    assert!(text.contains("Executed on our record"), "{text}");
    assert!(text.contains("pass --force"), "{text}");
    assert!(
        !text.contains("connect") && !text.contains("127.0.0.1"),
        "the socket was never reached: {text}"
    );
    sweep(&f.owner, &f.tenant, &f.settlement_ref).await;
}

/// WITH `--force`, THE ACT REACHES THE SUBMIT PATH — and what stops it offline
/// is the dead socket, not our guard.
#[tokio::test]
async fn with_force_the_act_reaches_the_dial() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 2, Some(1)).await;
    let err = reject(&chain_url, &f, true)
        .await
        .expect_err("the dead node fails it");
    let text = format!("{err:#}");
    // `BurstContext::open` says REFUSING too, about the socket; what must be
    // absent is OUR guard's sentence, not the word.
    assert!(
        !text.contains("Executed on our record") && !text.contains("pass --force"),
        "our guard must not speak under --force: {text}"
    );
    assert!(
        text.contains("could not connect") || text.contains("127.0.0.1"),
        "it must have reached the dial: {text}"
    );
    sweep(&f.owner, &f.tenant, &f.settlement_ref).await;
}

/// A PENDING SETTLEMENT IS NOT THIS COMMAND'S: the product path, with a
/// verdict, is — with or without `--force`.
#[tokio::test]
async fn a_pending_settlement_is_refused_with_or_without_force() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 3, None).await;
    for force in [false, true] {
        let err = reject(&chain_url, &f, force).await.expect_err("refused");
        let text = format!("{err:#}");
        assert!(text.contains("not Executed on our record"), "{text}");
        assert!(
            text.contains("platform-reject"),
            "it names the product path: {text}"
        );
        assert!(!text.contains("connect"), "and never dials: {text}");
    }
    sweep(&f.owner, &f.tenant, &f.settlement_ref).await;
}

/// 5(d), Sitting Five's register — ONE RENDERING, against the real SQL: what
/// the harness reads back for a planted status event renders the very string
/// the interpreter prints for the planted payload. The mutation (the SQL and
/// the call site reverted to the byte alone) is red here on that string.
#[tokio::test]
async fn the_harness_reads_the_group_the_interpreter_renders() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 4, Some(1)).await;
    let db = ChainDb::connect(&chain_url).await.expect("chain pool");
    let (tail, _block, _index) =
        fiamora_chain_gateway::chain::recorded_status(&db, &f.settlement_ref)
            .await
            .expect("read the record")
            .expect("a status event was planted");
    let mut planted = vec![70u8, 16];
    planted.extend_from_slice(&f.settlement_ref);
    planted.push(1);
    assert_eq!(
        fiamora_chain_gateway::interpret::status_line(&tail),
        fiamora_chain_gateway::interpret::status_line(&planted),
        "the harness renders what the interpreter renders — one string for one byte"
    );
    assert_eq!(
        fiamora_chain_gateway::interpret::status_line(&tail),
        "status : 01 (0x01, base64 …AAE=)"
    );
    sweep(&f.owner, &f.tenant, &f.settlement_ref).await;
}
