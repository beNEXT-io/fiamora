//! THE WATCHER — SPEC-0004 C23/C36a/C42/C45, built on ruling 24.
//!
//! # A wallet with a ledger
//!
//! The charter's original sentence — follow every settlement "touching our chain
//! asset ids" — names a cleartext field a confidential chain shows nobody, us
//! included. `SettlementCreated` carries `legs: BoundedVec<LegEncrypted>` and no
//! asset id; `SettlementLegs` storage returns `Option<LegEncrypted>` and no asset
//! id. The absence IS the privacy the platform sells.
//!
//! So the watcher recognises settlements by what it HOLDS, in two tiers:
//!
//!   * **Tier 1 — ours by reference.** Every settlement we originate has its
//!     `settlement_ref` in `chain_settlements` before the extrinsic exists
//!     (C32's row-before-submit). Matching the event's ref against that table is
//!     O(1) and involves no cryptography. It catches the adopted and the
//!     acknowledgement-lost alike.
//!   * **Tier 2 — external by key.** An unmatched ref gets one trial decryption
//!     per leg with our seat key. It decrypts → an external settlement in one of
//!     our assets, and R2's default-refuse pipeline owns it. It does not →
//!     foreign traffic, dropped unrecorded, because other people's settlements
//!     are not ours to archive.
//!
//! # The vocabulary is read, never remembered
//!
//! Six event names were once written from plausibility and every one of them was
//! refuted by the metadata: `SettlementExecuted`, `SettlementRejected`,
//! `AffirmedSettlement`, `SettlementFinalized`, `SettlementReverted`,
//! `LegExecuted` — zero occurrences each. The ten below are the metadata's, and
//! `the_vocabulary_is_the_chain_s_own` pins them against the generated bindings
//! rather than against this comment.
use anyhow::{Context, Result};
use codec::{Decode, Encode};

/// The pallet every settlement-lifecycle event belongs to, as the generated
/// bindings name it. `EventRecord::name()` renders `"{pallet}.{variant}"`.
pub const PALLET: &str = "ConfidentialAssets";

/// THE TEN, in the chain's own words and the metadata's own order (variant
/// indices 7 through 16).
///
/// Eight are per-LEG, keyed by `LegRef { settlement, leg_id }`; only
/// `SettlementCreated` and `SettlementStatusUpdated` are settlement-level. That
/// asymmetry is why "settled" is `ReceiverClaimed` on EVERY leg rather than one
/// event, and why the harvest carries a nullable `leg_id`.
pub const SETTLEMENT_KINDS: [&str; 10] = [
    "ConfidentialAssets.SettlementCreated",
    "ConfidentialAssets.SenderAffirmed",
    "ConfidentialAssets.ReceiverAffirmed",
    "ConfidentialAssets.MediatorAffirmed",
    "ConfidentialAssets.MediatorRejected",
    "ConfidentialAssets.SenderCounterUpdated",
    "ConfidentialAssets.SenderAffirmationReverted",
    "ConfidentialAssets.ReceiverAffirmationReverted",
    "ConfidentialAssets.ReceiverClaimed",
    "ConfidentialAssets.SettlementStatusUpdated",
];

/// The two that carry a `SettlementRef` directly. Every other kind carries a
/// `LegRef`, whose first field IS a `SettlementRef` — which is what lets one
/// decoder serve both.
pub const SETTLEMENT_LEVEL_KINDS: [&str; 2] = [
    "ConfidentialAssets.SettlementCreated",
    "ConfidentialAssets.SettlementStatusUpdated",
];

/// One harvested event, in the chain's own coordinates.
///
/// `payload` is the SCALE encoding of the runtime event, unaltered — the fact,
/// as distinct from our reading of it. Ruling 24: an event we do not yet
/// understand is still an event we hold.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Harvested {
    pub block_number: i64,
    pub event_index: i32,
    pub kind: String,
    pub settlement_ref: [u8; 32],
    pub leg_id: Option<i32>,
    pub payload: Vec<u8>,
}

