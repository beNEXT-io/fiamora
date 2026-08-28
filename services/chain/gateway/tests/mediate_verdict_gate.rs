//! THE VERDICT GATE — ruling 25, C33/C34.
//!
//! "No verdict row → no signature, structurally." The enforcement is
//! `chain_settlements_tenant_verdict_fk`, a same-tenant composite FK into
//! `verdicts`, and the runner writes `verdict_id` through it BEFORE any proof is
//! built. An absent or cross-tenant verdict is refused by Postgres itself, the
//! job fails, and nothing is signed.
//!
//! # Why the gate is here and not at the seam
//!
//! Both seam placements were refused by the estate. Asking `compliance` is a
//! SIBLING edge that `module-boundaries` was written in advance to refuse.
//! Writing the column from the seam needs UPDATE on `chain_settlements`, which
//! the app does not have (C23). And both are enqueue-time checks — a hope by run
//! time (#122). The check and the signature belong in the same breath.
//!
//! # The FK is an existence oracle across a grant wall
//!
//! `fiamora_chain` holds NOTHING on `verdicts` and must not. Referential
//! integrity is checked by Postgres, so a writer proves a row EXISTS in a table
//! it cannot read — exactly the fact C33 needs, and nothing more.
use fiamora_chain_gateway::config::{Config, Network};
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::keys::EnvMasterSeed;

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
        panic!("CI must provide both database URLs; the verdict gate must not skip here.");
    }
    Some((chain?, owner?))
}

/// Points nowhere. Reaching a node at all would mean the gate was skipped.
fn dead_config() -> Config {
    Config {
        network: Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
    }
}

/// A settlement, and optionally a verdict for it. `n` separates concurrent tests.
async fn seed(
    owner: &sqlx::PgPool,
    n: u8,
    with_verdict: bool,
) -> (uuid::Uuid, uuid::Uuid, uuid::Uuid) {
    let f = |slot: u8| format!("77aa5500-{n:04}-4000-8000-{slot:012}");
    let tenant = f(1);
    for t in ["chain_jobs", "chain_settlements", "verdicts", "tenants"] {
        let col = if t == "tenants" { "id" } else { "tenant_id" };
        sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
            .bind(&tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
    sqlx::query("delete from users where id::text like $1")
        .bind(format!("{}%", &tenant[..13]))
        .execute(owner)
        .await
        .ok();

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Gate Co',$2)")
        .bind(&tenant)
        .bind(format!("gate-25-{n}"))
        .execute(owner)
        .await
        .expect("tenant");

    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id, origin, settlement_ref, domain_state)
         values ($1::uuid,'external',decode(repeat($2,32),'hex'),'pending') returning id",
    )
    .bind(&tenant)
    .bind(format!("{:02x}", 0x50 + n))
    .fetch_one(owner)
    .await
    .expect("settlement");

    // The verdict, when the test wants one. `verdicts_grant_has_no_ruleset`
    // requires a ruleset-judged action to carry a version.
    let verdict: uuid::Uuid = if with_verdict {
        let user: uuid::Uuid =
            sqlx::query_scalar("insert into users (id, email) values ($1::uuid, $2) returning id")
                .bind(f(9))
                .bind(format!("gate-25-{n}@fiamora.test"))
                .fetch_one(owner)
                .await
                .expect("subject");
        sqlx::query_scalar(
            "insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                                   ruleset_version, context)
             values ($1::uuid,$2,'INVEST',true,'[]'::jsonb,'gate.1','{}'::jsonb) returning id",
        )
        .bind(&tenant)
        .bind(user)
        .fetch_one(owner)
        .await
        .expect("verdict")
    } else {
        // An id that exists nowhere. The FK is what must notice.
        f(8).parse().unwrap()
    };

    let job = enqueue_mediate(owner, &tenant, settlement, verdict, "approved").await;

    (tenant.parse().unwrap(), settlement, job)
}

