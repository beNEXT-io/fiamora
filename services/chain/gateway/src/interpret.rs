//! THE INTERPRETERS — SPEC-0004 C42/C45, reading the harvest and nothing else.
//!
//! The watcher records what the chain SAID, verbatim and in the chain's own
//! coordinates. This module says what it MEANS to a tenant. The split is the
//! point: re-interpretation never needs the chain again, so a corrected reading
//! is a re-run over rows we already hold rather than a second pass over
//! twenty-five million blocks.
//!
//! # At-least-once, and why that is enough
//!
//! The interpreter's cursor advances AFTER the writes it accounts for, not with
//! them. A crash in between re-interprets the block — and every transition here
//! is idempotent by construction, so re-interpreting changes nothing:
//!
//!   * leg statuses are ASSIGNMENTS (`sender_status = 'affirmed'`), so applying
//!     twice lands in the same place;
//!   * settlement timestamps use `coalesce`, so the first observation wins and
//!     the second is a no-op;
//!   * holdings deltas are APPENDS, which are not naturally idempotent — so they
//!     carry the harvest's `(block_number, event_index)` AND THE ACCOUNT, and a
//!     unique index on that triple makes the second insert nothing (migration
//!     0038). The account is not decoration: one claim appends TWO rows at the
//!     same coordinates, the sender's `-amount` and the receiver's `+amount`, so
//!     a two-column key would swallow the second and move the tokens one way
//!     only (S3-8).
//!
//! The alternative — one transaction spanning the writes and the cursor — is not
//! available: the writes are tenant-scoped through `withTenant` and one block
//! can carry several tenants' events, which is the same wall ruling 24 met.
//! Idempotence is what buys the cursor its freedom.
//!
//! # Every transition cites the event it interprets
//!
//! `transition_for` is one match over the chain's own vocabulary, and the arms
//! are the spec's transition table. An event whose kind has NO ARM AT ALL is a
//! HALT — `apply_one` bails and the pass stops, because the two vocabularies
//! have drifted and that is a finding (C42). The kinds we hold but do not act on
//! are a different thing: they carry `Transition::RecordedOnly`, which is
//! recorded and counted and never dropped (C43), because a fact we do not
//! interpret is still a fact we hold.
use anyhow::{Context, Result};
use uuid::Uuid;

use crate::watcher::{Harvested, SETTLEMENT_KINDS};

/// What one interpretation pass did.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct InterpretReport {
    /// The first block the pass read (the cursor + 1, or the harvest's
    /// beginning on a cold start).
    pub from: i64,
    /// The last block the pass read — the window's end, or the watcher's
    /// cursor when caught up.
    pub to: i64,
    /// Every event the pass resolved or deferred — the sum of the buckets.
    pub events: u64,
    /// Events that wrote at least one row.
    pub applied: u64,
    /// Events whose settlement we hold no row for — an external settlement not
    /// yet ingested. Deferred, never dropped: the row arrives with the R2 arc and
    /// re-interpretation picks them up, which is what makes the harvest worth
    /// keeping verbatim.
    pub deferred: u64,
    /// Kinds we record but do not yet act on. Counted so "we saw it and did
    /// nothing" is visible rather than indistinguishable from "we never saw it".
    pub uninterpreted: u64,
    /// The interpreter's cursor is AT the watcher's — nothing further harvested.
    /// Distinct from an empty window (F-C2): a window with zero events and more
    /// harvested ahead is not caught up.
    pub caught_up: bool,
    /// The settlements this pass changed a row of (P36) — sorted, deduplicated.
    pub touched: Vec<Uuid>,
    /// Every apply that matched NO row, named by the event that produced it
    /// (P36). A guarded UPDATE that matched nothing used to fold silently into
    /// `applied` as a zero.
    pub zero_row_notes: Vec<String>,
    /// Events whose only effect was to RAISE a job (F-D2): the sender's affirm
    /// at SettlementCreated, the claim and counter update at Executed. A raise
    /// is a bucket — it used to read as "recorded only" or as nothing at all.
    pub raised: u64,
    /// Events the interpreter recognised and had nothing to write for: a
    /// Pending or Executed status with no raise of ours, a Finalized that the
    /// history already reached (F-D3). Distinct from a zero-row apply, which
    /// MEANT to write.
    pub nothing_to_write: u64,
    /// Leg writes that preceded their leg — F-S5C-1 (PR 10, item 4). A per-leg
    /// event for a settlement whose legs the ingest has not written yet is
    /// EARLY rather than "matched nothing": the event was right and the row was
    /// late. Counted here, named in words, and replayed by the ingest once it
    /// writes the legs (`replay_leg_events`).
    pub early: u64,
    /// Holdings rows the pass APPENDED (PR 11, item 1(c)) — the Claimed arm's
    /// two deltas per claim, counted from the INSERT's `rows_affected`.
    pub holdings_written: u64,
    /// Holdings rows the pass REFUSED — already present under the unique index
    /// of 0038 (`on conflict … do nothing` returns zero rows). A replayed claim
    /// still reads `applied` on the pass line (the leg assignment matches a row),
    /// so this count is the only witness that the projection was not touched:
    /// the rebuild's second run reads `0 written, N refused`.
    pub holdings_refused: u64,
}

impl InterpretReport {
    /// THE BUCKETS SUM TO THE EVENTS — F-D2. Every event the pass resolved or
    /// deferred lands in exactly one of: applied (wrote rows), raised (only
    /// raised a job), deferred, recorded only, nothing to write, matched nothing.
    /// Seen three times at the founder's drive before this held: a pass line
    /// whose buckets did not add up, because a raise was not a bucket.
    pub fn accounted(&self) -> bool {
        self.events
            == self.applied
                + self.raised
                + self.early
                + self.deferred
                + self.uninterpreted
                + self.nothing_to_write
                + self.zero_row_notes.len() as u64
    }

    /// THE PASS LINE, one home for `interpret-once` and `serve`: the window,
    /// the buckets (which sum to the events), and the settlements it touched —
    /// a raise touches its settlement too.
    pub fn pass_line(&self) -> String {
        let touched = if self.touched.is_empty() {
            "none".to_string()
        } else {
            self.touched
                .iter()
                .map(|u| u.to_string())
                .collect::<Vec<_>>()
                .join(", ")
        };
        format!(
            "blocks {}..{} — {} events: {} applied, {} raised, {} early, {} deferred, \
             {} recorded only, {} nothing to write, {} matched nothing — settlements: {touched}",
            self.from,
            self.to,
            self.events,
            self.applied,
            self.raised,
            self.early,
            self.deferred,
            self.uninterpreted,
            self.nothing_to_write,
            self.zero_row_notes.len()
        )
    }

    /// THE `holdings :` LINE (PR 11, item 1(c)) — printed under the pass line
    /// only when the pass reached a Claimed arm; `None` otherwise, so the
    /// seven-bucket pass line and every runbook that pins it are untouched.
    pub fn holdings_line(&self) -> Option<String> {
        if self.holdings_written + self.holdings_refused == 0 {
            return None;
        }
        Some(format!(
            "  holdings : {} row(s) written, {} refused (already present)",
            self.holdings_written, self.holdings_refused
        ))
    }

    /// `caught up : cursor at block N, nothing further harvested` — F-C2.
    pub fn caught_up_line(&self) -> String {
        format!(
            "caught up : cursor at block {}, nothing further harvested",
            self.to
        )
    }
}

/// What an event does to domain state. One arm per kind — kept in step with the
/// watcher's vocabulary by `every_kind_is_interpreted`, a RUNTIME assertion, NOT
/// by the compiler: `transition_for` matches on `&str` with a catch-all. This is
/// S3-1's sentence, which the fix landed on `transition_for` and left standing
/// here, sixty lines above its own correction (S3-9).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Transition {
    /// A leg's party status moves.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    LegStatus { party: Party, status: &'static str },
    /// The receiver claimed: the leg is claimed and balances move.
    Claimed,
    /// An affirmation was withdrawn.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Reverted { party: Party },
    /// The settlement's own status, as the chain reports it.
    SettlementStatus,
    /// No domain row of its own. `SettlementCreated` still raises the sender's
    /// affirm from here (ruling 42(a)); the rest are recorded and counted and
    /// nothing more. Named rather than defaulted.
    RecordedOnly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub enum Party {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Sender,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Receiver,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Mediator,
}

impl Party {
    fn status_column(self) -> &'static str {
        match self {
            Party::Sender => "sender_status",
            Party::Receiver => "receiver_status",
            Party::Mediator => "mediator_status",
        }
    }

    /// Where this side's withdrawal is stamped (migration 0050).
    ///
    /// The mediator has none and cannot: a mediator does not withdraw an
    /// affirmation, it rejects — a different event with a different meaning.
    /// Reaching this arm would be a `Transition::Reverted` for a party the chain
    /// never reverts, so it says so rather than inventing a column.
    fn reverted_column(self) -> &'static str {
        match self {
            Party::Sender => "sender_reverted_at",
            Party::Receiver => "receiver_reverted_at",
            Party::Mediator => unreachable!(
                "the chain emits no mediator revert — `MediatorRejected` is a refusal, \
                 not a withdrawal, and it maps to LegStatus rather than Reverted"
            ),
        }
    }
}

/// THE TRANSITION TABLE, in code — the spec's table and this function are the
/// same list, and a kind that reaches here without an arm does not compile.
///
/// THE `&str` MATCH IS NOT COMPILER-CHECKED, and this doc used to claim it was
/// ("a kind that reaches here without an arm does not compile"). It matches on a
/// string with a `_ => None` catch-all; nothing about it is exhaustive. What
/// keeps this table and the watcher's vocabulary in step is
/// `every_kind_is_interpreted`, a RUNTIME assertion over `SETTLEMENT_KINDS` that
/// the gate runs — a mechanism rather than a sentence (S3-1).
pub fn transition_for(kind: &str) -> Option<Transition> {
    Some(match kind {
        "ConfidentialAssets.SettlementCreated" => Transition::RecordedOnly,
        "ConfidentialAssets.SenderAffirmed" => Transition::LegStatus {
            party: Party::Sender,
            status: "affirmed",
        },
        "ConfidentialAssets.ReceiverAffirmed" => Transition::LegStatus {
            party: Party::Receiver,
            status: "affirmed",
        },
        "ConfidentialAssets.MediatorAffirmed" => Transition::LegStatus {
            party: Party::Mediator,
            status: "affirmed",
        },
        "ConfidentialAssets.MediatorRejected" => Transition::LegStatus {
            party: Party::Mediator,
            status: "rejected",
        },
        // NOW IT HAS A COLUMN AND A PRODUCER. It was `RecordedOnly` because the
        // spec's table called it "leg finalization progress" and there was
        // nowhere honest to put it; the leg's `finalized` status is that place,
        // and `counter_update` is the runner that makes the event happen at all.
        "ConfidentialAssets.SenderCounterUpdated" => Transition::LegStatus {
            party: Party::Sender,
            status: "finalized",
        },
        "ConfidentialAssets.SenderAffirmationReverted" => Transition::Reverted {
            party: Party::Sender,
        },
        "ConfidentialAssets.ReceiverAffirmationReverted" => Transition::Reverted {
            party: Party::Receiver,
        },
        "ConfidentialAssets.ReceiverClaimed" => Transition::Claimed,
        "ConfidentialAssets.SettlementStatusUpdated" => Transition::SettlementStatus,
        _ => return None,
    })
}

/// Every kind the watcher harvests has a transition. Asserted here rather than
/// hoped: the two lists are written in different files and would otherwise drift.
pub fn every_kind_is_interpreted() -> Result<()> {
    for kind in SETTLEMENT_KINDS {
        if transition_for(kind).is_none() {
            anyhow::bail!(
                "the watcher harvests {kind} and the interpreter has no arm for it — \
                 C43 requires every consumed event to name its transition"
            );
        }
    }
    Ok(())
}

/// A harvested row as the database hands it back: position, kind, reference,
/// leg, the verbatim payload, and the block's own clock — `None` for rows
/// harvested before 0052 (P33). Named because it is passed around, and because
/// an anonymous six-tuple is a shape nobody can read at the call site.
type HarvestRow = (
    i32,
    String,
    Vec<u8>,
    Option<i32>,
    Vec<u8>,
    Option<chrono::DateTime<chrono::Utc>>,
);

/// One event, resolved against the settlement it belongs to.
struct Resolved {
    tenant_id: Uuid,
    settlement_id: Uuid,
    event: Harvested,
    /// THE BLOCK'S OWN CLOCK (P33): what the DOMAIN `_at` columns this event
    /// writes are stamped with — `affirmed_at`, `rejected_at`, `settled_at` and
    /// their kin. `chain_holdings_events.observed_at` is the INGESTION clock and
    /// stays `now()` deliberately, as the harvest's own `observed_at` does: when
    /// we saw it is a different fact from when it happened, and the block number
    /// on the row is what recovers the second. `None` falls back to `now()` —
    /// and says so, once per block.
    block_time: Option<chrono::DateTime<chrono::Utc>>,
}

/// INGESTS AN EXTERNAL SETTLEMENT'S ROW — C36a/C43, the interpreter's half.
///
/// # Why the classification happens HERE and not at watch time
///
/// An ingest that failed after harvest-and-cursor committed would strand a
/// classified settlement looking foreign forever. And the row cannot be raised
/// at watch time regardless: the watch transaction is untenanted, and both
/// `chain_settlements` and `chain_jobs` are tenant-scoped — there is no tenant
/// to enter scope with until the leg is opened, which is the very thing that
/// determines it.
///
/// So the interpreter decrypts, learns the tenant, writes the row, and raises
/// the job that fills the legs. All of it is OFFLINE: `try_open_leg` needs only
/// the harvested ciphertext and a derived key, so the gate stays network-free
/// (C54). The part that needs the chain — resolving a stranger's encryption key
/// to an account key — is the job's, and is the "read once" the row then
/// remembers.
///
/// # Deferred is not dropped, and unclassifiable is not foreign
///
/// A `SettlementCreated` this cannot open is one in an asset we hold no seat on
/// — genuinely not ours, and the watcher should never have harvested it. It is
/// reported rather than skipped, because the alternative is a settlement sitting
/// deferred forever with nothing saying why.
async fn ingest_external(
    db: &crate::db::ChainDb,
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &crate::watcher::SeatCatalogue,
    settlement_ref: &[u8],
    payload: &[u8],
) -> Result<Option<(Uuid, Uuid)>> {
    let legs = crate::watcher::legs_of(payload)?;
    let mut opened = None;
    for leg in &legs {
        let encrypted = <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &leg[..])
            .context("a harvested leg did not decode")?;
        if let Some(leg) = crate::watcher::try_open_leg(seat, catalogue, &encrypted) {
            opened = Some(leg);
            break;
        }
    }
    let Some(leg) = opened else {
        anyhow::bail!(
            "harvested settlement {} opens under none of our seat keys — the watcher \
             classified it as ours and the interpreter cannot, which is a disagreement \
             between tier 2 and this ingest rather than a foreign settlement",
            hex::encode(settlement_ref)
        );
    };

    // THE ASSET IS RESOLVED HERE AND KEPT — ruling 30. This call already knew
    // which chain asset the opened leg names; discarding it was what forced
    // every downstream consumer to guess by tenant-join.
    let Some((tenant_id, chain_asset_id)) =
        crate::prover_state::owner_of_asset_public(db, leg.asset_id).await?
    else {
        anyhow::bail!(
            "a leg opened under our seat names asset {} which is not in our catalogue — \
             the seat and the catalogue disagree about what we issued",
            leg.asset_id
        );
    };

    // THE ROW, AND THE OBLIGATION TO FILL IT, IN ONE TRANSACTION. A row with no
    // job would sit legless forever; a job with no row would fail on every drain.
    let reference = settlement_ref.to_vec();
    let row = db
        .with_tenant(tenant_id, move |tx| {
            Box::pin(async move {
                let id: Option<uuid::Uuid> = sqlx::query_scalar(
                    "insert into chain_settlements
                         (tenant_id, origin, settlement_ref, domain_state, chain_asset_id)
                     values ($1, 'external', $2, 'pending', $3)
                     -- THE PREDICATE REPEATED. `chain_settlements_ref_key` is
                     -- PARTIAL (`where settlement_ref is not null`), and a
                     -- conflict target must match a partial index or Postgres
                     -- refuses outright — the same lesson `chain_jobs`'
                     -- idempotency key taught, in a second table.
                     on conflict (settlement_ref) where settlement_ref is not null do nothing
                     returning id",
                )
                .bind(tenant_id)
                .bind(&reference)
                .bind(chain_asset_id)
                .fetch_optional(&mut **tx)
                .await
                .context("ingest the external settlement's row")?;

                if let Some(id) = id {
                    // NAMED — P34, ruling 38. The job says which settlement it
                    // serves in the column made for it, not only in its
                    // `domain_ref`; `tenant_of_settlement` and every reader with
                    // a settlement_id door can then find it without parsing.
                    sqlx::query(
                        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id)
                         values ($1, 'ingest', $2::text, 'queued', $3)
                         on conflict (kind, domain_ref) where state <> 'failed' do nothing",
                    )
                    .bind(tenant_id)
                    .bind(id.to_string())
                    .bind(id)
                    .execute(&mut **tx)
                    .await
                    .context("raise the obligation to fill the legs")?;
                }
                // THE ROW EITHER WAY. `on conflict do nothing` yields no id
                // when the row already exists, and re-interpretation must still
                // resolve it — so it is read back rather than reported absent.
                let id = match id {
                    Some(id) => Some(id),
                    None => sqlx::query_scalar(
                        "select id from chain_settlements where settlement_ref = $1",
                    )
                    .bind(&reference)
                    .fetch_optional(&mut **tx)
                    .await
                    .context("read back the settlement we just ingested")?,
                };
                Ok(id.map(|id| (tenant_id, id)))
            })
        })
        .await?;
    Ok(row)
}

/// Reads harvested events for a block, and resolves each to its settlement.
///
/// Un-contexted, because the harvest is untenanted and the resolution is what
/// produces the tenant — the same ordering ruling 24 established for the watcher.
async fn resolve_block(
    db: &crate::db::ChainDb,
    seat: Option<(
        &polymesh_dart::EncryptionKeyPair,
        &crate::watcher::SeatCatalogue,
    )>,
    block: i64,
) -> Result<(Vec<Resolved>, u64)> {
    let rows: Vec<HarvestRow> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select event_index, kind, settlement_ref, leg_id, payload, block_time
                       from chain_events where block_number = $1
                      order by event_index",
                )
                .bind(block)
                .fetch_all(&mut **tx)
                .await
                .context("read a block's harvest")?;
                Ok(rows)
            })
        })
        .await?;

    if rows.is_empty() {
        return Ok((Vec::new(), 0));
    }

    let refs: Vec<Vec<u8>> = {
        let mut v: Vec<Vec<u8>> = rows.iter().map(|r| r.2.clone()).collect();
        v.sort();
        v.dedup();
        v
    };
    let owners: Vec<(Vec<u8>, Uuid, Uuid)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select settlement_ref, tenant_id, id from chain_settlements
                      where settlement_ref = any($1)",
                )
                .bind(&refs)
                .fetch_all(&mut **tx)
                .await
                .context("resolve harvested events to their settlements")?;
                Ok(rows)
            })
        })
        .await?;
    let owners: std::collections::HashMap<Vec<u8>, (Uuid, Uuid)> =
        owners.into_iter().map(|(r, t, s)| (r, (t, s))).collect();

    let mut out = Vec::new();
    let mut deferred = 0u64;
    let mut ingested: std::collections::HashMap<Vec<u8>, (Uuid, Uuid)> =
        std::collections::HashMap::new();

    // INGEST BEFORE RESOLVING, so a settlement created and acted on in the SAME
    // block is resolvable by the time its per-leg events are read. Without this
    // the row would arrive a pass later and every event in its own block would
    // defer once for nothing.
    //
    // `seat` is `None` in the deterministic gate: ingesting needs a derived key
    // but no chain (C54), and the tests that exercise transitions have no
    // external settlements to ingest.
    if let Some((seat, catalogue)) = seat {
        for (_, kind, settlement_ref, _, payload, _) in &rows {
            if kind != "ConfidentialAssets.SettlementCreated" || owners.contains_key(settlement_ref)
            {
                continue;
            }
            if let Some(row) = ingest_external(db, seat, catalogue, settlement_ref, payload).await?
            {
                ingested.insert(settlement_ref.clone(), row);
            }
        }
    }

    for (event_index, kind, settlement_ref, leg_id, payload, block_time) in rows {
        let Some((tenant_id, settlement_id)) = owners
            .get(&settlement_ref)
            .or_else(|| ingested.get(&settlement_ref))
            .copied()
        else {
            // DEFERRED, NOT DROPPED. We hold the event; we do not yet hold the
            // settlement it belongs to. The row arrives when the R2 arc ingests
            // external settlements, and re-interpretation finds it then.
            deferred += 1;
            continue;
        };
        let Ok(reference) = <[u8; 32]>::try_from(settlement_ref.as_slice()) else {
            anyhow::bail!("a harvested settlement reference is not 32 bytes");
        };
        out.push(Resolved {
            tenant_id,
            settlement_id,
            event: Harvested {
                block_number: block,
                event_index,
                kind,
                settlement_ref: reference,
                leg_id,
                payload,
            },
            block_time,
        });
    }
    Ok((out, deferred))
}

/// Applies one block's resolved events, grouped by tenant.
///
/// Grouped because `with_tenant` pins a transaction to one tenant and a block
/// can carry several. Within a tenant the events are applied in `event_index`
/// order, which is chain order — the ordinal `chain_events` exists to provide.
/// What one apply did: rows changed, or nothing to change.
///
/// The distinction P36 turns on. A transition that has nothing to write
/// (`Executed`, `Pending`, a recorded-only kind) is `Nothing`; a guarded UPDATE
/// that matched no row is `Rows(0)`, and THAT is the case worth a line —
/// `applied 0 rows for <kind> at B:I — nothing matched` — because the interpreter
/// meant to change something and the row was not where it expected.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Applied {
    Rows(u64),
    /// The event's only effect was to raise a job (F-D2): a bucket of its own,
    /// and the settlement it raised for is touched.
    Raised,
    /// A leg write for a settlement that has NO leg rows yet — F-S5C-1. Not
    /// `Rows(0)`: the row is late, not missing, and the ingest replays the
    /// write once it has written the legs.
    Early,
    Nothing,
}

/// What one block's events did, bucketed — every event in exactly one.
#[derive(Debug, Default)]
struct BlockApplied {
    /// Events that wrote at least one row.
    applied: u64,
    /// Events whose only effect was a raise.
    raised: u64,
    /// Recorded-only kinds that raised nothing.
    recorded_only: u64,
    /// Events the interpreter had nothing to write for.
    nothing_to_write: u64,
    /// Leg writes that preceded their leg (F-S5C-1).
    early: u64,
    touched: Vec<Uuid>,
    zero_row_notes: Vec<String>,
    /// Each early write named — the event, its coordinates, and that the
    /// ingest replays it.
    early_notes: Vec<String>,
    /// The holdings rows written and refused across the block's applies.
    holdings: HoldingsTally,
}

/// WHAT THE CLAIMED ARM DID TO THE PROJECTION — counted from each INSERT's
/// `rows_affected`: one row written, or zero when the unique index of 0038
/// refused it (`on conflict … do nothing`). Threaded through `apply_one` so
/// the pass and the ingest's replay both know (PR 11, item 1(c)).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct HoldingsTally {
    /// Rows appended.
    pub written: u64,
    /// Rows refused — already present.
    pub refused: u64,
}

/// Applies one block's resolved events, grouped by tenant: the buckets, the
/// settlements touched (by a write OR a raise), and every zero-row apply named (P36).
async fn apply_block(db: &crate::db::ChainDb, resolved: Vec<Resolved>) -> Result<BlockApplied> {
    let mut by_tenant: std::collections::BTreeMap<Uuid, Vec<Resolved>> =
        std::collections::BTreeMap::new();
    for r in resolved {
        by_tenant.entry(r.tenant_id).or_default().push(r);
    }

    let mut total = BlockApplied::default();
    for (tenant_id, events) in by_tenant {
        let part: BlockApplied = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let mut part = BlockApplied::default();
                    for r in &events {
                        match apply_one(tx, r, &mut part.holdings).await? {
                            Applied::Rows(0) => part.zero_row_notes.push(format!(
                                "applied 0 rows for {} at {}:{} — nothing matched",
                                r.event.kind, r.event.block_number, r.event.event_index
                            )),
                            Applied::Rows(_) => {
                                part.applied += 1;
                                part.touched.push(r.settlement_id);
                            }
                            Applied::Raised => {
                                part.raised += 1;
                                part.touched.push(r.settlement_id);
                            }
                            Applied::Early => {
                                part.early += 1;
                                part.touched.push(r.settlement_id);
                                part.early_notes.push(format!(
                                    "leg write for {} at {}:{} is early — the legs are not \
                                     ingested yet; replayed by the ingest",
                                    r.event.kind, r.event.block_number, r.event.event_index
                                ));
                            }
                            Applied::Nothing => {
                                if matches!(
                                    transition_for(&r.event.kind),
                                    Some(Transition::RecordedOnly)
                                ) {
                                    part.recorded_only += 1;
                                } else {
                                    part.nothing_to_write += 1;
                                }
                            }
                        }
                    }
                    Ok(part)
                })
            })
            .await?;
        total.applied += part.applied;
        total.raised += part.raised;
        total.recorded_only += part.recorded_only;
        total.nothing_to_write += part.nothing_to_write;
        total.early += part.early;
        total.holdings.written += part.holdings.written;
        total.holdings.refused += part.holdings.refused;
        total.touched.extend(part.touched);
        total.zero_row_notes.extend(part.zero_row_notes);
        total.early_notes.extend(part.early_notes);
    }
    Ok(total)
}

