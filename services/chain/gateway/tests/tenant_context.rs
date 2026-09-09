//! THE SIDECAR IS SUBJECT TO RLS, PROVED RATHER THAN ASSUMED — SPEC-0004 C22.
//!
//! `fiamora_chain` is `NOBYPASSRLS` and every chain table has `ENABLE` + `FORCE`
//! row level security. So the sidecar's queries are governed by the same
//! policies the app's are, and a query issued without `app.tenant_id` set sees
//! nothing and writes nothing.
//!
//! That failure is silent — an empty result, not an error — which is exactly why
//! it is worth a test rather than a comment. A `with_tenant` that quietly
//! stopped setting the context would leave every read returning zero rows, and
//! the service would look like a chain with no assets on it.
//!
//! **NEEDS A DATABASE.** Skipped when `CHAIN_DATABASE_URL` is absent, so
//! `cargo test` stays green on a machine with no Postgres — and reports the skip
//! rather than passing silently, because a test that vanishes when its
//! dependency is missing is a test nobody notices losing.

use fiamora_chain_gateway::db::ChainDb;
use sqlx::Row;

/// The database URL, or `None` on a machine that has no Postgres.
///
/// # When the environment promises the dependency, absence is a failure
///
/// Skipping is right on a developer's laptop: `cargo test` should stay green
/// where there is no database to talk to, and a skip that says so is honest.
///
/// It is wrong in CI, and the difference is a promise. The workflow **sets**
/// `CHAIN_DATABASE_URL` and stands up a Postgres service specifically so these
/// guards run — so its absence there does not mean "no database available", it
/// means **the workflow changed and nobody noticed**. A future edit dropping
/// that env line would leave CI green with the RLS guards silently skipped, and
/// green-with-skip is the failure shape this whole file exists to prevent: an
/// empty answer wearing success.
///
/// That gap was caught once by reading CI logs by hand. Hand-reading is not a
/// mechanism, so this is: under `CI`, absence panics and names the rule.
fn database_url() -> Option<String> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();

    let url = std::env::var("CHAIN_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());

    // `CI` is set by GitHub Actions (and by every other runner worth naming), so
    // this reads the environment's own claim about itself rather than a flag we
    // would have to remember to pass.
    if url.is_none() && std::env::var("CI").is_ok() {
        panic!(
            "CI must provide CHAIN_DATABASE_URL; the RLS guards must not skip here.\n\
             \n\
             The workflow sets this variable and stands up a Postgres service so these \
             tests run. Its absence under CI does not mean there is no database — it \
             means the workflow changed. Skipping would leave the run green with the \
             tenant-context guards never executed.\n\
             \n\
             Fix: restore the `CHAIN_DATABASE_URL` env entry on the `chain-gateway` job \
             in .github/workflows/ci.yml."
        );
    }

    url
}

/// A tenant that exists, so the FKs are satisfied. Created and removed by the
/// test as the owner would not — the sidecar cannot create tenants, which is
/// itself correct, so the row is planted through the same connection under its
/// own tenant context.
const TENANT: uuid::Uuid = uuid::uuid!("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");

/// The OWNER url, for seeding fixtures the chain role may not create.
///
/// Same doctrine as `database_url` above, for the same reason: absent on a
/// laptop is a skip, absent under CI is the workflow having changed. The
/// recording-gap test is the one that would go quiet, and it is the one guarding
/// this PR's entire claim.
fn owner_database_url() -> Option<String> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();

    let url = std::env::var("CHAIN_TEST_OWNER_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());

    if url.is_none() && std::env::var("CI").is_ok() {
        panic!(
            "CI must provide CHAIN_TEST_OWNER_DATABASE_URL; the recording-gap test must not \
             skip here. It is the only thing asserting that `chain_issuer_accounts` gets a \
             row at all — without it, deleting the writer leaves every test green and the \
             table empty, which is the state #111 reports."
        );
    }
    url
}

