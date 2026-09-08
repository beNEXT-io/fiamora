//! THE INGEST REACHES A TERMINAL, HONEST DISPOSITION — ruling 36, P1–P5.
//!
//! # What was wrong
//!
//! `drain ingest` resolved a leg's parties through the custody tables and then
//! the chain's `EncryptionKeyAccount` index, which only `register_accounts`
//! fills. A party that never registered is never found, so the job was re-queued
//! every thirty seconds with its attempt handed back — for ever. Measured at
//! Sitting Three (3.4) and again at Sitting Four. "Early rather than wrong" is a
//! claim about the chain, and for a party that will never register the chain will
//! never say otherwise.
//!
//! # Why the bound, and not a cleverer question
//!
//! There is no question we can ask that distinguishes "this party has not
//! registered YET" from "this party never will" — the chain's index answers the
//! same `None` to both, and a node we cannot reach answers nothing at all. So the
//! decision procedure is the BOUND: defer twice, then record what the chain
//! published and say the party is unindexed. The reason for each deferral is
//! printed and stored, so the record distinguishes what the bound does not.
//!
//! That is also why these tests need no node. A chain-facing read that fails
//! DEGRADES (ruling 34's partition) — it is a deferral reason, never a halt — so
//! the whole disposition is decidable from our own database and C54 holds.
use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
use codec::{Decode as _, Encode as _};
use polymesh_dart::{AccountPublicKey, AssetState, EncryptionPublicKey, Leg, PolymeshLimits};

/// THE SEAT'S PUBLIC HALVES, TYPED — decoded from `public_key_bytes`.
///
/// `ConfidentialKeys::inner` is `pub(crate)` and STAYS that way: C8 says key
/// material never leaves the sidecar, and widening a private accessor for a
/// test's convenience is how that guarantee erodes. `public_key_bytes` already
/// publishes exactly the two PUBLIC keys, so the test decodes those.
fn typed(keys: &fiamora_chain_gateway::keys::ConfidentialKeys) -> (AccountPublicKey, EncryptionPublicKey) {
    let (acct, enc) = keys.public_key_bytes().expect("the public halves");
    (
        AccountPublicKey::decode(&mut &acct[..]).expect("account key decodes"),
        EncryptionPublicKey::decode(&mut &enc[..]).expect("encryption key decodes"),
    )
}

const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const STRANGER: &str = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

/// FIXTURES PER TEST, not shared — cargo runs a file's tests concurrently and
/// the idempotency key `(kind, domain_ref)` is global, so every id differs.
fn ids(n: u8) -> impl Fn(u8) -> String {
    move |slot: u8| format!("14e57000-{n:04}-4000-8000-{slot:012}")
}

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

/// POINTS NOWHERE, ON PURPOSE. Every assertion in this file must hold with the
/// chain unreachable — that is the property, not a limitation of the harness.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        database_url: "postgres://unused-by-these-tests".into(),
    }
}

