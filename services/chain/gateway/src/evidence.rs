//! THE EVIDENCE SWEEP AND THE CORRECTION — `evidence-sweep` and
//! `evidence-correct <row-id>` (PR 10, G1, item 3(b); F-S6-1).
//!
//! # Two witnesses stay two
//!
//! `chain_evidence` is OUR witness: what the runner recorded when its
//! extrinsic landed. Before 3(a) that was the inclusion block's hash, and for
//! stranger B's reject at Sitting Five it was a block the chain abandoned. The
//! harvest is the chain's witness and was right; the panel's link, built from
//! our row as ruled, was dead. Where the two disagree the chain wins — and a
//! correction is a NEW ROW, never a rewrite: the service holds INSERT and no
//! UPDATE on `chain_evidence` (`reconcile.rs`), and that is the design
//! speaking, not an obstacle. The old row stands as what was recorded.
//!
//! # The sweep is read-only and one pass
//!
//! Every row, every tenant — the chain role's discovery policy on
//! `chain_evidence` is `USING (true)` (0037) — read once at the finalized head
//! and compared with the canonical hash at its block number: `MATCH`, `STALE`,
//! or `unreadable` when the node did not answer for that block. One line per
//! row, the counts last; nothing written. The nineteen rows of 12 September
//! are swept at Sitting Seven's Part 0; today their STALE count is one
//! hypothesis, and the sweep is what turns it into a number.
//!
//! # The correction is by id, one row at a time
//!
//! Rule 9: a correction applied by hand in more than two places is a flagged
//! item. `evidence-correct` takes ONE id, refuses a row that is already
//! canonical, finds where the finalized chain holds the row's extrinsic
//! (`finality::locate_final` — the same search `confirm()`'s fallback uses),
//! and inserts the new row under the same anchor, step, extrinsic hash and
//! events with the finalized number and hash and `observed_at` now. It prints
//! both rows. At Sitting Seven it runs only on the architect's ruling (Part 6).

use crate::db::ChainDb;
use crate::reads::ChainReads;
use anyhow::{Context, Result};
use sqlx::Row as _;
use uuid::Uuid;

/// One `chain_evidence` row, as stored.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Row {
    /// The row's id.
    pub id: Uuid,
    /// The tenant whose fact it is.
    pub tenant_id: Uuid,
    /// The asset anchor — the burst's rows.
    pub chain_asset_id: Option<Uuid>,
    /// The settlement anchor — every act after the burst.
    pub settlement_id: Option<Uuid>,
    /// The runner's step label.
    pub step: String,
    /// The extrinsic's hash, when the chain reported one.
    pub extrinsic_hash: Option<Vec<u8>>,
    /// The block number the runner recorded.
    pub block_number: i64,
    /// The block hash the runner recorded — an inclusion's before 3(a).
    pub block_hash: Vec<u8>,
    /// The event names the runner recorded.
    pub events: String,
}

/// What the sweep concluded about one row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    /// The stored hash is the finalized chain's at that number.
    Match,
    /// It is not — the canonical hash is carried, so the line can show both.
    Stale {
        /// The finalized chain's hash at the row's block number.
        canonical: Vec<u8>,
    },
    /// The node did not answer for that block; nothing is concluded.
    Unreadable(String),
}

