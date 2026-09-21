//! PR 10, G1, item 3(b) — THE EVIDENCE SWEEP AND THE CORRECTION.
//!
//! F-S6-1: an evidence row holds the hash of the block our extrinsic was
//! INCLUDED in, and for stranger B's reject that block was abandoned by a
//! fork. `evidence-sweep` reads every row against the canonical hash at its
//! block number and says MATCH or STALE; `evidence-correct <id>` writes a NEW
//! row with the finalized number and hash — the old row stands as what was
//! recorded, because the service holds INSERT and no UPDATE on
//! `chain_evidence`, and that is the design speaking.
//!
//! Database-backed, under the gate against the scratch database (R51).
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::evidence;
use fiamora_chain_gateway::reads::{keys, Recorded, RecordedReads};
use polymesh_api_client::BlockHash;
use sqlx::Row;

#[path = "common/gate.rs"]
mod gate;

const TENANT: &str = "e51d0000-0001-4000-8000-000000000001";
const ENTITY: &str = "e51d0000-0001-4000-8000-000000000002";
const ASSET: &str = "e51d0000-0001-4000-8000-000000000003";

async fn sweep_rows(owner: &sqlx::PgPool) {
    for (t, col) in [
        ("chain_evidence", "tenant_id"),
        ("chain_assets", "tenant_id"),
        ("assets", "tenant_id"),
        ("legal_entities", "tenant_id"),
        ("tenants", "id"),
    ] {
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(TENANT)
            .execute(owner)
            .await
            .expect("sweep");
    }
}

async fn seed(owner: &sqlx::PgPool) -> uuid::Uuid {
    sweep_rows(owner).await;
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Sweep Co','sweep-3b')")
        .bind(TENANT)
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Sweep Ltd','company','GB','SWEEP3B')",
    )
    .bind(ENTITY)
    .bind(TENANT)
    .execute(owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Sweep Ordinaries','equity_share',1000)",
    )
    .bind(ASSET)
    .bind(TENANT)
    .bind(ENTITY)
    .execute(owner)
    .await
    .expect("asset");
    sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,'ZZSWEEP3B0',1000,'complete',8390) returning id",
    )
    .bind(TENANT)
    .bind(ASSET)
    .fetch_one(owner)
    .await
    .expect("chain asset")
}

/// The stored hash is the ABANDONED block's; the canonical block at that
/// number holds our extrinsic. The correction is a second row, finalized.
#[tokio::test]
async fn a_stale_row_is_corrected_by_a_new_row_and_a_canonical_row_is_refused() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    let chain_asset = seed(&owner).await;

    let stored = vec![0xebu8; 32];
    let canonical = vec![0xb1u8; 32];
    let extrinsic = vec![0x71u8; 32];
    let stale_id: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_evidence
           (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
         values ($1::uuid, $2, 'mint_asset', $3, 25833460, $4, 'ConfidentialAssets(AssetMinted', now() - interval '1 day')
         returning id",
    )
    .bind(TENANT)
    .bind(chain_asset)
    .bind(&extrinsic)
    .bind(&stored)
    .fetch_one(&owner)
    .await
    .expect("the stale row");

    let reads = RecordedReads::at(25_871_126, BlockHash::from_slice(&[7u8; 32]))
        .record(
            keys::block_hash(25833460),
            Recorded::Bytes(canonical.clone()),
        )
        .record(
            keys::block_holds_extrinsic(&canonical, &extrinsic),
            Recorded::Bool(true),
        );

    // THE SWEEP SAYS STALE, by row.
    let sweep = evidence::sweep(&db, &reads).await.expect("the sweep");
    let mine: Vec<_> = sweep.iter().filter(|(r, _)| r.id == stale_id).collect();
    assert_eq!(mine.len(), 1);
    assert!(
        matches!(mine[0].1, evidence::Verdict::Stale { .. }),
        "the stored hash is not the chain's: {:?}",
        mine[0].1
    );

    // THE CORRECTION IS A NEW ROW — same anchor, step, extrinsic and events;
    // the finalized number and hash; observed now.
    let corrected = evidence::correct(&db, &reads, stale_id)
        .await
        .expect("the correction");
    assert_eq!(corrected.block_hash, canonical);
    assert_eq!(corrected.block_number, 25833460);
    assert_eq!(corrected.step, "mint_asset");
    assert_eq!(corrected.chain_asset_id, Some(chain_asset));
    assert_eq!(corrected.extrinsic_hash, Some(extrinsic.clone()));
    let rows = sqlx::query(
        "select id, block_hash, observed_at from chain_evidence
          where chain_asset_id = $1 order by observed_at",
    )
    .bind(chain_asset)
    .fetch_all(&owner)
    .await
    .expect("both rows");
    assert_eq!(
        rows.len(),
        2,
        "the old row stands; the correction is a second row"
    );
    assert_eq!(rows[0].get::<Vec<u8>, _>("block_hash"), stored);
    assert_eq!(rows[1].get::<Vec<u8>, _>("block_hash"), canonical);
    assert_eq!(rows[1].get::<uuid::Uuid, _>("id"), corrected.id);

    // A ROW ALREADY CANONICAL IS REFUSED — a correction of nothing is a duplicate.
    let err = evidence::correct(&db, &reads, corrected.id)
        .await
        .unwrap_err()
        .to_string();
    assert!(err.contains("already"), "{err}");

    // And the sweep now reads MATCH for the corrected row.
    let sweep = evidence::sweep(&db, &reads).await.expect("the sweep again");
    let (_, v) = sweep
        .iter()
        .find(|(r, _)| r.id == corrected.id)
        .expect("the new row");
    assert_eq!(*v, evidence::Verdict::Match);

    sweep_rows(&owner).await;
}
