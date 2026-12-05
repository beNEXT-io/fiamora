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
use polymesh_api_client::EnumInfo as _;
use polymesh_api_client::{BlockHash, EventRecord};
use std::future::Future;
use std::time::{Duration, Instant};
use uuid::Uuid;

/// The runtime's event enum, named through the public door: the codegen's
/// `RuntimeEvent` is private, but `ChainApi` carries it as an associated type,
/// and `block_events` returns records of exactly this.
pub type RuntimeEvent = <crate::Api as polymesh_api_client::ChainApi>::RuntimeEvent;

/// WHERE THE WATCHER READS BLOCKS FROM.
///
/// A trait so the scan can be driven without a node (C54, P33a): the count of
/// node reads a cycle costs, and which blocks cost a time read, are properties
/// of the LOOP, and a loop that could only run against a socket could only be
/// measured against one. Production implements it for `Api`; a test writes its
/// own over a fake chain. No test double lives here.
///
/// `live()` is the one concession to tier 2: the classifier's live arm probes
/// pallet storage through the real `Api`, and a source with no node says
/// `None`, which the classifier already treats as "no live storage" (ruling 34).
pub trait BlockSource {
    /// The finalized head: its hash and its number.
    fn finalized_head(&self) -> impl Future<Output = Result<(BlockHash, i64)>> + Send;
    /// A block's hash, or `None` if this node cannot give it.
    fn hash_at(&self, number: u32) -> impl Future<Output = Result<Option<BlockHash>>> + Send;
    /// A block's events.
    fn events_at(
        &self,
        hash: BlockHash,
    ) -> impl Future<Output = Result<Vec<EventRecord<RuntimeEvent>>>> + Send;
    /// The block's own clock: `Timestamp::Now` at that block's hash, in
    /// milliseconds since the epoch (the runtime's `Moment`). Asked ONLY for
    /// blocks that keep at least one event (P33a, R44).
    fn time_at(&self, hash: BlockHash) -> impl Future<Output = Result<Option<i64>>> + Send;
    /// The runtime spec in force in the state AFTER this block — what
    /// `state_getRuntimeVersion(hash)` answers. A block is executed by the
    /// runtime of its PARENT's state, so the spec that executed block `b` is
    /// `runtime_at(hash(b - 1))`; the block that carries an upgrade reports
    /// the new spec here while having executed under the old one (PR 9b, §1).
    fn runtime_at(&self, hash: BlockHash) -> impl Future<Output = Result<u32>> + Send;
    /// The live node, for the classifier's storage probe. `None`: no node.
    fn live(&self) -> Option<&crate::Api>;
}

impl BlockSource for crate::Api {
    async fn finalized_head(&self) -> Result<(BlockHash, i64)> {
        use crate::ChainApi as _;
        let hash = self
            .client()
            .get_finalized_block()
            .await
            .context("read the finalized head")?;
        let number = self
            .client()
            .get_block_header(Some(hash))
            .await
            .context("read the finalized head's header")?
            .context("the finalized head has no header")?
            .number;
        Ok((hash, i64::from(number)))
    }

    async fn hash_at(&self, number: u32) -> Result<Option<BlockHash>> {
        use crate::ChainApi as _;
        self.client()
            .get_block_hash(number)
            .await
            .context("resolve a block hash")
    }

    async fn events_at(&self, hash: BlockHash) -> Result<Vec<EventRecord<RuntimeEvent>>> {
        use crate::ChainApi as _;
        self.block_events(Some(hash))
            .await
            .context("read a block's events")
    }

    async fn time_at(&self, hash: BlockHash) -> Result<Option<i64>> {
        let moment = self
            .query_at(hash)
            .timestamp()
            .now()
            .await
            .context("read Timestamp::Now at the block")?;
        Ok(Some(
            i64::try_from(moment).context("the block's timestamp does not fit an i64")?,
        ))
    }

    async fn runtime_at(&self, hash: BlockHash) -> Result<u32> {
        use crate::ChainApi as _;
        Ok(self
            .client()
            .get_block_runtime_version(Some(hash))
            .await
            .context("read the runtime version at the block")?
            .context("the node returned no runtime version for the block")?
            .spec_version)
    }

    fn live(&self) -> Option<&crate::Api> {
        Some(self)
    }
}

/// A chain `Moment` (milliseconds since the epoch) as a timestamp, or `None`
/// for a value the calendar cannot hold.
pub fn moment_to_datetime(ms: i64) -> Option<chrono::DateTime<chrono::Utc>> {
    chrono::DateTime::<chrono::Utc>::from_timestamp_millis(ms)
}

/// HOW A CONNECT IS RETRIED — P30. Bounded, doubling from `base`.
///
/// Five attempts two, four, eight and sixteen seconds apart is thirty seconds
/// of patience: longer than a node's restart, shorter than an operator's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Backoff {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub attempts: u32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub base: Duration,
}

impl Backoff {
    /// The watcher's policy.
    pub const WATCH: Backoff = Backoff {
        attempts: 5,
        base: Duration::from_secs(2),
    };

    /// How long to wait after the `attempt`th failure (1-based).
    pub fn delay_after(self, attempt: u32) -> Duration {
        self.base * 2u32.saturating_pow(attempt.saturating_sub(1))
    }
}

/// CONNECT, AND RETRY A FAILURE WITH BOUNDED BACKOFF — P30.
///
/// The watcher used to open a fresh connection per cycle and propagate the
/// first failure, so the runbook's hand loop (`watch-once || break`) stopped on
/// a single connect timeout — the 25761283 break the charter names. A timeout
/// is a moment, not a verdict; this asks again, a bounded number of times, and
/// says each time that it is doing so.
///
/// `connect`, `sleep` and `report` are injected so the policy is provable
/// without a socket or a clock: the test hands in a connector that fails, a
/// sleeper that records what it was asked to wait, and reads the lines back.
pub async fn retry_connect<T, C, F, S, SF>(
    policy: Backoff,
    what: &str,
    mut connect: C,
    mut sleep: S,
    mut report: impl FnMut(&str),
) -> Result<T>
where
    C: FnMut() -> F,
    F: Future<Output = Result<T>>,
    S: FnMut(Duration) -> SF,
    SF: Future<Output = ()>,
{
    let mut attempt = 1u32;
    loop {
        match connect().await {
            Ok(t) => return Ok(t),
            Err(e) if attempt < policy.attempts => {
                let delay = policy.delay_after(attempt);
                report(&format!(
                    "{what}: connect failed (attempt {attempt} of {}), retrying in {}s — {e:#}",
                    policy.attempts,
                    delay.as_secs()
                ));
                sleep(delay).await;
                attempt += 1;
            }
            Err(e) => {
                return Err(e.context(format!(
                    "{what}: connect failed on every one of {} attempts — the node stayed \
                     unreachable",
                    policy.attempts
                )));
            }
        }
    }
}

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

/// The two settlement-level kinds; the other eight are per-leg.
///
/// NO LONGER STEERS THE DECODER. It once did — the byte-offset version chose
/// between a `SettlementRef` and a `LegRef` by consulting this list, so
/// misclassifying a kind read a memo's length prefix as a leg id. The typed
/// decoder destructures the variant instead, which makes that whole class of
/// error unrepresentable rather than merely tested for. Kept because the
/// distinction is real and downstream readers use it.
pub const SETTLEMENT_LEVEL_KINDS: [&str; 2] = [
    "ConfidentialAssets.SettlementCreated",
    "ConfidentialAssets.SettlementStatusUpdated",
];

/// THE ROSTER, CHECKED AGAINST THE METADATA IT CLAIMS TO DESCRIBE — P27.
///
/// # What is asserted, and what is not (F2)
///
/// Production keys on NAMES: `harvest_block` keeps a record when its
/// `as_name()` is in `SETTLEMENT_KINDS`. A renamed event therefore stops
/// matching and is never harvested — silently, forever, with every count on
/// every surface still adding up. That is the exposure, so the roster is
/// asserted against the vendored metadata's event list at boot, and a name the
/// metadata does not carry is a refusal before any command runs.
///
/// Variant NUMBERS are not asserted in production. The typed decoder tracks a
/// renumber on its own (`#[codec(index = …)]` is emitted from the metadata), so
/// a number check here would guard a risk that is not there. The numbers ARE
/// pinned for the tests, whose fixtures build event bytes by hand — that is
/// `index_of`, and P28's test reads it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Roster {
    /// How many roster names the metadata carries. Equal to `total` whenever
    /// this struct exists at all — a missing name is an error, not a count.
    pub present: usize,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub total: usize,
    /// The vendored artifact's spec version, so the line says WHICH metadata.
    pub spec_version: u32,
    /// The pallet's index in the runtime event enum — the first byte of every
    /// event it emits. The test fixtures type this by hand; P28 pins it.
    pub pallet_index: u8,
    /// `(roster name, variant index)`, in roster order — the second byte.
    pub index_of: Vec<(&'static str, u8)>,
}

impl Roster {
    /// The boot line: `roster       : 10 of 10 present in metadata 8001000`.
    pub fn line(&self) -> String {
        format!(
            "roster       : {} of {} present in metadata {}",
            self.present, self.total, self.spec_version
        )
    }
}

/// The roster, checked. What the boot prologue runs.
pub fn roster_check() -> Result<Roster> {
    roster_check_for(&SETTLEMENT_KINDS)
}

/// As `roster_check`, for a roster the caller names — so the refusal has a test
/// that does not need the metadata to be wrong.
pub fn roster_check_for(kinds: &[&'static str]) -> Result<Roster> {
    let vendored = crate::metadata::VendoredMetadata::load()?;
    let events = crate::metadata::vendored_events(PALLET)?.with_context(|| {
        format!(
            "REFUSING: pallet {PALLET} is not in the vendored metadata (spec {}) — the \
             roster and the runtime have drifted",
            vendored.spec_version
        )
    })?;

    let mut index_of = Vec::with_capacity(kinds.len());
    for kind in kinds {
        let variant = kind
            .strip_prefix(PALLET)
            .and_then(|rest| rest.strip_prefix('.'))
            .with_context(|| format!("roster entry {kind:?} is not a {PALLET} event name"))?;
        match events.variants.iter().find(|(name, _)| name == variant) {
            Some((_, index)) => index_of.push((*kind, *index)),
            None => {
                let listed: Vec<&str> = events.variants.iter().map(|(n, _)| n.as_str()).collect();
                anyhow::bail!(
                    "REFUSING: {kind} is not in the vendored metadata — the roster and the \
                     runtime have drifted. Metadata {} lists {PALLET} events: {}. A renamed \
                     event would otherwise stop being harvested with every count still adding \
                     up; fix the roster, or re-vendor and read what the chain now calls it.",
                    vendored.spec_version,
                    listed.join(", ")
                );
            }
        }
    }

    Ok(Roster {
        present: index_of.len(),
        total: kinds.len(),
        spec_version: vendored.spec_version,
        pallet_index: events.pallet_index,
        index_of,
    })
}

/// One harvested event, in the chain's own coordinates.
///
/// `payload` is the SCALE encoding of the runtime event, unaltered — the fact,
/// as distinct from our reading of it. Ruling 24: an event we do not yet
/// understand is still an event we hold.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Harvested {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub block_number: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub event_index: i32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub kind: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub settlement_ref: [u8; 32],
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub leg_id: Option<i32>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub payload: Vec<u8>,
}

/// THE CHAIN'S OWN EVENT, TYPED — the channel the system uses.
///
/// `crate::polymesh::types::runtime::events::ConfidentialAssetsEvent`. The
/// codegen puts the variants here, publicly; the identical-looking
/// `crate::api::revive::...` paths are private, which is what an earlier reading
/// of this crate concluded was the whole story. It was not: decoding a harvested
/// payload back into this enum and DESTRUCTURING it is available, and it is
/// strictly better than reading fields at byte offsets — a renamed or reordered
/// field becomes a compile error instead of a silent misread.
pub type ChainEvent = crate::polymesh::types::runtime::events::ConfidentialAssetsEvent;

/// Decodes a harvested payload back into the chain's own typed event.
///
/// The payload is the SCALE encoding of the OUTER `RuntimeEvent`, so this decodes
/// that and takes the ConfidentialAssets arm. An event from another pallet is a
/// programming error rather than a data one — nothing else is ever harvested.
pub fn typed_event(payload: &[u8]) -> Result<ChainEvent> {
    use crate::polymesh::types::runtime::RuntimeEvent;
    let outer = <RuntimeEvent as Decode>::decode(&mut &payload[..])
        .context("a harvested payload did not decode as a runtime event")?;
    match outer {
        RuntimeEvent::ConfidentialAssets(inner) => Ok(inner),
        other => anyhow::bail!(
            "a harvested payload decoded to a {} event, which the watcher never records",
            other.as_name()
        ),
    }
}

/// Pulls the settlement reference (and leg, where there is one) out of an
/// event's payload, THROUGH THE TYPED PATH.
///
/// # Typed, not offsets
///
/// An earlier version walked the SCALE bytes: skip two discriminants, decode a
/// `SettlementRef` or `LegRef`. It worked and it was tested — but it rested on
/// the field ORDER holding, which no compiler was checking. This destructures
/// the generated enum instead, so a variant that gains a field, loses one, or
/// reorders them stops the build rather than yielding a plausible wrong answer.
pub fn coordinates_of(_kind: &str, payload: &[u8]) -> Result<([u8; 32], Option<i32>)> {
    use ChainEvent as E;
    let settlement = |r: &crate::polymesh::types::polymesh_dart::bp::leg::SettlementRef| r.0;
    let leg = |r: &crate::polymesh::types::polymesh_dart::bp::leg::LegRef| {
        (r.settlement.0, Some(i32::from(r.leg_id)))
    };

    Ok(match &typed_event(payload)? {
        E::SettlementCreated { settlement_ref, .. } => (settlement(settlement_ref), None),
        E::SettlementStatusUpdated { settlement_ref, .. } => (settlement(settlement_ref), None),
        E::SenderAffirmed { leg_ref } => leg(leg_ref),
        E::ReceiverAffirmed { leg_ref } => leg(leg_ref),
        E::MediatorAffirmed { leg_ref, .. } => leg(leg_ref),
        E::MediatorRejected { leg_ref, .. } => leg(leg_ref),
        E::SenderCounterUpdated { leg_ref } => leg(leg_ref),
        E::SenderAffirmationReverted { leg_ref } => leg(leg_ref),
        E::ReceiverAffirmationReverted { leg_ref } => leg(leg_ref),
        E::ReceiverClaimed { leg_ref } => leg(leg_ref),
        other => anyhow::bail!(
            "harvested {} carries no settlement coordinates — the vocabulary and this \
             decoder disagree about what is worth holding",
            other.as_name()
        ),
    })
}

/// THE LEGS OF A HARVESTED `SettlementCreated` — replay's only source.
///
/// `SettlementLegs` storage is cleaned up at finalization, so for any SETTLED
/// account the chain has forgotten the ciphertext every affirmation and claim
/// proof is built against. This payload is where it still exists, which is what
/// makes the verbatim harvest necessary rather than merely tidy.
///
/// Two moments, two sources, no contradiction: at ACT time the settlement is
/// live and the chain is authoritative; at REPLAY time the chain has forgotten.
pub fn legs_of(payload: &[u8]) -> Result<Vec<Vec<u8>>> {
    match typed_event(payload)? {
        ChainEvent::SettlementCreated { legs, .. } => {
            Ok(legs.into_iter().map(|l| l.encode()).collect())
        }
        other => anyhow::bail!(
            "only SettlementCreated carries legs; this is a {}",
            other.as_name()
        ),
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

/// THE TWO EVENTS WORTH A LINE THOUGH NOT OURS (chain chore 7, stop 2 (c)).
///
/// Spec 8002000 appends five events to the pallet and adds `WorkerModules`;
/// every one is seen and not ours — `harvest_block` keeps the ten settlement
/// kinds and passes over the rest uncounted, as it always has. Two of them are
/// how the chain will say Polymesh opened a role: `RequiredClaimSet` and
/// `RequiredClaimRemoved` (the upgrade's migration blocks every role until Root
/// installs a claim). So the scan prints a line for each, in the record's own
/// words, and keeps nothing.
pub fn required_claim_lines<E>(
    block_number: i64,
    records: &[polymesh_api_client::EventRecord<E>],
) -> Vec<String>
where
    E: polymesh_api_client::EnumInfo + std::fmt::Debug,
{
    records
        .iter()
        .filter(|r| {
            matches!(
                r.event.as_name(),
                "ConfidentialAssets.RequiredClaimSet" | "ConfidentialAssets.RequiredClaimRemoved"
            )
        })
        .map(|r| format!("  polymesh: block {block_number} — {:?}", r.event))
        .collect()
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
    block_time: Option<chrono::DateTime<chrono::Utc>>,
) -> Result<u64> {
    let events = events.to_vec();
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let mut written = 0u64;
            for e in &events {
                // THE BLOCK'S OWN CLOCK rides with every row of the block (P33):
                // one read per kept block, the same value on each of its events.
                let r = sqlx::query(
                    "insert into chain_events
                         (block_number, event_index, kind, settlement_ref, leg_id, payload,
                          block_time)
                     values ($1, $2, $3, $4, $5, $6, $7)
                     on conflict (block_number, event_index) do nothing",
                )
                .bind(e.block_number)
                .bind(e.event_index)
                .bind(&e.kind)
                .bind(e.settlement_ref.to_vec())
                .bind(e.leg_id)
                .bind(&e.payload)
                .bind(block_time)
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

/// What a settlement turned out to be. Ruling 24's two tiers, plus the answer
/// that means "not ours".
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Classification {
    /// TIER 1 — ours by reference. We raised it, and the row proves it.
    Ours {
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        tenant_id: Uuid,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        settlement_id: Uuid,
    },
    /// TIER 2 — external, in one of our assets, found by decrypting a leg with
    /// our own seat key. R2's default-refuse pipeline owns it from here.
    External {
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        tenant_id: Uuid,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        chain_asset_id: Uuid,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        on_chain_asset_id: u32,
    },
    /// Neither. Other people's settlements are not ours to archive.
    Foreign,
    /// THE READ FAILED, and that is a state rather than a failure of ours.
    ///
    /// Tier 2 needs a leg to open. A `SettlementCreated` always carries its legs
    /// in the harvested payload, so it is always decidable without a chain read.
    /// Any OTHER event carries none and falls back to live `SettlementLegs`.
    ///
    /// # Absence and failure are different answers, and only one lands here
    ///
    /// An earlier draft of this doc said a read that "finds nothing" is
    /// undecided. The code has never done that and should not: `Ok(None)` is the
    /// chain ANSWERING — an observed absence — and it falls through to `Foreign`.
    /// Only a read that FAILS (`Err`) is undecided. Doc and code are aligned here
    /// deliberately, because a comment promising a graceful path the caller never
    /// gets is the exact species of defect ruling 34 was about.
    ///
    /// Treating an observed absence as foreign is safe on four legs, and the
    /// first is a condition rather than an argument:
    ///
    /// 1. THE CURSOR IS GAPLESS. Every block in our window is consumed, so a
    ///    settlement's `SettlementCreated` is always seen — and always decidable
    ///    from its own harvest. Were the cursor ever to gain a gap, a missed
    ///    creation would make its follow-ups look foreign, and this reasoning
    ///    would need revisiting with it.
    /// 2. Ours match tier 1 regardless, adoption included: the row is written
    ///    before the extrinsic exists.
    /// 3. An external settlement classified at its creation already has a row by
    ///    the time its follow-ups arrive, so those match tier 1 too.
    /// 4. A settlement past `Finalized` is beyond refusal anyway — rejection is
    ///    possible only while pending (DART), and nothing expires.
    ///
    /// # Why a failed read is kept rather than dropped
    ///
    /// The interpreter can defer it. Dropping would be unrecoverable if the
    /// settlement is one of ours by adoption whose ingest has not yet written its
    /// row; a foreign event kept is inert, and a real event dropped is gone.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Undecided { why: String },
}

/// The words for a leg of the previous format — one text for the cycle line,
/// the vantage table and the history's halt.
pub const PREVIOUS_FORMAT: &str =
    "a leg of the previous format (DART v0.1.0), read through `from_v0`";

/// A LEG OF THE PREVIOUS FORMAT, READ THROUGH (chain chore 7, stop 2 (b)).
///
/// v1.0.0's layout does not decode a v0.1.0 leg (`polymesh-dart@406b834`
/// `dart-bp/src/leg/old.rs` 188), and `LegEncrypted::from_v0` reads one with
/// `deserialize_compressed_exact` (`src/bp/encode.rs` 584–588): every curve
/// point validated and not one byte left over, converted to v1.0.0's layout.
/// `Some(converted)` for such a leg; `None` for a leg this build reads as it
/// stands, and for bytes that are neither — a corrupt leg stays the decode
/// failure it was, told apart by structure and not by length.
///
/// # Why read through rather than set aside (the review's finding 1)
///
/// v0.1.0 read these legs: a pre-upgrade settlement that opened under our
/// seat was `External` and kept, a stranger's was `Foreign`. The first draft
/// of this chore named and dropped every such leg — so a settlement of ours
/// that the watcher had not yet classified when the chain upgraded would have
/// been dropped, unrecoverably, where v0.1.0 kept it. Read through, every
/// opener (tier 2, the ingest, the leg rows, the vantage table) answers as
/// v0.1.0 did. The converted leg DECRYPTS; every affirmation proof over it is
/// rejected (`src/bp/leg.rs` 1516–1518) — so the one reader that would build
/// on it, the history's replay, refuses it by name (`prover_state`).
pub fn read_through(leg: &polymesh_dart::LegEncrypted) -> Option<polymesh_dart::LegEncrypted> {
    if leg.decode().is_ok() {
        return None;
    }
    leg.from_v0().ok().map(|(converted, _, _)| converted)
}

/// Is this a leg of the previous format? — [`read_through`]'s question alone.
pub fn is_previous_format(leg: &polymesh_dart::LegEncrypted) -> bool {
    read_through(leg).is_some()
}

/// TIER 1 — OURS BY REFERENCE, in one query.
///
/// Every settlement we originate has its `settlement_ref` in `chain_settlements`
/// BEFORE the extrinsic exists — C32's row-before-submit, which was built so a
/// lost acknowledgement could be adopted rather than duplicated, and pays off a
/// second time here. A ref that matches is ours by origin, and that covers the
/// adopted and the acknowledgement-lost alike.
///
/// O(1) per reference and no cryptography at all, which is the whole reason this
/// tier goes first: tier 2 costs a trial decryption per leg.
///
/// # Cross-tenant by necessity
///
/// A chain event carries no tenant, so this read cannot be inside `with_tenant`
/// — there is nothing yet to scope it to. `chain_settlements_service_discovery`
/// (migration 0037) is what makes it possible, SELECT-only and role-scoped, and
/// every write afterwards re-enters tenant scope with the tenant this read
/// returned. Measured before it existed: the service saw ZERO rows.
pub async fn classify_by_reference(
    db: &crate::db::ChainDb,
    refs: &[[u8; 32]],
) -> Result<std::collections::HashMap<[u8; 32], Classification>> {
    if refs.is_empty() {
        return Ok(std::collections::HashMap::new());
    }
    let owned: Vec<Vec<u8>> = refs.iter().map(|r| r.to_vec()).collect();

    let rows: Vec<(Vec<u8>, Uuid, Uuid)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select settlement_ref, tenant_id, id from chain_settlements
                      where settlement_ref = any($1)",
                )
                .bind(&owned)
                .fetch_all(&mut **tx)
                .await
                .context("tier 1: match settlement references")?;
                Ok(rows)
            })
        })
        .await?;

    let mut out = std::collections::HashMap::new();
    for (raw, tenant_id, settlement_id) in rows {
        let Ok(key) = <[u8; 32]>::try_from(raw.as_slice()) else {
            // The column has a 32-byte CHECK, so this is unreachable short of a
            // constraint regression — reported rather than silently skipped,
            // because a reference of the wrong width matches nothing forever.
            anyhow::bail!(
                "a stored settlement reference is {} bytes, not 32",
                raw.len()
            );
        };
        out.insert(
            key,
            Classification::Ours {
                tenant_id,
                settlement_id,
            },
        );
    }
    Ok(out)
}

