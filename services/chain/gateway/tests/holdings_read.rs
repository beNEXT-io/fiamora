//! PR 11, G1, item 1(b) — `holdings-read`, THE PROJECTION'S DERIVED SUM.
//!
//! C19 says current holdings are a derived read over `chain_holdings_events`,
//! never a stored balance; C46 says a restore is proven by comparing that
//! derived read before and after. This binary pins the derivation offline —
//! a fixture stream through `holdings::derive` — and, under the gate, that the
//! command's per-tenant read returns one tenant's lines and not another's.
//!
//! The offline half is the red-first half: the sum with a compensating row,
//! the same rows out of block order, a total the width refuses. The mutations
//! named in the commit: the compensating row's sign dropped (the sum reads
//! 137), the coordinate order dropped (the wrong last coordinate).
use fiamora_chain_gateway::holdings::{
    derive, holding_line, summary_line, AssetKey, Holding, HoldingRow, Mint,
};

#[path = "common/gate.rs"]
mod gate;

fn asset(on_chain: i64, code: &str) -> AssetKey {
    AssetKey {
        id: uuid::Uuid::from_u128(u128::from(on_chain as u64)),
        on_chain: Some(on_chain),
        code: code.into(),
    }
}

fn row(a: &AssetKey, account: u8, delta: i64, block: i64, index: i32) -> HoldingRow {
    HoldingRow {
        asset: a.clone(),
        account: vec![account; 32],
        delta,
        block_number: block,
        event_index: index,
        block_time: None,
    }
}

/// THE SUM, WITH A COMPENSATING ROW. `+100`, `+37`, then `−37`: the holding
/// is 100 over three rows, and the last coordinate is the highest
/// `(block, index)` — the compensating row's, not the largest delta's.
#[test]
fn the_sum_counts_the_compensating_row_and_names_the_last_coordinate() {
    let a = asset(39, "2NXMB23WRO");
    let rows = vec![
        row(&a, 0xd2, 100, 25909866, 3),
        row(&a, 0xd2, 37, 25910000, 1),
        row(&a, 0xd2, -37, 25910000, 4),
    ];
    let holdings = derive(rows).expect("derives");
    assert_eq!(holdings.len(), 1);
    let h = &holdings[0];
    assert_eq!(h.sum, 100, "the compensating row lowers the sum");
    assert_eq!(h.rows, 3);
    assert_eq!(
        h.last,
        (25910000, 4),
        "the last coordinate is the highest (block, index)"
    );
}

/// OUT OF BLOCK ORDER, THE SAME ANSWER. The rows arrive scrambled — the
/// highest coordinate in the MIDDLE, so neither "keep the first seen" nor
/// "keep the last seen" can answer right by accident (rule 20) — and the
/// derivation still sums to 100 and still names `25910000:4` as the last:
/// the coordinate is a sort key, not the arrival order.
#[test]
fn a_stream_out_of_block_order_sums_the_same_and_names_the_same_last() {
    let a = asset(39, "2NXMB23WRO");
    let rows = vec![
        row(&a, 0xd2, 37, 25910000, 1),
        row(&a, 0xd2, -37, 25910000, 4),
        row(&a, 0xd2, 100, 25909866, 3),
    ];
    let holdings = derive(rows).expect("derives");
    assert_eq!(holdings[0].sum, 100);
    assert_eq!(holdings[0].last, (25910000, 4));
}

/// TWO ACCOUNTS, TWO ASSETS, ONE ORDER. Lines are per `(asset, account)`,
/// sorted by the on-chain id then the account key — the issuer's negative
/// sum sits beside the investor's positive one, and asset 38 before 39.
#[test]
fn holdings_are_per_asset_and_account_in_a_fixed_order() {
    let a38 = asset(38, "SY24S7D22F");
    let a39 = asset(39, "2NXMB23WRO");
    let rows = vec![
        row(&a39, 0xd2, 100, 25909866, 3),
        row(&a39, 0x0c, -100, 25909866, 3),
        row(&a38, 0xde, 200, 25806759, 3),
        row(&a38, 0x89, -200, 25806759, 3),
    ];
    let holdings = derive(rows).expect("derives");
    let order: Vec<(Option<i64>, u8, i64)> = holdings
        .iter()
        .map(|h| (h.asset.on_chain, h.account[0], h.sum))
        .collect();
    assert_eq!(
        order,
        vec![
            (Some(38), 0x89, -200),
            (Some(38), 0xde, 200),
            (Some(39), 0x0c, -100),
            (Some(39), 0xd2, 100)
        ]
    );
    assert!(
        summary_line(&holdings).contains("sums by asset: 38 → 0, 39 → 0"),
        "{}",
        summary_line(&holdings)
    );
}

/// A TOTAL THE WIDTH REFUSES. Two rows whose sum leaves `i64` refuse in
/// words rather than wrapping — the accumulator is wider than the column,
/// and the printed total is checked back into the column's width.
#[test]
fn a_total_outside_i64_refuses_in_words() {
    let a = asset(39, "2NXMB23WRO");
    let rows = vec![row(&a, 0xd2, i64::MAX, 1, 0), row(&a, 0xd2, 1, 2, 0)];
    let err = derive(rows).expect_err("refuses");
    assert!(
        format!("{err:#}").contains("outside i64"),
        "the refusal names the width: {err:#}"
    );
}