#[tokio::test]
async fn a_query_without_tenant_context_sees_nothing() {
    let (Some(url), Some(owner_url)) = (database_url(), owner_database_url()) else {
        eprintln!("SKIPPED: database URLs not set — this test needs Postgres");
        return;
    };

    // ASKED OF `chain_account_states`, AND THE TABLE IT ASKS OF HAS MOVED TWICE.
    //
    // It began on `chain_jobs` and passed VACUOUSLY — zero rows against a table
    // that happened to be empty proves nothing about RLS. #103 then made
    // `chain_jobs` deliberately visible to this role un-contexted (a queue must
    // be visible to its drain), a job row appeared, and the vacuum surfaced.
    //
    // It moved to `chain_assets` on the note that "the drain widening is ONE
    // table, and every other chain table remains blind without a context".
    // Ruling 24 ended that: migration 0037 gives `fiamora_chain` SELECT-only
    // discovery on `chain_settlements`, `chain_assets` and `chain_asset_seats`,
    // because a chain event carries no tenant and the watcher cannot enter tenant
    // scope until it has worked out whose the event is. Four tables now, not one.
    //
    // So the property is asserted where it still holds — and this time it is
    // asserted NON-VACUOUSLY: a row is planted as owner, the owner is made to
    // confirm it is really there, and only then is the un-contexted count
    // required to be zero. The contrast IS the assertion, and an empty table can
    // no longer stand in for RLS working.
    let owner = sqlx::postgres::PgPool::connect(&owner_url)
        .await
        .expect("owner pool");
    let tag = "cc000000-0000-4000-8000-0000000000";
    for (t, col) in [
        ("chain_account_states", "tenant_id"),
        ("chain_assets", "tenant_id"),
        ("assets", "tenant_id"),
        ("legal_entities", "tenant_id"),
        ("tenants", "id"),
    ] {
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(format!("{tag}01"))
            .execute(&owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Blind Co','blind-rls-1')")
        .bind(format!("{tag}01"))
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Blind Ltd','company','GB','BLINDRLS')")
        .bind(format!("{tag}02")).bind(format!("{tag}01"))
        .execute(&owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Blind','equity_share',10)",
    )
    .bind(format!("{tag}03"))
    .bind(format!("{tag}01"))
    .bind(format!("{tag}02"))
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,'ZZBLINDRLS',10,'complete',8123) returning id",
    )
    .bind(format!("{tag}01"))
    .bind(format!("{tag}03"))
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    sqlx::query(
        "insert into chain_account_states
             (tenant_id, chain_asset_id, account_public_key, sealed_state)
         values ($1::uuid,$2,decode(repeat('5a',32),'hex'),decode('00','hex'))",
    )
    .bind(format!("{tag}01"))
    .bind(chain_asset)
    .execute(&owner)
    .await
    .expect("prover state row");

    let planted: i64 = sqlx::query_scalar("select count(*) from chain_account_states")
        .fetch_one(&owner)
        .await
        .expect("owner counts");
    assert!(
        planted > 0,
        "the fixture must exist, or a zero below would prove nothing — this is the \
         vacuum that #103 exposed on `chain_jobs`"
    );

    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");
    let rows = sqlx::query("select count(*)::bigint as n from chain_account_states")
        .fetch_one(db.untenanted_pool())
        .await
        .expect("the query itself succeeds — that is the hazard");

    let n: i64 = rows.get("n");
    assert_eq!(
        n, 0,
        "without app.tenant_id the policy matches no rows; a non-zero count here \
         means RLS is not in force for this role and the substrate has regressed \
         (the owner can see {planted})"
    );
}

#[tokio::test]
async fn the_drain_can_see_the_queue_without_a_context() {
    // THE OTHER HALF, and it is the one that would otherwise be assumed. #103's
    // narrowing gives this role `FOR SELECT` on `chain_jobs` alone, so the
    // worker can discover work whose tenant it does not yet know. If this ever
    // returns an error or the policy is dropped, the drain silently stops
    // finding jobs — which looks like an idle queue rather than a broken one.
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    sqlx::query("select count(*)::bigint as n from chain_jobs")
        .fetch_one(db.untenanted_pool())
        .await
        .expect("the drain must be able to read the queue without a tenant context (#103)");
}

#[tokio::test]
async fn with_tenant_sets_the_context_the_policies_read() {
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    let seen: String = db
        .with_tenant(TENANT, |tx| {
            Box::pin(async move {
                let row = sqlx::query(
                    "select coalesce(nullif(current_setting('app.tenant_id', true), ''), '<unset>') as t",
                )
                .fetch_one(&mut **tx)
                .await?;
                Ok(row.get::<String, _>("t"))
            })
        })
        .await
        .expect("with_tenant runs its body");

    assert_eq!(
        seen,
        TENANT.to_string(),
        "with_tenant must set exactly the setting the RLS policies read"
    );
}