async fn sweep(owner: &sqlx::PgPool, tenant: &str, settlement_ref: &[u8]) {
    sqlx::query("delete from chain_events where settlement_ref = $1")
        .bind(settlement_ref)
        .execute(owner)
        .await
        .ok();
    for t in [
        "chain_settlement_legs",
        // JOBS BEFORE SETTLEMENTS — ruling 38's FK.
        "chain_jobs",
        "chain_settlements",
        "chain_asset_seats",
        "chain_investor_accounts",
        "chain_issuer_accounts",
        "chain_assets",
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
    let prefix = format!("{}%", &tenant[..13]);
    sqlx::query("delete from users where id::text like $1")
        .bind(&prefix)
        .execute(owner)
        .await
        .ok();
}

struct Fixture {
    tenant: String,
    settlement_id: uuid::Uuid,
    job: uuid::Uuid,
    settlement_ref: [u8; 32],
}

/// Builds a stranger's settlement in OUR asset, harvested and awaiting ingest.
///
/// `in_custody` decides the case under test: with it, both parties resolve from
/// Postgres and no chain read is reachable; without it, neither does, which is
/// exactly ruling 36's party.
async fn seed(owner: &sqlx::PgPool, n: u8, in_custody: bool, finalized: bool) -> Fixture {
    let f = ids(n);
    let tenant = f(1);
    let settlement_ref = [0x30 + n; 32];
    sweep(owner, &tenant, &settlement_ref).await;

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Ingest Co',$2)")
        .bind(&tenant)
        .bind(format!("ingest-r36-{n}"))
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Ingest Ltd','company','GB',$3)")
        .bind(f(2)).bind(&tenant).bind(format!("INGST{n:03}"))
        .execute(owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Ingest Ordinaries','equity_share',1000)",
    )
    .bind(f(3))
    .bind(&tenant)
    .bind(f(2))
    .execute(owner)
    .await
    .expect("asset");

    // 8100+, and the range matters. `7000 + n` collided with the lib's tier-0
    // tests, which claim 7001-7005 and run FIRST in a full `cargo test` — so the
    // collision was invisible to a standalone run of this file and appeared only
    // when the whole suite ran. `on_chain_asset_id` is globally unique.
    let on_chain: u32 = 8100 + u32::from(n);
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id")
        .bind(&tenant).bind(f(3)).bind(format!("ZZR36DISP{n:03}")).bind(i64::from(on_chain))
        .fetch_one(owner).await.expect("chain asset");

    // OUR SEAT on that asset — the platform's tier-0 key, mediator and auditor.
    let master = EnvMasterSeed::new(MASTER.into());
    let seat = master
        .confidential(&DerivationLabel::platform_tier0())
        .expect("seat");
    let (seat_acct, seat_enc) = typed(&seat);
    sqlx::query(
        "insert into chain_asset_seats
             (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
              is_mediator, is_auditor, observed_at)
         values ($1::uuid,$2::uuid,0,$3,$4,true,true,now())",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(seat_acct.encode())
    .bind(seat_enc.encode())
    .execute(owner)
    .await
    .expect("seat row");

    // The stranger's two parties.
    let strange = EnvMasterSeed::new(STRANGER.into());
    let from = strange
        .confidential(&DerivationLabel::issuer(&format!("r36-from-{n}")))
        .expect("sender");
    let to = strange
        .confidential(&DerivationLabel::investor(&format!("r36-to-{n}")))
        .expect("receiver");
    let (from_acct, from_enc) = typed(&from);
    let (to_acct, to_enc) = typed(&to);

    if in_custody {
        // BOTH PARTIES OURS. `account_key_for` answers from Postgres and the
        // chain is never consulted — the `recorded` and `cleared` cases.
        sqlx::query(
            "insert into chain_issuer_accounts
                 (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
             values ($1::uuid,$2::uuid,$3,$4,$5)")
            .bind(&tenant).bind(f(2))
            .bind(from_acct.encode())
            .bind(from_enc.encode())
            .bind(format!("issuer/r36-from-{n}"))
            .execute(owner).await.expect("sender in custody");

        let user = f(6);
        let market = f(7);
        let invite = f(8);
        sqlx::query("insert into users (id,email) values ($1::uuid,$2)")
            .bind(&user)
            .bind(format!("r36-{n}@fiamora.test"))
            .execute(owner)
            .await
            .expect("user");
        sqlx::query("insert into marketplaces (id,tenant_id,name,slug) values ($1::uuid,$2::uuid,'V',$3)")
            .bind(&market).bind(&tenant).bind(format!("venue-r36-{n}"))
            .execute(owner).await.expect("marketplace");
        sqlx::query(
            "insert into invitations (id,tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
             values ($1::uuid,$2::uuid,$3::uuid,$4,$5, now() + interval '30 days', $6::uuid)")
            .bind(&invite).bind(&tenant).bind(&market)
            .bind(format!("r36-{n}@fiamora.test")).bind(format!("hash-r36-{n}")).bind(&user)
            .execute(owner).await.expect("invitation");
        sqlx::query(
            "insert into participations (id,tenant_id,marketplace_id,user_id,invitation_id)
             values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)")
            .bind(f(4)).bind(&tenant).bind(&market).bind(&user).bind(&invite)
            .execute(owner).await.expect("participation");
        sqlx::query(
            "insert into chain_investor_accounts
                 (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
             values ($1::uuid,$2::uuid,$3,$4,$5)")
            .bind(&tenant).bind(f(4))
            .bind(to_acct.encode())
            .bind(to_enc.encode())
            .bind(format!("investor/r36-to-{n}"))
            .execute(owner).await.expect("receiver in custody");
    }

    // THE HARVESTED `SettlementCreated`, encoded as the chain emits it: two
    // discriminants, the reference, an empty memo, the root block, then the legs.
    let asset_state =
        AssetState::new::<PolymeshLimits>(on_chain, &[(seat_acct, seat_enc)], &[seat_enc])
            .expect("asset");
    let (enc_keys, med_keys) = asset_state
        .get_encryption_and_mediator_keys()
        .expect("keys");
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let (_, encrypted, _) = Leg::new(from_enc, to_enc, on_chain, 250)
    .expect("leg")
    .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
    .expect("encrypt");

    let mut fields = settlement_ref.to_vec();
    fields.push(0);
    fields.extend_from_slice(&9999u32.encode());
    fields.push(1 << 2);
    fields.extend_from_slice(&encrypted.encode());
    let mut payload = vec![70u8, 7];
    payload.extend_from_slice(&fields);

    sqlx::query(
        "insert into chain_events (block_number, event_index, kind, settlement_ref, payload)
         values ($1, 0, 'ConfidentialAssets.SettlementCreated', $2, $3)",
    )
    .bind(800_000i64 + i64::from(n))
    .bind(settlement_ref.as_slice())
    .bind(&payload)
    .execute(owner)
    .await
    .expect("harvested SettlementCreated");

    if finalized {
        // `SettlementStatusUpdated` carrying `03`: the last byte is the status.
        let mut done = vec![70u8, 16];
        done.extend_from_slice(&settlement_ref);
        done.push(3);
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, payload)
             values ($1, 1, 'ConfidentialAssets.SettlementStatusUpdated', $2, $3)",
        )
        .bind(800_000i64 + i64::from(n))
        .bind(settlement_ref.as_slice())
        .bind(&done)
        .execute(owner)
        .await
        .expect("harvested 03");
    }

    let settlement_id: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id, origin, chain_asset_id, settlement_ref)
         values ($1::uuid,'external',$2,$3) returning id",
    )
    .bind(&tenant)
    .bind(chain_asset)
    .bind(settlement_ref.as_slice())
    .fetch_one(owner)
    .await
    .expect("external settlement");

    let job: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
         values ($1::uuid,'ingest',$2,'queued',$3) returning id",
    )
    .bind(&tenant)
    .bind(settlement_id.to_string())
    .bind(settlement_id)
    .fetch_one(owner)
    .await
    .expect("ingest job");

    Fixture {
        tenant,
        settlement_id,
        job,
        settlement_ref,
    }
}

async fn drain(chain_url: &str, only: uuid::Uuid) {
    let db = ChainDb::connect(chain_url).await.expect("chain pool");
    fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-r36",
        Some(only),
    )
    .await
    .expect("the drain itself must succeed — a chain-facing failure degrades");
}

/// THE RUNBOOK'S THIRTY SECONDS, COMPRESSED. `defer` sets `next_attempt_at` to
/// now + 30 s and `claim` honours it, so a test that drained three times in a
/// row would claim nothing twice and prove nothing. Clearing the clock is the
/// wait, not a way around it.
async fn wait_is_over(owner: &sqlx::PgPool, job: uuid::Uuid) {
    sqlx::query("update chain_jobs set next_attempt_at = null where id = $1")
        .bind(job)
        .execute(owner)
        .await
        .expect("clear the backoff");
}

async fn job_row(owner: &sqlx::PgPool, job: uuid::Uuid) -> (String, i32, i32, Option<String>) {
    sqlx::query_as("select state, attempts, deferrals, last_error from chain_jobs where id = $1")
        .bind(job)
        .fetch_one(owner)
        .await
        .expect("the ingest job")
}

async fn disposition(owner: &sqlx::PgPool, settlement: uuid::Uuid) -> Option<String> {
    sqlx::query_scalar("select ingest_disposition from chain_settlements where id = $1")
        .bind(settlement)
        .fetch_one(owner)
        .await
        .expect("the settlement")
}

/// P1, P4 — the party the chain will never index.
#[tokio::test]
async fn an_unindexed_party_reaches_unindexed_on_the_third_drain() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 1, false, false).await;

    for expected in 1..=2 {
        drain(&chain_url, f.job).await;
        let (state, _, deferrals, why) = job_row(&owner, f.job).await;
        assert_eq!(state, "queued", "drain {expected} must hand the job back");
        assert_eq!(deferrals, expected, "and count the wait");
        let why = why.unwrap_or_default();
        assert!(
            why.contains(&format!("attempt {expected} of 3")),
            "the deferral must say which attempt it is; got {why:?}"
        );
        assert_eq!(
            disposition(&owner, f.settlement_id).await,
            None,
            "and must not conclude anything while it is still waiting"
        );
        wait_is_over(&owner, f.job).await;
    }

    drain(&chain_url, f.job).await;
    let (state, _, _, _) = job_row(&owner, f.job).await;
    assert_eq!(state, "done", "the third drain is terminal — ruling 36");
    assert_eq!(
        disposition(&owner, f.settlement_id).await.as_deref(),
        Some("unindexed"),
        "and says WHY it is terminal"
    );

    // P1 — the legs are recorded from what the chain published.
    let legs: Vec<(i16, String, String)> = sqlx::query_as(
        "select leg_id, sender_key_kind, receiver_key_kind from chain_settlement_legs
          where settlement_id = $1 order by leg_id",
    )
    .bind(f.settlement_id)
    .fetch_all(&owner)
    .await
    .expect("the recorded legs");
    assert_eq!(legs.len(), 1, "the harvested leg is recorded, not discarded");
    assert_eq!(
        (legs[0].1.as_str(), legs[0].2.as_str()),
        ("encryption", "encryption"),
        "an unresolved party is recorded by the key the LEG carries, and says so"
    );

    // P5 — distinguishable in SQL, with no decoding and no chain.
    let unresolved: i64 = sqlx::query_scalar(
        "select count(*) from chain_settlement_legs
          where settlement_id = $1 and sender_key_kind = 'encryption'",
    )
    .bind(f.settlement_id)
    .fetch_one(&owner)
    .await
    .unwrap();
    assert_eq!(unresolved, 1);

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}