/// WHAT A LEG WRITE THAT MATCHED NO ROW MEANS — F-S5C-1 (PR 10, item 4).
///
/// Zero rows for a settlement that has leg rows is `Rows(0)`: the leg id was
/// not where the interpreter expected, a zero-row note (P36). Zero rows for a
/// settlement that has NO leg rows is `Early`: the ingest has not written them
/// yet — the event was right and the row was late — and the ingest replays
/// the reference's harvested leg events once it has (`replay_leg_events`).
/// One writer of leg statuses, the transition table; one replay routine.
async fn leg_write(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
    rows: u64,
) -> Result<Applied> {
    if rows > 0 {
        return Ok(Applied::Rows(rows));
    }
    let legs: i64 =
        sqlx::query_scalar("select count(*) from chain_settlement_legs where settlement_id = $1")
            .bind(settlement_id)
            .fetch_one(&mut **tx)
            .await
            .context("count the settlement's legs")?;
    Ok(if legs == 0 {
        Applied::Early
    } else {
        Applied::Rows(0)
    })
}

/// REPLAYS A REFERENCE'S HARVESTED LEG EVENTS through the one transition table
/// — the ingest's half of F-S5C-1, called INSIDE its transaction, after it has
/// written the legs. Every per-leg event of the reference, in `(block, index)`
/// order, through `apply_one`: assignment, so a write that already landed
/// lands in the same place, and a write that was early lands for the first
/// time. The ingest never composes a status itself.
///
/// Returns how many events were replayed, and what the replay did to the
/// projection (a replayed claim writes its two rows once, then refuses them).
pub async fn replay_leg_events(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    tenant_id: Uuid,
    settlement_id: Uuid,
    reference: &[u8],
) -> Result<(u64, HoldingsTally)> {
    let Ok(settlement_ref) = <[u8; 32]>::try_from(reference) else {
        anyhow::bail!("a settlement reference is not 32 bytes");
    };
    let rows: Vec<HarvestRow> = sqlx::query_as(
        "select event_index, kind, settlement_ref, leg_id, payload, block_time
           from chain_events
          where settlement_ref = $1 and leg_id is not null
          order by block_number, event_index",
    )
    .bind(reference)
    .fetch_all(&mut **tx)
    .await
    .context("read the reference's harvested leg events")?;
    let blocks: Vec<i64> = sqlx::query_scalar(
        "select block_number from chain_events
          where settlement_ref = $1 and leg_id is not null
          order by block_number, event_index",
    )
    .bind(reference)
    .fetch_all(&mut **tx)
    .await
    .context("read the leg events' blocks")?;
    let mut replayed = 0u64;
    let mut holdings = HoldingsTally::default();
    for ((event_index, kind, _, leg_id, payload, block_time), block_number) in
        rows.into_iter().zip(blocks)
    {
        let resolved = Resolved {
            tenant_id,
            settlement_id,
            event: Harvested {
                block_number,
                event_index,
                kind,
                settlement_ref,
                leg_id,
                payload,
            },
            block_time,
        };
        apply_one(tx, &resolved, &mut holdings).await?;
        replayed += 1;
    }
    Ok((replayed, holdings))
}

/// HOW MANY LEG WRITES ARE STILL EARLY — the epilogue's count (item 4):
/// harvested per-leg events whose settlement we hold a row for and whose legs
/// the ingest has not written yet. Zero once every ingest has run and
/// replayed; a number is the queue's backlog, or a finding.
///
/// TAKEN UNDER EACH SETTLEMENT'S TENANT — F-S7-2 (Sitting Seven, record 0.8,
/// ruled at 2.13). This ran in one untenanted transaction, and
/// `chain_settlement_legs` has only its tenant-isolation policy under FORCE
/// RLS (0026): the service role saw no leg row of anyone's, the `not exists`
/// was vacuously true, and the count was every harvested leg event of every
/// settlement — 12 on a database where every leg existed, 23 by the close,
/// never falling (the pass line's `early` bucket, decided inside the apply's
/// tenant context, was right throughout). The tenants are discovered through
/// `chain_settlements`' service discovery policy (0037) — what that policy is
/// for — and the count itself runs in `with_tenant`, where that tenant's legs
/// are visible. The predicate names the tenant because the discovery policy
/// shows every tenant's settlements there too. No policy widens; the tenant
/// is plumbed. `tests/early_not_yet_replayed.rs` is the service-role test
/// that would have caught it.
pub async fn early_not_yet_replayed(db: &crate::db::ChainDb) -> Result<i64> {
    let tenants: Vec<Uuid> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                sqlx::query_scalar(
                    "select distinct s.tenant_id from chain_settlements s
                      where exists (select 1 from chain_events e
                                     where e.settlement_ref = s.settlement_ref
                                       and e.leg_id is not null)",
                )
                .fetch_all(&mut **tx)
                .await
                .context("discover the tenants with harvested leg events")
            })
        })
        .await?;
    let mut total = 0i64;
    for tenant_id in tenants {
        let n: i64 = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    sqlx::query_scalar(
                        "select count(*) from chain_events e
                           join chain_settlements s on s.settlement_ref = e.settlement_ref
                          where s.tenant_id = $1
                            and e.leg_id is not null
                            and not exists (select 1 from chain_settlement_legs l
                                             where l.settlement_id = s.id)",
                    )
                    .bind(tenant_id)
                    .fetch_one(&mut **tx)
                    .await
                    .context("count the tenant's leg writes not yet replayed")
                })
            })
            .await?;
        total += n;
    }
    Ok(total)
}

/// HOW MANY LEGS OF OURS ARE STILL AFFIRMED, EITHER SIDE — rulings 37, 40, 42.
///
/// # What "ours" means, and why it is decided here
///
/// A leg is OURS when its `sender_account_key` OR its `receiver_account_key` is
/// one of this tenant's custody accounts. `chain_issuer_accounts` and
/// `chain_investor_accounts` are the two tables that hold them, and both are
/// tenant-scoped — so the `exists` runs inside the tenant context the
/// interpreter is already in, and RLS does the scoping rather than a predicate
/// anyone has to remember.
///
/// No key derivation, no chain read: the question is which keys we CUSTODY, and
/// the answer is two rows or no rows.
///
/// # Why this decides whether an obligation exists
///
/// A revert undoes OUR encumbrance. A stranger's affirmed leg is the stranger's
/// to revert, and raising a job for it produced the "revert with no legs of
/// ours" that ruling 36 records — an obligation nothing could discharge.
async fn our_affirmed_legs(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
) -> Result<i64> {
    // EITHER SIDE, since PR 9 — ruling 42. This counted affirmed SENDER legs
    // only, which was right while the sender's was the only affirmation we
    // produced. The receiver's affirmation is ours now too, and an affirmed
    // receiver of ours is exactly as encumbered as an affirmed sender: the
    // pallet holds their counter up until something reverts or claims.
    //
    // Counting only senders would have left a rejection after OUR RECEIVER
    // affirmed raising no revert at all, and the settlement reading `rejected`
    // for ever while our own investor's counter stayed raised.
    let n: i64 = sqlx::query_scalar(
        "select count(*) from chain_settlement_legs l
          where l.settlement_id = $1
            and ((l.sender_status = 'affirmed'
                  and (exists (select 1 from chain_issuer_accounts i
                                where i.account_public_key = l.sender_account_key)
                    or exists (select 1 from chain_investor_accounts v
                                where v.account_public_key = l.sender_account_key)))
              or (l.receiver_status = 'affirmed'
                  and (exists (select 1 from chain_issuer_accounts i
                                where i.account_public_key = l.receiver_account_key)
                    or exists (select 1 from chain_investor_accounts v
                                where v.account_public_key = l.receiver_account_key))))",
    )
    .bind(settlement_id)
    .fetch_one(&mut **tx)
    .await
    .context("count our affirmed legs, either side")?;
    Ok(n)
}

/// How many legs of this settlement are OURS, and how many of those are still
/// unclaimed — ruling 42(c)'s "every leg of ours".
///
/// # Both halves, because one of them is a trap
///
/// "Every leg of ours is claimed" folds to TRUE over an empty set. A settlement
/// none of whose legs we hold would therefore settle on a stranger's claim, and
/// tell an investor their money arrived on the strength of a transfer between
/// two other people. So the caller needs the TOTAL as well, and settles only
/// when we hold at least one and none of them is outstanding.
///
/// "Ours" is sender OR receiver: we may be either side of a leg, and by ruling
/// 42 the platform performs the receiver's claim as well as the sender's
/// affirmation.
async fn our_legs(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
) -> Result<(i64, i64)> {
    let row: (i64, i64) = sqlx::query_as(
        "select count(*),
                count(*) filter (where l.claimed_at is null)
           from chain_settlement_legs l
           join chain_settlements s on s.id = l.settlement_id
          where l.settlement_id = $1
            and (exists (select 1 from chain_issuer_accounts a
                          where a.tenant_id = s.tenant_id
                            and a.account_public_key in (l.sender_account_key,
                                                         l.receiver_account_key))
              or exists (select 1 from chain_investor_accounts a
                          where a.tenant_id = s.tenant_id
                            and a.account_public_key in (l.sender_account_key,
                                                         l.receiver_account_key)))",
    )
    .bind(settlement_id)
    .fetch_one(&mut **tx)
    .await
    .context("count the legs of ours, and the ones still unclaimed")?;
    Ok(row)
}

/// WHICH SIDES OF OURS ARE AFFIRMED — ruling 47.
///
/// A revert discharges ONE side of ONE settlement, so the rejection has to raise
/// one obligation per side that is actually encumbered. Both affirmed and we owe
/// two; only the receiver's and we owe exactly that one, at `:receiver` — the
/// case that previously raised a job which found no sender leg of ours, printed
/// the discharged line and reported done, which is ruling 40(c)'s shape on the
/// other side.
async fn our_affirmed_sides(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
) -> Result<(bool, bool)> {
    let row: (i64, i64) = sqlx::query_as(
        "select
           count(*) filter (where l.sender_status = 'affirmed'
                              and (exists (select 1 from chain_issuer_accounts i
                                            where i.account_public_key = l.sender_account_key)
                                or exists (select 1 from chain_investor_accounts v
                                            where v.account_public_key = l.sender_account_key))),
           count(*) filter (where l.receiver_status = 'affirmed'
                              and (exists (select 1 from chain_issuer_accounts i
                                            where i.account_public_key = l.receiver_account_key)
                                or exists (select 1 from chain_investor_accounts v
                                            where v.account_public_key = l.receiver_account_key)))
           from chain_settlement_legs l
          where l.settlement_id = $1",
    )
    .bind(settlement_id)
    .fetch_one(&mut **tx)
    .await
    .context("which sides of ours are affirmed")?;
    Ok((row.0 > 0, row.1 > 0))
}

/// How many legs OF OURS carry a withdrawal — ruling 34b note (d).
///
/// "Ours" by the same test `our_affirmed_legs` uses: a key in either custody
/// table, on either side. A revert is ours to record only if the affirmation it
/// undoes was ours to make.
async fn our_reverted_legs(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
) -> Result<i64> {
    let n: i64 = sqlx::query_scalar(
        "select count(*) from chain_settlement_legs l
          where l.settlement_id = $1
            and ((l.sender_reverted_at is not null
                  and (exists (select 1 from chain_issuer_accounts i
                                where i.account_public_key = l.sender_account_key)
                    or exists (select 1 from chain_investor_accounts v
                                where v.account_public_key = l.sender_account_key)))
              or (l.receiver_reverted_at is not null
                  and (exists (select 1 from chain_issuer_accounts i
                                where i.account_public_key = l.receiver_account_key)
                    or exists (select 1 from chain_investor_accounts v
                                where v.account_public_key = l.receiver_account_key))))",
    )
    .bind(settlement_id)
    .fetch_one(&mut **tx)
    .await
    .context("count the reverted legs that are ours")?;
    Ok(n)
}

/// IS THERE A `MediatorRejected` FOR THIS SETTLEMENT IN THIS BLOCK — ruling 40(a).
///
/// # Why the harvest and not the legs
///
/// Measured at the gate: an unaffirmed settlement rejected by the mediator emits
/// ONE extrinsic carrying `SettlementStatusUpdated 03` (Finalized) and then
/// `MediatorRejected`, in that order. The status event is interpreted FIRST, so
/// at that moment no leg carries the rejection yet — asking the legs would ask
/// too early and get the wrong answer.
///
/// The harvest already holds both events, because the whole block was harvested
/// before any of it was interpreted. So the lookahead reads what is already
/// recorded rather than reordering the stream, which is ruling 40(f): keep
/// `(block, event_index)` order, and RESOLVE.
///
/// # THIS BLOCK, AND ONLY THIS BLOCK — P23
///
/// The predicate is `block_number = $1`. It is not "any block", and an earlier
/// commit body on this branch said "re-interpreting any block changes nothing",
/// which is bigger than the code: what holds is idempotence over the contiguous
/// suffix the cursor replays. A rejection in an EARLIER block is caught by the
/// `already` count above the call, not by this; a rejection in a LATER block is
/// not caught at all here and does not need to be, because that block will be
/// interpreted in its turn and the mediator branch will write the rejection
/// then.
///
/// So the guard's scope is exactly one block, and the two other cases are
/// covered by two other things. Saying so here is the whole of P23.
async fn rejected_in_the_same_block(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    block_number: i64,
    settlement_ref: &[u8; 32],
) -> Result<bool> {
    let n: i64 = sqlx::query_scalar(
        "select count(*) from chain_events
          where block_number = $1
            and settlement_ref = $2
            and kind = 'ConfidentialAssets.MediatorRejected'",
    )
    .bind(block_number)
    .bind(&settlement_ref[..])
    .fetch_one(&mut **tx)
    .await
    .context("look for a mediator rejection in this block")?;
    Ok(n > 0)
}

/// Raises one custody obligation, idempotently — ruling 42(a).
///
/// # The words are `ingest`'s and `revert`'s, exactly
///
/// `on conflict (kind, domain_ref) where state <> 'failed' do nothing`, so
/// re-interpreting a block raises nothing further — C24, and the property P54
/// asserts.
///
/// WHAT CARRIES THE OTHER HALF IS THE INDEX, NOT THIS CLAUSE. I first wrote
/// that the `where` here is what lets a FAILED obligation be raised again. It
/// is not: `chain_jobs_idempotency_key` is a PARTIAL unique index —
/// `(kind, domain_ref) WHERE state <> 'failed'` (migration 0032) — so a failed
/// row is not in the index and a re-raise conflicts with nothing at all. Both
/// mutations proved it: dropping the predicate here, and dropping the whole
/// conflict clause, leave every test green.
///
/// The predicate is kept because it names the index the target refers to, and
/// because `ingest` and `revert` are written this way — but it is documentation
/// of where the property lives, not the property.
async fn raise_custody_job(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    tenant_id: Uuid,
    settlement_id: Uuid,
    kind: &str,
    domain_ref: &str,
    // THE INTENT THE RUNNER READS, when the act needs more than its reference —
    // `mediate`'s verdict and outcome (chain chore 1, R-10). The custody acts
    // raised before it carry none.
    params: Option<serde_json::Value>,
) -> Result<()> {
    sqlx::query(
        "insert into chain_jobs (tenant_id, kind, domain_ref, state, settlement_id, params)
         values ($1, $2, $3::text, 'queued', $4, $5)
         on conflict (kind, domain_ref) where state <> 'failed' do nothing",
    )
    .bind(tenant_id)
    .bind(kind)
    .bind(domain_ref)
    .bind(settlement_id)
    .bind(params)
    .execute(&mut **tx)
    .await
    .with_context(|| format!("raise the {kind} obligation"))?;
    Ok(())
}

/// WHAT THE MEDIATOR IS OWED AT AN AFFIRMATION — R-10 (chain chore 1), and
/// chain chore 4's yield (rulings 9.2, 9.3; addendum 1, A).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MediationDue {
    /// Raise `mediate` against this verdict: every condition holds, and no
    /// person's hand stands on the settlement.
    Due(Uuid),
    /// Every condition holds, and a person's hand stands: raise nothing, and
    /// say so once (`yield_line`).
    Yields(Hand),
    /// Nothing is owed: not ours, no allowing verdict, or the pair not complete.
    NotDue,
}

/// The due read's row: the settlement's verdict, and the earliest hand's kind, until and verdict.
type DueRow = (
    Uuid,
    Option<String>,
    Option<chrono::DateTime<chrono::Utc>>,
    Option<Uuid>,
);

/// IS THE MEDIATOR'S AFFIRMATION DUE — R-10 (chain chore 1). The verdict to
/// sign against, the hand it yields to, or nothing.
///
/// ONE READ, beside `is_ours_to_act_on` rather than a widening of it: our own
/// settlement (`origin = 'platform'`), carrying a verdict that allowed it, whose
/// leg reads BOTH parties affirmed and the mediator still pending. The leg row,
/// not the event, so whichever affirmation completes the pair finds it — and a
/// leg the mediator has already answered raises nothing further.
///
/// AND THE EARLIEST HAND, IN THE SAME QUERY (chain chore 4; addendum 1, A): a
/// lateral join on `chain_mediation_hands`, so where the conditions hold a hand
/// of either kind — a hold, lapsed or not, or a decision — makes the answer
/// `Yields` and the raise does not happen (ruling 9.3: a laid hand is final).
/// The set raised is the order's `not exists` clause's, and telling the yield
/// from "nothing due" costs no second query on any event. Read under the
/// settlement's lock, taken by the caller, so a hand the desk lays in a
/// transaction this one waited for is a hand it sees (ruling 9.5).
async fn mediation_due(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
    leg_id: i32,
) -> Result<MediationDue> {
    let row: Option<DueRow> = sqlx::query_as(
        "select s.verdict_id, h.kind, h.until, h.verdict_id
           from chain_settlements s
           join chain_settlement_legs l
             on l.tenant_id = s.tenant_id and l.settlement_id = s.id
           left join lateral (
                select hand.kind, hand.until, hand.verdict_id
                  from chain_mediation_hands hand
                 where hand.tenant_id = s.tenant_id and hand.settlement_id = s.id
                 order by hand.laid_at, hand.id
                 limit 1
           ) h on true
          where s.id = $1
            and l.leg_id = $2
            and s.origin = 'platform'
            and s.verdict_id is not null
            and s.verdict_allowed
            and l.sender_status = 'affirmed'
            and l.receiver_status = 'affirmed'
            and l.mediator_status = 'pending'",
    )
    .bind(settlement_id)
    .bind(i16::try_from(leg_id).context("leg id does not fit a smallint")?)
    .fetch_optional(&mut **tx)
    .await
    .context("is the mediator's affirmation due")?;
    Ok(match row {
        None => MediationDue::NotDue,
        Some((verdict, None, _, _)) => MediationDue::Due(verdict),
        Some((_, Some(kind), until, verdict)) => match (kind.as_str(), until, verdict) {
            ("hold", Some(until), None) => MediationDue::Yields(Hand::Hold { until }),
            ("decision", None, Some(verdict)) => MediationDue::Yields(Hand::Decision { verdict }),
            // UNREACHABLE WHILE 0063's CHECK STANDS (`chain_mediation_hands_datum_matches_kind`):
            // loud, never a raise past a hand this build cannot read.
            _ => anyhow::bail!(
                "settlement {settlement_id} carries a hand of kind {kind:?} whose datum does \
                 not match it — chain_mediation_hands_datum_matches_kind should have refused \
                 the row; nothing raised"
            ),
        },
    })
}

/// A PERSON'S HAND ON A SETTLEMENT — chain chore 4, ruling 9.2: the earliest
/// row of `chain_mediation_hands` on it, and that row's one datum.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Hand {
    /// A hold, until its time — lapsed or not, still a hand (ruling 9.3).
    Hold {
        /// When the hold lapses.
        until: chrono::DateTime<chrono::Utc>,
    },
    /// A decision, naming the verdict the person recorded.
    Decision {
        /// The person's verdict.
        verdict: Uuid,
    },
}

/// A hand's row as the runner reads it: its kind, its until and its verdict.
type HandRow = (String, Option<chrono::DateTime<chrono::Utc>>, Option<Uuid>);

/// DOES A PERSON'S HAND STAND AGAINST THIS MEDIATE JOB — the runner's yield
/// (chain chore 4's review; ruling 9.3, a laid hand is final).
///
/// The interpreter yields at the raise, but an engine `mediate` raised BEFORE a
/// hand can come back: the desk admits a person over a `failed` engine job
/// (addendum 1, I), and `requeue_due` returns every failed job to the queue once
/// its backoff has passed. Re-run, it would link its verdict over the person's
/// and sign — the engine resuming a settlement a person has taken. So the
/// runner asks too, under the settlement's lock, before it links anything.
///
/// `None` — no hand stands, or a DECISION hand names this job's verdict (the
/// job is that person's decision, and runs). `Some(hand)` — the earliest hand,
/// and the job is not that person's: it yields.
pub async fn hand_against(
    db: &crate::db::ChainDb,
    tenant: Uuid,
    settlement: Uuid,
    verdict: Uuid,
) -> Result<Option<Hand>> {
    db.with_tenant(tenant, move |tx| {
        Box::pin(async move {
            sqlx::query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))")
                .bind(settlement)
                .execute(&mut **tx)
                .await
                .context("take the settlement's lock")?;
            let hands: Vec<HandRow> = sqlx::query_as(
                "select kind, until, verdict_id from chain_mediation_hands
                  where settlement_id = $1
                  order by laid_at, id",
            )
            .bind(settlement)
            .fetch_all(&mut **tx)
            .await
            .context("read the hands on the settlement")?;
            if hands
                .iter()
                .any(|(kind, _, laid)| kind == "decision" && *laid == Some(verdict))
            {
                return Ok(None);
            }
            match hands.into_iter().next() {
                None => Ok(None),
                Some((kind, until, laid)) => match (kind.as_str(), until, laid) {
                    ("hold", Some(until), None) => Ok(Some(Hand::Hold { until })),
                    ("decision", None, Some(verdict)) => Ok(Some(Hand::Decision { verdict })),
                    _ => anyhow::bail!(
                        "settlement {settlement} carries a hand of kind {kind:?} whose datum does \
                         not match it — chain_mediation_hands_datum_matches_kind should have \
                         refused the row; nothing linked"
                    ),
                },
            }
        })
    })
    .await
}

/// THE RUNNER'S YIELD, in words — the job, the settlement, the verdict it would
/// have linked, and the hand it yields to.
pub fn runner_yield_line(job: Uuid, settlement: Uuid, verdict: Uuid, hand: &Hand) -> String {
    let datum = match hand {
        Hand::Hold { until } => format!(
            "hold until {}",
            until.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
        ),
        Hand::Decision { verdict } => format!("decision {verdict}"),
    };
    format!(
        "  mediate job {job} yields — a person's hand on settlement {settlement} ({datum}); \
         verdict {verdict} not linked, nothing signed, never retried"
    )
}

/// THE YIELD'S LINE — chain chore 4, ruling 9.3: said once, at the event,
/// where the raise would otherwise have happened. Pure, so its words have a
/// test without a database (the shape of `watcher::halt_line`); the time in
/// `clock_line`'s RFC 3339 to the second.
pub fn yield_line(block: i64, index: i32, settlement: Uuid, hand: &Hand) -> String {
    let datum = match hand {
        Hand::Hold { until } => format!(
            "hold until {}",
            until.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
        ),
        Hand::Decision { verdict } => format!("decision {verdict}"),
    };
    format!(
        "  mediation yields at {block}:{index} — a person's hand on settlement {settlement} \
         ({datum})"
    )
}

/// IS THIS SETTLEMENT ONE WE RAISED — ruling 42(a), and P53's negative.
///
/// Custody acts are ours to perform because we hold the keys. A stranger's
/// settlement gets none from us: we hold neither side, nothing we could submit
/// would be accepted, and an unconditional raise would produce a job with
/// nothing to do — which is precisely the shape ruling 40(c) removed from the
/// revert side.
async fn is_ours_to_act_on(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    settlement_id: Uuid,
) -> Result<bool> {
    let origin: String = sqlx::query_scalar("select origin from chain_settlements where id = $1")
        .bind(settlement_id)
        .fetch_one(&mut **tx)
        .await
        .context("read the settlement's origin")?;
    Ok(origin == "platform")
}