#[tokio::test]
async fn the_context_does_not_leak_to_the_next_borrower() {
    // WHY `SET LOCAL` AND NOT `SET`. Connections come from a pool, so a
    // connection-scoped setting would outlive the transaction and reach whoever
    // borrows next — one tenant's context silently applied to another's queries.
    //
    // Asserted by using the pool directly AFTER a with_tenant call: if the
    // setting persisted, this would report the tenant rather than '<unset>'.
    let Some(url) = database_url() else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL not set — this test needs Postgres");
        return;
    };
    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");

    db.with_tenant(TENANT, |tx| {
        Box::pin(async move {
            sqlx::query("select 1").fetch_one(&mut **tx).await?;
            Ok(())
        })
    })
    .await
    .expect("with_tenant");

    // Exhaust the pool's other connections so this is likely the same one.
    for _ in 0..8 {
        let row = sqlx::query(
            "select coalesce(nullif(current_setting('app.tenant_id', true), ''), '<unset>') as t",
        )
        .fetch_one(db.untenanted_pool())
        .await
        .expect("query");
        assert_eq!(
            row.get::<String, _>("t"),
            "<unset>",
            "tenant context leaked out of its transaction onto a pooled connection"
        );
    }
}

/// THE RECORDING GAP, PROVED CLOSED — #111, C16.
///
/// The point of the whole change: `chain_issuer_accounts` had no writer, and a
/// row now lands. Without this, deleting `record_issuer_account` and its call
/// site leaves every other test in both languages green while the table returns
/// to zero rows — which is the state #111 reports, so the PR would be claiming
/// a fix that nothing watches.
///
/// A FIRST DRAFT ASSERTED THE COMPOSITE FK INSTEAD, and that was coverage-shaped
/// rather than coverage: `security-substrate.test.ts` already asserts that exact
/// constraint in an exhaustive comparison over every two-column FK in the
/// schema — strictly stronger than a single-table query — so the new test would
/// have passed identically with the writer deleted.
///
/// SEEDED THROUGH THE OWNER, because the row's composite FK needs a real
/// `legal_entities` parent and C21 grants `fiamora_chain` nothing on that table.
/// That denial is the design working, so the test seeds around it rather than
/// widening the role. Cleanup is BY TENANT and runs first as well as last (rule
/// 3's broad sweep): a delete keyed on the rows this test happens to plant
/// sweeps exactly those and silently accumulates everything else.
#[tokio::test]
async fn the_issuer_account_is_recorded_against_its_entity() {
    let (Some(url), Some(owner_url)) = (database_url(), owner_database_url()) else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL / CHAIN_TEST_OWNER_DATABASE_URL not set");
        return;
    };

    const TENANT: &str = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const ENTITY_ONE: &str = "c1111111-1111-4111-8111-111111111111";
    const ENTITY_TWO: &str = "c2222222-2222-4222-8222-222222222222";

    let owner = sqlx::PgPool::connect(&owner_url)
        .await
        .expect("connect as the owner to seed fixtures");

    async fn sweep(owner: &sqlx::PgPool, tenant: &str) {
        for table in ["chain_issuer_accounts", "legal_entities", "tenants"] {
            let col = if table == "tenants" {
                "id"
            } else {
                "tenant_id"
            };
            sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
                .bind(tenant)
                .execute(owner)
                .await
                .unwrap_or_else(|e| panic!("sweep {table}: {e}"));
        }
    }

    sweep(&owner, TENANT).await;
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid, 'Rec Co', 'rec-co-111')")
        .bind(TENANT)
        .execute(&owner)
        .await
        .expect("seed tenant");
    for (id, name, reg) in [
        (ENTITY_ONE, "Rec One Ltd", "00000111"),
        (ENTITY_TWO, "Rec Two Ltd", "00000112"),
    ] {
        sqlx::query(
            "insert into legal_entities
                 (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
             values ($1::uuid, $2::uuid, $3, 'company', 'GB', $4)",
        )
        .bind(id)
        .bind(TENANT)
        .bind(name)
        .bind(reg)
        .execute(&owner)
        .await
        .expect("seed legal entity");
    }

    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");
    let tenant: uuid::Uuid = TENANT.parse().unwrap();

    // TWO ENTITIES, TWO ACCOUNTS — the property #111 is about, asserted on the
    // stored rows rather than on the label alone. `burst.rs` proves the labels
    // differ; this proves the difference survives all the way to the table.
    for (entity, fill, extrinsic) in [
        (ENTITY_ONE, 0x11u8, Some(vec![0xAAu8; 32])),
        // No extrinsic — the RESUMED path, where `register_accounts` found the
        // key already on chain and returned no evidence.
        (ENTITY_TWO, 0x22u8, None),
    ] {
        fiamora_chain_gateway::reconcile::record_issuer_account(
            &db,
            tenant,
            entity.parse().unwrap(),
            vec![fill; 32],
            vec![fill; 32],
            format!("issuer/{entity}"),
            extrinsic,
        )
        .await
        .expect("record_issuer_account");
    }

    let rows = sqlx::query(
        "select legal_entity_id::text as e, encode(account_public_key,'hex') as k,
                derivation_label as l, registration_extrinsic is null as no_extrinsic,
                registered_at is null as no_registered_at
           from chain_issuer_accounts where tenant_id = $1::uuid order by legal_entity_id",
    )
    .bind(TENANT)
    .fetch_all(&owner)
    .await
    .expect("read back as owner");

    assert_eq!(
        rows.len(),
        2,
        "one row per entity — the gap #111 reports is zero"
    );
    for (row, (entity, fill)) in rows.iter().zip([(ENTITY_ONE, "11"), (ENTITY_TWO, "22")]) {
        let e: String = row.get("e");
        let k: String = row.get("k");
        let l: String = row.get("l");
        assert_eq!(e, entity);
        assert_eq!(
            k,
            fill.repeat(32),
            "the key must be THIS entity's, not the other's"
        );
        assert_eq!(
            l,
            format!("issuer/{entity}"),
            "the label the burst derived is stored"
        );
    }
    // The resumed path records the account WITHOUT inventing a registration
    // time — the honesty the doc block claims for `registration_extrinsic`,
    // held for `registered_at` too.
    assert!(!rows[0].get::<bool, _>("no_extrinsic") && !rows[0].get::<bool, _>("no_registered_at"));
    assert!(rows[1].get::<bool, _>("no_extrinsic") && rows[1].get::<bool, _>("no_registered_at"));

    // IDEMPOTENT — `on conflict (legal_entity_id) do nothing`, which nothing
    // checked. A second burst for the same entity must not overwrite the first
    // registration's extrinsic with a null, and must not add a row (rule 10:
    // re-running leaves ZERO extra rows).
    fiamora_chain_gateway::reconcile::record_issuer_account(
        &db,
        tenant,
        ENTITY_ONE.parse().unwrap(),
        vec![0x99; 32],
        vec![0x99; 32],
        "issuer/overwritten".into(),
        None,
    )
    .await
    .expect("a repeat converges rather than failing");

    let after = sqlx::query(
        "select count(*)::bigint as n,
                count(*) filter (where derivation_label = 'issuer/overwritten')::bigint as clobbered,
                count(*) filter (where registration_extrinsic is null)::bigint as lost
           from chain_issuer_accounts where tenant_id = $1::uuid",
    )
    .bind(TENANT)
    .fetch_one(&owner)
    .await
    .expect("count after the repeat");

    assert_eq!(after.get::<i64, _>("n"), 2, "a repeat must add no row");
    assert_eq!(
        after.get::<i64, _>("clobbered"),
        0,
        "the first write is the true one"
    );
    assert_eq!(
        after.get::<i64, _>("lost"),
        1,
        "the repeat must not null out a recorded extrinsic"
    );

    sweep(&owner, TENANT).await;
}

