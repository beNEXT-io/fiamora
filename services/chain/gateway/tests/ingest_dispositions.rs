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
//! # Two waits, and only one of them is evidence — ruling 45(a)
//!
//! `Absent` (the chain answered, and has no such account) and `Unreadable` (we
//! could not ask) are different facts. Only `Absent` advances the bound, counted
//! by `chain_jobs.absent_reads`. `Unreadable` defers for ever rather than aging
//! into a false statement: three refused sockets during a node outage say
//! nothing whatsoever about whether a party is registered.
//!
//! THIS FILE ONCE SAID "every assertion must hold with the chain unreachable —
//! that is the property, not a limitation of the harness". That sentence was the
//! MECHANISM of the defect it was defending. Pointing at a dead socket was the
//! only way a test could reach the bound, so the bound was being exercised
//! through `Unreadable` — and the test therefore could not tell that `Absent`
//! and `Unreadable` had been folded together. A branch a test can only reach
//! through the bug is a branch no test covers.
//!
//! So the ANSWERED path is driven through a `PartyIndex` this file implements.
//! Not a double shipped in the crate: the trait is public and the test writes
//! its own answer.
use codec::{Decode as _, Encode as _};
use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
use polymesh_dart::{AccountPublicKey, AssetState, EncryptionPublicKey, Leg, PolymeshLimits};

/// THE SEAT'S PUBLIC HALVES, TYPED — decoded from `public_key_bytes`.
///
/// `ConfidentialKeys::inner` is `pub(crate)` and STAYS that way: C8 says key
/// material never leaves the sidecar, and widening a private accessor for a
/// test's convenience is how that guarantee erodes. `public_key_bytes` already
/// publishes exactly the two PUBLIC keys, so the test decodes those.
fn typed(
    keys: &fiamora_chain_gateway::keys::ConfidentialKeys,
) -> (AccountPublicKey, EncryptionPublicKey) {
    let (acct, enc) = keys.public_key_bytes().expect("the public halves");
    (
        AccountPublicKey::decode(&mut &acct[..]).expect("account key decodes"),
        EncryptionPublicKey::decode(&mut &enc[..]).expect("encryption key decodes"),
    )
}

use fiamora_chain_gateway::chain::{PartyIndex, PartyLookup};

/// AN INDEX THAT ANSWERS. Every key it is asked about is one the chain has no
/// account for — the `Absent` reading, which is the only one that may spend the
/// bound, and which no dead socket can produce.
struct ChainSaysNo;

impl PartyIndex for ChainSaysNo {
    async fn account_for(
        &mut self,
        _key: &polymesh_dart::EncryptionPublicKey,
    ) -> anyhow::Result<PartyLookup> {
        Ok(PartyLookup::Absent)
    }
}

/// AN INDEX THAT CANNOT ANSWER — a node outage, without needing one.
struct ChainCannotBeAsked;

impl PartyIndex for ChainCannotBeAsked {
    async fn account_for(
        &mut self,
        _key: &polymesh_dart::EncryptionPublicKey,
    ) -> anyhow::Result<PartyLookup> {
        Ok(PartyLookup::Unreadable("the node is down".into()))
    }
}

const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const STRANGER: &str = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

/// FIXTURES PER TEST, not shared — cargo runs a file's tests concurrently and
/// the idempotency key `(kind, domain_ref)` is global, so every id differs.
fn ids(n: u8) -> impl Fn(u8) -> String {
    move |slot: u8| format!("14e57000-{n:04}-4000-8000-{slot:012}")
}

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

/// The two URLs, or `None` with the skip line printed; under the gate, a panic.
fn urls() -> Option<(String, String)> {
    gate::database_urls().map(|u| (u.chain, u.owner))
}

/// POINTS NOWHERE, ON PURPOSE. Every assertion in this file must hold with the
/// chain unreachable — that is the property, not a limitation of the harness.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        fail_lookup: None,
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
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .bind(format!("ZZR36DISP{n:03}"))
    .bind(i64::from(on_chain))
    .fetch_one(owner)
    .await
    .expect("chain asset");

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
        sqlx::query(
            "insert into marketplaces (id,tenant_id,name,slug) values ($1::uuid,$2::uuid,'V',$3)",
        )
        .bind(&market)
        .bind(&tenant)
        .bind(format!("venue-r36-{n}"))
        .execute(owner)
        .await
        .expect("marketplace");
        sqlx::query(
            "insert into invitations (id,tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
             values ($1::uuid,$2::uuid,$3::uuid,$4,$5, now() + interval '30 days', $6::uuid)")
            .bind(&invite).bind(&tenant).bind(&market)
            .bind(format!("r36-{n}@fiamora.test")).bind(format!("hash-r36-{n}")).bind(&user)
            .execute(owner).await.expect("invitation");
        sqlx::query(
            "insert into participations (id,tenant_id,marketplace_id,user_id,invitation_id)
             values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)",
        )
        .bind(f(4))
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

