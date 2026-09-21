//! PR 10, post-sitting — F-S7-2: THE EARLY-WRITE COUNTER IS PER-TENANT.
//!
//! Sitting Seven read `early, not yet replayed: 12` on its first dry run, on a
//! database where every ingest had run and every leg row existed, and watched
//! it climb 12 → 15 → 17 → 20 → 21 → 22 → 23 across the sitting, never
//! falling (record 0.8, F-S7-2; 2.13, 4.1, 4.3, 4.5, 6.3). The count ran in
//! an untenanted transaction: `chain_settlement_legs` has only its
//! tenant-isolation policy under FORCE RLS (0026), so the service role saw no
//! leg row, the `not exists` was vacuously true, and every harvested leg
//! event of every settlement counted. The pass line's own `early` bucket,
//! decided inside the tenant context of the apply, was right throughout.
//!
//! This is the test that would have caught it: the SERVICE role, FORCE RLS
//! on, a leg row planted under its tenant — and the count must fall. It
//! asserts by delta against whatever else the database holds (the reference
//! lanes are this file's own, rule 27), and the pair that diverges most is
//! the leg row's arrival: before it the write is early on any reading; after
//! it, the tip still counts the write and the fix does not.
//!
//! Database-backed, under the gate against the named database (R51).
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::interpret::early_not_yet_replayed;

#[path = "common/gate.rs"]
mod gate;

/// Two tenants, so the count is shown to be taken under each one's own
/// context and summed: `e53e0000-0002-…` and `e53e0000-0003-…` (the
/// `done_not_harvested` fixture holds `e53e0000-0001-…`).
struct Tenant {
    tenant: &'static str,
    entity: &'static str,
    asset: &'static str,
    code: &'static str,
    on_chain: i32,
}

const A: Tenant = Tenant {
    tenant: "e53e0000-0002-4000-8000-000000000001",
    entity: "e53e0000-0002-4000-8000-000000000002",
    asset: "e53e0000-0002-4000-8000-000000000003",
    code: "ZZEARLY72A",
    on_chain: 8395,
};
const B: Tenant = Tenant {
    tenant: "e53e0000-0003-4000-8000-000000000001",
    entity: "e53e0000-0003-4000-8000-000000000002",
    asset: "e53e0000-0003-4000-8000-000000000003",
    code: "ZZEARLY72B",
    on_chain: 8396,
};

struct Planted {
    settlement: uuid::Uuid,
    settlement_ref: Vec<u8>,
}

struct Fixture {
    db: ChainDb,
    owner: sqlx::PgPool,
    a: Planted,
    b: Planted,
    /// A block range of this file's own, above everything harvested (rule 27):
    /// `+ 1000 + 47 * 300` — `done_not_harvested` holds 45, the interpreter's
    /// strangers test 46, its per-test fixtures `n` up to 32.
    block: i64,
}

async fn sweep(owner: &sqlx::PgPool) {
    for t in [A, B] {
        for (table, col) in [
            ("chain_settlement_legs", "tenant_id"),
            ("chain_settlements", "tenant_id"),
            ("chain_assets", "tenant_id"),
            ("assets", "tenant_id"),
            ("legal_entities", "tenant_id"),
            ("tenants", "id"),
        ] {
            sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
                .bind(t.tenant)
                .execute(owner)
                .await
                .expect("sweep");
        }
    }
}

