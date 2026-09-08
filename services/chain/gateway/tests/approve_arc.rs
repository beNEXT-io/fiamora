//! THE APPROVE SIDE — ruling 42, the acts after the sender's affirmation.
//!
//! # What is tested here, and what is not
//!
//! These are the runner's PRECONDITIONS and its dispatch: which jobs it defers,
//! which it refuses, which side of a leg it acts on, and that no job kind is
//! claimable without a runner. The submission itself is not — a real
//! affirmation needs a node, a proof and a signature, and the gate is
//! network-free (C54). The extrinsic is measured live at Sitting Five.
//!
//! That split is deliberate rather than convenient. Every precondition here is
//! a decision we make from our own database, so it is decidable without a
//! chain; everything past `BurstContext::open` is the chain's answer, and a
//! test that mocked it would be asserting our own fixture back at us.
use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::EnvMasterSeed;

const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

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

/// POINTS NOWHERE. Every assertion in this file must be reached BEFORE any
/// dial — a test that got as far as the socket would be testing the socket.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        database_url: "postgres://unused-by-these-tests".into(),
    }
}

async fn sweep(owner: &sqlx::PgPool, tenant: &str) {
    for t in [
        "chain_settlement_legs",
        "chain_jobs",
        "chain_settlements",
        "chain_investor_accounts",
        "chain_issuer_accounts",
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

struct Fixture {
    tenant: String,
    settlement: uuid::Uuid,
    owner: sqlx::PgPool,
}

/// A platform settlement whose sender is ours, ready to be affirmed.
///
/// `reference` decides whether `create_settlement` has confirmed; `key_kind`
/// decides whether the leg's party resolved. Both are preconditions, and each
/// test removes the one it is about.
async fn seed(owner: sqlx::PgPool, n: u8, reference: bool, key_kind: &str) -> Fixture {
    let f = |slot: u8| format!("a99f0000-{n:04}-4000-8000-{slot:012}");
    let tenant = f(1);
    sweep(&owner, &tenant).await;

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Affirm Co',$2)")
        .bind(&tenant)
        .bind(format!("affirm-{n}"))
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Affirm Ltd','company','GB',$3)")
        .bind(f(2)).bind(&tenant).bind(format!("AFFRM{n:03}"))
        .execute(&owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Affirm Ordinaries','equity_share',1000)",
    )
    .bind(f(3))
    .bind(&tenant)
    .bind(f(2))
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .bind(format!("ZZAFFIRM{n:03}"))
    .bind(8300_i64 + i64::from(n))
    .fetch_one(&owner)
    .await
    .expect("chain asset");

    // OUR ISSUER, so the sender side resolves.
    sqlx::query(
        "insert into chain_issuer_accounts
             (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid,$2::uuid,decode(repeat($3,32),'hex'),decode(repeat($3,32),'hex'),$4)")
        .bind(&tenant).bind(f(2)).bind(format!("{:02x}", 0x40 + n))
        .bind(format!("issuer/affirm-{n}"))
        .execute(&owner).await.expect("issuer account");

    // 0x9a, AND THE BYTE IS A SHARED NAMESPACE NOBODY HAS WRITTEN DOWN.
    // `chain_settlements_ref_key` is unique GLOBALLY, not per tenant, so a
    // tenant-scoped sweep can never clear another test family's rows. 0x77 was
    // the first choice and it belongs to the tier-0 tests (11ffee00-…), which
    // run first and left five refs standing. Taken: 0x30 (ingest dispositions),
    // 0x51-0x59, 0x5e, 0x61-0x67, 0x77, 0xc0 (interpret).
    let mut r = vec![0u8; 32];
    r[0] = 0x9a;
    r[1] = n;
    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id, origin, chain_asset_id, settlement_ref)
         values ($1::uuid,'external',$2,$3) returning id",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(if reference { Some(r) } else { None })
    .fetch_one(&owner)
    .await
    .expect("settlement");

    sqlx::query(
        "insert into chain_settlement_legs
             (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
              amount, sender_key_kind, receiver_key_kind)
         values ($1::uuid,$2,0,decode(repeat($3,32),'hex'),decode(repeat($4,32),'hex'),
                 100,$5,$5)",
    )
    .bind(&tenant)
    .bind(settlement)
    .bind(format!("{:02x}", 0x40 + n))
    .bind(format!("{:02x}", 0x50 + n))
    .bind(key_kind)
    .execute(&owner)
    .await
    .expect("leg");

    Fixture {
        tenant,
        settlement,
        owner,
    }
}

async fn raise_affirm(f: &Fixture, side: &str) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, settlement_id)
         values ($1::uuid,'affirm',$2,$3) returning id",
    )
    .bind(&f.tenant)
    .bind(format!("{}:{}", f.settlement, side))
    .bind(f.settlement)
    .fetch_one(&f.owner)
    .await
    .expect("affirm job")
}

