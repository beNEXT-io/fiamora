//! R-10 — THE INTERPRETER RAISES THE MEDIATOR'S JOB (chain chore 1, decoy (a)).
//!
//! A clean platform settlement used to stop with both parties affirmed and no
//! mediator affirmation: `judgeSettlement` recorded a verdict and nothing raised
//! `mediate`, so the only path to `settled` was a hand-run script. The fix is
//! the gateway's: the settlement is born carrying the order-time verdict, and
//! the interpreter, applying the leg-status event that leaves a platform leg
//! with BOTH parties affirmed, raises `mediate` keyed `<settlementId>:<verdictId>`
//! with the params the runner reads — once, however often the block replays.
//!
//! The negatives are the ratchet and the boundary: no verdict, a refusing
//! verdict, or a stranger's settlement raises nothing. And a receiver-first
//! history raises it too, at the sender's affirmation — whichever affirmation
//! completes the pair (commit 9, the review's catch: no test held that half).
//!
//! # Why a file of its own
//!
//! `interpret.rs`'s own fixture has used all thirty-two of its lanes, and its
//! assert stops a thirty-third: lane 33's issuer key byte `0xa0 + 33` is
//! `tests/settle_preconditions.rs`'s lane 1 (rule 27). This file plants its own
//! world in its own namespace instead of widening that shared one, and drives
//! the same public `interpret_block` the gateway runs.
//!
//! THIS FILE'S NAMESPACE (rule 27): ids `3ed1a7e0-{lane:04}-4000-8000-{slot:012}`;
//! account keys and settlement references begin with the bytes `3e d1 a7 e0`
//! and the lane, then a role byte — never a repeated single byte, which is how
//! every other file's keys are made, so none of them can collide with these;
//! chain codes `ZZMRAISE{lane:02}`; no on-chain id at all. Swept before and
//! after each test, by tenant, with `verdicts` and the users by id. Lanes 1–11,
//! the ceiling: 1–5 the raise and its negatives, 6–9 chain chore 4's yields
//! and the lock, 10–11 the runner's yield (its review).
//!
//! # Chain chore 4 — the interpreter yields to a person's hand
//!
//! A cleared case is the engine's to affirm unless a person takes it, and a
//! laid hand is final (rulings 9.2, 9.3): a hold, lapsed or not, or a decision
//! on the settlement, and the second affirmation raises no `mediate`. And the
//! desk's act and the raise take the settlement's advisory lock (ruling 9.5),
//! so a hand laid in a transaction the interpreter has to wait for is a hand it
//! sees.

use std::time::Duration;

use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::interpret::interpret_block;
use uuid::Uuid;

/// R51 — one text for every binary; see tests/common/gate.rs.
#[path = "common/gate.rs"]
mod gate;

fn id(lane: u8, slot: u8) -> String {
    format!("3ed1a7e0-{lane:04}-4000-8000-{slot:012}")
}

/// Thirty-two bytes: the namespace's four, the lane, a role byte, and zeros.
fn bytes(lane: u8, role: u8) -> Vec<u8> {
    let mut b = vec![0u8; 32];
    b[..4].copy_from_slice(&[0x3e, 0xd1, 0xa7, 0xe0]);
    b[4] = lane;
    b[5] = role;
    b
}