/// ONE EVENT, ONE TRANSITION. Inside the tenant's own scope. `holdings`
/// counts what the Claimed arm did to the projection (PR 11, item 1(c)).
async fn apply_one(
    tx: &mut sqlx::Transaction<'static, sqlx::Postgres>,
    r: &Resolved,
    holdings: &mut HoldingsTally,
) -> Result<Applied> {
    let Some(transition) = transition_for(&r.event.kind) else {
        // Unreachable while the watcher and this table agree, and
        // `every_kind_is_interpreted` is what keeps them agreeing. Surfaced
        // rather than ignored, because C42's whole point is that an unknown
        // event is a finding.
        anyhow::bail!(
            "harvested {} at {}:{} has no transition — the watcher's vocabulary and the \
             interpreter's have drifted",
            r.event.kind,
            r.event.block_number,
            r.event.event_index
        );
    };

    match transition {
        Transition::RecordedOnly => {
            // THE SETTLEMENT EXISTS, SO OUR SENDER MUST AFFIRM IT — ruling
            // 42(a). Before this the interpreter raised only `ingest` and
            // `revert`, so every runner the approve side gained was a hand
            // nothing called and the happy path could only be driven by jobs an
            // operator enqueued. That is a harness pretending to be a product.
            if r.event.kind == "ConfidentialAssets.SettlementCreated"
                && is_ours_to_act_on(tx, r.settlement_id).await?
            {
                raise_custody_job(
                    tx,
                    r.tenant_id,
                    r.settlement_id,
                    "affirm",
                    &format!("{}:sender", r.settlement_id),
                    None,
                )
                .await?;
                // A RAISE IS A BUCKET (F-D2), and this settlement is touched.
                return Ok(Applied::Raised);
            }
            Ok(Applied::Nothing)
        }

        Transition::LegStatus { party, status } => {
            let Some(leg_id) = r.event.leg_id else {
                anyhow::bail!(
                    "{} is a per-leg event with no leg id at {}:{}",
                    r.event.kind,
                    r.event.block_number,
                    r.event.event_index
                );
            };
            // ASSIGNMENT, so re-interpreting lands in the same place.
            let sql = format!(
                "update chain_settlement_legs set {} = $1
                  where settlement_id = $2 and leg_id = $3",
                party.status_column()
            );
            let done = sqlx::query(&sql)
                .bind(status)
                .bind(r.settlement_id)
                .bind(i16::try_from(leg_id).context("leg id does not fit a smallint")?)
                .execute(&mut **tx)
                .await
                .with_context(|| format!("apply {} to leg {leg_id}", r.event.kind))?;

            // OUR SENDER HAS AFFIRMED, SO OUR RECEIVER MUST — ruling 42(a).
            //
            // ORDER IS OUR CHOICE, NOT THE CHAIN'S. C39 says affirmations are
            // unordered; we raise the receiver's only once the sender's is seen,
            // to keep one obligation of ours in flight at a time. A
            // receiver-first history is legal on chain and the interpreter reads
            // it correctly either way.
            if party == Party::Sender
                && status == "affirmed"
                && is_ours_to_act_on(tx, r.settlement_id).await?
            {
                raise_custody_job(
                    tx,
                    r.tenant_id,
                    r.settlement_id,
                    "affirm",
                    &format!("{}:receiver", r.settlement_id),
                    None,
                )
                .await?;
            }

            // BOTH PARTIES HAVE AFFIRMED, SO OUR MEDIATOR MAY — R-10 (chain chore 1).
            //
            // The mediator's affirmation is the last of the three, and it is
            // raised by whichever party's affirmation completes the pair — read
            // from the LEG ROW, not the event, so a receiver-first history raises
            // it too, once. Only our own settlement, carrying a verdict that
            // ALLOWED it, written at its birth from the order that accepted it: a
            // refusing verdict is never auto-affirmed (the ratchet, I-14), a row
            // born before this chore carries none and raises nothing, and a
            // stranger's settlement is not ours to mediate on our own initiative.
            //
            // NOT AT `SettlementCreated`: the drain claims `mediate` before
            // `affirm`, so a raise at creation would sign the mediator first —
            // and keeping one obligation of ours in flight at a time is the
            // sequence the affirmations above already keep.
            //
            // Keyed `<settlementId>:<verdictId>`, the shape `seam.mediate` keys,
            // so `chain_jobs_idempotency_key` makes a replay raise nothing more.
            //
            // UNLESS A PERSON HAS TAKEN IT — chain chore 4 (rulings 9.2, 9.3, 9.5).
            // A cleared case is the engine's to affirm until a person lays a hand
            // on it — a hold, lapsed or not, or a decision — and a laid hand is
            // final: the engine never resumes. THE SETTLEMENT'S LOCK FIRST, the
            // desk's act's own (`ChainSeam.layHand`), held to this block's commit,
            // so the hand and the raise are never both born: whichever side
            // commits first, the other reads after it. `pg_advisory_xact_lock`
            // is a function on a key, not a row lock, so it needs no privilege on
            // any table; the key is the settlement id's text, both sides.
            if status == "affirmed" && matches!(party, Party::Sender | Party::Receiver) {
                sqlx::query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))")
                    .bind(r.settlement_id)
                    .execute(&mut **tx)
                    .await
                    .context("take the settlement's lock")?;
                match mediation_due(tx, r.settlement_id, leg_id).await? {
                    MediationDue::Due(verdict) => {
                        raise_custody_job(
                            tx,
                            r.tenant_id,
                            r.settlement_id,
                            "mediate",
                            &format!("{}:{verdict}", r.settlement_id),
                            Some(serde_json::json!({
                                "verdictId": verdict.to_string(),
                                "outcome": "approved",
                            })),
                        )
                        .await?;
                    }
                    // SAID ONCE, AT THE EVENT THAT WOULD HAVE RAISED IT — and rule
                    // 7's silence everywhere else, "nothing due" included.
                    MediationDue::Yields(hand) => println!(
                        "{}",
                        yield_line(
                            r.event.block_number,
                            r.event.event_index,
                            r.settlement_id,
                            &hand
                        )
                    ),
                    MediationDue::NotDue => {}
                }
            }

            // A MEDIATOR REJECTION IS THE SETTLEMENT'S ANSWER, not just the
            // leg's: the pallet has no per-leg rejected settlement, and
            // `MediatorRejected` is the ONLY rejection event the chain emits.
            if party == Party::Mediator && status == "rejected" {
                // IT OVERRIDES EVERYTHING BUT A CLAIM — ruling 40(b).
                //
                // The guard was `domain_state = 'pending'`, which made this
                // silent the moment anything else had written first. In the
                // measured one-extrinsic order the status event goes first, so
                // `SettlementStatusUpdated 03` had already written 'reverted' and
                // this update matched no rows: the settlement stayed "withdrawn"
                // when our own mediator had refused it.
                //
                // `settled` is the one thing it will not override — tokens moved,
                // and no later event may unsay that. `coalesce` on the timestamp
                // makes it idempotent over a row already rejected.
                sqlx::query(
                    "update chain_settlements
                        set domain_state = 'rejected',
                            rejected_at = coalesce(rejected_at, $2::timestamptz, now())
                      where id = $1 and domain_state <> 'settled'",
                )
                .bind(r.settlement_id)
                .bind(r.block_time)
                .execute(&mut **tx)
                .await
                .context("carry a mediator rejection to the settlement")?;

                // AND THE REVERT IS RAISED IN THE SAME BREATH — C40. A refusal
                // that leaves a balance locked is not a refusal, and the gap
                // between "rejected" and "someone remembers to unlock it" is
                // exactly where an encumbrance would sit forever.
                //
                // IN THIS TRANSACTION, so the rejection and its obligation
                // commit together: a crash between them would record a refusal
                // with nothing driving its cleanup, and nothing downstream would
                // ever notice the difference.
                //
                // `on conflict do nothing` against `chain_jobs_idempotency_key`
                // — C24's idempotency — so re-interpreting the block raises one
                // obligation, not one per pass.
                //
                // THE PREDICATE IS REPEATED because the index is PARTIAL: ruling
                // 20 drops failed rows out of the key so a failed obligation can
                // be raised again. `on conflict (kind, domain_ref)` alone does
                // not match a partial index and Postgres refuses it outright —
                // which is the error this arrived as, rather than a silent
                // duplicate.
                // NO PARAMS, AND THAT IS C21 AT WORK. The first draft joined
                // `assets` to carry the entity in the intent, and Postgres
                // refused it — the service reaches chain tables and nothing of
                // SPEC-0003. The runner resolves the sender from the LEG'S OWN
                // sender key instead, through `chain_issuer_accounts`, which is
                // both permitted and more precise: it names the party that
                // actually sent rather than the entity the asset belongs to.
                //
                // RAISED ONLY WHEN WE HAVE SOMETHING TO REVERT — ruling 40(c).
                //
                // C40's obligation is over "every sender whose keys we hold". It
                // was raised unconditionally, so a stranger's settlement — every
                // leg sent by a key we do not custody — got a revert job that
                // walked every leg, found none of ours, and had nothing to do.
                // Ruling 36 records where that ends up.
                //
                // A settlement with NO leg rows is ours nowhere and raises
                // nothing, which is the behaviour the stranger's arc should have
                // had from the start.
                // ONE PER AFFIRMED SIDE OF OURS — ruling 47.
                //
                // It raised ONE job at the bare settlement id, and the runner
                // reverted the sender only. Two consequences, both real: with
                // both sides affirmed the receiver's affirmation stood, so
                // clause (d) never saw "no leg of ours still affirmed" and the
                // settlement read `rejected` for ever — the investor's *Not
                // completed*, permanently. And with only the RECEIVER affirmed,
                // the job found no sender leg of ours, printed the discharged
                // line and reported done: ruling 40(c)'s shape, one side across.
                //
                // A revert discharges one side of one settlement, so the
                // obligation is per side. `<settlement>:sender` and
                // `<settlement>:receiver`, exactly as `affirm` keys — and no
                // migration, because `domain_ref` is text.
                let (sender_ours, receiver_ours) = our_affirmed_sides(tx, r.settlement_id).await?;
                for (affirmed, side) in [(sender_ours, "sender"), (receiver_ours, "receiver")] {
                    if !affirmed {
                        continue;
                    }
                    raise_custody_job(
                        tx,
                        r.tenant_id,
                        r.settlement_id,
                        "revert",
                        &format!("{}:{side}", r.settlement_id),
                        None,
                    )
                    .await?;
                }
                if !sender_ours && !receiver_ours {
                    // SAID, NOT SILENT. "Nothing to revert" and "we forgot to
                    // raise it" look identical in a queue; only a line in the
                    // log tells them apart.
                    println!(
                        "  rejection at {}:{} raises no revert — no affirmed leg of this \
                         settlement is on a side we custody",
                        r.event.block_number, r.event.event_index
                    );
                }
            }
            leg_write(tx, r.settlement_id, done.rows_affected()).await
        }

        Transition::Reverted { party } => {
            let Some(leg_id) = r.event.leg_id else {
                anyhow::bail!("{} carries no leg id", r.event.kind);
            };
            // The status returns to pending — the affirmation is withdrawn, not
            // refused — and `reverted_at` records that it happened at all.
            // `coalesce` keeps the FIRST revert's time, so re-interpretation and
            // a second revert are told apart by the timestamp not moving.
            // ITS OWN SIDE'S COLUMN — migration 0050. One `reverted_at` could
            // not carry two sides, and the receiver has a revert of its own now
            // (`ReceiverAffirmationReverted`, 0x0e). With one column, "which
            // side withdrew" would be unanswerable from the row while the
            // branch below turns on exactly that question.
            let sql = format!(
                "update chain_settlement_legs
                    set {} = 'pending', {} = coalesce({}, $3::timestamptz, now())
                  where settlement_id = $1 and leg_id = $2",
                party.status_column(),
                party.reverted_column(),
                party.reverted_column()
            );
            let done = sqlx::query(&sql)
                .bind(r.settlement_id)
                .bind(i16::try_from(leg_id).context("leg id does not fit a smallint")?)
                .bind(r.block_time)
                .execute(&mut **tx)
                .await
                .with_context(|| format!("apply {}", r.event.kind))?;

            // AND THE SETTLEMENT FOLLOWS ITS LEGS — ruling 40(d).
            //
            // Measured at the gate: the sender's revert emits
            // `SenderAffirmationReverted` and NO status event. Nothing else in
            // this file wrote 'reverted' for that history, so a refused
            // settlement stayed 'rejected' for ever and the investor's word
            // stayed "Not completed" where C52 says "Returned".
            //
            // KEYED ON `reverted_at`, NOT ON THE LEG'S STATUS. The update just
            // above puts the status back to 'pending' — the affirmation is
            // WITHDRAWN, not refused — so "has this leg been reverted" is a
            // question only the timestamp can answer. Reading the status would
            // find 'pending' and conclude nothing had happened.
            //
            // Three conditions, and each is doing work: the settlement was
            // REJECTED (a revert without a refusal is not this arc); no leg of
            // OURS is still affirmed (we have nothing left encumbered); and at
            // least one leg actually carries a revert (something was undone).
            let still_ours_affirmed = our_affirmed_legs(tx, r.settlement_id).await?;
            // AND THE REVERT MUST BE ONE OF OURS — ruling 34b's carried note (d),
            // discharged here.
            //
            // The `exists` asked only whether SOME leg carried a revert. On a
            // settlement none of whose legs we hold, `still_ours_affirmed` is
            // vacuously 0 and a stranger withdrawing their own affirmation
            // promoted OUR record from `rejected` to `reverted` — a withdrawal
            // we did not make, told to an investor as "Returned". The same empty
            // fold as the claim's, one branch along.
            let ours_reverted = our_reverted_legs(tx, r.settlement_id).await?;
            if still_ours_affirmed == 0 && ours_reverted > 0 {
                sqlx::query(
                    "update chain_settlements
                        set domain_state = 'reverted',
                            reverted_at = coalesce(reverted_at, $2::timestamptz, now())
                      where id = $1
                        and domain_state = 'rejected'",
                )
                .bind(r.settlement_id)
                .bind(r.block_time)
                .execute(&mut **tx)
                .await
                .context("carry a completed revert to the settlement")?;
            }
            leg_write(tx, r.settlement_id, done.rows_affected()).await
        }

        Transition::Claimed => {
            let Some(leg_id) = r.event.leg_id else {
                anyhow::bail!("ReceiverClaimed carries no leg id");
            };
            let leg_id = i16::try_from(leg_id).context("leg id does not fit a smallint")?;
            // AND THE RECEIVER'S SIDE IS FINALIZED BY IT. `ReceiverClaimed`
            // takes one off `pending_final`, exactly as `SenderCounterUpdated`
            // does on the other side, so the leg's own status says so rather
            // than leaving `finalized` a word with no producer.
            let done = sqlx::query(
                "update chain_settlement_legs
                    set claimed_at = coalesce(claimed_at, $3::timestamptz, now()),
                        receiver_status = 'finalized'
                  where settlement_id = $1 and leg_id = $2",
            )
            .bind(r.settlement_id)
            .bind(leg_id)
            .bind(r.block_time)
            .execute(&mut **tx)
            .await
            .context("mark a leg claimed")?;

            // THE BALANCES MOVE HERE AND NOWHERE ELSE (C38). `Executed` is not
            // settled and moves nothing; the claim is the transfer.
            let leg: Option<(Vec<u8>, Vec<u8>, i64)> = sqlx::query_as(
                "select sender_account_key, receiver_account_key, amount
                   from chain_settlement_legs where settlement_id = $1 and leg_id = $2",
            )
            .bind(r.settlement_id)
            .bind(leg_id)
            .fetch_optional(&mut **tx)
            .await
            .context("read the claimed leg")?;

            if let Some((sender, receiver, amount)) = leg {
                // THE SETTLEMENT'S OWN ASSET — ruling 30. This read used to
                // join `chain_assets` on tenant alone and take `limit 1`, which
                // attributed the delta to an arbitrary asset of the tenant
                // whenever it held more than one. No join is needed at all now.
                let chain_asset: Option<Uuid> = sqlx::query_scalar(
                    "select chain_asset_id from chain_settlements where id = $1",
                )
                .bind(r.settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("find the settlement's chain asset")?;

                if let Some(chain_asset_id) = chain_asset {
                    // A ZERO-TOKEN LEG MOVES NOTHING, and `delta <> 0` would
                    // refuse the row. External legs may legitimately be zero
                    // (migration 0039), so this is a skip rather than a failure.
                    if amount != 0 {
                        for (key, delta) in [(sender, -amount), (receiver, amount)] {
                            let appended = sqlx::query(
                                // TWO CLOCKS (5(e), migration 0054): `observed_at`
                                // is when we wrote it and stays now(); `block_time`
                                // is when it happened, the block's own, null only
                                // for a row harvested before 0052.
                                "insert into chain_holdings_events
                                     (tenant_id, chain_asset_id, account_public_key, delta,
                                      settlement_id, block_number, event_index, observed_at,
                                      block_time)
                                 select tenant_id, $1, $2, $3, id, $4, $5, now(), $7
                                   from chain_settlements where id = $6
                                 on conflict (block_number, event_index, account_public_key)
                                 do nothing",
                            )
                            .bind(chain_asset_id)
                            .bind(&key)
                            .bind(delta)
                            .bind(r.event.block_number)
                            .bind(r.event.event_index)
                            .bind(r.settlement_id)
                            .bind(r.block_time)
                            .execute(&mut **tx)
                            .await
                            .context("append a holdings delta")?
                            .rows_affected();
                            // ONE OR ZERO: appended, or refused by the unique
                            // index of 0038 — the `holdings :` line's two counts.
                            if appended == 1 {
                                holdings.written += 1;
                            } else {
                                holdings.refused += 1;
                            }
                        }
                    }
                }
            }

            // AND THE CLAIM IS THE DELIVERY — ruling 42(c), founder decision 1.
            //
            // `settled` used to be written only by the Finalized branch, so the
            // investor's *Settled* waited for `03`: the sender's counter update
            // and the pallet's housekeeping, which is not the asset arriving.
            // The claim is. C38 is amended to say so.
            //
            // EVERY LEG OF OURS, not this one. The watcher's own docblock has
            // said since the harvest was built that "settled is
            // `ReceiverClaimed` on EVERY leg rather than one event" — the
            // asymmetry is why the harvest carries a nullable `leg_id` at all.
            //
            // AND AT LEAST ONE, because the fold is true over an empty set: a
            // settlement none of whose legs we hold would otherwise be settled
            // by a stranger's claim.
            let (ours, unclaimed) = our_legs(tx, r.settlement_id).await?;
            if ours > 0 && unclaimed == 0 {
                sqlx::query(
                    "update chain_settlements
                        set domain_state = 'settled',
                            settled_at = coalesce(settled_at, $2::timestamptz, now()),
                            claimed_at = coalesce(claimed_at, $2::timestamptz, now())
                      where id = $1 and domain_state <> 'settled'",
                )
                .bind(r.settlement_id)
                .bind(r.block_time)
                .execute(&mut **tx)
                .await
                .context("carry the last claim to the settlement")?;
            }
            leg_write(tx, r.settlement_id, done.rows_affected()).await
        }

        Transition::SettlementStatus => {
            // THE STATUS IS THE LAST BYTE OF THE PAYLOAD: the event is
            // `{ settlement_ref: [u8; 32], status: SettlementStatus }` after the
            // two discriminants, and `SettlementStatus` is a fieldless enum, so
            // one byte. Read from the harvest, which is why the payload is kept.
            let Some(byte) = r.event.payload.last().copied() else {
                anyhow::bail!("SettlementStatusUpdated has an empty payload");
            };
            // P37 — decimal, hex and the base64 tail Studio shows.
            println!(
                "  {} — settlement {} at {}:{}",
                status_line(&r.event.payload),
                r.settlement_id,
                r.event.block_number,
                r.event.event_index
            );
            match byte {
                // Pending — nothing to do.
                0 => Ok(Applied::Nothing),
                // EXECUTED IS NOT SETTLED (C38). The sender is debited and the
                // receiver has not claimed; calling this settled is the single
                // most tempting error in the whole state machine.
                //
                // IT IS, HOWEVER, THE MOMENT THE LAST TWO ACTS BECOME POSSIBLE —
                // ruling 42(a), C37. Every affirmation is in, so the receiver
                // may claim and the sender may finalise. Both are raised here
                // and neither writes any domain state: the interpreter does
                // that, from the events those acts produce.
                1 => {
                    if is_ours_to_act_on(tx, r.settlement_id).await? {
                        let reference = r.settlement_id.to_string();
                        raise_custody_job(
                            tx,
                            r.tenant_id,
                            r.settlement_id,
                            "claim",
                            &reference,
                            None,
                        )
                        .await?;
                        raise_custody_job(
                            tx,
                            r.tenant_id,
                            r.settlement_id,
                            "counter_update",
                            &reference,
                            None,
                        )
                        .await?;
                        // A RAISE IS A BUCKET (F-D2): Executed raised the claim and
                        // the counter update and wrote no row, and the pass line
                        // used to count it as nothing.
                        return Ok(Applied::Raised);
                    }
                    Ok(Applied::Nothing)
                }
                2 => {
                    let done = sqlx::query(
                        "update chain_settlements
                            set domain_state = 'rejected',
                                rejected_at = coalesce(rejected_at, $2::timestamptz, now())
                          where id = $1 and domain_state = 'pending'",
                    )
                    .bind(r.settlement_id)
                    .bind(r.block_time)
                    .execute(&mut **tx)
                    .await
                    .context("record a rejected settlement")?;
                    Ok(Applied::Rows(done.rows_affected()))
                }
                // FINALIZED RESOLVES BY HISTORY, not by the event. The chain says
                // "done"; whether that is `settled` or `reverted` depends on
                // whether the legs were claimed or reverted — which is why the
                // harvest's chain order matters and why this reads the legs
                // rather than guessing from the event alone.
                3 => {
                    let claimed: i64 = sqlx::query_scalar(
                        "select count(*) from chain_settlement_legs
                          where settlement_id = $1 and claimed_at is not null",
                    )
                    .bind(r.settlement_id)
                    .fetch_one(&mut **tx)
                    .await
                    .context("count claimed legs")?;

                    // A REFUSAL IS NOT A WITHDRAWAL — ruling 37.
                    //
                    // Measured at the gate: an UNAFFIRMED settlement the mediator
                    // rejects emits ONE extrinsic carrying `SettlementStatusUpdated
                    // 03` (Finalized) then `MediatorRejected`. Reading 03 alone,
                    // this recorded "reverted" — so a settlement OUR MEDIATOR
                    // REFUSED went into the record as withdrawn, `rejected_at`
                    // stayed NULL, and the revert it raised deferred for ever on
                    // "is reverted, not rejected".
                    //
                    // Finalized means the chain is DONE with it. What it was done
                    // BY is the history's to say, and the rejection is part of
                    // that history whether or not its leg event has been applied
                    // yet.
                    let rejected = if claimed > 0 {
                        false
                    } else {
                        // Already recorded, or arriving in this same block. The
                        // first covers re-interpretation and a rejection applied
                        // earlier; the second covers the measured one-extrinsic
                        // order, where the leg event is still ahead of us.
                        let already: i64 = sqlx::query_scalar(
                            "select count(*) from chain_settlements
                              where id = $1 and domain_state = 'rejected'",
                        )
                        .bind(r.settlement_id)
                        .fetch_one(&mut **tx)
                        .await
                        .context("has this settlement already been rejected")?;
                        already > 0
                            || rejected_in_the_same_block(
                                tx,
                                r.event.block_number,
                                &r.event.settlement_ref,
                            )
                            .await?
                    };

                    let state = if claimed > 0 {
                        "settled"
                    } else if rejected {
                        "rejected"
                    } else {
                        // THE RESIDUAL CASE, and it stays as it was: finalized,
                        // nothing claimed, no rejection anywhere — the settlement
                        // ended by withdrawal.
                        "reverted"
                    };

                    // TERMINAL BY CLAIM IS THE ONLY THING THIS WILL NOT OVERRIDE
                    // (ruling 40(a), (e)). `settled` means tokens moved and no
                    // later event may unsay it. Everything else may be corrected
                    // to what the history shows, and every timestamp is
                    // `coalesce`d — so re-interpreting this block changes
                    // nothing, which is the property C47 asks for.
                    // FINALIZED WRITES NOTHING WHEN THE HISTORY ALREADY GOT THERE
                    // (P18, R42c, F-D3). `settled` was written by the last claim
                    // and `03` is the chain's housekeeping after it; the UPDATE
                    // below would match no row, and P36's alarm fired on every
                    // finalized settlement. Nothing to write is a bucket, not a
                    // zero-row apply.
                    let current: Option<String> = sqlx::query_scalar(
                        "select domain_state from chain_settlements where id = $1",
                    )
                    .bind(r.settlement_id)
                    .fetch_optional(&mut **tx)
                    .await
                    .context("read the settlement's state before finalizing")?;
                    if matches!(current.as_deref(), Some("settled"))
                        || current.as_deref() == Some(state)
                    {
                        return Ok(Applied::Nothing);
                    }

                    let done = sqlx::query(
                        "update chain_settlements
                            set domain_state = $1,
                                settled_at = case when $1 = 'settled'
                                                  then coalesce(settled_at, $3::timestamptz, now())
                                                  else settled_at end,
                                rejected_at = case when $1 = 'rejected'
                                                   then coalesce(rejected_at, $3::timestamptz, now())
                                                   else rejected_at end,
                                reverted_at = case when $1 = 'reverted'
                                                   then coalesce(reverted_at, $3::timestamptz, now())
                                                   else reverted_at end
                          where id = $2
                            and domain_state <> 'settled'
                            and domain_state is distinct from $1",
                    )
                    .bind(state)
                    .bind(r.settlement_id)
                    .bind(r.block_time)
                    .execute(&mut **tx)
                    .await
                    .context("finalize a settlement")?;

                    // NO REVERT IS RAISED HERE. A rejection's obligation belongs
                    // to the mediator branch, which is where the leg that carries
                    // it is known — raising one from the status event would
                    // duplicate it and, for a settlement with no leg of ours,
                    // invent it.
                    Ok(Applied::Rows(done.rows_affected()))
                }
                other => anyhow::bail!(
                    "SettlementStatusUpdated carries status byte {other}, which is not one of \
                     the four the runtime declares (Pending, Executed, Rejected, Finalized) — \
                     the pallet's status enum has changed and the transition table with it"
                ),
            }
        }
    }
}

