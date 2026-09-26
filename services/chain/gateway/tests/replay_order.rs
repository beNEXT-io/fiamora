//! PR 11, G1, item 2 — C47'S REVERSE HALF: REORDERED EVENTS CONVERGE.
//!
//! C47: "redelivered and reordered events converge on the same state; tested
//! by injecting each event twice and in reverse order." The suite had the
//! twice half (`a_claim_moves_the_balances_exactly_once` and three forward
//! suffix replays) and no reversal anywhere (F-11-r1-2). Three shapes here:
//!
//!   (i)  a claim's block interpreted BEFORE its creation-and-affirms block
//!        reaches the same holdings, statuses and stamps the forward order
//!        reaches — two settlements, one per order, their snapshots equal;
//!   (ii) a claim harvested before its settlement has legs is EARLY (the
//!        bucket of PR 10's item 4), and the ingest's own replay routine then
//!        writes the two holdings rows once and refuses them the second time
//!        — the `holdings :` counts and the derived read the assertions;
//!   (iii) the block's own order — a status `01` at index 2 and the
//!        mediator's affirmation at index 3, as the chain emits them — applies
//!        as harvested and re-applies to the same state.
//!
//! Own binary (the interpreter's in-crate fixture has no free lane: its
//! thirty-two key bytes are all in use and the thirty-third collides with
//! `settle_preconditions`'). Three tests, three tenants — they run in
//! parallel: `e53e0000-0007/-0008/-0009-…`, on-chain ids 8400/8401/8402;
//! reference lanes `0xd7 0x2a/0x2b/0x2c/0x2d` with fresh uuid tails; block
//! lane `+ 1000 + 50 * 300` (each settlement ten blocks, each test its own
//! hundred). Rule 27.
use fiamora_chain_gateway::db::ChainDb;
use fiamora_chain_gateway::holdings;
use fiamora_chain_gateway::interpret::{interpret_block, replay_leg_events};

#[path = "common/gate.rs"]
mod gate;

/// One test's tenancy: its uuids, slug, code and on-chain id.
struct Tenant {
    tenant: &'static str,
    entity: &'static str,
    asset: &'static str,
    slug: &'static str,
    code: &'static str,
    on_chain: i32,
    /// Which hundred of the block lane this test's settlements occupy.
    hundred: i64,
}

const T1: Tenant = Tenant {
    tenant: "e53e0000-0007-4000-8000-000000000001",
    entity: "e53e0000-0007-4000-8000-000000000002",
    asset: "e53e0000-0007-4000-8000-000000000003",
    slug: "replay-2i",
    code: "ZZREPLAY2I",
    on_chain: 8400,
    hundred: 0,
};
const T2: Tenant = Tenant {
    tenant: "e53e0000-0008-4000-8000-000000000001",
    entity: "e53e0000-0008-4000-8000-000000000002",
    asset: "e53e0000-0008-4000-8000-000000000003",
    slug: "replay-2ii",
    code: "ZZREPLAY2J",
    on_chain: 8401,
    hundred: 1,
};
const T3: Tenant = Tenant {
    tenant: "e53e0000-0009-4000-8000-000000000001",
    entity: "e53e0000-0009-4000-8000-000000000002",
    asset: "e53e0000-0009-4000-8000-000000000003",
    slug: "replay-2iii",
    code: "ZZREPLAY2K",
    on_chain: 8402,
    hundred: 2,
};

struct Fixture {
    db: ChainDb,
    owner: sqlx::PgPool,
    t: &'static Tenant,
    tenant: uuid::Uuid,
    chain_asset: uuid::Uuid,
    /// The first free block of this file's lane; each settlement takes ten.
    block: i64,
}

struct Settlement {
    id: uuid::Uuid,
    reference: Vec<u8>,
    block: i64,
}

async fn sweep(owner: &sqlx::PgPool, t: &Tenant) {
    for (table, col) in [
        ("chain_holdings_events", "tenant_id"),
        ("chain_settlement_legs", "tenant_id"),
        ("chain_jobs", "tenant_id"),
        ("chain_settlements", "tenant_id"),
        ("chain_assets", "tenant_id"),
        ("assets", "tenant_id"),
        ("legal_entities", "tenant_id"),
        ("tenants", "id"),
    ] {
        sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
            .bind(t.tenant)
            .execute(owner)
            .await
            .expect("sweep");
    }
}