async fn drain(chain_url: &str, only: uuid::Uuid) {
    let db = ChainDb::connect(chain_url).await.expect("chain pool");
    fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-affirm",
        Some(only),
    )
    .await
    .expect("the drain itself succeeds");
}

async fn job_row(owner: &sqlx::PgPool, job: uuid::Uuid) -> (String, i32, Option<String>) {
    sqlx::query_as("select state, deferrals, last_error from chain_jobs where id = $1")
        .bind(job)
        .fetch_one(owner)
        .await
        .expect("the affirm job")
}

/// P16 — THE EIGHTH KIND IS CLAIMABLE AND EXECUTABLE.
///
/// A kind in the CHECK with no runner is the worst outcome available: the
/// producer believes the work happened and nothing on any surface says
/// otherwise. `run_job` fails an unknown kind loudly, so reaching a DEFER
/// proves a runner ran.
#[tokio::test]
async fn an_affirm_job_is_dispatched_to_a_runner() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 1, false, "account").await;
    let job = raise_affirm(&f, "sender").await;

    drain(&chain_url, job).await;
    let (state, _, why) = job_row(&f.owner, job).await;
    assert_eq!(
        state, "queued",
        "an unmet precondition is a WAIT — a kind with no runner would have failed instead"
    );
    let why = why.unwrap_or_default();
    assert!(
        !why.contains("no runner for job kind"),
        "the kind is claimable but not executable: {why}"
    );
    sweep(&f.owner, &f.tenant).await;
}

/// A settlement whose `create_settlement` has not confirmed has no leg to
/// affirm. Early, not wrong.
#[tokio::test]
async fn it_waits_for_the_settlement_to_have_a_reference() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 2, false, "account").await;
    let job = raise_affirm(&f, "sender").await;

    drain(&chain_url, job).await;
    let (state, deferrals, why) = job_row(&f.owner, job).await;
    assert_eq!(state, "queued");
    assert_eq!(deferrals, 1, "and the wait is counted");
    assert!(
        why.unwrap_or_default()
            .contains("no on-chain reference yet"),
        "the reason must name the precondition"
    );
    sweep(&f.owner, &f.tenant).await;
}

/// A LEG WHOSE PARTY NEVER RESOLVED CANNOT BE AFFIRMED BY US.
///
/// Ruling 36 records such a leg with the ENCRYPTION key the leg carries, and
/// `*_key_kind` says so. Affirming against it would sign for an account we
/// cannot derive — so the runner does not select those legs at all, and with no
/// leg left it waits rather than claiming to have affirmed nothing.
#[tokio::test]
async fn it_waits_when_no_leg_has_a_resolved_key_on_its_side() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 3, true, "encryption").await;
    let job = raise_affirm(&f, "sender").await;

    drain(&chain_url, job).await;
    let (state, _, why) = job_row(&f.owner, job).await;
    assert_eq!(state, "queued");
    assert!(
        why.unwrap_or_default().contains("no leg with a resolved"),
        "the reason must name the unresolved key, not the socket"
    );
    sweep(&f.owner, &f.tenant).await;
}

