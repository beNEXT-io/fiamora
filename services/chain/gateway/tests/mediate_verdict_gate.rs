//! THE VERDICT GATE — ruling 25, C34.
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
        // These tests connect through `urls()`, not through the config — this
        // field exists so a `Config` is never half-built (ruling 35) and is
        // deliberately not a URL anything here dials.
        database_url: "postgres://unused-by-these-tests".into(),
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
    // `chain_asset_seats` BEFORE `chain_assets` — a seat holds an FK to its
    // asset, so the sweep passed on a clean database and failed on the second
    // run once a test planted one. A fixture that only tidies what today's
    // tests happen to write is a fixture that breaks the next one.
    for t in [
        "chain_jobs",
        "chain_settlements",
        "verdicts",
        "chain_asset_seats",
        "chain_assets",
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

    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Gate Co',$2)")
        .bind(&tenant)
        .bind(format!("gate-25-{n}"))
        .execute(owner)
        .await
        .expect("tenant");

    // THE SETTLEMENT NAMES ITS ASSET (ruling 30), so the asset must exist
    // before it. Two of them, decoy first — this fixture does not itself pick
    // among a tenant's possessions, but keeping every settlement fixture
    // polycultural means a future query that starts to pick reddens on arrival
    // rather than after a founder finds it in production.
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Gate Ltd','company','GB',$3)")
        .bind(f(2)).bind(&tenant).bind(format!("GATE25{n:03}"))
        .execute(owner).await.expect("entity");
    for (slot, name) in [(4u8, "Decoy"), (3u8, "Gate")] {
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,$4,'equity_share',500)",
        )
        .bind(f(slot))
        .bind(&tenant)
        .bind(f(2))
        .bind(name)
        .execute(owner)
        .await
        .expect("asset");
    }
    let decoy_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,500,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(4))
    .bind(format!("ZZGDEC{n:05}"))
    .bind(5700_i64 + i64::from(n))
    .fetch_one(owner)
    .await
    .expect("decoy chain asset");
    let _ = decoy_asset;
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,500,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(3))
    .bind(format!("ZZGATE{n:05}"))
    .bind(5600_i64 + i64::from(n))
    .fetch_one(owner)
    .await
    .expect("chain asset");

    let settlement: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_settlements
             (tenant_id, origin, settlement_ref, domain_state, chain_asset_id)
         values ($1::uuid,'external',decode(repeat($2,32),'hex'),'pending',$3) returning id",
    )
    .bind(&tenant)
    .bind(format!("{:02x}", 0x50 + n))
    .bind(chain_asset)
    .fetch_one(owner)
    .await
    .expect("settlement");

    // The verdict, when the test wants one. `verdicts_unjudged_has_no_ruleset`
    // (renamed by ruling 31) requires a ruleset-judged action to carry a
    // version, and `INVEST` is one — the action here is a fixture choice, not a
    // claim that a settlement is judged as an investment.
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
    // That is also what keeps this test network-free (C54): it stops before the
    // node is ever dialled, while still proving the gate ran and linked.
    let (state, why) = job_row(&owner, job).await;
    assert_eq!(state, "queued", "the gate passed; the work is not finished");
    assert!(
        why.unwrap_or_default()
            .contains("no recorded mediator seat"),
        "and it must wait for a NAMED precondition, not fail vaguely"
    );
}

/// P17 — THE APPROVE SIDE, AGAINST AN ALLOWED `SETTLE` VERDICT.
///
/// # The runner needed no change, and that is worth recording
///
/// The plan gave commit 8 to "build the approve-side mediate". It was already
/// built: `accept` is DERIVED from the linked outcome (ruling 26), so the same
/// runner that signs a rejection signs an approval, and `an_outcome_that_the_
/// verdict_did_not_give_fails_the_job` already proves the FK refuses a job that
/// claims one when the verdict said the other. What was missing was a test that
/// the APPROVE half is reachable with the letter PR 9 introduces.
///
/// # Why `SETTLE` rather than `INVEST`
///
/// The settlement-time verdict is a second run of the rules engine (C35), and
/// its action is `SETTLE` — not `INVEST`, which is the order-time letter, and
/// not a `GRANT_`, which is the unjudged family 0043 keeps ruleset-free. The
/// runner is action-agnostic by design: it reads `allowed` and nothing else. So
/// this proves the letter PR 9 writes passes the gate the sidecar enforces,
/// while `verdicts` needs no new CHECK — 0043's biconditionals already bind a
/// non-GRANT, non-REFUSE action to a ruleset version and a subject.
#[tokio::test]
async fn an_allowed_settle_verdict_passes_the_gate_and_links_as_approved() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement, _) = seed(&owner, 11, true).await;

    let user: uuid::Uuid =
        sqlx::query_scalar("select subject_id from verdicts where tenant_id = $1 limit 1")
            .bind(tenant)
            .fetch_one(&owner)
            .await
            .expect("the seeded subject");
    let settle: uuid::Uuid = sqlx::query_scalar(
        "insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                               ruleset_version, context)
         values ($1,$2,'SETTLE',true,'[]'::jsonb,'gate.1','{}'::jsonb) returning id",
    )
    .bind(tenant)
    .bind(user)
    .fetch_one(&owner)
    .await
    .expect("an allowed SETTLE verdict");

    let job = enqueue_mediate(&owner, &tenant.to_string(), settlement, settle, "approved").await;
    drain(&chain_url, job).await;

    let linked: (Option<uuid::Uuid>, Option<bool>) =
        sqlx::query_as("select verdict_id, verdict_allowed from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert_eq!(
        linked,
        (Some(settle), Some(true)),
        "an allowed SETTLE must link as approved — `accept` is derived from this pair, so \
         this IS the proof the mediator would sign accept=true"
    );
}