async fn fixture(t: &'static Tenant) -> Option<Fixture> {
    let urls = gate::database_urls()?;
    let db = ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    sweep(&owner, t).await;
    sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Replay Co',$2)")
        .bind(t.tenant)
        .bind(t.slug)
        .execute(&owner)
        .await
        .expect("tenant");
    sqlx::query(
        "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
         values ($1::uuid,$2::uuid,'Replay Ltd','company','GB',$3)",
    )
    .bind(t.entity)
    .bind(t.tenant)
    .bind(t.code)
    .execute(&owner)
    .await
    .expect("entity");
    sqlx::query(
        "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
         values ($1::uuid,$2::uuid,$3::uuid,'Replay Ordinaries','equity_share',1000)",
    )
    .bind(t.asset)
    .bind(t.tenant)
    .bind(t.entity)
    .execute(&owner)
    .await
    .expect("asset");
    let chain_asset: uuid::Uuid = sqlx::query_scalar(
        "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
         values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id",
    )
    .bind(t.tenant)
    .bind(t.asset)
    .bind(t.code)
    .bind(t.on_chain)
    .fetch_one(&owner)
    .await
    .expect("chain asset");
    // The lane's base is read once per test; three tests in parallel would
    // read the same base, so each takes its own hundred of it.
    let base: i64 = sqlx::query_scalar(
        "select coalesce(max(block_number),0) + 1000 + 50 * 300 from chain_events",
    )
    .fetch_one(&owner)
    .await
    .expect("a free block");
    Some(Fixture {
        db,
        owner,
        t,
        tenant: t.tenant.parse().unwrap(),
        chain_asset,
        block: base + t.hundred * 100,
    })
}

impl Fixture {
    /// An external settlement of ours in this asset, with or without its
    /// legs, in its own reference lane and ten-block range.
    async fn settlement(&self, lane: u8, slot: i64, with_legs: bool) -> Settlement {
        let mut reference = vec![0u8; 32];
        reference[0] = 0xd7;
        reference[1] = lane;
        reference[2..18].copy_from_slice(uuid::Uuid::new_v4().as_bytes());
        let id: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_settlements (tenant_id,origin,settlement_ref,domain_state,chain_asset_id)
             values ($1::uuid,'external',$2,'pending',$3) returning id",
        )
        .bind(self.t.tenant)
        .bind(&reference)
        .bind(self.chain_asset)
        .fetch_one(&self.owner)
        .await
        .expect("settlement");
        if with_legs {
            self.legs(id).await;
        }
        Settlement {
            id,
            reference,
            block: self.block + slot * 10,
        }
    }

    async fn legs(&self, settlement: uuid::Uuid) {
        sqlx::query(
            "insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                  amount, sender_status, receiver_status, mediator_status)
             values ($1::uuid,$2,0,decode(repeat('a2',32),'hex'),decode(repeat('b3',32),'hex'),
                     250,'pending','pending','pending')",
        )
        .bind(self.t.tenant)
        .bind(settlement)
        .execute(&self.owner)
        .await
        .expect("leg");
    }

    async fn harvest(
        &self,
        s: &Settlement,
        offset: i64,
        index: i32,
        kind: &str,
        leg: Option<i32>,
        payload: Vec<u8>,
    ) {
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1, $2, $3, $4, $5, $6)",
        )
        .bind(s.block + offset)
        .bind(index)
        .bind(kind)
        .bind(&s.reference)
        .bind(leg)
        .bind(payload)
        .execute(&self.owner)
        .await
        .expect("a harvested event");
    }

    async fn interpret(
        &self,
        s: &Settlement,
        offset: i64,
    ) -> fiamora_chain_gateway::interpret::InterpretReport {
        interpret_block(&self.db, None, s.block + offset)
            .await
            .expect("the block interprets")
    }

    /// The settlement's state, its leg's three statuses and claim stamp, and
    /// its holdings deltas — everything the two orders must agree on.
    async fn snapshot(
        &self,
        s: &Settlement,
    ) -> (
        String,
        Option<String>,
        String,
        String,
        String,
        bool,
        Vec<i64>,
    ) {
        let (state, settled_at): (String, Option<chrono::DateTime<chrono::Utc>>) =
            sqlx::query_as("select domain_state, settled_at from chain_settlements where id = $1")
                .bind(s.id)
                .fetch_one(&self.owner)
                .await
                .unwrap();
        let (sender, receiver, mediator, claimed): (
            String,
            String,
            String,
            Option<chrono::DateTime<chrono::Utc>>,
        ) = sqlx::query_as(
            "select sender_status, receiver_status, mediator_status, claimed_at
                   from chain_settlement_legs where settlement_id = $1 and leg_id = 0",
        )
        .bind(s.id)
        .fetch_one(&self.owner)
        .await
        .unwrap();
        let deltas: Vec<i64> = sqlx::query_scalar(
            "select delta from chain_holdings_events where settlement_id = $1 order by delta",
        )
        .bind(s.id)
        .fetch_all(&self.owner)
        .await
        .unwrap();
        (
            state,
            settled_at.map(|_| "set".into()),
            sender,
            receiver,
            mediator,
            claimed.is_some(),
            deltas,
        )
    }
}