/// THE DONE-JOB PRINT — 3(e) (PR 10, item 3). How far behind the interpreter's
/// cursor a done job's evidence may sit before the harvest's silence about
/// its act is a disagreement rather than the watcher's slack.
pub const NOT_HARVESTED_LAG: i64 = 10;

/// The chain act a settlement-bearing job performs: the word the runner uses
/// for it, the evidence step it records, and the harvested event(s) that carry
/// it — the chain's word for the same act.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct JobAct {
    /// The act as the runner names it: `mediate`, `affirm :receiver`.
    pub word: &'static str,
    /// The `chain_evidence.step` the act records.
    pub step: &'static str,
    /// The `chain_events.kind`(s) that carry the act. The mediator's has two:
    /// the refusal is one of the mediator's words.
    pub events: &'static [&'static str],
}

/// Names the act a job of `kind` performs on its settlement, or `None` for a
/// job with no settlement act of its own (`tokenize`, `provision_investor_account`,
/// `ingest`). The side of an `affirm` or a `revert` is carried by its
/// `domain_ref` (`<settlement>:sender` / `:receiver`, ruling 42), and the side
/// IS the act: an affirm with no side names none.
pub fn act_of(kind: &str, domain_ref: &str) -> Option<JobAct> {
    let side = domain_ref.split_once(':').map(|(_, side)| side);
    let act = |word, step, events| Some(JobAct { word, step, events });
    match (kind, side) {
        ("settle", _) => act(
            "settle",
            "create_settlement",
            &["ConfidentialAssets.SettlementCreated"],
        ),
        ("affirm", Some("sender")) => act(
            "affirm :sender",
            "sender_affirmation",
            &["ConfidentialAssets.SenderAffirmed"],
        ),
        ("affirm", Some("receiver")) => act(
            "affirm :receiver",
            "receiver_affirmation",
            &["ConfidentialAssets.ReceiverAffirmed"],
        ),
        ("mediate", _) => act(
            "mediate",
            "mediator_affirmation",
            &[
                "ConfidentialAssets.MediatorAffirmed",
                "ConfidentialAssets.MediatorRejected",
            ],
        ),
        ("claim", _) => act(
            "claim",
            "receiver_claim",
            &["ConfidentialAssets.ReceiverClaimed"],
        ),
        ("counter_update", _) => act(
            "counter_update",
            "sender_update_counter",
            &["ConfidentialAssets.SenderCounterUpdated"],
        ),
        ("revert", Some("sender")) => act(
            "revert :sender",
            "sender_revert_affirmation",
            &["ConfidentialAssets.SenderAffirmationReverted"],
        ),
        ("revert", Some("receiver")) => act(
            "revert :receiver",
            "receiver_revert_affirmation",
            &["ConfidentialAssets.ReceiverAffirmationReverted"],
        ),
        _ => None,
    }
}

/// Every done settlement-bearing job whose evidence row for its act is more
/// than `lag` blocks behind `cursor` and whose act no harvested event carries
/// for its settlement — one line each, `done, not harvested: <job> (<act>,
/// block N)`, sorted by block then job. A print's input, never a state change.
///
/// Two witnesses stay two: the evidence row is what the runner observed, the
/// harvest is what the chain said. A job whose act converged without a row
/// (item 5) has no evidence row for it and is not a candidate here; the
/// harvest carries its event. Three queries whatever the number of jobs: the
/// jobs with their references, the latest evidence block per (settlement,
/// step), the kinds harvested per reference.
pub async fn done_not_harvested(
    db: &crate::db::ChainDb,
    cursor: i64,
    lag: i64,
) -> Result<Vec<String>> {
    use std::collections::{HashMap, HashSet};
    let jobs: Vec<(Uuid, String, String, Uuid, Vec<u8>)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select j.id, j.kind, j.domain_ref, s.id, s.settlement_ref
                       from chain_jobs j join chain_settlements s on s.id = j.settlement_id
                      where j.state = 'done'
                      order by j.created_at, j.id",
                )
                .fetch_all(&mut **tx)
                .await
                .context("read the done jobs with their settlements")?;
                Ok(rows)
            })
        })
        .await?;
    let acts: Vec<(Uuid, JobAct, Uuid, Vec<u8>)> = jobs
        .into_iter()
        .filter_map(|(job, kind, domain_ref, settlement, reference)| {
            act_of(&kind, &domain_ref).map(|act| (job, act, settlement, reference))
        })
        .collect();
    if acts.is_empty() {
        return Ok(Vec::new());
    }
    let settlements: Vec<Uuid> = acts.iter().map(|a| a.2).collect();
    let references: Vec<Vec<u8>> = acts.iter().map(|a| a.3.clone()).collect();
    let (latest, harvested) = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let latest: Vec<(Uuid, String, i64)> = sqlx::query_as(
                    "select settlement_id, step, max(block_number)
                       from chain_evidence
                      where settlement_id = any($1)
                      group by settlement_id, step",
                )
                .bind(&settlements)
                .fetch_all(&mut **tx)
                .await
                .context("read the latest evidence block per act")?;
                let harvested: Vec<(Vec<u8>, String)> = sqlx::query_as(
                    "select distinct settlement_ref, kind from chain_events
                      where settlement_ref = any($1)",
                )
                .bind(&references)
                .fetch_all(&mut **tx)
                .await
                .context("read the kinds harvested per settlement")?;
                Ok((latest, harvested))
            })
        })
        .await?;
    let latest: HashMap<(Uuid, String), i64> = latest
        .into_iter()
        .map(|(s, step, block)| ((s, step), block))
        .collect();
    let harvested: HashSet<(Vec<u8>, String)> = harvested.into_iter().collect();

    let mut named: Vec<(i64, Uuid, &'static str)> = acts
        .iter()
        .filter_map(|(job, act, settlement, reference)| {
            let block = *latest.get(&(*settlement, act.step.to_string()))?;
            if block + lag >= cursor {
                return None;
            }
            let carried = act
                .events
                .iter()
                .any(|kind| harvested.contains(&(reference.clone(), kind.to_string())));
            (!carried).then_some((block, *job, act.word))
        })
        .collect();
    named.sort();
    Ok(named
        .into_iter()
        .map(|(block, job, word)| format!("done, not harvested: {job} ({word}, block {block})"))
        .collect())
}

/// The interpreter's own position in the harvest.
pub async fn cursor(db: &crate::db::ChainDb) -> Result<Option<i64>> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            let v = sqlx::query_scalar(
                "select last_finalized_block from chain_watcher_cursor where id = 'interpreter'",
            )
            .fetch_optional(&mut **tx)
            .await
            .context("read the interpreter cursor")?;
            Ok(v)
        })
    })
    .await
}

/// Advances the interpreter's cursor. Separate from the writes it accounts for
/// — see this module's header on at-least-once.
async fn advance(db: &crate::db::ChainDb, block: i64) -> Result<()> {
    db.untenanted_transaction(move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_watcher_cursor (id, last_finalized_block)
                 values ('interpreter', $1)
                 on conflict (id) do update set
                     last_finalized_block = greatest(
                         chain_watcher_cursor.last_finalized_block, excluded.last_finalized_block),
                     updated_at = now()",
            )
            .bind(block)
            .execute(&mut **tx)
            .await
            .context("advance the interpreter cursor")?;
            Ok(())
        })
    })
    .await
}

/// ONE INTERPRETATION PASS — from the interpreter's cursor to the watcher's.
///
/// It never reads past the watcher: interpreting a block the harvest has not
/// finished would see a partial block and record it as complete. The two cursors
/// are what make "the harvest runs ahead, interpretation catches up" a
/// statement rather than a race.
pub async fn interpret_pending(
    db: &crate::db::ChainDb,
    seat: Option<(
        &polymesh_dart::EncryptionKeyPair,
        &crate::watcher::SeatCatalogue,
    )>,
    max_blocks: u64,
) -> Result<InterpretReport> {
    every_kind_is_interpreted()?;

    let Some(harvested_to) = crate::watcher::cursor(db).await? else {
        return Ok(InterpretReport::default());
    };
    let from = match cursor(db).await? {
        Some(c) => c + 1,
        // A COLD START BEGINS AT THE HARVEST'S OWN BEGINNING, not at the
        // watcher's position — otherwise the first pass would skip everything
        // already harvested. `min` over the harvest, or the frontier if empty.
        None => db
            .untenanted_transaction(move |tx| {
                Box::pin(async move {
                    let v: Option<i64> =
                        sqlx::query_scalar("select min(block_number) from chain_events")
                            .fetch_one(&mut **tx)
                            .await?;
                    Ok(v)
                })
            })
            .await?
            .unwrap_or(harvested_to),
    };

    let (from, to) = match window(from, harvested_to, max_blocks) {
        Window::CaughtUp => {
            return Ok(InterpretReport {
                from,
                to: harvested_to,
                caught_up: true,
                ..Default::default()
            });
        }
        Window::Range { from, to } => (from, to),
    };

    let mut report = InterpretReport {
        from,
        to,
        ..Default::default()
    };
    for block in from..=to {
        let one = interpret_block(db, seat, block).await?;
        report.events += one.events;
        report.applied += one.applied;
        report.deferred += one.deferred;
        report.uninterpreted += one.uninterpreted;
        report.raised += one.raised;
        report.nothing_to_write += one.nothing_to_write;
        report.early += one.early;
        report.holdings_written += one.holdings_written;
        report.holdings_refused += one.holdings_refused;
        report.touched.extend(one.touched);
        report.zero_row_notes.extend(one.zero_row_notes);
        advance(db, block).await?;
    }
    report.touched.sort_unstable();
    report.touched.dedup();
    Ok(report)
}

/// THE WINDOW ONE PASS WALKS — or the fact that there is none (P32, F-C2).
///
/// `from` is the interpreter's cursor + 1 (or the harvest's first block, cold);
/// `harvested_to` is the watcher's cursor. CAUGHT UP is `from > harvested_to`:
/// the interpreter stands at the watcher. An empty window with more harvested
/// ahead is a `Range` like any other — its zero events say nothing about being
/// caught up, which is why the count must never be the predicate.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Window {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    CaughtUp,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Range { from: i64, to: i64 },
}

#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub fn window(from: i64, harvested_to: i64, max_blocks: u64) -> Window {
    if from > harvested_to {
        return Window::CaughtUp;
    }
    let to = harvested_to.min(from + i64::try_from(max_blocks).unwrap_or(i64::MAX) - 1);
    Window::Range { from, to }
}

/// P37 — THE STATUS BYTE, THREE WAYS: `status : 03 (0x03, base64 …CAM=)`.
///
/// Studio renders `bytea` as base64, so an operator reading the harvest sees
/// `…CAI=` for a payload ending in 02 and `…CAM=` for 03. The line gives the
/// decimal, the hex and the tail of the base64 the operator will see — the tail
/// is the encoding of the payload's last 1–3 bytes, which is exactly what the
/// full encoding ends with.
pub fn status_line(payload: &[u8]) -> String {
    let byte = payload.last().copied().unwrap_or(0);
    format!(
        "status : {byte:02} (0x{byte:02x}, base64 …{})",
        base64_chunk(final_group(payload))
    )
}

/// The payload's FINAL base64 group — its last one to three bytes, by the
/// alignment the whole encoding has — which is exactly what `status_line`
/// renders and what a reader that keeps only the tail must select (5(d),
/// Sitting Five's register): the harness's SQL mirrors this arithmetic, so
/// the two renderings of one byte became one.
pub fn final_group(payload: &[u8]) -> &[u8] {
    let start = payload.len().saturating_sub(1) / 3 * 3;
    &payload[start..]
}

/// Standard-alphabet base64 of ONE final group (1 to 3 bytes), padded.
fn base64_chunk(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut group = [0u8; 3];
    let n = bytes.len().min(3);
    group[..n].copy_from_slice(&bytes[..n]);
    let bits = (u32::from(group[0]) << 16) | (u32::from(group[1]) << 8) | u32::from(group[2]);
    let mut out = String::new();
    for i in 0..4 {
        if i <= n {
            let idx = ((bits >> (18 - 6 * i)) & 0x3f) as usize;
            out.push(ALPHABET[idx] as char);
        } else {
            out.push('=');
        }
    }
    out
}

/// The clock line: `clock : block N (2026-09-08T21:04:30Z)` when the block
/// brought its own time, `clock : wall (no block time on this row)` when it did
/// not. Pure, so the two shapes have a test without a database.
pub fn clock_line(block: i64, block_time: Option<chrono::DateTime<chrono::Utc>>) -> String {
    match block_time {
        Some(t) => format!(
            "clock : block {block} ({})",
            t.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
        ),
        None => "clock : wall (no block time on this row)".to_string(),
    }
}

