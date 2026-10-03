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

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

/// The two URLs, or `None` with the skip line printed; under the gate, a panic.
fn urls() -> Option<(String, String)> {
    gate::database_urls().map(|u| (u.chain, u.owner))
}

/// Points nowhere. Reaching it at all would mean a precondition was skipped.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        fail_lookup: None,
        // These tests connect through `urls()`, not through the config — this
        // field exists so a `Config` is never half-built (ruling 35) and is
        // deliberately not a URL anything here dials.
        database_url: "postgres://unused-by-these-tests".into(),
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
        // JOBS BEFORE SETTLEMENTS — reversed by ruling 38. `chain_jobs` now
        // FKs to `chain_settlements` via `(tenant_id, settlement_id)`, so the
        // old order deletes a settlement a job still names.
        "chain_jobs",
        "chain_settlements",
        "chain_investor_accounts",
        "chain_issuer_accounts",
        "chain_assets",
        "orders",
        // VERDICTS AFTER ORDERS AND SETTLEMENTS, which name them (chain chore
        // 1): the verdict-at-birth tests plant the order's INVEST verdict.
        "verdicts",
        // OFFERINGS BETWEEN ORDERS AND MARKETPLACES, in FK order. The
        // ruling-38 regression is the first test here to need one — a platform
        // settlement FKs to an order, and an order FKs to an offering — and its
        // absence surfaced as marketplaces refusing to delete. A sweep that
        // tidies only what today's tests write is the sweep that breaks
        // tomorrow's.
        "offerings",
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

    // TWO ENTITIES, TWO ISSUER ACCOUNTS (F2). The lookup used to join on tenant
    // alone and take the first row, so a tenant with several issuers got an
    // arbitrary one — and a settlement signed by the wrong entity's account is an
    // unaffirmable stuck obligation. Seeded in the order that makes the WRONG
    // answer the easy one: the stranger is inserted FIRST.
    let stranger_entity = format!("5e771e00-{n:04}-4000-8000-{:012}", 9);
    sqlx::query(
        "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1::uuid,$2::uuid,'Stranger Ltd','company','GB',$3)")
        .bind(&stranger_entity).bind(&tenant).bind(format!("STRNG{n}"))
        .execute(owner).await.expect("stranger entity");
    sqlx::query(
        "insert into chain_issuer_accounts
             (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid,$2::uuid,decode(repeat($4,32),'hex'),decode(repeat($4,32),'hex'),$3)")
        .bind(&tenant).bind(&stranger_entity).bind(format!("issuer/{stranger_entity}"))
        // KEY BYTES ARE GLOBALLY UNIQUE, so they are per-test like everything
        // else here — four tests sharing one key collide on `..._account_key`.
        .bind(format!("{:02x}", 0x90 + n))
        .execute(owner).await.expect("stranger issuer account");

    // AND THE JOB'S OWN ENTITY HAS ONE TOO. Both exist, the stranger's first, so
    // the lookup has a wrong answer available and the F2 test is the one that
    // removes the right answer.
    sqlx::query(
        "insert into chain_issuer_accounts
             (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid,$2::uuid,decode(repeat($4,32),'hex'),decode(repeat($4,32),'hex'),$3)")
        .bind(&tenant).bind(&entity).bind(format!("issuer/{entity}"))
        .bind(format!("{:02x}", 0xc0 + n))
        .execute(owner).await.expect("our issuer account");

    if complete_asset {
        sqlx::query(
            "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',$4)")
            .bind(&tenant).bind(&asset).bind(format!("ZZSETTL7B{n}"))
            // The on-chain id is globally unique too.
            .bind(900 + n as i64)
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
             values ($1::uuid,$2::uuid,decode(repeat($3,32),'hex'),decode(repeat($4,32),'hex'),'investor/x')")
            .bind(&tenant).bind(&participation)
            .bind(format!("{:02x}", 0xa0 + n))
            .bind(format!("{:02x}", 0xb0 + n))
            .execute(owner).await.expect("investor account");
    }

    sqlx::query(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, params)
         values ($1::uuid,'settle',$2,'queued',
                 jsonb_build_object('assetId',$3::text,'legalEntityId',$5::text,
                                    'participationId',$4::text,'tokens','100'))",
    )
    .bind(&tenant)
    .bind(&order)
    .bind(&asset)
    .bind(&participation)
    .bind(&entity)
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

/// F2 — THE SENDER IS THE ASSET'S ENTITY, not whichever issuer row comes first.
///
/// The tenant here holds TWO issuer accounts, and the stranger's is inserted
/// FIRST so a tenant-wide `limit 1` reaches it. The job names its entity in the
/// params (ruling 13: the outbox carries the whole intent), and the runner must
/// resolve THAT one.
///
/// A settlement signed by the wrong entity's account is not a recoverable error:
/// nobody can affirm it, and no retry fixes an obligation already on chain.
#[tokio::test]
async fn the_settle_job_resolves_the_issuer_of_its_own_entity() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let (tenant, job) = seed(&owner, 4, true, true).await;
    let (_, entity, _, _, _) = ids(4);

    // The job's own entity has NO issuer account, while the stranger's does. If
    // the lookup were tenant-wide it would find the stranger and proceed to dial;
    // keyed on the entity it must WAIT instead.
    sqlx::query("delete from chain_issuer_accounts where legal_entity_id = $1::uuid")
        .bind(&entity)
        .execute(&owner)
        .await
        .expect("remove our issuer account");

    drain(&chain_url, job)
        .await
        .expect("the settle job was claimed");

    let (state, _, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "queued",
        "an unresolved sender must wait, not proceed"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains(&entity) && why.contains("issuer account"),
        "the reason must name THIS asset's entity, not the stranger's: {why}"
    );

    sweep(&owner, &tenant).await;
}

