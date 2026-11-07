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
//! Lanes (rule 27): tenants `e53e0000-0010-…-0001` and `-0002` (one per
//! planting test — cargo runs them in parallel, and one test's sweep met the
//! other's rows on a shared lane), key bytes 0x7a (the stranger) and 0x7b (the
//! entity's), on-chain ids 8410 and 8411, codes `ZZMINTAUD1` / `ZZMINTAUD2`.

#[path = "common/gate.rs"]
mod gate;

/// One lane per planting test. `unique` constraints are global (rule 27): the
/// account keys and the on-chain id differ per lane too.
struct Lane {
    tenant: &'static str,
    stranger_key: u8,
    ours_key: u8,
    on_chain: i32,
    code: &'static str,
}

const RESOLVES: Lane = Lane {
    tenant: "e53e0000-0010-4000-8000-000000000001",
    stranger_key: 0x7a,
    ours_key: 0x7b,
    on_chain: 8410,
    code: "ZZMINTAUD1",
};
const FAILED_ONLY: Lane = Lane {
    tenant: "e53e0000-0010-4000-8000-000000000002",
    stranger_key: 0x7c,
    ours_key: 0x7d,
    on_chain: 8411,
    code: "ZZMINTAUD2",
};

/// THE SWEEP RUNS WHETHER OR NOT THE CHECKS PANIC (the G2 review): a failed
/// assertion used to leave the lane planted until the next run's `plant`.
/// The checks are synchronous, so they run under `catch_unwind`; the sweep
/// follows; the panic is re-raised with its message intact.
async fn checked_then_swept(owner: &sqlx::PgPool, lane: &Lane, checks: impl FnOnce()) {
    let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(checks));
    sweep(owner, lane).await;
    if let Err(panic) = outcome {
        std::panic::resume_unwind(panic);
    }
}

async fn sweep(owner: &sqlx::PgPool, lane: &Lane) {
    for (table, col) in [
        ("chain_jobs", "tenant_id"),
        ("chain_issuer_accounts", "tenant_id"),
        ("chain_assets", "tenant_id"),
        ("assets", "tenant_id"),
        ("legal_entities", "tenant_id"),
        ("tenants", "id"),
    ] {
        sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
            .bind(lane.tenant)
            .execute(owner)
            .await
            .expect("sweep");
    }
}

async fn entity(owner: &sqlx::PgPool, lane: &Lane, name: &str, key: u8) -> uuid::Uuid {
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1,$2::uuid,$3,'company','GB',$4)",
    )
    .bind(id)
    .bind(lane.tenant)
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
    .bind(lane.tenant)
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
async fn plant(owner: &sqlx::PgPool, lane: &Lane) -> (uuid::Uuid, uuid::Uuid) {
    sweep(owner, lane).await;
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Mint Audit Co',$2)")
        .bind(lane.tenant)
        .bind(format!("mint-audit-{}", lane.code.to_lowercase()))
        .execute(owner)
        .await
        .expect("tenant");
    let stranger = entity(owner, lane, "Stranger Holdings Ltd", lane.stranger_key).await;
    let ours = entity(owner, lane, "Audited Holdings Ltd", lane.ours_key).await;
    let asset = uuid::Uuid::new_v4();
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1,$2::uuid,$3,'Audited Ordinaries','equity_share',1000)",
    )
    .bind(asset)
    .bind(lane.tenant)
    .bind(ours)
    .execute(owner)
    .await
    .expect("asset");
    sqlx::query(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id,chain_total_supply)
         values ($1::uuid,$2,$3,1000,'complete',$4,1000)",
    )
    .bind(lane.tenant)
    .bind(asset)
    .bind(lane.code)
    .bind(lane.on_chain)
    .execute(owner)
    .await
    .expect("chain asset");
    // THE FAILED TWIN FIRST, naming the stranger; then the job that ran.
    for (state, who) in [("failed", stranger), ("done", ours)] {
        sqlx::query(
            "insert into chain_jobs (tenant_id, kind, domain_ref, params, state)
             values ($1::uuid, 'tokenize', $2, $3::jsonb, $4)",
        )
        .bind(lane.tenant)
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
    let (asset, ours) = plant(&owner, &RESOLVES).await;

    let resolved = fiamora_chain_gateway::chain::issuer_of_asset(&db, asset).await;
    checked_then_swept(&owner, &RESOLVES, || {
        let issuer = resolved.expect("the issuer resolves");
        assert_eq!(
            issuer.legal_entity_id, ours,
            "the job's entity, not the stranger's"
        );
        assert_eq!(
            issuer.account_public_key,
            vec![0x7bu8; 32],
            "the entity's own account — the stranger's 0x7a… was planted first"
        );
        assert_eq!(issuer.tenant_id.to_string(), RESOLVES.tenant);
        assert_eq!(
            (
                issuer.code.as_str(),
                issuer.on_chain_asset_id,
                issuer.supply,
                issuer.chain_total_supply
            ),
            ("ZZMINTAUD1", Some(8410), 1000, Some(1000))
        );
    })
    .await;
}

/// An asset whose ONLY tokenize job failed is not "never tokenized": the halt
/// names the precondition it checked (rule 29; the G2 review's finding) — a
/// failed job on record — before any tenant context. AND ITS FIX BY THE JOB'S
/// SHAPE (chain chore 5; addendum 1, D), the one row twice — the pair that
/// diverges by one column (rule 20): planted STOPPED (no retry scheduled, the
/// cap's shape, which `requeue-due` never returns), the console's retry; then
/// given a retry, the requeue.
#[tokio::test]
async fn an_asset_whose_only_tokenize_job_failed_is_refused_naming_the_failure() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = fiamora_chain_gateway::db::ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    let (asset, _ours) = plant(&owner, &FAILED_ONLY).await;
    // Leave the failed twin standing alone.
    sqlx::query("delete from chain_jobs where tenant_id = $1::uuid and state = 'done'")
        .bind(FAILED_ONLY.tenant)
        .execute(&owner)
        .await
        .expect("the job that ran, removed");

    let stopped = fiamora_chain_gateway::chain::issuer_of_asset(&db, asset).await;
    // THE SAME ROW, GIVEN A RETRY: failing, not stopped.
    sqlx::query(
        "update chain_jobs set next_attempt_at = now() + interval '8 minutes' where tenant_id = $1::uuid",
    )
    .bind(FAILED_ONLY.tenant)
    .execute(&owner)
    .await
    .expect("the twin given a retry");
    let retrying = fiamora_chain_gateway::chain::issuer_of_asset(&db, asset).await;
    checked_then_swept(&owner, &FAILED_ONLY, || {
        let text = format!(
            "{:#}",
            stopped.expect_err("a stopped job is not a resolution")
        );
        assert!(text.contains("1 tokenize job(s) for asset"), "{text}");
        assert!(
            text.contains("stopped after its attempts, or retired"),
            "{text}"
        );
        assert!(
            text.contains("the console's jobs page says which"),
            "{text}"
        );
        assert!(
            !text.contains("requeue-due"),
            "requeue-due never returns a stopped job: {text}"
        );
        assert!(
            !text.contains("has it been tokenized"),
            "a failed job on record is not 'never tokenized': {text}"
        );
        let text = format!(
            "{:#}",
            retrying.expect_err("a failing job is not a resolution")
        );
        assert!(text.contains("1 tokenize job(s) for asset"), "{text}");
        assert!(text.contains("every one failed"), "{text}");
        assert!(text.contains("requeue-due"), "{text}");
        assert!(!text.contains("console"), "{text}");
    })
    .await;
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
