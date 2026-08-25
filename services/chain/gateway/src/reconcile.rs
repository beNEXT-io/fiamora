//! THE ROWS THE WATCHER WRITES — SPEC-0004 C10, C14, C23, C43.
//!
//! Everything chain-derived is written here and by nothing else. The app holds
//! `SELECT` on these tables and `INSERT` on `chain_jobs` alone, so "the watcher
//! is the only writer of chain-derived rows" (C23) is a grant rather than a
//! convention — and this module is the writer that grant permits.
//!
//! # The row exists before the first extrinsic
//!
//! C10: *"the `chain_assets` row and its generated code exist before the first
//! extrinsic, so resumption reuses both"*. That ordering is what makes a burst
//! resumable rather than restartable — the stable id is the generator's input,
//! so the code cannot be regenerated unless the row was there first.
//!
//! So `begin` creates the row in `pending` and mints the code; the burst then
//! moves it through `registering → creating → minting → complete`. A crash
//! anywhere leaves a row that says where it got to.

use anyhow::{Context, Result};
use sqlx::Row;
use uuid::Uuid;

use crate::burst::BurstState;
use crate::db::ChainDb;

/// What a resumed burst needs to know.
#[derive(Debug, Clone)]
pub struct ChainAsset {
    pub id: Uuid,
    pub code: String,
    pub supply: i64,
    pub on_chain_asset_id: Option<i64>,
    pub burst_state: String,
}

/// Creates the `chain_assets` row, or returns the one already there (C10, C11).
///
/// IDEMPOTENT ON THE DOMAIN ASSET, which is C11 enforced by
/// `unique(chain_assets.asset_id)` rather than by convention. A second burst for
/// one domain asset finds the first row and resumes it; it does not mint a
/// second code, and it cannot create a second asset.
///
/// The code is generated from the row's OWN id, which means the insert and the
/// code cannot be separated: there is no window in which a row exists without a
/// code, and no way to regenerate a different one later.
pub async fn begin(
    db: &ChainDb,
    tenant_id: Uuid,
    asset_id: Uuid,
    supply: i64,
    salt: &[u8],
) -> Result<ChainAsset> {
    db.with_tenant(tenant_id, move |tx| {
        let salt = salt.to_vec();
        Box::pin(async move {
            if let Some(row) = sqlx::query(
                "select id, code, supply, on_chain_asset_id, burst_state
                   from chain_assets where asset_id = $1",
            )
            .bind(asset_id)
            .fetch_optional(&mut **tx)
            .await?
            {
                return Ok(ChainAsset {
                    id: row.get("id"),
                    code: row.get("code"),
                    supply: row.get("supply"),
                    on_chain_asset_id: row.get("on_chain_asset_id"),
                    burst_state: row.get("burst_state"),
                });
            }

            // The stable id is minted here so the code can be derived from it in
            // the same statement — `gen_random_uuid()` in the INSERT would leave
            // the code needing a second write, and a row with no code is a row a
            // resumption cannot use.
            let id = Uuid::new_v4();
            let code = crate::code::neutral_code(&salt, &id.to_string());

            let row = sqlx::query(
                "insert into chain_assets
                     (id, tenant_id, asset_id, code, decimals, supply, burst_state)
                 values ($1, $2, $3, $4, 0, $5, 'pending')
                 returning id, code, supply, on_chain_asset_id, burst_state",
            )
            .bind(id)
            .bind(tenant_id)
            .bind(asset_id)
            .bind(&code)
            .bind(supply)
            .fetch_one(&mut **tx)
            .await
            .context("insert chain_assets — is the domain asset in this tenant?")?;

            Ok(ChainAsset {
                id: row.get("id"),
                code: row.get("code"),
                supply: row.get("supply"),
                on_chain_asset_id: row.get("on_chain_asset_id"),
                burst_state: row.get("burst_state"),
            })
        })
    })
    .await
}

/// Moves the burst to a state.
pub async fn set_state(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    state: BurstState,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_assets set burst_state = $2 where id = $1")
                .bind(chain_asset_id)
                .bind(state.as_str())
                .execute(&mut **tx)
                .await?;
            Ok(())
        })
    })
    .await
}

/// Records the chain's assigned `u32` — C14's one persistable identity fact.
///
/// `on_chain_asset_id` is null until `AssetCreated` confirms, per the spec's own
/// table note. Writing it is what turns the row from "we asked" into "the chain
/// answered", and it is the resumption point every later step reads.
pub async fn record_asset_id(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    on_chain: u32,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_assets set on_chain_asset_id = $2 where id = $1")
                .bind(chain_asset_id)
                .bind(i64::from(on_chain))
                .execute(&mut **tx)
                .await?;
            Ok(())
        })
    })
    .await
}

/// Marks the burst complete.
pub async fn complete(db: &ChainDb, tenant_id: Uuid, chain_asset_id: Uuid) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_assets
                    set burst_state = 'complete', completed_at = now()
                  where id = $1",
            )
            .bind(chain_asset_id)
            .execute(&mut **tx)
            .await?;
            Ok(())
        })
    })
    .await
}

/// Notarises one confirmed extrinsic — C14, into `chain_evidence` (#104).
///
/// APPEND-ONLY, and the grant is what enforces it: the service holds INSERT and
/// no UPDATE, so a correction is a new row saying what was later observed rather
/// than a rewrite of what was recorded. Evidence that can be edited is not
/// evidence.
///
/// Anchored to the chain asset for the burst. The settlement arm exists in the
/// table from birth (#104's ruling: born complete means both) and is written by
/// PR 7/8.
pub async fn record_evidence(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    evidence: &crate::burst::Evidence,
) -> Result<()> {
    let step = evidence.step.to_string();
    let extrinsic_hash = evidence.extrinsic_hash.clone();
    let block_hash = hex::decode(evidence.block_hash.trim_start_matches("0x")).unwrap_or_default();
    let block_number = evidence.block_number;
    let events = evidence.events.join(", ");

    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_evidence
                     (tenant_id, chain_asset_id, step, extrinsic_hash,
                      block_number, block_hash, events, observed_at)
                 values ($1, $2, $3, $4, $5, $6, $7, now())",
            )
            .bind(tenant_id)
            .bind(chain_asset_id)
            .bind(&step)
            .bind(&extrinsic_hash)
            .bind(block_number)
            .bind(&block_hash)
            .bind(&events)
            .execute(&mut **tx)
            .await
            .context("insert chain_evidence")?;
            Ok(())
        })
    })
    .await
}