/// What tier 2 needs to try, read from our own catalogue at scan time.
///
/// Ruling 24: "a limit read beats a belief". Both fields come from the database
/// rather than from a constant, because both are facts about what we have
/// actually issued and both move when we issue more.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeatCatalogue {
    /// The key indices our seats occupy across every asset we have tokenized.
    ///
    /// In practice this is `{0}` — `create_asset` puts one platform key at index
    /// 0 holding both the mediator and the auditor role, costing one of the two
    /// available slots. It is READ rather than written as `0` because the rider
    /// says the seat is read, and because an asset created differently would
    /// otherwise be invisible to the watcher with nothing to notice.
    pub key_indices: Vec<usize>,
    /// THE INDICES WHERE OUR SEAT IS REGISTERED AS MEDIATOR (chain chore 7) —
    /// `chain_asset_seats` where `is_mediator`. At v1.0.0 a leg that reveals
    /// its asset id carries no mediator entry: its mediators are the asset's
    /// registered affirmation keys, held by the chain (`LegMediators`), not
    /// the leg. So the crate's decryption can only answer `auditor n` for such
    /// a leg (`polymesh-dart@406b834` `src/bp/leg.rs` 1630–1643), and the
    /// seat's line names the role our registration gives it at that index.
    pub mediator_indices: Vec<usize>,
    /// The highest on-chain asset id we have issued.
    ///
    /// Bounds the decryption's search for the asset id. Too low and our own legs
    /// stop decrypting; too high and every foreign leg costs more to reject. It
    /// is `max(on_chain_asset_id)` over our assets — the smallest bound that
    /// cannot exclude one of ours.
    pub max_asset_id: Option<u32>,
    /// EACH ASSET WE ISSUED AND ITS SUPPLY (PR 11, item 5(b); R25) — the
    /// on-chain id to the total the chain reported for it at the mint
    /// (`chain_assets.chain_total_supply`, C48a), or the supply the operator
    /// asked for where the chain's has not been read; both are columns of the
    /// chain tables this role already reads under 0037's discovery policy,
    /// never `platform`'s `assets`. Two uses: a REVEALED asset id not in this
    /// map is foreign and is skipped before any key is touched; an id in it
    /// bounds the amount search by its supply (no leg can carry more than the
    /// asset holds), and a hidden id by the largest of them. Too low a bound
    /// excludes our own legs — the test proves it — so the figure is read,
    /// never typed.
    pub supplies: std::collections::BTreeMap<u32, u64>,
}

impl SeatCatalogue {
    /// The largest supply we issued — the amount bound for a leg whose asset
    /// id is hidden; `None` when we issued nothing, and the search is then the
    /// crate's own limit (the case the fixtures without assets are in).
    pub fn max_supply(&self) -> Option<u64> {
        self.supplies.values().copied().max()
    }
}

/// Reads the catalogue tier 2 works from.
///
/// Cross-tenant, and necessarily so: the watcher does not yet know whose
/// settlement it is looking at — that is the question tier 2 answers. The two
/// discovery policies of migration 0037 are what permit it, SELECT-only.
pub async fn seat_catalogue(db: &crate::db::ChainDb) -> Result<SeatCatalogue> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let indices: Vec<i16> = sqlx::query_scalar(
                "select distinct seat_index from chain_asset_seats
                  where is_mediator or is_auditor
                  order by seat_index",
            )
            .fetch_all(&mut **tx)
            .await
            .context("read the seat indices we occupy")?;

            let mediators: Vec<i16> = sqlx::query_scalar(
                "select distinct seat_index from chain_asset_seats
                  where is_mediator
                  order by seat_index",
            )
            .fetch_all(&mut **tx)
            .await
            .context("read the seat indices where we are registered as mediator")?;

            let max_asset_id: Option<i64> = sqlx::query_scalar(
                "select max(on_chain_asset_id) from chain_assets
                  where on_chain_asset_id is not null",
            )
            .fetch_one(&mut **tx)
            .await
            .context("read the highest on-chain asset id we have issued")?;

            // THE SUPPLIES, FROM THE CHAIN TABLES (R25(i)): the chain's
            // reported total where it was read, the operator's figure where
            // not — never a platform column.
            let issued: Vec<(i64, i64)> = sqlx::query_as(
                "select on_chain_asset_id, coalesce(chain_total_supply, supply)
                   from chain_assets
                  where on_chain_asset_id is not null",
            )
            .fetch_all(&mut **tx)
            .await
            .context("read each issued asset's supply")?;
            let mut supplies = std::collections::BTreeMap::new();
            for (id, supply) in issued {
                supplies.insert(crate::widths::asset_id(id)?, crate::widths::tokens(supply)?);
            }

            Ok(SeatCatalogue {
                key_indices: indices
                    .into_iter()
                    .filter(|i| *i >= 0)
                    .map(|i| i as usize)
                    .collect(),
                mediator_indices: mediators
                    .into_iter()
                    .filter(|i| *i >= 0)
                    .map(|i| i as usize)
                    .collect(),
                max_asset_id: max_asset_id.map(crate::widths::asset_id).transpose()?,
                supplies,
            })
        })
    })
    .await
}

/// TIER 2 — EXTERNAL BY KEY. One trial decryption per leg, with our seat key.
///
/// Returns the cleartext leg if one of our seats can open it, which is the same
/// thing as "this settlement is in one of our assets": the asset tree's leaf
/// commits the asset id TOGETHER WITH its registered key set, so a leg in our
/// asset cannot be constructed without encrypting to our seat. The privacy path
/// and the enforcement path are the same membership proof.
///
/// # `key_index` is passed, never scanned
///
/// `try_decrypt_with_key` accepts `None` and will then "try all key indices
/// until one works" — a loop over somebody else's key set, on every foreign leg
/// on the chain. We know which seats are ours, so we say. `max_asset_id` is
/// passed for the same reason: it bounds the decryption's search, and the bound
/// comes from our own catalogue rather than from a guess.
///
/// # The pre-filter, before any key is touched (PR 11, item 5(b); R8, R25)
///
/// `prefilter` reads the leg's asset id where it is revealed — a decode, not
/// a decryption: a revealed id that is not one of ours is FOREIGN, and no key
/// is touched (this was the slow case: the crate's amount search for a
/// revealed id ran to its own limit before answering "not yours"); a revealed
/// id of ours bounds the amount search by that asset's supply; a hidden id
/// keeps the catalogue's asset-id bound and the largest supply we issued.
/// `max_amount` is the last argument since the pin moved to `76f766f`; v1.0.0
/// puts `affirmation_key` before `max_asset_id` (`polymesh-dart@406b834`
/// `src/bp/leg.rs` 1583–1590), the mediator's account key, which only turns
/// an answer of `auditor` into `mediator` — this takes the leg and drops the
/// role, so it passes `None`.
/// `is_party` is deliberately NOT called here: its auditor door is exactly
/// this filter, and it returns a role, not the leg — the DART team's answer
/// used once instead of twice (R25).
///
/// A leg of the previous format is READ THROUGH first ([`read_through`]), so
/// every caller — tier 2, the ingest, the leg rows, the history — opens a
/// pre-upgrade leg as v0.1.0 did. Which of them may BUILD on what it opened is
/// each caller's question: the history's replay may not, and says so.
pub fn try_open_leg(
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &SeatCatalogue,
    leg: &polymesh_dart::LegEncrypted,
) -> Option<polymesh_dart::Leg> {
    let converted = read_through(leg);
    let leg = converted.as_ref().unwrap_or(leg);
    let max_amount = match prefilter(catalogue, leg) {
        Ok(Prefilter::Try { max_amount }) => max_amount,
        // A foreign asset, or bytes that do not decode: nothing to open. The
        // watcher names the decode failure before it reaches here; the other
        // callers open legs the harvest already decoded.
        Ok(Prefilter::ForeignAsset(_)) | Err(_) => return None,
    };
    for index in &catalogue.key_indices {
        // A leg we cannot open is the ORDINARY case — most traffic on a public
        // chain is not ours — so a failure here is not logged and not an error.
        // It is the answer "not ours", which is what tier 2 exists to give.
        if let Ok((opened, _role)) =
            leg.try_decrypt_with_key(seat, Some(*index), None, catalogue.max_asset_id, max_amount)
        {
            return Some(opened);
        }
    }
    None
}

/// What the pre-filter decided about a leg, from its revealed asset id alone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Prefilter {
    /// The asset id is revealed and is not one we issued: skipped, no key touched.
    ForeignAsset(u32),
    /// Worth a trial, with the amount bound the catalogue gives it.
    Try {
        /// The asset's supply for a revealed id of ours; the largest supply we
        /// issued for a hidden id; `None` when we issued nothing.
        max_amount: Option<u64>,
    },
}

/// The pre-filter (see `try_open_leg`): the revealed asset id against the
/// catalogue. `Err` is the leg's own decode failing — the watcher names it.
pub fn prefilter(
    catalogue: &SeatCatalogue,
    leg: &polymesh_dart::LegEncrypted,
) -> std::result::Result<Prefilter, polymesh_dart::Error> {
    Ok(match leg.asset_id()? {
        Some(id) => match catalogue.supplies.get(&id) {
            Some(supply) => Prefilter::Try {
                max_amount: Some(*supply),
            },
            None => Prefilter::ForeignAsset(id),
        },
        None => Prefilter::Try {
            max_amount: catalogue.max_supply(),
        },
    })
}

/// THE OUTER CAP ON A TRIAL (rule 20 → a print; R8, R25(iii)). With the
/// pre-filter a trial should never spend it: a foreign revealed id never
/// starts one, a hidden id fails at the asset-id search in milliseconds, and
/// a leg of ours opens under its supply. A spent bound is therefore the
/// finding the cycle line names — `Undecided`. WHAT HAPPENS THEN, said
/// plainly (the G3 day-two review corrected a first draft that promised a
/// retry the watcher does not make): the block is harvested and the cursor
/// moves on — the harvest is the chain's word, whatever the classification —
/// and this cycle records no verdict for the event; the interpreter's ingest
/// is the second look, opening the leg under the same amount bounds, and its
/// refusal halts the pass by name. Vantage's ten seconds is the precedent.
///
/// IT PRESUMES THE BABY-STEPS TABLE IS BUILT. The first decryption of a
/// process builds it (F-10-G0-1: 23–43 s under debug, ~1.2 s under
/// release), and a trial that paid for it would spend this bound on the
/// table and call a leg of ours `Undecided`. The prologue's warm-up pays it
/// before any cycle for every decrypting command (`bench::warm_up`, the
/// `baby-steps table:` line); a test that reaches this bound warms it the
/// same way (`warm_baby_steps`) — the first draft of the recorded-reads
/// test did not, and its leg of ours read "no answer within 10 s".
pub const TIER2_BOUND: Duration = Duration::from_secs(10);

/// A bounded trial's answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Trial<T> {
    /// The trial answered inside the bound.
    Answered(T),
    /// The bound was spent; the trial is abandoned on its own pool (two busy
    /// threads until the process ends — `vantage::bounded` says so).
    BoundSpent,
    /// The trial's thread ended without an answer — a refused spawn or a
    /// panic; not the bound, and told apart from it (the day-two review).
    Died,
}

/// Runs `trial` under `bound` on vantage's own pool — the same door the
/// vantage command's trials go through — so an abandoned trial starves no
/// later decryption on rayon's global pool.
pub fn bounded_trial<T: Send + 'static>(
    bound: Duration,
    trial: impl FnOnce() -> T + Send + 'static,
) -> Trial<T> {
    match crate::vantage::bounded(bound, trial) {
        crate::vantage::Bounded::Answered(answer) => Trial::Answered(answer),
        crate::vantage::Bounded::Spent => Trial::BoundSpent,
        crate::vantage::Bounded::Died => Trial::Died,
    }
}

/// The `Undecided` reason for a trial whose thread died — `vantage`'s words.
pub fn trial_died_why(kind: &str, block: i64, leg_id: u8) -> String {
    format!(
        "{kind} at block {block}: leg {leg_id} — {}",
        crate::vantage::trial_died()
    )
}

/// The `Undecided` reason for a spent bound — one text, tested by its words.
pub fn bound_spent_why(kind: &str, block: i64, leg_id: u8, bound: Duration) -> String {
    format!(
        "{kind} at block {block}: leg {leg_id} got no answer within {} s — the bound, not a \
         verdict; the trial is abandoned, the block is harvested and the cursor moves on, and \
         the interpreter's ingest is the second look",
        bound.as_secs_f64()
    )
}

/// Maps an opened leg's cleartext asset id back to whose asset it is.
///
/// The last step of tier 2: decryption says WHICH asset, this says WHOSE. Both
/// halves are needed before anything can be written, because every write from
/// here re-enters `with_tenant` and needs a tenant to enter with.
pub async fn owner_of_asset(
    db: &crate::db::ChainDb,
    on_chain_asset_id: u32,
) -> Result<Option<(Uuid, Uuid)>> {
    let id = i64::from(on_chain_asset_id);
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let row: Option<(Uuid, Uuid)> = sqlx::query_as(
                "select tenant_id, id from chain_assets where on_chain_asset_id = $1",
            )
            .bind(id)
            .fetch_optional(&mut **tx)
            .await
            .context("map an on-chain asset id back to its tenant")?;
            Ok(row)
        })
    })
    .await
}

/// What one scan cycle did. Printed by `serve`, so an operator can see the
/// watcher keeping up — or not — without reading the database.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ScanReport {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub from: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub to: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub blocks: u64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub harvested: u64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub ours: u64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub external: u64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub foreign: u64,
    /// Tier 2 could not decide — kept for the interpreter, never a halt.
    /// A rising count means the interpreter is behind the watcher.
    pub undecided: u64,
    /// Legs of the previous format (DART v0.1.0) tier 2 read through
    /// `from_v0` (chain chore 7, stop 2 (b); [`read_through`]) — classified
    /// as v0.1.0 would have classified them, and counted so the cycle line
    /// says how many pre-upgrade legs it met.
    pub previous_format: u64,
    /// Node round trips the cycle made (P31): two per block scanned, plus the
    /// head. Counted by the loop as it makes them, so the figure is what
    /// happened rather than what the loop is believed to do.
    pub node_reads: u64,
    /// Milliseconds spent in tier 2 — `classify_by_key`, the trial decryptions
    /// and the live reads — summed over the cycle (PR 10, item 11).
    pub tier2_ms: u64,
    /// Legs trial-decrypted under our seat this cycle.
    pub legs_tried: u64,
    /// Legs skipped at the decode — a revealed asset id not ours (5(b)).
    pub skipped_foreign: u64,
    /// Live storage reads tier 2 made this cycle for events carrying no legs.
    pub live_reads: u64,
    /// Wall-clock milliseconds the cycle took, head read to last commit.
    pub elapsed_ms: u64,
    /// Blocks whose time was read (P33a): exactly the blocks that kept an
    /// event. Counted as made, like `node_reads`, and included in it.
    pub time_reads: u64,
    /// Runtime reads the cycle made (PR 9b): the spec that executed the
    /// window's first block and its last, plus the binary search when they
    /// differ. Counted as made, and included in `node_reads` (their hash
    /// lookups count there too).
    pub runtime_reads: u64,
    /// Every runtime boundary this window crossed that both sides decode, in
    /// block order: the driver prints each once, because an absence is not a
    /// measurement (§2, condition 1; F-E1-1 for the plural).
    pub crossings: Vec<Crossing>,
    /// The command's own connect to the node, through the watcher's retry
    /// (PR 9b, 5(f)): milliseconds, measured around `retry_connect` by the
    /// driver. Zero when the source needed no connect (a test's fake chain).
    pub connect_ms: u64,
    /// The prologue's whole elapsed time — its runtime read is a second
    /// handshake on a runtime of its own, and on the public endpoint it timed
    /// out at 20 s thirteen times in a day (R-S5-conn). Measured by the
    /// prologue itself and read back by the driver; zero when none ran.
    pub prologue_ms: u64,
}

/// A runtime boundary inside a window: the first block executed under the
/// new spec, the two specs, and the spec whose bindings decode both sides.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Crossing {
    /// The first block executed under `new_spec`.
    pub first_new: i64,
    /// The spec that executed every block before it.
    pub old_spec: u32,
    /// The spec that executes it and everything after.
    pub new_spec: u32,
    /// The vendored spec — the bindings both sides decode with.
    pub vendored: u32,
}