/// P7 — THE MEDIATOR NEEDS NO RECORDED LEGS, AND RULING 36 MUST NOT CHANGE THAT.
///
/// The mediate runner reads the leg's ciphertext from the CHAIN, never from our
/// tables: it is what the mediator's own encryption slice is carved out of, and
/// a local copy could be stale in a way the proof would not survive. So a
/// settlement we have never ingested is still refusable — which is the whole
/// reason the refusal arc works against a stranger.
///
/// Asserted rather than assumed because ruling 36 gave the ingest three new
/// terminal states, and the tempting next step is to make mediation wait for
/// one. R25/R29 say it must not, and this is what would notice.
#[tokio::test]
async fn the_mediator_needs_no_recorded_legs() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (_, settlement, job) = seed(&owner, 12, true).await;

    // THE FIXTURE'S OWN EMPTINESS, ASSERTED. Without this the test passes for
    // whatever reason the fixture happens to have, and would go on passing if
    // someone started planting legs in `seed`.
    let legs: i64 =
        sqlx::query_scalar("select count(*) from chain_settlement_legs where settlement_id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("count the legs");
    assert_eq!(legs, 0, "this settlement has never been ingested");

    drain(&chain_url, job).await;

    let linked: Option<uuid::Uuid> =
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    assert!(
        linked.is_some(),
        "the gate must pass with no leg recorded — mediation reads the chain, not our tables"
    );
    let (state, why) = job_row(&owner, job).await;
    assert_eq!(state, "queued");
    let why = why.unwrap_or_default();
    assert!(
        why.contains("no recorded mediator seat"),
        "and it must wait on the SEAT, never on the legs; got {why:?}"
    );
    assert!(
        !why.contains("leg"),
        "a leg-shaped precondition here would be R25/R29 quietly reversed; got {why:?}"
    );
}

/// RULING 31 END TO END — THE RUNNER ACCEPTS A REFUSAL SHAPED AS RULED.
///
/// `REFUSE_SETTLEMENT` carries NO SUBJECT and NO RULESET VERSION, which is a
/// row shape that could not exist before 0043. The widened FK
/// `(tenant_id, verdict_id, verdict_allowed)` is what the runner leans on, and
/// it says nothing about `subject_id` — but "says nothing" is a claim, and an
/// unexercised claim about a foreign key is exactly the kind that turns out to
/// be false at the worst moment.
///
/// So this drives the whole seam the platform's refusal opens: a null-subject,
/// null-version, `allowed = false` verdict, a mediate job naming `rejected`,
/// and the gate that must link them. `accept` is DERIVED from the linked
/// outcome, never carried as a bare boolean — so proving `verdict_allowed`
/// lands as `false` is proving the mediator would sign a REJECTION.
#[tokio::test]
async fn a_settlement_refusal_passes_the_gate_and_links_as_rejected() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement, _) = seed(&owner, 9, false).await;

    // THE ROW AS RULING 31 SHAPES IT — no defendant, no rulebook, never yes.
    // Written here rather than through the seam because this test is about
    // what the RUNNER does with such a row; `settlement-refusal.test.ts` is
    // what proves the platform authors it this way.
    let verdict: uuid::Uuid = sqlx::query_scalar(
        "insert into verdicts (tenant_id, subject_id, action, allowed, reasons,
                               ruleset_version, context, reference)
         values ($1::uuid, null, 'REFUSE_SETTLEMENT', false,
                 '[\"UNKNOWN_COUNTERPARTY\"]'::jsonb, null, '{}'::jsonb, $2)
         returning id",
    )
    .bind(tenant)
    .bind(format!("settlement.refused:{settlement}"))
    .fetch_one(&owner)
    .await
    .expect("the settlement refusal");

    let job = enqueue_mediate(&owner, &tenant.to_string(), settlement, verdict, "rejected").await;
    drain(&chain_url, job).await;

    let (linked_id, allowed): (Option<uuid::Uuid>, Option<bool>) =
        sqlx::query_as("select verdict_id, verdict_allowed from chain_settlements where id = $1")
            .bind(settlement)
            .fetch_one(&owner)
            .await
            .expect("read back");
    let linked_id = linked_id.expect("the refusal must be linked before anything is signed");
    let allowed = allowed.expect("the pair is inseparable — CHECK chain_settlements_verdict_pair");
    assert_eq!(linked_id, verdict, "and linked to THIS verdict");
    assert!(
        !allowed,
        "the mediator's authority here is to REJECT — a true here would sign an affirmation"
    );

    // Then it waits, on the same named precondition as the green arm: this
    // fixture records no mediator seat for the settlement's own asset. That is
    // what keeps this test network-free while still proving the gate ran.
    let (state, why) = job_row(&owner, job).await;
    assert_eq!(
        state, "queued",
        "the gate passed; the signature has not happened"
    );
    assert!(
        why.unwrap_or_default()
            .contains("no recorded mediator seat"),
        "and it waits for a NAMED precondition rather than failing vaguely"
    );
}