/// THE C10 DURABILITY GUARD (#113) — the id survives a mid-burst failure.
///
/// The plan guards in `burst::tests` prove that a resume carrying an id does not
/// build the create extrinsic. This proves the other half: that the id is THERE
/// to carry. Between them the loop is closed — persist at the step boundary,
/// read it back as the adoption input.
///
/// SIMULATES THE FAILURE BY NOT CONTINUING. `run_tokenize_job` calls
/// `record_asset_id` from `DbProgress::asset_created` the moment `create_asset`
/// confirms, and everything after that point is allowed to fail. So the failure
/// this reproduces is simply: that write happened, and nothing else did. No
/// chain, no node — the property is about what the database remembers.
#[tokio::test]
async fn a_burst_that_dies_after_create_still_remembers_its_asset_id() {
    let (Some(url), Some(owner_url)) = (database_url(), owner_database_url()) else {
        eprintln!("SKIPPED: CHAIN_DATABASE_URL / CHAIN_TEST_OWNER_DATABASE_URL not set");
        return;
    };

    const TENANT: &str = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const ENTITY: &str = "d1111111-1111-4111-8111-111111111111";
    const ASSET: &str = "d2222222-2222-4222-8222-222222222222";

    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");

    async fn sweep(owner: &sqlx::PgPool, tenant: &str) {
        for t in [
            "chain_evidence",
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

    sweep(&owner, TENANT).await;
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid,'Dur Co','dur-co-113')")
        .bind(TENANT)
        .execute(&owner)
        .await
        .expect("seed tenant");
    sqlx::query(
        "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1::uuid,$2::uuid,'Dur Ltd','company','GB','00000113')",
    )
    .bind(ENTITY).bind(TENANT).execute(&owner).await.expect("seed entity");
    sqlx::query(
        "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Dur Ordinaries','equity_share',1000)",
    )
    .bind(ASSET)
    .bind(TENANT)
    .bind(ENTITY)
    .execute(&owner)
    .await
    .expect("seed asset");

    let db = ChainDb::connect(&url)
        .await
        .expect("connect as fiamora_chain");
    let tenant: uuid::Uuid = TENANT.parse().unwrap();
    let asset: uuid::Uuid = ASSET.parse().unwrap();

    // Attempt 1 — the burst begins and `create_asset` confirms.
    let row = fiamora_chain_gateway::reconcile::begin(&db, tenant, asset, 1000, b"salt-113")
        .await
        .expect("begin");
    assert_eq!(
        row.on_chain_asset_id, None,
        "a first attempt has nothing to adopt"
    );
    // ENTERED WHERE `burst::run` ENTERS IT. Calling `reconcile::record_asset_id`
    // here instead would prove the writer works and say nothing about whether the
    // burst reaches it — and a mutation gutting `DbProgress::asset_created` to a
    // no-op passed exactly that way before this line changed.
    {
        use fiamora_chain_gateway::burst::BurstProgress as _;
        let mut progress = fiamora_chain_gateway::chain::DbProgress {
            db: &db,
            tenant_id: tenant,
            chain_asset_id: row.id,
        };
        progress
            .asset_created(4242)
            .await
            .expect("the burst's own step boundary persists the id");
    }

    // ...and then the attempt dies. Nothing else runs.

    // Attempt 2 — what the resume is handed.
    let resumed = fiamora_chain_gateway::reconcile::begin(&db, tenant, asset, 1000, b"salt-113")
        .await
        .expect("begin again");
    assert_eq!(
        resumed.id, row.id,
        "a resume must find the same chain_assets row, not start a new one"
    );
    assert_eq!(
        resumed.on_chain_asset_id,
        Some(4242),
        "the asset id the chain issued must survive a failed attempt — without it the \
         resume mints a SECOND asset under the same neutral code (#113, assets 14/16)"
    );

    // AND THE PLAN THAT INPUT PRODUCES. The two halves meet here: this is the
    // exact value `run_tokenize_job` passes to `burst::plan`, so the adoption is
    // asserted end to end rather than in two unconnected pieces.
    let steps = fiamora_chain_gateway::burst::plan(resumed.on_chain_asset_id.map(|v| v as u32));
    assert!(
        !steps.contains(&fiamora_chain_gateway::burst::Step::CreateAsset),
        "the persisted id must plan the create extrinsic away, got {steps:?}"
    );

    sweep(&owner, TENANT).await;
}

/// P35 — `sender-state` ACCEPTS A JOB ID, and says which table it looked in.
///
/// The real lookup, not a copy of its queries (rule 15): a settlement and a job
/// that names it are planted; the job's id resolves through `chain_jobs`, the
/// settlement's own id through `chain_settlements`, and both reach the same
/// settlement and tenant. A job that names no settlement yet is refused, and the
/// refusal says why.
#[tokio::test]
async fn the_reader_locates_a_settlement_by_job_id_and_names_the_door() {
    let (Some(chain_url), Some(owner_url)) = (database_url(), owner_database_url()) else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let db = ChainDb::connect(&chain_url).await.expect("chain");
    let f = |slot: u8| format!("7ec0de00-0035-4000-8000-{slot:012}");
    let tenant = f(1);
    for t in [
        "chain_jobs",
        "chain_settlements",
        "chain_assets",
        "assets",
        "legal_entities",
        "tenants",
    ] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(&tenant)
            .execute(&owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Locate Co','locate-p35')")
        .bind(&tenant)
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Locate Ltd','company','GB','LOCATE35')")
        .bind(f(2)).bind(&tenant)
        .execute(&owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Locate Ordinaries','equity_share',100)",
    )
    .bind(f(3))
    .bind(&tenant)
    .bind(f(2))
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,'ZZLOCATE35',100,'complete',9400) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    let mut r = vec![0u8; 32];
    r[0] = 0x7e;
    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id, origin, chain_asset_id, settlement_ref)
         values ($1::uuid,'external',$2,$3) returning id",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(&r)
    .fetch_one(&owner)
    .await
    .expect("settlement");
    let job: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
         values ($1::uuid,'ingest',$2,'queued',$3) returning id",
    )
    .bind(&tenant)
    .bind(settlement.to_string())
    .bind(settlement)
    .fetch_one(&owner)
    .await
    .expect("job");
    let tenant_id: uuid::Uuid = tenant.parse().unwrap();

    let by_job = fiamora_chain_gateway::chain::locate_settlement(&db, job)
        .await
        .expect("a job id resolves");
    assert_eq!(by_job.looked_in, "chain_jobs");
    assert_eq!(
        (by_job.settlement_id, by_job.tenant),
        (settlement, tenant_id)
    );
    assert!(by_job
        .line(job)
        .starts_with("looked in  : chain_jobs — job "));

    let by_settlement = fiamora_chain_gateway::chain::locate_settlement(&db, settlement)
        .await
        .expect("a settlement id resolves");
    assert_eq!(by_settlement.looked_in, "chain_settlements");
    assert_eq!(
        (by_settlement.settlement_id, by_settlement.tenant),
        (settlement, tenant_id)
    );

    // A settle job that has not run names an ORDER, not a settlement.
    let unrun: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1::uuid,'settle',$2,'queued') returning id",
    )
    .bind(&tenant)
    .bind(f(9))
    .fetch_one(&owner)
    .await
    .expect("settle job");
    let err = fiamora_chain_gateway::chain::locate_settlement(&db, unrun)
        .await
        .expect_err("an order reference is not a settlement");
    assert!(
        format!("{err}").contains("names no settlement yet"),
        "the refusal says why: {err}"
    );

    for t in [
        "chain_jobs",
        "chain_settlements",
        "chain_assets",
        "assets",
        "legal_entities",
        "tenants",
    ] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(&tenant)
            .execute(&owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
}