async fn sweep(owner: &sqlx::PgPool, lane: u8) {
    assert!(
        (1..=11).contains(&lane),
        "this file's lanes are 1–11 (rule 27)"
    );
    let tenant = id(lane, 1);
    for t in [
        // A HAND NAMES THE SETTLEMENT, THE SEAT AND THE VERDICT (chain chore 4).
        "chain_mediation_hands",
        "chain_jobs",
        "chain_holdings_events",
        "chain_evidence",
        "chain_settlement_legs",
        "chain_settlements",
        "chain_issuer_accounts",
        "chain_investor_accounts",
        "orders",
        "verdicts",
        "offerings",
        "participations",
        "invitations",
        "marketplaces",
        "chain_assets",
        // The mediator's seat names its asset.
        "seats",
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
        .bind(format!("3ed1a7e0-{lane:04}-%"))
        .execute(owner)
        .await
        .expect("sweep users");
}

/// One settlement, its leg pending on all three sides, in its own lane — and,
/// since chain chore 4, the lane's user holding a mediator seat on the asset,
/// so a test can lay a hand as the desk's act lays one.
struct World {
    owner: sqlx::PgPool,
    db: ChainDb,
    lane: u8,
    settlement: Uuid,
    verdict: Option<Uuid>,
    reference: Vec<u8>,
    block: i64,
}

/// The hand a test lays (chain chore 4) — the row the desk's act writes.
enum Laid {
    /// A hold until `now()` plus this many minutes; negative, a lapsed one.
    Hold { minutes: i32 },
    /// A decision, naming the verdict the person recorded.
    Decision { verdict: Uuid },
}

/// Plants a settlement of `origin` in lane `lane`, carrying a linked verdict
/// whose letter is `verdict` (`None`: no verdict, as a row born before this
/// chore). A platform settlement gets the order the origin/order biconditional
/// wants.
async fn world(lane: u8, origin: &str, verdict: Option<bool>) -> Option<World> {
    let urls = gate::database_urls()?;
    let owner = sqlx::PgPool::connect(&urls.owner)
        .await
        .expect("owner pool");
    let db = ChainDb::connect(&urls.chain).await.expect("chain pool");
    sweep(&owner, lane).await;

    let tenant = id(lane, 1);
    sqlx::query("insert into tenants (id, name, slug) values ($1::uuid, 'Mediate Raise Co', $2)")
        .bind(&tenant)
        .bind(format!("mediate-raise-{lane}"))
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
         values ($1::uuid, $2::uuid, 'Mediate Raise Ltd', 'company', 'GB', $3)",
    )
    .bind(id(lane, 2))
    .bind(&tenant)
    .bind(format!("MRAISE{lane:02}"))
    .execute(&owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
         values ($1::uuid, $2::uuid, $3::uuid, 'Mediate Raise', 'equity_share', 1000)",
    )
    .bind(id(lane, 3))
    .bind(&tenant)
    .bind(id(lane, 2))
    .execute(&owner)
    .await
    .expect("asset");
    // NO ON-CHAIN ID: the interpreter needs none, and a watcher can read none.
    let chain_asset: Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state)
         values ($1::uuid, $2::uuid, $3, 1000, 'complete') returning id",
    )
    .bind(&tenant)
    .bind(id(lane, 3))
    .bind(format!("ZZMRAISE{lane:02}"))
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    // THE SENDER IS OURS: our issuer's account holds the leg's sender key.
    sqlx::query(
        "insert into chain_issuer_accounts
             (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
         values ($1::uuid, $2::uuid, $3, $3, $4)",
    )
    .bind(&tenant)
    .bind(id(lane, 2))
    .bind(bytes(lane, 0xa1))
    .bind(format!("issuer/mediate-raise-{lane}"))
    .execute(&owner)
    .await
    .expect("our issuer account");

    // A USER, for the order's participation and the verdict's subject.
    let user = id(lane, 6);
    sqlx::query("insert into users (id, email) values ($1::uuid, $2)")
        .bind(&user)
        .bind(format!("mediate-raise-{lane}@fiamora.test"))
        .execute(&owner)
        .await
        .expect("user");
    // HER MEDIATOR SEAT ON THE ASSET — what a hand's seat key names (chain chore 4).
    sqlx::query(
        "insert into seats (id, tenant_id, asset_id, user_id, role, granted_by)
         values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'mediator', $4::uuid)",
    )
    .bind(id(lane, 12))
    .bind(&tenant)
    .bind(id(lane, 3))
    .bind(&user)
    .execute(&owner)
    .await
    .expect("the mediator's seat");

    let verdict_id = match verdict {
        None => None,
        Some(allowed) => {
            let v: Uuid = sqlx::query_scalar(
                "insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
                 values ($1::uuid, $2::uuid, 'INVEST', $3, '[]'::jsonb, 'mraise.1', '{}'::jsonb, $4) returning id",
            )
            .bind(&tenant)
            .bind(&user)
            .bind(allowed)
            .bind(format!("mediate-raise:{lane}"))
            .fetch_one(&owner)
            .await
            .expect("verdict");
            Some(v)
        }
    };

    let order: Option<Uuid> = if origin == "platform" {
        let market = id(lane, 7);
        sqlx::query("insert into marketplaces (id, tenant_id, name, slug) values ($1::uuid, $2::uuid, 'V', $3)")
            .bind(&market)
            .bind(&tenant)
            .bind(format!("venue-mraise-{lane}"))
            .execute(&owner)
            .await
            .expect("marketplace");
        sqlx::query(
            "insert into invitations (id, tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
             values ($1::uuid, $2::uuid, $3::uuid, $4, $5, now() + interval '30 days', $6::uuid)",
        )
        .bind(id(lane, 8))
        .bind(&tenant)
        .bind(&market)
        .bind(format!("mediate-raise-{lane}@fiamora.test"))
        .bind(format!("hash-mraise-{lane}"))
        .bind(&user)
        .execute(&owner)
        .await
        .expect("invitation");
        sqlx::query(
            "insert into participations (id, tenant_id, marketplace_id, user_id, invitation_id)
             values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid)",
        )
        .bind(id(lane, 9))
        .bind(&tenant)
        .bind(&market)
        .bind(&user)
        .bind(id(lane, 8))
        .execute(&owner)
        .await
        .expect("participation");
        sqlx::query(
            "insert into offerings (id, tenant_id, marketplace_id, asset_id, name, status,
                                    tokens_offered, price_per_token_minor, currency, ruleset_version)
             values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'MRaise Offering', 'live', 100, 1000, 'GBP', 'mraise.1')",
        )
        .bind(id(lane, 10))
        .bind(&tenant)
        .bind(&market)
        .bind(id(lane, 3))
        .execute(&owner)
        .await
        .expect("offering");
        // `submitted`: an accepted order must carry a verdict and a decision
        // time, and what this world needs is only that the settlement HAS an
        // order — the verdict the raise reads is the one on the settlement.
        sqlx::query(
            "insert into orders (id, tenant_id, participation_id, offering_id, status, tokens,
                                 price_per_token_minor, currency, client_ref)
             values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'submitted', 100, 1000, 'GBP', $5)",
        )
        .bind(id(lane, 11))
        .bind(&tenant)
        .bind(id(lane, 9))
        .bind(id(lane, 10))
        .bind(format!("mraise-{lane}"))
        .execute(&owner)
        .await
        .expect("order");
        Some(id(lane, 11).parse().expect("uuid"))
    } else {
        None
    };

    let reference = bytes(lane, 0xc0);
    let settlement: Uuid = sqlx::query_scalar(
        "insert into chain_settlements
             (tenant_id, origin, order_id, settlement_ref, domain_state, chain_asset_id, verdict_id, verdict_allowed)
         values ($1::uuid, $2, $3, $4, 'pending', $5, $6, $7) returning id",
    )
    .bind(&tenant)
    .bind(origin)
    .bind(order)
    .bind(&reference)
    .bind(chain_asset)
    .bind(verdict_id)
    .bind(verdict)
    .fetch_one(&owner)
    .await
    .expect("settlement");
    sqlx::query(
        "insert into chain_settlement_legs
             (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
              amount, sender_status, receiver_status, mediator_status)
         values ($1::uuid, $2, 0, $3, $4, 100, 'pending', 'pending', 'pending')",
    )
    .bind(&tenant)
    .bind(settlement)
    .bind(bytes(lane, 0xa1))
    .bind(bytes(lane, 0xb1))
    .execute(&owner)
    .await
    .expect("leg");

    // A block range above everything harvested, in this lane. `chain_events`
    // is append-only with no DELETE for anyone, so the range is fresh each run.
    let block: i64 = sqlx::query_scalar(
        "select coalesce(max(block_number), 0) + 1000 + $1 * 300 from chain_events",
    )
    .bind(i64::from(lane))
    .fetch_one(&owner)
    .await
    .expect("a free block");

    Some(World {
        owner,
        db,
        lane,
        settlement,
        verdict: verdict_id,
        reference,
        block,
    })
}