/// The ordinary case, and the CONTRAST that stops the test above passing for the
/// wrong reason: with both parties ours, ONE drain is enough and the disposition
/// is `recorded`.
#[tokio::test]
async fn a_settlement_whose_parties_we_custody_is_recorded_in_one_drain() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 2, true, false).await;

    drain(&chain_url, f.job).await;
    let (state, _, deferrals, _) = job_row(&owner, f.job).await;
    assert_eq!(state, "done", "nothing here needs the chain");
    assert_eq!(deferrals, 0, "and nothing waited");
    assert_eq!(
        disposition(&owner, f.settlement_id).await.as_deref(),
        Some("recorded")
    );
    let kinds: (String, String) = sqlx::query_as(
        "select sender_key_kind, receiver_key_kind from chain_settlement_legs
          where settlement_id = $1",
    )
    .bind(f.settlement_id)
    .fetch_one(&owner)
    .await
    .expect("the leg");
    assert_eq!(
        kinds,
        ("account".to_string(), "account".to_string()),
        "a resolved party is recorded by its ACCOUNT key"
    );

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}

/// P2 — the settlement the chain has already closed.
#[tokio::test]
async fn a_finalized_settlement_is_recorded_as_cleared() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 3, true, true).await;

    drain(&chain_url, f.job).await;
    let (state, _, _, _) = job_row(&owner, f.job).await;
    assert_eq!(state, "done");
    assert_eq!(
        disposition(&owner, f.settlement_id).await.as_deref(),
        Some("cleared"),
        "a settlement already finalized on chain is history, and the record says so"
    );
    let legs: i64 =
        sqlx::query_scalar("select count(*) from chain_settlement_legs where settlement_id = $1")
            .bind(f.settlement_id)
            .fetch_one(&owner)
            .await
            .unwrap();
    assert_eq!(legs, 1, "and its legs come from the harvest, which kept them");

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}

/// P3, F7 — the deferral that is NOT the party's.
///
/// In the product this branch is unreachable: the interpreter raises the ingest
/// FROM the harvested event, so the payload is in the table before the job
/// exists. It is kept because a hand-raised job, a truncated harvest or a future
/// producer could all reach it — and a guard nobody has watched fail is a guard
/// nobody has tested (rule 15). This is the watching.
#[tokio::test]
async fn an_unharvested_settlement_still_waits_for_the_watcher() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 4, true, false).await;
    sqlx::query("delete from chain_events where settlement_ref = $1")
        .bind(f.settlement_ref.as_slice())
        .execute(&owner)
        .await
        .expect("un-harvest it");

    drain(&chain_url, f.job).await;
    let (state, _, _, why) = job_row(&owner, f.job).await;
    assert_eq!(state, "queued", "with no harvested event there is nothing to read");
    let why = why.unwrap_or_default();
    assert!(
        why.contains("has not reached its block"),
        "and the reason must name the watcher, not the parties; got {why:?}"
    );
    assert_eq!(
        disposition(&owner, f.settlement_id).await,
        None,
        "a wait for the watcher must never conclude a disposition"
    );

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}