/// A mediate job carrying an outcome — ruling 26's params shape.
async fn enqueue_mediate(
    owner: &sqlx::PgPool,
    tenant: &str,
    settlement: uuid::Uuid,
    verdict: uuid::Uuid,
    outcome: &str,
) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, params)
         values ($1::uuid,'mediate',$2,'queued',
                 jsonb_build_object('verdictId', $3::text, 'outcome', $4::text))
         returning id",
    )
    .bind(tenant)
    .bind(format!("{settlement}:{verdict}"))
    .bind(verdict.to_string())
    .bind(outcome)
    .fetch_one(owner)
    .await
    .expect("mediate job")
}

async fn drain(chain_url: &str, only: uuid::Uuid) {
    let db = ChainDb::connect(chain_url)
        .await
        .expect("connect as fiamora_chain");
    fiamora_chain_gateway::chain::claim_and_run(
        &db,
        &dead_config(),
        &EnvMasterSeed::new(MASTER.into()),
        b"salt-25",
        Some(only),
    )
    .await
    .expect("the drain itself succeeds");
}

async fn job_row(owner: &sqlx::PgPool, job: uuid::Uuid) -> (String, Option<String>) {
    sqlx::query_as("select state, last_error from chain_jobs where id = $1")
        .bind(job)
        .fetch_one(owner)
        .await
        .expect("the mediate job")
}

/// GREEN ARM — a real verdict passes the gate and is linked to the settlement.
#[tokio::test]
async fn a_persisted_verdict_passes_the_gate_and_is_linked() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (_, settlement, job) = seed(&owner, 1, true).await;

    drain(&chain_url, job).await;

    let linked: Option<uuid::Uuid> =
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert!(
        linked.is_some(),
        "a persisted verdict must be linked to its settlement before anything is signed"
    );

    // THEN IT DEFERS, AND ON A NAMED PRECONDITION. This fixture records no
    // mediator seat for the settlement's asset — seats are read back after a
    // burst — so the runner waits rather than affirming under an assumed index.
    // That is also what keeps this test network-free (C52): it stops before the
    // node is ever dialled, while still proving the gate ran and linked.
    let (state, why) = job_row(&owner, job).await;
    assert_eq!(state, "queued", "the gate passed; the work is not finished");
    assert!(
        why.unwrap_or_default()
            .contains("no recorded mediator seat"),
        "and it must wait for a NAMED precondition, not fail vaguely"
    );
}

/// RED ARM — a verdict that exists nowhere fails the job, and NOTHING is signed.
///
/// The two halves matter separately: that the job failed, and that the
/// settlement was left untouched. A gate that failed the job AFTER writing
/// something would be a gate that let the signature's preconditions move.
#[tokio::test]
async fn a_verdict_that_does_not_exist_fails_the_job_and_signs_nothing() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (_, settlement, job) = seed(&owner, 2, false).await;

    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "failed",
        "an absent verdict is a DECISION, not a wait"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains("MEDIATION REFUSED"),
        "the refusal must name itself: {why}"
    );
    assert!(
        why.contains("C33"),
        "and cite the criterion it enforces: {why}"
    );

    // NOTHING WAS WRITTEN. The FK refused inside a savepoint, so the settlement
    // is exactly as it was — no verdict, and therefore no signature possible.
    let linked: Option<uuid::Uuid> =
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert!(
        linked.is_none(),
        "a refused gate must leave the settlement untouched"
    );
}

