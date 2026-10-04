//! R-7 — THE HEALING PASS FINDS EACH ASSET ONCE, UNDER ITS OWN TENANT
//! (chain chore 1, decoy (b)).
//!
//! `heal_readbacks` iterated the tenants of completed bursts and read
//! `chain_assets` under each — but migration 0037's discovery policy shows
//! every tenant's rows under any tenant's context, so each asset came back once
//! PER TENANT, tagged with whichever tenant's pass found it. The supply write
//! then matched no row, the seat upsert tripped RLS, and the first refusal ended
//! the pass. Two tenants, each with a completed burst and one unhealed asset,
//! is the smallest world in which the defect shows: four findings, two of them
//! wrong.
//!
//! A THIRD TENANT, WITH NO COMPLETED BURST (commit 4, declared — a stronger
//! decoy, nothing weakened). Under 0037 every pass also sees ITS unhealed row,
//! and a pass that did not name its own tenant took the table's first
//! twenty-five rows in every pass: on a database holding more than that, the
//! two above were never found (measured on the gate database: 115 visible).
//! The third tenant's row makes that red on ANY database — on a clean one the
//! unnamed read returns it, on a full one it returns rows of tenants with no
//! completed burst — so the claim is asserted twice: its row is not found,
//! and every row found belongs to a tenant with a completed burst.
//!
//! THIS FILE'S NAMESPACE (rule 27): ids `4ea1ed00-{lane:04}-4000-8000-{slot:012}`,
//! on-chain ids `4_270_000 + lane`, chain codes `ZZHEAL{lane:03}`. Swept before
//! and after.

use fiamora_chain_gateway::chain::{discover_unhealed, Unhealed};
use fiamora_chain_gateway::db::ChainDb;
use uuid::Uuid;

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

fn id(lane: u8, slot: u8) -> String {
    format!("4ea1ed00-{lane:04}-4000-8000-{slot:012}")
}

async fn sweep(owner: &sqlx::PgPool, lane: u8) {
    let tenant = id(lane, 1);
    for t in [
        "chain_jobs",
        "chain_asset_seats",
        "chain_assets",
        "assets",
        "legal_entities",
        "tenants",
    ] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(&tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

/// A tenant with one complete asset whose chain supply was never read back —
/// and, when `burst_done`, the `done` tokenize job the discovery iterates.
async fn plant(owner: &sqlx::PgPool, lane: u8, burst_done: bool) -> Unhealed {
    sweep(owner, lane).await;
    let tenant = id(lane, 1);
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid, 'Heal Co', $2)")
        .bind(&tenant)
        .bind(format!("heal-discovery-{lane}"))
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1::uuid, $2::uuid, 'Heal Ltd', 'company', 'GB', $3)",
    )
    .bind(id(lane, 2))
    .bind(&tenant)
    .bind(format!("HEAL{lane:03}"))
    .execute(owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1::uuid, $2::uuid, $3::uuid, 'Heal', 'equity_share', 1000)",
    )
    .bind(id(lane, 3))
    .bind(&tenant)
    .bind(id(lane, 2))
    .execute(owner)
    .await
    .expect("asset");
    let on_chain = 4_270_000_i64 + i64::from(lane);
    let chain_asset: Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
         values ($1::uuid, $2::uuid, $3, 1000, 'complete', $4) returning id",
    )
    .bind(&tenant)
    .bind(id(lane, 3))
    .bind(format!("ZZHEAL{lane:03}"))
    .bind(on_chain)
    .fetch_one(owner)
    .await
    .expect("an unhealed complete asset — chain_total_supply left null");
    if burst_done {
        sqlx::query(
            "insert into chain_jobs (tenant_id, kind, domain_ref, state)
             values ($1::uuid, 'tokenize', $2, 'done')",
        )
        .bind(&tenant)
        .bind(id(lane, 3))
        .execute(owner)
        .await
        .expect("the burst's done tokenize job");
    }
    Unhealed {
        chain_asset_id: chain_asset,
        tenant_id: tenant.parse().expect("uuid"),
        on_chain_asset_id: on_chain,
    }
}

#[tokio::test]
async fn the_healing_discovery_returns_each_unhealed_asset_once_under_its_own_tenant() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");

    let a = plant(&owner, 1, true).await;
    let b = plant(&owner, 2, true).await;
    let c = plant(&owner, 3, false).await;

    let found = discover_unhealed(&db).await.expect("discovery");
    let done_tenants: Vec<Uuid> = sqlx::query_scalar(
        "select distinct tenant_id from chain_jobs where kind = 'tokenize' and state = 'done'",
    )
    .fetch_all(&owner)
    .await
    .expect("the tenants with a completed burst");
    sweep(&owner, 1).await;
    sweep(&owner, 2).await;
    sweep(&owner, 3).await;

    // OTHER FILES' ROWS MAY BE IN THE TABLE; the first claim is about these two.
    let ours: Vec<&Unhealed> = found
        .iter()
        .filter(|u| u.chain_asset_id == a.chain_asset_id || u.chain_asset_id == b.chain_asset_id)
        .collect();
    assert_eq!(
        ours.len(),
        2,
        "each asset once, however many tenants' passes can see it: {ours:?}"
    );
    assert!(ours.contains(&&a), "A under ITS OWN tenant: {ours:?}");
    assert!(ours.contains(&&b), "B under ITS OWN tenant: {ours:?}");
    assert!(
        !found.iter().any(|u| u.chain_asset_id == c.chain_asset_id),
        "a tenant with no completed burst is not this pass's to heal: {found:?}"
    );
    assert!(
        found.iter().all(|u| done_tenants.contains(&u.tenant_id)),
        "each pass names its own tenant — every row found is a completed burst's: {found:?}"
    );
}
