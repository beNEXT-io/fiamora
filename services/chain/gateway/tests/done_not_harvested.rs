//! PR 10, G1, item 3(e) — THE DONE-JOB PRINT.
//!
//! A job is `done` when its act is final (3(a)); the harvest is the chain's
//! word for the same act, and the interpreter's cursor says how far that word
//! has been read. When the cursor is well past the block a done job's evidence
//! names and no event of the act's kind has been harvested for its settlement,
//! two witnesses disagree — and `interpret-once`'s epilogue says so, one line
//! per job, a print and never a state change:
//!
//!   done, not harvested: <job> (<act>, block N)
//!
//! Database-backed, under the gate against the scratch database (R51). The
//! cursor is an ARGUMENT here, not the singleton row: the interpreter's cursor
//! is shared by every test in the crate, and a test that moved it would win it
//! from the test that asserts it (rule 27).
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::interpret::{done_not_harvested, NOT_HARVESTED_LAG};

#[path = "common/gate.rs"]
mod gate;

const TENANT: &str = "e53e0000-0001-4000-8000-000000000001";
const ENTITY: &str = "e53e0000-0001-4000-8000-000000000002";
const ASSET: &str = "e53e0000-0001-4000-8000-000000000003";

struct Fixture {
    db: ChainDb,
    owner: sqlx::PgPool,
    settlement: uuid::Uuid,
    settlement_ref: Vec<u8>,
    /// A block range of this file's own, above everything harvested (rule 27).
    block: i64,
}

async fn sweep(owner: &sqlx::PgPool) {
    for (t, col) in [
        ("chain_jobs", "tenant_id"),
        ("chain_evidence", "tenant_id"),
        ("chain_settlements", "tenant_id"),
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

async fn fixture() -> Option<Fixture> {
    let urls = gate::database_urls()?;
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    sweep(&owner).await;
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Epilogue Co','epilogue-3e')")
        .bind(TENANT)
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Epilogue Ltd','company','GB','EPI3E')",
    )
    .bind(ENTITY)
    .bind(TENANT)
    .execute(&owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Epilogue Ordinaries','equity_share',1000)",
    )
    .bind(ASSET)
    .bind(TENANT)
    .bind(ENTITY)
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,'ZZEPILOG3E',1000,'complete',8393) returning id",
    )
    .bind(TENANT)
    .bind(ASSET)
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    // THE REFERENCE LANE: `0xd5 0x3e` leads. The interpreter's fixtures lead
    // with `0xc0`, its orphan with `0xd0`, the harness with `0xd0 + n` keys;
    // nothing else in the tree leads a settlement_ref with `0xd5`.
    //
    // AND A FRESH TAIL EVERY RUN (rule 27). `chain_events` is append-only for
    // everyone, and this test harvests a `MediatorRejected` under its reference
    // to prove the harvest silences the line. With a constant reference that
    // row outlived the run: the test passed on the night it was written and
    // failed the next morning, the mediate "carried" by yesterday's event. A
    // real settlement's reference is unique to it; the fixture's is too.
    let mut settlement_ref = vec![0u8; 32];
    settlement_ref[0] = 0xd5;
    settlement_ref[1] = 0x3e;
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
    // `chain_events` is append-only for everyone: a lane of this file's own,
    // above everything harvested and above the interpreter fixtures' lanes
    // (which reach `+ 1000 + 32 * 300`).
    let block: i64 = sqlx::query_scalar(
        "select coalesce(max(block_number),0) + 1000 + 45 * 300 from chain_events",
    )
    .fetch_one(&owner)
    .await
    .expect("a free block");
    Some(Fixture {
        db,
        owner,
        settlement,
        settlement_ref,
        block,
    })
}

impl Fixture {
    async fn done_job(&self, kind: &str, domain_ref: &str) -> uuid::Uuid {
        sqlx::query_scalar(
            "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
             values ($1::uuid,$2,$3,'done',$4) returning id",
        )
        .bind(TENANT)
        .bind(kind)
        .bind(domain_ref)
        .bind(self.settlement)
        .fetch_one(&self.owner)
        .await
        .expect("a done job")
    }