/// THE FK STAYS COMPOSITE — ruling 25, canon.
///
/// RI checks are RLS-EXEMPT: Postgres verifies a foreign key with the table
/// owner's reach, not the writer's, so a single-column `verdict_id -> verdicts.id`
/// would happily accept ANOTHER TENANT'S verdict. Tenancy rides the key shape
/// and nothing else, which is why ADR-0015 makes these composite and why this
/// asserts the shape rather than trusting it.
#[tokio::test]
async fn the_verdict_key_is_composite_so_tenancy_rides_it() {
    let Some((_, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");

    let def: String = sqlx::query_scalar(
        "select pg_get_constraintdef(oid) from pg_constraint
          where conname = 'chain_settlements_tenant_verdict_fk'",
    )
    .fetch_one(&owner)
    .await
    .expect("the constraint must exist — it IS the gate");

    assert!(
        def.contains("(tenant_id, verdict_id, verdict_allowed)")
            && def.contains("verdicts(tenant_id, id, allowed)"),
        "the key must carry the tenant on BOTH sides — or a cross-tenant verdict passes — AND \
         the outcome, or a mismatched claim passes (ruling 26): {def}"
    );
}

/// CROSS-TENANT, BEHAVIOURALLY — ruling 25's named mutation, caught by what the
/// database DOES rather than by how the constraint is spelled.
///
/// A verdict that exists, but in ANOTHER tenant, must be refused exactly as an
/// absent one is. RI checks are RLS-exempt — Postgres verifies a foreign key
/// with the table owner's reach, not the writer's — so a single-column
/// `verdict_id -> verdicts.id` would find that row and accept it, and one
/// tenant's mediator would sign against another tenant's judgment.
///
/// The shape assertion above and this one are a pair: that one says the key is
/// composite, this one says composite is what stops the crossing.
#[tokio::test]
async fn a_verdict_from_another_tenant_is_refused_like_an_absent_one() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");

    // Tenant 4 gets a REAL verdict. Tenant 3 gets a settlement and a mediate job
    // naming tenant 4's verdict — an id that genuinely exists, in the wrong place.
    let (_, _, _) = seed(&owner, 4, true).await;
    let stranger_verdict: uuid::Uuid =
        sqlx::query_scalar("select id from verdicts where tenant_id = $1::uuid limit 1")
            .bind("77aa5500-0004-4000-8000-000000000001")
            .fetch_one(&owner)
            .await
            .expect("the other tenant's verdict");

    let (_, settlement, _) = seed(&owner, 3, false).await;
    // Re-point tenant 3's job at tenant 4's verdict.
    sqlx::query("update chain_jobs set domain_ref = $1 where tenant_id = $2::uuid")
        .bind(format!("{settlement}:{stranger_verdict}"))
        .bind("77aa5500-0003-4000-8000-000000000001")
        .execute(&owner)
        .await
        .expect("re-point the job");
    let job: uuid::Uuid =
        sqlx::query_scalar("select id from chain_jobs where tenant_id = $1::uuid")
            .bind("77aa5500-0003-4000-8000-000000000001")
            .fetch_one(&owner)
            .await
            .expect("the job");

    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "failed",
        "a verdict belonging to another tenant must be refused, not signed against"
    );
    assert!(
        why.unwrap_or_default().contains("MEDIATION REFUSED"),
        "and refused as a decision"
    );

    let linked: Option<uuid::Uuid> =
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert!(
        linked.is_none(),
        "and nothing may be written — this is the assertion a single-column FK fails"
    );
}

/// THE MISMATCH ARM — ruling 26, and the test only the widened key can pass.
///
/// A verdict that EXISTS, in the RIGHT tenant, that said REJECTED — against a
/// job claiming "approved". `(tenant_id, verdict_id)` would have accepted this
/// happily: the verdict is real and the tenant is right, and the outcome was
/// simply taken on the enqueuer's word. The third column is what turns a lying
/// or buggy producer into a refusal before any signature.
#[tokio::test]
async fn an_outcome_that_the_verdict_did_not_give_fails_the_job() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");

    // Seed 5 with a verdict, then flip that verdict to REJECTED at the source.
    let (tenant, settlement, old_job) = seed(&owner, 5, true).await;
    sqlx::query("delete from chain_jobs where id = $1")
        .bind(old_job)
        .execute(&owner)
        .await
        .expect("clear the seeded job");
    let verdict: uuid::Uuid =
        sqlx::query_scalar("select id from verdicts where tenant_id = $1 limit 1")
            .bind(tenant)
            .fetch_one(&owner)
            .await
            .expect("the verdict");
    sqlx::query("update verdicts set allowed = false where id = $1")
        .bind(verdict)
        .execute(&owner)
        .await
        .expect("the verdict refuses");

    // The job claims the opposite.
    let job = enqueue_mediate(&owner, &tenant.to_string(), settlement, verdict, "approved").await;
    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "failed",
        "a job claiming an outcome the verdict did not give must not proceed"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains("SAID SOMETHING ELSE"),
        "and the refusal must allow for a mismatch rather than only a missing row: {why}"
    );

    // NOTHING SIGNED, NOTHING WRITTEN.
    let linked: (Option<uuid::Uuid>, Option<bool>) =
        sqlx::query_as("select verdict_id, verdict_allowed from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert_eq!(
        linked,
        (None, None),
        "a mismatched claim must leave the settlement untouched"
    );
}