impl World {
    /// A harvested leg event of this settlement, at `index` in the world's block.
    async fn harvest(&self, index: i32, kind: &str, payload: Vec<u8>) {
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1, $2, $3, $4, 0, $5) on conflict do nothing",
        )
        .bind(self.block)
        .bind(index)
        .bind(kind)
        .bind(&self.reference)
        .bind(payload)
        .execute(&self.owner)
        .await
        .expect("harvest an event");
    }

    async fn interpret(&self) {
        interpret_block(&self.db, None, self.block)
            .await
            .expect("interpret");
    }

    /// Both parties' affirmations, harvested and interpreted — the sender's,
    /// then the receiver's, as the chain emits them.
    async fn both_affirm(&self) {
        self.harvest(0, "ConfidentialAssets.SenderAffirmed", vec![70, 8])
            .await;
        self.harvest(1, "ConfidentialAssets.ReceiverAffirmed", vec![70, 9])
            .await;
        self.interpret().await;
    }

    /// The `mediate` jobs of this settlement: reference, params, settlement.
    async fn mediates(&self) -> Vec<(String, Option<serde_json::Value>, Option<Uuid>)> {
        sqlx::query_as(
            "select domain_ref, params, settlement_id from chain_jobs
              where kind = 'mediate' and tenant_id = $1::uuid order by domain_ref",
        )
        .bind(id(self.lane, 1))
        .fetch_all(&self.owner)
        .await
        .expect("the mediate jobs")
    }

    /// A person's decision's verdict on this settlement — what a decision's hand
    /// names (chain chore 4). Its own row, beside the birth verdict.
    async fn person_verdict(&self) -> Uuid {
        sqlx::query_scalar(
            "insert into verdicts (tenant_id, subject_id, action, allowed, reasons, ruleset_version, context, reference)
             values ($1::uuid, $2::uuid, 'DECIDE_SETTLEMENT', true, '[]'::jsonb, 'mraise.1', '{}'::jsonb, $3) returning id",
        )
        .bind(id(self.lane, 1))
        .bind(id(self.lane, 6))
        .bind(format!("mediate-raise:{}:decided", self.lane))
        .fetch_one(&self.owner)
        .await
        .expect("a person's verdict")
    }

    /// Lays a hand on this settlement under the lane's mediator seat, on the
    /// connection given — the pool's, or a transaction's that holds the lock.
    async fn lay_hand(&self, on: &mut sqlx::PgConnection, laid: Laid) {
        let insert = match laid {
            // A LAPSED HOLD WAS LAID BEFORE IT LAPSED: an hour and a minute ago, for an hour.
            Laid::Hold { minutes } => sqlx::query(
                "insert into chain_mediation_hands (tenant_id, settlement_id, kind, until, seat_id, user_id, laid_at)
                 values ($1::uuid, $2, 'hold', now() + make_interval(mins => $3), $4::uuid, $5::uuid,
                         now() + make_interval(mins => least($3, 0) - 1))",
            )
            .bind(id(self.lane, 1))
            .bind(self.settlement)
            .bind(minutes),
            Laid::Decision { verdict } => sqlx::query(
                "insert into chain_mediation_hands (tenant_id, settlement_id, kind, verdict_id, seat_id, user_id)
                 values ($1::uuid, $2, 'decision', $3, $4::uuid, $5::uuid)",
            )
            .bind(id(self.lane, 1))
            .bind(self.settlement)
            .bind(verdict),
        };
        insert
            .bind(id(self.lane, 12))
            .bind(id(self.lane, 6))
            .execute(on)
            .await
            .expect("lay a hand");
    }

    /// THE DECOY (rule 16; chain chore 4's review): a SECOND settlement in this
    /// lane's tenant, a hold on it laid a day earlier than anything — so a read
    /// that took the tenant's earliest hand rather than this settlement's would
    /// reach it first and yield where it must raise.
    async fn decoy_hand_elsewhere(&self) {
        let chain_asset: Uuid =
            sqlx::query_scalar("select chain_asset_id from chain_settlements where id = $1")
                .bind(self.settlement)
                .fetch_one(&self.owner)
                .await
                .expect("the lane's chain asset");
        let elsewhere: Uuid = sqlx::query_scalar(
            "insert into chain_settlements
                 (tenant_id, origin, order_id, settlement_ref, domain_state, chain_asset_id)
             values ($1::uuid, 'external', null, $2, 'pending', $3) returning id",
        )
        .bind(id(self.lane, 1))
        .bind(bytes(self.lane, 0xc2))
        .bind(chain_asset)
        .fetch_one(&self.owner)
        .await
        .expect("the decoy settlement");
        sqlx::query(
            "insert into chain_mediation_hands (tenant_id, settlement_id, kind, until, seat_id, user_id, laid_at)
             values ($1::uuid, $2, 'hold', now() + interval '1 hour', $3::uuid, $4::uuid, now() - interval '1 day')",
        )
        .bind(id(self.lane, 1))
        .bind(elsewhere)
        .bind(id(self.lane, 12))
        .bind(id(self.lane, 6))
        .execute(&self.owner)
        .await
        .expect("the decoy's hand");
    }

    /// A `mediate` job on this settlement under `verdict`, queued — as the
    /// interpreter raises one, or as `requeue_due` returns a failed one.
    async fn mediate_job(&self, verdict: Uuid) -> Uuid {
        sqlx::query_scalar(
            "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id, params)
             values ($1::uuid, 'mediate', $2, 'queued', $3,
                     jsonb_build_object('verdictId', $4::text, 'outcome', 'approved'))
             returning id",
        )
        .bind(id(self.lane, 1))
        .bind(format!("{}:{verdict}", self.settlement))
        .bind(self.settlement)
        .bind(verdict.to_string())
        .fetch_one(&self.owner)
        .await
        .expect("a mediate job")
    }

    /// Claims and runs exactly `job` as the drain does — against a node that
    /// does not exist: a job that yields stops before any read, and one that
    /// runs defers on its missing mediator seat before dialling (C54).
    async fn drain(&self, job: Uuid) {
        fiamora_chain_gateway::chain::claim_and_run(
            &self.db,
            &dead_config(),
            &fiamora_chain_gateway::keys::EnvMasterSeed::new(
                "0000000000000000000000000000000000000000000000000000000000000000".into(),
            ),
            b"salt-mraise",
            Some(job),
        )
        .await
        .expect("the drain itself succeeds");
    }

    /// A job's state, whether a retry is scheduled, and its last error.
    async fn job_row(&self, job: Uuid) -> (String, bool, Option<String>) {
        sqlx::query_as(
            "select state, next_attempt_at is not null, last_error from chain_jobs where id = $1",
        )
        .bind(job)
        .fetch_one(&self.owner)
        .await
        .expect("the job")
    }

    /// The verdict the settlement carries.
    async fn linked(&self) -> Option<Uuid> {
        sqlx::query_scalar("select verdict_id from chain_settlements where id = $1")
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .expect("the settlement's verdict")
    }

    async fn done(self) {
        sweep(&self.owner, self.lane).await;
    }
}

