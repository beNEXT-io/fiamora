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
//! after each test, by tenant, with `verdicts` and the users by id.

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
    let tenant = id(lane, 1);
    for t in [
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

/// One settlement, its leg pending on all three sides, in its own lane.
struct World {
    owner: sqlx::PgPool,
    db: ChainDb,
    lane: u8,
    settlement: Uuid,
    verdict: Option<Uuid>,
    reference: Vec<u8>,
    block: i64,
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

    async fn done(self) {
        sweep(&self.owner, self.lane).await;
    }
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