/// RULING 38 — A SETTLE JOB KEYED BY ORDER ID STILL NAMES ITS SETTLEMENT.
///
/// # The gap this closes
///
/// `tenant_of_settlement` must find a settlement's tenant through `chain_jobs`,
/// the one table this role reads without a tenant context (#103), because
/// `chain_settlements` is FORCE-RLS'd and an un-contexted read of it returns
/// zero rows and no error.
///
/// It matched only `domain_ref`. A job's `domain_ref` is its IDENTITY — the
/// reference it is idempotent on — and `settle` keys that on the ORDER, quite
/// correctly, since one order raises exactly one settlement (C32). `revert` and
/// `ingest` key theirs on the settlement and `mediate` on `settlement:verdict`,
/// so those were findable BY ACCIDENT of their idempotency shape. A platform
/// settlement's only job is the settle job, so the platform path was the one
/// this lookup could not serve — and only until a rejection created a job that
/// happened to name it.
///
/// # What this asserts, and the decoy that makes it mean something
///
/// The settle job's `domain_ref` is the ORDER id, exactly as production writes
/// it, and its `settlement_id` is the new column. A SECOND tenant holds its own
/// settle job at the same time, so a lookup that stopped scoping correctly would
/// have two tenants to choose between and must refuse rather than pick — the
/// `distinct` arm this function has always had.
#[tokio::test]
async fn a_settle_job_keyed_by_order_resolves_its_settlement_tenant() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let db = ChainDb::connect(&chain_url).await.expect("chain pool");

    // Two tenants, each with a complete asset — the second is the decoy.
    // LANES 5 AND 6, not 91 and 92: `seed` builds a key byte as `0xc0 + n`, so
    // any lane above 63 overflows a u8. Found by the first run panicking on it.
    let (tenant_a, _) = seed(&owner, 5, true, true).await;
    let (tenant_b, _) = seed(&owner, 6, true, true).await;

    let mut settlements = Vec::new();
    for (n, tenant) in [(5u8, &tenant_a), (6u8, &tenant_b)] {
        let (_, _, _, _, order) = ids(n);
        let chain_asset: uuid::Uuid =
            sqlx::query_scalar("select id from chain_assets where tenant_id = $1::uuid")
                .bind(tenant)
                .fetch_one(&owner)
                .await
                .expect("the seeded chain asset");
        // THE ORDER THE SETTLEMENT BELONGS TO. `seed` builds everything up to a
        // participation but no offering or order, and `chain_settlements` FKs to
        // `orders` — so a platform settlement cannot exist without one.
        let (marketplace, participation): (uuid::Uuid, uuid::Uuid) = sqlx::query_as(
            "select m.id, p.id from marketplaces m
               join participations p on p.marketplace_id = m.id
              where m.tenant_id = $1::uuid limit 1",
        )
        .bind(tenant)
        .fetch_one(&owner)
        .await
        .expect("the seeded venue and participation");
        let asset: uuid::Uuid =
            sqlx::query_scalar("select asset_id from chain_assets where tenant_id = $1::uuid")
                .bind(tenant)
                .fetch_one(&owner)
                .await
                .expect("the seeded domain asset");
        let offering: uuid::Uuid = sqlx::query_scalar(
            "insert into offerings
                 (tenant_id, marketplace_id, name, price_per_token_minor, asset_id, tokens_offered)
             values ($1::uuid,$2,$3,100,$4,1000) returning id",
        )
        .bind(tenant)
        .bind(marketplace)
        .bind(format!("Settle 38 offer {n}"))
        .bind(asset)
        .fetch_one(&owner)
        .await
        .expect("offering");
        sqlx::query(
            "insert into orders
                 (id, tenant_id, participation_id, offering_id, tokens,
                  price_per_token_minor, currency, client_ref)
             values ($1::uuid,$2::uuid,$3,$4,10,100,'GBP',$5)",
        )
        .bind(&order)
        .bind(tenant)
        .bind(participation)
        .bind(offering)
        .bind(format!("R38-{n}"))
        .execute(&owner)
        .await
        .expect("order");

        // The settlement exactly as `begin_settlement` writes it.
        let settlement: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_settlements
                 (tenant_id, origin, order_id, domain_state, chain_asset_id)
             values ($1::uuid,'platform',$2::uuid,'pending',$3) returning id",
        )
        .bind(tenant)
        .bind(&order)
        .bind(chain_asset)
        .fetch_one(&owner)
        .await
        .expect("settlement");
        // `seed` ALREADY PLANTED THE SETTLE JOB, keyed on the order exactly as
        // the seam enqueues it — so this is an UPDATE, which is also what the
        // runner does: `record_settlement` writes the outcome onto the job it is
        // already running. Inserting a second would have collided with
        // `chain_jobs_idempotency_key`, which is the constraint telling us the
        // fixture was already right.
        let updated = sqlx::query(
            "update chain_jobs set settlement_id = $3
              where tenant_id = $1::uuid and kind = 'settle' and domain_ref = $2::text",
        )
        .bind(tenant)
        .bind(&order)
        .bind(settlement)
        .execute(&owner)
        .await
        .expect("record the settlement on its settle job");
        assert_eq!(
            updated.rows_affected(),
            1,
            "the fixture must find the settle job `seed` planted, or it is testing nothing"
        );
        settlements.push((tenant.clone(), settlement));
    }

    for (tenant, settlement) in &settlements {
        // THE DOMAIN_REF NAMES THE ORDER, NOT THIS — the old lookup's whole
        // problem, asserted so the fixture cannot drift into naming it.
        let named: Option<String> =
            sqlx::query_scalar("select domain_ref from chain_jobs where settlement_id = $1")
                .bind(settlement)
                .fetch_optional(&owner)
                .await
                .expect("read the job back");
        assert_ne!(
            named.as_deref(),
            Some(settlement.to_string().as_str()),
            "the fixture must key domain_ref on the ORDER, or it proves nothing"
        );

        let found = fiamora_chain_gateway::chain::tenant_of_settlement(&db, *settlement)
            .await
            .expect("a settle job's settlement must resolve its tenant");
        assert_eq!(
            found.to_string(),
            *tenant,
            "and resolve to ITS OWN tenant, with another tenant's settle job planted"
        );
    }

    sweep(&owner, &tenant_a).await;
    sweep(&owner, &tenant_b).await;
}