impl Crossing {
    /// The one line a crossing prints (§2, condition 1): the first block
    /// executed under the new spec, both specs, and the decision.
    pub fn line(&self) -> String {
        format!(
            "runtime boundary: {} executed under {}; {} and before under {} — a \
             proven-compatible prior spec, decoding with vendored {}",
            self.first_new,
            self.new_spec,
            self.first_new - 1,
            self.old_spec,
            self.vendored
        )
    }
}

/// What a block's executing spec means for the scan (PR 9b, §2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SpecVerdict {
    /// The vendored spec: decode.
    Vendored,
    /// A prior spec on the proven list (`COMPATIBLE_PRIOR_SPECS`, each entry
    /// backed by its fixture and the equality test): decode with the vendored
    /// bindings.
    ProvenPrior,
    /// Neither: halt before the block. Never decode under a guess.
    Unknown,
}

/// The decision for one executing spec — pure, and the only place the
/// three-way answer is made.
pub fn spec_verdict(executing: u32, vendored: u32, proven_prior: &[u32]) -> SpecVerdict {
    if executing == vendored {
        SpecVerdict::Vendored
    } else if proven_prior.contains(&executing) {
        SpecVerdict::ProvenPrior
    } else {
        SpecVerdict::Unknown
    }
}

/// The halt's text (§2, condition 2): the block, the spec that executed it,
/// the vendored spec, and the fix. The driver's exit is non-zero, so a hand
/// loop's `|| break` ends on it; the cursor rests on the block before.
pub fn halt_line(block: i64, executing: u32, vendored: u32) -> String {
    format!(
        "HALTED: block {block} executed under runtime {executing} — neither vendored {vendored} \
         nor a proven-compatible prior spec; fix: vendor-metadata against {executing}, prove \
         the roster's layouts, commit both"
    )
}

/// THE WATCHER HALTED — one type for every halt (chain chore 3; addendum 1, B).
///
/// Four places halt the scan: a parent this node cannot give (the runtime
/// that executed a block is unreadable), a window whose first block executed
/// under a spec this build must not decode, a boundary into one mid-window,
/// and a block the node cannot give. Each said so in text alone, and `serve`
/// told a halt from an ordinary fault by finding `HALTED` in it. Now each
/// raises this, and `serve` asks the error what it is
/// (`downcast_ref::<WatchHalted>()`, which reaches through `.context` layers)
/// — the text is for people, never parsed.
///
/// `Display` is `line`, unchanged: every test that reads a halt by
/// `format!("{err}")` reads the same words.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchHalted {
    /// The block the watcher would not read — the halting block, NOT the one
    /// the cursor rests on: for a parent the node cannot give, the cursor is
    /// still at the window's start, wherever this block is. `serve` reads the
    /// cursor from its row.
    pub at: i64,
    /// `(executing, vendored)` where the halt is a runtime this build must not
    /// decode; `None` where it is a block or a parent the node cannot give.
    pub specs: Option<(u32, u32)>,
    /// The halt's own sentence — `HALTED: …`, the block, the spec where it
    /// knows one, and the fix.
    pub line: String,
}

impl std::fmt::Display for WatchHalted {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.line)
    }
}

impl std::error::Error for WatchHalted {}

/// A runtime this build must not decode, as a halt: the block, both specs,
/// and `halt_line`'s words.
fn runtime_halt(block: i64, executing: u32, vendored: u32) -> WatchHalted {
    WatchHalted {
        at: block,
        specs: Some((executing, vendored)),
        line: halt_line(block, executing, vendored),
    }
}

/// A window's plan, decided before any block is read: every boundary the
/// window holds that both sides decode (each printed by the driver, first and
/// once), and the block to halt at — the first executed under a spec this
/// build must not decode — with that spec.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct WindowPlan {
    /// The crossings, in block order.
    pub crossings: Vec<Crossing>,
    /// The first block executed under a spec that is neither vendored nor
    /// proven, and that spec.
    pub halt_at: Option<(i64, u32)>,
}

/// The spec that executed block `b`: the runtime in the state after its
/// parent. Two node reads — the parent's hash, then the runtime there — both
/// counted. A parent this node cannot give halts as an unavailable block does.
async fn executing_spec(source: &impl BlockSource, b: i64, report: &mut ScanReport) -> Result<u32> {
    let parent = u32::try_from(b - 1).context("a block's parent number does not fit a u32")?;
    report.node_reads += 1;
    let Some(hash) = source.hash_at(parent).await? else {
        return Err(WatchHalted {
            at: b,
            specs: None,
            line: format!(
                "HALTED: block {parent} (the parent of {b}) is not available from this node, so \
                 the runtime that executed {b} cannot be read. Point the watcher at an archive \
                 node; do NOT let it skip."
            ),
        }
        .into());
    };
    report.node_reads += 1;
    report.runtime_reads += 1;
    source
        .runtime_at(hash)
        .await
        .with_context(|| format!("read the runtime that executed block {b}"))
}

/// THE PLAN FOR A WINDOW (§2, and F-E1-1). The spec that executed `from` is
/// judged first — unknown halts at `from`, before any block. Then a loop: read
/// the spec that executed `to`; equal to the current one and the plan is done;
/// otherwise a binary search finds the first block executed under a DIFFERENT
/// spec and records the spec it actually observed there — never the window's
/// last, which may be two upgrades away — and that spec is judged: unknown
/// halts there, proven or vendored is a crossing, and the loop re-plans the
/// remainder from that block. A 250-block catch-up window can hold a hotfix
/// twenty-five minutes after an upgrade; a plan that assumed one boundary
/// decoded the middle spec's blocks under the last one's verdict. Every read
/// is counted; a failed read fails the plan, and the cycle with it: nothing is
/// consumed.
pub async fn plan_window(
    source: &impl BlockSource,
    from: i64,
    to: i64,
    vendored: u32,
    proven: &[u32],
    report: &mut ScanReport,
) -> Result<WindowPlan> {
    let mut plan = WindowPlan::default();
    let mut lo = from;
    let mut current = executing_spec(source, from, report).await?;
    if spec_verdict(current, vendored, proven) == SpecVerdict::Unknown {
        return Err(runtime_halt(from, current, vendored).into());
    }
    while lo < to {
        let last = executing_spec(source, to, report).await?;
        if last == current {
            break;
        }
        // The first block in (lo, to] executed under a spec other than
        // `current`: `l` executed under `current`, `h` under `h_spec`.
        let (mut l, mut h, mut h_spec) = (lo, to, last);
        while h - l > 1 {
            let mid = l + (h - l) / 2;
            let spec = executing_spec(source, mid, report).await?;
            if spec == current {
                l = mid;
            } else {
                h = mid;
                h_spec = spec;
            }
        }
        match spec_verdict(h_spec, vendored, proven) {
            SpecVerdict::Unknown => {
                plan.halt_at = Some((h, h_spec));
                break;
            }
            SpecVerdict::Vendored | SpecVerdict::ProvenPrior => {
                plan.crossings.push(Crossing {
                    first_new: h,
                    old_spec: current,
                    new_spec: h_spec,
                    vendored,
                });
                lo = h;
                current = h_spec;
            }
        }
    }
    Ok(plan)
}

impl ScanReport {
    /// The cost figure on the cycle line: measured, so the next number is a
    /// measurement and not a guess (P31).
    pub fn cost(&self) -> String {
        // THE TWO FIGURES THAT WERE INVISIBLE (PR 9b, 5(f)): the elapsed clock
        // starts at the head read, so neither the command's connect nor the
        // prologue's dial was ever on this line. Both branches carry them.
        // AND TIER 2's (PR 10, item 11): the time, the legs tried and the live
        // reads, on both branches — the external-cycle figure, measured.
        let tail = format!(
            "tier2 {} ms ({} legs tried, {} skipped foreign asset, {} live reads, bound {} s), \
             connect {} ms, prologue {} ms",
            self.tier2_ms,
            self.legs_tried,
            self.skipped_foreign,
            self.live_reads,
            TIER2_BOUND.as_secs(),
            self.connect_ms,
            self.prologue_ms
        );
        if self.blocks == 0 {
            return format!(
                "{} ms, {} node reads, {} time reads, {tail}",
                self.elapsed_ms, self.node_reads, self.time_reads
            );
        }
        format!(
            "{} ms, {} ms/block, {} node reads, {} time reads, {tail}",
            self.elapsed_ms,
            self.elapsed_ms / self.blocks,
            self.node_reads,
            self.time_reads
        )
    }
}

/// WHERE A WATCHER THAT HAS NEVER RUN SHOULD START.
///
/// Not block zero. Ruling 24 bounds the backfill at our own first recorded
/// activity, and `chain_evidence` knows it: every confirmed extrinsic we have
/// ever submitted wrote a row with its block number. Before that block there is
/// nothing of ours on the chain by definition, so scanning it would be reading
/// twenty-five million blocks of other people's traffic to find nothing.
///
/// No evidence at all means we have never submitted anything, so there is
/// nothing behind us and the watcher starts at the head.
pub async fn backfill_start(db: &crate::db::ChainDb, head: i64) -> Result<i64> {
    let first: Option<i64> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select min(block_number) from chain_evidence where block_number > 0",
                )
                .fetch_one(&mut **tx)
                .await
                .context("find our first recorded activity")?;
                Ok(v)
            })
        })
        .await?;
    Ok(first.unwrap_or(head))
}

/// ONE SCAN CYCLE — finalized blocks only, cursor-driven, bounded.
///
/// # Finalized only, which answers the reorg question by declining it
///
/// Polymesh finalizes under GRANDPA, and a finalized block cannot be
/// reorganized short of chain catastrophe. So rather than detecting and undoing
/// reorgs — into an append-only harvest, where undoing is not available — the
/// watcher consumes nothing that could still be reorganized. The cost is seconds
/// of lag, which this system already pays everywhere.
///
/// # Bounded per cycle
///
/// A watcher that has been down for a day must not try to consume a day in one
/// transaction. `max_blocks` caps the cycle; the cursor makes the next cycle
/// resume exactly where this one stopped, and each block commits with its own
/// cursor advance so a crash mid-catch-up loses at most one block's work.
pub async fn scan_once(
    db: &crate::db::ChainDb,
    source: &impl BlockSource,
    seat: &polymesh_dart::EncryptionKeyPair,
    max_blocks: u64,
) -> Result<ScanReport> {
    let started = Instant::now();
    // TWO ROUND TRIPS for the head: chain_getFinalizedHead, then its header.
    let (_, head) = source.finalized_head().await?;
    let head_reads = 2u64;

    let from = match cursor(db).await? {
        Some(c) => c + 1,
        None => backfill_start(db, head).await?,
    };
    if from > head {
        return Ok(ScanReport {
            from,
            to: head,
            node_reads: head_reads,
            elapsed_ms: elapsed_ms(started),
            ..Default::default()
        });
    }
    let to = head.min(from + i64::try_from(max_blocks).unwrap_or(i64::MAX) - 1);

    let mut report = scan_window(db, source, seat, from, to, head).await?;
    report.node_reads += head_reads;
    report.elapsed_ms = elapsed_ms(started);
    Ok(report)
}

fn elapsed_ms(since: Instant) -> u64 {
    u64::try_from(since.elapsed().as_millis()).unwrap_or(u64::MAX)
}

/// A BOUNDED HARVEST OF FINALIZED BLOCKS BY NUMBER, THE CURSOR UNTOUCHED
/// (PR 11, item 6, `harvest-range`; R2). The watcher's own path — `scan_window`
/// over an explicit `from..=to`, each block at the canonical hash for its
/// height (`hash_at`; a range this deep is finalized by depth), every event
/// classified as a cycle classifies it, every row written by `commit_block`
/// with its `on conflict (block_number, event_index) do nothing` — so a
/// re-harvest is idempotent by construction and a block the cursor has
/// already passed is written where the record lost it. THE CURSOR IS
/// UNTOUCHED BY CONSTRUCTION: `commit_block`'s advance is `greatest()`, so a
/// range below the cursor cannot lower it (the row's `updated_at` moves; its
/// `last_finalized_block` does not). Three refusals, in words, before a
/// block is read: no cursor at all (a cold database would take the range's
/// end as its cursor — that is `watch-once`'s cold start, not this); a range
/// reaching above the cursor (that is `watch-once`'s window; this backfills
/// below it); a range past the finalized head.
pub async fn harvest_range(
    db: &crate::db::ChainDb,
    source: &impl BlockSource,
    seat: &polymesh_dart::EncryptionKeyPair,
    from: i64,
    to: i64,
) -> Result<ScanReport> {
    admit_range(from, to, cursor(db).await?)?;
    let (_, head) = source.finalized_head().await?;
    admit_head(to, head)?;
    scan_window(db, source, seat, from, to, head).await
}

/// `harvest-range`'s refusals that need no node — PURE, so every arm has a
/// table row that can go red (rule 15; the G3 review found the no-cursor arm
/// reached by nothing while it guarded the hazard the command's doc names).
/// The cursor is passed in, not read, for the same reason: the one database
/// the tests share always has one.
pub(crate) fn admit_range(from: i64, to: i64, cursor: Option<i64>) -> Result<i64> {
    anyhow::ensure!(
        0 < from && from <= to,
        "harvest-range {from} {to}: the range must run forward from a positive block"
    );
    let Some(cursor) = cursor else {
        anyhow::bail!(
            "harvest-range refused: no watcher cursor — a cold database would take {to} as its \
             cursor and the watcher would start there. Run watch-once first; harvest-range \
             backfills below an existing cursor."
        );
    };
    anyhow::ensure!(
        to <= cursor,
        "harvest-range refused: the range reaches {to}, above the watcher's cursor {cursor} — \
         that is watch-once's window. harvest-range backfills below the cursor and leaves it \
         where it is."
    );
    Ok(cursor)
}

/// The one refusal that needs the node: a range past the finalized head.
/// Redundant while the cursor sits at or below the head, which is every
/// honest state — kept because a cursor above the head is exactly the
/// dishonest one, and the head is read anyway for the halt line.
pub(crate) fn admit_head(to: i64, head: i64) -> Result<()> {
    anyhow::ensure!(
        to <= head,
        "harvest-range refused: the range reaches {to}, past the finalized head {head}"
    );
    Ok(())
}

/// THE WINDOW ITSELF — `from..=to`, each block fetched, harvested, classified
/// and committed. Separated from `scan_once` so a test can drive exactly the
/// blocks it planted without the global cursor deciding where the window is.
///
/// `head` is only for the halt message. `node_reads` and `elapsed_ms` cover
/// this window alone; `scan_once` adds the head's reads on top.
pub async fn scan_window(
    db: &crate::db::ChainDb,
    source: &impl BlockSource,
    seat: &polymesh_dart::EncryptionKeyPair,
    from: i64,
    to: i64,
    head: i64,
) -> Result<ScanReport> {
    let started = Instant::now();
    let catalogue = seat_catalogue(db).await?;
    let mut report = ScanReport {
        from,
        to,
        ..Default::default()
    };

    // THE RUNTIME BOUNDARY, DECIDED BEFORE ANY BLOCK IS READ (PR 9b, §2).
    // Which spec executed the window's first block and its last; a boundary
    // inside it is found by binary search. A spec this build has no proof for
    // halts the scan before its first block — never a block decoded under a
    // guess — and the halt below leaves the cursor on the block before.
    let vendored = crate::metadata::VendoredMetadata::load()?.spec_version;
    let plan = plan_window(
        source,
        from,
        to,
        vendored,
        crate::metadata::COMPATIBLE_PRIOR_SPECS,
        &mut report,
    )
    .await?;
    report.crossings = plan.crossings;

    for block in from..=to {
        if let Some((halt, executing)) = plan.halt_at {
            if block == halt {
                return Err(runtime_halt(halt, executing, vendored).into());
            }
        }
        let number = u32::try_from(block).context("block number does not fit a u32")?;
        report.node_reads += 1;
        let Some(hash) = source.hash_at(number).await? else {
            // HALTS LOUD, never skips. A block the node cannot give us is either
            // beneath a pruning horizon or a node fault, and both mean the
            // harvest would acquire a GAP — which is exactly the thing ruling 23's
            // halt later blames on the watcher. Skipping would hide it.
            return Err(WatchHalted {
                at: block,
                specs: None,
                line: format!(
                    "HALTED: block {block} is not available from this node (finalized head is \
                     {head}). The cursor is beneath the node's retention horizon, or the node \
                     is faulty. Point the watcher at an archive node, or — if that block \
                     predates our first recorded activity — move the cursor forward \
                     deliberately. Do NOT let it skip: a gap in the harvest is a gap in the \
                     replay history."
                ),
            }
            .into());
        };

        report.node_reads += 1;
        let records = source
            .events_at(hash)
            .await
            .with_context(|| format!("read events for block {block}"))?;
        for line in required_claim_lines(block, &records) {
            println!("{line}");
        }
        let harvested = harvest_block(block, &records)?;
        report.blocks += 1;

        if harvested.is_empty() {
            // Still commits: the cursor must move, or the block is consumed again.
            // NO TIME READ (P33a): an empty block costs the two reads above and
            // nothing more.
            commit_block(db, block, &[], None).await?;
            continue;
        }

        let refs: Vec<[u8; 32]> = {
            let mut v: Vec<[u8; 32]> = harvested.iter().map(|h| h.settlement_ref).collect();
            v.sort_unstable();
            v.dedup();
            v
        };
        let known = classify_by_reference(db, &refs).await?;

        let mut keep = Vec::new();
        for event in harvested {
            let verdict = match known.get(&event.settlement_ref) {
                Some(c) => c.clone(),
                None => {
                    // TIER 2, TIMED AND COUNTED (PR 10, item 11) — its live reads
                    // through the seam at the finalized head, one head per block
                    // that needs one (the head read is a node read, counted).
                    let started = Instant::now();
                    let mut cost = Tier2Cost::default();
                    let live = match source.live() {
                        Some(api) => {
                            report.node_reads += 1;
                            Some(crate::reads::LiveReads::at_finalized(api).await?)
                        }
                        None => None,
                    };
                    let verdict =
                        classify_by_key(db, live.as_ref(), seat, &catalogue, &event, &mut cost)
                            .await?;
                    report.tier2_ms += elapsed_ms(started);
                    report.legs_tried += cost.legs_tried;
                    report.skipped_foreign += cost.skipped_foreign;
                    report.live_reads += cost.live_reads;
                    report.previous_format += cost.previous_format;
                    verdict
                }
            };
            match verdict {
                Classification::Ours { .. } => {
                    report.ours += 1;
                    keep.push(event);
                }
                Classification::External { .. } => {
                    report.external += 1;
                    keep.push(event);
                }
                // DROPPED UNRECORDED. Other people's settlements are not ours to
                // archive, and with a gapless cursor an unknown reference IS
                // foreign: every settlement of ours passed through tier 1 with a
                // row written before its extrinsic existed, so a reference we do
                // not hold is one we never raised.
                Classification::Foreign => report.foreign += 1,
                // KEPT AND COUNTED, NEVER A HALT — ruling 34. Tier 2 could not
                // decide, which is a state and not a failure. It is kept so the
                // interpreter can defer it: dropping would be unrecoverable if
                // this is one of ours by adoption whose ingest has not yet
                // written its row, while a foreign event kept is inert.
                //
                // LOUD, because a rising count means the interpreter is behind
                // the watcher and follow-up events are arriving before their
                // settlement's row exists.
                Classification::Undecided { why } => {
                    println!("  undecided: {why}");
                    report.undecided += 1;
                    keep.push(event);
                }
            }
        }

        // THE TIME READ, ONLY NOW — R44. A block that kept nothing (every event
        // foreign) reaches here with an empty `keep` and costs no extra read; a
        // block that kept something pays one read for all of its rows.
        let block_time = if keep.is_empty() {
            None
        } else {
            report.node_reads += 1;
            report.time_reads += 1;
            source
                .time_at(hash)
                .await
                .with_context(|| format!("read the time of block {block}"))?
                .and_then(moment_to_datetime)
        };
        report.harvested += commit_block(db, block, &keep, block_time).await?;
    }

    report.elapsed_ms = elapsed_ms(started);
    Ok(report)
}