/// Points nowhere: reaching a node at all would mean a job ran past its yield
/// or its deferral (mediate_verdict_gate.rs's shape).
fn dead_config() -> fiamora_chain_gateway::config::Config {
    fiamora_chain_gateway::config::Config {
        network: fiamora_chain_gateway::config::Network::PolymeshLocal,
        node_ws: "ws://127.0.0.1:1".into(),
        allow_single_master_seed: true,
        fail_lookup: None,
        database_url: "postgres://unused-by-these-tests".into(),
    }
}

/// THE SETTLEMENT'S LOCK, as the desk's act takes it (ruling 9.5): the first
/// statement of the act's transaction, held to its commit.
async fn lock_the_settlement(on: &mut sqlx::PgConnection, settlement: Uuid) {
    sqlx::query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))")
        .bind(settlement.to_string())
        .execute(on)
        .await
        .expect("take the settlement's lock");
}

/// THE RAISE: a platform settlement carrying an allowed verdict raises exactly
/// one `mediate` when the second affirmation lands — not before — keyed
/// `<settlementId>:<verdictId>` with the outcome the runner reads, and a replay
/// of the block raises nothing further.
#[tokio::test]
async fn a_platform_settlement_with_an_allowed_verdict_raises_one_mediate_once_both_parties_have_affirmed(
) {
    let Some(w) = world(1, "platform", Some(true)).await else {
        return;
    };
    let verdict = w.verdict.expect("planted");
    // A HAND ON ANOTHER SETTLEMENT OF THE TENANT'S, the earliest of all (rule 16):
    // a yield read by tenant rather than by settlement would reach it and raise nothing.
    w.decoy_hand_elsewhere().await;

    // THE SENDER ALONE: one party affirmed is not both.
    w.harvest(0, "ConfidentialAssets.SenderAffirmed", vec![70, 8])
        .await;
    w.interpret().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "one affirmation is not two — no mediate yet"
    );

    // AND THE RECEIVER: now both — and exactly one mediate.
    w.harvest(1, "ConfidentialAssets.ReceiverAffirmed", vec![70, 9])
        .await;
    w.interpret().await;
    let raised = w.mediates().await;
    assert_eq!(
        raised,
        vec![(
            format!("{}:{verdict}", w.settlement),
            Some(serde_json::json!({ "verdictId": verdict.to_string(), "outcome": "approved" })),
            Some(w.settlement),
        )],
        "both affirmed raises exactly one mediate, keyed and carrying what the runner reads"
    );

    // A REPLAY raises nothing further.
    w.interpret().await;
    assert_eq!(w.mediates().await, raised, "re-interpreting leaves one job");
    w.done().await;
}