/// The verdict as a pure function of the two hashes — the sweep's one
/// decision, testable without a row or a node.
pub fn verdict(stored: &[u8], canonical: std::result::Result<Option<Vec<u8>>, String>) -> Verdict {
    match canonical {
        Ok(Some(c)) if c == stored => Verdict::Match,
        Ok(Some(c)) => Verdict::Stale { canonical: c },
        Ok(None) => Verdict::Unreadable("no finalized block at that number".into()),
        Err(why) => Verdict::Unreadable(why),
    }
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// `<id> · <step> · block N · stored 0x…  canonical 0x… · MATCH` — one line per row.
pub fn line(row: &Row, v: &Verdict) -> String {
    let head = format!(
        "{} · {} · block {} · stored 0x{}",
        row.id,
        row.step,
        row.block_number,
        hex(&row.block_hash)
    );
    match v {
        Verdict::Match => format!("{head}  canonical the same · MATCH"),
        Verdict::Stale { canonical } => format!("{head}  canonical 0x{} · STALE", hex(canonical)),
        Verdict::Unreadable(why) => format!("{head}  canonical unreadable — {why} · UNREADABLE"),
    }
}

fn row_of(r: &sqlx::postgres::PgRow) -> Row {
    Row {
        id: r.get("id"),
        tenant_id: r.get("tenant_id"),
        chain_asset_id: r.get("chain_asset_id"),
        settlement_id: r.get("settlement_id"),
        step: r.get("step"),
        extrinsic_hash: r.get("extrinsic_hash"),
        block_number: r.get("block_number"),
        block_hash: r.get("block_hash"),
        events: r.get("events"),
    }
}

const COLUMNS: &str = "id, tenant_id, chain_asset_id, settlement_id, step, extrinsic_hash, \
                       block_number, block_hash, events";

/// Every evidence row, every tenant, oldest block first — one untenanted read.
pub async fn all_rows(db: &ChainDb) -> Result<Vec<Row>> {
    db.untenanted_transaction(|tx| {
        Box::pin(async move {
            let rows = sqlx::query(&format!(
                "select {COLUMNS} from chain_evidence order by block_number, observed_at, id"
            ))
            .fetch_all(&mut **tx)
            .await
            .context("read chain_evidence")?;
            Ok(rows.iter().map(row_of).collect())
        })
    })
    .await
}

/// One row by id, or an error naming it.
pub async fn row(db: &ChainDb, id: Uuid) -> Result<Row> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let r = sqlx::query(&format!(
                "select {COLUMNS} from chain_evidence where id = $1"
            ))
            .bind(id)
            .fetch_optional(&mut **tx)
            .await
            .context("read the evidence row")?
            .with_context(|| format!("no chain_evidence row has id {id}"))?;
            Ok(row_of(&r))
        })
    })
    .await
}

async fn verdict_of(reads: &impl ChainReads, r: &Row) -> Result<Verdict> {
    let number = u32::try_from(r.block_number).context("a block number does not fit a u32")?;
    let canonical = reads
        .block_hash(number)
        .await
        .map(|h| h.map(|h| h.0.to_vec()))
        .map_err(|e| format!("{e:#}"));
    Ok(verdict(&r.block_hash, canonical))
}

/// Reads every row against the finalized chain, prints one line per row and
/// the counts, writes nothing.
pub async fn sweep(db: &ChainDb, reads: &impl ChainReads) -> Result<Vec<(Row, Verdict)>> {
    let (head, hash) = reads.at();
    println!(
        "── evidence sweep — every row against the finalized chain at #{head} 0x{}… ──",
        &hex(&hash.0)[..8]
    );
    let mut out = Vec::new();
    let (mut matched, mut stale, mut unreadable) = (0usize, 0usize, 0usize);
    for r in all_rows(db).await? {
        let v = verdict_of(reads, &r).await?;
        match &v {
            Verdict::Match => matched += 1,
            Verdict::Stale { .. } => stale += 1,
            Verdict::Unreadable(_) => unreadable += 1,
        }
        println!("  {}", line(&r, &v));
        out.push((r, v));
    }
    println!(
        "  {} rows: {matched} MATCH, {stale} STALE, {unreadable} unreadable — nothing written",
        out.len()
    );
    Ok(out)
}

/// How far past a stale row's block the finalized chain is searched for its
/// extrinsic — a re-included extrinsic may land later than its first inclusion.
pub const CORRECTION_SEARCH_BLOCKS: u32 = 20;

