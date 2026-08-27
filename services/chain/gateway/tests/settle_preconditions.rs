//! THE SETTLE RUNNER'S PRECONDITIONS — SPEC-0004 PR 7b, ruling 18 and C7.
//!
//! # Why these are tested here and nowhere else
//!
//! The Phase-0 probe measured it: **the chain permits creating a settlement
//! toward an account that has never been registered.** It did exactly that,
//! successfully, against an invented participation. So precondition 2 is OURS —
//! nothing on chain refuses it — and a settlement toward an unregistered account
//! is an obligation the mechanism cannot execute: the receiver can neither affirm
//! nor claim, and the leg sits pending forever.
//!
//! With no chain refusal behind it, a test at the runner is the only thing that
//! makes the rule real.
//!
//! # A wait is not a failure
//!
//! Both preconditions are re-read at RUN time — the seam checked the asset at
//! enqueue time (ruling 18) and that is a different fact from its being true now,
//! because a settle job may legitimately arrive long after its order. When one is
//! not met the job goes back to `queued` with its attempt returned, because
//! failing it would spend ruling 20's failed-rows-fall-out-of-the-key on work
//! that is merely early — and every re-raise would then add another row for one
//! obligation.
use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::EnvMasterSeed;

/// FIXTURES PER TEST, not shared. Cargo runs a file's tests concurrently, and a
/// shared tenant means one test's sweep races another's seed — it did, as a
/// duplicate-key panic. The idempotency key `(kind, domain_ref)` is global too,
/// so the order reference has to differ as well as the tenant.
fn ids(n: u8) -> (String, String, String, String, String) {
    let f = |slot: u8| format!("5e771e00-{n:04}-4000-8000-{slot:012}");
    (f(1), f(2), f(3), f(4), f(5))
}
const MASTER: &str = "0000000000000000000000000000000000000000000000000000000000000000";

fn urls() -> Option<(String, String)> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();
    let chain = std::env::var("CHAIN_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());
    let owner = std::env::var("CHAIN_TEST_OWNER_DATABASE_URL")
        .ok()
        .filter(|u| !u.trim().is_empty());
    if (chain.is_none() || owner.is_none()) && std::env::var("CI").is_ok() {
        panic!("CI must provide both database URLs; these guards must not skip here.");
    }
    Some((chain?, owner?))
}

/// Points nowhere. Reaching it at all would mean a precondition was skipped.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
    }
}

async fn sweep(owner: &sqlx::PgPool, tenant: &str) {
    // USERS ARE NOT TENANT-SCOPED, so a tenant-keyed sweep never reaches them and
    // the next run trips on `users_pkey`. Swept by this test's own id prefix —
    // broader than the rows it plants, which is the point (rule 3): a sweep keyed
    // on exactly what a test creates catches a failed DELETE and never a
    // too-narrow one.
    let prefix = format!("{}%", &tenant[..13]);
    sqlx::query("delete from memberships where user_id::text like $1")
        .bind(&prefix)
        .execute(owner)
        .await
        .ok();
    for t in [
        "chain_evidence",
        "chain_settlement_legs",
        "chain_settlements",
        "chain_jobs",
        "chain_investor_accounts",
        "chain_assets",
        "orders",
        "participations",
        "invitations",
        "marketplaces",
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
    sqlx::query("delete from users where id::text like $1")
        .bind(&prefix)
        .execute(owner)
        .await
        .expect("sweep users");
}

/// Everything a settle job needs to EXIST. What each test then removes is the
/// precondition it is about.
async fn seed(
    owner: &sqlx::PgPool,
    n: u8,
    complete_asset: bool,
    investor_account: bool,
) -> (String, uuid::Uuid) {
    let (tenant, entity, asset, participation, order) = ids(n);
    sweep(owner, &tenant).await;
    // The slug is unique too — per-test, like everything else here.
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid,'Settle Co',$2)")
        .bind(&tenant)
        .bind(format!("settle-7b-{n}"))
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1::uuid,$2::uuid,'Settle Ltd','company','GB',$3)")
        .bind(&entity).bind(&tenant).bind(format!("00007B{n}"))
        .execute(owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Settle Ordinaries','equity_share',1000)",
    )
    .bind(&asset)
    .bind(&tenant)
    .bind(&entity)
    .execute(owner)
    .await
    .expect("asset");

    if complete_asset {
        sqlx::query(
            "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',99)")
            .bind(&tenant).bind(&asset).bind(format!("ZZSETTL7B{n}"))
            .execute(owner).await.expect("chain asset");
    }
    // A participation needs a venue, an invitation and a user — the composite FK
    // on `chain_investor_accounts` is ADR-0015's same-tenant discipline, so the
    // whole chain has to exist for the row to be plantable at all.
    if investor_account {
        let user = format!("5e771e00-{n:04}-4000-8000-{:012}", 6);
        let market = format!("5e771e00-{n:04}-4000-8000-{:012}", 7);
        let invite = format!("5e771e00-{n:04}-4000-8000-{:012}", 8);
        sqlx::query("insert into users (id, email) values ($1::uuid,$2)")
            .bind(&user)
            .bind(format!("settle-7b-{n}@fiamora.test"))
            .execute(owner)
            .await
            .expect("user");
        sqlx::query(
            "insert into marketplaces (id, tenant_id, name, slug) values ($1::uuid,$2::uuid,'V',$3)")
            .bind(&market).bind(&tenant).bind(format!("venue-7b-{n}"))
            .execute(owner).await.expect("marketplace");
        sqlx::query(
            "insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
             values ($1::uuid,$2::uuid,$3::uuid,$4,$5, now() + interval '30 days', $6::uuid)")
            .bind(&invite).bind(&tenant).bind(&market)
            .bind(format!("settle-7b-{n}@fiamora.test"))
            .bind(format!("hash-7b-{n}"))
            .bind(&user)
            .execute(owner).await.expect("invitation");
        sqlx::query(
            "insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id)
             values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)",
        )
        .bind(&participation)
        .bind(&tenant)
        .bind(&market)
        .bind(&user)
        .bind(&invite)
        .execute(owner)
        .await
        .expect("participation");
        sqlx::query(
            "insert into chain_investor_accounts
                 (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
             values ($1::uuid,$2::uuid,decode(repeat('aa',32),'hex'),decode(repeat('bb',32),'hex'),'investor/x')")
            .bind(&tenant).bind(&participation).execute(owner).await.expect("investor account");
    }

    sqlx::query(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, params)
         values ($1::uuid,'settle',$2,'queued',
                 jsonb_build_object('assetId',$3::text,'participationId',$4::text,'tokens','100'))",
    )
    .bind(&tenant)
    .bind(&order)
    .bind(&asset)
    .bind(&participation)
    .execute(owner)
    .await
    .expect("settle job");

    // NAMED, so concurrent tests cannot drain each other's work (#121).
    let job_id: uuid::Uuid =
        sqlx::query_scalar("select id from chain_jobs where kind = 'settle' and domain_ref = $1")
            .bind(&order)
            .fetch_one(owner)
            .await
            .expect("the job id");
    (tenant.clone(), job_id)
}

