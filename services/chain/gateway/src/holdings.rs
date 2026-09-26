//! THE PROJECTION'S DERIVED READ — C19, C46 (PR 11, item 1(b)).
//!
//! `chain_holdings_events` is the register of holdings (ADR-0018): append-only,
//! a signed delta per account per harvested event, and a holding is the SUM
//! over that stream — never a stored balance. This module is the derivation,
//! pure: rows in, one `Holding` per `(asset, account)` out, in a fixed order,
//! with the row count, the count of rows that carry the block's own clock, and
//! the last `(block_number, event_index)` summed. The command `holdings-read`
//! (`chain::holdings_read`) reads the rows under each tenant's context and
//! prints one line per holding; nothing is written.
//!
//! # The issuer's line, and the mint that is a record
//!
//! The mint writes no row here — ruling 28: `AssetMinted` is not harvested and
//! the issuer's opening comes from the domain's own mint record
//! (`prover_state::opening_for`). So an issuer's sum is the NET DELIVERED OUT,
//! negative, and its holding is `supply + Σdelta`. The line carries both,
//! labelled — `mint <supply> (mint_asset final at <block>) · holds <n>` — a
//! record beside a stream, never a stream sum pretending to be more (R4).
//!
//! # The width
//!
//! Deltas are `bigint`; the accumulator is `i128`; the printed total is checked
//! back into `i64` by `widths::signed_tokens`, refusing in words. `widths::tokens`
//! is unsigned and cannot take a sender's row.

use anyhow::{Context, Result};
use std::collections::BTreeMap;
use uuid::Uuid;

/// The asset a holding is in — the chain asset row's id, its on-chain id and
/// its neutral code. Sorted by the on-chain id, then the code (an asset whose
/// burst never got past `create_asset` has no id and sorts last).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssetKey {
    /// `chain_assets.id`.
    pub id: Uuid,
    /// `chain_assets.on_chain_asset_id`, when the burst reached `create_asset`.
    pub on_chain: Option<i64>,
    /// `chain_assets.code`.
    pub code: String,
}

/// One row of the projection, as the derivation needs it.
#[derive(Debug, Clone)]
pub struct HoldingRow {
    /// The asset.
    pub asset: AssetKey,
    /// The 32-byte account public key.
    pub account: Vec<u8>,
    /// The signed token delta.
    pub delta: i64,
    /// The harvest's block.
    pub block_number: i64,
    /// The harvest's index within the block.
    pub event_index: i32,
    /// The block's own clock, when the row carries one (0054).
    pub block_time: Option<chrono::DateTime<chrono::Utc>>,
}

/// One holding: the sum over one account's rows in one asset.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Holding {
    /// The asset.
    pub asset: AssetKey,
    /// The account public key.
    pub account: Vec<u8>,
    /// `Σdelta`, checked into `i64`.
    pub sum: i64,
    /// How many rows were summed.
    pub rows: u64,
    /// How many of them carry `block_time`.
    pub clocked: u64,
    /// The last `(block_number, event_index)` summed — the highest coordinate.
    pub last: (i64, i32),
}

/// The mint record beside an issuer's line: the supply the domain asked for,
/// gated on the `mint_asset` evidence row, and that row's finalized block.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Mint {
    /// `chain_assets.supply`.
    pub supply: i64,
    /// The `mint_asset` evidence row's block.
    pub block: i64,
}

/// A holding with the words the command prints beside it.
#[derive(Debug, Clone)]
pub struct Line {
    /// The holding.
    pub holding: Holding,
    /// The custody label of the account, where we hold one.
    pub label: Option<String>,
    /// The mint record, where the account is the asset's issuer.
    pub mint: Option<Mint>,
}

