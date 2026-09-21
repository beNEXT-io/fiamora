//! PR 11, G2, item 10 — `mint-audit` (was `decrypt-balance`), and F-11-G1-2:
//! THE ISSUER OF A DOMAIN ASSET IS RESOLVED BY THE ENTITY THE TOKENIZE JOB
//! NAMES, NEVER BY THE TENANT ALONE.
//!
//! `decrypt-balance` and `export-observer` both joined `chain_issuer_accounts`
//! to `chain_assets` on `tenant_id` and took whichever row the scan met first
//! — rule 16's shape, right only while a tenant holds one issuing entity. The
//! settle precondition had the same defect and was fixed first (F2); found a
//! third time, rule 9 fires and the resolution is written once,
//! `chain::issuer_of_asset`, through the queue's own record of which entity
//! the burst derived the account for (`params.legalEntityId`, C21).
//!
//! The decoy (rule 16): two entities, two issuer accounts, the STRANGER'S
//! PLANTED FIRST so the tenant-only join has a wrong answer to reach; and a
//! FAILED tokenize job for the same asset naming the stranger, planted first
//! too — the idempotency index is partial (`state <> 'failed'`), so a failed
//! twin can sit beside the job that ran. The mutation named in the commit:
//! the entity predicate dropped from the join.
//!
//! Lanes (rule 27): tenant `e53e0000-0010-…`, key bytes 0x7a (the stranger)
//! and 0x7b (the entity's), on-chain id 8410, code `ZZMINTAUD1`.

#[path = "common/gate.rs"]
mod gate;

const TENANT: &str = "e53e0000-0010-4000-8000-000000000001";

async fn sweep(owner: &sqlx::PgPool) {
    for (table, col) in [
        ("chain_jobs", "tenant_id"),
        ("chain_issuer_accounts", "tenant_id"),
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

async fn entity(owner: &sqlx::PgPool, name: &str, key: u8) -> uuid::Uuid {
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1,$2::uuid,$3,'company','GB',$4)",
    )
    .bind(id)
    .bind(TENANT)
    .bind(name)
    .bind(format!("mint-audit-{key:02x}"))
    .execute(owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into chain_issuer_accounts
             (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid, $2, $3, $3, $4)",
    )
    .bind(TENANT)
    .bind(id)
    .bind(vec![key; 32])
    .bind(format!("issuer/{id}"))
    .execute(owner)
    .await
    .expect("issuer account");
    id
}

/// One tenant, two issuing entities — the stranger first — one asset whose
/// tokenize job names the second; a failed tokenize twin naming the first.
async fn plant(owner: &sqlx::PgPool) -> (uuid::Uuid, uuid::Uuid) {
    sweep(owner).await;
    sqlx::query(
        "insert into tenants (id,name,slug) values ($1::uuid,'Mint Audit Co','mint-audit-co')",
    )
    .bind(TENANT)
    .execute(owner)
    .await
    .expect("tenant");
    let stranger = entity(owner, "Stranger Holdings Ltd", 0x7a).await;
    let ours = entity(owner, "Audited Holdings Ltd", 0x7b).await;
    let asset = uuid::Uuid::new_v4();
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1,$2::uuid,$3,'Audited Ordinaries','equity_share',1000)",
    )
    .bind(asset)
    .bind(TENANT)
    .bind(ours)
    .execute(owner)
    .await
    .expect("asset");
    sqlx::query(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id,chain_total_supply)
         values ($1::uuid,$2,'ZZMINTAUD1',1000,'complete',8410,1000)",
    )
    .bind(TENANT)
    .bind(asset)
    .execute(owner)
    .await
    .expect("chain asset");
    // THE FAILED TWIN FIRST, naming the stranger; then the job that ran.
    for (state, who) in [("failed", stranger), ("done", ours)] {
        sqlx::query(
            "insert into chain_jobs (tenant_id, kind, domain_ref, params, state)
             values ($1::uuid, 'tokenize', $2, $3::jsonb, $4)",
        )
        .bind(TENANT)
        .bind(asset.to_string())
        .bind(serde_json::json!({ "legalEntityId": who.to_string(), "supply": 1000 }))
        .bind(state)
        .execute(owner)
        .await
        .expect("tokenize job");
    }
    (asset, ours)
}

/// UNDER THE GATE: the asset's issuer is the entity the job that ran names —
/// its account, not the stranger's planted before it.
#[tokio::test]
async fn the_issuer_is_the_entity_the_tokenize_job_names_not_the_tenants_first() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = fiamora_chain_gateway::db::ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    let (asset, ours) = plant(&owner).await;

    let issuer = fiamora_chain_gateway::chain::issuer_of_asset(&db, asset)
        .await
        .expect("the issuer resolves");
    assert_eq!(
        issuer.legal_entity_id, ours,
        "the job's entity, not the stranger's"
    );
    assert_eq!(
        issuer.account_public_key,
        vec![0x7bu8; 32],
        "the entity's own account — the stranger's 0x7a… was planted first"
    );
    assert_eq!(issuer.tenant_id.to_string(), TENANT);
    assert_eq!(
        (
            issuer.code.as_str(),
            issuer.on_chain_asset_id,
            issuer.supply,
            issuer.chain_total_supply
        ),
        ("ZZMINTAUD1", Some(8410), 1000, Some(1000))
    );

    sweep(&owner).await;
}

/// An asset no tokenize job names resolves to nothing — in words that say
/// which precondition failed (rule 29), before any tenant context exists.
#[tokio::test]
async fn an_asset_never_tokenized_is_refused_in_words() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = fiamora_chain_gateway::db::ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let never = uuid::Uuid::new_v4();
    let err = fiamora_chain_gateway::chain::issuer_of_asset(&db, never)
        .await
        .expect_err("nothing to resolve");
    let text = format!("{err:#}");
    assert!(text.contains("no tokenize job for asset"), "{text}");
    assert!(text.contains(&never.to_string()), "{text}");
}