/// THE LINE'S WORDS. An investor's line names the label; an issuer's line
/// carries the mint record beside the stream and the holding both compose.
#[test]
fn the_line_says_the_sum_the_rows_the_last_and_the_mint_where_one_exists() {
    let a = asset(39, "2NXMB23WRO");
    let mut key = vec![0u8; 32];
    key[0..4].copy_from_slice(&[0xd2, 0x63, 0x8e, 0x1c]);
    key[28..32].copy_from_slice(&[0xab, 0x32, 0x7a, 0xd2]);
    let h = Holding {
        asset: a.clone(),
        account: key.clone(),
        sum: 100,
        rows: 1,
        clocked: 1,
        last: (25909866, 3),
    };
    assert_eq!(
        holding_line(&h, Some("investor 2cf695c9-e06c-4bb1-a9c9-7b9695b1cf0d"), None),
        "asset 39 (2NXMB23WRO) · 0xd2638e1c…7ad2 (investor 2cf695c9-e06c-4bb1-a9c9-7b9695b1cf0d) · Σdelta +100 · 1 row · last 25909866:3"
    );
    let issuer = Holding {
        asset: a,
        account: vec![0x0c; 32],
        sum: -100,
        rows: 1,
        clocked: 1,
        last: (25909866, 3),
    };
    let line = holding_line(
        &issuer,
        Some("issuer a638b1ea-d950-4bcd-8f82-84f30b85c76f"),
        Some(&Mint {
            supply: 1000,
            block: 25897529,
        }),
    );
    assert!(line.ends_with("· Σdelta −100 · 1 row · last 25909866:3 · mint 1000 (mint_asset final at 25897529) · holds 900"), "{line}");
    let unlabelled = holding_line(&issuer, None, None);
    assert!(unlabelled.contains("(no custody label)"), "{unlabelled}");
}

/// UNDER THE GATE: ONE TENANT'S LINES AND NOT ANOTHER'S. Two tenants' rows
/// planted by the owner; the command's per-tenant read, as `fiamora_chain`
/// under FORCE RLS, returns each tenant's holdings and none of the other's.
#[tokio::test]
async fn the_read_returns_one_tenants_lines_and_not_anothers() {
    let Some(urls) = gate::database_urls() else {
        return;
    };
    let db = fiamora_chain_gateway::db::ChainDb::connect(&urls.chain)
        .await
        .expect("connect as fiamora_chain");
    let owner = sqlx::PgPool::connect(&urls.owner).await.expect("the owner");
    let f = Planted::two(&owner).await;

    let a = fiamora_chain_gateway::holdings::read_tenant(&db, f.tenant_a)
        .await
        .expect("tenant A reads");
    let b = fiamora_chain_gateway::holdings::read_tenant(&db, f.tenant_b)
        .await
        .expect("tenant B reads");
    let sums = |lines: &[fiamora_chain_gateway::holdings::Line]| -> Vec<(Option<i64>, i64)> {
        lines
            .iter()
            .map(|l| (l.holding.asset.on_chain, l.holding.sum))
            .collect()
    };
    assert_eq!(
        sums(&a),
        vec![(Some(8397), -13), (Some(8397), 13)],
        "A's two rows, and not B's"
    );
    assert_eq!(sums(&b), vec![(Some(8398), 21)], "B's one row, and not A's");
    assert_eq!(
        a.iter().filter(|l| l.mint.is_some()).count(),
        1,
        "A's issuer carries the mint record; A's investor does not"
    );
    let issuer = a.iter().find(|l| l.mint.is_some()).unwrap();
    assert_eq!(issuer.mint.as_ref().unwrap().supply, 1000);
    assert!(
        issuer.label.as_deref().unwrap().starts_with("issuer "),
        "{:?}",
        issuer.label
    );

    f.sweep(&owner).await;
}

/// The two tenants: `e53e0000-0004-…` and `e53e0000-0005-…` (the crate's
/// other fixtures hold `-0001` … `-0003`); on-chain ids 8397 and 8398; codes
/// `ZZHOLD1B0A` / `ZZHOLD1B0B`; block lane `+ 1000 + 48 * 300` (47 is
/// `early_not_yet_replayed`'s). Rule 27: the partition is stated here.
struct Planted {
    tenant_a: uuid::Uuid,
    tenant_b: uuid::Uuid,
}

impl Planted {
    const A: &'static str = "e53e0000-0004-4000-8000-000000000001";
    const B: &'static str = "e53e0000-0005-4000-8000-000000000001";