async fn drain(chain_url: &str, only: uuid::Uuid, index: &mut impl PartyIndex) {
    let db = ChainDb::connect(chain_url).await.expect("chain pool");
    fiamora_chain_gateway::chain::claim_and_run_with(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-r36",
        Some(only),
        index,
        // POINTS NOWHERE, like `dead_config`. No test here reaches a receiver-side
        // act, and one that did would meet an `Unreadable` probe and defer.
        &fiamora_chain_gateway::prover_state::ChainRegistry::new("ws://127.0.0.1:1"),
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

async fn job_row(owner: &sqlx::PgPool, job: uuid::Uuid) -> (String, i32, i32, i32, Option<String>) {
    sqlx::query_as(
        "select state, attempts, deferrals, absent_reads, last_error from chain_jobs where id = $1",
    )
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

/// P1, P4, R45(a) — the party the chain ANSWERS that it does not know.
#[tokio::test]
async fn an_absent_party_reaches_unindexed_on_the_third_drain() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 1, false, false).await;
    let mut index = ChainSaysNo;

    for expected in 1..=2 {
        drain(&chain_url, f.job, &mut index).await;
        let (state, _, deferrals, absent, why) = job_row(&owner, f.job).await;
        assert_eq!(state, "queued", "drain {expected} must hand the job back");
        assert_eq!(deferrals, expected, "and count the wait");
        assert_eq!(
            absent, expected,
            "and count it as an ANSWER, which is what the bound reads"
        );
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

    drain(&chain_url, f.job, &mut index).await;
    let (state, _, _, _, _) = job_row(&owner, f.job).await;
    assert_eq!(state, "done", "the third ANSWER is terminal — ruling 36");
    assert_eq!(
        disposition(&owner, f.settlement_id).await.as_deref(),
        Some("unindexed"),
        "and says WHY it is terminal"
    );

    let legs: Vec<(i16, String, String)> = sqlx::query_as(
        "select leg_id, sender_key_kind, receiver_key_kind from chain_settlement_legs
          where settlement_id = $1 order by leg_id",
    )
    .bind(f.settlement_id)
    .fetch_all(&owner)
    .await
    .expect("the recorded legs");
    assert_eq!(
        legs.len(),
        1,
        "the harvested leg is recorded, not discarded"
    );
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

/// PR 11, item 11 — THE OVERRIDE IS AFTER THE CONNECT: with
/// `CHAIN_FAIL_LOOKUP=encryption_key_account` set and the node DEAD, the
/// index still says the node could not be reached — the override never
/// masks an outage, and a hand drive with a live node is the only way to
/// produce "could not ask" by it (runbook 5.5, DRIVEN in v6). The override's
/// words are pinned so a sitting's line is read as the aid, not the chain.
#[tokio::test]
async fn the_fail_lookup_override_speaks_only_after_the_connect() {
    use fiamora_chain_gateway::chain::{
        overridden_lookup, override_after_connect, ChainPartyIndex, PartyIndex, PartyLookup,
    };
    let key = {
        use fiamora_chain_gateway::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
        let keys = EnvMasterSeed::new("22".repeat(32))
            .confidential(&DerivationLabel::investor("override-probe"))
            .expect("a key");
        typed(&keys).1
    };
    let mut dead = ChainPartyIndex::new("ws://127.0.0.1:1", true);
    match dead.account_for(&key).await.expect("answers") {
        PartyLookup::Unreadable(why) => assert!(
            why.contains("could not be reached") && !why.contains("CHAIN_FAIL_LOOKUP"),
            "a dead node is an outage first, whatever the override says: {why}"
        ),
        PartyLookup::Found(_) | PartyLookup::Absent => panic!("a dead node is Unreadable"),
    }
    let words = overridden_lookup("EncryptionKeyAccount");
    assert!(
        words.contains("CHAIN_FAIL_LOOKUP names this lookup"),
        "{words}"
    );
    assert!(
        words.contains("the connect succeeded and the lookup was made to fail"),
        "{words}"
    );
    // THE ARM ITSELF (the G3 review: the dead socket returns before the
    // override is consulted, so the arm was reached by nothing). Pure now:
    // set, the override's Unreadable in its own words; unset, ask the chain.
    match override_after_connect(true) {
        Some(PartyLookup::Unreadable(why)) => assert_eq!(why, words),
        Some(PartyLookup::Found(_)) | Some(PartyLookup::Absent) | None => {
            panic!("the override answers Unreadable before the chain is asked")
        }
    }
    assert!(
        override_after_connect(false).is_none(),
        "no override: the chain is asked"
    );
}

/// R45(a) — THE DEFECT'S OWN TEST. A node outage must never age into a claim.
///
/// Three drains that could not ask leave the job exactly where it was: queued,
/// no disposition, the bound untouched. Under the defect this recorded
/// `unindexed` on the third — a permanent, false statement that a party is
/// unknown to the chain, made without the chain having said anything at all.
#[tokio::test]
async fn a_node_outage_never_spends_the_bound() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 5, false, false).await;
    let mut index = ChainCannotBeAsked;

    for round in 1..=3 {
        drain(&chain_url, f.job, &mut index).await;
        let (state, _, deferrals, absent, why) = job_row(&owner, f.job).await;
        assert_eq!(state, "queued", "round {round}: an outage is a wait");
        assert_eq!(deferrals, round, "round {round}: the wait is counted");
        assert_eq!(
            absent, 0,
            "round {round}: but NOT as an answer — the chain said nothing"
        );
        assert_eq!(
            disposition(&owner, f.settlement_id).await,
            None,
            "round {round}: and nothing may be concluded from silence"
        );
        let why = why.unwrap_or_default();
        assert!(
            why.contains("could not ask"),
            "the reason must say we could not ask, not that the chain answered; got {why:?}"
        );
        assert!(
            !why.contains("of 3"),
            "and it must not pretend to be spending a bound; got {why:?}"
        );
        wait_is_over(&owner, f.job).await;
    }

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}

/// The ordinary case, and the CONTRAST that stops the test above passing for the
/// wrong reason: with both parties ours, ONE drain is enough and the disposition
/// is `recorded`.
#[tokio::test]
async fn a_settlement_whose_parties_we_custody_is_recorded_in_one_drain() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 2, true, false).await;

    drain(&chain_url, f.job, &mut ChainSaysNo).await;
    let (state, _, deferrals, _, _) = job_row(&owner, f.job).await;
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
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 3, true, true).await;

    drain(&chain_url, f.job, &mut ChainSaysNo).await;
    let (state, _, _, _, _) = job_row(&owner, f.job).await;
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
    assert_eq!(
        legs, 1,
        "and its legs come from the harvest, which kept them"
    );

    sweep(&owner, &f.tenant, &f.settlement_ref).await;
}