/// AFFIRMING A FINISHED SETTLEMENT IS NOT EARLY, IT IS WRONG.
///
/// A rejected settlement will never accept an affirmation. Deferring would
/// queue the obligation for ever — ruling 36's own lesson, one runner along.
#[tokio::test]
async fn it_is_done_not_deferred_on_a_settlement_the_chain_has_finished_with() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 4, true, "account").await;
    sqlx::query("update chain_settlements set domain_state = 'rejected' where id = $1")
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("reject it");
    let job = raise_affirm(&f, "sender").await;

    drain(&chain_url, job).await;
    let (state, deferrals, _) = job_row(&f.owner, job).await;
    assert_eq!(state, "done", "there is nothing left to affirm");
    assert_eq!(deferrals, 0, "and nothing to wait for");
    sweep(&f.owner, &f.tenant).await;
}

/// THE SIDE LIVES IN THE `domain_ref`, and both sides coexist on one settlement.
///
/// The idempotency key is `(kind, domain_ref)`. One `affirm` kind for two
/// obligations would collide on a bare settlement id and the second raise would
/// silently do nothing — this asserts the shape that stops it.
#[tokio::test]
async fn both_sides_of_one_settlement_are_separate_obligations() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let _ = chain_url;
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 5, true, "account").await;
    let sender = raise_affirm(&f, "sender").await;
    let receiver = raise_affirm(&f, "receiver").await;
    assert_ne!(
        sender, receiver,
        "the two sides must be two rows, not one silently deduplicated"
    );

    let refs: Vec<String> = sqlx::query_scalar(
        "select domain_ref from chain_jobs where kind = 'affirm' and settlement_id = $1
          order by domain_ref",
    )
    .bind(f.settlement)
    .fetch_all(&f.owner)
    .await
    .expect("the affirm jobs");
    assert_eq!(
        refs,
        vec![
            format!("{}:receiver", f.settlement),
            format!("{}:sender", f.settlement)
        ]
    );
    sweep(&f.owner, &f.tenant).await;
}

async fn raise_revert(f: &Fixture, side: &str) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, settlement_id)
         values ($1::uuid,'revert',$2,$3) returning id",
    )
    .bind(&f.tenant)
    .bind(format!("{}:{}", f.settlement, side))
    .bind(f.settlement)
    .fetch_one(&f.owner)
    .await
    .expect("revert job")
}

/// R47 — THE REVERT RUNNER READS ITS SIDE FROM THE `domain_ref`.
///
/// It parsed a bare settlement uuid and reverted the sender only. A receiver
/// revert is producible now (ruling 47), so a job at `:receiver` must reach a
/// runner that knows which side it is discharging — and a bare uuid must be
/// refused loudly rather than silently treated as the sender's.
#[tokio::test]
async fn a_revert_names_its_side_and_a_bare_settlement_is_refused() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(owner, 6, true, "account").await;
    // Only a REJECTED settlement is reverted; this is the precondition the
    // runner re-reads, and reaching it proves the side parsed.
    sqlx::query("update chain_settlements set domain_state = 'rejected' where id = $1")
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("reject it");

    let receiver = raise_revert(&f, "receiver").await;
    drain(&chain_url, receiver).await;
    let (state, _, why) = job_row(&f.owner, receiver).await;
    let why = why.unwrap_or_default();
    assert!(
        !why.contains("does not name a settlement and a side"),
        "a `:receiver` revert must parse; got {why:?}"
    );
    assert_ne!(
        state, "failed",
        "and it must not fail on the shape of its own reference: {why}"
    );

    // A BARE UUID IS REFUSED. Before ruling 47 it was the only shape, and
    // accepting it now would silently revert the sender for a job that never
    // said which side it meant.
    let bare: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, settlement_id)
         values ($1::uuid,'revert',$2,$3) returning id",
    )
    .bind(&f.tenant)
    .bind(f.settlement.to_string())
    .bind(f.settlement)
    .fetch_one(&f.owner)
    .await
    .expect("bare revert job");
    drain(&chain_url, bare).await;
    let (state, _, why) = job_row(&f.owner, bare).await;
    assert_eq!(state, "failed", "a revert with no side is not executable");
    assert!(
        why.unwrap_or_default()
            .contains("does not name a settlement and a side"),
        "and the refusal must say what shape it wanted"
    );

    sweep(&f.owner, &f.tenant).await;
}