fn status_payload(r: &[u8], status: u8) -> Vec<u8> {
    let mut v = vec![70u8, 16];
    v.extend_from_slice(r);
    v.push(status);
    v
}

/// (i) THE CLAIM BEFORE ITS CREATION. Settlement A's blocks are interpreted
/// forward (creation and both affirms, then the claim); settlement B's the
/// other way round (the claim's block first). WHAT CONVERGES: the holdings
/// (the deltas append once, under 0038's index), the settlement's state and
/// its stamps (`coalesce`; terminal by the claim), the leg's claim stamp.
/// WHAT DOES NOT — F-11-G1-1, measured here and pinned by name: the leg's
/// receiver status. It is an ASSIGNMENT — idempotent under redelivery, which
/// is what the module's header claims, but last-writer-wins under
/// reordering: the claim writes `finalized`, and a `ReceiverAffirmed` applied
/// after it writes `affirmed` over it. A lattice would be wrong too (a revert
/// legitimately moves `affirmed → pending`): the leg's status is a state
/// machine driven by the chain's order, which every path in the code keeps
/// (the watcher harvests in block order, the interpreter walks it, the
/// ingest replays in coordinate order). C47's true scope is stated in the
/// closeout from this measurement; the ruling on whether more is wanted is
/// the architect's. Until then this test pins the fact so a change is
/// deliberate.
#[tokio::test]
async fn a_claim_delivered_before_its_creation_converges_on_holdings_and_state() {
    let Some(f) = fixture(&T1).await else {
        return;
    };
    let forward = f.settlement(0x2a, 0, true).await;
    let reversed = f.settlement(0x2b, 1, true).await;
    for s in [&forward, &reversed] {
        f.harvest(
            s,
            0,
            1,
            "ConfidentialAssets.SettlementCreated",
            None,
            vec![70, 7],
        )
        .await;
        f.harvest(
            s,
            0,
            2,
            "ConfidentialAssets.SenderAffirmed",
            Some(0),
            vec![70, 8, 0],
        )
        .await;
        f.harvest(
            s,
            0,
            3,
            "ConfidentialAssets.ReceiverAffirmed",
            Some(0),
            vec![70, 9, 0],
        )
        .await;
        f.harvest(
            s,
            1,
            3,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
    }
    // Forward: block 0, then block 1.
    f.interpret(&forward, 0).await;
    let claim = f.interpret(&forward, 1).await;
    assert_eq!((claim.holdings_written, claim.holdings_refused), (2, 0));
    // Reversed: block 1 (the claim), then block 0 (the creation and affirms).
    let claim = f.interpret(&reversed, 1).await;
    assert_eq!(
        (claim.holdings_written, claim.holdings_refused),
        (2, 0),
        "the claim lands first"
    );
    f.interpret(&reversed, 0).await;

    let a = f.snapshot(&forward).await;
    let b = f.snapshot(&reversed).await;
    assert_eq!(a.6, vec![-250, 250], "the forward order's deltas");
    // Converges: the deltas, the settlement's state and stamp, the leg's
    // sender status and claim stamp.
    assert_eq!(
        (&a.6, &a.0, &a.1, &a.2, a.5),
        (&b.6, &b.0, &b.1, &b.2, b.5),
        "{a:?} vs {b:?}"
    );
    // Does not — F-11-G1-1: the receiver's status is the last event applied.
    assert_eq!(
        a.3, "finalized",
        "forward: the claim finalized the receiver's leg"
    );
    assert_eq!(
        b.3, "affirmed",
        "reversed: the affirm applied after the claim wrote over `finalized` — the assignment is not commutative (F-11-G1-1)"
    );

    sweep(&f.owner, f.t).await;
}

/// (ii) THE CLAIM BEFORE ITS LEGS. A settlement we hold a row for and no legs
/// yet: its claim is bucketed EARLY (not `matched nothing`) and writes no
/// holdings row; the ingest's own replay routine, once the legs exist, writes
/// the two rows — and, run again, refuses them.
#[tokio::test]
async fn a_claim_delivered_before_its_legs_is_early_then_replayed_once() {
    let Some(f) = fixture(&T2).await else {
        return;
    };
    let s = f.settlement(0x2c, 2, false).await;
    f.harvest(
        &s,
        0,
        3,
        "ConfidentialAssets.ReceiverClaimed",
        Some(0),
        vec![70, 15],
    )
    .await;
    let early = f.interpret(&s, 0).await;
    assert_eq!(early.early, 1, "the leg write preceded its leg: {early:?}");
    assert!(early.zero_row_notes.is_empty(), "not a zero-row note");
    assert_eq!(
        (early.holdings_written, early.holdings_refused),
        (0, 0),
        "nothing appended yet"
    );
    assert!(early.accounted());

    // The legs arrive (as the ingest writes them), then the ingest's replay.
    f.legs(s.id).await;
    let (id, reference, tenant) = (s.id, s.reference.clone(), f.tenant);
    let first =
        f.db.with_tenant(tenant, move |tx| {
            Box::pin(async move { replay_leg_events(tx, tenant, id, &reference).await })
        })
        .await
        .expect("the replay");
    assert_eq!(first.0, 1, "one harvested leg event replayed");
    assert_eq!(
        (first.1.written, first.1.refused),
        (2, 0),
        "the claim's two rows land now"
    );
    let sums: Vec<(u8, i64)> = holdings::read_tenant(&f.db, f.tenant)
        .await
        .unwrap()
        .into_iter()
        .map(|l| (l.holding.account[0], l.holding.sum))
        .collect();
    assert_eq!(
        sums,
        vec![(0xa2, -250), (0xb3, 250)],
        "the derived read after the replay"
    );

    let (id, reference) = (s.id, s.reference.clone());
    let second =
        f.db.with_tenant(tenant, move |tx| {
            Box::pin(async move { replay_leg_events(tx, tenant, id, &reference).await })
        })
        .await
        .expect("the second replay");
    assert_eq!(
        (second.1.written, second.1.refused),
        (0, 2),
        "a second replay refuses both"
    );

    sweep(&f.owner, f.t).await;
}

/// (iii) THE BLOCK'S OWN ORDER. The mediator's approval arrives as the chain
/// emits it — the status `01` at index 2, `MediatorAffirmed` at index 3 — and
/// interpreting the block applies them in that order; interpreting it again
/// changes nothing.
#[tokio::test]
async fn the_blocks_own_order_is_the_order_applied_and_reapplied() {
    let Some(f) = fixture(&T3).await else {
        return;
    };
    let s = f.settlement(0x2d, 3, true).await;
    f.harvest(
        &s,
        0,
        2,
        "ConfidentialAssets.SettlementStatusUpdated",
        None,
        status_payload(&s.reference, 1),
    )
    .await;
    f.harvest(
        &s,
        0,
        3,
        "ConfidentialAssets.MediatorAffirmed",
        Some(0),
        vec![70, 10, 0, 0],
    )
    .await;
    let first = f.interpret(&s, 0).await;
    assert_eq!(first.events, 2);
    assert!(first.accounted(), "{first:?}");
    let a = f.snapshot(&s).await;
    assert_eq!(a.4, "affirmed", "the mediator's leg status: {a:?}");
    assert_eq!(a.0, "pending", "Executed is not settled (P18)");
    let again = f.interpret(&s, 0).await;
    assert!(again.accounted());
    assert_eq!(
        f.snapshot(&s).await,
        a,
        "re-interpreting the block changes nothing"
    );

    sweep(&f.owner, f.t).await;
}