/// AN OUTCOME NOBODY DEFINED IS REFUSED BY NAME, never defaulted.
///
/// A third spelling must not fall through into an affirmation. This is the arm
/// that would be silently `false` if `accept` were a bare boolean with a
/// default, which is precisely why the outcome crosses as a named value.
#[tokio::test]
async fn an_unrecognised_outcome_is_refused_rather_than_defaulted() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement, old_job) = seed(&owner, 6, true).await;
    sqlx::query("delete from chain_jobs where id = $1")
        .bind(old_job)
        .execute(&owner)
        .await
        .expect("clear");
    let verdict: uuid::Uuid =
        sqlx::query_scalar("select id from verdicts where tenant_id = $1 limit 1")
            .bind(tenant)
            .fetch_one(&owner)
            .await
            .expect("the verdict");

    let job = enqueue_mediate(&owner, &tenant.to_string(), settlement, verdict, "probably").await;
    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    assert_eq!(state, "failed");
    let why = why.unwrap_or_default();
    assert!(
        why.contains("neither") && why.contains("approved"),
        "the refusal must name what it could not read: {why}"
    );

    let linked: Option<uuid::Uuid> =
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert!(linked.is_none(), "and nothing was recorded");
}

// ── C40's "not ours" arm — every leg, every custody table ──────────────────
//
// The arm decides whether a rejected settlement's balance is ours to unlock.
// Getting it wrong in the quiet direction — reporting Done for a leg we
// actually custody — leaves that balance encumbered forever, which is the harm
// the `AMOUNT - 1` revert mutation dramatises, delivered silently.

/// A rejected settlement whose leg `n` is sent by `sender_key`.
async fn seed_rejected(
    owner: &sqlx::PgPool,
    n: u8,
    legs: &[(i16, &str)],
) -> (uuid::Uuid, uuid::Uuid) {
    let f = |slot: u8| format!("6b005500-{n:04}-4000-8000-{slot:012}");
    let tenant = f(1);
    for t in [
        "chain_jobs",
        "chain_settlement_legs",
        "chain_settlements",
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
            .bind(&tenant)
            .execute(owner)
            .await
            .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
    }
    sqlx::query("delete from users where id::text like $1")
        .bind(format!("{}%", &tenant[..13]))
        .execute(owner)
        .await
        .ok();

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Arm Co',$2)")
        .bind(&tenant)
        .bind(format!("arm-40-{n}"))
        .execute(owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Arm Ltd','company','GB',$3)")
        .bind(f(2)).bind(&tenant).bind(format!("ARM40{n:03}"))
        .execute(owner).await.expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Arm','equity_share',500)",
    )
    .bind(f(3))
    .bind(&tenant)
    .bind(f(2))
    .execute(owner)
    .await
    .expect("asset");
    // Bound but unread: the settlement's asset must EXIST for the runner's join
    // to find it, and the id itself is not needed by these arms.
    let _chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,500,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .bind(format!("ZZARM{n:05}"))
    .bind(5500_i64 + i64::from(n))
    .fetch_one(owner)
    .await
    .expect("chain asset");

    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements (tenant_id,origin,settlement_ref,domain_state,rejected_at)
         values ($1::uuid,'external',decode(repeat($2,32),'hex'),'rejected',now()) returning id",
    )
    .bind(&tenant)
    .bind(format!("{:02x}", 0x60 + n))
    .fetch_one(owner)
    .await
    .expect("settlement");

    for (leg_id, sender_hex) in legs {
        sqlx::query(
            "insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                  amount, sender_status, receiver_status, mediator_status)
             values ($1::uuid,$2,$3,decode(repeat($4,32),'hex'),decode(repeat('ee',32),'hex'),
                     100,'affirmed','pending','rejected')",
        )
        .bind(&tenant)
        .bind(settlement)
        .bind(leg_id)
        .bind(sender_hex)
        .execute(owner)
        .await
        .expect("leg");
    }
    (tenant.parse().unwrap(), settlement)
}