/// P46 — `Config::from_env` IS THE ONLY LOADER, as a test rather than a habit
/// (ruling 35). Every production source file is read; the text before its first
/// `#[cfg(test)]` is production, and in that text `dotenvy::` and the database
/// URL variable appear in `config.rs` and nowhere else. A command that grew its
/// own `.env` read, or its own `CHAIN_DATABASE_URL`, would be a second loader —
/// and a second loader is how one command came to need a pre-sourced shell.
#[test]
fn config_from_env_is_the_only_loader() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut offenders = Vec::new();
    let mut files = 0usize;
    for entry in std::fs::read_dir(&dir).expect("read src") {
        let path = entry.expect("entry").path();
        if path.extension().and_then(|s| s.to_str()) != Some("rs") {
            continue;
        }
        files += 1;
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        let text = std::fs::read_to_string(&path).expect("read a source file");
        let production = text.split("#[cfg(test)]").next().unwrap_or("");
        for (n, line) in production.lines().enumerate() {
            let t = line.trim_start();
            if t.starts_with("//") {
                continue;
            }
            let loader = t.contains("dotenvy::");
            let url = t.contains("env::var(\"CHAIN_DATABASE_URL\")");
            if (loader || url) && name != "config.rs" {
                offenders.push(format!("{name}:{} — {}", n + 1, t));
            }
        }
    }
    assert!(
        files > 5,
        "the scan found almost no source files in {}",
        dir.display()
    );
    assert!(
        offenders.is_empty(),
        "a second loader or a second database-URL read outside config.rs:\n  {}",
        offenders.join("\n  ")
    );
}