/// INTERPRETS EXACTLY ONE BLOCK, with no reference to either cursor.
///
/// Split out so the transitions can be tested deterministically. The cursor is a
/// SINGLETON, and tests that park it race each other under cargo's parallelism:
/// the first draft of those tests did exactly that — four failed, and the one
/// about C38 PASSED BY SCHEDULING LUCK, which is worse, because a green test
/// that proved nothing is one nobody looks at again.
///
/// The cursor's own behaviour is tested separately, once.
pub async fn interpret_block(
    db: &crate::db::ChainDb,
    seat: Option<(
        &polymesh_dart::EncryptionKeyPair,
        &crate::watcher::SeatCatalogue,
    )>,
    block: i64,
) -> Result<InterpretReport> {
    let (resolved, deferred) = resolve_block(db, seat, block).await?;
    // THE CLOCK, SAID ONCE PER BLOCK (P33). Every DOMAIN `_at` this block writes
    // is stamped with the block's own time (the projection's `observed_at` is the
    // ingestion clock and stays `now()`); a row harvested before 0052 has none,
    // falls back to now(), and that fallback is never silent.
    if let Some(first) = resolved.first() {
        println!("  {}", clock_line(block, first.block_time));
    }
    let events = resolved.len() as u64 + deferred;
    let mut applied = apply_block(db, resolved).await?;
    for note in &applied.zero_row_notes {
        println!("  {note}");
    }
    for note in &applied.early_notes {
        println!("  {note}");
    }
    applied.touched.sort_unstable();
    applied.touched.dedup();
    let report = InterpretReport {
        from: block,
        to: block,
        events,
        applied: applied.applied,
        deferred,
        uninterpreted: applied.recorded_only,
        caught_up: false,
        touched: applied.touched,
        zero_row_notes: applied.zero_row_notes,
        raised: applied.raised,
        nothing_to_write: applied.nothing_to_write,
        early: applied.early,
        holdings_written: applied.holdings.written,
        holdings_refused: applied.holdings.refused,
    };
    // EVERY EVENT IN EXACTLY ONE BUCKET (F-D2) — enforced, not hoped. A pass
    // whose arithmetic does not close is a pass that lost an event somewhere,
    // and that is a halt-worthy finding about this code, not about the chain.
    anyhow::ensure!(
        report.accounted(),
        "the interpreter's accounting does not sum at block {block}: {report:?}"
    );
    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE TWO VOCABULARIES CANNOT DRIFT.
    ///
    /// The watcher's `SETTLEMENT_KINDS` and this module's `transition_for` live
    /// in different files, and C43 requires every consumed event to name its
    /// transition. Written as a check the code itself runs (`interpret_pending`
    /// calls it before doing anything), and asserted here so the failure is a
    /// red test rather than a stopped interpreter.
    #[test]
    fn every_harvested_kind_names_a_transition() {
        every_kind_is_interpreted().expect("all ten kinds must have an arm");
        assert_eq!(
            SETTLEMENT_KINDS.len(),
            10,
            "ten is the metadata's count; if this changes the vocabulary moved"
        );
    }

    /// EXECUTED IS NOT SETTLED — C38, and the single most tempting error here.
    ///
    /// The chain says `Executed` when every affirmation is in. The sender is
    /// debited and the receiver has NOT claimed. Calling that settled would tell
    /// an investor they hold tokens they cannot yet spend, which is the exact
    /// lie the whole four-state mapping exists to prevent.
    #[test]
    fn executed_is_not_settled() {
        // The transition is table-driven, so the assertion is about the table.
        assert_eq!(
            transition_for("ConfidentialAssets.SettlementStatusUpdated"),
            Some(Transition::SettlementStatus),
        );
        // And the status byte's meaning is pinned by the pallet's own enum:
        // Pending = 0, Executed = 1, Rejected = 2, Finalized = 3.
        // `apply_one` acts on 2 and 3 and deliberately does nothing for 0 and 1.
        // The DB-level proof that Executed leaves `pending` alone is
        // `an_executed_settlement_stays_pending` below.
    }

    /// THE ONLY REJECTION THE CHAIN EMITS IS THE MEDIATOR'S.
    ///
    /// There is no sender or receiver rejection event, which makes R2's explicit
    /// reject our own seat's act by construction. If a future runtime adds one,
    /// this assertion is where that shows up as a decision to make.
    #[test]
    fn rejection_is_a_mediator_act() {
        assert_eq!(
            transition_for("ConfidentialAssets.MediatorRejected"),
            Some(Transition::LegStatus {
                party: Party::Mediator,
                status: "rejected"
            }),
        );
        for kind in SETTLEMENT_KINDS {
            if kind.contains("Rejected") {
                assert_eq!(
                    kind, "ConfidentialAssets.MediatorRejected",
                    "the mediator's is the only rejection in the vocabulary"
                );
            }
        }
    }

    /// AND THERE IS NO MEDIATOR REVERT — sender and receiver only.
    ///
    /// The revert arc models what the chain can actually do. A mediator revert
    /// would need an event that does not exist.
    #[test]
    fn revert_is_a_sender_or_receiver_act() {
        let reverts: Vec<_> = SETTLEMENT_KINDS
            .iter()
            .filter(|k| k.contains("Reverted"))
            .collect();
        assert_eq!(reverts.len(), 2, "two revert events: {reverts:?}");
        assert!(matches!(
            transition_for("ConfidentialAssets.SenderAffirmationReverted"),
            Some(Transition::Reverted {
                party: Party::Sender
            })
        ));
        assert!(matches!(
            transition_for("ConfidentialAssets.ReceiverAffirmationReverted"),
            Some(Transition::Reverted {
                party: Party::Receiver
            })
        ));
        for kind in SETTLEMENT_KINDS {
            assert!(
                !kind.contains("MediatorAffirmationReverted"),
                "a mediator revert would need an event the chain does not emit"
            );
        }
    }

    // ── the transitions, against a live database ───────────────────────────

    fn urls() -> Option<(String, String)> {
        crate::gate::database_urls().map(|u| (u.chain, u.owner))
    }

    /// A settlement with one leg, and a block range of its own.
    ///
    /// LANES, for the reason the watcher's tests carry them: `chain_events` is
    /// append-only with no DELETE for anyone, so two concurrent tests computing
    /// the same free block range collide and one of them reports a failure that
    /// did not happen.
    struct Fixture {
        db: crate::db::ChainDb,
        owner: sqlx::PgPool,
        /// What the post-sweep needs, held so `Drop` asks nothing of the
        /// environment: this lane's tenant and the owner's URL.
        tenant: String,
        owner_url: String,
        settlement: Uuid,
        settlement_ref: Vec<u8>,
        block: i64,
        /// The asset the settlement is actually in.
        chain_asset: Uuid,
        /// A second asset of the SAME tenant that this settlement has nothing
        /// to do with — ruling 30 §4's planted second possession.
        decoy_chain_asset: Uuid,
    }

    async fn fixture(n: u8, amount: i64) -> Option<Fixture> {
        // THE KEY-BYTE NAMESPACE IS SHARED ACROSS FILES. This fixture's issuer key
        // is `0xa0 + n` repeated, and tests/settle_preconditions.rs mints `0xc0 + n`
        // for its own lanes — so `n = 33` here IS its `n = 1`, and the two collided
        // on `chain_issuer_accounts_account_key` the first time a fixture here
        // reached 33. Stated as an assertion rather than a comment nobody reads.
        assert!(
            n <= 32,
            "interpret fixture {n}: issuer key 0x{:02x} collides with settle_preconditions' lanes",
            0xa0 + u16::from(n)
        );
        let (chain_url, owner_url) = urls()?;
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = crate::db::ChainDb::connect(&chain_url)
            .await
            .expect("chain pool");

        let f = |slot: u8| format!("aa11bb00-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        // THE PRE-SWEEP: whatever a crashed run left in this lane goes before
        // the lane is planted. Its twin runs when the fixture is dropped.
        sweep_lane(
            &mut owner.acquire().await.expect("an owner connection"),
            &tenant,
        )
        .await
        .unwrap_or_else(|e| panic!("{e:#}"));
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Interp Co',$2)")
            .bind(&tenant)
            .bind(format!("interp-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Interp Ltd','company','GB',$3)")
            .bind(f(2)).bind(&tenant).bind(format!("INTERP{n:02}"))
            .execute(&owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Interp','equity_share',1000)",
        )
        .bind(f(3))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("asset");
        // THE FIXTURE IS POLYCULTURAL BY LAW — ruling 30 §4.
        //
        // Every fixture here used to give its tenant exactly ONE chain asset,
        // which made an arbitrary `limit 1` pick RIGHT BY ACCIDENT and left the
        // whole suite blind to a real misattribution. A tenant now always holds
        // a second asset, and the DECOY IS INSERTED FIRST so an unordered scan
        // reaches it before the real one. Any query that reverts to picking by
        // tenant reddens here rather than passing quietly. The per-tenant sweep
        // above carries the decoy without naming it.
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Decoy','equity_share',1000)",
        )
        .bind(f(4))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("decoy asset");
        let decoy_chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id")
            .bind(&tenant).bind(f(4)).bind(format!("ZZDECOY{n:03}")).bind(6500_i64 + i64::from(n))
            .fetch_one(&owner).await.expect("decoy chain asset");
        let chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,1000,'complete',$4) returning id")
            .bind(&tenant).bind(f(3)).bind(format!("ZZINTRP{n:03}")).bind(6000_i64 + i64::from(n))
            .fetch_one(&owner).await.expect("chain asset");

        let mut r = vec![0u8; 32];
        r[0] = 0xc0;
        r[1] = n;
        let settlement: Uuid = sqlx::query_scalar(
            "insert into chain_settlements
                 (tenant_id,origin,settlement_ref,domain_state,chain_asset_id)
             values ($1::uuid,'external',$2,'pending',$3) returning id",
        )
        .bind(&tenant)
        .bind(&r)
        .bind(chain_asset)
        .fetch_one(&owner)
        .await
        .expect("settlement");
        sqlx::query(
            "insert into chain_settlement_legs
                 (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                  amount, sender_status, receiver_status, mediator_status)
             values ($1::uuid,$2,0,decode(repeat($3,32),'hex'),decode(repeat($4,32),'hex'),
                     $5,'pending','pending','pending')",
        )
        .bind(&tenant)
        .bind(settlement)
        .bind(format!("{:02x}", 0xa0 + n))
        .bind(format!("{:02x}", 0xb0 + n))
        .bind(amount)
        .execute(&owner)
        .await
        .expect("leg");

        // THE SENDER IS OURS — ruling 40(c) makes that decidable rather than
        // assumed. `our_affirmed_legs` asks whether the leg's sender key — or,
        // since ruling 42, its receiver key — is in this tenant's custody tables,
        // so a fixture that plants a leg and no custody row is describing a
        // STRANGER's settlement, and a rejection of it correctly raises nothing.
        // Tests that mean to exercise our own arc have to say so.
        sqlx::query(
            "insert into chain_issuer_accounts
                 (tenant_id, legal_entity_id, account_public_key, encryption_public_key,
                  derivation_label)
             values ($1::uuid,$2::uuid,decode(repeat($3,32),'hex'),
                     decode(repeat($3,32),'hex'),$4)",
        )
        .bind(&tenant)
        .bind(f(2))
        .bind(format!("{:02x}", 0xa0 + n))
        .bind(format!("issuer/interp-{n}"))
        .execute(&owner)
        .await
        .expect("our custody of the leg's sender");

        // A block range above everything harvested, in this test's own lane.
        let block: i64 = sqlx::query_scalar(
            "select coalesce(max(block_number),0) + 1000 + $1 * 300 from chain_events",
        )
        .bind(i64::from(n))
        .fetch_one(&owner)
        .await
        .expect("a free block");

        Some(Fixture {
            db,
            owner,
            tenant,
            owner_url,
            settlement,
            settlement_ref: r,
            block,
            chain_asset,
            decoy_chain_asset,
        })
    }

    /// ONE LANE'S SWEEP — the same tables in the same order, then the users
    /// by address — run BEFORE a fixture plants its lane and AFTER it is
    /// dropped (R-2, chain chore 1): one text, so the post-sweep is the
    /// pre-sweep's twin by construction rather than by copying.
    async fn sweep_lane(conn: &mut sqlx::PgConnection, tenant: &str) -> Result<()> {
        for t in [
            "chain_jobs",
            "chain_holdings_events",
            "chain_evidence",
            "chain_settlement_legs",
            "chain_settlements",
            "chain_asset_seats",
            // BEFORE `legal_entities`, which it FKs to. Added with the custody
            // row the ruling-40 fixtures need — a sweep that tidies only what
            // yesterday's tests wrote is the sweep that breaks today's.
            "chain_issuer_accounts",
            // THE RECEIVER-CUSTODY CHAIN, added with ruling 42's either-side
            // "ours". `our_receiver_affirms` plants an investor account, which
            // needs a participation, an invitation, a marketplace and a user —
            // and a sweep that tidies only what yesterday's tests wrote is the
            // sweep that breaks today's. It broke on exactly that: the tenant
            // would not delete because a marketplace still named it.
            "chain_investor_accounts",
            "orders",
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
                .bind(tenant)
                .execute(&mut *conn)
                .await
                .with_context(|| format!("sweep {t}"))?;
        }
        // USERS ARE NOT TENANT-SCOPED, so a tenant-keyed sweep never reaches
        // them — but the address must still carry THIS fixture's tenant.
        //
        // A family-wide `interp-recv-%` deleted users belonging to other lanes,
        // whose invitations this sweep had not touched, and the FK refused. The
        // sweep has to be broader than what this fixture plants (rule 3) and no
        // broader than what it OWNS.
        sqlx::query("delete from users where email like $1")
            .bind(format!("interp-recv-{tenant}@%"))
            .execute(&mut *conn)
            .await
            .context("sweep the receiver-custody users")?;
        Ok(())
    }

    /// THE POST-SWEEP — R-2 (chain chore 1). Every fixture swept its lane
    /// BEFORE it planted and nothing after, so every run left its tenants,
    /// settlements and orders on the gate database. Now the lane is swept again
    /// when the fixture goes out of scope — on every way a test ends, a failed
    /// assertion's unwinding included.
    ///
    /// A `Drop` RATHER THAN A CALL AT EACH TEST'S END: thirty-two tests hold a
    /// fixture, and thirty-two hand copies are rule 9's flagged item — the
    /// thirty-third test is the one that forgets. And rather than once per
    /// process: the test harness has no end-of-suite hook to stand on.
    ///
    /// SYNCHRONOUS BY NECESSITY. `drop` cannot await, and the tests run on a
    /// current-thread runtime that cannot be blocked from inside, so the sweep
    /// runs on a thread of its own, with a runtime and a connection of its
    /// own, and the drop waits for it. The connection carries a `lock_timeout`:
    /// a test that panicked inside a transaction left its rollback queued on
    /// the very runtime this drop is blocking, and a sweep that waited on that
    /// transaction's locks would wait for ever. It never panics — a panic while
    /// a failed test unwinds aborts the binary — so a sweep that fails says so
    /// on stderr, and `tests/namespace_clean.rs`, which `pnpm chain:rust` runs
    /// after the suite, is what fails.
    impl Drop for Fixture {
        fn drop(&mut self) {
            let url = self.owner_url.clone();
            let tenant = self.tenant.clone();
            let swept = std::thread::spawn(move || -> Result<()> {
                tokio::runtime::Runtime::new()?.block_on(async move {
                    use sqlx::Connection as _;
                    let mut conn = sqlx::PgConnection::connect(&url).await?;
                    sqlx::query("set lock_timeout = '10s'")
                        .execute(&mut conn)
                        .await?;
                    sweep_lane(&mut conn, &tenant).await
                })
            })
            .join();
            match swept {
                Ok(Ok(())) => {}
                Ok(Err(e)) => eprintln!(
                    "interpret fixture {}: the post-sweep failed — {e:#}",
                    self.tenant
                ),
                Err(_) => eprintln!(
                    "interpret fixture {}: the post-sweep's thread panicked",
                    self.tenant
                ),
            }
        }
    }

    impl Fixture {
        /// Plants a harvested event and points the watcher cursor past it, so
        /// the interpreter will consider it.
        async fn harvest(
            &self,
            offset: i64,
            index: i32,
            kind: &str,
            leg: Option<i32>,
            payload: Vec<u8>,
        ) {
            self.harvest_at(offset, index, kind, leg, payload, None)
                .await
        }

        /// As `harvest`, with the block's own time — or `None`, a row from
        /// before 0052.
        async fn harvest_at(
            &self,
            offset: i64,
            index: i32,
            kind: &str,
            leg: Option<i32>,
            payload: Vec<u8>,
            block_time: Option<&str>,
        ) {
            sqlx::query(
                "insert into chain_events
                     (block_number, event_index, kind, settlement_ref, leg_id, payload, block_time)
                 values ($1,$2,$3,$4,$5,$6,$7::timestamptz) on conflict do nothing",
            )
            .bind(self.block + offset)
            .bind(index)
            .bind(kind)
            .bind(&self.settlement_ref)
            .bind(leg)
            .bind(payload)
            .bind(block_time)
            .execute(&self.owner)
            .await
            .expect("harvest an event");
            sqlx::query(
                "insert into chain_watcher_cursor (id,last_finalized_block) values ('watcher',$1)
                 on conflict (id) do update set last_finalized_block =
                   greatest(chain_watcher_cursor.last_finalized_block, excluded.last_finalized_block)")
                .bind(self.block + offset)
                .execute(&self.owner).await.expect("advance the watcher cursor");
        }

        /// Interprets this fixture's block DIRECTLY, bypassing the cursor.
        ///
        /// The cursor is a singleton and these tests run in parallel; parking it
        /// per test made four of them fail and one pass for the wrong reason.
        /// The transitions are what these tests are about, so they address the
        /// block by number.
        async fn interpret(&self) -> InterpretReport {
            // `None`: these tests exercise TRANSITIONS, and have no external
            // settlement to ingest. Ingesting has its own coverage.
            interpret_block(&self.db, None, self.block)
                .await
                .expect("interpret")
        }

        /// Interprets a block OTHER than the fixture's first — the measured
        /// histories put the sender's revert in its own block, and interpreting
        /// only `self.block` would silently never reach it. (It did: history 3's
        /// first draft asserted against a block nothing had processed.)
        async fn interpret_offset(&self, offset: i64) -> InterpretReport {
            interpret_block(&self.db, None, self.block + offset)
                .await
                .expect("interpret")
        }

        async fn settlement_state(&self) -> String {
            sqlx::query_scalar("select domain_state from chain_settlements where id = $1")
                .bind(self.settlement)
                .fetch_one(&self.owner)
                .await
                .expect("state")
        }

        async fn leg_statuses(&self) -> (String, String, String, Option<String>) {
            sqlx::query_as(
                "select sender_status, receiver_status, mediator_status, claimed_at::text
                   from chain_settlement_legs where settlement_id = $1 and leg_id = 0",
            )
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .expect("statuses")
        }

        /// `rejected_at` and `reverted_at`, as text — the two timestamps the
        /// refusal arc is judged on. Read together because the whole point of
        /// rulings 37 and 40 is which of them is set, and when NEITHER moving is
        /// the assertion (re-interpretation).
        async fn settlement_times(&self) -> (Option<String>, Option<String>) {
            sqlx::query_as(
                "select rejected_at::text, reverted_at::text from chain_settlements
                  where id = $1",
            )
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .expect("the settlement's timestamps")
        }

        /// OUR SENDER HAS AFFIRMED — the difference between history 1 and 2.
        ///
        /// Ruling 40(c) raises a revert only when a leg of OURS is affirmed, so
        /// "affirmed" stopped being decoration the moment the obligation became
        /// conditional. A test that means history 2 has to say so.
        async fn our_sender_affirms(&self) {
            sqlx::query(
                "update chain_settlement_legs set sender_status = 'affirmed'
                  where settlement_id = $1",
            )
            .bind(self.settlement)
            .execute(&self.owner)
            .await
            .expect("our sender affirms");
        }

        /// A SECOND LEG OF OURS, so "every leg" stops being "the leg".
        ///
        /// ITS SENDER IS LEG 0's SENDER, and that is the domain shape rather
        /// than a convenience: `chain_issuer_accounts` is unique on
        /// `legal_entity_id`, so one entity has exactly one issuer account, and
        /// a settlement with two legs from one issuer is a single account
        /// sending twice. Planting a second custody row was the first draft and
        /// the constraint refused it — correctly.
        async fn add_our_leg(&self, leg_id: i16, amount: i64) {
            sqlx::query(
                "insert into chain_settlement_legs
                     (tenant_id, settlement_id, leg_id, sender_account_key,
                      receiver_account_key, amount, sender_status, receiver_status,
                      mediator_status)
                 select l.tenant_id, l.settlement_id, $2, l.sender_account_key,
                        l.receiver_account_key, $3, 'pending','pending','pending'
                   from chain_settlement_legs l
                  where l.settlement_id = $1 and l.leg_id = 0",
            )
            .bind(self.settlement)
            .bind(leg_id)
            .bind(amount)
            .execute(&self.owner)
            .await
            .expect("a second leg");
        }

        /// `domain_state`, `settled_at` and `claimed_at` together — the three the
        /// claim is judged on.
        async fn settling(&self) -> (String, Option<String>, Option<String>) {
            sqlx::query_as(
                "select domain_state, settled_at::text, claimed_at::text
                   from chain_settlements where id = $1",
            )
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .expect("the settlement's settling")
        }

        /// The leg's two withdrawal stamps, as text (migration 0050).
        async fn leg_reverts(&self) -> (Option<String>, Option<String>) {
            sqlx::query_as(
                "select sender_reverted_at::text, receiver_reverted_at::text
                   from chain_settlement_legs where settlement_id = $1 and leg_id = 0",
            )
            .bind(self.settlement)
            .fetch_one(&self.owner)
            .await
            .expect("the leg's reverts")
        }

        /// OUR RECEIVER HAS AFFIRMED, and the receiver key is one we custody.
        ///
        /// The fixture's issuer row already covers the SENDER key; this plants
        /// custody of the RECEIVER's, which is what makes ruling 42's
        /// either-side "ours" decidable at all.
        async fn our_receiver_affirms(&self) {
            sqlx::query(
                "update chain_settlement_legs set receiver_status = 'affirmed'
                  where settlement_id = $1",
            )
            .bind(self.settlement)
            .execute(&self.owner)
            .await
            .expect("our receiver affirms");
            // THE WHOLE CHAIN, because `chain_investor_accounts` FKs to a
            // participation and ADR-0015 makes that composite and same-tenant.
            // Planting the account row alone would insert NOTHING — the join
            // would find no participation — and the test would then pass while
            // asserting that a key we do not hold is one we do.
            let tenant: Uuid =
                sqlx::query_scalar("select tenant_id from chain_settlements where id = $1")
                    .bind(self.settlement)
                    .fetch_one(&self.owner)
                    .await
                    .expect("the tenant");
            let user: Uuid =
                sqlx::query_scalar("insert into users (email) values ($1) returning id")
                    .bind(format!("interp-recv-{tenant}@fiamora.test"))
                    .fetch_one(&self.owner)
                    .await
                    .expect("user");
            let market: Uuid = sqlx::query_scalar(
                "insert into marketplaces (tenant_id, name, slug) values ($1,'V',$2) returning id",
            )
            .bind(tenant)
            .bind(format!("venue-interp-{tenant}"))
            .fetch_one(&self.owner)
            .await
            .expect("marketplace");
            let invite: Uuid = sqlx::query_scalar(
                "insert into invitations
                     (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
                 values ($1,$2,$3,$4, now() + interval '30 days', $5) returning id",
            )
            .bind(tenant)
            .bind(market)
            .bind(format!("interp-recv-{tenant}@fiamora.test"))
            .bind(format!("hash-interp-{tenant}"))
            .bind(user)
            .fetch_one(&self.owner)
            .await
            .expect("invitation");
            let participation: Uuid = sqlx::query_scalar(
                "insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
                 values ($1,$2,$3,$4) returning id",
            )
            .bind(tenant)
            .bind(market)
            .bind(user)
            .bind(invite)
            .fetch_one(&self.owner)
            .await
            .expect("participation");
            let written = sqlx::query(
                "insert into chain_investor_accounts
                     (tenant_id, participation_id, account_public_key, encryption_public_key,
                      derivation_label)
                 select l.tenant_id, $2, l.receiver_account_key, l.receiver_account_key,
                        'investor/interp-receiver'
                   from chain_settlement_legs l
                  where l.settlement_id = $1 and l.leg_id = 0",
            )
            .bind(self.settlement)
            .bind(participation)
            .execute(&self.owner)
            .await
            .expect("our custody of the leg's receiver");
            assert_eq!(
                written.rows_affected(),
                1,
                "the receiver custody row must actually land, or `ours` is a wish"
            );
        }

        /// The jobs this settlement's tenant carries, kind and reference.
        async fn raised(&self) -> Vec<(String, String)> {
            sqlx::query_as(
                "select kind, domain_ref from chain_jobs
                  where tenant_id = (select tenant_id from chain_settlements where id = $1)
                  order by kind, domain_ref",
            )
            .bind(self.settlement)
            .fetch_all(&self.owner)
            .await
            .expect("the raised jobs")
        }

        async fn origin(&self) -> String {
            sqlx::query_scalar("select origin from chain_settlements where id = $1")
                .bind(self.settlement)
                .fetch_one(&self.owner)
                .await
                .expect("origin")
        }

        /// MAKES IT OURS — a platform settlement needs an order, by the
        /// origin/order biconditional, so this builds the one the FK wants.
        async fn make_platform_origin(&self) {
            let tenant: Uuid =
                sqlx::query_scalar("select tenant_id from chain_settlements where id = $1")
                    .bind(self.settlement)
                    .fetch_one(&self.owner)
                    .await
                    .expect("tenant");
            let user: Uuid =
                sqlx::query_scalar("insert into users (email) values ($1) returning id")
                    .bind(format!("interp-recv-{tenant}@fiamora.test"))
                    .fetch_one(&self.owner)
                    .await
                    .expect("user");
            let market: Uuid = sqlx::query_scalar(
                "insert into marketplaces (tenant_id, name, slug) values ($1,'V',$2) returning id",
            )
            .bind(tenant)
            .bind(format!("venue-interp-{tenant}"))
            .fetch_one(&self.owner)
            .await
            .expect("marketplace");
            let invite: Uuid = sqlx::query_scalar(
                "insert into invitations
                     (tenant_id, marketplace_id, email, token_hash, expires_at, invited_by)
                 values ($1,$2,$3,$4, now() + interval '30 days', $5) returning id",
            )
            .bind(tenant)
            .bind(market)
            .bind(format!("interp-recv-{tenant}@fiamora.test"))
            .bind(format!("hash-interp-{tenant}"))
            .bind(user)
            .fetch_one(&self.owner)
            .await
            .expect("invitation");
            let participation: Uuid = sqlx::query_scalar(
                "insert into participations (tenant_id, marketplace_id, user_id, invitation_id)
                 values ($1,$2,$3,$4) returning id",
            )
            .bind(tenant)
            .bind(market)
            .bind(user)
            .bind(invite)
            .fetch_one(&self.owner)
            .await
            .expect("participation");
            let offering: Uuid = sqlx::query_scalar(
                "insert into offerings (tenant_id, marketplace_id, asset_id, name, status,
                                        tokens_offered, price_per_token_minor, currency,
                                        ruleset_version)
                 select $1, $2, a.id, 'Interp Offering', 'live', 100, 1000, 'GBP', 'interp.1'
                   from assets a where a.tenant_id = $1 limit 1 returning id",
            )
            .bind(tenant)
            .bind(market)
            .fetch_one(&self.owner)
            .await
            .expect("offering");
            let order: Uuid = sqlx::query_scalar(
                "insert into orders (tenant_id, participation_id, offering_id, status, tokens,
                                     price_per_token_minor, currency, client_ref)
                 -- `submitted`, not `accepted`: an accepted order must carry a
                 -- verdict and a decision time (orders_verdict_iff_decided), and
                 -- what this fixture needs is only that the settlement HAS an
                 -- order, which is what makes its origin `platform`.
                 values ($1,$2,$3,'submitted',10,1000,'GBP',$4) returning id",
            )
            .bind(tenant)
            .bind(participation)
            .bind(offering)
            .bind(format!("interp-{tenant}"))
            .fetch_one(&self.owner)
            .await
            .expect("order");
            sqlx::query(
                "update chain_settlements set origin = 'platform', order_id = $2 where id = $1",
            )
            .bind(self.settlement)
            .bind(order)
            .execute(&self.owner)
            .await
            .expect("make it ours");
        }

        async fn holdings(&self) -> Vec<i64> {
            sqlx::query_scalar(
                "select delta from chain_holdings_events where settlement_id = $1 order by delta",
            )
            .bind(self.settlement)
            .fetch_all(&self.owner)
            .await
            .expect("holdings")
        }
    }

    /// P19 — *SETTLED* FOLLOWS THE RECEIVER'S CLAIM, NOT THE CHAIN'S 03.
    ///
    /// # Why this is a code change and not a wording one
    ///
    /// `Transition::Claimed` wrote the leg's `claimed_at` and the holdings
    /// deltas and never touched `domain_state`; `settled` was written only by
    /// the Finalized branch, keyed on `claimed > 0`. So an investor could not
    /// read *Settled* until `SettlementStatusUpdated 03` — the sender's counter
    /// update and the pallet's housekeeping — which is not delivery.
    ///
    /// C38 said the same thing and is amended with this: `settled` on the claim,
    /// Finalized changing nothing after it.
    #[tokio::test]
    async fn settled_follows_the_last_claim() {
        let Some(f) = fixture(15, 250).await else {
            return;
        };

        f.harvest_at(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
            Some("2021-03-04T05:06:07Z"),
        )
        .await;
        f.interpret().await;

        let (state, settled_at, claimed_at) = f.settling().await;
        assert_eq!(state, "settled", "the claim IS the delivery");
        assert!(settled_at.is_some(), "and it is stamped when it happened");
        assert!(
            claimed_at.is_some(),
            "and the settlement carries the claim's own time, not only the leg"
        );

        // 5(e) — THE HOLDINGS ROWS CARRY THE BLOCK'S OWN CLOCK (PR 10, item 7,
        // migration 0054). `observed_at` is the ingestion clock and stays
        // `now()`; `block_time` is when it happened. 7.1's Q8 read an
        // observed_at of 20:47:58Z for a block of 20:40:18Z and could not tell
        // the reader which was which. Both deltas of the claim, stamped.
        let (from_block, rows): (i64, i64) = sqlx::query_as(
            "select count(*) filter (where block_time = '2021-03-04T05:06:07Z'::timestamptz),
                    count(*)
               from chain_holdings_events where settlement_id = $1",
        )
        .bind(f.settlement)
        .fetch_one(&f.owner)
        .await
        .expect("the holdings rows' clocks");
        assert_eq!(rows, 2, "the claim moves two balances");
        assert_eq!(
            from_block, 2,
            "and both carry the block's time, not the wall's"
        );
        let observed_is_the_wall: bool = sqlx::query_scalar(
            "select bool_and(observed_at > now() - interval '5 minutes' and observed_at <= now())
               from chain_holdings_events where settlement_id = $1",
        )
        .bind(f.settlement)
        .fetch_one(&f.owner)
        .await
        .expect("observed_at");
        assert!(
            observed_is_the_wall,
            "observed_at is untouched — the ingestion clock"
        );
    }

    /// P19 — ONE CLAIM OF TWO IS NOT DELIVERY.
    ///
    /// The watcher's own docblock has said so since the harvest was built:
    /// *"settled is `ReceiverClaimed` on EVERY leg rather than one event"*. A
    /// settlement is settled when every leg OF OURS is claimed, and a
    /// single-leg fixture can never catch the difference — this is rule 16's
    /// second possession, one level up from assets.
    #[tokio::test]
    async fn one_claim_of_two_is_not_settled() {
        let Some(f) = fixture(16, 250).await else {
            return;
        };
        f.add_our_leg(1, 100).await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.interpret().await;
        let (state, settled_at, _) = f.settling().await;
        assert_eq!(
            state, "pending",
            "one leg claimed and another outstanding is not delivery"
        );
        assert!(settled_at.is_none(), "and nothing may be stamped yet");

        f.harvest(
            0,
            1,
            "ConfidentialAssets.ReceiverClaimed",
            Some(1),
            vec![70, 15],
        )
        .await;
        f.interpret().await;
        let (state, settled_at, claimed_at) = f.settling().await;
        assert_eq!(state, "settled", "the LAST claim settles it");
        assert!(settled_at.is_some());
        assert!(claimed_at.is_some());
    }

    /// P19 — A SETTLEMENT WITH NO LEG OF OURS IS NEVER SETTLED BY A STRANGER'S
    /// CLAIM.
    ///
    /// The empty fold, which this codebase has already been bitten by once:
    /// "every leg of ours is claimed" is vacuously TRUE when we hold none, and
    /// the most dangerous possible default for a surface that tells an investor
    /// their money arrived.
    #[tokio::test]
    async fn a_settlement_with_no_leg_of_ours_is_not_settled() {
        let Some(f) = fixture(17, 250).await else {
            return;
        };
        // Take our custody of the only leg away — now it is a stranger's.
        sqlx::query("delete from chain_issuer_accounts where tenant_id = (select tenant_id from chain_settlements where id = $1)")
            .bind(f.settlement)
            .execute(&f.owner)
            .await
            .expect("forget the sender");

        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.interpret().await;

        let (state, settled_at, _) = f.settling().await;
        assert_eq!(
            state, "pending",
            "a settlement none of whose legs are ours is not ours to call settled"
        );
        assert!(settled_at.is_none());
    }

    /// P50, P52, P54 — THE INTERPRETER RAISES THE CUSTODY ACTS.
    ///
    /// Before ruling 42(a) it raised only `ingest` and `revert`, so every runner
    /// the approve side gained was a hand nothing called and Sitting Five could
    /// only have driven the happy path by hand-enqueued jobs — a harness
    /// pretending to be a product.
    #[tokio::test]
    async fn the_interpreter_raises_the_custody_acts() {
        let Some(f) = fixture(24, 250).await else {
            return;
        };
        f.make_platform_origin().await;

        // P50 — the settlement exists, so our sender must affirm it.
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementCreated",
            None,
            vec![70, 7],
        )
        .await;
        f.interpret().await;
        assert_eq!(
            f.raised().await,
            vec![("affirm".into(), format!("{}:sender", f.settlement))],
            "SettlementCreated raises exactly the sender's affirmation"
        );

        // P51 — and our sender's affirmation raises our receiver's.
        f.harvest(
            0,
            1,
            "ConfidentialAssets.SenderAffirmed",
            Some(0),
            vec![70, 8],
        )
        .await;
        f.interpret().await;
        assert!(
            f.raised()
                .await
                .contains(&("affirm".into(), format!("{}:receiver", f.settlement))),
            "SenderAffirmed on a leg of ours raises the receiver's"
        );

        // P52 — Executed is where the last two acts become possible (C37).
        f.harvest(
            1,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            vec![70, 16, 1],
        )
        .await;
        f.interpret_offset(1).await;
        let raised = f.raised().await;
        for want in [
            ("affirm".to_string(), format!("{}:receiver", f.settlement)),
            ("affirm".to_string(), format!("{}:sender", f.settlement)),
            ("claim".to_string(), f.settlement.to_string()),
            ("counter_update".to_string(), f.settlement.to_string()),
        ] {
            assert!(raised.contains(&want), "missing {want:?} from {raised:?}");
        }
        assert_eq!(raised.len(), 4, "and nothing else: {raised:?}");
        assert_eq!(
            f.settlement_state().await,
            "pending",
            "Executed is NOT settled — the acts are raised, the state does not move"
        );

        // P54 — replaying the same blocks raises nothing further.
        f.interpret().await;
        f.interpret_offset(1).await;
        assert_eq!(
            f.raised().await.len(),
            4,
            "re-interpretation is idempotent — C24, in the producers' own words"
        );
    }

    /// P54's OTHER HALF — A FAILED OBLIGATION CAN BE RE-RAISED.
    ///
    /// `chain_jobs_idempotency_key` is a PARTIAL unique index —
    /// `(kind, domain_ref) WHERE state <> 'failed'`, migration 0032 — so a
    /// failed row is not in the index and a re-raise conflicts with nothing.
    /// Without that, a custody act that failed once would be unrepeatable for
    /// ever and the settlement left with an obligation nobody would discharge.
    ///
    /// WRITTEN BECAUSE A MUTATION SURVIVED, and then it corrected me. I dropped
    /// the `where` from the producer's ON CONFLICT expecting red and got green,
    /// then dropped the clause entirely and got green again — because the
    /// property was never in the clause. It is in the INDEX, and this test is
    /// mutation-proved against that: dropping the index's predicate makes a
    /// failed row conflict, and this goes red.
    #[tokio::test]
    async fn a_failed_custody_act_is_raised_again() {
        let Some(f) = fixture(26, 250).await else {
            return;
        };
        f.make_platform_origin().await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementCreated",
            None,
            vec![70, 7],
        )
        .await;
        f.interpret().await;
        assert_eq!(f.raised().await.len(), 1, "the obligation is raised once");

        // IT FAILS. Not deferred — failed, which is what releases the key.
        sqlx::query("update chain_jobs set state = 'failed' where kind = 'affirm'")
            .execute(&f.owner)
            .await
            .expect("fail it");

        f.interpret().await;
        let raised = f.raised().await;
        assert_eq!(
            raised.len(),
            2,
            "a failed obligation must be raisable again, or it is discharged by nobody \
             for ever; got {raised:?}"
        );
        let queued: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs where kind = 'affirm' and state = 'queued'",
        )
        .fetch_one(&f.owner)
        .await
        .unwrap();
        assert_eq!(queued, 1, "and the new one is queued, not another failure");
    }

    /// P53 — AN EXTERNAL SETTLEMENT RAISES NO CUSTODY ACT.
    ///
    /// We hold neither side of a stranger's settlement, so nothing we submitted
    /// would be accepted and an unconditional raise would produce a job with
    /// nothing to do — the exact shape ruling 40(c) removed from the revert
    /// side. The fixture is external by default, which is why this test says so
    /// rather than relying on it.
    #[tokio::test]
    async fn an_external_settlement_raises_no_custody_act() {
        let Some(f) = fixture(25, 250).await else {
            return;
        };
        assert_eq!(
            f.origin().await,
            "external",
            "this test is about a stranger's settlement, and says so"
        );

        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementCreated",
            None,
            vec![70, 7],
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.SenderAffirmed",
            Some(0),
            vec![70, 8],
        )
        .await;
        f.harvest(
            0,
            2,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            vec![70, 16, 1],
        )
        .await;
        f.interpret().await;

        let raised = f.raised().await;
        assert!(
            raised
                .iter()
                .all(|(k, _)| k != "affirm" && k != "claim" && k != "counter_update"),
            "a stranger's settlement must get no custody act from us; got {raised:?}"
        );
    }

    /// R47 — BOTH SIDES AFFIRMED, BOTH SIDES OWED.
    ///
    /// The case that could not complete before. One `revert` at the bare
    /// settlement id reverted the SENDER; the receiver's affirmation stood, so
    /// clause (d)'s "no leg of ours still affirmed" was never satisfied, the
    /// settlement read `rejected` for ever and the investor read *Not completed*
    /// for ever. The runbook's Part 3 could not finish.
    ///
    /// A revert discharges one side of one settlement, so the obligation is per
    /// side — and the assertion is on the domain_refs, because a count alone
    /// cannot say which side is owed.
    #[tokio::test]
    async fn both_sides_affirmed_raises_a_revert_for_each() {
        let Some(f) = fixture(27, 250).await else {
            return;
        };
        f.our_sender_affirms().await;
        f.our_receiver_affirms().await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11, 0],
        )
        .await;
        f.interpret().await;

        let raised: Vec<String> = sqlx::query_as::<_, (String,)>(
            "select domain_ref from chain_jobs where kind = 'revert'
               and domain_ref like $1::text || ':%' order by domain_ref",
        )
        .bind(f.settlement.to_string())
        .fetch_all(&f.owner)
        .await
        .expect("the raised reverts")
        .into_iter()
        .map(|r| r.0)
        .collect();
        assert_eq!(
            raised,
            vec![
                format!("{}:receiver", f.settlement),
                format!("{}:sender", f.settlement),
            ],
            "both sides of ours are encumbered, so both are owed a revert"
        );

        // AND IDEMPOTENT, both of them.
        f.interpret().await;
        let again: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs where kind = 'revert'
               and domain_ref like $1::text || ':%'",
        )
        .bind(f.settlement.to_string())
        .fetch_one(&f.owner)
        .await
        .expect("count");
        assert_eq!(again, 2, "two obligations, however many passes");
    }

    /// P24 — A STRANGER'S REVERT MOVES NOTHING OF OURS.
    ///
    /// Ruling 40(d) carries a completed revert to the settlement. The question
    /// it does not answer on its own is WHOSE revert, and the answer must be
    /// "one of ours" — a stranger withdrawing their own affirmation on a
    /// settlement we happen to hold a seat on says nothing about our position.
    ///
    /// The fixture's custody row is removed, so every leg is a stranger's. The
    /// history is a rejection and then that stranger's revert, and the record
    /// must stay `rejected`: terminal, with `reverted_at` NULL.
    #[tokio::test]
    async fn a_strangers_revert_moves_nothing_of_ours() {
        let Some(f) = fixture(22, 250).await else {
            return;
        };
        sqlx::query("delete from chain_issuer_accounts where tenant_id = (select tenant_id from chain_settlements where id = $1)")
            .bind(f.settlement)
            .execute(&f.owner)
            .await
            .expect("every leg is a stranger's now");
        // AFFIRMED, so the only thing separating this from our own arc is WHOSE
        // key it is. A test where the leg were also unaffirmed would pass for
        // two reasons and prove neither.
        sqlx::query(
            "update chain_settlement_legs set sender_status = 'affirmed' where settlement_id = $1",
        )
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("the stranger affirmed");

        f.harvest(
            0,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11, 0],
        )
        .await;
        f.interpret().await;
        assert_eq!(f.settlement_state().await, "rejected");

        f.harvest(
            1,
            0,
            "ConfidentialAssets.SenderAffirmationReverted",
            Some(0),
            vec![70, 13],
        )
        .await;
        f.interpret_offset(1).await;

        assert_eq!(
            f.settlement_state().await,
            "rejected",
            "a stranger's withdrawal is theirs; our record stays where the refusal left it"
        );
        let (rejected_at, reverted_at) = f.settlement_times().await;
        assert!(rejected_at.is_some());
        assert!(
            reverted_at.is_none(),
            "and nothing may stamp a withdrawal we did not make"
        );
    }

    /// P25 — A FINALIZED AFTER A COMPLETED REVERT CHANGES NOTHING.
    ///
    /// The measured Sitting Four history in order: our sender affirms, the
    /// mediator rejects (02), our sender reverts, and the chain finalises (03).
    /// By the time 03 lands the record already reads `reverted`; the Finalized
    /// branch must resolve to the same word and move no timestamp.
    ///
    /// Idempotence over the suffix the cursor replays is the property, and this
    /// is the shape that would catch it breaking: two blocks, replayed.
    #[tokio::test]
    async fn a_finalized_after_a_completed_revert_changes_nothing() {
        let Some(f) = fixture(23, 250).await else {
            return;
        };
        f.our_sender_affirms().await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11, 0],
        )
        .await;
        f.interpret().await;
        f.harvest(
            1,
            0,
            "ConfidentialAssets.SenderAffirmationReverted",
            Some(0),
            vec![70, 13],
        )
        .await;
        f.interpret_offset(1).await;
        assert_eq!(
            f.settlement_state().await,
            "reverted",
            "the arc completes: refused, then withdrawn"
        );
        let before = f.settlement_times().await;

        // AND THEN THE CHAIN'S HOUSEKEEPING. `03` is Finalized, which resolves
        // by history — and the history already says reverted.
        f.harvest(
            2,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            vec![70, 16, 3],
        )
        .await;
        f.interpret_offset(2).await;

        assert_eq!(f.settlement_state().await, "reverted");
        assert_eq!(
            f.settlement_times().await,
            before,
            "and not one timestamp moves — every write is coalesced"
        );

        // REPLAYED, both blocks, in order. The cursor replays a contiguous
        // suffix after a restart, so this is the real shape rather than a
        // single-block re-run.
        f.interpret_offset(1).await;
        f.interpret_offset(2).await;
        assert_eq!(f.settlement_state().await, "reverted");
        assert_eq!(
            f.settlement_times().await,
            before,
            "replaying the suffix changes nothing — the property, at its true size"
        );
    }

    /// P22 — A RECEIVER'S REVERT IS RECORDED ON THE RECEIVER'S SIDE.
    ///
    /// One `reverted_at` could not carry two sides. With the receiver's own
    /// revert now produced (`ReceiverAffirmationReverted`, 0x0e), both would
    /// have written the same column and "which side withdrew" would be
    /// unanswerable from the row — while the settlement branch turns on exactly
    /// that question.
    #[tokio::test]
    async fn a_receivers_revert_lands_on_the_receivers_side() {
        let Some(f) = fixture(20, 250).await else {
            return;
        };
        f.our_receiver_affirms().await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverAffirmationReverted",
            Some(0),
            vec![70, 14],
        )
        .await;
        f.interpret().await;

        let (sender_reverted, receiver_reverted) = f.leg_reverts().await;
        assert!(
            receiver_reverted.is_some(),
            "the receiver's withdrawal is stamped on the receiver's side"
        );
        assert!(
            sender_reverted.is_none(),
            "and NOT on the sender's — one column could not have told these apart"
        );
        let (_, receiver_status, _, _) = f.leg_statuses().await;
        assert_eq!(
            receiver_status, "pending",
            "a revert WITHDRAWS an affirmation rather than refusing it, which is why the \
             timestamp is the only thing that can answer whether it happened"
        );
    }

    /// P22 — A REJECTION AFTER OUR RECEIVER AFFIRMED RAISES A REVERT.
    ///
    /// `our_affirmed_legs` counted affirmed SENDER legs only, which was right
    /// while the sender's was the only affirmation we produced. The receiver's
    /// is ours now, and an affirmed receiver of ours is exactly as encumbered:
    /// the pallet holds their counter up until something reverts or claims.
    /// Counting senders alone would leave the settlement `rejected` for ever
    /// with our own investor's counter raised and no obligation to lower it.
    #[tokio::test]
    async fn a_rejection_after_our_receiver_affirmed_raises_a_revert() {
        let Some(f) = fixture(21, 250).await else {
            return;
        };
        // ONLY the receiver is ours and affirmed — the sender's custody row the
        // fixture plants is removed, so a sender-only count would find nothing
        // and this test would be asserting the old behaviour passes.
        sqlx::query("delete from chain_issuer_accounts where tenant_id = (select tenant_id from chain_settlements where id = $1)")
            .bind(f.settlement)
            .execute(&f.owner)
            .await
            .expect("forget the sender");
        f.our_receiver_affirms().await;

        f.harvest(
            0,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11, 0],
        )
        .await;
        f.interpret().await;

        // THE DOMAIN_REFS, NOT "ANY REVERT" — ruling 47. "Any revert" passed
        // while the only job raised was at the bare settlement id, and that job
        // reverted the SENDER: it would have found no sender leg of ours,
        // printed the discharged line and reported done, leaving our own
        // investor's counter raised. The side is the assertion.
        let raised: Vec<String> = sqlx::query_as::<_, (String,)>(
            "select domain_ref from chain_jobs where kind = 'revert'
               and domain_ref like $1::text || ':%' order by domain_ref",
        )
        .bind(f.settlement.to_string())
        .fetch_all(&f.owner)
        .await
        .expect("the raised reverts")
        .into_iter()
        .map(|r| r.0)
        .collect();
        assert_eq!(
            raised,
            vec![format!("{}:receiver", f.settlement)],
            "only OUR RECEIVER is affirmed, so the obligation is the receiver's and only \
             that — a sender-side job here would find nothing of ours and report done"
        );
    }

    /// P21 — THE LEG'S `finalized` STATES GET THEIR PRODUCERS.
    ///
    /// `finalized` has been in the leg's three status CHECKs since 0026 and
    /// nothing could ever write it: a state the schema promises and no event
    /// reaches reads as "not yet" for ever. The chain finalises a leg per SIDE —
    /// `SenderCounterUpdated` and `ReceiverClaimed`, one `pending_final` apiece
    /// — so two of the three have a natural producer and now use it.
    ///
    /// The mediator's had none and never could, which is why 0049 removes the
    /// word from that column's CHECK rather than inventing an event for it.
    #[tokio::test]
    async fn both_sides_of_a_leg_reach_finalized() {
        let Some(f) = fixture(18, 250).await else {
            return;
        };

        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.interpret().await;
        let (_, receiver, _, claimed_at) = f.leg_statuses().await;
        assert_eq!(
            receiver, "finalized",
            "the claim takes the receiver's side off pending_final"
        );
        assert!(claimed_at.is_some(), "and stamps the claim");

        f.harvest(
            0,
            1,
            "ConfidentialAssets.SenderCounterUpdated",
            Some(0),
            vec![70, 12],
        )
        .await;
        f.interpret().await;
        let (sender, _, _, _) = f.leg_statuses().await;
        assert_eq!(
            sender, "finalized",
            "and the counter update takes the sender's — it was RecordedOnly, so this leg \
             finished the chain's work while our row still read 'pending'"
        );
    }

    /// AND THE MEDIATOR HAS NO SUCH STATE (0049).
    ///
    /// Asserted against the DATABASE rather than the enum, because the enum is
    /// ours and the CHECK is what actually refuses — INSIDE A TRANSACTION THAT
    /// ALWAYS ROLLS BACK (rule 10; F3 of the PR 9 review). The refusal is the
    /// assertion, so the attempt has to be made; and when the CHECK regresses
    /// the attempt SUCCEEDS and leaves the row behind, which then blocks the
    /// constraint from being restored — twice a two-second mutation check
    /// became a hunt. The order below is load-bearing: Postgres aborts a
    /// transaction at its first error, so the contrast write precedes the
    /// refused attempt, and the rollback sits on the straight-line path
    /// before any judgement, so a panic can never pre-empt it.
    #[tokio::test]
    async fn the_mediator_has_no_finalized_state() {
        let Some(f) = fixture(19, 250).await else {
            return;
        };
        let mut tx = f.owner.begin().await.expect("begin");
        // THE CONTRAST: an UPDATE of this column with a legal word is otherwise
        // permitted and reaches the row — so the refusal that follows is about
        // the WORD, not the statement. 'rejected' is the pair that diverges
        // most from the fixture's planted 'pending' (rule 20).
        let contrast = sqlx::query(
            "update chain_settlement_legs set mediator_status = 'rejected'
              where settlement_id = $1",
        )
        .bind(f.settlement)
        .execute(&mut *tx)
        .await
        .expect("a legal word is accepted");
        assert_eq!(
            contrast.rows_affected(),
            1,
            "the contrast write reached the leg"
        );
        // THE ATTEMPT, captured and not yet judged.
        let refused = sqlx::query(
            "update chain_settlement_legs set mediator_status = 'finalized'
              where settlement_id = $1",
        )
        .bind(f.settlement)
        .execute(&mut *tx)
        .await;
        // THE ROLLBACK, unconditional and explicit (rule 17: assert only what
        // this process owns) — before any judgement.
        tx.rollback().await.expect("rollback");
        // THE ROLLBACK PROOF, live on every green run: the contrast write was
        // carried away with the attempt, and the leg reads what the fixture
        // planted. Red without the transaction: 'rejected' would have committed.
        let (_, _, mediator, _) = f.leg_statuses().await;
        assert_eq!(
            mediator, "pending",
            "the contrast write must have been carried away with the attempt — rule 10"
        );
        let Err(e) = refused else {
            panic!(
                "the database accepted a mediator status nothing can produce — the row would \
                 have committed"
            );
        };
        assert!(
            format!("{e}").contains("chain_settlement_legs_mediator_status_check"),
            "and the refusal must come from that CHECK; got {e}"
        );
    }

    /// THE HOLDINGS DELTA MUST NAME THE SETTLEMENT'S OWN ASSET — ruling 30.
    ///
    /// The delta used to be attributed by joining `chain_assets` on TENANT
    /// alone and taking `limit 1`, so a tenant holding two assets got an
    /// arbitrary one. The fixture plants a decoy ahead of the real asset in
    /// scan order, so a query that reverts to picking by tenant fails here.
    ///
    /// The decoy check is asserted rather than assumed: if the decoy ever stops
    /// being what an unordered pick returns, this test would go green without
    /// testing anything, and that silence is the failure mode worth refusing.
    #[tokio::test]
    async fn a_claim_attributes_its_delta_to_the_right_asset() {
        let Some(f) = fixture(9, 250).await else {
            return;
        };
        // THE PLANT IS DECISIVE BECAUSE THE TENANT HOLDS TWO, not because of
        // which one comes back first.
        //
        // This asserted `arbitrary == decoy` — that the guessing join's `limit 1`
        // with no ORDER BY returns the decoy, because the decoy is inserted
        // first. Physical order is not insertion order: free space reclaimed
        // from any other test's deleted rows moves a tuple earlier, and the
        // assertion then fails on a property nothing in this file controls.
        //
        // MEASURED, not guessed: three full `cargo test --lib` runs at 4fa4ecb
        // failed once and passed twice; three more with PR 9's ingest changes
        // failed twice and passed once. Same flake, both sides — the ingest
        // tests only perturb the heap that was already deciding it.
        //
        // What ruling 30 §4 actually needs is that a SECOND possession exists,
        // so the guessing join has a wrong answer available to give. That is
        // assertable and stable. Which of the two an unordered pick returns is
        // the arbitrariness under test, and demanding a particular answer from
        // it is asserting that arbitrary means "the one I expect".
        // The guessing join's own shape, counting instead of picking.
        let held: i64 = sqlx::query_scalar(
            "select count(*) from chain_assets ca
               join chain_settlements cs on cs.tenant_id = ca.tenant_id
              where cs.id = $1",
        )
        .bind(f.settlement)
        .fetch_one(&f.owner)
        .await
        .expect("how many assets the old guessing join had to choose between");
        assert_eq!(
            held, 2,
            "the plant is only decisive while the tenant holds a second possession"
        );
        assert_ne!(
            f.decoy_chain_asset, f.chain_asset,
            "and while the second possession is a different one"
        );

        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.interpret().await;

        let attributed: Vec<Uuid> = sqlx::query_scalar(
            "select distinct chain_asset_id from chain_holdings_events where settlement_id = $1",
        )
        .bind(f.settlement)
        .fetch_all(&f.owner)
        .await
        .expect("attribution");
        assert_eq!(
            attributed,
            vec![f.chain_asset],
            "the settlement's own asset, not the tenant's first"
        );
    }

    /// A settlement-level payload: two discriminants, the ref, then the status.
    fn status_payload(r: &[u8], status: u8) -> Vec<u8> {
        let mut v = vec![70u8, 16];
        v.extend_from_slice(r);
        v.push(status);
        v
    }

    /// EXECUTED IS NOT SETTLED — C38, proven against the database.
    ///
    /// The chain says `Executed` once every affirmation is in: the sender is
    /// debited and the receiver has not claimed. Recording that as `settled`
    /// would tell an investor they hold tokens they cannot spend.
    #[tokio::test]
    async fn an_executed_settlement_stays_pending() {
        let Some(f) = fixture(1, 250).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SenderAffirmed",
            Some(0),
            vec![70, 8],
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.ReceiverAffirmed",
            Some(0),
            vec![70, 9],
        )
        .await;
        f.harvest(
            0,
            2,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 1),
        )
        .await;

        f.interpret().await;

        let (s, r, _, claimed) = f.leg_statuses().await;
        assert_eq!((s.as_str(), r.as_str()), ("affirmed", "affirmed"));
        assert_eq!(
            f.settlement_state().await,
            "pending",
            "Executed is NOT settled (C38) — the receiver has not claimed"
        );
        assert!(claimed.is_none(), "and nothing has been claimed");
        assert!(f.holdings().await.is_empty(), "so no balance has moved");
    }

    /// THE CLAIM MOVES THE BALANCES, AND ONLY ONCE.
    ///
    /// Two deltas, equal and opposite. Re-interpreting the same block must add
    /// nothing — the unique index on the harvest's coordinates is what makes
    /// that structural, and nobody holds DELETE to repair it otherwise.
    #[tokio::test]
    async fn a_claim_moves_the_balances_exactly_once() {
        let Some(f) = fixture(2, 250).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;

        let first = f.interpret().await;
        assert_eq!(f.holdings().await, vec![-250, 250], "equal and opposite");
        let (_, _, _, claimed) = f.leg_statuses().await;
        assert!(claimed.is_some(), "and the leg records when");
        // THE `holdings :` LINE'S TWO COUNTS (PR 11, item 1(c)): the first pass
        // writes both rows and refuses none.
        assert_eq!((first.holdings_written, first.holdings_refused), (2, 0));

        // THE REPLAY. Same block, same events, same coordinates.
        let replay = f.interpret().await;
        assert_eq!(
            f.holdings().await,
            vec![-250, 250],
            "re-interpreting must not double-count — this table has no DELETE to repair it"
        );
        // And the replay SAYS SO: nothing written, both rows refused by the
        // unique index of 0038 — the pass line's buckets read the same as the
        // first pass (the leg assignment still matches a row), so this line is
        // the only witness that the projection was not touched.
        assert_eq!((replay.holdings_written, replay.holdings_refused), (0, 2));
    }

    /// A MEDIATOR REJECTION REJECTS THE SETTLEMENT, not just the leg.
    ///
    /// It is the only rejection the chain emits, and the pallet has no per-leg
    /// rejected settlement.
    ///
    /// THIS SETTLEMENT IS UNAFFIRMED, so it is also ruling 40(c)'s case: there
    /// is nothing of ours encumbered, so the rejection raises NO revert. It
    /// asserted the opposite until the obligation became conditional — an
    /// unconditional raise is what produced ruling 36's job with nothing to do.
    #[tokio::test]
    async fn a_mediator_rejection_carries_to_the_settlement() {
        let Some(f) = fixture(3, 250).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11],
        )
        .await;

        f.interpret().await;
        let (_, _, mediator, _) = f.leg_statuses().await;
        assert_eq!(mediator, "rejected");
        assert_eq!(f.settlement_state().await, "rejected");

        // AND NO REVERT — ruling 40(c). C40's obligation is over "every sender
        // whose keys we hold", and this settlement's leg was never affirmed, so
        // nothing of ours is encumbered and there is nothing to undo. Raising
        // one anyway is what gave ruling 36 a job that walked every leg, found
        // nothing, and deferred for ever.
        let raised: Vec<(String, String)> = sqlx::query_as(
            "select kind, state from chain_jobs where domain_ref = $1::text and kind = 'revert'",
        )
        .bind(f.settlement.to_string())
        .fetch_all(&f.owner)
        .await
        .expect("read the raised jobs");
        assert_eq!(
            raised,
            Vec::<(String, String)>::new(),
            "an unaffirmed settlement has nothing of ours to revert"
        );

        // RE-INTERPRETING CHANGES NOTHING — ruling 40(e).
        f.interpret().await;
        assert_eq!(
            f.settlement_state().await,
            "rejected",
            "and it stays rejected"
        );
        let again: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs where domain_ref = $1::text and kind = 'revert'",
        )
        .bind(f.settlement.to_string())
        .fetch_one(&f.owner)
        .await
        .expect("count");
        assert_eq!(again, 0, "and raises none on a second pass either");
    }

    /// RULING 37 — HISTORY 1: FINALIZED + MediatorRejected, UNAFFIRMED.
    ///
    /// Measured at the gate, block 25693975: rejecting an unaffirmed settlement
    /// emits ONE extrinsic carrying `SettlementStatusUpdated 03` (Finalized)
    /// and then `MediatorRejected`, in that order.
    ///
    /// Reading 03 alone, the interpreter wrote 'reverted' — so a settlement OUR
    /// OWN MEDIATOR REFUSED went into the record as WITHDRAWN, `rejected_at`
    /// stayed NULL, and the revert it raised deferred for ever on "is reverted,
    /// not rejected". A refusal recorded as a withdrawal is not a smaller error
    /// than a wrong number; it is the record disagreeing with what we did.
    ///
    /// The events are harvested in the measured order and NOT reordered
    /// (ruling 40(f)): the status event is interpreted first and resolves by
    /// looking ahead in the harvest, which already holds the whole block.
    #[tokio::test]
    async fn finalized_with_a_rejection_is_rejected_not_reverted() {
        let Some(f) = fixture(11, 250).await else {
            return;
        };
        // The measured order, inside one extrinsic: status first, leg second.
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11],
        )
        .await;

        f.interpret().await;
        assert_eq!(
            f.settlement_state().await,
            "rejected",
            "our mediator refused it — 'reverted' would record a withdrawal that never happened"
        );
        let (rejected_at, reverted_at) = f.settlement_times().await;
        assert!(rejected_at.is_some(), "and rejected_at must carry when");
        assert!(
            reverted_at.is_none(),
            "and reverted_at must stay NULL — nothing was withdrawn"
        );

        // TERMINAL, AND NO OBLIGATION: unaffirmed, so nothing of ours is
        // encumbered (ruling 40(c)).
        let jobs: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs where domain_ref = $1::text and kind = 'revert'",
        )
        .bind(f.settlement.to_string())
        .fetch_one(&f.owner)
        .await
        .expect("count");
        assert_eq!(jobs, 0, "an unaffirmed settlement has nothing to revert");

        // RE-INTERPRETATION CHANGES NOTHING — ruling 40(e).
        f.interpret().await;
        assert_eq!(f.settlement_state().await, "rejected");
        let (again_rejected, again_reverted) = f.settlement_times().await;
        assert_eq!(again_rejected, rejected_at, "coalesce keeps the first time");
        assert!(again_reverted.is_none());
    }

    /// RULING 40(b) — THE MEDIATOR BRANCH OVERRIDES A STATE ALREADY WRITTEN.
    ///
    /// # Why this exists as its own test
    ///
    /// Clause (a) resolves the measured history by looking ahead within the
    /// block, so with the events in ONE block the mediator branch's guard never
    /// has to override anything — and a mutation loosening that guard broke no
    /// test. Untested defence is not defence, so this is the case that makes it
    /// load-bearing: the two events in DIFFERENT blocks.
    ///
    /// Block 0 carries Finalized alone. Nothing in it says "rejected", so the
    /// settlement legitimately becomes 'reverted'. Block 1 then carries the
    /// rejection, and (b) is the only thing that can correct the record.
    ///
    /// THE MEASURED CHAIN DOES NOT SPLIT THEM — both arrive in one extrinsic.
    /// This asserts the interpreter does not DEPEND on that, because a state
    /// machine that is correct only for the arrival order it happened to see is
    /// one runtime upgrade from being wrong.
    #[tokio::test]
    async fn a_rejection_corrects_a_settlement_already_finalized() {
        let Some(f) = fixture(14, 250).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;
        f.interpret().await;
        assert_eq!(
            f.settlement_state().await,
            "reverted",
            "finalized with nothing claimed and no rejection in sight is a withdrawal"
        );

        // THE REJECTION ARRIVES LATE, in its own block.
        f.harvest(
            1,
            0,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11],
        )
        .await;
        f.interpret_offset(1).await;

        assert_eq!(
            f.settlement_state().await,
            "rejected",
            "our mediator refused it, and the record must say so however late the event lands"
        );
        let (rejected_at, _) = f.settlement_times().await;
        assert!(rejected_at.is_some(), "and gains the time it was refused");
    }

    /// P32, F-C2 — CAUGHT UP IS `from > harvested_to`, NEVER THE COUNT.
    #[test]
    fn an_empty_window_with_more_ahead_is_not_caught_up() {
        // The interpreter at 100, the watcher at 1000: a window, whatever it holds.
        assert_eq!(
            window(101, 1000, 250),
            Window::Range { from: 101, to: 350 },
            "Sitting Four's overnight gap: 250 empty blocks is a window, not the end"
        );
        // The watcher only 50 ahead: the window is what is there.
        assert_eq!(window(101, 150, 250), Window::Range { from: 101, to: 150 });
        // At the watcher: caught up.
        assert_eq!(window(1001, 1000, 250), Window::CaughtUp);
        assert_eq!(
            window(1000, 1000, 250),
            Window::Range {
                from: 1000,
                to: 1000
            }
        );
        let r = InterpretReport {
            from: 1001,
            to: 1000,
            caught_up: true,
            ..Default::default()
        };
        assert_eq!(
            r.caught_up_line(),
            "caught up : cursor at block 1000, nothing further harvested"
        );
    }

    /// P36 — the pass line names the settlements it touched.
    #[test]
    fn the_pass_line_names_the_settlements_it_touched() {
        let a: Uuid = "00000000-0000-4000-8000-00000000000a".parse().unwrap();
        let r = InterpretReport {
            from: 1,
            to: 5,
            events: 3,
            applied: 2,
            deferred: 1,
            uninterpreted: 0,
            caught_up: false,
            touched: vec![a],
            zero_row_notes: Vec::new(),
            raised: 0,
            nothing_to_write: 0,
            early: 0,
            holdings_written: 0,
            holdings_refused: 0,
        };
        assert_eq!(
            r.pass_line(),
            "blocks 1..5 — 3 events: 2 applied, 0 raised, 0 early, 1 deferred, 0 recorded only, \
             0 nothing to write, 0 matched nothing — settlements: \
             00000000-0000-4000-8000-00000000000a"
        );
        assert!(InterpretReport::default()
            .pass_line()
            .ends_with("settlements: none"));
    }

    /// 3(e) — EVERY SETTLEMENT-BEARING JOB NAMES ITS ACT: the evidence step
    /// it records and the harvested event(s) that carry it. The pairs that
    /// diverge most (rule 20): the two sides of `affirm` and `revert` are two
    /// acts, and the mediator's act has two words on chain — the refusal is
    /// one of them. Jobs with no settlement act are not candidates.
    #[test]
    fn a_done_job_names_the_act_the_harvest_must_carry() {
        let s = "00000000-0000-4000-8000-00000000000a";
        let act = |kind: &str, domain_ref: &str| {
            act_of(kind, domain_ref).map(|a| (a.word, a.step, a.events))
        };
        assert_eq!(
            act("affirm", &format!("{s}:sender")),
            Some((
                "affirm :sender",
                "sender_affirmation",
                &["ConfidentialAssets.SenderAffirmed"][..]
            ))
        );
        assert_eq!(
            act("affirm", &format!("{s}:receiver")),
            Some((
                "affirm :receiver",
                "receiver_affirmation",
                &["ConfidentialAssets.ReceiverAffirmed"][..]
            ))
        );
        assert_eq!(
            act("mediate", s),
            Some((
                "mediate",
                "mediator_affirmation",
                &[
                    "ConfidentialAssets.MediatorAffirmed",
                    "ConfidentialAssets.MediatorRejected"
                ][..]
            ))
        );
        assert_eq!(
            act("claim", s).map(|a| a.2),
            Some(&["ConfidentialAssets.ReceiverClaimed"][..])
        );
        assert_eq!(
            act("counter_update", s).map(|a| a.1),
            Some("sender_update_counter")
        );
        assert_eq!(
            act("settle", s).map(|a| a.2),
            Some(&["ConfidentialAssets.SettlementCreated"][..])
        );
        assert_eq!(
            act("revert", &format!("{s}:receiver")).map(|a| a.1),
            Some("receiver_revert_affirmation")
        );
        for kind in [
            "ingest",
            "tokenize",
            "provision_investor_account",
            "unheard_of",
        ] {
            assert_eq!(act(kind, s), None, "{kind} performs no settlement act");
        }
        // An affirm or revert with no side is not an act either: the side IS the act.
        assert_eq!(act("affirm", s), None);
    }

    /// P37 — decimal, hex, and the base64 tail Studio shows: `…CAI=` is 02,
    /// `…CAM=` is 03 (the founder's own reading of the harvest).
    #[test]
    fn the_status_line_renders_the_byte_three_ways() {
        let mut payload = vec![70u8, 16];
        payload.extend_from_slice(&[0u8; 31]);
        payload.push(0x08); // the reference's last byte, as Sitting Four's was
        payload.push(0x02);
        assert_eq!(status_line(&payload), "status : 02 (0x02, base64 …CAI=)");
        *payload.last_mut().unwrap() = 0x03;
        assert_eq!(status_line(&payload), "status : 03 (0x03, base64 …CAM=)");
        // The tail is the encoding of the final group, whatever its alignment.
        assert_eq!(base64_chunk(&[0x03]), "Aw==");
        assert_eq!(base64_chunk(&[0x08, 0x03]), "CAM=");
        assert_eq!(base64_chunk(&[0x01, 0x08, 0x03]), "AQgD");
    }

    /// 5(d), Sitting Five's register — ONE RENDERING. The harness printed the
    /// status byte alone (`…AQ==`) where the interpreter printed the payload's
    /// tail (`…4AE=`): the same byte, two strings, and only the interpreter's
    /// matched what Studio shows. `status_line` was already the one function;
    /// the harness fed it a one-byte slice because its SQL threw the tail away.
    /// The property the fix rests on, at every alignment: the payload's FINAL
    /// base64 group renders exactly as the whole payload does — so a reader
    /// that keeps that group, and nothing more, prints the same line.
    #[test]
    fn the_final_group_renders_as_the_whole_payload_does() {
        for len in 33..=38 {
            let mut payload = vec![70u8, 16];
            payload.extend((2..len).map(|i| (i * 7 % 251) as u8));
            *payload.last_mut().unwrap() = 0x03;
            assert_eq!(payload.len(), len);
            let whole = status_line(&payload);
            assert_eq!(
                status_line(final_group(&payload)),
                whole,
                "at length {len} the final group must render as the whole does"
            );
            // The byte alone renders a tail Studio never shows — EXCEPT when
            // the final group IS that one byte (a length one past a multiple of
            // three), where the two coincide legitimately; that is why the
            // harness's byte-alone read passed the eye for some payloads and
            // not others.
            if final_group(&payload).len() > 1 {
                assert_ne!(
                    status_line(&[0x03]),
                    whole,
                    "at length {len} the byte alone invents a tail Studio never shows"
                );
            } else {
                assert_eq!(
                    status_line(&[0x03]),
                    whole,
                    "at length {len} the group is the byte"
                );
            }
        }
        // The pallet's own shape: [70, 16] + a 32-byte ref ending in 0x00 + the byte.
        let mut payload = vec![70u8, 16];
        payload.extend_from_slice(&[0u8; 32]);
        payload.push(0x01);
        assert_eq!(final_group(&payload), &[0x00, 0x01]);
        assert_eq!(status_line(&payload), "status : 01 (0x01, base64 …AAE=)");
    }

    /// F-D2 — THE BUCKETS SUM TO THE EVENTS, for the three histories the drive
    /// printed: the sender's affirm raised at SettlementCreated; the claim and
    /// counter update raised at 01 beside an applied leg event; a 03 after the
    /// history already settled. And a report that lost an event does not sum.
    #[test]
    fn the_pass_lines_buckets_sum_to_its_events() {
        let base = InterpretReport {
            from: 1,
            to: 1,
            ..Default::default()
        };
        let created_ours = InterpretReport {
            events: 1,
            raised: 1,
            ..base.clone()
        };
        assert!(created_ours.accounted());
        assert!(created_ours
            .pass_line()
            .contains("1 events: 0 applied, 1 raised"));

        let executed = InterpretReport {
            events: 2,
            applied: 1,
            raised: 1,
            ..base.clone()
        };
        assert!(executed.accounted());

        let finalized_after_settled = InterpretReport {
            events: 1,
            nothing_to_write: 1,
            early: 0,
            ..base.clone()
        };
        assert!(finalized_after_settled.accounted());
        assert!(finalized_after_settled
            .pass_line()
            .contains("1 nothing to write, 0 matched nothing"));

        let lost_one = InterpretReport {
            events: 2,
            applied: 1,
            ..base
        };
        assert!(!lost_one.accounted(), "an event in no bucket must not sum");
    }

    /// F-D3 — FINALIZED AFTER SETTLED WRITES NOTHING, and P36's alarm stays
    /// silent: the settlement was settled by its last claim; `03` is the chain's
    /// housekeeping and the interpreter has nothing to write.
    #[tokio::test]
    async fn finalized_after_settled_writes_nothing_and_raises_no_alarm() {
        let Some(f) = fixture(10, 250).await else {
            return;
        };
        sqlx::query(
            "update chain_settlements set domain_state = 'settled', settled_at = now(),
                    claimed_at = now() where id = $1",
        )
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("settled by its claim");
        sqlx::query(
            "update chain_settlement_legs set claimed_at = now(), receiver_status = 'finalized'
              where settlement_id = $1",
        )
        .bind(f.settlement)
        .execute(&f.owner)
        .await
        .expect("the leg claimed");
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;

        let report = interpret_block(&f.db, None, f.block)
            .await
            .expect("interprets");
        assert!(
            report.zero_row_notes.is_empty(),
            "no alarm: {:?}",
            report.zero_row_notes
        );
        assert_eq!((report.applied, report.nothing_to_write), (0, 1));
        assert!(report.accounted());
        assert_eq!(
            f.settlement_state().await,
            "settled",
            "and settled it stays"
        );
    }

    /// F-D2 — EXECUTED ON A SETTLEMENT OF OURS IS A RAISE: the claim and the
    /// counter update are raised, no row is written, the event is counted as
    /// raised (not as nothing), and the settlement is among those touched.
    #[tokio::test]
    async fn executed_on_ours_counts_as_a_raise_and_touches_the_settlement() {
        let Some(f) = fixture(32, 250).await else {
            return;
        };
        f.make_platform_origin().await;
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 1),
        )
        .await;
        let report = interpret_block(&f.db, None, f.block)
            .await
            .expect("interprets");
        assert_eq!(
            (report.raised, report.applied, report.nothing_to_write),
            (1, 0, 0)
        );
        assert_eq!(
            report.touched,
            vec![f.settlement],
            "a raise touches its settlement"
        );
        assert!(report.accounted());
        let kinds: Vec<String> = sqlx::query_scalar(
            "select kind from chain_jobs where settlement_id = $1 order by kind",
        )
        .bind(f.settlement)
        .fetch_all(&f.owner)
        .await
        .expect("the raised jobs");
        assert_eq!(
            kinds,
            vec!["claim".to_string(), "counter_update".to_string()]
        );
    }

    /// P36 — A ZERO-ROW APPLY IS NAMED, with the event that produced it.
    ///
    /// A rejection status arrives for a settlement that is ALREADY rejected: the
    /// guarded UPDATE (`domain_state = 'pending'`) matches nothing. Before P36
    /// that folded into `applied` as a silent zero; now the pass says so, and
    /// the settlement is NOT among those touched.
    #[tokio::test]
    async fn a_zero_row_apply_is_named() {
        let Some(f) = fixture(7, 250).await else {
            return;
        };
        sqlx::query("update chain_settlements set domain_state = 'rejected' where id = $1")
            .bind(f.settlement)
            .execute(&f.owner)
            .await
            .expect("already rejected");
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 2),
        )
        .await;
        let report = interpret_block(&f.db, None, f.block)
            .await
            .expect("interprets");
        assert_eq!(
            report.zero_row_notes,
            vec![format!(
                "applied 0 rows for ConfidentialAssets.SettlementStatusUpdated at {}:0 — nothing matched",
                f.block
            )]
        );
        assert!(
            report.touched.is_empty(),
            "nothing was changed, so nothing was touched"
        );
        assert_eq!(report.applied, 0);

        // And the contrast: the same event on a PENDING settlement touches it.
        let Some(g) = fixture(8, 250).await else {
            return;
        };
        g.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&g.settlement_ref, 2),
        )
        .await;
        let report = interpret_block(&g.db, None, g.block)
            .await
            .expect("interprets");
        assert!(
            report.zero_row_notes.is_empty(),
            "{:?}",
            report.zero_row_notes
        );
        assert_eq!(report.touched, vec![g.settlement]);
        assert_eq!(report.applied, 1);
    }

    /// P33 — TIMESTAMPS COME FROM THE BLOCK, and a row without one says so.
    ///
    /// Two fixtures, the same rejection. The first block brought its own clock
    /// and `rejected_at` IS that clock — a 2020 date no wall clock could have
    /// produced today. The second is a row from before 0052 with no block time,
    /// and `rejected_at` is the wall clock, within the last few minutes.
    #[tokio::test]
    async fn timestamps_come_from_the_block() {
        let Some(f) = fixture(29, 250).await else {
            return;
        };
        f.harvest_at(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 2),
            Some("2020-01-02T03:04:05Z"),
        )
        .await;
        f.interpret().await;
        assert_eq!(f.settlement_state().await, "rejected");
        let from_block: bool = sqlx::query_scalar(
            "select rejected_at = '2020-01-02T03:04:05Z'::timestamptz
               from chain_settlements where id = $1",
        )
        .bind(f.settlement)
        .fetch_one(&f.owner)
        .await
        .expect("the stamp");
        assert!(
            from_block,
            "rejected_at must be the BLOCK's time, not the wall's"
        );

        let Some(g) = fixture(30, 250).await else {
            return;
        };
        g.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&g.settlement_ref, 2),
        )
        .await;
        g.interpret().await;
        let from_wall: bool = sqlx::query_scalar(
            "select rejected_at > now() - interval '5 minutes' and rejected_at <= now()
               from chain_settlements where id = $1",
        )
        .bind(g.settlement)
        .fetch_one(&g.owner)
        .await
        .expect("the stamp");
        assert!(
            from_wall,
            "with no block time the stamp falls back to now()"
        );
    }

    /// The two shapes of the clock line — the fallback is never silent.
    #[test]
    fn the_clock_line_names_its_source() {
        let t = chrono::DateTime::parse_from_rfc3339("2026-09-08T21:04:30Z")
            .unwrap()
            .with_timezone(&chrono::Utc);
        assert_eq!(
            clock_line(25_761_283, Some(t)),
            "clock : block 25761283 (2026-09-08T21:04:30Z)"
        );
        assert_eq!(
            clock_line(1, None),
            "clock : wall (no block time on this row)"
        );
    }

    /// P34 — THE INGEST JOB THE INTERPRETER RAISES NAMES ITS SETTLEMENT.
    ///
    /// Every other raise (`raise_custody_job`) wrote `settlement_id`; the ingest
    /// raise wrote only the `domain_ref`, so a reader with a settlement_id door
    /// found every job but this one. Here the interpreter is handed nothing but
    /// the harvest — a SettlementCreated a stranger raised in our asset, whose
    /// leg our seat can open — and what it raises is read back by the column.
    #[tokio::test]
    async fn the_ingest_raise_names_its_settlement() {
        use crate::keys::{EnvMasterSeed, MasterKeySource as _};
        use codec::{Decode as _, Encode as _};
        const MASTER: &str = "4444444444444444444444444444444444444444444444444444444444444444";
        let Some(f) = fixture(31, 250).await else {
            return;
        };
        let on_chain: u32 = 6031;
        let block = f.block + 1;

        // OUR SEAT on the fixture's asset, recorded as `read_asset_back` would.
        let master = EnvMasterSeed::new(MASTER.into());
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let (seat_acct_bytes, seat_enc_bytes) = seat.public_key_bytes().expect("public halves");
        let tenant: Uuid = sqlx::query_scalar("select tenant_id from chain_assets where id = $1")
            .bind(f.chain_asset)
            .fetch_one(&f.owner)
            .await
            .expect("the asset's tenant");
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1,$2,0,$3,$4,true,true,now())",
        )
        .bind(tenant)
        .bind(f.chain_asset)
        .bind(&seat_acct_bytes)
        .bind(&seat_enc_bytes)
        .execute(&f.owner)
        .await
        .expect("seat row");
        let seat_acct = polymesh_dart::AccountPublicKey::decode(&mut &seat_acct_bytes[..]).unwrap();
        let seat_enc =
            polymesh_dart::EncryptionPublicKey::decode(&mut &seat_enc_bytes[..]).unwrap();

        // A STRANGER'S LEG in our asset, encrypted to our seat as mediator.
        let strange = EnvMasterSeed::new(
            "3333333333333333333333333333333333333333333333333333333333333333".into(),
        );
        let party = |label: crate::keys::DerivationLabel| {
            let keys = strange.confidential(&label).expect("a stranger's keys");
            let (_, enc) = keys.public_key_bytes().expect("public halves");
            polymesh_dart::EncryptionPublicKey::decode(&mut &enc[..]).unwrap()
        };
        let from_enc = party(crate::keys::DerivationLabel::issuer("p34-from"));
        let to_enc = party(crate::keys::DerivationLabel::investor("p34-to"));
        let asset_state = polymesh_dart::AssetState::new::<polymesh_dart::PolymeshLimits>(
            on_chain,
            &[(seat_acct, seat_enc)],
            &[seat_enc],
        )
        .expect("asset");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = polymesh_dart::Leg::new(from_enc, to_enc, on_chain, 250)
            .expect("leg")
            .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");

        // THE HARVEST, and nothing else: no settlement row, no job.
        let mut settlement_ref = vec![0u8; 32];
        settlement_ref[0] = 0xc0;
        settlement_ref[1] = 31;
        settlement_ref[2] = 0xa1;
        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&settlement_ref);
        payload.push(0); // memo: empty
        payload.extend_from_slice(&9999u32.encode()); // asset_root_block
        payload.push(1 << 2); // legs: compact length 1
        payload.extend_from_slice(&encrypted.encode());
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, payload)
             values ($1, 0, 'ConfidentialAssets.SettlementCreated', $2, $3)",
        )
        .bind(block)
        .bind(&settlement_ref)
        .bind(&payload)
        .execute(&f.owner)
        .await
        .expect("harvested SettlementCreated");

        let catalogue = crate::watcher::seat_catalogue(&f.db)
            .await
            .expect("the seat catalogue");
        interpret_block(&f.db, Some((&seat.inner().enc, &catalogue)), block)
            .await
            .expect("the block interprets");

        let settlement: Uuid = sqlx::query_scalar(
            "select id from chain_settlements where settlement_ref = $1 and origin = 'external'",
        )
        .bind(&settlement_ref)
        .fetch_one(&f.owner)
        .await
        .expect("the interpreter ingested the settlement's row");
        let named: Option<Uuid> = sqlx::query_scalar(
            "select settlement_id from chain_jobs where kind = 'ingest' and domain_ref = $1",
        )
        .bind(settlement.to_string())
        .fetch_one(&f.owner)
        .await
        .expect("the interpreter raised the ingest job");
        assert_eq!(
            named,
            Some(settlement),
            "the ingest job must name its settlement in the column, not only in the domain_ref"
        );
    }

    /// RULING 37 — HISTORY 2: Rejected (02) + MediatorRejected, AFFIRMED.
    ///
    /// Measured at the gate, block 25707200: rejecting an AFFIRMED settlement
    /// emits `SettlementStatusUpdated 02` (Rejected) then `MediatorRejected`.
    /// A different status byte from history 1, for the same act, because the
    /// chain distinguishes what it had to undo.
    ///
    /// Here a leg of OURS is affirmed, so the rejection raises exactly one
    /// revert — the obligation C40 names, and the one ruling 40(c) makes
    /// conditional rather than automatic.
    /// F-S5C-1 — A LEG WRITE THAT PRECEDES ITS LEG IS EARLY, AND THE INGEST
    /// REPLAYS IT (PR 10, G2, item 4). Sitting Five measured it on stranger B:
    /// the harvest carried `MediatorRejected` at 25833460:3, the interpreter's
    /// leg write ran before the ingest had written the leg row — `applied 0
    /// rows … nothing matched` — and the ingest then wrote leg 0 with default
    /// statuses. The record read `pending` where the chain said `rejected`.
    ///
    /// The fixed history, ON THE REFUSAL'S REAL BYTES: block 25833460's events
    /// as the chain produced them (the fixture, at its canonical hash), applied
    /// to a settlement created for the SAME reference. The creation itself is
    /// built for the test seat, because stranger B's real leg is encrypted for
    /// the platform seat and no test seed holds it; the refusal and the status
    /// are the chain's own bytes, and they are the half F-S5C-1 is about.
    ///
    /// raise → refuse-first → ingest: the created block classifies the
    /// settlement as ours-by-seat and raises the ingest; the refusal's block
    /// finds no leg and the write is EARLY — a bucket, not a zero-row note —
    /// and the pass still sums; the ingest writes the legs and REPLAYS the
    /// reference's harvested leg events through the one transition table, so
    /// leg 0 reads `rejected`. The mutation is today's order: the ingest not
    /// replaying, and the leg reading `pending`.
    #[tokio::test]
    async fn a_leg_write_that_precedes_its_leg_is_early_and_the_ingest_replays_it() {
        use crate::keys::{EnvMasterSeed, MasterKeySource as _};
        use codec::{Decode as _, Encode as _};
        const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        const TENANT: &str = "e54e0000-0001-4000-8000-000000000001";
        const ENTITY: &str = "e54e0000-0001-4000-8000-000000000002";
        const ASSET: &str = "e54e0000-0001-4000-8000-000000000003";
        const ON_CHAIN: u32 = 8394;

        let Some((chain_url, owner_url)) = urls() else {
            return;
        };
        crate::warm_dart_parameters();
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = crate::db::ChainDb::connect(&chain_url)
            .await
            .expect("chain pool");
        for (t, col) in [
            ("chain_jobs", "tenant_id"),
            ("chain_settlement_legs", "tenant_id"),
            ("chain_settlements", "tenant_id"),
            ("chain_asset_seats", "tenant_id"),
            ("chain_assets", "tenant_id"),
            ("assets", "tenant_id"),
            ("legal_entities", "tenant_id"),
            ("tenants", "id"),
        ] {
            sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
                .bind(TENANT)
                .execute(&owner)
                .await
                .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
        }
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Early Co','early-3e')")
            .bind(TENANT)
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Early Ltd','company','GB','EARLY4')",
        )
        .bind(ENTITY)
        .bind(TENANT)
        .execute(&owner)
        .await
        .expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Early Ordinaries','equity_share',1000)",
        )
        .bind(ASSET)
        .bind(TENANT)
        .bind(ENTITY)
        .execute(&owner)
        .await
        .expect("asset");
        let chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,'ZZEARLY004',1000,'complete',$3) returning id",
        )
        .bind(TENANT)
        .bind(ASSET)
        .bind(i64::from(ON_CHAIN))
        .fetch_one(&owner)
        .await
        .expect("chain asset");

        // THE SEAT, from the test seed, catalogued at index 0 for the asset.
        let master = EnvMasterSeed::new(MASTER.into());
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let (seat_acct_bytes, seat_enc_bytes) = seat.public_key_bytes().expect("public halves");
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1::uuid,$2,0,$3,$4,true,true,now())",
        )
        .bind(TENANT)
        .bind(chain_asset)
        .bind(&seat_acct_bytes)
        .bind(&seat_enc_bytes)
        .execute(&owner)
        .await
        .expect("seat row");
        let seat_acct = polymesh_dart::AccountPublicKey::decode(&mut &seat_acct_bytes[..]).unwrap();
        let seat_enc =
            polymesh_dart::EncryptionPublicKey::decode(&mut &seat_enc_bytes[..]).unwrap();

        // THE REFUSAL'S REAL BYTES — block 25833460 at its canonical hash.
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
        let bytes = std::fs::read(dir.join("events-25833460.scale")).expect("the fixture");
        let records: Vec<polymesh_api_client::EventRecord<crate::watcher::RuntimeEvent>> =
            codec::Decode::decode(&mut &bytes[..]).expect("the block decodes");
        let refused = crate::watcher::harvest_block(25_833_460, &records).expect("harvested");
        assert_eq!(refused.len(), 2, "the status and the refusal");
        let reference: Vec<u8> = refused[0].settlement_ref.to_vec();

        // THE CREATION, for the same reference, encrypted for the test seat: a
        // stranger's sender and receiver, neither in our custody.
        let strange = EnvMasterSeed::new(
            "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210".into(),
        );
        let party = |label: crate::keys::DerivationLabel| {
            let keys = strange.confidential(&label).expect("a stranger's keys");
            let (_, enc) = keys.public_key_bytes().expect("public halves");
            polymesh_dart::EncryptionPublicKey::decode(&mut &enc[..]).unwrap()
        };
        let from_enc = party(crate::keys::DerivationLabel::issuer("early-from"));
        let to_enc = party(crate::keys::DerivationLabel::investor("early-to"));
        let asset_state = polymesh_dart::AssetState::new::<polymesh_dart::PolymeshLimits>(
            ON_CHAIN,
            &[(seat_acct, seat_enc)],
            &[seat_enc],
        )
        .expect("asset");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = polymesh_dart::Leg::new(from_enc, to_enc, ON_CHAIN, 250)
            .expect("leg")
            .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");
        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&reference);
        payload.push(0); // memo: empty
        payload.extend_from_slice(&9999u32.encode()); // asset_root_block
        payload.push(1 << 2); // legs: compact length 1
        payload.extend_from_slice(&encrypted.encode());

        // A LANE OF THIS TEST'S OWN, above every fixture's (rule 27). The
        // reference is stranger B's real one and is constant across runs;
        // `chain_events` is append-only, so a prior run's rows under it stay
        // and are replayed again — the same events, assigned again, which is
        // what idempotent means. Every assertion below is on this run's rows.
        let base: i64 = sqlx::query_scalar(
            "select coalesce(max(block_number),0) + 1000 + 46 * 300 from chain_events",
        )
        .fetch_one(&owner)
        .await
        .expect("a free block");
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, payload)
             values ($1, 0, 'ConfidentialAssets.SettlementCreated', $2, $3)",
        )
        .bind(base)
        .bind(&reference)
        .bind(&payload)
        .execute(&owner)
        .await
        .expect("harvested SettlementCreated");
        for r in &refused {
            sqlx::query(
                "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
                 values ($1, $2, $3, $4, $5, $6)",
            )
            .bind(base + 1)
            .bind(r.event_index)
            .bind(&r.kind)
            .bind(&reference)
            .bind(r.leg_id)
            .bind(&r.payload)
            .execute(&owner)
            .await
            .expect("harvested the refusal's block");
        }

        // RAISE: the created block classifies the settlement as ours-by-seat,
        // writes its row and raises the ingest.
        let catalogue = crate::watcher::seat_catalogue(&db)
            .await
            .expect("the seat catalogue");
        interpret_block(&db, Some((&seat.inner().enc, &catalogue)), base)
            .await
            .expect("the created block interprets");
        let settlement: Uuid = sqlx::query_scalar(
            "select id from chain_settlements where settlement_ref = $1 and tenant_id = $2::uuid",
        )
        .bind(&reference)
        .bind(TENANT)
        .fetch_one(&owner)
        .await
        .expect("the settlement's row");
        let job: Uuid = sqlx::query_scalar(
            "select id from chain_jobs where kind = 'ingest' and settlement_id = $1",
        )
        .bind(settlement)
        .fetch_one(&owner)
        .await
        .expect("the ingest job");

        // REFUSE-FIRST: the status and the rejection land before any leg row
        // exists. The leg write is EARLY — counted, named, and the pass sums.
        let report = interpret_block(&db, None, base + 1)
            .await
            .expect("the refusal's block interprets");
        assert_eq!(report.events, 2);
        assert_eq!(
            report.early, 1,
            "the leg write preceded its leg: {report:?}"
        );
        assert!(
            report.zero_row_notes.is_empty(),
            "an early write is not a zero-row note: {:?}",
            report.zero_row_notes
        );
        assert!(report.accounted(), "the buckets still sum: {report:?}");
        assert!(
            report.pass_line().contains("1 early"),
            "{}",
            report.pass_line()
        );
        let legs_before: i64 = sqlx::query_scalar(
            "select count(*) from chain_settlement_legs where settlement_id = $1",
        )
        .bind(settlement)
        .fetch_one(&owner)
        .await
        .unwrap();
        assert_eq!(legs_before, 0, "no leg row yet — the ingest has not run");
        assert!(
            early_not_yet_replayed(&db)
                .await
                .expect("the epilogue's count")
                >= 1,
            "the epilogue counts the early write while its legs are unwritten"
        );

        // INGEST: the legs are written (cleared — the chain finalized it), and
        // the reference's harvested leg events are REPLAYED through the same
        // transition table. Leg 0 reads what the chain said.
        struct ChainSaysNo;
        impl crate::chain::PartyIndex for ChainSaysNo {
            async fn account_for(
                &mut self,
                _key: &polymesh_dart::EncryptionPublicKey,
            ) -> Result<crate::chain::PartyLookup> {
                Ok(crate::chain::PartyLookup::Absent)
            }
        }
        let config = crate::config::Config {
            network: crate::config::Network::PolymeshLocal,
            node_ws: "ws://127.0.0.1:1".into(),
            allow_single_master_seed: true,
            fail_lookup: None,
            database_url: "postgres://unused-by-this-test".into(),
        };
        crate::chain::claim_and_run_with(
            &db,
            &config,
            &master,
            b"salt-early",
            Some(job),
            &mut ChainSaysNo,
            &crate::prover_state::ChainRegistry::new("ws://127.0.0.1:1"),
        )
        .await
        .expect("the drain itself succeeds");

        let (state, disposition): (String, Option<String>) = sqlx::query_as(
            "select j.state, s.ingest_disposition from chain_jobs j
               join chain_settlements s on s.id = j.settlement_id where j.id = $1",
        )
        .bind(job)
        .fetch_one(&owner)
        .await
        .unwrap();
        assert_eq!(state, "done");
        assert_eq!(
            disposition.as_deref(),
            Some("cleared"),
            "the chain had finalized it"
        );
        let legs: Vec<(i16, String, String, String)> = sqlx::query_as(
            "select leg_id, sender_status, receiver_status, mediator_status
               from chain_settlement_legs where settlement_id = $1 order by leg_id",
        )
        .bind(settlement)
        .fetch_all(&owner)
        .await
        .unwrap();
        assert_eq!(
            legs,
            vec![(0, "pending".into(), "pending".into(), "rejected".into())],
            "leg 0 reads pending / pending / rejected — the harvest's word, replayed"
        );
        let still_early: i64 = sqlx::query_scalar(
            "select count(*) from chain_events e
              where e.settlement_ref = $1 and e.leg_id is not null
                and not exists (select 1 from chain_settlement_legs l
                                 join chain_settlements s on s.id = l.settlement_id
                                where s.settlement_ref = e.settlement_ref)",
        )
        .bind(&reference)
        .fetch_one(&owner)
        .await
        .unwrap();
        assert_eq!(
            still_early, 0,
            "nothing of this reference is early any more"
        );
    }

    #[tokio::test]
    async fn an_affirmed_rejection_raises_exactly_one_revert() {
        let Some(f) = fixture(12, 250).await else {
            return;
        };
        f.our_sender_affirms().await;
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 2),
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11],
        )
        .await;

        f.interpret().await;
        assert_eq!(f.settlement_state().await, "rejected");
        // AT `:sender`, AND EXACTLY ONE — ruling 47. Sitting Four's measured
        // history affirms the SENDER only, so the obligation is the sender's
        // alone and the receiver must get none. Asserting the domain_ref rather
        // than "any revert" is what makes that visible: before ruling 47 this
        // read a bare uuid, and a bare uuid cannot say which side is owed.
        let raised: Vec<(String, String)> = sqlx::query_as(
            "select domain_ref, state from chain_jobs where kind = 'revert'
               and domain_ref like $1::text || ':%' order by domain_ref",
        )
        .bind(f.settlement.to_string())
        .fetch_all(&f.owner)
        .await
        .expect("read the raised jobs");
        assert_eq!(
            raised,
            vec![(format!("{}:sender", f.settlement), "queued".to_string())],
            "a SENDER leg of ours is affirmed, so the obligation is the sender's and only that"
        );

        f.interpret().await;
        let again: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs where kind = 'revert'
               and domain_ref like $1::text || ':%'",
        )
        .bind(f.settlement.to_string())
        .fetch_one(&f.owner)
        .await
        .expect("count");
        assert_eq!(again, 1, "one obligation, however many passes");
    }

    /// RULING 40 — HISTORY 3: the sender reverts, and NO status event follows.
    ///
    /// Measured at the gate, block 25709382: `SenderAffirmationReverted` alone.
    /// Nothing else in the interpreter wrote 'reverted' for this history, so a
    /// refused settlement stayed 'rejected' for ever — and the investor's word
    /// stayed "Not completed" where C52 says "Returned".
    ///
    /// KEYED ON `reverted_at`, NOT THE LEG'S STATUS. The revert puts the leg
    /// back to 'pending' — withdrawn, not refused — so only the timestamp can
    /// answer "was this reverted". Reading the status would find 'pending' and
    /// conclude nothing had happened, which is the trap this asserts against.
    #[tokio::test]
    async fn a_senders_revert_carries_the_settlement_to_reverted() {
        let Some(f) = fixture(13, 250).await else {
            return;
        };
        f.our_sender_affirms().await;
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 2),
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.MediatorRejected",
            Some(0),
            vec![70, 11],
        )
        .await;
        f.interpret().await;
        assert_eq!(
            f.settlement_state().await,
            "rejected",
            "the arc starts refused"
        );

        // THE REVERT, in its own block and carrying no status event.
        f.harvest(
            1,
            0,
            "ConfidentialAssets.SenderAffirmationReverted",
            Some(0),
            vec![70, 13],
        )
        .await;
        f.interpret_offset(1).await;

        assert_eq!(
            f.settlement_state().await,
            "reverted",
            "the sender's revert completes the arc — and no status event says so"
        );
        let (rejected_at, reverted_at) = f.settlement_times().await;
        assert!(rejected_at.is_some(), "the refusal keeps its time");
        assert!(reverted_at.is_some(), "and the withdrawal gains one");

        // THE LEG READS 'pending' AGAIN, which is exactly why the settlement
        // cannot be derived from leg status.
        let (sender, _, _, _) = f.leg_statuses().await;
        assert_eq!(
            sender, "pending",
            "withdrawn, not refused — and this is the value that would mislead"
        );

        f.interpret_offset(1).await;
        let (again_rejected, again_reverted) = f.settlement_times().await;
        assert_eq!(
            again_rejected, rejected_at,
            "re-interpretation moves nothing"
        );
        assert_eq!(again_reverted, reverted_at);
    }

    /// FINALIZED RESOLVES BY HISTORY, NOT BY THE EVENT.
    ///
    /// The chain says "done" the same way whether the tokens moved or came back.
    /// Which it was depends on whether a leg was claimed — the ordering the
    /// harvest's `(block, event_index)` exists to preserve. Both arms tested,
    /// because a rule that always answers `settled` passes the happy one.
    #[tokio::test]
    async fn finalized_after_a_claim_is_settled() {
        let Some(f) = fixture(4, 100).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;
        f.interpret().await;
        assert_eq!(f.settlement_state().await, "settled");
    }

    /// P20 — AND THE FINALIZED BRANCH THEN CHANGES NOTHING.
    ///
    /// `finalized_after_a_claim_is_settled` above asserts the END STATE, and an
    /// end state cannot tell "03 left the settlement alone" from "03 set it
    /// settled" — both produce `settled`. That is the rule-20 divergence
    /// problem: the two hypotheses agree on the observable.
    ///
    /// So this separates them in TIME. The claim settles it and stamps
    /// `settled_at` and `claimed_at`; 03 arrives in a later block and must move
    /// neither. If the Finalized branch were doing the settling, the stamps
    /// would be its, and re-running it would be the only thing that set them.
    #[tokio::test]
    async fn finalized_after_a_claim_changes_nothing() {
        let Some(f) = fixture(28, 100).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.ReceiverClaimed",
            Some(0),
            vec![70, 15],
        )
        .await;
        f.interpret().await;
        let (state, settled_at, claimed_at) = f.settling().await;
        assert_eq!(state, "settled", "the claim settles it, on its own");
        assert!(settled_at.is_some() && claimed_at.is_some());

        // AND THEN THE CHAIN'S HOUSEKEEPING, in its own block.
        f.harvest(
            1,
            0,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;
        f.interpret_offset(1).await;

        let after = (state.clone(), settled_at.clone(), claimed_at.clone());
        assert_eq!(
            f.settling().await,
            after,
            "03 is the counter update's housekeeping, not the delivery — it must move \
             neither the state nor either stamp"
        );

        // AND REPLAYING BOTH BLOCKS IS STILL A NO-OP.
        f.interpret().await;
        f.interpret_offset(1).await;
        assert_eq!(f.settling().await, after);
    }

    #[tokio::test]
    async fn finalized_without_a_claim_is_reverted() {
        let Some(f) = fixture(5, 100).await else {
            return;
        };
        f.harvest(
            0,
            0,
            "ConfidentialAssets.SenderAffirmationReverted",
            Some(0),
            vec![70, 13],
        )
        .await;
        f.harvest(
            0,
            1,
            "ConfidentialAssets.SettlementStatusUpdated",
            None,
            status_payload(&f.settlement_ref, 3),
        )
        .await;
        f.interpret().await;
        assert_eq!(
            f.settlement_state().await,
            "reverted",
            "nothing was claimed, so finalized means the tokens came back"
        );
        let (sender, _, _, _) = f.leg_statuses().await;
        assert_eq!(sender, "pending", "a revert withdraws the affirmation");
    }

    /// AN EVENT FOR A SETTLEMENT WE DO NOT HOLD IS DEFERRED, NEVER DROPPED.
    ///
    /// An external settlement's row arrives with the R2 arc. Until then its
    /// events sit in the harvest, and re-interpretation picks them up — which is
    /// the whole reason the harvest is kept verbatim rather than interpreted at
    /// scan time.
    #[tokio::test]
    async fn an_event_we_cannot_place_is_deferred() {
        let Some(f) = fixture(6, 100).await else {
            return;
        };
        // UNIQUE PER RUN. A constant reference accumulates across runs in an
        // append-only table nobody can clean, so the count below climbs every
        // time and the test fails on its own history rather than on the code.
        // Derived from this run's block, which `fixture` already made fresh.
        let mut orphan = vec![0xd0u8; 32];
        orphan[24..32].copy_from_slice(&f.block.to_be_bytes());
        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1, 0, 'ConfidentialAssets.SenderAffirmed', $2, 0, decode('4608','hex'))")
            .bind(f.block).bind(&orphan)
            .execute(&f.owner).await.expect("an orphan event");
        sqlx::query(
            "insert into chain_watcher_cursor (id,last_finalized_block) values ('watcher',$1)
             on conflict (id) do update set last_finalized_block =
               greatest(chain_watcher_cursor.last_finalized_block, excluded.last_finalized_block)",
        )
        .bind(f.block)
        .execute(&f.owner)
        .await
        .expect("cursor");

        let report = f.interpret().await;
        assert!(
            report.deferred >= 1,
            "the orphan must be deferred: {report:?}"
        );

        // AND IT IS STILL THERE. Deferred means held, not discarded.
        let still: i64 =
            sqlx::query_scalar("select count(*) from chain_events where settlement_ref = $1")
                .bind(&orphan)
                .fetch_one(&f.owner)
                .await
                .expect("count");
        assert_eq!(still, 1, "a deferred event stays in the harvest");
    }

    /// AN EXTERNAL SETTLEMENT IS INGESTED, AND ITS OBLIGATION RAISED WITH IT —
    /// ruling 29.
    ///
    /// A `SettlementCreated` we hold no row for, whose leg opens under our seat.
    /// The interpreter classifies it offline — `try_open_leg` needs only the
    /// harvested ciphertext and a derived key, so the gate stays network-free —
    /// writes the `origin='external'` row, and raises the `ingest` job IN THE SAME
    /// TRANSACTION. A row with no job sits legless forever; a job with no row
    /// fails every drain.
    #[tokio::test]
    async fn an_external_settlement_is_ingested_with_its_obligation() {
        let (Some((chain_url, owner_url)), ()) = (urls(), ()) else {
            return;
        };
        use codec::Encode as _;
        crate::warm_dart_parameters();
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = crate::db::ChainDb::connect(&chain_url)
            .await
            .expect("chain pool");

        // A tenant with a tokenized asset whose seat is our platform key.
        let n: u8 = 11;
        let f = |slot: u8| format!("5eed0000-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        for t in [
            "chain_jobs",
            "chain_settlement_legs",
            "chain_settlements",
            "chain_asset_seats",
            // BEFORE `legal_entities`, which it FKs to. Added with the custody
            // row the ruling-40 fixtures need — a sweep that tidies only what
            // yesterday's tests wrote is the sweep that breaks today's.
            "chain_issuer_accounts",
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
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Ingest Co',$2)")
            .bind(&tenant)
            .bind(format!("ingest-29-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Ingest Ltd','company','GB',$3)")
            .bind(f(2)).bind(&tenant).bind(format!("INGEST29{n:02}"))
            .execute(&owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Ingest','equity_share',900)",
        )
        .bind(f(3))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("asset");

        const ASSET: u32 = 7_129;
        let chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,900,'complete',$4) returning id")
            .bind(&tenant).bind(f(3)).bind(format!("ZZINGST{n:04}")).bind(i64::from(ASSET))
            .fetch_one(&owner).await.expect("chain asset");
        sqlx::query(
            "insert into chain_asset_seats
                 (tenant_id, chain_asset_id, seat_index, account_key, encryption_key,
                  is_mediator, is_auditor, observed_at)
             values ($1::uuid,$2,0,decode(repeat('7a',32),'hex'),decode(repeat('7a',32),'hex'),
                     true,true,now())",
        )
        .bind(&tenant)
        .bind(chain_asset)
        .execute(&owner)
        .await
        .expect("seat");

        // A STRANGER'S SETTLEMENT in our asset, encrypted to our seat.
        let master = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        use crate::keys::MasterKeySource as _;
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("seat");
        let from = master
            .confidential(&crate::keys::DerivationLabel::issuer("ingest-stranger"))
            .expect("stranger sender");
        let to = master
            .confidential(&crate::keys::DerivationLabel::investor("ingest-recipient"))
            .expect("stranger receiver");
        let p = seat.inner().public_keys();
        let asset_state = polymesh_dart::AssetState::new::<polymesh_dart::PolymeshLimits>(
            ASSET,
            &[(p.acct, p.enc)],
            &[p.enc],
        )
        .expect("asset state");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = polymesh_dart::Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            ASSET,
            450,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        let block: i64 =
            sqlx::query_scalar("select coalesce(max(block_number),0) + 7000 from chain_events")
                .fetch_one(&owner)
                .await
                .expect("a free block");
        let mut reference = [0u8; 32];
        reference[0] = 0x5e;
        reference[24..32].copy_from_slice(&block.to_be_bytes());

        let mut fields = reference.to_vec();
        fields.push(0);
        fields.extend_from_slice(&11u32.encode());
        fields.push(1 << 2);
        fields.extend_from_slice(&encrypted.encode());
        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&fields);

        sqlx::query(
            "insert into chain_events (block_number, event_index, kind, settlement_ref, leg_id, payload)
             values ($1, 0, 'ConfidentialAssets.SettlementCreated', $2, null, $3)")
            .bind(block).bind(reference.to_vec()).bind(payload)
            .execute(&owner).await.expect("harvest the settlement");

        let catalogue = crate::watcher::SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(10_000),
            supplies: [(ASSET, 1_000_000)].into(),
        };
        let report = interpret_block(&db, Some((&seat.inner().enc, &catalogue)), block)
            .await
            .expect("interpret with ingesting");
        assert_eq!(
            report.deferred, 0,
            "an ingested settlement is not deferred: {report:?}"
        );

        // THE ROW.
        let row: Option<(Uuid, String, String)> = sqlx::query_as(
            "select id, origin, domain_state from chain_settlements where settlement_ref = $1",
        )
        .bind(reference.to_vec())
        .fetch_optional(&owner)
        .await
        .expect("read the ingested row");
        let (settlement_id, origin, state) = row.expect("the settlement was ingested");
        assert_eq!(
            origin, "external",
            "a settlement we did not raise is external"
        );
        assert_eq!(state, "pending");

        // AND THE OBLIGATION, RAISED WITH IT.
        let jobs: Vec<(String, String)> =
            sqlx::query_as("select kind, state from chain_jobs where domain_ref = $1::text")
                .bind(settlement_id.to_string())
                .fetch_all(&owner)
                .await
                .expect("read jobs");
        assert_eq!(
            jobs,
            vec![("ingest".to_string(), "queued".to_string())],
            "the row and its obligation arrive together"
        );

        // RE-INTERPRETING RAISES NEITHER AGAIN.
        interpret_block(&db, Some((&seat.inner().enc, &catalogue)), block)
            .await
            .expect("re-interpret");
        let again: i64 =
            sqlx::query_scalar("select count(*) from chain_jobs where domain_ref = $1::text")
                .bind(settlement_id.to_string())
                .fetch_one(&owner)
                .await
                .expect("count");
        assert_eq!(again, 1, "one row, one obligation, however many passes");
    }
}