/// WHAT TIER 2 COST, counted as it happens (PR 10, item 11 — the instrument).
///
/// `legs_tried` is every leg trial-decrypted under our seat; `live_reads` is
/// every storage read the classifier made because the event carried no legs
/// (`SettlementLegCount`, then `SettlementLegs` per leg). The cycle sums them
/// with the time and prints `tier2 <ms> (<n> legs tried, <k> live reads)` on
/// its cost tail — the figure paste 94 asked for (48–51 s against 3–8 s),
/// printed rather than believed.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Tier2Cost {
    /// Legs trial-decrypted under our seat.
    pub legs_tried: u64,
    /// Legs skipped at the decode: a revealed asset id that is not ours (5(b)).
    pub skipped_foreign: u64,
    /// Live storage reads made for an event that carried no legs.
    pub live_reads: u64,
    /// Legs of the previous format read through `from_v0` before the
    /// pre-filter (chain chore 7; [`read_through`]).
    pub previous_format: u64,
}

/// TIER 2, for one unmatched reference — FROM THE HARVESTED EVENT (ruling 34).
///
/// # The defect this replaced, because it is worth not repeating
///
/// This read the settlement's legs from LIVE `SettlementLegs` storage, and
/// `?`-propagated whatever came back. At the gate that read failed with
/// `parity-scale-codec: Not enough data to fill buffer`, and because the cursor
/// is GAPLESS the error wedged the watcher permanently on the stranger's block.
/// It bit only EXTERNAL settlements — ours match by reference in tier 1 and
/// never read a leg — which is why nothing caught it until the first live
/// external run.
///
/// # What that failure was NOT, since the first account of it was wrong
///
/// The obvious story was "the legs were cleaned up at finalization, so the read
/// hit an emptied key". It does not hold, on two counts. The stranger's
/// settlement was PENDING — created at Part 3.1, affirmed by nobody, and the
/// DART team confirm there is no expiry logic — so its legs were presumably in
/// storage the whole time. And an absent key surfaces here as `Ok(None)`, which
/// is why `unwrap_or(0)` exists; "not enough data to fill buffer" means bytes
/// CAME BACK and would not parse.
///
/// # What it was — known since chain chore 8 (14 November 2026)
///
/// The read that fails is the COUNT's, `SettlementLegCount` — addendum 10's
/// error names it — and the cause is the generated value type disagreeing with
/// the runtime, as this doc had guessed and left open until it was measured.
/// The chain stores the count as `Compact<u32>` (the pallet's `lib.rs`
/// 1418–1419 at `v8.2.0`), so one leg is the single byte `0x04`. `polymesh-api-codegen` 3.8.0
/// dropped the wrapper on storage values and generated a bare `u32`, and one
/// byte cannot fill four. So every live read of a count that EXISTED failed
/// on those bindings, and only an absent key read cleanly, as `None`. On Testnet, addendum 10's
/// harvest met it on 36 of 61 of other people's settlements; the other 25 were
/// absent. 3.9.1 keeps the wrapper and `LiveReads::settlement_leg_count`
/// unwraps it; `reads.rs`' test
/// `the_generated_leg_count_decodes_the_byte_the_chain_stores_for_one_leg`
/// decodes the chain's byte into the accessor's own type.
///
/// THE FIX STANDS FOR EVERY OTHER CAUSE, as it stood while this one was open.
/// The harvest really is the durable source — legs really are removed at
/// `Finalized`, DART-confirmed — and never halting the cursor on a failed read
/// is right whatever makes a read fail.
///
/// The limitation was documented and its consequence was not. A stated
/// limitation that the code turns into a hard error is worse than an unstated
/// one: the comment promises a graceful degradation the caller never gets.
///
/// # The durable source
///
/// A `SettlementCreated` payload carries its legs verbatim, permanently —
/// `legs_of` already extracts them, and the harvest already holds the payload.
/// Those are the legs offered to our seat. At ACT time the chain is
/// authoritative; at REPLAY time the chain has forgotten and the event is all
/// there is, which is the same reasoning the harvest itself rests on.
///
/// Any other event kind carries no legs and falls back to the live read.
///
/// # Exactly which failures degrade, because "never a halt" was too broad
///
/// The first version of this doc said the fallback could never halt. It could:
/// `settlement_leg_count` was made non-fatal while the per-leg read and the leg
/// decode kept their `?`. F2's species, in the commit that fixed F2 — which is
/// why the rule is now stated as a partition rather than a slogan.
///
/// * EVERY CHAIN-FACING FAILURE DEGRADES. The leg-count read, the per-leg read
///   and the decode of a leg into our own type all yield `Undecided` with the
///   error in the string. These are the chain telling us something we cannot
///   act on, and one settlement we cannot read must never stop the cursor for
///   every settlement behind it.
/// * OUR OWN DATABASE STILL HALTS. `owner_of_asset` is a read of our store, and
///   if that is failing, harvesting onward would write into a broken one. A halt
///   there is correct and is not what ruling 34 forbade.
/// * LOCAL CONVERSIONS STILL HALT — a settlement reference that will not encode
///   into the chain's own type, a leg count that will not fit a `u32`. Those are
///   our types disagreeing with themselves, which no retry and no deferral can
///   heal.
/// # The API is OPTIONAL, and that is the fix made structural
///
/// A `SettlementCreated` classifies from its harvested payload and must never
/// dial. Passing `None` is therefore a complete test of that property: if this
/// function ever regresses to reading live storage for a created event, there
/// is no handle to read it with and the test fails. A dead handle could not
/// prove this — `Api::new` refuses a dead port, so the test would skip, and a
/// test that opts out when its fixture is missing reports on the fixture.
pub async fn classify_by_key(
    db: &crate::db::ChainDb,
    reads: Option<&impl crate::reads::ChainReads>,
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &SeatCatalogue,
    event: &Harvested,
    cost: &mut Tier2Cost,
) -> Result<Classification> {
    let settlement_ref = &event.settlement_ref;

    // THE LEGS, DURABLY, when the event is the one that carries them.
    let harvested_legs: Option<Vec<Vec<u8>>> =
        if event.kind == "ConfidentialAssets.SettlementCreated" {
            match legs_of(&event.payload) {
                Ok(legs) => Some(legs),
                // A payload we cannot read is a finding, not a halt: the harvest
                // recorded it verbatim and a person can decode it later.
                Err(e) => {
                    return Ok(Classification::Undecided {
                        why: format!(
                            "SettlementCreated payload at block {} index {} did not decode: {e}",
                            event.block_number, event.event_index
                        ),
                    })
                }
            }
        } else {
            None
        };

    let live_count = match (&harvested_legs, reads) {
        (Some(_), _) => None,
        // NO HANDLE, NO READ. An event carrying no legs cannot be decided
        // without live storage, and without an API there is no live storage to
        // consult — undecided, never an error.
        (None, None) => {
            return Ok(Classification::Undecided {
                why: format!(
                    "{} at block {} carries no legs and no chain handle was available",
                    event.kind, event.block_number
                ),
            })
        }
        // THE PROBE ANSWERS "IS THIS SETTLEMENT STILL LIVE" AND NOTHING ELSE
        // (§6a, narrowed). A count of zero — or an absent key — used to fall
        // through to an empty loop and `Foreign`: a settlement whose legs the
        // chain had cleaned up at Finalized was DROPPED as somebody else's. It
        // is undecided, kept, and the interpreter's to defer.
        (None, Some(reads)) => match liveness({
            // THROUGH THE SEAM, AT THE FINALIZED HEAD (PR 10, item 11 — the
            // fold): the read the recorded stand-in answers for in tests.
            cost.live_reads += 1;
            reads
                .settlement_leg_count(settlement_ref)
                .await
                .map_err(|e| format!("{e:#}"))
        }) {
            Liveness::Live(count) => Some(count),
            Liveness::NotLive => {
                return Ok(Classification::Undecided {
                    why: format!(
                        "{} at block {} carries no legs and the chain holds none for its \
                         settlement — finalized (legs are removed then) or never created. Not \
                         decided from live storage; the reference is in the harvest.",
                        event.kind, event.block_number
                    ),
                });
            }
            // THIS IS THE WEDGE'S GRAVE — and what is buried here is the HALT,
            // not a diagnosis. The read failed. The cause the watcher met on
            // Testnet is known and fixed (codegen 3.8.0's bare `u32` for the
            // chain's `Compact<u32>`; see this function's doc), and others
            // remain possible. Whatever the cause, one settlement we cannot read
            // must not stop the cursor for every settlement after it.
            Liveness::Unreadable(e) => {
                return Ok(Classification::Undecided {
                    // THE OBSERVATION, NOT A CAUSE. This string is read by a
                    // person at 3am; testifying to a cleanup nobody observed
                    // would send them to the wrong place. Report what happened
                    // and name cleanup as one possibility among others.
                    why: format!(
                        "{} at block {} carries no legs, and reading live SettlementLegs \
                         failed: {e}. Cause unknown — the settlement may be finalized (legs \
                         are removed then), or the stored value may not decode into our \
                         generated type. The reference is in the harvest either way.",
                        event.kind, event.block_number
                    ),
                });
            }
        },
    };

    let count = match (&harvested_legs, live_count) {
        (Some(l), _) => u32::try_from(l.len()).context("leg count does not fit a u32")?,
        (None, Some(c)) => c,
        (None, None) => 0,
    };

    for leg_id in 0..count.min(u32::from(MAX_LEGS_CEILING)) {
        let id = u8::try_from(leg_id).context("leg id does not fit a u8")?;
        let encoded: Vec<u8> = match &harvested_legs {
            Some(legs) => legs[leg_id as usize].clone(),
            None => {
                let Some(reads) = reads else { continue };
                cost.live_reads += 1;
                // THE SECOND READ DEGRADES TOO — and the first version of this
                // fix forgot it. `settlement_leg_count` was made non-fatal while
                // THIS read kept its `?`, so a failure here still halted the
                // gapless cursor and the doc above still promised it could not.
                // That is F2's species exactly, introduced by the commit that
                // fixed F2. Ruling 34's rule is about the harvest path, not
                // about one call in it.
                match reads.settlement_leg(settlement_ref, id).await {
                    Ok(Some(encrypted)) => encrypted,
                    // An observed absence, mid-loop. The count said there were
                    // legs and this one is not there — odd, but the chain's
                    // answer, and the remaining legs may still decide it.
                    Ok(None) => continue,
                    Err(e) => {
                        return Ok(Classification::Undecided {
                            why: format!(
                                "{} at block {}: reading leg {id} of its settlement failed: {e}",
                                event.kind, event.block_number
                            ),
                        })
                    }
                }
            }
        };
        // AND THE DECODE. Bytes that will not parse into our type are the
        // gate's own symptom, and halting on them is the defect being fixed.
        let ours: polymesh_dart::LegEncrypted = match Decode::decode(&mut &encoded[..]) {
            Ok(leg) => leg,
            Err(e) => {
                return Ok(Classification::Undecided {
                    why: format!(
                        "{} at block {}: leg {id} did not decode into our LegEncrypted type: \
                         {e}. This is the shape of the failure that wedged the gate.",
                        event.kind, event.block_number
                    ),
                })
            }
        };
        // A LEG OF THE PREVIOUS FORMAT IS READ THROUGH (chain chore 7, stop 2
        // (b)) and counted: a pre-upgrade leg decodes as SCALE and not as
        // v1.0.0's layout, and `from_v0` converts it, so it is classified as
        // v0.1.0 classified it — a leg of ours kept, a stranger's foreign.
        let ours = match read_through(&ours) {
            Some(converted) => {
                cost.previous_format += 1;
                converted
            }
            None => ours,
        };

        // THE PRE-FILTER (5(b)): a revealed foreign id is skipped here, no key
        // touched and counted as such; a decode failure of the id is named.
        match prefilter(catalogue, &ours) {
            Ok(Prefilter::ForeignAsset(_)) => {
                cost.skipped_foreign += 1;
                continue;
            }
            Ok(Prefilter::Try { .. }) => {}
            Err(e) => {
                return Ok(Classification::Undecided {
                    why: format!(
                        "{} at block {}: leg {id}'s asset id did not decode: {e:?}",
                        event.kind, event.block_number
                    ),
                })
            }
        }
        cost.legs_tried += 1;
        // THE TRIAL, UNDER THE BOUND: cloned onto vantage's pool, so a trial
        // that spends the bound is abandoned there and this cycle goes on.
        let trial = {
            let seat = seat.clone();
            let catalogue = catalogue.clone();
            let ours = ours.clone();
            move || try_open_leg(&seat, &catalogue, &ours)
        };
        let opened = match bounded_trial(TIER2_BOUND, trial) {
            Trial::Answered(Some(opened)) => opened,
            Trial::Answered(None) => continue,
            Trial::BoundSpent => {
                return Ok(Classification::Undecided {
                    why: bound_spent_why(&event.kind, event.block_number, id, TIER2_BOUND),
                })
            }
            Trial::Died => {
                return Ok(Classification::Undecided {
                    why: trial_died_why(&event.kind, event.block_number, id),
                })
            }
        };
        let Some((tenant_id, chain_asset_id)) = owner_of_asset(db, opened.asset_id).await? else {
            // Our seat opened it but the asset is not in our catalogue. That
            // should be unreachable — the seat is per-asset — so it is reported
            // rather than quietly treated as foreign.
            anyhow::bail!(
                "a leg decrypted under our seat key names asset {} which is not in our \
                 catalogue — the seat and the catalogue disagree about what we issued",
                opened.asset_id
            );
        };
        return Ok(Classification::External {
            tenant_id,
            chain_asset_id,
            on_chain_asset_id: opened.asset_id,
        });
    }
    Ok(Classification::Foreign)
}

/// What the live leg-count probe is allowed to say — §6a's narrowing. It was a
/// number that drove the loop; it is a liveness answer with the count riding
/// along, and the two non-live answers are both `Undecided` upstream.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Liveness {
    /// The chain holds legs for the settlement: still live, this many.
    Live(u32),
    /// No legs in storage — finalized (they are removed then) or never created.
    NotLive,
    /// The read failed; the reason, as the client gave it.
    Unreadable(String),
}

/// The probe's raw answer into a liveness verdict. Pure, so the mapping has a
/// test without a node (the live arm itself is PR 9a's, see §6a).
pub fn liveness(count: Result<Option<u32>, String>) -> Liveness {
    match count {
        Ok(Some(n)) if n > 0 => Liveness::Live(n),
        Ok(_) => Liveness::NotLive,
        Err(e) => Liveness::Unreadable(e),
    }
}