/// WHICHEVER AFFIRMATION COMPLETES THE PAIR: the leg row is read, not the
/// event, so a history in which the receiver affirms first raises the
/// mediator's job at the SENDER's affirmation — once.
#[tokio::test]
async fn a_receiver_first_history_raises_one_mediate_at_the_senders_affirmation() {
    let Some(w) = world(5, "platform", Some(true)).await else {
        return;
    };
    let verdict = w.verdict.expect("planted");

    w.harvest(0, "ConfidentialAssets.ReceiverAffirmed", vec![70, 9])
        .await;
    w.interpret().await;
    assert_eq!(w.mediates().await, vec![], "the receiver alone is not both");

    w.harvest(1, "ConfidentialAssets.SenderAffirmed", vec![70, 8])
        .await;
    w.interpret().await;
    assert_eq!(
        w.mediates().await,
        vec![(
            format!("{}:{verdict}", w.settlement),
            Some(serde_json::json!({ "verdictId": verdict.to_string(), "outcome": "approved" })),
            Some(w.settlement),
        )],
        "the sender's affirmation completes the pair, and raises it"
    );
    w.done().await;
}

/// A ROW BORN BEFORE THIS CHORE carries no verdict: nothing to sign against,
/// so nothing is raised — the operator's recovery is its path.
#[tokio::test]
async fn a_platform_settlement_with_no_verdict_raises_no_mediate() {
    let Some(w) = world(2, "platform", None).await else {
        return;
    };
    w.both_affirm().await;
    assert_eq!(w.mediates().await, vec![], "no verdict, no mediate");
    w.done().await;
}