#[cfg(test)]
mod yield_line_tests {
    use super::*;

    /// CHAIN CHORE 4, ruling 9.3; addendum 1, A — THE YIELD'S WORDS: the block
    /// and index of the event that would have raised the mediator's job, the
    /// settlement, and the hand — a hold until its time, or a decision naming
    /// the verdict the person recorded.
    #[test]
    fn the_yield_line_names_the_event_the_settlement_and_the_hand() {
        let settlement: Uuid = "3ed1a7e0-0006-4000-8000-0000000000c0".parse().unwrap();
        let until = "2026-11-01T14:20:00Z"
            .parse::<chrono::DateTime<chrono::Utc>>()
            .unwrap();
        assert_eq!(
            yield_line(26_495_436, 3, settlement, &Hand::Hold { until }),
            format!(
                "  mediation yields at 26495436:3 — a person's hand on settlement {settlement} \
                 (hold until 2026-11-01T14:20:00Z)"
            )
        );
        let verdict: Uuid = "3ed1a7e0-0008-4000-8000-0000000000d1".parse().unwrap();
        assert_eq!(
            yield_line(26_495_440, 1, settlement, &Hand::Decision { verdict }),
            format!(
                "  mediation yields at 26495440:1 — a person's hand on settlement {settlement} \
                 (decision {verdict})"
            )
        );
    }
}