/// Pulls the settlement reference (and leg, where there is one) out of an
/// event's SCALE payload.
///
/// # Why this decodes rather than matches
///
/// The generated `RuntimeEvent` and the pallet's own `Event` are both private in
/// the codegen's output — reachable as a generic parameter, not nameable in a
/// `match`. So the reference is decoded from the encoding instead, and the two
/// things that makes load-bearing are both checked rather than assumed:
///
///   * the first two bytes are the pallet and variant discriminants, so the
///     fields begin at offset 2; and
///   * the FIRST field of all ten kinds is the reference — verified against the
///     metadata for every one, and pinned by this module's tests.
///
/// The decode itself uses `polymesh_dart`'s own `SettlementRef` and `LegRef`
/// implementations, never a hand-rolled byte walk: a hand decode would agree
/// with itself while upstream moved.
pub fn coordinates_of(kind: &str, payload: &[u8]) -> Result<([u8; 32], Option<i32>)> {
    anyhow::ensure!(
        payload.len() > 2,
        "event payload is too short to carry a reference ({} bytes)",
        payload.len()
    );
    let mut fields = &payload[2..];

    if SETTLEMENT_LEVEL_KINDS.contains(&kind) {
        let r = polymesh_dart::SettlementRef::decode(&mut fields)
            .with_context(|| format!("decode a settlement reference from {kind}"))?;
        Ok((r.0, None))
    } else {
        let r = polymesh_dart::LegRef::decode(&mut fields)
            .with_context(|| format!("decode a leg reference from {kind}"))?;
        Ok((r.settlement.0, Some(i32::from(r.leg_id))))
    }
}

/// Turns one block's event list into the settlement-lifecycle events worth
/// holding, keeping each one's position in the block as its ordinal.
///
/// `event_index` is the position in the block's FULL event list, not in the
/// filtered result — it is a coordinate on the chain, and renumbering it would
/// make `(block_number, event_index)` a statement about our filter instead of
/// about the block.
pub fn harvest_block<E>(
    block_number: i64,
    records: &[polymesh_api_client::EventRecord<E>],
) -> Result<Vec<Harvested>>
where
    E: polymesh_api_client::EnumInfo + Encode,
{
    let mut out = Vec::new();
    for (position, record) in records.iter().enumerate() {
        let kind = record.event.as_name();
        if !SETTLEMENT_KINDS.contains(&kind) {
            continue;
        }
        let payload = record.event.encode();
        let (settlement_ref, leg_id) = coordinates_of(kind, &payload)?;
        out.push(Harvested {
            block_number,
            event_index: i32::try_from(position).context("event index does not fit an i32")?,
            kind: kind.to_string(),
            settlement_ref,
            leg_id,
            payload,
        });
    }
    Ok(out)
}