/// Writes the correction of ONE stale row as a new row and returns it; refuses
/// a row that is already canonical, and a row whose extrinsic the finalized
/// chain does not hold within the search window.
pub async fn correct(db: &ChainDb, reads: &impl ChainReads, id: Uuid) -> Result<Row> {
    let old = row(db, id).await?;
    let v = verdict_of(reads, &old).await?;
    let canonical = match v {
        Verdict::Match => anyhow::bail!(
            "row {id} is already canonical — its stored hash is the finalized chain's at block {}; \
             nothing to correct",
            old.block_number
        ),
        Verdict::Unreadable(why) => anyhow::bail!("row {id}: the chain did not answer — {why}"),
        Verdict::Stale { canonical } => canonical,
    };
    let from = u32::try_from(old.block_number).context("a block number does not fit a u32")?;
    let (number, hash) = match &old.extrinsic_hash {
        Some(tx) if tx.len() == 32 => {
            let tx: [u8; 32] = tx.as_slice().try_into().expect("32 bytes");
            crate::finality::locate_final(reads, &tx, from, CORRECTION_SEARCH_BLOCKS)
                .await?
                .map(|(n, h)| (i64::from(n), h.0.to_vec()))
                .with_context(|| {
                    format!(
                        "row {id}: the finalized chain does not hold extrinsic 0x{} in blocks {from}..={} — \
                         not corrected",
                        hex(tx.as_slice()),
                        from.saturating_add(CORRECTION_SEARCH_BLOCKS)
                    )
                })?
        }
        // No extrinsic hash to search for: the canonical block at the row's
        // number is the best the chain can say, and the row says so.
        _ => (old.block_number, canonical),
    };

    let tenant = old.tenant_id;
    let (asset, settlement, step, extrinsic, events) = (
        old.chain_asset_id,
        old.settlement_id,
        old.step.clone(),
        old.extrinsic_hash.clone(),
        old.events.clone(),
    );
    let hash_for_insert = hash.clone();
    let new_id: Uuid = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let id: Uuid = sqlx::query_scalar(
                    "insert into chain_evidence
                         (tenant_id, chain_asset_id, settlement_id, step, extrinsic_hash,
                          block_number, block_hash, events, observed_at)
                     values ($1, $2, $3, $4, $5, $6, $7, $8, now())
                     returning id",
                )
                .bind(tenant)
                .bind(asset)
                .bind(settlement)
                .bind(&step)
                .bind(&extrinsic)
                .bind(number)
                .bind(&hash_for_insert)
                .bind(&events)
                .fetch_one(&mut **tx)
                .await
                .context("insert the corrected chain_evidence row")?;
                Ok(id)
            })
        })
        .await?;
    let new = row(db, new_id).await?;
    println!(
        "  corrected row {id} ({}, block {}):",
        old.step, old.block_number
    );
    println!("    was : {} · stored 0x{}", old.id, hex(&old.block_hash));
    println!(
        "    now : {} · finalized block {} 0x{} · observed now",
        new.id,
        new.block_number,
        hex(&new.block_hash)
    );
    Ok(new)
}

async fn dial() -> Result<(crate::config::Config, ChainDb, crate::Api)> {
    let config = crate::config::Config::from_env()?;
    let db = ChainDb::from_config(&config).await?;
    // CONNECT WITH A DEADLINE — a dead endpoint is a refusal, not a hang.
    let api = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        crate::Api::new(&config.node_ws),
    )
    .await
    .map_err(|_| {
        anyhow::anyhow!(
            "REFUSING: no response from {} within 20s — the node is unreachable. Nothing was read.",
            config.node_ws
        )
    })??;
    Ok((config, db, api))
}

/// The `evidence-sweep` command.
#[tokio::main]
pub async fn evidence_sweep() -> Result<()> {
    let (_config, db, api) = dial().await?;
    let reads = crate::reads::LiveReads::at_finalized(&api).await?;
    sweep(&db, &reads).await?;
    Ok(())
}

/// The `evidence-correct <row-id>` command.
#[tokio::main]
pub async fn evidence_correct(row_id: &str) -> Result<()> {
    let id: Uuid = row_id
        .parse()
        .with_context(|| format!("{row_id:?} is not a uuid"))?;
    let (_config, db, api) = dial().await?;
    let reads = crate::reads::LiveReads::at_finalized(&api).await?;
    correct(&db, &reads, id).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE ONE DECISION, pure: the stored hash against the canonical one.
    #[test]
    fn the_verdict_is_the_two_hashes_compared() {
        let stored = vec![0xebu8; 32];
        assert_eq!(verdict(&stored, Ok(Some(stored.clone()))), Verdict::Match);
        assert_eq!(
            verdict(&stored, Ok(Some(vec![0xb1u8; 32]))),
            Verdict::Stale {
                canonical: vec![0xb1u8; 32]
            }
        );
        assert!(matches!(verdict(&stored, Ok(None)), Verdict::Unreadable(_)));
        assert!(
            matches!(verdict(&stored, Err("timed out".into())), Verdict::Unreadable(w) if w == "timed out")
        );
    }

    #[test]
    fn the_line_names_the_row_and_both_hashes() {
        let r = Row {
            id: Uuid::nil(),
            tenant_id: Uuid::nil(),
            chain_asset_id: None,
            settlement_id: Some(Uuid::nil()),
            step: "mediator_affirmation".into(),
            extrinsic_hash: None,
            block_number: 25833460,
            block_hash: vec![0xebu8; 32],
            events: String::new(),
        };
        let l = line(
            &r,
            &Verdict::Stale {
                canonical: vec![0xb1u8; 32],
            },
        );
        assert!(
            l.contains("mediator_affirmation · block 25833460 · stored 0xebeb"),
            "{l}"
        );
        assert!(l.contains("canonical 0xb1b1"), "{l}");
        assert!(l.ends_with("STALE"), "{l}");
        assert!(line(&r, &Verdict::Match).ends_with("MATCH"));
    }
}