/// Runs the drain and returns the job row's state, attempts and reason.
async fn drain(chain_url: &str, only: uuid::Uuid) -> Option<fiamora_chain_gateway::jobs::Job> {
    let db = ChainDb::connect(chain_url)
        .await
        .expect("connect as fiamora_chain");
    fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-7b",
        Some(only),
    )
    .await
    .expect("the drain itself succeeds")
}

async fn job_row(owner: &sqlx::PgPool, job: uuid::Uuid) -> (String, i32, Option<String>) {
    sqlx::query_as("select state, attempts, last_error from chain_jobs where id = $1")
        .bind(job)
        .fetch_one(owner)
        .await
        .expect("the settle job")
}

#[tokio::test]
async fn waits_when_the_asset_has_no_completed_chain_half() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    // Ruling 18's precondition, absent: no chain asset at all.
    let (tenant, job) = seed(&owner, 1, false, true).await;

    let ran = drain(&chain_url, job)
        .await
        .expect("the settle job was claimed");
    assert_eq!(ran.kind, "settle");

    let (state, attempts, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "queued",
        "a wait must return the job to the queue, not fail it"
    );
    assert_eq!(
        attempts, 0,
        "a wait is not an attempt — the budget must be given back"
    );
    assert!(
        why.unwrap_or_default().contains("no chain asset"),
        "the reason a job is waiting must be readable in psql"
    );
    // AND NOTHING WAS CREATED. A deferred job that had already written a
    // settlement row would leave a settlement for work that never ran.
    let settlements: i64 =
        sqlx::query_scalar("select count(*) from chain_settlements where tenant_id = $1::uuid")
            .bind(&tenant)
            .fetch_one(&owner)
            .await
            .unwrap();
    assert_eq!(settlements, 0);

    sweep(&owner, &tenant).await;
}

#[tokio::test]
async fn waits_when_the_investor_account_is_not_registered() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    // C7's precondition, absent — and THE CHAIN WOULD HAVE ALLOWED THIS. The
    // probe created a settlement toward an unregistered account successfully;
    // this refusal exists only here.
    let (tenant, job) = seed(&owner, 2, true, false).await;

    drain(&chain_url, job)
        .await
        .expect("the settle job was claimed");

    let (state, attempts, why) = job_row(&owner, job).await;
    assert_eq!(state, "queued");
    assert_eq!(attempts, 0);
    assert!(
        why.unwrap_or_default()
            .contains("no registered investor account"),
        "the reason must name the missing account, not the asset"
    );

    sweep(&owner, &tenant).await;
}

#[tokio::test]
async fn a_wait_is_repeatable_and_never_accumulates_rows() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let (tenant, job) = seed(&owner, 3, false, false).await;

    // A job that waits must be able to wait AGAIN. If `defer` were subtly a
    // failure, the second drain would find nothing claimable and the obligation
    // would be stranded.
    for round in 1..=3 {
        sqlx::query(
            "update chain_jobs set next_attempt_at = now() - interval '1 minute' where id = $1",
        )
        .bind(job)
        .execute(&owner)
        .await
        .unwrap();
        let ran = drain(&chain_url, job).await;
        assert!(
            ran.is_some(),
            "round {round}: a waiting job must remain claimable"
        );
    }

    let jobs: i64 = sqlx::query_scalar(
        "select count(*) from chain_jobs where kind = 'settle' and tenant_id = $1::uuid",
    )
    .bind(&tenant)
    .fetch_one(&owner)
    .await
    .unwrap();
    assert_eq!(
        jobs, 1,
        "three waits, one job — a wait must not clone the obligation"
    );

    let (state, attempts, _) = job_row(&owner, job).await;
    assert_eq!(state, "queued");
    assert_eq!(attempts, 0, "the attempt budget survives repeated waiting");

    sweep(&owner, &tenant).await;
}