/// WRITES A BLOCK'S HARVEST AND ADVANCES THE CURSOR, ATOMICALLY — ruling 24.
///
/// One transaction covers both, so the cursor commits with its harvest or
/// neither does. Anything less and a crash between them either loses events the
/// cursor claims (a gap the halt would later blame on the chain) or replays
/// events the harvest already holds (harmless here, but only because of the
/// unique key below).
///
/// # A block with nothing in it still advances
///
/// `events` is routinely empty — most blocks carry no settlement of ours. The
/// cursor still moves, because "consumed block N and found nothing" and "have
/// not consumed block N" are different facts and only an explicit cursor can
/// tell them apart. That distinction is what gapless means, and gaplessness is
/// what lets an unknown `leg_ref` be classified foreign rather than unknown.
///
/// # `on conflict do nothing`
///
/// `(block_number, event_index)` is a coordinate on the chain, so a re-harvested
/// block presents the same rows and the insert is a no-op. Idempotency by
/// construction rather than by care — C45 on the only shape we own that can
/// deliver it.
pub async fn commit_block(
    db: &crate::db::ChainDb,
    block_number: i64,
    events: &[Harvested],
) -> Result<u64> {
    let events = events.to_vec();
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let mut written = 0u64;
            for e in &events {
                let r = sqlx::query(
                    "insert into chain_events
                         (block_number, event_index, kind, settlement_ref, leg_id, payload)
                     values ($1, $2, $3, $4, $5, $6)
                     on conflict (block_number, event_index) do nothing",
                )
                .bind(e.block_number)
                .bind(e.event_index)
                .bind(&e.kind)
                .bind(e.settlement_ref.to_vec())
                .bind(e.leg_id)
                .bind(&e.payload)
                .execute(&mut **tx)
                .await
                .with_context(|| {
                    format!("harvest {} at {}:{}", e.kind, e.block_number, e.event_index)
                })?;
                written += r.rows_affected();
            }

            // THE CURSOR NEVER GOES BACKWARDS. `greatest` rather than a bare
            // assignment: a re-harvest of an older block is legitimate (a manual
            // backfill, a retry) and must not rewind the frontier and cause every
            // block between to be consumed twice.
            sqlx::query(
                "insert into chain_watcher_cursor (id, last_finalized_block)
                 values ('watcher', $1)
                 on conflict (id) do update set
                     last_finalized_block = greatest(chain_watcher_cursor.last_finalized_block, excluded.last_finalized_block),
                     updated_at = now()",
            )
            .bind(block_number)
            .execute(&mut **tx)
            .await
            .context("advance the watcher cursor")?;

            Ok(written)
        })
    })
    .await
}