/// THE ORDER BEHIND A SETTLE JOB, with the verdict that accepted it — the shape
/// `submitOrder` leaves: an accepted order carries its INVEST verdict and its
/// decision time (`orders_verdict_iff_decided`). Returns the verdict's id.
async fn an_accepted_order(owner: &sqlx::PgPool, n: u8, tenant: &str) -> uuid::Uuid {
    let (_, _, asset, participation, order) = ids(n);
    let user = format!("5e771e00-{n:04}-4000-8000-{:012}", 6);
    let market = format!("5e771e00-{n:04}-4000-8000-{:012}", 7);
    let offering: uuid::Uuid = sqlx::query_scalar(
        "insert into offerings
             (tenant_id, marketplace_id, name, price_per_token_minor, asset_id, tokens_offered)
         values ($1::uuid,$2::uuid,$3,100,$4::uuid,1000) returning id",
    )
    .bind(tenant)
    .bind(&market)
    .bind(format!("Settle C-1 offer {n}"))
    .bind(&asset)
    .fetch_one(owner)
    .await
    .expect("offering");
    let verdict: uuid::Uuid = sqlx::query_scalar(
        "insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
         values ($1::uuid,$2::uuid,'INVEST',true,'[]'::jsonb,'settle.c1','{}'::jsonb,$3) returning id",
    )
    .bind(tenant)
    .bind(&user)
    .bind(format!("order.evaluated:{order}"))
    .fetch_one(owner)
    .await
    .expect("the order's INVEST verdict");
    sqlx::query(
        "insert into orders
             (id, tenant_id, participation_id, offering_id, verdict_id, status, tokens,
              price_per_token_minor, currency, client_ref, decided_at)
         values ($1::uuid,$2::uuid,$3::uuid,$4,$5,'accepted',100,100,'GBP',$6, now())",
    )
    .bind(&order)
    .bind(tenant)
    .bind(&participation)
    .bind(offering)
    .bind(verdict)
    .bind(format!("C1-{n}"))
    .execute(owner)
    .await
    .expect("the accepted order");
    verdict
}