async fn plant(owner: &sqlx::PgPool, t: &Tenant, slug: &str) -> Planted {
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Early Co',$2)")
        .bind(t.tenant)
        .bind(slug)
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Early Ltd','company','GB',$3)",
    )
    .bind(t.entity)
    .bind(t.tenant)
    .bind(t.code)
    .execute(owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Early Ordinaries','equity_share',1000)",
    )
    .bind(t.asset)
    .bind(t.tenant)
    .bind(t.entity)
    .execute(owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id",
    )
    .bind(t.tenant)
    .bind(t.asset)
    .bind(t.code)
    .bind(t.on_chain)
    .fetch_one(owner)
    .await
    .expect("chain asset");
    // THE REFERENCE LANE: `0xd6 0x72` leads (F-S7-2's number), with a fresh
    // uuid tail every run — `chain_events` is append-only for everyone, and a
    // constant reference would be carried by yesterday's rows (rule 27). The
    // interpreter's fixtures lead with `0xc0`, its orphan with `0xd0`, the
    // harness with `0xd0 + n`, `done_not_harvested` with `0xd5 0x3e`.
    let mut settlement_ref = vec![0u8; 32];
    settlement_ref[0] = 0xd6;
    settlement_ref[1] = 0x72;
    settlement_ref[2..18].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id,origin,settlement_ref,domain_state,chain_asset_id)
         values ($1::uuid,'external',$2,'rejected',$3) returning id",
    )
    .bind(t.tenant)
    .bind(&settlement_ref)
    .bind(chain_asset)
    .fetch_one(owner)
    .await
    .expect("settlement");
    Planted {
        settlement,
        settlement_ref,
    }
}

async fn fixture() -> Option<Fixture> {
    let urls = gate::database_urls()?;
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    sweep(&owner).await;
    let a = plant(&owner, &A, "early-72a").await;
    let b = plant(&owner, &B, "early-72b").await;
    let block: i64 = sqlx::query_scalar(
        "select coalesce(max(block_number),0) + 1000 + 47 * 300 from chain_events",
    )
    .fetch_one(&owner)
    .await
    .expect("a free block");
    Some(Fixture {
        db,
        owner,
        a,
        b,
        block,
    })
}

impl Fixture {
    /// The harvest's word: a `MediatorRejected` on leg 0 of the settlement —
    /// the write Sitting Seven's 4.3 named `1 early`.
    async fn harvested_leg_event(&self, p: &Planted, index: i32) {
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1,$2,'ConfidentialAssets.MediatorRejected',$3,0,$4) on conflict do nothing",
        )
        .bind(self.block)
        .bind(index)
        .bind(&p.settlement_ref)
        .bind(vec![70u8, 10, 0, 0])
        .execute(&self.owner)
        .await
        .expect("a harvested leg event");
    }

    /// The ingest's word: the leg row, written under its tenant, carrying the
    /// rejection the replay put on it (record 4.4: `pending / pending /
    /// rejected`).
    async fn leg_row(&self, t: &Tenant, p: &Planted) {
        sqlx::query(
            "insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                  amount, sender_status, receiver_status, mediator_status)
             values ($1::uuid,$2,0,decode(repeat('d6',32),'hex'),decode(repeat('72',32),'hex'),
                     13,'pending','pending','rejected')",
        )
        .bind(t.tenant)
        .bind(p.settlement)
        .execute(&self.owner)
        .await
        .expect("the leg row");
    }

    async fn count(&self) -> i64 {
        early_not_yet_replayed(&self.db)
            .await
            .expect("the epilogue's count")
    }
}

/// THE COUNT FALLS WHEN THE LEG ROW ARRIVES, tenant by tenant. Two harvested
/// leg writes with no leg rows are two early writes on any reading; A's leg
/// row (its ingest has replayed) leaves B's alone; B's leaves none. On
/// `9e60ac5` the second and third assertions read `base + 2`: the service
/// role, untenanted, sees no leg row of anyone's.
#[tokio::test]
async fn the_early_count_is_taken_under_each_settlements_tenant() {
    let Some(f) = fixture().await else {
        return;
    };
    let base = f.count().await;

    f.harvested_leg_event(&f.a, 3).await;
    f.harvested_leg_event(&f.b, 4).await;
    assert_eq!(
        f.count().await,
        base + 2,
        "two harvested leg writes, no leg row for either: both are early"
    );

    f.leg_row(&A, &f.a).await;
    assert_eq!(
        f.count().await,
        base + 1,
        "A's ingest has written its leg: A's write is replayed, B's is still early"
    );

    f.leg_row(&B, &f.b).await;
    assert_eq!(
        f.count().await,
        base,
        "every leg row exists: nothing is early — the 18th's opening pass reads 0, not 12"
    );

    sweep(&f.owner).await;
}