/// How far the watcher has read. `None` means it has never read anything —
/// distinct from block zero, and the difference decides whether a backfill runs.
pub async fn cursor(db: &crate::db::ChainDb) -> Result<Option<i64>> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let row: Option<i64> = sqlx::query_scalar(
                "select last_finalized_block from chain_watcher_cursor where id = 'watcher'",
            )
            .fetch_optional(&mut **tx)
            .await
            .context("read the watcher cursor")?;
            Ok(row)
        })
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use polymesh_api_client::EnumInfo as _;

    /// The runtime event's own SCALE shape, assembled by hand so the decoder can
    /// be exercised with no chain: `[pallet_index, variant_index, fields…]`.
    ///
    /// 70 is `ConfidentialAssets`' index in the runtime's event enum, read from
    /// the vendored metadata. If a runtime upgrade moves it, the first assertion
    /// below fails by NAME — which is the failure we want, because the name is
    /// what the watcher keys on and the index is only scaffolding for this test.
    const CONFIDENTIAL_ASSETS_INDEX: u8 = 70;

    fn event_bytes(variant: u8, fields: &[u8]) -> Vec<u8> {
        let mut v = vec![CONFIDENTIAL_ASSETS_INDEX, variant];
        v.extend_from_slice(fields);
        v
    }

    /// A whole `EventRecord`, so the generated types do the decoding.
    ///
    /// phase = `ApplyExtrinsic(0)`, then the event, then no topics.
    fn record_bytes(variant: u8, fields: &[u8]) -> Vec<u8> {
        let mut v = vec![0u8]; // Phase::ApplyExtrinsic
        v.extend_from_slice(&0u32.encode()); // extrinsic index
        v.extend_from_slice(&event_bytes(variant, fields));
        v.push(0u8); // topics: compact length 0
        v
    }

    /// THE RUNTIME EVENT, NAMED THROUGH A PUBLIC DOOR.
    ///
    /// The codegen's `RuntimeEvent` is private, but `ChainApi` — which is public
    /// and re-exported by this crate — carries it as an associated type. So the
    /// tests decode through the SAME type `block_events` returns, which is the
    /// point: a guard that read anything else would be checking a stand-in.
    type RuntimeEvent = <crate::Api as polymesh_api_client::ChainApi>::RuntimeEvent;

    fn decode_record(bytes: &[u8]) -> Result<polymesh_api_client::EventRecord<RuntimeEvent>> {
        polymesh_api_client::EventRecord::<RuntimeEvent>::decode(&mut &bytes[..])
            .context("decode an EventRecord through the generated bindings")
    }

    fn a_ref() -> [u8; 32] {
        let mut r = [0u8; 32];
        for (i, b) in r.iter_mut().enumerate() {
            *b = i as u8;
        }
        r
    }

    /// THE VOCABULARY IS THE CHAIN'S OWN, asked of the generated bindings.
    ///
    /// Six names were once invented from plausibility and all six were refuted by
    /// the metadata. This is the guard that stops that recurring: it decodes a
    /// real `EventRecord` through the codegen's own types and asserts the name
    /// they render. A wrong constant in `SETTLEMENT_KINDS` fails here, and so
    /// does a runtime that renames or renumbers the variant.
    #[test]
    fn the_vocabulary_is_the_chain_s_own() {
        // SettlementCreated is variant 7: ref, memo (empty), root_block, legs (empty).
        let mut fields = a_ref().to_vec();
        fields.push(0); // memo: compact length 0
        fields.extend_from_slice(&7_777u32.encode()); // asset_root_block
        fields.push(0); // legs: compact length 0

        let bytes = record_bytes(7, &fields);
        let record = decode_record(&bytes).expect("the record decodes");

        assert_eq!(
            record.event.as_name(),
            "ConfidentialAssets.SettlementCreated",
            "the generated bindings name this event; SETTLEMENT_KINDS must match them"
        );
        assert!(
            SETTLEMENT_KINDS.contains(&record.event.as_name()),
            "and the name must be one we are watching for"
        );
    }

    /// EVERY ONE OF THE TEN, round-tripped through the real decoder.
    ///
    /// Not just the first: the per-leg kinds take a different first field, and a
    /// classification that put a `LegRef` decoder on a settlement-level event
    /// would read the memo's length prefix as a leg id.
    #[test]
    fn all_ten_kinds_decode_to_their_coordinates() {
        let r = a_ref();

        // The eight per-leg kinds: LegRef { settlement, leg_id }.
        for (variant, kind) in [
            (8u8, "ConfidentialAssets.SenderAffirmed"),
            (9, "ConfidentialAssets.ReceiverAffirmed"),
            (10, "ConfidentialAssets.MediatorAffirmed"),
            (11, "ConfidentialAssets.MediatorRejected"),
            (12, "ConfidentialAssets.SenderCounterUpdated"),
            (13, "ConfidentialAssets.SenderAffirmationReverted"),
            (14, "ConfidentialAssets.ReceiverAffirmationReverted"),
            (15, "ConfidentialAssets.ReceiverClaimed"),
        ] {
            let mut fields = r.to_vec();
            fields.push(3); // leg_id
                            // MediatorAffirmed and MediatorRejected carry a trailing key_index.
            if variant == 10 || variant == 11 {
                fields.push(0);
            }
            let bytes = record_bytes(variant, &fields);
            let record = decode_record(&bytes).unwrap_or_else(|e| panic!("{kind} decodes: {e:?}"));
            assert_eq!(record.event.as_name(), kind, "variant {variant}");

            let (got_ref, leg) = coordinates_of(kind, &record.event.encode()).expect("coordinates");
            assert_eq!(got_ref, r, "{kind} must yield its settlement reference");
            assert_eq!(
                leg,
                Some(3),
                "{kind} is a per-leg event and must carry its leg"
            );
        }

        // SettlementStatusUpdated: SettlementRef + status.
        let mut fields = r.to_vec();
        fields.push(1); // SettlementStatus::Executed
        let bytes = record_bytes(16, &fields);
        let record = decode_record(&bytes).expect("status event decodes");
        assert_eq!(
            record.event.as_name(),
            "ConfidentialAssets.SettlementStatusUpdated"
        );
        let (got_ref, leg) =
            coordinates_of(record.event.as_name(), &record.event.encode()).expect("coordinates");
        assert_eq!(got_ref, r);
        assert_eq!(leg, None, "a settlement-level event has no leg");
    }

    // ── the harvest writer, against a live database ────────────────────────
    //
    // These need a database because the property under test IS a database
    // property: one transaction, one unique key, one cursor that cannot rewind.
    //
    // TWO ISOLATION HAZARDS, both met head-on rather than hoped away.
    //
    // `chain_events` is append-only BY GRANT — nobody, including these tests,
    // holds DELETE. So a test cannot clean up after itself and a fixed block
    // range works exactly once; the second run finds its own rows and fails.
    // Every test therefore takes a range ABOVE everything already stored, so a
    // run is fresh by construction. (Learned the hard way: the first draft used
    // a constant base and went red on its second invocation, in this session.)
    //
    // `chain_watcher_cursor` is a SINGLETON, so cursor assertions cannot run
    // concurrently — cargo runs a file's tests in parallel and two tests reading
    // "the" cursor race. Everything that asserts on the cursor lives in ONE test
    // rather than being spread across several that would interfere.

    fn urls() -> Option<String> {
        dotenvy::from_path("../.env").ok();
        dotenvy::from_path(".env").ok();
        let chain = std::env::var("CHAIN_DATABASE_URL")
            .ok()
            .filter(|u| !u.trim().is_empty());
        if chain.is_none() && std::env::var("CI").is_ok() {
            panic!("CI must provide CHAIN_DATABASE_URL; this guard must not skip here.");
        }
        chain
    }

    fn at(block: i64, index: i32, kind: &str, tag: u8) -> Harvested {
        let mut r = [0u8; 32];
        r[0] = tag;
        r[1] = (block % 251) as u8;
        Harvested {
            block_number: block,
            event_index: index,
            kind: kind.to_string(),
            settlement_ref: r,
            leg_id: if SETTLEMENT_LEVEL_KINDS.contains(&kind) {
                None
            } else {
                Some(0)
            },
            payload: vec![70, 7, tag],
        }
    }

    async fn db() -> Option<crate::db::ChainDb> {
        let url = urls()?;
        Some(
            crate::db::ChainDb::connect(&url)
                .await
                .expect("connect as fiamora_chain"),
        )
    }

    /// A block range above everything the table already holds AND above the
    /// cursor, so each run is fresh without deleting anything.
    async fn fresh_base(db: &crate::db::ChainDb) -> i64 {
        db.untenanted_transaction(move |tx| {
            Box::pin(async move {
                let highest: Option<i64> =
                    sqlx::query_scalar("select max(block_number) from chain_events")
                        .fetch_one(&mut **tx)
                        .await?;
                let cursor: Option<i64> = sqlx::query_scalar(
                    "select last_finalized_block from chain_watcher_cursor where id = 'watcher'",
                )
                .fetch_optional(&mut **tx)
                .await?;
                Ok(highest.unwrap_or(0).max(cursor.unwrap_or(0)) + 1_000)
            })
        })
        .await
        .expect("find a fresh range")
    }

    async fn count_at(db: &crate::db::ChainDb, block: i64) -> i64 {
        db.untenanted_transaction(move |tx| {
            Box::pin(async move {
                let n: i64 =
                    sqlx::query_scalar("select count(*) from chain_events where block_number = $1")
                        .bind(block)
                        .fetch_one(&mut **tx)
                        .await?;
                Ok(n)
            })
        })
        .await
        .expect("count")
    }

    /// REPROCESSING A BLOCK IS A NO-OP — C45, by construction.
    ///
    /// The same block harvested twice writes its rows once: not because the
    /// caller remembered to check, but because `(block_number, event_index)` is a
    /// coordinate on the chain and `on conflict do nothing` makes the second
    /// insert nothing.
    #[tokio::test]
    async fn harvesting_a_block_twice_writes_it_once() {
        let Some(db) = db().await else {
            eprintln!("SKIPPED: CHAIN_DATABASE_URL not set");
            return;
        };
        let block = fresh_base(&db).await;
        let events = vec![
            at(block, 4, "ConfidentialAssets.SettlementCreated", 0xa1),
            at(block, 9, "ConfidentialAssets.SenderAffirmed", 0xa1),
        ];

        assert_eq!(count_at(&db, block).await, 0, "the range must start empty");
        let first = commit_block(&db, block, &events).await.expect("first");
        assert_eq!(first, 2, "both events are new the first time");

        let second = commit_block(&db, block, &events).await.expect("second");
        assert_eq!(
            second, 0,
            "the second harvest of the same block must write nothing"
        );
        assert_eq!(
            count_at(&db, block).await,
            2,
            "and the table must not have grown"
        );
    }

    /// THE CURSOR COMMITS WITH ITS HARVEST, OR NEITHER DOES.
    ///
    /// Ruling 24's central claim, tested by making the cursor half fail while the
    /// harvest half would have succeeded: a negative cursor block violates
    /// `chain_watcher_cursor_block_positive`, and the events — perfectly valid on
    /// their own — must not survive it.
    ///
    /// ATTEMPT-BASED, so rule 10 applies: if atomicity regresses, the rows
    /// PERSIST. The residue check is explicit below rather than left to a sweep,
    /// because nobody holds DELETE on an append-only table and a leftover row
    /// could not be cleaned up even if we wanted to.
    #[tokio::test]
    async fn a_failed_cursor_takes_the_harvest_down_with_it() {
        let Some(db) = db().await else {
            eprintln!("SKIPPED: CHAIN_DATABASE_URL not set");
            return;
        };
        let block = fresh_base(&db).await;
        let events = vec![at(block, 0, "ConfidentialAssets.ReceiverClaimed", 0xb2)];

        let err = commit_block(&db, -1, &events)
            .await
            .expect_err("a negative cursor must be refused");
        assert!(
            format!("{err:#}").contains("chain_watcher_cursor_block_positive"),
            "the refusal must come from the cursor's own CHECK: {err:#}"
        );

        assert_eq!(
            count_at(&db, block).await,
            0,
            "ZERO RESIDUE: the harvest must not survive a transaction whose cursor failed"
        );
    }

    /// THE CURSOR'S TWO PROPERTIES, IN ONE TEST BECAUSE IT IS A SINGLETON.
    ///
    /// An empty block still advances it — "consumed block N and found nothing"
    /// and "have not consumed block N" are different facts, and only an explicit
    /// cursor separates them. That separation is what gapless means, and
    /// gaplessness is what lets an unknown `leg_ref` be classified foreign.
    ///
    /// And it never rewinds — a backfill or retry may legitimately re-harvest an
    /// older block, and a frontier that moved backwards would silently re-consume
    /// everything between while looking like progress.
    #[tokio::test]
    async fn the_cursor_advances_on_empty_blocks_and_never_rewinds() {
        let Some(db) = db().await else {
            eprintln!("SKIPPED: CHAIN_DATABASE_URL not set");
            return;
        };
        let target = fresh_base(&db).await;

        let written = commit_block(&db, target, &[]).await.expect("empty block");
        assert_eq!(written, 0, "there was nothing to write");
        assert_eq!(
            cursor(&db).await.expect("read"),
            Some(target),
            "an empty block is still consumed, and the cursor must say so"
        );

        commit_block(&db, target - 100, &[]).await.expect("older");
        assert_eq!(
            cursor(&db).await.expect("read"),
            Some(target),
            "re-harvesting an older block must not move the frontier back"
        );
    }
}
