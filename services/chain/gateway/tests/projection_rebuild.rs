//! PR 11, G1, item 1(c) — THE PROJECTION REBUILDS FROM THE HARVEST (C47, C46).
//!
//! Recovery is replay of the chain's word we already hold: `chain_events` is
//! the harvest, append-only, and every transition is idempotent by
//! construction — so a projection emptied and re-interpreted from its harvest
//! reaches the same sums, and a projection re-interpreted WITHOUT emptying
//! changes nothing, every row refused by the unique index of 0038. This
//! binary pins both, per block through `interpret_block` (the fixture's own
//! path; the cold-start-by-cursor-deletion walk is measured on scratch and at
//! the sitting, not here — the in-crate fixtures run in parallel and address
//! blocks by number, and a test that parked the singleton cursor would race
//! them). The `holdings :` line's two counts are the assertion's instrument:
//! `written` on the first pass and the rebuild, `refused` on a pass over
//! rows that already exist.
//!
//! The mutation (rule 10, a rolled-back transaction): the unique index
//! dropped — the third pass then writes four rows and the sums double.
//!
//! Own binary; own tenant `e53e0000-0006-…`; on-chain id 8399; reference lane
//! `0xd7 0x1c` with a fresh uuid tail; block lane `+ 1000 + 49 * 300`
//! (48 is `holdings_read`'s, 47 `early_not_yet_replayed`'s). Rule 27.
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::holdings;
use fiamora_chain_gateway::interpret::interpret_block;

#[path = "common/gate.rs"]
mod gate;

const TENANT: &str = "e53e0000-0006-4000-8000-000000000001";
const ENTITY: &str = "e53e0000-0006-4000-8000-000000000002";
const ASSET: &str = "e53e0000-0006-4000-8000-000000000003";

struct Fixture {
    db: ChainDb,
    owner: sqlx::PgPool,
    tenant: uuid::Uuid,
    settlement: uuid::Uuid,
    settlement_ref: Vec<u8>,
    block: i64,
}

async fn sweep(owner: &sqlx::PgPool) {
    for (table, col) in [
        ("chain_holdings_events", "tenant_id"),
        ("chain_settlement_legs", "tenant_id"),
        ("chain_jobs", "tenant_id"),
        ("chain_settlements", "tenant_id"),
        ("chain_assets", "tenant_id"),
        ("assets", "tenant_id"),
        ("legal_entities", "tenant_id"),
        ("tenants", "id"),
    ] {
        sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
            .bind(TENANT)
            .execute(owner)
            .await
            .expect("sweep");
    }
}

async fn fixture() -> Option<Fixture> {
    let urls = gate::database_urls()?;
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    sweep(&owner).await;
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Rebuild Co','rebuild-1c')")
        .bind(TENANT)
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Rebuild Ltd','company','GB','REB1C')",
    )
    .bind(ENTITY)
    .bind(TENANT)
    .execute(&owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Rebuild Ordinaries','equity_share',1000)",
    )
    .bind(ASSET)
    .bind(TENANT)
    .bind(ENTITY)
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,'ZZREBUILD1',1000,'complete',8399) returning id",
    )
    .bind(TENANT)
    .bind(ASSET)
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    let mut settlement_ref = vec![0u8; 32];
    settlement_ref[0] = 0xd7;
    settlement_ref[1] = 0x1c;
    settlement_ref[2..18].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id,origin,settlement_ref,domain_state,chain_asset_id)
         values ($1::uuid,'external',$2,'pending',$3) returning id",
    )
    .bind(TENANT)
    .bind(&settlement_ref)
    .bind(chain_asset)
    .fetch_one(&owner)
    .await
    .expect("settlement");
    // Two legs, both affirmed both sides: leg 0 moves 250, leg 1 moves 75.
    for (leg, amount) in [(0i16, 250i64), (1, 75)] {
        sqlx::query(
            "insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                  amount, sender_status, receiver_status, mediator_status)
             values ($1::uuid,$2,$3,decode(repeat('a1',32),'hex'),decode(repeat('b2',32),'hex'),
                     $4,'affirmed','affirmed','affirmed')",
        )
        .bind(TENANT)
        .bind(settlement)
        .bind(leg)
        .bind(amount)
        .execute(&owner)
        .await
        .expect("leg");
    }
    let block: i64 = sqlx::query_scalar(
        "select coalesce(max(block_number),0) + 1000 + 49 * 300 from chain_events",
    )
    .fetch_one(&owner)
    .await
    .expect("a free block");
    // The harvest: leg 0 claimed at `block`, leg 1 claimed at `block + 1`.
    for (offset, leg) in [(0i64, 0i32), (1, 1)] {
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1, 3, 'ConfidentialAssets.ReceiverClaimed', $2, $3, $4)",
        )
        .bind(block + offset)
        .bind(&settlement_ref)
        .bind(leg)
        .bind(vec![70u8, 15])
        .execute(&owner)
        .await
        .expect("a harvested claim");
    }
    Some(Fixture {
        db,
        owner,
        tenant: TENANT.parse().unwrap(),
        settlement,
        settlement_ref,
        block,
    })
}