async fn enqueue_revert(
    owner: &sqlx::PgPool,
    tenant: uuid::Uuid,
    settlement: uuid::Uuid,
) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state)
         values ($1,'revert',$2::text,'queued') returning id",
    )
    .bind(tenant)
    .bind(settlement.to_string())
    .fetch_one(owner)
    .await
    .expect("revert job")
}

/// A SENDER IN NEITHER CUSTODY TABLE IS GENUINELY NOT OURS — and only then is
/// the obligation discharged.
#[tokio::test]
async fn a_settlement_with_no_leg_of_ours_is_done() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement) = seed_rejected(&owner, 1, &[(0, "a1"), (1, "a2")]).await;
    let job = enqueue_revert(&owner, tenant, settlement).await;

    drain(&chain_url, job).await;

    let (state, _) = job_row(&owner, job).await;
    assert_eq!(
        state, "done",
        "no leg is sent by a key we hold, so their reverts are their own"
    );
}

/// LIMB 1 — OUR LEG IS NOT THE FIRST, and the arm must still find it.
///
/// A multi-leg settlement with a stranger on leg 0 and a key we custody on
/// leg 1. Reading only the first leg concluded "not ours" and reported Done
/// while our own leg stayed encumbered. Here the custodied key is an INVESTOR
/// account, so the arm must reach limb 2's unbuilt-path halt — proving it
/// examined past leg 0 to get there.
#[tokio::test]
async fn our_leg_is_found_even_when_it_is_not_the_first() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement) = seed_rejected(&owner, 2, &[(0, "b1"), (1, "b2")]).await;

    // Leg 1's sender is an investor account we custody. Leg 0's is a stranger.
    let f = |slot: u8| format!("6b005500-{:04}-4000-8000-{slot:012}", 2);
    sqlx::query("insert into users (id,email) values ($1::uuid,$2)")
        .bind(f(6))
        .bind("arm-40-2@fiamora.test")
        .execute(&owner)
        .await
        .expect("user");
    sqlx::query(
        "insert into marketplaces (id,tenant_id,name,slug) values ($1::uuid,$2::uuid,'V',$3)",
    )
    .bind(f(7))
    .bind(tenant.to_string())
    .bind("arm-venue-2")
    .execute(&owner)
    .await
    .expect("venue");
    sqlx::query(
        "insert into invitations (id,tenant_id,marketplace_id,email,token_hash,expires_at,invited_by)
         values ($1::uuid,$2::uuid,$3::uuid,$4,$5, now() + interval '30 days', $6::uuid)")
        .bind(f(8)).bind(tenant.to_string()).bind(f(7))
        .bind("arm-40-2@fiamora.test").bind("arm-hash-2").bind(f(6))
        .execute(&owner).await.expect("invitation");
    sqlx::query(
        "insert into participations (id,tenant_id,marketplace_id,user_id,invitation_id)
         values ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid)",
    )
    .bind(f(4))
    .bind(tenant.to_string())
    .bind(f(7))
    .bind(f(6))
    .bind(f(8))
    .execute(&owner)
    .await
    .expect("participation");
    sqlx::query(
        "insert into chain_investor_accounts
             (tenant_id, participation_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid,$2::uuid,decode(repeat('b2',32),'hex'),decode(repeat('b2',32),'hex'),$3)")
        .bind(tenant.to_string()).bind(f(4)).bind(format!("investor/{}", f(4)))
        .execute(&owner).await.expect("investor account");

    let job = enqueue_revert(&owner, tenant, settlement).await;
    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "failed",
        "a leg we custody through an unbuilt path must HALT, never report done"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains("RECOGNISED BUT NOT BUILT"),
        "and it must name its own condition: {why}"
    );
    assert!(
        why.contains("chain_investor_accounts"),
        "naming the table it found the key in: {why}"
    );
    assert!(
        why.contains("leg 1"),
        "and the leg — which is only reachable by examining past leg 0: {why}"
    );
}