/// THE RATCHET (I-14): a refusing verdict is never auto-affirmed.
#[tokio::test]
async fn a_platform_settlement_with_a_refusing_verdict_raises_no_mediate() {
    let Some(w) = world(3, "platform", Some(false)).await else {
        return;
    };
    w.both_affirm().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "verdict_allowed = false is never affirmed"
    );
    w.done().await;
}

/// A STRANGER'S SETTLEMENT is not ours to mediate on our own initiative, even
/// carrying an allowed verdict.
#[tokio::test]
async fn a_settlement_raised_by_others_raises_no_mediate() {
    let Some(w) = world(4, "external", Some(true)).await else {
        return;
    };
    w.both_affirm().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "an external settlement raises none"
    );
    w.done().await;
}

/// CHAIN CHORE 4, ruling 9.3 — A HOLD IS A HAND: a cleared settlement a person
/// has taken up raises no `mediate` at the second affirmation, though every
/// condition of lane 1's raise holds.
#[tokio::test]
async fn a_held_cleared_settlement_raises_no_mediate() {
    let Some(w) = world(6, "platform", Some(true)).await else {
        return;
    };
    let mut on = w.owner.acquire().await.expect("a connection");
    w.lay_hand(&mut on, Laid::Hold { minutes: 60 }).await;
    drop(on);
    w.both_affirm().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "a person holds it: the engine yields"
    );
    w.done().await;
}