impl Fixture {
    /// Interprets the two claim blocks in order and returns the summed
    /// `(holdings_written, holdings_refused)` over both.
    async fn interpret_both(&self) -> (u64, u64) {
        let mut written = 0;
        let mut refused = 0;
        for offset in [0, 1] {
            let r = interpret_block(&self.db, None, self.block + offset)
                .await
                .expect("the block interprets");
            written += r.holdings_written;
            refused += r.holdings_refused;
        }
        (written, refused)
    }

    async fn sums(&self) -> Vec<(u8, i64, u64)> {
        holdings::read_tenant(&self.db, self.tenant)
            .await
            .expect("the derived read")
            .into_iter()
            .map(|l| (l.holding.account[0], l.holding.sum, l.holding.rows))
            .collect()
    }

    async fn row_count(&self) -> i64 {
        sqlx::query_scalar("select count(*) from chain_holdings_events where settlement_id = $1")
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .unwrap()
    }
}

/// EMPTIED AND REBUILT, THE SAME SUM; NOT EMPTIED, NOTHING WRITTEN.
#[tokio::test]
async fn the_projection_rebuilds_from_the_harvest_to_the_same_sum() {
    let Some(f) = fixture().await else {
        return;
    };
    // THE FIRST INTERPRETATION: four rows, all written.
    assert_eq!(
        f.interpret_both().await,
        (4, 0),
        "four holdings rows written, none refused"
    );
    let before = f.sums().await;
    assert_eq!(
        before,
        vec![(0xa1, -325, 2), (0xb2, 325, 2)],
        "the sender −325 over two rows, the receiver +325"
    );
    assert_eq!(f.row_count().await, 4);

    // THE REBUILD: the projection emptied as the owner — the one door with
    // DELETE (`fiamora_chain` holds none, C19/C21) — and the same blocks
    // re-interpreted from the harvest.
    sqlx::query("delete from chain_holdings_events where settlement_id = $1")
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("emptied by the owner");
    assert_eq!(f.row_count().await, 0);
    assert_eq!(
        f.interpret_both().await,
        (4, 0),
        "the rebuild writes the four rows again"
    );
    assert_eq!(
        f.sums().await,
        before,
        "the rebuilt projection sums the same"
    );

    // THE THIRD PASS, NOT EMPTIED: every row refused by the unique index of
    // 0038 — the `holdings :` line's other count — and the sums unchanged.
    assert_eq!(
        f.interpret_both().await,
        (0, 4),
        "nothing written, four refused (already present)"
    );
    assert_eq!(f.sums().await, before);
    assert_eq!(
        f.row_count().await,
        4,
        "re-interpreting a block changes nothing (C47)"
    );

    let _ = &f.settlement_ref;
    sweep(&f.owner).await;
}