/// R45(b) — FINALIZED WINS, and this is Sitting Five's cleared case.
///
/// A stranger's settlement, refused, `03` on chain, and only THEN drained. The
/// parties are not ours and the chain would answer `Absent` for both — but the
/// settlement is history, so waiting cannot change who is on it and the first
/// drain concludes. Before ruling 45(b) this waited three drains and then called
/// itself `unindexed`, which is a true fact about the parties and the wrong
/// answer about the settlement.
#[tokio::test]
async fn a_finalized_settlement_is_cleared_even_when_no_party_resolves() {
    let Some((chain_url, owner_url)) = urls() else {
        return;
    };
    fiamora_chain_gateway::warm_dart_parameters();
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner");
    let f = seed(&owner, 6, false, true).await;

    drain(&chain_url, f.job, &mut ChainSaysNo).await;
    let (state, _, deferrals, absent, _) = job_row(&owner, f.job).await;
    assert_eq!(
        state, "done",
        "one drain — the chain is already done with it"
    );
    assert_eq!(deferrals, 0, "and nothing waited");
    assert_eq!(absent, 0, "and the bound was never touched");
    assert_eq!(
        disposition(&owner, f.settlement_id).await.as_deref(),
        Some("cleared"),
        "finalized wins over an unresolved party — ruling 45(b)"
    );

    // AND THE LEG STILL SAYS WHAT IT HOLDS. `cleared` is about the settlement;
    // the key kinds are about the parties, and both facts survive together.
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
        ("encryption".to_string(), "encryption".to_string()),
        "a party that did not resolve is recorded by the key the leg carries"
    );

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

    drain(&chain_url, f.job, &mut ChainSaysNo).await;
    let (state, _, _, _, why) = job_row(&owner, f.job).await;
    assert_eq!(
        state, "queued",
        "with no harvested event there is nothing to read"
    );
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