/// Derives the holdings from a stream of rows: one per `(asset, account)`,
/// summed wide and checked into the column's width, the last coordinate the
/// highest `(block_number, event_index)` whatever order the rows arrived in,
/// sorted by the asset's on-chain id, then its code, then the account key.
pub fn derive(rows: impl IntoIterator<Item = HoldingRow>) -> Result<Vec<Holding>> {
    // The key sorts as the line order wants: on-chain id (None last), code, account.
    type Key = (Option<i64>, String, Vec<u8>);
    // The running sum, its row and clocked counts, and the highest coordinate.
    type Running = (AssetKey, i128, u64, u64, (i64, i32));
    let mut groups: BTreeMap<Key, Running> = BTreeMap::new();
    for r in rows {
        let key = (r.asset.on_chain, r.asset.code.clone(), r.account.clone());
        let coordinate = (r.block_number, r.event_index);
        let entry = groups
            .entry(key)
            .or_insert_with(|| (r.asset.clone(), 0i128, 0, 0, coordinate));
        entry.1 += i128::from(r.delta);
        entry.2 += 1;
        if r.block_time.is_some() {
            entry.3 += 1;
        }
        if coordinate > entry.4 {
            entry.4 = coordinate;
        }
    }
    // `None` on-chain ids sort FIRST in a BTreeMap; the line order wants them
    // last, so split and re-join rather than fight the map's order.
    let (with, without): (Vec<_>, Vec<_>) = groups
        .into_iter()
        .partition(|((on_chain, _, _), _)| on_chain.is_some());
    with.into_iter()
        .chain(without)
        .map(|((_, _, account), (asset, sum, rows, clocked, last))| {
            Ok(Holding {
                asset,
                account,
                sum: crate::widths::signed_tokens(sum)?,
                rows,
                clocked,
                last,
            })
        })
        .collect()
}

/// `0x` + the first four bytes + `…` + the last two, as the panel prints keys.
pub fn short_key(key: &[u8]) -> String {
    let hex = hex::encode(key);
    if hex.len() <= 12 {
        return format!("0x{hex}");
    }
    format!("0x{}…{}", &hex[..8], &hex[hex.len() - 4..])
}

fn signed(n: i64) -> String {
    if n < 0 {
        format!("−{}", n.unsigned_abs())
    } else {
        format!("+{n}")
    }
}

/// One line per holding — the asset, the account and its label, `Σdelta`, the
/// rows, the last coordinate; and, for the asset's issuer, the mint record and
/// the holding it composes with the stream.
pub fn holding_line(h: &Holding, label: Option<&str>, mint: Option<&Mint>) -> String {
    let asset = match h.asset.on_chain {
        Some(n) => format!("asset {n} ({})", h.asset.code),
        None => format!("asset (no on-chain id) ({})", h.asset.code),
    };
    let who = match label {
        Some(l) => format!("{} ({l})", short_key(&h.account)),
        None => format!("{} (no custody label)", short_key(&h.account)),
    };
    let rows = if h.rows == 1 {
        "1 row".to_string()
    } else {
        format!("{} rows", h.rows)
    };
    let mut line = format!(
        "{asset} · {who} · Σdelta {} · {rows} · last {}:{}",
        signed(h.sum),
        h.last.0,
        h.last.1
    );
    if let Some(m) = mint {
        let holds = i128::from(m.supply) + i128::from(h.sum);
        line.push_str(&format!(
            " · mint {} (mint_asset final at {}) · holds {holds}",
            m.supply, m.block
        ));
    }
    line
}

/// The closing line: rows summed, rows clocked, and the sum per asset — which
/// reads 0 for every asset whose every leg was claimed by both sides.
pub fn summary_line(holdings: &[Holding]) -> String {
    let rows: u64 = holdings.iter().map(|h| h.rows).sum();
    let clocked: u64 = holdings.iter().map(|h| h.clocked).sum();
    let mut by_asset: BTreeMap<String, i128> = BTreeMap::new();
    for h in holdings {
        let name = match h.asset.on_chain {
            Some(n) => n.to_string(),
            None => format!("({})", h.asset.code),
        };
        *by_asset.entry(name).or_default() += i128::from(h.sum);
    }
    let sums = if by_asset.is_empty() {
        "none".to_string()
    } else {
        by_asset
            .iter()
            .map(|(a, s)| format!("{a} → {s}"))
            .collect::<Vec<_>>()
            .join(", ")
    };
    format!("{rows} rows summed · {clocked} with block_time · sums by asset: {sums}")
}