/// A LAPSED HOLD IS STILL A HAND (ruling 9.3): the engine never resumes a
/// settlement a person has taken, and the Desk's *Awaiting you* keeps it.
#[tokio::test]
async fn a_cleared_settlement_whose_hold_has_lapsed_raises_no_mediate() {
    let Some(w) = world(7, "platform", Some(true)).await else {
        return;
    };
    let mut on = w.owner.acquire().await.expect("a connection");
    w.lay_hand(&mut on, Laid::Hold { minutes: -60 }).await;
    drop(on);
    w.both_affirm().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "a lapsed hold is still a hand: the engine does not resume"
    );
    w.done().await;
}

/// A DECISION IS A HAND: a person's affirmation or refusal, laid before the
/// second affirmation, and the engine raises nothing of its own — the
/// person's path converges as the referred path does.
#[tokio::test]
async fn a_cleared_settlement_a_person_has_decided_raises_no_mediate() {
    let Some(w) = world(8, "platform", Some(true)).await else {
        return;
    };
    let verdict = w.person_verdict().await;
    let mut on = w.owner.acquire().await.expect("a connection");
    w.lay_hand(&mut on, Laid::Decision { verdict }).await;
    drop(on);
    w.both_affirm().await;
    assert_eq!(
        w.mediates().await,
        vec![],
        "a person decided it: the engine yields"
    );
    w.done().await;
}

/// THE LOCK, THE ENGINE'S SIDE (ruling 9.5; addendum 1, B). The desk's act
/// holds the settlement's lock in an open transaction and lays its hand there;
/// the interpreter, applying the second affirmation, WAITS for it — still
/// running after 300 ms (a floor, not a measurement), nothing raised — and
/// once the act commits it finishes and raises nothing, because the hand laid
/// under the lock now stands. With the lock gone from the interpreter's side,
/// it reads before the commit, sees no hand and raises: this test goes red.
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_interpreter_waits_on_the_desks_lock_and_then_sees_its_hand() {
    let Some(w) = world(9, "platform", Some(true)).await else {
        return;
    };
    w.harvest(0, "ConfidentialAssets.SenderAffirmed", vec![70, 8])
        .await;
    w.harvest(1, "ConfidentialAssets.ReceiverAffirmed", vec![70, 9])
        .await;

    let mut act = w.owner.begin().await.expect("the act's transaction");
    lock_the_settlement(&mut act, w.settlement).await;
    w.lay_hand(&mut act, Laid::Hold { minutes: 60 }).await;

    let (db, block) = (w.db.clone(), w.block);
    let interpreting = tokio::spawn(async move { interpret_block(&db, None, block).await });
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert!(
        !interpreting.is_finished(),
        "the interpreter waits on the settlement's lock while the act holds it"
    );
    assert_eq!(
        w.mediates().await,
        vec![],
        "and has raised nothing while it waits"
    );

    act.commit().await.expect("the act commits");
    interpreting
        .await
        .expect("the interpreting task")
        .expect("interpret");
    assert_eq!(
        w.mediates().await,
        vec![],
        "the hand laid under the lock stands: nothing raised"
    );
    w.done().await;
}