    async fn sweep(&self, owner: &sqlx::PgPool) {
        for t in [Self::A, Self::B] {
            for (table, col) in [
                ("chain_holdings_events", "tenant_id"),
                ("chain_evidence", "tenant_id"),
                ("chain_jobs", "tenant_id"),
                ("chain_issuer_accounts", "tenant_id"),
                ("chain_investor_accounts", "tenant_id"),
                ("chain_settlements", "tenant_id"),
                ("chain_assets", "tenant_id"),
                ("assets", "tenant_id"),
                ("legal_entities", "tenant_id"),
                ("tenants", "id"),
            ] {
                sqlx::query(&format!("delete from {table} where {col} = $1::uuid"))
                    .bind(t)
                    .execute(owner)
                    .await
                    .expect("sweep");
            }
        }
    }

    async fn two(owner: &sqlx::PgPool) -> Self {
        let me = Self {
            tenant_a: Self::A.parse().unwrap(),
            tenant_b: Self::B.parse().unwrap(),
        };
        me.sweep(owner).await;
        me.plant(
            owner,
            Self::A,
            "hold-1b-a",
            8397,
            "ZZHOLD1B0A",
            &[(0x0c, -13), (0xd2, 13)],
            true,
        )
        .await;
        me.plant(
            owner,
            Self::B,
            "hold-1b-b",
            8398,
            "ZZHOLD1B0B",
            &[(0xee, 21)],
            false,
        )
        .await;
        me
    }

    #[allow(clippy::too_many_arguments)]
    async fn plant(
        &self,
        owner: &sqlx::PgPool,
        tenant: &str,
        slug: &str,
        on_chain: i32,
        code: &str,
        deltas: &[(u8, i64)],
        with_mint: bool,
    ) {
        let entity = uuid::Uuid::new_v4();
        let asset = uuid::Uuid::new_v4();
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Holdings Co',$2)")
            .bind(tenant)
            .bind(slug)
            .execute(owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1,$2::uuid,'Holdings Ltd','company','GB',$3)",
        )
        .bind(entity)
        .bind(tenant)
        .bind(code)
        .execute(owner)
        .await
        .expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1,$2::uuid,$3,'Holdings Ordinaries','equity_share',1000)",
        )
        .bind(asset)
        .bind(tenant)
        .bind(entity)
        .execute(owner)
        .await
        .expect("asset");
        let chain_asset: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2,$3,1000,'complete',$4) returning id",
        )
        .bind(tenant)
        .bind(asset)
        .bind(code)
        .bind(on_chain)
        .fetch_one(owner)
        .await
        .expect("chain asset");
        let settlement: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_settlements (tenant_id,origin,domain_state,chain_asset_id)
             values ($1::uuid,'external','settled',$2) returning id",
        )
        .bind(tenant)
        .bind(chain_asset)
        .fetch_one(owner)
        .await
        .expect("settlement");
        let block: i64 = sqlx::query_scalar(
            "select coalesce(max(block_number),0) + 1000 + 48 * 300 from chain_holdings_events",
        )
        .fetch_one(owner)
        .await
        .expect("a free block");
        for (i, (key, delta)) in deltas.iter().enumerate() {
            sqlx::query(
                "insert into chain_holdings_events
                     (tenant_id, chain_asset_id, account_public_key, delta, settlement_id,
                      block_number, event_index, observed_at)
                 values ($1::uuid, $2, $3, $4, $5, $6, $7, now())",
            )
            .bind(tenant)
            .bind(chain_asset)
            .bind(vec![*key; 32])
            .bind(delta)
            .bind(settlement)
            .bind(block)
            .bind(i as i32)
            .execute(owner)
            .await
            .expect("a holdings row");
        }
        if with_mint {
            // The issuer's custody row, the tokenize intent that names its
            // entity, and the mint's evidence — the three facts the mint
            // figure composes from (ruling 28: the mint is a record).
            sqlx::query(
                "insert into chain_issuer_accounts
                     (tenant_id, legal_entity_id, account_public_key, encryption_public_key, derivation_label)
                 values ($1::uuid, $2, $3, $3, $4)",
            )
            .bind(tenant)
            .bind(entity)
            .bind(vec![0x0cu8; 32])
            .bind(format!("issuer/{entity}"))
            .execute(owner)
            .await
            .expect("issuer account");
            // The investor's custody row needs a `participations` parent (a SPEC-0003
            // chain of rows); the label is the offline test's, so this account
            // stays `(no custody label)` here.
            sqlx::query(
                "insert into chain_jobs (tenant_id, kind, domain_ref, params, state)
                 values ($1::uuid, 'tokenize', $2, $3::jsonb, 'done')",
            )
            .bind(tenant)
            .bind(asset.to_string())
            .bind(serde_json::json!({ "legalEntityId": entity.to_string(), "supply": 1000 }))
            .execute(owner)
            .await
            .expect("tokenize job");
            sqlx::query(
                "insert into chain_evidence
                     (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
                 values ($1::uuid, $2, 'mint_asset', $3, $4, $5, 'ConfidentialAssets(AssetMinted)', now())",
            )
            .bind(tenant)
            .bind(chain_asset)
            .bind(vec![0x1bu8; 32])
            .bind(block - 1)
            .bind(vec![0x1cu8; 32])
            .execute(owner)
            .await
            .expect("mint evidence");
        }
    }
}