/// READS ONE TENANT'S HOLDINGS, under its context, as the service role — the
/// rows joined to their asset, the custody labels from both account tables
/// (rule 26: the label comes from the table the key was found in), and the
/// mint record for the asset's issuer: the issuer account of the legal entity
/// the `tokenize` job's `params` name (the outbox is the only channel by which
/// this service learns an asset's entity — C21, `jobs::legal_entity_from`),
/// gated on a `mint_asset` evidence row (ruling 28, `prover_state::opening_for`).
pub async fn read_tenant(db: &crate::db::ChainDb, tenant_id: Uuid) -> Result<Vec<Line>> {
    #[derive(sqlx::FromRow)]
    struct Row {
        chain_asset_id: Uuid,
        on_chain_asset_id: Option<i64>,
        code: String,
        account_public_key: Vec<u8>,
        delta: i64,
        block_number: i64,
        event_index: i32,
        block_time: Option<chrono::DateTime<chrono::Utc>>,
    }
    #[derive(sqlx::FromRow)]
    struct Label {
        account_public_key: Vec<u8>,
        label: String,
    }
    #[derive(sqlx::FromRow)]
    struct MintRow {
        chain_asset_id: Uuid,
        account_public_key: Vec<u8>,
        supply: i64,
        block_number: i64,
    }
    let (rows, labels, mints): (Vec<Row>, Vec<Label>, Vec<MintRow>) = db
        .with_tenant(tenant_id, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as::<_, Row>(
                    "select h.chain_asset_id, a.on_chain_asset_id, a.code,
                            h.account_public_key, h.delta, h.block_number, h.event_index,
                            h.block_time
                       from chain_holdings_events h
                       join chain_assets a on a.tenant_id = h.tenant_id and a.id = h.chain_asset_id
                      where h.tenant_id = $1",
                )
                .bind(tenant_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the tenant's holdings rows")?;
                let labels = sqlx::query_as::<_, Label>(
                    "select account_public_key, 'issuer ' || legal_entity_id::text as label
                       from chain_issuer_accounts where tenant_id = $1
                     union all
                     select account_public_key, 'investor ' || participation_id::text
                       from chain_investor_accounts where tenant_id = $1",
                )
                .bind(tenant_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the tenant's custody labels")?;
                let mints = sqlx::query_as::<_, MintRow>(
                    "select a.id as chain_asset_id, i.account_public_key, a.supply, e.block_number
                       from chain_assets a
                       join chain_evidence e
                         on e.tenant_id = a.tenant_id and e.chain_asset_id = a.id
                        and e.step = 'mint_asset'
                       join chain_jobs j
                         on j.tenant_id = a.tenant_id and j.kind = 'tokenize'
                        and j.domain_ref = a.asset_id::text
                       join chain_issuer_accounts i
                         on i.tenant_id = a.tenant_id
                        and i.legal_entity_id::text = j.params->>'legalEntityId'
                      where a.tenant_id = $1",
                )
                .bind(tenant_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the tenant's mint records")?;
                Ok((rows, labels, mints))
            })
        })
        .await?;
    let holdings = derive(rows.into_iter().map(|r| HoldingRow {
        asset: AssetKey {
            id: r.chain_asset_id,
            on_chain: r.on_chain_asset_id,
            code: r.code,
        },
        account: r.account_public_key,
        delta: r.delta,
        block_number: r.block_number,
        event_index: r.event_index,
        block_time: r.block_time,
    }))?;
    Ok(holdings
        .into_iter()
        .map(|h| {
            let label = labels
                .iter()
                .find(|l| l.account_public_key == h.account)
                .map(|l| l.label.clone());
            // The latest mint evidence row for the asset wins, as the panel's
            // fold does — a correction is a second row for the same step.
            let mint = mints
                .iter()
                .filter(|m| m.chain_asset_id == h.asset.id && m.account_public_key == h.account)
                .max_by_key(|m| m.block_number)
                .map(|m| Mint {
                    supply: m.supply,
                    block: m.block_number,
                });
            Line {
                holding: h,
                label,
                mint,
            }
        })
        .collect())
}

/// THE TENANTS THAT HOLD A PROJECTION — discovered untenanted through
/// `chain_assets`' service discovery policy (0037), the shape F-S7-2's fix
/// gave `early_not_yet_replayed` (which discovers through `chain_settlements`').
pub async fn tenants_with_holdings(db: &crate::db::ChainDb) -> Result<Vec<Uuid>> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            sqlx::query_scalar("select distinct tenant_id from chain_assets order by tenant_id")
                .fetch_all(&mut **tx)
                .await
                .context("discover the tenants with chain assets")
        })
    })
    .await
}