/// CHAIN CHORE 4's REVIEW — THE RUNNER YIELDS TO A HOLD. The engine's
/// `mediate`, raised before the hand and failed, comes back by `requeue_due`
/// (every failed job has a retry scheduled); a person has since held the case.
/// Run, it links nothing, signs nothing, and ends — failed with NO retry, its
/// line the record — so the engine never resumes (ruling 9.3).
#[tokio::test]
async fn the_engines_returning_mediate_yields_to_a_hold_and_is_never_retried() {
    let Some(w) = world(10, "platform", Some(true)).await else {
        return;
    };
    let birth = w.verdict.expect("planted");
    let mut on = w.owner.acquire().await.expect("a connection");
    w.lay_hand(&mut on, Laid::Hold { minutes: 60 }).await;
    drop(on);
    let engines = w.mediate_job(birth).await;

    w.drain(engines).await;
    let (state, retry, why) = w.job_row(engines).await;
    assert_eq!(
        (state.as_str(), retry),
        ("failed", false),
        "yielded: failed, and never retried"
    );
    let why = why.unwrap_or_default();
    let head = format!(
        "mediate job {engines} yields — a person's hand on settlement {} (hold until ",
        w.settlement
    );
    assert!(why.contains(&head), "the yield is its record: {why}");
    assert!(
        why.contains("nothing signed, never retried"),
        "and says it ends: {why}"
    );
    w.done().await;
}

/// …AND TO A PERSON'S DECISION, while the decision's own job runs. The person's
/// verdict is linked (their job ran first); the engine's job for the birth
/// verdict comes back and would link the birth verdict over it. It yields, and
/// the settlement keeps the person's; the person's own job passes the yield and
/// defers on its missing mediator seat — the gate ran, nothing was dialled.
#[tokio::test]
async fn the_engines_returning_mediate_yields_to_a_decision_and_the_persons_own_job_runs() {
    let Some(w) = world(11, "platform", Some(true)).await else {
        return;
    };
    let birth = w.verdict.expect("planted");
    let persons = w.person_verdict().await;
    let mut on = w.owner.acquire().await.expect("a connection");
    w.lay_hand(&mut on, Laid::Decision { verdict: persons })
        .await;
    drop(on);
    sqlx::query(
        "update chain_settlements set verdict_id = $2, verdict_allowed = true where id = $1",
    )
    .bind(w.settlement)
    .bind(persons)
    .execute(&w.owner)
    .await
    .expect("the person's verdict, linked as their job links it");
    let engines = w.mediate_job(birth).await;

    w.drain(engines).await;
    let (state, retry, why) = w.job_row(engines).await;
    assert_eq!(
        (state.as_str(), retry),
        ("failed", false),
        "the engine's yields, never retried"
    );
    let why = why.unwrap_or_default();
    assert!(
        why.contains(&format!("(decision {persons}); verdict {birth} not linked")),
        "and says whose hand: {why}"
    );
    assert_eq!(
        w.linked().await,
        Some(persons),
        "the settlement keeps the person's verdict"
    );

    let theirs = w.mediate_job(persons).await;
    w.drain(theirs).await;
    let (state, _, why) = w.job_row(theirs).await;
    assert_eq!(state, "queued", "the person's own job passes the yield");
    assert!(
        why.unwrap_or_default()
            .contains("no recorded mediator seat"),
        "and waits on its mediator seat, the gate passed"
    );
    assert_eq!(w.linked().await, Some(persons), "linked: the person's");
    w.done().await;
}