/// RULING 30 §3 — THE MEDIATOR SEAT IS READ ON THE SETTLEMENT'S OWN ASSET.
///
/// This read joined `chain_asset_seats` on TENANT alone, so it returned the
/// lowest mediator seat of ANY asset the tenant held. Its own comment always
/// said "the seat index we occupy on ITS asset"; the predicate said otherwise.
/// `seat_index` becomes `key_index` in the mediator affirmation, selecting
/// which encryption slice the proof is built against.
///
/// The pin exploits the defer branch, so it needs no node. A mediator seat is
/// planted on the DECOY asset only. Reading the right asset finds no seat and
/// WAITS; reading the tenant's first asset borrows the decoy's seat and sails
/// on to build a proof under an index that belongs to another asset.
///
/// This is deliberately distinct from the green arm above, which reaches the
/// same defer with NO seats anywhere. A tenant-join passes that one and fails
/// this one — which is the whole point of planting a second possession.
#[tokio::test]
async fn the_mediator_seat_is_not_borrowed_from_a_sibling_asset() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement, job) = seed(&owner, 8, true).await;

    let decoy: uuid::Uuid = sqlx::query_scalar("select id from chain_assets where code = $1")
        .bind(format!("ZZGDEC{:05}", 8))
        .fetch_one(&owner)
        .await
        .expect("the decoy asset");
    sqlx::query(
        "insert into chain_asset_seats
             (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
              is_mediator, is_auditor, observed_at)
         values ($1,$2,0,decode(repeat('5a',32),'hex'),decode(repeat('5a',32),'hex'),
                 true,true,now())",
    )
    .bind(tenant)
    .bind(decoy)
    .execute(&owner)
    .await
    .expect("a mediator seat on the DECOY asset only");

    // The plant is only decisive while a tenant-join would in fact find it.
    let borrowed: Option<i16> = sqlx::query_scalar(
        "select seats.seat_index from chain_settlements cs
           join chain_asset_seats seats on seats.tenant_id = cs.tenant_id
          where cs.id = $1 and seats.is_mediator
          order by seats.seat_index limit 1",
    )
    .bind(settlement)
    .fetch_optional(&owner)
    .await
    .expect("what the old guessing join would pick");
    assert_eq!(
        borrowed,
        Some(0),
        "a tenant-join must be able to reach the decoy's seat, or this pins nothing"
    );

    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    let why = why.unwrap_or_default();
    assert_eq!(state, "queued", "the gate passed; the seat has not arrived");
    assert!(
        why.contains("no recorded mediator seat"),
        "it must wait on ITS OWN asset's seat, never borrow a sibling's. got: {why}"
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
        why.contains("C34"),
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
    // A DECOY AHEAD OF THE REAL ASSET — ruling 30 §4. The revert header used to
    // reach its asset by joining on TENANT alone with `limit 1`, so this second
    // possession is what makes a return to that join fail rather than pass.
    // Inserted first so an unordered scan reaches it before the real one.
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Arm Decoy','equity_share',500)",
    )
    .bind(f(4))
    .bind(&tenant)
    .bind(f(2))
    .execute(owner)
    .await
    .expect("decoy asset");
    let _decoy_chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,500,'complete',$4) returning id",
    )
    .bind(&tenant)
    .bind(f(4))
    .bind(format!("ZZADEC{n:05}"))
    .bind(5800_i64 + i64::from(n))
    .fetch_one(owner)
    .await
    .expect("decoy chain asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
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
        "insert into chain_settlements
             (tenant_id,origin,settlement_ref,domain_state,rejected_at,chain_asset_id)
         values ($1::uuid,'external',decode(repeat($2,32),'hex'),'rejected',now(),$3) returning id",
    )
    .bind(&tenant)
    .bind(format!("{:02x}", 0x60 + n))
    .bind(chain_asset)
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