/// Writes a verdict reference into the settle job's params, as the seam will.
async fn carry_verdict(owner: &sqlx::PgPool, job: uuid::Uuid, verdict: uuid::Uuid) {
    let written = sqlx::query(
        "update chain_jobs
            set params = params || jsonb_build_object('verdictId', $2::text, 'outcome', 'approved')
          where id = $1",
    )
    .bind(job)
    .bind(verdict)
    .execute(owner)
    .await
    .expect("carry the verdict in the job's params");
    assert_eq!(written.rows_affected(), 1, "the settle job seed planted");
}

/// R-10 (chain chore 1), decoy (a)'s birth half — THE ORDER'S VERDICT RIDES THE
/// SETTLE JOB AND IS WRITTEN ON THE SETTLEMENT AT BIRTH.
///
/// The settlement row is born in the gateway, so the verdict the app recorded
/// at acceptance has to travel in the job to reach it. Every precondition is
/// met here, so the runner gets as far as `begin_settlement` — the row — and
/// then fails dialling the dead node, which is after what this asserts.
#[tokio::test]
async fn a_settle_job_carrying_an_allowed_verdict_births_its_settlement_with_it() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let (tenant, job) = seed(&owner, 7, true, true).await;
    let verdict = an_accepted_order(&owner, 7, &tenant).await;
    carry_verdict(&owner, job, verdict).await;

    drain(&chain_url, job)
        .await
        .expect("the settle job was claimed");

    let (_, _, _, _, order) = ids(7);
    let born: Vec<(Option<uuid::Uuid>, Option<bool>)> = sqlx::query_as(
        "select verdict_id, verdict_allowed from chain_settlements where order_id = $1::uuid",
    )
    .bind(&order)
    .fetch_all(&owner)
    .await
    .expect("the settlement");
    assert_eq!(
        born,
        vec![(Some(verdict), Some(true))],
        "the settlement is born carrying the order's verdict, allowed"
    );
    sweep(&owner, &tenant).await;
}

/// …AND A VERDICT THE TENANT DOES NOT HOLD IS A FAULT NAMED BY ITS CONSTRAINT,
/// NEVER A WAIT. The composite FK `(tenant_id, verdict_id, verdict_allowed)`
/// refuses it at the insert, so no row is born and the job fails saying why;
/// deferring it would retry a defect for ever.
#[tokio::test]
async fn a_settle_job_naming_a_verdict_its_tenant_does_not_hold_fails_naming_the_constraint() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let (tenant, job) = seed(&owner, 8, true, true).await;
    an_accepted_order(&owner, 8, &tenant).await;
    // A verdict that exists nowhere: the order is real, the reference is not.
    carry_verdict(&owner, job, uuid::Uuid::new_v4()).await;

    drain(&chain_url, job)
        .await
        .expect("the settle job was claimed");

    let (state, _, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "failed",
        "a refused verdict is a fault, never a deferral"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains("chain_settlements_tenant_verdict_fk"),
        "the failure names the constraint that refused it: {why}"
    );
    let (_, _, _, _, order) = ids(8);
    let rows: i64 =
        sqlx::query_scalar("select count(*) from chain_settlements where order_id = $1::uuid")
            .bind(&order)
            .fetch_one(&owner)
            .await
            .expect("count");
    assert_eq!(
        rows, 0,
        "no settlement is born against a verdict the tenant does not hold"
    );
    sweep(&owner, &tenant).await;
}