    async fn evidence(&self, step: &str, block: i64) {
        sqlx::query(
            "insert into chain_evidence
               (tenant_id, settlement_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
             values ($1::uuid, $2, $3, $4, $5, $6, 'ConfidentialAssets(…)', now())",
        )
        .bind(TENANT)
        .bind(self.settlement)
        .bind(step)
        .bind(vec![0x3eu8; 32])
        .bind(block)
        .bind(vec![0x3fu8; 32])
        .execute(&self.owner)
        .await
        .expect("an evidence row");
    }

    async fn harvested(&self, kind: &str, block: i64, index: i32) {
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1,$2,$3,$4,0,$5) on conflict do nothing",
        )
        .bind(block)
        .bind(index)
        .bind(kind)
        .bind(&self.settlement_ref)
        .bind(vec![70u8, 16])
        .execute(&self.owner)
        .await
        .expect("a harvested event");
    }
}

/// THE LINE, AND WHAT SILENCES IT. A done `mediate` whose evidence sits more
/// than ten blocks behind the cursor with no mediator event harvested for its
/// settlement is named; at ten blocks or fewer it is not (the lag is the
/// watcher's slack, not a disagreement); a harvested `MediatorRejected` — the
/// refusal is one of the mediator's two words — silences it; and a done job
/// with no settlement act of its own is never a candidate.
#[tokio::test]
async fn a_done_job_the_harvest_never_carried_is_named_in_the_epilogue() {
    let Some(f) = fixture().await else {
        return;
    };
    let mediate = f.done_job("mediate", &f.settlement.to_string()).await;
    f.evidence("mediator_affirmation", f.block).await;
    // An ingest is domain work, not a chain act: no evidence step, no event.
    let _ingest = f.done_job("ingest", &f.settlement.to_string()).await;
    // A done claim whose evidence is CURRENT — one block behind — is not named.
    let _claim = f.done_job("claim", &f.settlement.to_string()).await;
    f.evidence("receiver_claim", f.block + 20).await;

    let expected = format!(
        "done, not harvested: {mediate} (mediate, block {})",
        f.block
    );

    let lines = done_not_harvested(&f.db, f.block + NOT_HARVESTED_LAG + 1, NOT_HARVESTED_LAG)
        .await
        .expect("the epilogue");
    assert_eq!(
        lines,
        vec![expected.clone()],
        "past the lag, the mediate is named and nothing else"
    );

    let lines = done_not_harvested(&f.db, f.block + NOT_HARVESTED_LAG, NOT_HARVESTED_LAG)
        .await
        .expect("the epilogue");
    assert!(
        lines.is_empty(),
        "within the lag nothing is named: {lines:?}"
    );

    // THE HARVEST SILENCES IT — the check reads the chain's word, not ours.
    f.harvested("ConfidentialAssets.MediatorRejected", f.block, 3)
        .await;
    let lines = done_not_harvested(&f.db, f.block + NOT_HARVESTED_LAG + 1, NOT_HARVESTED_LAG)
        .await
        .expect("the epilogue");
    assert!(
        lines.is_empty(),
        "a harvested MediatorRejected is the mediator's act on chain: {lines:?}"
    );

    // A second act of the SAME settlement, judged on its own event: the claim,
    // now far behind the cursor, has no ReceiverClaimed — named, alone.
    let lines = done_not_harvested(
        &f.db,
        f.block + 20 + NOT_HARVESTED_LAG + 1,
        NOT_HARVESTED_LAG,
    )
    .await
    .expect("the epilogue");
    assert_eq!(lines.len(), 1, "{lines:?}");
    assert!(
        lines[0].contains("(claim, block ") && lines[0].contains(&_claim.to_string()),
        "{lines:?}"
    );

    sweep(&f.owner).await;
}