/// A revert job, NAMING ITS SIDE — ruling 47.
///
/// The domain_ref was a bare settlement uuid, and the runner reverted the
/// sender by assumption. It names the side now, because a revert discharges one
/// side of one settlement and a bare reference cannot say which. These three
/// tests are all about the SENDER's arc, so they say so.
async fn enqueue_revert(
    owner: &sqlx::PgPool,
    tenant: uuid::Uuid,
    settlement: uuid::Uuid,
) -> uuid::Uuid {
    sqlx::query_scalar(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
         values ($1,'revert',$2::text,'queued',$3) returning id",
    )
    .bind(tenant)
    .bind(format!("{settlement}:sender"))
    .bind(settlement)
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
/// RULING 30 §4 — THE REVERT HEADER READS THE SETTLEMENT'S OWN ASSET.
///
/// The header used to reach the asset by `join chain_assets ca on
/// ca.tenant_id = cs.tenant_id ... limit 1`, taking `on_chain_asset_id` from an
/// arbitrary row and building a revert proof against it.
///
/// The pin is built so the two answers DIFFER OBSERVABLY without a node. The
/// settlement's real asset is stripped of its on-chain id — a burst that never
/// finished — while the decoy keeps one. Reading the right asset therefore
/// stops on a named refusal; reading the tenant's first asset sails past it
/// into the prover with a borrowed id. The refusal IS the assertion.
#[tokio::test]
async fn the_revert_header_refuses_on_its_own_asset_not_the_tenants_first() {
    let Some((chain_url, owner_url)) = urls() else {
        eprintln!("SKIPPED: database URLs not set");
        return;
    };
    let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
    let (tenant, settlement) = seed_rejected(&owner, 7, &[(0, "b1")]).await;

    // Strip the REAL asset's on-chain id; the decoy keeps its 5800-series one.
    sqlx::query(
        "update chain_assets set on_chain_asset_id = null, burst_state = 'pending'
          where id = (select chain_asset_id from chain_settlements where id = $1)",
    )
    .bind(settlement)
    .execute(&owner)
    .await
    .expect("strip the real asset's on-chain id");

    // THE PLANT IS DECISIVE BECAUSE A WRONG ANSWER IS AVAILABLE, not because of
    // which row comes back first.
    //
    // This asserted that the tenant-join's `limit 1` with no ORDER BY returns
    // the DECOY, on the strength of insertion order. Physical order is not
    // insertion order: free space reclaimed from any other test's deleted rows
    // moves a tuple earlier, and the assertion then turns on something nothing
    // in this file controls. MEASURED: five consecutive runs of this file gave
    // FAIL, ok, FAIL, FAIL, FAIL with no change in between, always
    // `left: None, right: Some(5807)` — `None` being the REAL asset, whose
    // on-chain id was just stripped, arriving first.
    //
    // This is the second site of one species; the first was
    // `interpret::tests::a_claim_attributes_its_delta_to_the_right_asset`,
    // fixed in checkpoint A. Rule 9 counts the third as the one that gets
    // missed, so the shape is worth naming: DO NOT ASSERT WHICH ROW AN
    // UNORDERED PICK RETURNS. Assert that a wrong answer is reachable.
    let candidates: i64 = sqlx::query_scalar(
        "select count(*) from chain_settlements cs
           join chain_assets ca on ca.tenant_id = cs.tenant_id
          where cs.id = $1 and ca.on_chain_asset_id is not null",
    )
    .bind(settlement)
    .fetch_one(&owner)
    .await
    .expect("how many wrong answers the old guessing join had available");
    assert_eq!(
        candidates, 1,
        "the decoy must be present and burst, and the real asset stripped — otherwise a          guessing join has no wrong answer to give and this pins nothing"
    );

    let job = enqueue_revert(&owner, tenant, settlement).await;
    drain(&chain_url, job).await;

    let (state, why) = job_row(&owner, job).await;
    let why = why.unwrap_or_default();
    assert_eq!(
        state, "failed",
        "a revert with no on-chain id cannot proceed"
    );
    assert!(
        why.contains("no on-chain id"),
        "it must stop on ITS OWN asset's missing id, not borrow the decoy's. got: {why}"
    );
}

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