/// A belt on the leg loop, not the authority.
///
/// The authority is `MaxSettlementLegs`, read from the chain's constants — this
/// only stops a corrupt or hostile leg count from spinning the loop. It is
/// deliberately above the chain's own limit so it can never be the thing that
/// refuses a legitimate settlement.
const MAX_LEGS_CEILING: u8 = 64;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::keys::{EnvMasterSeed, MasterKeySource as _};

    const MASTER: &str = "2222222222222222222222222222222222222222222222222222222222222222";

    /// The runtime event's own SCALE shape, assembled by hand so the decoder can
    /// be exercised with no chain: `[pallet_index, variant_index, fields…]`.
    ///
    /// 70 is `ConfidentialAssets`' index in the runtime's event enum. TYPED BY
    /// HAND, and pinned against the vendored metadata by
    /// `the_fixture_numbers_are_the_metadatas` (P28): if a runtime upgrade moves
    /// it, that test fails by name and number before any fixture here can pass
    /// against the wrong bytes.
    const CONFIDENTIAL_ASSETS_INDEX: u8 = 70;

    /// The ten variants the fixtures build bytes for, `(index, name)` — the
    /// numbers F2 keeps OUT of production and IN the tests. One table, so the
    /// pin below has one thing to compare with the metadata.
    const FIXTURE_VARIANTS: [(u8, &str); 10] = [
        (7, "ConfidentialAssets.SettlementCreated"),
        (8, "ConfidentialAssets.SenderAffirmed"),
        (9, "ConfidentialAssets.ReceiverAffirmed"),
        (10, "ConfidentialAssets.MediatorAffirmed"),
        (11, "ConfidentialAssets.MediatorRejected"),
        (12, "ConfidentialAssets.SenderCounterUpdated"),
        (13, "ConfidentialAssets.SenderAffirmationReverted"),
        (14, "ConfidentialAssets.ReceiverAffirmationReverted"),
        (15, "ConfidentialAssets.ReceiverClaimed"),
        (16, "ConfidentialAssets.SettlementStatusUpdated"),
    ];

    /// P28 — THE FIXTURES' NUMBERS ARE THE METADATA'S.
    ///
    /// A renumbered event is handled correctly by the typed decoder and WRONGLY
    /// by these fixtures, which would go on building bytes for the old variant
    /// and passing. This is the assertion that fails first.
    #[test]
    fn the_fixture_numbers_are_the_metadatas() {
        let roster = roster_check().expect("the roster is in the metadata");
        assert_eq!(
            roster.pallet_index, CONFIDENTIAL_ASSETS_INDEX,
            "the pallet index the fixtures type is not the metadata's"
        );
        let pinned: Vec<(&str, u8)> = FIXTURE_VARIANTS.iter().map(|(i, n)| (*n, *i)).collect();
        assert_eq!(
            roster.index_of, pinned,
            "a variant number the fixtures type is not the metadata's"
        );
    }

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

    // `RuntimeEvent` is the crate's public alias (see the module top): the tests
    // decode through the SAME type `block_events` returns, which is the point —
    // a guard that read anything else would be checking a stand-in.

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
        // The eight per-leg variants: FIXTURE_VARIANTS minus the two
        // settlement-level ones at either end.
        for (variant, kind) in FIXTURE_VARIANTS[1..9].iter().copied() {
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
        crate::gate::database_urls().map(|u| u.chain)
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
    ///
    /// `lane` SEPARATES CONCURRENT TESTS, and it is not optional. Two tests can
    /// compute the same base at the same moment — cargo runs them in parallel and
    /// the query is a snapshot, not a reservation — and then write to the same
    /// blocks. Measured: without lanes,
    /// `a_failed_cursor_takes_the_harvest_down_with_it` failed about one run in
    /// six, because another test's rows landed in the range its residue check
    /// counts, and the residue check then reported an atomicity failure that had
    /// not happened. A guard that cries wolf one time in six is worse than no
    /// guard: it teaches the reader to re-run.
    ///
    /// Lanes are 250 apart and the base steps by 1000, so lanes never overlap
    /// within a run and runs never overlap each other.
    async fn fresh_base(db: &crate::db::ChainDb, lane: i64) -> i64 {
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
                Ok(highest.unwrap_or(0).max(cursor.unwrap_or(0)) + 1_000 + lane * 250)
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

    /// REPROCESSING A BLOCK IS A NO-OP — C47, by construction.
    ///
    /// The same block harvested twice writes its rows once: not because the
    /// caller remembered to check, but because `(block_number, event_index)` is a
    /// coordinate on the chain and `on conflict do nothing` makes the second
    /// insert nothing.
    #[tokio::test]
    async fn harvesting_a_block_twice_writes_it_once() {
        let Some(db) = db().await else {
            return;
        };
        let block = fresh_base(&db, 0).await;
        let events = vec![
            at(block, 4, "ConfidentialAssets.SettlementCreated", 0xa1),
            at(block, 9, "ConfidentialAssets.SenderAffirmed", 0xa1),
        ];

        assert_eq!(count_at(&db, block).await, 0, "the range must start empty");
        let first = commit_block(&db, block, &events, None)
            .await
            .expect("first");
        assert_eq!(first, 2, "both events are new the first time");

        let second = commit_block(&db, block, &events, None)
            .await
            .expect("second");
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
            return;
        };
        let block = fresh_base(&db, 1).await;
        let events = vec![at(block, 0, "ConfidentialAssets.ReceiverClaimed", 0xb2)];

        let err = commit_block(&db, -1, &events, None)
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
            return;
        };
        // THE HIGHEST LANE, deliberately. This is the one test that asserts the
        // cursor's exact value, and the cursor is a singleton `greatest()`: any
        // concurrent test committing a higher block wins it. The fake-chain
        // scans (lanes 6 and 7) do exactly that, so this lane sits above them.
        let target = fresh_base(&db, 9).await;

        let written = commit_block(&db, target, &[], None)
            .await
            .expect("empty block");
        assert_eq!(written, 0, "there was nothing to write");
        assert_eq!(
            cursor(&db).await.expect("read"),
            Some(target),
            "an empty block is still consumed, and the cursor must say so"
        );

        commit_block(&db, target - 100, &[], None)
            .await
            .expect("older");
        assert_eq!(
            cursor(&db).await.expect("read"),
            Some(target),
            "re-harvesting an older block must not move the frontier back"
        );
    }

    // ── the two tiers, against a live database ─────────────────────────────
    //
    // EVERY QUERY IN THIS MODULE RUNS HERE. `sqlx::query` with a string literal
    // is not checked at compile time, so a wrong column name builds cleanly and
    // fails in production — `seat_index` was written as `slot_index` in the
    // first draft and nothing but this class of test would have caught it.

    async fn owner() -> Option<sqlx::PgPool> {
        let url = crate::gate::database_urls()?.owner;
        Some(sqlx::PgPool::connect(&url).await.expect("owner pool"))
    }

    /// A tenant with one tokenized asset, one seat and one settlement.
    async fn seed_tier_fixture(owner: &sqlx::PgPool, n: u8) -> (Uuid, [u8; 32], i64) {
        let f = |slot: u8| format!("11ffee00-{n:04}-4000-8000-{slot:012}");
        let (tenant, entity, asset) = (f(1), f(2), f(3));
        for t in [
            // ORDER IS THE FOREIGN KEYS' ORDER, children first. `chain_evidence`
            // joined this list when a test started planting one: without it the
            // sweep failed on `chain_assets` with an FK violation, which is the
            // sweep telling the truth about what it had not been told about.
            "chain_evidence",
            "chain_asset_seats",
            "chain_settlements",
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
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Tier Co',$2)")
            .bind(&tenant)
            .bind(format!("tier-24-{n}"))
            .execute(owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Tier Ltd','company','GB',$3)")
            .bind(&entity).bind(&tenant).bind(format!("TIER24{n:02}"))
            .execute(owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Tier Ordinaries','equity_share',500)",
        )
        .bind(&asset)
        .bind(&tenant)
        .bind(&entity)
        .execute(owner)
        .await
        .expect("asset");

        let on_chain = 7_000_i64 + i64::from(n);
        let chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,500,'complete',$4) returning id")
            .bind(&tenant).bind(&asset).bind(format!("ZZTIER{n:04}")).bind(on_chain)
            .fetch_one(owner).await.expect("chain asset");

        // The seat as `read_asset_back` records it: one key, both roles, index 0.
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1::uuid,$2::uuid,0,decode(repeat($3,32),'hex'),decode(repeat($3,32),'hex'),
                     true,true,now())",
        )
        .bind(&tenant)
        .bind(chain_asset)
        .bind(format!("{:02x}", 0x40 + n))
        .execute(owner)
        .await
        .expect("seat");

        let mut r = [0u8; 32];
        r[0] = 0x77;
        r[1] = n;
        let settlement_ref = r;
        sqlx::query(
            "insert into chain_settlements
                 (tenant_id,origin,settlement_ref,domain_state,chain_asset_id)
             values ($1::uuid,'external',$2,'pending',$3)",
        )
        .bind(&tenant)
        .bind(settlement_ref.to_vec())
        .bind(chain_asset)
        .execute(owner)
        .await
        .expect("settlement");

        (tenant.parse().unwrap(), settlement_ref, on_chain)
    }

    // ── P30: the connect, retried ─────────────────────────────────────────

    /// P30 — A CONNECT THAT KEEPS FAILING IS RETRIED, BOUNDED, DOUBLING.
    ///
    /// Injected connector, injected sleeper, no socket and no clock: the policy
    /// is the thing under test. Five attempts, waits of 2, 4, 8 and 16 seconds
    /// between them, one line per wait in the runbook's shape, and a final error
    /// that says how many times it asked.
    #[tokio::test]
    async fn a_connect_that_fails_is_retried_with_bounded_backoff() {
        let attempts = std::cell::Cell::new(0u32);
        let sleeps = std::cell::RefCell::new(Vec::new());
        let lines = std::cell::RefCell::new(Vec::new());

        let err = retry_connect::<(), _, _, _, _>(
            Backoff::WATCH,
            "watch",
            || {
                attempts.set(attempts.get() + 1);
                async { Err(anyhow::anyhow!("boom")) }
            },
            |d| {
                sleeps.borrow_mut().push(d.as_secs());
                async {}
            },
            |l| lines.borrow_mut().push(l.to_string()),
        )
        .await
        .expect_err("a node that never answers is an error in the end");

        assert_eq!(attempts.get(), 5, "bounded: exactly the policy's attempts");
        assert_eq!(
            *sleeps.borrow(),
            vec![2, 4, 8, 16],
            "doubling from two seconds"
        );
        assert_eq!(
            lines.borrow().len(),
            4,
            "one line per wait, none after the last failure"
        );
        assert_eq!(
            lines.borrow()[1],
            "watch: connect failed (attempt 2 of 5), retrying in 4s — boom"
        );
        let text = format!("{err:#}");
        assert!(text.contains("every one of 5 attempts"), "{text}");
        assert!(text.contains("boom"), "and carries the last error: {text}");
        assert!(
            !text.contains("HALTED"),
            "a dead node is not a watcher halt: {text}"
        );
    }

    /// … and a node that comes back stops the retrying where it is.
    #[tokio::test]
    async fn a_connect_that_recovers_stops_retrying() {
        let attempts = std::cell::Cell::new(0u32);
        let sleeps = std::cell::RefCell::new(Vec::new());
        let got = retry_connect(
            Backoff::WATCH,
            "watch",
            || {
                attempts.set(attempts.get() + 1);
                let n = attempts.get();
                async move {
                    if n < 3 {
                        Err(anyhow::anyhow!("not yet"))
                    } else {
                        Ok(n * 10)
                    }
                }
            },
            |d| {
                sleeps.borrow_mut().push(d.as_secs());
                async {}
            },
            |_| {},
        )
        .await
        .expect("the third attempt connects");
        assert_eq!(got, 30);
        assert_eq!(attempts.get(), 3);
        assert_eq!(*sleeps.borrow(), vec![2, 4]);
    }

    // ── P31: the cycle's cost, measured against a fake chain ──────────────

    /// A chain that exists only in this test: a window of blocks, most of them
    /// empty, one carrying a settlement of ours. It counts every read it is
    /// asked for, so the report's count has a second source to agree with.
    struct FakeChain {
        first: i64,
        head: i64,
        /// Block number → the SCALE bytes of each `EventRecord` in it.
        events: std::collections::BTreeMap<i64, Vec<Vec<u8>>>,
        calls: std::sync::atomic::AtomicU64,
        time_calls: std::sync::atomic::AtomicU64,
        /// `(base, upgrades)`: `runtime_at(hash(n))` — the POST-state of block
        /// `n` — answers the spec of the last `(U, spec)` with `U <= n`, else
        /// `base`. So each `U` is a block that carried an upgrade (executed
        /// under the spec before it), and `U + 1` is the first block executed
        /// under the new one. Several upgrades in one window are the point
        /// (F-E1-1). `None`: the vendored spec everywhere.
        runtime: Option<(u32, Vec<(i64, u32)>)>,
    }

    /// The fake chain's clock for block `n`: a fixed epoch plus the block.
    fn fake_moment(n: i64) -> i64 {
        1_600_000_000_000 + n
    }

    fn hash_of(n: i64) -> BlockHash {
        BlockHash::from_low_u64_be(u64::try_from(n).expect("a positive block number"))
    }

    impl FakeChain {
        fn count(&self, n: u64) {
            self.calls.fetch_add(n, std::sync::atomic::Ordering::SeqCst);
        }
    }

    impl BlockSource for FakeChain {
        async fn finalized_head(&self) -> Result<(BlockHash, i64)> {
            self.count(2);
            Ok((hash_of(self.head), self.head))
        }

        async fn hash_at(&self, number: u32) -> Result<Option<BlockHash>> {
            self.count(1);
            let n = i64::from(number);
            Ok((self.first..=self.head).contains(&n).then(|| hash_of(n)))
        }

        async fn events_at(&self, hash: BlockHash) -> Result<Vec<EventRecord<RuntimeEvent>>> {
            self.count(1);
            let n = i64::try_from(hash.to_low_u64_be()).expect("a block number");
            self.events
                .get(&n)
                .map(|recs| recs.iter().map(|b| decode_record(b)).collect())
                .unwrap_or_else(|| Ok(Vec::new()))
        }

        async fn time_at(&self, hash: BlockHash) -> Result<Option<i64>> {
            self.count(1);
            self.time_calls
                .fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            let n = i64::try_from(hash.to_low_u64_be()).expect("a block number");
            Ok(Some(fake_moment(n)))
        }

        async fn runtime_at(&self, hash: BlockHash) -> Result<u32> {
            self.count(1);
            let n = i64::try_from(hash.to_low_u64_be()).expect("a block number");
            Ok(match &self.runtime {
                None => {
                    crate::metadata::VendoredMetadata::load()
                        .expect("the committed record")
                        .spec_version
                }
                Some((base, upgrades)) => upgrades
                    .iter()
                    .rev()
                    .find(|(u, _)| *u <= n)
                    .map(|(_, spec)| *spec)
                    .unwrap_or(*base),
            })
        }

        fn live(&self) -> Option<&crate::Api> {
            None
        }
    }

    /// PR 11, item 6 — `harvest-range` BACKFILLS BELOW THE CURSOR AND LEAVES
    /// IT WHERE IT IS. A range of two blocks under the cursor, one carrying a
    /// `SettlementCreated` for OUR reference and the next its `SenderAffirmed`
    /// — asset 36's own shape — through the fake chain: two rows written by
    /// the watcher's path, the cursor's `last_finalized_block` not lowered
    /// (it is a singleton other tests push upward, so "not lowered into the
    /// range" is the assertable fact); the same range again writes nothing new
    /// (idempotent by the coordinates' unique key); a range reaching above the
    /// cursor refused in words before a block is read; a range past the head
    /// refused after the one head read. Lane 8 of the tier fixture.
    ///
    /// THE COLD LANE (rule 27). The blocks are 900 and 901 and the cursor is
    /// planted at 1,000 under `greatest()`: every `fresh_base` lane starts at
    /// the live maximum plus 1,000, so nothing here can win the singleton
    /// cursor from the lane-9 test that asserts its exact value — a first
    /// draft at lane 10 + 500 did exactly that, and the G3 review caught it.
    /// The rows this lane wrote last time are swept first, so a second run
    /// against an un-replayed database harvests them afresh.
    #[tokio::test]
    async fn a_harvest_range_below_the_cursor_writes_the_rows_and_leaves_the_cursor() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (_tenant, ours, _) = seed_tier_fixture(&owner, 8).await;
        const COLD_CURSOR: i64 = 1_000;
        let (from, to) = (900_i64, 901_i64);
        sqlx::query("delete from chain_events where settlement_ref = $1")
            .bind(ours.to_vec())
            .execute(&owner)
            .await
            .expect("sweep this lane's rows");
        db.untenanted_transaction(move |tx| {
            Box::pin(async move {
                sqlx::query(
                    "insert into chain_watcher_cursor (id, last_finalized_block, updated_at)
                     values ('watcher', $1, now())
                     on conflict (id) do update
                        set last_finalized_block = greatest(chain_watcher_cursor.last_finalized_block, $1)",
                )
                .bind(COLD_CURSOR)
                .execute(&mut **tx)
                .await?;
                Ok(())
            })
        })
        .await
        .expect("a cursor, at least the cold one");

        let mut created = ours.to_vec();
        created.push(0); // memo: empty
        created.extend_from_slice(&7_777u32.encode()); // asset_root_block
        created.push(0); // legs: empty
        let mut affirmed = ours.to_vec();
        affirmed.push(0); // leg_id 0
        let mut events = std::collections::BTreeMap::new();
        events.insert(from, vec![record_bytes(7, &created)]);
        events.insert(to, vec![record_bytes(8, &affirmed)]);
        let chain = FakeChain {
            first: from - 1,
            head: COLD_CURSOR + 100,
            events,
            calls: std::sync::atomic::AtomicU64::new(0),
            time_calls: std::sync::atomic::AtomicU64::new(0),
            runtime: None,
        };
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let before = cursor(&db).await.expect("read").expect("a cursor");
        assert!(
            before >= COLD_CURSOR,
            "greatest() kept the cursor at or above the cold one"
        );

        let report = harvest_range(&db, &chain, &seat.inner().enc, from, to)
            .await
            .expect("the range harvests");
        assert_eq!((report.blocks, report.harvested, report.ours), (2, 2, 2));
        let rows: i64 = sqlx::query_scalar(
            "select count(*) from chain_events where settlement_ref = $1 and block_number between $2 and $3",
        )
        .bind(ours.to_vec())
        .bind(from)
        .bind(to)
        .fetch_one(&owner)
        .await
        .expect("count");
        assert_eq!(rows, 2, "two rows, written by the watcher's own path");
        let after = cursor(&db).await.expect("read").expect("a cursor");
        assert!(
            after >= before && !(from..=to).contains(&after),
            "the cursor is not lowered into the range: before {before}, after {after}"
        );

        // AGAIN: nothing new — the coordinates' unique key, do nothing.
        let again = harvest_range(&db, &chain, &seat.inner().enc, from, to)
            .await
            .expect("the same range again");
        assert_eq!(again.blocks, 2, "the window walked again");
        let rows_again: i64 = sqlx::query_scalar(
            "select count(*) from chain_events where settlement_ref = $1 and block_number between $2 and $3",
        )
        .bind(ours.to_vec())
        .bind(from)
        .bind(to)
        .fetch_one(&owner)
        .await
        .expect("count");
        assert_eq!(rows_again, 2, "no third row");

        // ABOVE THE CURSOR: refused in words, no block read — and no race: a
        // range ending at i64::MAX is above whatever the singleton reads.
        let reads_before = chain.calls.load(std::sync::atomic::Ordering::SeqCst);
        let err = harvest_range(&db, &chain, &seat.inner().enc, i64::MAX - 1, i64::MAX)
            .await
            .expect_err("a range above the cursor is watch-once's");
        assert!(
            format!("{err:#}").contains("above the watcher's cursor"),
            "{err:#}"
        );
        assert_eq!(
            chain.calls.load(std::sync::atomic::Ordering::SeqCst),
            reads_before,
            "refused before a block was read"
        );
        // PAST THE HEAD: the head read (two calls, as the fake counts it) and
        // then the refusal — no block read.
        let short = FakeChain {
            first: from - 1,
            head: from - 1,
            events: std::collections::BTreeMap::new(),
            calls: std::sync::atomic::AtomicU64::new(0),
            time_calls: std::sync::atomic::AtomicU64::new(0),
            runtime: None,
        };
        let err = harvest_range(&db, &short, &seat.inner().enc, from, to)
            .await
            .expect_err("a range past the finalized head");
        assert!(
            format!("{err:#}").contains("past the finalized head"),
            "{err:#}"
        );
        assert_eq!(
            short.calls.load(std::sync::atomic::Ordering::SeqCst),
            2,
            "the head read and nothing else"
        );
        // AND A RANGE THAT RUNS BACKWARD.
        assert!(harvest_range(&db, &chain, &seat.inner().enc, to, from)
            .await
            .is_err());
    }

    /// THE REFUSALS' TABLE — every arm of `admit_range` and `admit_head`,
    /// without a database, so the no-cursor arm (which the shared database
    /// can never show: it always has one) is proven to exist.
    #[test]
    fn harvest_range_refuses_each_shape_in_its_own_words() {
        let words = |r: Result<i64>| format!("{:#}", r.expect_err("refused"));
        assert!(words(admit_range(0, 5, Some(100))).contains("positive block"));
        assert!(words(admit_range(6, 5, Some(100))).contains("run forward"));
        assert!(words(admit_range(1, 5, None)).contains("no watcher cursor"));
        assert!(words(admit_range(1, 101, Some(100))).contains("above the watcher's cursor 100"));
        assert_eq!(
            admit_range(1, 100, Some(100)).expect("at the cursor is below it"),
            100
        );
        assert!(
            format!("{:#}", admit_head(101, 100).expect_err("past the head"))
                .contains("past the finalized head 100")
        );
        admit_head(100, 100).expect("at the head");
    }

    /// P31 — THE REPORT'S READ COUNT IS WHAT THE SOURCE WAS ASKED.
    ///
    /// Eleven blocks, one of them carrying a settlement we raised (tier 1 finds
    /// it, so it is kept and written); the loop makes two round trips per block
    /// and says so, and the fake's own tally agrees. The elapsed figure is
    /// measured rather than asserted — a speed claim in the gate would be a
    /// claim about the machine.
    #[tokio::test]
    async fn a_scan_over_a_fake_chain_counts_its_reads() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (_tenant, ours, _) = seed_tier_fixture(&owner, 6).await;
        let from = fresh_base(&db, 6).await;
        let to = from + 10;

        // The one block that carries something: SettlementCreated for OUR ref.
        let mut fields = ours.to_vec();
        fields.push(0); // memo: empty
        fields.extend_from_slice(&7_777u32.encode()); // asset_root_block
        fields.push(0); // legs: empty
        let mut events = std::collections::BTreeMap::new();
        events.insert(from + 4, vec![record_bytes(7, &fields)]);
        let chain = FakeChain {
            // The fake serves the PARENT of the window's first block, as a node
            // does: the scan asks it which runtime executed `from` (PR 9b).
            first: from - 1,
            head: to,
            events,
            calls: std::sync::atomic::AtomicU64::new(0),
            time_calls: std::sync::atomic::AtomicU64::new(0),
            runtime: None,
        };

        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let report = scan_window(&db, &chain, &seat.inner().enc, from, to, to)
            .await
            .expect("the window scans");

        assert_eq!(report.blocks, 11);
        assert_eq!(
            (report.harvested, report.ours),
            (1, 1),
            "ours, kept and written"
        );
        assert_eq!(
            report.node_reads, 27,
            "two round trips per block plus one time read for the kept block, plus the \
             window's two runtime reads and their two hash lookups (PR 9b)"
        );
        assert_eq!(
            report.node_reads,
            chain.calls.load(std::sync::atomic::Ordering::SeqCst),
            "and the source's own tally agrees with the report"
        );
        assert!(
            report.cost().ends_with(
                "ms/block, 27 node reads, 1 time reads, tier2 0 ms (0 legs tried, 0 skipped \
                 foreign asset, 0 live reads, bound 10 s), connect 0 ms, prologue 0 ms"
            ),
            "the cycle line carries the figure (the window fills neither connect nor prologue; \
             the driver does; the event was ours by reference, so tier 2 cost nothing): {}",
            report.cost()
        );
        assert!(
            cursor(&db).await.expect("read") >= Some(to),
            "every block in the window was committed"
        );
    }

    /// P33a — EMPTY BLOCKS COST NO TIME READ (R44).
    ///
    /// Eleven blocks scanned, one kept: exactly one time read, and it is the
    /// kept block's, and the row it wrote carries that block's clock. Asserted
    /// against the fake's own tally as well as the report, so a loop that read
    /// the time and forgot to count it would fail too.
    #[tokio::test]
    async fn empty_blocks_cost_no_time_read() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (_tenant, ours, _) = seed_tier_fixture(&owner, 7).await;
        let from = fresh_base(&db, 7).await;
        let to = from + 10;
        let kept = from + 8;

        let mut fields = ours.to_vec();
        fields.push(0);
        fields.extend_from_slice(&7_777u32.encode());
        fields.push(0);
        let mut events = std::collections::BTreeMap::new();
        events.insert(kept, vec![record_bytes(7, &fields)]);
        let chain = FakeChain {
            // The fake serves the PARENT of the window's first block, as a node
            // does: the scan asks it which runtime executed `from` (PR 9b).
            first: from - 1,
            head: to,
            events,
            calls: std::sync::atomic::AtomicU64::new(0),
            time_calls: std::sync::atomic::AtomicU64::new(0),
            runtime: None,
        };
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");

        let report = scan_window(&db, &chain, &seat.inner().enc, from, to, to)
            .await
            .expect("the window scans");

        assert_eq!(report.blocks, 11);
        assert_eq!(report.time_reads, 1, "one kept block, one time read");
        assert_eq!(
            chain.time_calls.load(std::sync::atomic::Ordering::SeqCst),
            1,
            "and the source was asked exactly once"
        );

        // The row that was kept carries the block's clock, not the wall's.
        let stamped: Option<i64> = db
            .untenanted_transaction(move |tx| {
                Box::pin(async move {
                    let v: Option<i64> = sqlx::query_scalar(
                        "select (extract(epoch from block_time) * 1000)::bigint
                           from chain_events where block_number = $1 and event_index = 0",
                    )
                    .bind(kept)
                    .fetch_one(&mut **tx)
                    .await?;
                    Ok(v)
                })
            })
            .await
            .expect("read the stamp");
        assert_eq!(
            stamped,
            Some(fake_moment(kept)),
            "the kept row carries its block's time"
        );
    }

    /// §6a — THE PROBE IS A LIVENESS QUESTION. Zero legs and an absent key are
    /// the same non-answer, and neither is "foreign".
    #[test]
    fn the_leg_count_probe_answers_liveness_and_nothing_else() {
        assert_eq!(liveness(Ok(Some(2))), Liveness::Live(2));
        assert_eq!(liveness(Ok(Some(0))), Liveness::NotLive);
        assert_eq!(liveness(Ok(None)), Liveness::NotLive);
        assert_eq!(
            liveness(Err("Not enough data to fill buffer".into())),
            Liveness::Unreadable("Not enough data to fill buffer".into())
        );
    }

    /// TIER 1 RECOGNISES OURS AND SAYS NOTHING ABOUT THE REST.
    ///
    /// And it does so across tenants without a tenant context — which is the
    /// whole point of migration 0037 and was ZERO rows before it existed.
    #[tokio::test]
    async fn tier_one_matches_our_references_across_tenants() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (tenant, ours, _) = seed_tier_fixture(&owner, 1).await;
        let stranger = [0x99u8; 32];

        let found = classify_by_reference(&db, &[ours, stranger])
            .await
            .expect("tier 1");

        assert_eq!(
            found.get(&ours),
            Some(&Classification::Ours {
                tenant_id: tenant,
                settlement_id: found
                    .get(&ours)
                    .and_then(|c| match c {
                        Classification::Ours { settlement_id, .. } => Some(*settlement_id),
                        _ => None,
                    })
                    .expect("ours"),
            }),
            "a reference we raised must come back as ours, with its tenant"
        );
        assert!(
            !found.contains_key(&stranger),
            "a reference we never raised must not be claimed"
        );

        // OVER-CLAIMING IS THE REAL HAZARD, and asserting only the two above
        // could not see it: a query that returned EVERY settlement still passes
        // both, because the stranger's reference is simply not a stored one.
        // Proven by mutation — `where settlement_ref = any($1)` replaced with
        // `where settlement_ref is not null` left this test green until the
        // assertion below existed.
        //
        // It matters because tier 1's answer decides ownership: a settlement
        // claimed as ours skips tier 2 entirely and is written against whatever
        // tenant came back with it.
        let asked: std::collections::HashSet<[u8; 32]> = [ours, stranger].into_iter().collect();
        for key in found.keys() {
            assert!(
                asked.contains(key),
                "tier 1 returned a reference nobody asked about: {}",
                hex::encode(key)
            );
        }

        // And a second tenant's settlement, never asked about, must not appear.
        let (_, other, _) = seed_tier_fixture(&owner, 4).await;
        let again = classify_by_reference(&db, &[ours]).await.expect("tier 1");
        assert!(
            !again.contains_key(&other),
            "another tenant's settlement must not arrive with ours"
        );
        assert_eq!(
            again.len(),
            1,
            "exactly what was asked for, and nothing else"
        );
    }

    /// AN EMPTY QUERY IS NOT A QUERY. Tier 1 with nothing to look up must not
    /// issue `= any('{}')` and must not error — the scan loop calls it on every
    /// block, and most blocks carry nothing.
    #[tokio::test]
    async fn tier_one_on_an_empty_block_asks_nothing() {
        let Some(db) = db().await else {
            return;
        };
        assert!(classify_by_reference(&db, &[])
            .await
            .expect("an empty lookup is not an error")
            .is_empty());
    }

    /// THE CATALOGUE IS READ, AND ITS COLUMN NAMES ARE REAL.
    ///
    /// `seat_index` was `slot_index` in the first draft — a name that built
    /// cleanly and would have failed on the first scan. This is the test that
    /// makes the query's column names part of the gate.
    #[tokio::test]
    async fn the_seat_catalogue_reads_what_we_actually_registered() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (_, _, on_chain) = seed_tier_fixture(&owner, 2).await;

        // THE TABLE FIRST, as the prologue does: a bounded trial must not pay
        // for it (see `TIER2_BOUND`).
        crate::warm_baby_steps();
        let catalogue = seat_catalogue(&db).await.expect("catalogue");
        assert!(
            catalogue.key_indices.contains(&0),
            "our seat sits at index 0 — one key, both roles: {:?}",
            catalogue.key_indices
        );
        let max = catalogue
            .max_asset_id
            .expect("we have issued at least one asset");
        assert!(
            i64::from(max) >= on_chain,
            "the bound must not exclude an asset we issued ({max} < {on_chain})"
        );
    }

    /// THE SUPPLIES ARE READ FROM THE CHAIN'S COLUMN, PER ASSET, AND REACH THE
    /// PRE-FILTER (PR 11, 5(b); R25 (i)). The G3 review found this map asserted
    /// only as literals: had `seat_catalogue` left it empty, every database
    /// test stayed green — they encrypt hidden ids — while production dropped
    /// every revealed-id leg of ours as `ForeignAsset`. So: two assets planted
    /// (rule 16), one with `chain_total_supply` set to a figure that DIFFERS
    /// from platform's `supply` (rule 20 — the pair that diverges), the map
    /// read from the database, and a revealed leg of ours carried through
    /// `prefilter` to `Try` under that chain-read bound. Tier lanes 9 and 10.
    #[tokio::test]
    async fn the_catalogue_reads_each_supply_from_the_chain_column_and_the_prefilter_uses_it() {
        use polymesh_dart::{AssetState, Leg, LegConfig, PolymeshLimits};
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        crate::warm_dart_parameters();
        let (_, _, ours) = seed_tier_fixture(&owner, 9).await;
        let (_, _, other) = seed_tier_fixture(&owner, 10).await;
        // The chain's figure, divergent from platform's 500: the coalesce must
        // pick it. The other asset keeps a null chain column, so it falls to 500.
        sqlx::query(
            "update chain_assets set chain_total_supply = 499 where on_chain_asset_id = $1",
        )
        .bind(ours)
        .execute(&owner)
        .await
        .expect("the chain-read supply");
        let ours = u32::try_from(ours).expect("an on-chain id");
        let other = u32::try_from(other).expect("an on-chain id");

        let catalogue = seat_catalogue(&db).await.expect("catalogue");
        assert_eq!(
            catalogue.supplies.get(&ours),
            Some(&499),
            "the chain's column, not platform's supply: {:?}",
            catalogue.supplies
        );
        assert_eq!(
            catalogue.supplies.get(&other),
            Some(&500),
            "no chain figure yet — platform's supply stands in: {:?}",
            catalogue.supplies
        );
        assert!(catalogue.max_supply().expect("some supply") >= 500);

        // THE PATH PRODUCTION TAKES: a revealed leg of ours, under the map the
        // database gave us, is tried under its own supply — not skipped.
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("our platform seat");
        let sender = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::issuer("sender"))
            .expect("a sender");
        let receiver = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::investor("receiver"))
            .expect("a receiver");
        let p = seat.inner().public_keys();
        let state = AssetState::new::<PolymeshLimits>(ours, &[(p.acct, p.enc)], &[p.enc])
            .expect("an asset state");
        let (enc_keys, med_keys) = state
            .get_encryption_and_mediator_keys()
            .expect("the seat's keys");
        let leg = Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ours,
            250,
        )
        .expect("a leg");
        let config = LegConfig {
            reveal_asset_id: true,
            ..Default::default()
        };
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, revealed, _) = leg
            .encrypt(&mut rng, config.into(), enc_keys, med_keys, Vec::new())
            .expect("encrypt the leg");
        assert_eq!(
            prefilter(&catalogue, &revealed).expect("the id decodes"),
            Prefilter::Try {
                max_amount: Some(499)
            },
            "a revealed id of ours is tried under the chain-read supply"
        );
    }

    /// AND THE DECRYPTED ASSET MAPS BACK TO WHOSE IT IS.
    ///
    /// Tier 2's last step: decryption says WHICH asset, this says WHOSE. Without
    /// it there is no tenant to re-enter scope with, and nothing can be written.
    #[tokio::test]
    async fn an_on_chain_asset_id_maps_back_to_its_tenant() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (tenant, _, on_chain) = seed_tier_fixture(&owner, 3).await;

        let got = owner_of_asset(&db, u32::try_from(on_chain).unwrap())
            .await
            .expect("lookup")
            .expect("the asset is ours");
        assert_eq!(
            got.0, tenant,
            "the tenant the write will re-enter scope with"
        );

        assert!(
            owner_of_asset(&db, 4_294_967_295)
                .await
                .expect("lookup")
                .is_none(),
            "an asset we never issued belongs to nobody here"
        );
    }

    /// TIER 2'S CLAIM, PROVEN BOTH WAYS AND OFFLINE.
    ///
    /// The claim is that our seat key opens legs in OUR assets and nothing else,
    /// which is what makes "it decrypted" mean "this is in one of our assets".
    /// A test that only checked the positive half would pass just as well if
    /// `try_open_leg` returned the first thing it was handed.
    ///
    /// No chain and no proof: `Leg::encrypt` produces the ciphertext directly,
    /// which is the same `LegEncrypted` the pallet stores.
    #[test]
    fn our_seat_opens_our_legs_and_nobody_else_s() {
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        crate::warm_dart_parameters();

        let master = EnvMasterSeed::new(MASTER.into());
        let ours = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("our platform seat");
        let stranger = master
            .confidential(&crate::keys::DerivationLabel::issuer("some-other-house"))
            .expect("somebody else's seat");
        let sender = master
            .confidential(&crate::keys::DerivationLabel::issuer("sender"))
            .expect("a sender");
        let receiver = master
            .confidential(&crate::keys::DerivationLabel::investor("receiver"))
            .expect("a receiver");

        const OUR_ASSET: u32 = 4_242;
        const THEIR_ASSET: u32 = 9_999;
        let amount = 250u64;

        // A leg encrypted to an asset whose seats are OURS, exactly as
        // `create_asset` registers them: one key at index 0, both roles.
        let build = |seat: &crate::keys::ConfidentialKeys, asset_id: u32| {
            let p = seat.inner().public_keys();
            let state = AssetState::new::<PolymeshLimits>(asset_id, &[(p.acct, p.enc)], &[p.enc])
                .expect("an asset state");
            let (enc_keys, med_keys) = state
                .get_encryption_and_mediator_keys()
                .expect("the seat's keys");
            let leg = Leg::new(
                sender.inner().public_keys().enc,
                receiver.inner().public_keys().enc,
                asset_id,
                amount,
            )
            .expect("a leg");
            let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
            let (_, encrypted, _) = leg
                .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
                .expect("encrypt the leg");
            encrypted
        };

        let catalogue = SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(10_000),
            supplies: [(OUR_ASSET, 1_000)].into(),
        };
        let our_seat = &ours.inner().enc;

        // POSITIVE — a leg in our asset opens, and yields the cleartext the
        // watcher needs: which asset, and for how much.
        let opened = try_open_leg(our_seat, &catalogue, &build(&ours, OUR_ASSET))
            .expect("our seat must open a leg in our own asset");
        assert_eq!(
            opened.asset_id, OUR_ASSET,
            "and the cleartext asset id is what maps the settlement to a tenant"
        );
        assert_eq!(opened.amount, amount, "with the amount in the clear too");

        // NEGATIVE — a leg encrypted to somebody else's seats does not open.
        // This is the ordinary case on a public chain and it must be silent.
        assert!(
            try_open_leg(our_seat, &catalogue, &build(&stranger, THEIR_ASSET)).is_none(),
            "a leg encrypted to another house's seat must not open under ours — if it \
             does, 'it decrypted' has stopped meaning 'this is in one of our assets'"
        );
    }

    /// TIER 2'S PRE-FILTER AND BOUND (PR 11, item 5(b); R8, R25). A leg's
    /// asset id, when revealed, is read before any key is touched: a foreign id
    /// is skipped at the decode; an id of ours bounds the amount search by the
    /// asset's supply from the catalogue; a hidden id keeps the catalogue's
    /// asset-id bound and the largest supply we issued. The three cases are
    /// MEASURED here — the report's `tier2 <ms>` figure is this elapsed — and
    /// printed for G3's report. `is_party` is not called: its auditor door is
    /// this filter, and it returns a role, not the leg (R25).
    /// An order under `TIER2_BOUND`: what "milliseconds, not a search" is
    /// pinned at in a binary of two hundred tests running in parallel.
    const UNDER_THE_BOUND: Duration = Duration::from_secs(1);

    #[test]
    fn tier_two_skips_a_revealed_foreign_asset_and_bounds_the_rest() {
        use polymesh_dart::{AssetState, Leg, LegConfig, PolymeshLimits};
        crate::warm_dart_parameters();
        let master = EnvMasterSeed::new(MASTER.into());
        let ours = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("our platform seat");
        let stranger = master
            .confidential(&crate::keys::DerivationLabel::issuer("some-other-house"))
            .expect("somebody else's seat");
        let sender = master
            .confidential(&crate::keys::DerivationLabel::issuer("sender"))
            .expect("a sender");
        let receiver = master
            .confidential(&crate::keys::DerivationLabel::investor("receiver"))
            .expect("a receiver");
        const OUR_ASSET: u32 = 4_243;
        const THEIR_ASSET: u32 = 9_998;
        let build =
            |seat: &crate::keys::ConfidentialKeys, asset_id: u32, reveal: bool, amount: u64| {
                let p = seat.inner().public_keys();
                let state =
                    AssetState::new::<PolymeshLimits>(asset_id, &[(p.acct, p.enc)], &[p.enc])
                        .expect("an asset state");
                let (enc_keys, med_keys) = state
                    .get_encryption_and_mediator_keys()
                    .expect("the seat's keys");
                let leg = Leg::new(
                    sender.inner().public_keys().enc,
                    receiver.inner().public_keys().enc,
                    asset_id,
                    amount,
                )
                .expect("a leg");
                let config = LegConfig {
                    reveal_asset_id: reveal,
                    ..Default::default()
                };
                let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
                let (_, encrypted, _) = leg
                    .encrypt(&mut rng, config.into(), enc_keys, med_keys, Vec::new())
                    .expect("encrypt the leg");
                encrypted
            };
        let catalogue = SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(10_000),
            supplies: [(OUR_ASSET, 1_000)].into(),
        };
        let our_seat = &ours.inner().enc;
        // THE FIRST DECRYPTION OF A PROCESS BUILDS THE TABLE — paid here, once,
        // so the three measurements below are the trials' and not the table's.
        assert!(try_open_leg(our_seat, &catalogue, &build(&ours, OUR_ASSET, true, 250)).is_some());

        // (i) A REVEALED FOREIGN ID: skipped at the decode, no key touched.
        let foreign_revealed = build(&stranger, THEIR_ASSET, true, 250);
        let started = Instant::now();
        let verdict = prefilter(&catalogue, &foreign_revealed).expect("the id decodes");
        assert_eq!(verdict, Prefilter::ForeignAsset(THEIR_ASSET));
        assert!(
            try_open_leg(our_seat, &catalogue, &foreign_revealed).is_none(),
            "a foreign revealed id never opens"
        );
        let skipped = started.elapsed();
        println!(
            "tier2 {} ms — (i) a revealed foreign id, skipped at the decode",
            skipped.as_millis()
        );
        // THE VERDICT IS THE PROOF (the mutation red is on the record: the
        // skip removed → `Try`, not `ForeignAsset`); the clock is pinned an
        // order under the 10 s bound, not at ten times a solo measurement —
        // this figure read 5 ms alone and 57 ms inside the full lib binary
        // under the gate (#82's shape: a red about the machine). The
        // measurement is printed; the report carries it.
        assert!(
            skipped < UNDER_THE_BOUND,
            "the skip is a decode, not a search: {skipped:?}"
        );

        // (ii) A HIDDEN FOREIGN ID: the asset-id search under the catalogue's
        // bound fails fast (a regression guard — this case was already fast).
        let foreign_hidden = build(&stranger, THEIR_ASSET, false, 250);
        let started = Instant::now();
        assert_eq!(
            prefilter(&catalogue, &foreign_hidden).expect("decodes"),
            Prefilter::Try {
                max_amount: Some(1_000)
            },
            "hidden: the largest supply we issued bounds the amount"
        );
        assert!(try_open_leg(our_seat, &catalogue, &foreign_hidden).is_none());
        let hidden = started.elapsed();
        println!(
            "tier2 {} ms — (ii) a hidden foreign id, not ours under the catalogue's bound",
            hidden.as_millis()
        );
        assert!(hidden < UNDER_THE_BOUND, "{hidden:?}");

        // (iii) A REVEALED ID OF OURS: opens, bounded by ITS supply.
        let ours_revealed = build(&ours, OUR_ASSET, true, 250);
        let started = Instant::now();
        assert_eq!(
            prefilter(&catalogue, &ours_revealed).expect("decodes"),
            Prefilter::Try {
                max_amount: Some(1_000)
            }
        );
        let opened = try_open_leg(our_seat, &catalogue, &ours_revealed).expect("ours opens");
        let opened_in = started.elapsed();
        println!(
            "tier2 {} ms — (iii) a revealed id of ours, opened under its supply",
            opened_in.as_millis()
        );
        assert_eq!((opened.asset_id, opened.amount), (OUR_ASSET, 250));

        // THE BOUND IS THE ASSET'S SUPPLY, AND IT IS REAL WHERE IT BITES: with
        // `large_baby_steps` on, an amount inside the baby-step table resolves
        // whatever the bound (250 under a bound of 100 still opens — a first
        // draft asserted otherwise and was wrong); above the table the bound
        // decides. A leg of 10^9 opens under a supply of 10^9 and not under a
        // supply of 1,000 — so too low a supply in the catalogue excludes our
        // own large legs, which is why the figure is read, never typed.
        let large = build(&ours, OUR_ASSET, true, 1_000_000_000);
        let wide = SeatCatalogue {
            supplies: [(OUR_ASSET, 1_000_000_000)].into(),
            ..catalogue.clone()
        };
        let starved = SeatCatalogue {
            supplies: [(OUR_ASSET, 1_000)].into(),
            ..catalogue.clone()
        };
        assert_eq!(
            try_open_leg(our_seat, &wide, &large).map(|l| l.amount),
            Some(1_000_000_000),
            "a large leg of ours opens under its supply"
        );
        assert!(
            try_open_leg(our_seat, &starved, &large).is_none(),
            "an amount above the supply bound, past the baby-step table, does not decrypt — the \
             bound is real"
        );

        // THE STRANGERS' REAL BLOCK (R25(ii)): stranger B's `SettlementCreated`
        // at 25833256, its leg encrypted to asset 38's real seats, read from the
        // recorded fixture. THE ID IS REVEALED (F-11-G3-1: the ruling expected
        // the strangers' legs to hide it; they were built the settle runner's
        // way, ruling 22's shape), so the block measures the revealed cases,
        // not the hidden one: under a catalogue without 38 the leg is foreign
        // at the decode; under one that holds 38 — production's, where 38 is
        // ours — the trial runs bounded by 38's supply, and under this test's
        // seat (a foreign key to that leg) answers "not ours" in milliseconds.
        //
        // SINCE CHAIN CHORE 7 the leg is OF THE PREVIOUS FORMAT (DART v0.1.0):
        // v1.0.0's layout refuses it at the pre-filter's decode, and it is
        // READ THROUGH `from_v0` — so both cases measure what they measured
        // under v0.1.0, on the converted leg, and `try_open_leg` handed the
        // raw bytes answers the same (it reads through itself).
        let bytes = std::fs::read(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("tests/fixtures/events/events-25833256.scale"),
        )
        .expect("the strangers' recorded block");
        let records: Vec<polymesh_api_client::EventRecord<RuntimeEvent>> =
            Decode::decode(&mut &bytes[..]).expect("the block decodes under the vendored bindings");
        let rows = harvest_block(25_833_256, &records).expect("harvests");
        let created = rows
            .iter()
            .find(|r| r.kind == "ConfidentialAssets.SettlementCreated")
            .expect("the strangers' SettlementCreated");
        let legs = legs_of(&created.payload).expect("its legs");
        let stranger_leg: polymesh_dart::LegEncrypted =
            Decode::decode(&mut &legs[0][..]).expect("the leg decodes");
        let started = Instant::now();
        assert!(
            prefilter(&catalogue, &stranger_leg).is_err(),
            "v1.0.0's layout refuses a v0.1.0 leg at the pre-filter's decode"
        );
        let read = read_through(&stranger_leg).expect("the leg is of the previous format");
        assert_eq!(
            prefilter(&catalogue, &read).expect("the id field decodes, read through"),
            Prefilter::ForeignAsset(38),
            "stranger B revealed asset 38 — not in this catalogue, so skipped at the decode"
        );
        assert!(try_open_leg(our_seat, &catalogue, &stranger_leg).is_none());
        let skipped_real = started.elapsed();
        println!(
            "tier2 {} ms — (i) the strangers' real block 25833256: asset 38 revealed, not in the \
             catalogue, skipped (a leg of the previous format, read through)",
            skipped_real.as_millis()
        );
        assert!(skipped_real < UNDER_THE_BOUND, "{skipped_real:?}");
        let with_38 = SeatCatalogue {
            supplies: [(OUR_ASSET, 1_000), (38, 1_000)].into(),
            ..catalogue.clone()
        };
        let started = Instant::now();
        assert_eq!(
            prefilter(&with_38, &read).expect("decodes"),
            Prefilter::Try {
                max_amount: Some(1_000)
            },
            "with 38 in the catalogue the trial runs under 38's supply"
        );
        assert!(
            try_open_leg(our_seat, &with_38, &stranger_leg).is_none(),
            "this test's seat is not asset 38's: a foreign key on a revealed id of ours"
        );
        let tried_real = started.elapsed();
        println!(
            "tier2 {} ms — (iii') the strangers' real block 25833256 under a catalogue holding 38: \
             tried under its supply, not ours to this seat (read through)",
            tried_real.as_millis()
        );
        assert!(tried_real < UNDER_THE_BOUND, "{tried_real:?}");
    }

    /// THE OUTER CAP (rule 20 → a print; R8, R25(iii)): a trial that spends
    /// the bound is `Undecided`, naming the bound — never a verdict, and never
    /// a retry: the block is harvested, the cursor moves on, the interpreter's
    /// ingest is the second look (`bound_spent_why`). A trial that DIES is not
    /// a spent bound. The trials are injected so the test costs milliseconds,
    /// not the ten seconds the watcher allows.
    #[test]
    fn a_trial_that_spends_the_bound_is_undecided_naming_it() {
        let bound = Duration::from_millis(200);
        let spent = bounded_trial(bound, move || {
            std::thread::sleep(bound * 4);
            Some(())
        });
        assert_eq!(spent, Trial::BoundSpent);
        assert_eq!(bounded_trial(bound, || Some(())), Trial::Answered(Some(())));
        let why = bound_spent_why("ConfidentialAssets.SettlementCreated", 25_959_542, 0, bound);
        assert!(why.contains("no answer within 0.2 s"), "{why}");
        assert!(why.contains("the bound, not a verdict"), "{why}");
        assert!(
            why.contains("the interpreter's ingest is the second look")
                && !why.contains("waits for the next cycle"),
            "the words say what happens, and promise no watcher retry: {why}"
        );

        // A TRIAL WHOSE THREAD DIES IS NOT THE BOUND (the day-two review): a
        // panicking trial drops the sender in microseconds, and the answer
        // says so rather than naming a search that never ran.
        let started = Instant::now();
        let died = bounded_trial(Duration::from_secs(5), || -> Option<()> {
            panic!("the trial fell over")
        });
        assert_eq!(died, Trial::Died);
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "told apart at once, not at the bound"
        );
        let why = trial_died_why("ConfidentialAssets.SettlementCreated", 25_959_542, 0);
        assert!(
            why.contains("ended without an answer") && why.contains("not the bound"),
            "{why}"
        );
    }

    /// A BACKFILL STARTS AT OUR OWN FIRST ACTIVITY, NOT AT BLOCK ZERO.
    ///
    /// Before our first extrinsic there is nothing of ours on the chain by
    /// definition, so scanning it would be reading twenty-five million blocks of
    /// other people's traffic to find nothing.
    #[tokio::test]
    async fn a_backfill_starts_where_our_history_does() {
        let (Some(db), Some(owner)) = (db().await, owner().await) else {
            return;
        };
        let (_, _, _) = seed_tier_fixture(&owner, 5).await;
        let f = |slot: u8| format!("11ffee00-{:04}-4000-8000-{slot:012}", 5);
        let chain_asset: Uuid =
            sqlx::query_scalar("select id from chain_assets where tenant_id = $1::uuid")
                .bind(f(1))
                .fetch_one(&owner)
                .await
                .expect("the fixture's chain asset");

        sqlx::query(
            "insert into chain_evidence
                 (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events, observed_at)
             values ($1::uuid, $2, 'create_asset', decode('aa','hex'), $3, '0xdead', '{}', now())",
        )
        .bind(f(1))
        .bind(chain_asset)
        .bind(25_581_035_i64)
        .execute(&owner)
        .await
        .expect("evidence row");

        let start = backfill_start(&db, 99_999_999)
            .await
            .expect("backfill start");
        assert!(
            start <= 25_581_035,
            "the backfill must start at or before our earliest recorded activity, not at \
             the head — got {start}"
        );
        assert!(
            start > 0,
            "and not at block zero, which is twenty-five million blocks of other \
             people's traffic"
        );
    }

    /// THE HARVEST YIELDS THE LEGS THE CHAIN WILL FORGET.
    ///
    /// `SettlementLegs` storage is cleaned up at finalization, so for any settled
    /// account the harvested payload is the ONLY place the ciphertext every
    /// affirmation and claim proof is built against still exists. This is the
    /// test that says the verbatim decision was necessary rather than tidy.
    ///
    /// Round-tripped through the real types: a leg is encrypted, put into a real
    /// `SettlementCreated`, encoded as the chain would encode it, and taken back
    /// out — and the bytes must match, because replay decodes them into a
    /// `LegEncrypted` and builds proofs from it.
    #[test]
    fn the_harvest_yields_the_legs_the_chain_forgets() {
        use crate::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        crate::warm_dart_parameters();

        let source = EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let from = source
            .confidential(&DerivationLabel::issuer("legs-e1"))
            .expect("sender");
        let to = source
            .confidential(&DerivationLabel::investor("legs-p1"))
            .expect("receiver");

        let p = seat.inner().public_keys();
        let asset =
            AssetState::new::<PolymeshLimits>(41, &[(p.acct, p.enc)], &[p.enc]).expect("asset");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            41,
            600,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        // A real SettlementCreated, built by hand as the chain emits it: two
        // discriminants, then the fields.
        let mut fields = [0u8; 32].to_vec();
        fields.push(0); // memo: empty
        fields.extend_from_slice(&1234u32.encode()); // asset_root_block
        fields.push(1 << 2); // legs: compact length 1
        let leg_bytes = encrypted.encode();
        fields.extend_from_slice(&leg_bytes);

        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&fields);

        let recovered = legs_of(&payload).expect("the harvest yields its legs");
        assert_eq!(recovered.len(), 1, "one leg in, one leg out");
        assert_eq!(
            recovered[0], leg_bytes,
            "and byte-for-byte, because replay decodes these into a LegEncrypted \
             and builds proofs from it"
        );

        // AND IT IS USABLE. The whole point is that a proof can be built from
        // what the harvest kept.
        let back = <polymesh_dart::LegEncrypted as Decode>::decode(&mut &recovered[0][..])
            .expect("the harvested bytes decode to a leg");
        assert!(
            back.mediator_encryption(0).is_ok(),
            "and the mediator's slice is still reachable from it"
        );
    }

    /// RULING 34 — THE WEDGE, REPRODUCED AND FIXED.
    ///
    /// # What wedged the gate
    ///
    /// Tier 2 read the legs from LIVE `SettlementLegs` storage and `?`-propagated
    /// the result. At the gate that read failed — `Not enough data to fill
    /// buffer` — and because the cursor is GAPLESS the error wedged the watcher
    /// forever on that block. It bit only EXTERNAL settlements: ours match by
    /// reference in tier 1 and never read a leg.
    ///
    /// The settlement was PENDING, not finalized, so this was not a cleaned-up
    /// key; the cause is open and belongs to PR 9's probe. The fixture needs no
    /// story about it, which is the point of the next paragraph.
    ///
    /// # How this reproduces it, without needing the cause
    ///
    /// No API at all. Live storage is not merely empty but UNREACHABLE, so a
    /// classification that succeeds cannot have read it — a strictly stronger
    /// condition than any particular failure, and one that holds whatever the
    /// real cause turns out to be. Under the old code this could not reach a
    /// classification; under the fix it never dials, because a
    /// `SettlementCreated` carries its legs in the harvested payload.
    ///
    /// So this asserts the property the gate needed: **an external settlement is
    /// classified from the harvested event alone, with live storage
    /// unavailable.**
    #[tokio::test]
    async fn an_external_settlement_classifies_with_live_storage_gone() {
        use crate::keys::{DerivationLabel, MasterKeySource as _};
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        let Some(chain_url) = urls() else {
            return;
        };
        let Some(owner) = owner().await else {
            return;
        };
        crate::warm_dart_parameters();
        let db = crate::db::ChainDb::connect(&chain_url)
            .await
            .expect("chain pool");

        // A tenant holding one tokenized asset whose seat is our platform key.
        let n = 77u8;
        let f = |slot: u8| format!("dd44bb00-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        for t in [
            "chain_asset_seats",
            "chain_assets",
            "assets",
            "legal_entities",
            "tenants",
        ] {
            let col = if t == "tenants" { "id" } else { "tenant_id" };
            sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
                .bind(&tenant)
                .execute(&owner)
                .await
                .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
        }
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Wedge Co',$2)")
            .bind(&tenant)
            .bind(format!("wedge-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Wedge Ltd','company','GB',$3)")
            .bind(f(2)).bind(&tenant).bind(format!("WEDGE{n:03}"))
            .execute(&owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Wedge','equity_share',1000)",
        )
        .bind(f(3))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("asset");
        const ASSET: u32 = 4477;
        let chain_asset: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id")
            .bind(&tenant).bind(f(3)).bind(format!("ZZWEDGE{n:03}")).bind(i64::from(ASSET))
            .fetch_one(&owner).await.expect("chain asset");

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let p = seat.inner().public_keys();
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1::uuid,$2::uuid,0,$3,$4,true,true,now())",
        )
        .bind(&tenant)
        .bind(chain_asset)
        .bind(p.acct.encode())
        .bind(p.enc.encode())
        .execute(&owner)
        .await
        .expect("seat row");

        // A STRANGER'S LEG in our asset, encrypted to our seat — exactly what
        // the gate's stranger raised.
        let stranger = crate::keys::EnvMasterSeed::new(
            "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210".into(),
        );
        let from = stranger
            .confidential(&DerivationLabel::issuer("wedge-x"))
            .expect("stranger sender");
        let to = stranger
            .confidential(&DerivationLabel::investor("wedge-y"))
            .expect("stranger receiver");
        let asset_state =
            AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc]).expect("asset");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            ASSET,
            250,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        // The harvested SettlementCreated, as the chain emits it.
        let mut fields = [0x5au8; 32].to_vec();
        fields.push(0);
        fields.extend_from_slice(&9999u32.encode());
        fields.push(1 << 2);
        fields.extend_from_slice(&encrypted.encode());
        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&fields);
        let event = Harvested {
            block_number: 900_001,
            event_index: 0,
            kind: "ConfidentialAssets.SettlementCreated".to_string(),
            settlement_ref: [0x5au8; 32],
            leg_id: None,
            payload,
        };

        // NO API AT ALL — the strongest available statement of the property.
        // Live `SettlementLegs` storage is not merely empty here; it is
        // unreachable by construction, so a classification that succeeds cannot
        // have read it. An earlier draft used a dead handle and SKIPPED, because
        // `Api::new` refuses a dead port — a test that opts out when its fixture
        // is missing reports on the fixture, not on the code.
        // THE TABLE FIRST, as the prologue does: a bounded trial must not pay
        // for it (see `TIER2_BOUND`).
        crate::warm_baby_steps();
        let catalogue = seat_catalogue(&db).await.expect("catalogue");
        let mut cost = Tier2Cost::default();
        let verdict = classify_by_key(
            &db,
            Option::<&crate::reads::RecordedReads>::None,
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("a SettlementCreated must classify with live storage gone, never error");
        // THE INSTRUMENT (PR 10, item 11): one leg tried, opened under our seat;
        // no live read — the payload carried the legs.
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 1,
                skipped_foreign: 0,
                live_reads: 0,
                previous_format: 0,
            }
        );

        match verdict {
            Classification::External {
                tenant_id,
                on_chain_asset_id,
                ..
            } => {
                assert_eq!(tenant_id.to_string(), tenant, "classified into our tenant");
                assert_eq!(on_chain_asset_id, ASSET, "and into the right asset");
            }
            other => panic!(
                "a stranger's settlement in our asset must classify External from the \
                 harvested event alone; got {other:?}"
            ),
        }
    }

    /// AN EVENT WITH NO LEGS SAYS SO, rather than yielding an empty list.
    ///
    /// An empty list and "this kind carries none" are different facts, and only
    /// the second is true of a `SenderAffirmed`. Returning an empty vec would let
    /// replay silently fold nothing where it should have refused.
    #[test]
    fn only_settlement_created_carries_legs() {
        let mut payload = vec![70u8, 8]; // SenderAffirmed
        payload.extend_from_slice(&[0u8; 32]);
        payload.push(0); // leg_id
        let err = legs_of(&payload).expect_err("a per-leg event has no legs of its own");
        assert!(
            format!("{err:#}").contains("only SettlementCreated carries legs"),
            "and it must say which kinds do: {err:#}"
        );
    }

    // ── PR 9b: a runtime boundary inside a window ────────────────────────────

    /// The decision is three-way and pure, and the halt names all three specs
    /// and its fix (the architect's §2, condition 2).
    #[test]
    fn the_spec_verdict_is_three_way_and_the_halt_names_its_fix() {
        let proven = [8_001_000u32];
        assert_eq!(
            spec_verdict(8_001_010, 8_001_010, &proven),
            SpecVerdict::Vendored
        );
        assert_eq!(
            spec_verdict(8_001_000, 8_001_010, &proven),
            SpecVerdict::ProvenPrior
        );
        assert_eq!(
            spec_verdict(8_000_010, 8_001_010, &proven),
            SpecVerdict::Unknown
        );
        assert_eq!(
            halt_line(25_816_588, 8_001_010, 8_001_000),
            "HALTED: block 25816588 executed under runtime 8001010 — neither vendored 8001000 \
             nor a proven-compatible prior spec; fix: vendor-metadata against 8001010, prove \
             the roster's layouts, commit both"
        );
        assert_eq!(
            Crossing {
                first_new: 25_816_588,
                old_spec: 8_001_000,
                new_spec: 8_001_010,
                vendored: 8_001_010,
            }
            .line(),
            "runtime boundary: 25816588 executed under 8001010; 25816587 and before under \
             8001000 — a proven-compatible prior spec, decoding with vendored 8001010"
        );
    }

    fn boundary_chain(first: i64, head: i64, runtime: Option<(u32, Vec<(i64, u32)>)>) -> FakeChain {
        FakeChain {
            first,
            head,
            events: std::collections::BTreeMap::new(),
            calls: std::sync::atomic::AtomicU64::new(0),
            time_calls: std::sync::atomic::AtomicU64::new(0),
            runtime,
        }
    }

    /// The proven list as production reads it, for the tests that cross it.
    const PROVEN: &[u32] = crate::metadata::COMPATIBLE_PRIOR_SPECS;

    fn vendored_spec() -> u32 {
        crate::metadata::VendoredMetadata::load()
            .expect("the committed record")
            .spec_version
    }

    /// §2 condition 1 — a window that crosses a PROVEN boundary walks it and
    /// says so: the crossing names the first block executed under the new
    /// spec, which is one AFTER the block whose post-state first reports it.
    /// The mutation the design checker named: asking `runtime_at(hash(b))`
    /// instead of the parent's shifts `first_new` down by one and this is red.
    #[tokio::test]
    async fn a_window_across_a_proven_boundary_plans_a_crossing_at_the_right_block() {
        let vendored = vendored_spec();
        let prior = crate::metadata::COMPATIBLE_PRIOR_SPECS[0];
        let (from, to, u) = (1_000, 1_249, 1_100); // U carried the upgrade
        let chain = boundary_chain(from - 1, to, Some((prior, vec![(u, vendored)])));
        let mut report = ScanReport::default();
        let plan = plan_window(&chain, from, to, vendored, PROVEN, &mut report)
            .await
            .expect("both sides decode");
        assert_eq!(
            plan.crossings,
            vec![Crossing {
                first_new: u + 1,
                old_spec: prior,
                new_spec: vendored,
                vendored,
            }],
            "U executed under the prior spec; U + 1 is the first block under the new one"
        );
        assert_eq!(plan.halt_at, None, "a proven prior halts nothing");
        assert!(
            report.runtime_reads >= 2 && report.runtime_reads <= 12,
            "two reads, then a binary search over 250 blocks: {}",
            report.runtime_reads
        );
        assert_eq!(
            report.node_reads,
            chain.calls.load(std::sync::atomic::Ordering::SeqCst),
            "every read the plan made is on the tally"
        );
    }

    /// §2 condition 2 — a window whose FIRST block executed under an unknown
    /// spec halts before it, naming the block, the spec, the vendored spec and
    /// the fix; no block's events are read.
    #[tokio::test]
    async fn a_window_under_an_unknown_spec_halts_before_its_first_block() {
        let vendored = vendored_spec();
        let (from, to) = (2_000, 2_249);
        let chain = boundary_chain(from - 1, to, Some((7_999_999, vec![(to + 10, vendored)])));
        let mut report = ScanReport::default();
        let err = plan_window(&chain, from, to, vendored, PROVEN, &mut report)
            .await
            .expect_err("an unknown executing spec halts");
        assert_eq!(format!("{err}"), halt_line(from, 7_999_999, vendored));
        // CHAIN CHORE 3 (addendum 1, B): the halt is a TYPE, not a word in
        // the text — the block it would not read and both specs, as data.
        assert_eq!(
            err.downcast_ref::<WatchHalted>(),
            Some(&WatchHalted {
                at: from,
                specs: Some((7_999_999, vendored)),
                line: halt_line(from, 7_999_999, vendored),
            }),
            "the halt at a window's first block is a WatchHalted: {err:#}"
        );
        assert_eq!(
            chain.time_calls.load(std::sync::atomic::Ordering::SeqCst),
            0
        );
    }

    /// CHAIN CHORE 3 (addendum 1, B) — THE FIRST SITE: a parent this node
    /// cannot give halts the plan, and the halt is a `WatchHalted` with no
    /// specs (the runtime is exactly what could not be read). Its block is the
    /// block whose parent is missing; the words are unchanged. And it is found
    /// through a `.context` layer, as `serve` meets it.
    #[tokio::test]
    async fn a_parent_the_node_cannot_give_halts_as_a_watch_halted_without_specs() {
        let vendored = vendored_spec();
        let (from, to) = (4_000, 4_249);
        // The chain begins AT `from`: its parent is not there.
        let chain = boundary_chain(from, to, None);
        let mut report = ScanReport::default();
        let err = plan_window(&chain, from, to, vendored, PROVEN, &mut report)
            .await
            .expect_err("a missing parent halts");
        assert!(
            format!("{err}").starts_with(&format!(
                "HALTED: block {} (the parent of {from}) is not available from this node",
                from - 1
            )),
            "the words are unchanged: {err}"
        );
        let halted = err
            .downcast_ref::<WatchHalted>()
            .unwrap_or_else(|| panic!("a missing parent is a WatchHalted: {err:#}"));
        assert_eq!((halted.at, halted.specs), (from, None));
        let wrapped = err.context("the watch cycle");
        assert!(
            wrapped.downcast_ref::<WatchHalted>().is_some(),
            "and it is found through a context layer, as serve meets it: {wrapped:#}"
        );
    }

    /// CHAIN CHORE 3 (addendum 1, B) — THE FOURTH SITE: a block the node
    /// cannot give, its parent given, halts the window before the block is
    /// read — a `WatchHalted` with no specs, at that block. A one-block window
    /// whose one block is missing, so nothing is committed and the cursor is
    /// not touched (no lane is contended; the numbers are lane 5's).
    #[tokio::test]
    async fn a_block_the_node_cannot_give_halts_as_a_watch_halted_without_specs() {
        let (Some(db), Some(_owner)) = (db().await, owner().await) else {
            return;
        };
        let from = fresh_base(&db, 5).await;
        // The chain ends at the block's parent: the block itself is not there.
        let chain = boundary_chain(from - 1, from - 1, None);
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let err = scan_window(&db, &chain, &seat.inner().enc, from, from, from - 1)
            .await
            .expect_err("a missing block halts");
        assert!(
            format!("{err}").starts_with(&format!(
                "HALTED: block {from} is not available from this node"
            )),
            "the words are unchanged: {err}"
        );
        let halted = err
            .downcast_ref::<WatchHalted>()
            .unwrap_or_else(|| panic!("a missing block is a WatchHalted: {err:#}"));
        assert_eq!((halted.at, halted.specs), (from, None));
    }

    /// §2 condition 2 — a window that runs INTO an unknown spec consumes up to
    /// the boundary and halts at the first block past it: the plan says
    /// which, and `scan_window` (below, database-backed) leaves the cursor
    /// there.
    #[tokio::test]
    async fn a_window_into_an_unknown_spec_halts_at_the_first_block_past_the_boundary() {
        let vendored = vendored_spec();
        let (from, to, u) = (3_000, 3_249, 3_120);
        let chain = boundary_chain(from - 1, to, Some((vendored, vec![(u, 8_009_999)])));
        let mut report = ScanReport::default();
        let plan = plan_window(&chain, from, to, vendored, PROVEN, &mut report)
            .await
            .expect("the near side decodes; the halt is in the plan");
        assert_eq!(plan.halt_at, Some((u + 1, 8_009_999)));
        assert!(
            plan.crossings.is_empty(),
            "no crossing line for a boundary we halt at"
        );
    }

    /// §2 condition 2, on the cursor: the halt happens before the block is
    /// consumed, so every block before it is committed and the cursor rests
    /// at N − 1; the error carries the halt line and the exit is the
    /// driver's non-zero.
    #[tokio::test]
    async fn a_halt_at_a_boundary_leaves_the_cursor_on_the_last_decoded_block() {
        let (Some(db), Some(_owner)) = (db().await, owner().await) else {
            return;
        };
        let vendored = vendored_spec();
        let from = fresh_base(&db, 8).await;
        let (to, u) = (from + 10, from + 4);
        let chain = boundary_chain(from - 1, to, Some((vendored, vec![(u, 8_009_999)])));
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let err = scan_window(&db, &chain, &seat.inner().enc, from, to, to)
            .await
            .expect_err("the far side is unknown");
        assert_eq!(format!("{err}"), halt_line(u + 1, 8_009_999, vendored));
        // CHAIN CHORE 3 (addendum 1, B): the halting block is u + 1, and the
        // cursor rests on u — `serve` reads the cursor from its row, never
        // from `at`.
        assert_eq!(
            err.downcast_ref::<WatchHalted>(),
            Some(&WatchHalted {
                at: u + 1,
                specs: Some((8_009_999, vendored)),
                line: halt_line(u + 1, 8_009_999, vendored),
            }),
            "the halt at a boundary mid-window is a WatchHalted: {err:#}"
        );
        assert_eq!(
            cursor(&db).await.expect("read"),
            Some(u),
            "the cursor rests on the last block executed under a spec we decode"
        );
    }

    /// P31, 5(f) — THE COST LINE NAMES THE TWO FIGURES THAT WERE INVISIBLE:
    /// the command's own connect and the prologue's dial, in BOTH of its
    /// branches. The mutation the design named: dropping `prologue` from the
    /// zero-block arm alone turns the second assertion red while the first
    /// stays green — the shape the existing `cost()` bug class lives in.
    #[test]
    fn the_cost_line_names_the_connect_and_the_prologue() {
        let mut report = ScanReport {
            blocks: 250,
            elapsed_ms: 12_040,
            node_reads: 501,
            time_reads: 3,
            connect_ms: 210,
            prologue_ms: 19_840,
            ..Default::default()
        };
        assert_eq!(
            report.cost(),
            "12040 ms, 48 ms/block, 501 node reads, 3 time reads, tier2 0 ms (0 legs tried, 0 skipped \
             foreign asset, 0 live reads, bound 10 s), connect 210 ms, prologue 19840 ms"
        );
        report.blocks = 0;
        report.elapsed_ms = 400;
        report.node_reads = 2;
        report.time_reads = 0;
        assert_eq!(
            report.cost(),
            "400 ms, 2 node reads, 0 time reads, tier2 0 ms (0 legs tried, 0 skipped foreign asset, \
             0 live reads, bound 10 s), connect 210 ms, prologue 19840 ms",
            "the zero-block branch formats separately and must carry the same terms"
        );
    }

    /// F-E1-1 — TWO UPGRADES IN ONE WINDOW ARE TWO CROSSINGS, each at its own
    /// first block. A 250-block catch-up window can hold a hotfix twenty-five
    /// minutes after an upgrade; the plan that assumed one boundary named the
    /// last spec for blocks executed under the middle one. The proven list is
    /// injected so the test can prove two priors without a second fixture.
    /// The mutation: the re-planning loop removed, and the second crossing is
    /// gone — red.
    #[tokio::test]
    async fn two_proven_upgrades_in_one_window_are_two_crossings_at_their_own_blocks() {
        let vendored = vendored_spec();
        let (a, b) = (7_000_000u32, 7_500_000u32);
        let (from, to, u1, u2) = (4_000, 4_249, 4_060, 4_180);
        let chain = boundary_chain(from - 1, to, Some((a, vec![(u1, b), (u2, vendored)])));
        let mut report = ScanReport::default();
        let plan = plan_window(&chain, from, to, vendored, &[a, b], &mut report)
            .await
            .expect("every side is proven or vendored");
        assert_eq!(
            plan.crossings,
            vec![
                Crossing {
                    first_new: u1 + 1,
                    old_spec: a,
                    new_spec: b,
                    vendored,
                },
                Crossing {
                    first_new: u2 + 1,
                    old_spec: b,
                    new_spec: vendored,
                    vendored,
                },
            ],
            "the first crossing names B, not the window's last spec, and the second names C"
        );
        assert_eq!(plan.halt_at, None);
    }

    /// F-E1-1 — the middle spec unknown: the plan halts at ITS first block,
    /// before any block executed under it, and there is no crossing to the
    /// spec beyond it. A plan that judged the far side by the window's last
    /// spec would have decoded B's blocks under a guess.
    #[tokio::test]
    async fn an_unknown_middle_spec_halts_at_its_first_block_with_no_crossing_beyond() {
        let vendored = vendored_spec();
        let (a, b) = (7_000_000u32, 7_600_000u32);
        let (from, to, u1, u2) = (5_000, 5_249, 5_070, 5_200);
        let chain = boundary_chain(from - 1, to, Some((a, vec![(u1, b), (u2, vendored)])));
        let mut report = ScanReport::default();
        let plan = plan_window(&chain, from, to, vendored, &[a], &mut report)
            .await
            .expect("the near side is proven; the halt is in the plan");
        assert_eq!(plan.halt_at, Some((u1 + 1, b)), "halt at B's first block");
        assert!(plan.crossings.is_empty(), "no crossing to C past a halt");
    }

    /// PR 10, item 11 — THE LIVE ARM, through recorded reads (ADR-0009's entry,
    /// closed here). An event that carries no legs sends tier 2 to live storage:
    /// `SettlementLegCount`, then `SettlementLegs` per leg. Those two reads are
    /// the seam's now, and the stand-in records what the chain answered.
    ///
    /// The recorded case is stranger B's own settlement — the reference the two
    /// fixtures name — as the finalized chain answered at head #25882434
    /// (0x7d7e876f…ae40, 2026-09-16T07:15:01Z): NO leg count and NO leg 0, the
    /// pallet having pruned them at finalization. That is `Undecided` naming
    /// the cause. The other arms are synthetic and say so: a leg count of one
    /// with a leg encrypted for the test seat classifies `External`; an
    /// unreadable count and an unreadable leg each classify `Undecided` naming
    /// the read. The instrument counts every live read. Nothing dials.
    #[tokio::test]
    async fn the_live_arm_classifies_through_recorded_reads() {
        use crate::keys::{DerivationLabel, MasterKeySource as _};
        use crate::reads::{keys, Recorded, RecordedReads};
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        let Some(chain_url) = urls() else {
            return;
        };
        let Some(owner) = owner().await else {
            return;
        };
        crate::warm_dart_parameters();
        let db = crate::db::ChainDb::connect(&chain_url)
            .await
            .expect("chain pool");

        let n = 78u8;
        let f = |slot: u8| format!("dd44bb00-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        for t in [
            "chain_asset_seats",
            "chain_assets",
            "assets",
            "legal_entities",
            "tenants",
        ] {
            let col = if t == "tenants" { "id" } else { "tenant_id" };
            sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
                .bind(&tenant)
                .execute(&owner)
                .await
                .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
        }
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Live Arm Co',$2)")
            .bind(&tenant)
            .bind(format!("live-arm-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Live Arm Ltd','company','GB',$3)")
            .bind(f(2)).bind(&tenant).bind(format!("LIVEARM{n:03}"))
            .execute(&owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Live Arm','equity_share',1000)",
        )
        .bind(f(3))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("asset");
        const ASSET: u32 = 4478;
        let chain_asset: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id")
            .bind(&tenant).bind(f(3)).bind(format!("ZZLIVEA{n:03}")).bind(i64::from(ASSET))
            .fetch_one(&owner).await.expect("chain asset");
        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let p = seat.inner().public_keys();
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1::uuid,$2::uuid,0,$3,$4,true,true,now())",
        )
        .bind(&tenant)
        .bind(chain_asset)
        .bind(p.acct.encode())
        .bind(p.enc.encode())
        .execute(&owner)
        .await
        .expect("seat row");
        // THE TABLE FIRST, as the prologue does: a bounded trial must not pay
        // for it (see `TIER2_BOUND`).
        crate::warm_baby_steps();
        let catalogue = seat_catalogue(&db).await.expect("catalogue");

        // STRANGER B's REFERENCE, from the fixture at its canonical hash.
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
        let bytes = std::fs::read(dir.join("events-25833460.scale")).expect("the fixture");
        let records: Vec<EventRecord<RuntimeEvent>> =
            Decode::decode(&mut &bytes[..]).expect("the block decodes");
        let refused = harvest_block(25_833_460, &records).expect("harvested");
        let reference = refused[0].settlement_ref;
        // The status event: settlement-level, no legs in its payload.
        let event = refused
            .iter()
            .find(|r| r.kind == "ConfidentialAssets.SettlementStatusUpdated")
            .expect("the 03")
            .clone();
        let head = BlockHash::from_slice(
            &hex::decode("7d7e876f8e6a3a2aa09f993c4924c7e4018a4a3ca02629b210978df21e40ae40")
                .unwrap(),
        );
        let at = || RecordedReads::at(25_882_434, head);

        // (a) AS THE CHAIN ANSWERED: no leg count — pruned at finalization.
        let reads = at().record(keys::settlement_leg_count(&reference), Recorded::Absent);
        let mut cost = Tier2Cost::default();
        let verdict = classify_by_key(
            &db,
            Some(&reads),
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("classifies");
        match verdict {
            Classification::Undecided { why } => assert!(
                why.contains("carries no legs and the chain holds none for its settlement"),
                "{why}"
            ),
            other => panic!("a pruned settlement is undecided, not {other:?}"),
        }
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 0,
                skipped_foreign: 0,
                live_reads: 1,
                previous_format: 0,
            }
        );

        // (b) SYNTHETIC: one leg, encrypted for the test seat — External.
        let stranger = crate::keys::EnvMasterSeed::new(
            "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210".into(),
        );
        let from = stranger
            .confidential(&DerivationLabel::issuer("live-x"))
            .expect("stranger sender");
        let to = stranger
            .confidential(&DerivationLabel::investor("live-y"))
            .expect("stranger receiver");
        let asset_state =
            AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc]).expect("asset");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            ASSET,
            250,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");
        let reads = at()
            .record(keys::settlement_leg_count(&reference), Recorded::U32(1))
            .record(
                keys::settlement_leg(&reference, 0),
                Recorded::Bytes(encrypted.encode()),
            );
        let mut cost = Tier2Cost::default();
        let verdict = classify_by_key(
            &db,
            Some(&reads),
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("classifies");
        match verdict {
            Classification::External {
                on_chain_asset_id, ..
            } => assert_eq!(on_chain_asset_id, ASSET),
            other => panic!("a leg under our seat classifies External, not {other:?}"),
        }
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 1,
                skipped_foreign: 0,
                live_reads: 2,
                previous_format: 0,
            }
        );

        // (e) A REVEALED FOREIGN ASSET ID (5(b)): a leg in an asset we never
        // issued, its id revealed — skipped at the decode, no key touched,
        // counted as skipped and not as tried; the verdict is Foreign. It is
        // encrypted to OUR OWN seat on purpose: a trial would open it and the
        // catalogue would then disagree and halt, so "Foreign" here proves no
        // key was touched (a first draft hid the id by `LegConfig::default()`
        // and met exactly that halt).
        let foreign_state =
            AssetState::new::<PolymeshLimits>(ASSET + 1, &[(p.acct, p.enc)], &[p.enc])
                .expect("a foreign asset's state");
        let (enc_keys, med_keys) = foreign_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let revealed = polymesh_dart::LegConfig {
            reveal_asset_id: true,
            ..Default::default()
        };
        let (_, foreign, _) = Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            ASSET + 1,
            250,
        )
        .expect("leg")
        .encrypt(&mut rng, revealed.into(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");
        let reads = at()
            .record(keys::settlement_leg_count(&reference), Recorded::U32(1))
            .record(
                keys::settlement_leg(&reference, 0),
                Recorded::Bytes(foreign.encode()),
            );
        let mut cost = Tier2Cost::default();
        let verdict = classify_by_key(
            &db,
            Some(&reads),
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("classifies");
        assert!(
            matches!(verdict, Classification::Foreign),
            "a revealed foreign id is Foreign at the decode, not {verdict:?}"
        );
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 0,
                skipped_foreign: 1,
                live_reads: 2,
                previous_format: 0,
            },
            "skipped, never tried"
        );

        // (c) THE COUNT UNREADABLE — undecided, naming the read.
        let reads = at().record(
            keys::settlement_leg_count(&reference),
            Recorded::Unreadable("timed out".into()),
        );
        let mut cost = Tier2Cost::default();
        match classify_by_key(
            &db,
            Some(&reads),
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("classifies")
        {
            Classification::Undecided { why } => assert!(why.contains("timed out"), "{why}"),
            other => panic!("an unreadable count is undecided, not {other:?}"),
        }

        // (d) THE LEG UNREADABLE — undecided, naming the leg.
        let reads = at()
            .record(keys::settlement_leg_count(&reference), Recorded::U32(1))
            .record(
                keys::settlement_leg(&reference, 0),
                Recorded::Unreadable("boom".into()),
            );
        let mut cost = Tier2Cost::default();
        match classify_by_key(
            &db,
            Some(&reads),
            &seat.inner().enc,
            &catalogue,
            &event,
            &mut cost,
        )
        .await
        .expect("classifies")
        {
            Classification::Undecided { why } => {
                assert!(why.contains("leg 0") && why.contains("boom"), "{why}")
            }
            other => panic!("an unreadable leg is undecided, not {other:?}"),
        }
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 0,
                skipped_foreign: 0,
                live_reads: 2,
                previous_format: 0,
            }
        );
    }

    /// PR 10, item 11 — THE TIER-2 COST ON THE LINE, in both branches of the
    /// tail: the external-cycle question (paste 94's 48–51 s against 3–8 s)
    /// is answered by a figure the cycle prints, not one it is believed to have.
    #[test]
    fn the_cost_tail_carries_the_tier_two_figure_in_both_branches() {
        let base = ScanReport {
            elapsed_ms: 900,
            node_reads: 5,
            time_reads: 1,
            tier2_ms: 7,
            legs_tried: 3,
            skipped_foreign: 1,
            live_reads: 2,
            connect_ms: 11,
            prologue_ms: 13,
            ..Default::default()
        };
        assert_eq!(
            base.cost(),
            "900 ms, 5 node reads, 1 time reads, tier2 7 ms (3 legs tried, 1 skipped foreign \
             asset, 2 live reads, bound 10 s), connect 11 ms, prologue 13 ms"
        );
        let blocks = ScanReport { blocks: 3, ..base };
        assert_eq!(
            blocks.cost(),
            "900 ms, 300 ms/block, 5 node reads, 1 time reads, tier2 7 ms (3 legs tried, \
             1 skipped foreign asset, 2 live reads, bound 10 s), connect 11 ms, prologue 13 ms"
        );
    }

    /// STOP 2 (c) — THE NEW EVENTS ARE KNOWN AND NOT OURS. `RequiredClaimRemoved`
    /// for the mediator (variant 27, `RoleKind::Mediator` = 2, in the vendored
    /// 8002000 metadata) decodes through the generated bindings, is harvested
    /// as nothing, and is the one line the scan prints for it; a settlement
    /// event beside it gets no such line.
    #[test]
    fn a_required_claim_event_is_lined_and_not_harvested() {
        let removed = decode_record(&record_bytes(27, &[2])).expect("8002000 knows the event");
        let ours = decode_record(&record_bytes(16, &{
            let mut f = a_ref().to_vec();
            f.push(2); // SettlementStatusUpdated { status: Rejected }
            f
        }))
        .expect("a roster event");
        let records = vec![removed, ours];
        let harvested = harvest_block(7, &records).expect("harvests");
        assert_eq!(
            harvested
                .iter()
                .map(|h| h.kind.as_str())
                .collect::<Vec<_>>(),
            ["ConfidentialAssets.SettlementStatusUpdated"],
            "the claim event is not ours to harvest"
        );
        let lines = required_claim_lines(7, &records);
        assert_eq!(
            lines.len(),
            1,
            "one line, for the claim event alone: {lines:?}"
        );
        assert!(
            lines[0].contains("block 7")
                && lines[0].contains("RequiredClaimRemoved")
                && lines[0].contains("Mediator"),
            "{}",
            lines[0]
        );
    }

    /// STOP 2 (b) — A LEG OF THE PREVIOUS FORMAT IS READ THROUGH AND
    /// CLASSIFIED AS v0.1.0 CLASSIFIED IT, never `Undecided` (which the
    /// interpreter would defer for ever) and never set aside (the review's
    /// finding 1: a pre-upgrade settlement of ours would have been dropped).
    ///
    /// S1's `SettlementCreated` (the fixture at 25803994, encrypted under DART
    /// v0.1.0, revealing asset 38) reaches tier 2 as a stranger's would. Its
    /// leg decodes as SCALE and not as v1.0.0's layout; read through, it is
    /// foreign at the pre-filter under a catalogue without 38 — no key tried —
    /// and tried under 38's supply under one that holds it, where this test's
    /// seat is not its seat. Both count the leg as the previous format. That a
    /// pre-upgrade leg OF OURS opens through the same read is the golden's
    /// (`prover_state`, `a_pre_upgrade_leg_of_ours_opens_read_through`).
    #[tokio::test]
    async fn a_leg_of_the_previous_format_is_read_through_and_classified_as_before() {
        let Some(db) = db().await else {
            return;
        };
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
        let bytes = std::fs::read(dir.join("events-25803994.scale")).expect("the fixture");
        let records: Vec<EventRecord<RuntimeEvent>> =
            Decode::decode(&mut &bytes[..]).expect("the block decodes");
        let created = harvest_block(25_803_994, &records)
            .expect("harvested")
            .into_iter()
            .find(|r| r.kind == "ConfidentialAssets.SettlementCreated")
            .expect("S1's creation");
        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("seat");
        let catalogue = SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(39),
            supplies: [(39, 1_000)].into(),
        };
        let mut cost = Tier2Cost::default();
        let verdict = classify_by_key(
            &db,
            None::<&crate::reads::RecordedReads>,
            &seat.inner().enc,
            &catalogue,
            &created,
            &mut cost,
        )
        .await
        .expect("classifies");
        assert!(
            matches!(verdict, Classification::Foreign),
            "a stranger's v0.1.0 leg is foreign, as v0.1.0 read it — not {verdict:?}"
        );
        assert_eq!(
            cost,
            Tier2Cost {
                legs_tried: 0,
                skipped_foreign: 1,
                live_reads: 0,
                previous_format: 1,
            },
            "read through, then skipped at the pre-filter: no key tried"
        );
    }
}
