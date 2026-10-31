//! THE ROWS THE WATCHER WRITES — SPEC-0004 C10, C14, C23, C43.
//!
//! Everything chain-derived is written here and by nothing else. The app holds
//! `SELECT` on these tables and `INSERT` on `chain_jobs` alone, so "the watcher
//! is the only writer of chain-derived rows" (C23) is a grant rather than a
//! convention — and this module is the writer that grant permits.
//!
//! # The row exists before the first extrinsic
//!
//! C10: *"the `chain_assets` row and its generated code exist before the first
//! extrinsic, so resumption reuses both"*. That ordering is what makes a burst
//! resumable rather than restartable — the stable id is the generator's input,
//! so the code cannot be regenerated unless the row was there first.
//!
//! So `begin` creates the row in `pending` and mints the code; the burst then
//! moves it through `registering → creating → minting → complete`. A crash
//! anywhere leaves a row that says where it got to.

use anyhow::{Context, Result};
use sqlx::Row;
use uuid::Uuid;

use crate::burst::BurstState;
use crate::db::ChainDb;

/// What a resumed burst needs to know.
#[derive(Debug, Clone)]
pub struct ChainAsset {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub id: Uuid,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub code: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub supply: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub on_chain_asset_id: Option<i64>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub burst_state: String,
}

/// Creates the `chain_assets` row, or returns the one already there (C10, C11).
///
/// IDEMPOTENT ON THE DOMAIN ASSET, which is C11 enforced by
/// `unique(chain_assets.asset_id)` rather than by convention. A second burst for
/// one domain asset finds the first row and resumes it; it does not mint a
/// second code, and it cannot create a second asset.
///
/// The code is generated from the row's OWN id, which means the insert and the
/// code cannot be separated: there is no window in which a row exists without a
/// code, and no way to regenerate a different one later.
pub async fn begin(
    db: &ChainDb,
    tenant_id: Uuid,
    asset_id: Uuid,
    supply: i64,
    salt: &[u8],
) -> Result<ChainAsset> {
    db.with_tenant(tenant_id, move |tx| {
        let salt = salt.to_vec();
        Box::pin(async move {
            if let Some(row) = sqlx::query(
                "select id, code, supply, on_chain_asset_id, burst_state
                   from chain_assets where asset_id = $1",
            )
            .bind(asset_id)
            .fetch_optional(&mut **tx)
            .await?
            {
                return Ok(ChainAsset {
                    id: row.get("id"),
                    code: row.get("code"),
                    supply: row.get("supply"),
                    on_chain_asset_id: row.get("on_chain_asset_id"),
                    burst_state: row.get("burst_state"),
                });
            }

            // The stable id is minted here so the code can be derived from it in
            // the same statement — `gen_random_uuid()` in the INSERT would leave
            // the code needing a second write, and a row with no code is a row a
            // resumption cannot use.
            let id = Uuid::new_v4();
            let code = crate::code::neutral_code(&salt, &id.to_string());

            let row = sqlx::query(
                "insert into chain_assets
                     (id, tenant_id, asset_id, code, decimals, supply, burst_state)
                 values ($1, $2, $3, $4, 0, $5, 'pending')
                 returning id, code, supply, on_chain_asset_id, burst_state",
            )
            .bind(id)
            .bind(tenant_id)
            .bind(asset_id)
            .bind(&code)
            .bind(supply)
            .fetch_one(&mut **tx)
            .await
            .context("insert chain_assets — is the domain asset in this tenant?")?;

            Ok(ChainAsset {
                id: row.get("id"),
                code: row.get("code"),
                supply: row.get("supply"),
                on_chain_asset_id: row.get("on_chain_asset_id"),
                burst_state: row.get("burst_state"),
            })
        })
    })
    .await
}

/// Moves the burst to a state.
pub async fn set_state(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    state: BurstState,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_assets set burst_state = $2 where id = $1")
                .bind(chain_asset_id)
                .bind(state.as_str())
                .execute(&mut **tx)
                .await?;
            Ok(())
        })
    })
    .await
}

/// Records the chain's assigned `u32` — C14's one persistable identity fact.
///
/// `on_chain_asset_id` is null until `AssetCreated` confirms, per the spec's own
/// table note. Writing it is what turns the row from "we asked" into "the chain
/// answered", and it is the resumption point every later step reads.
pub async fn record_asset_id(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    on_chain: u32,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_assets set on_chain_asset_id = $2 where id = $1")
                .bind(chain_asset_id)
                .bind(i64::from(on_chain))
                .execute(&mut **tx)
                .await?;
            Ok(())
        })
    })
    .await
}

/// Marks the burst complete.
pub async fn complete(db: &ChainDb, tenant_id: Uuid, chain_asset_id: Uuid) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_assets
                    set burst_state = 'complete', completed_at = now()
                  where id = $1",
            )
            .bind(chain_asset_id)
            .execute(&mut **tx)
            .await?;
            Ok(())
        })
    })
    .await
}

/// Notarises one confirmed extrinsic — C14, into `chain_evidence` (#104).
///
/// APPEND-ONLY, and the grant is what enforces it: the service holds INSERT and
/// no UPDATE, so a correction is a new row saying what was later observed rather
/// than a rewrite of what was recorded. Evidence that can be edited is not
/// evidence.
///
/// Anchored to the chain asset for the burst. The settlement arm exists in the
/// table from birth (#104's ruling: born complete means both) and is written by
/// PR 7/8.
pub async fn record_evidence(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    evidence: &crate::burst::Evidence,
) -> Result<()> {
    let step = evidence.step.to_string();
    let extrinsic_hash = evidence.extrinsic_hash.clone();
    let block_hash = hex::decode(evidence.block_hash.trim_start_matches("0x")).unwrap_or_default();
    let block_number = evidence.block_number;
    let events = evidence.events.join(", ");

    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_evidence
                     (tenant_id, chain_asset_id, step, extrinsic_hash,
                      block_number, block_hash, events, observed_at)
                 values ($1, $2, $3, $4, $5, $6, $7, now())",
            )
            .bind(tenant_id)
            .bind(chain_asset_id)
            .bind(&step)
            .bind(&extrinsic_hash)
            .bind(block_number)
            .bind(&block_hash)
            .bind(&events)
            .execute(&mut **tx)
            .await
            .context("insert chain_evidence")?;
            Ok(())
        })
    })
    .await
}

/// The service's self-report — **overwritten**, not appended (#108).
///
/// # Why this differs from evidence
///
/// `chain_evidence` is *what happened*: append-only, because a record of a
/// confirmed extrinsic that can be rewritten is not a record. This is *what I
/// see now* — the runtime, the roots, the worker's pulse. Yesterday's heartbeat
/// has no value; keeping it would be keeping a log, and an operator asking "is
/// it alive?" would have to read the log to find out.
///
/// So one row, upserted every drain cycle.
///
/// # Untenanted, and correctly so
///
/// `chain_service_status` has no tenant column — nothing in it is a tenant's
/// fact. So this is one of the two places that legitimately uses the untenanted
/// pool, and the policy is role-scoped rather than tenant-scoped.
pub async fn record_status(db: &ChainDb, status: &ServiceStatus) -> Result<()> {
    sqlx::query(
        "insert into chain_service_status
             (instance, runtime_spec_version, dart_rev, last_synced_block,
              root_matches, account_root_age_seconds, asset_root_age_seconds,
              heartbeat_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, now(), now())
         on conflict (instance) do update set
              runtime_spec_version     = excluded.runtime_spec_version,
              dart_rev                 = excluded.dart_rev,
              last_synced_block        = excluded.last_synced_block,
              root_matches             = excluded.root_matches,
              account_root_age_seconds = excluded.account_root_age_seconds,
              asset_root_age_seconds   = excluded.asset_root_age_seconds,
              heartbeat_at             = now(),
              updated_at               = now()",
    )
    .bind(&status.instance)
    .bind(status.runtime_spec_version)
    .bind(&status.dart_rev)
    .bind(status.last_synced_block)
    .bind(status.root_matches)
    .bind(status.account_root_age_seconds)
    .bind(status.asset_root_age_seconds)
    .execute(db.untenanted_pool())
    .await
    .context("write chain_service_status")?;
    Ok(())
}

/// THE VERSION PAIR, WRITTEN AT BOOT BY EVERY DIALLING COMMAND (PR 9b, the
/// architect's §3).
///
/// Onto the CONTINUOUS row — the one the panel reads — and only the pair: the
/// node's spec, the spec our vendored metadata was taken at, the dart rev, the
/// command's name, and the pair's own clock. `heartbeat_at` is the worker's
/// pulse and a hand command must not fake one: it is `to_timestamp(0)` on the
/// INSERT branch alone (a cold table renders STALE, which is true) and the
/// conflict branch never touches it, so a running `serve` keeps its real pulse.
/// `updated_at` moves with the pulse too, which is why the pair carries
/// `version_pair_at` of its own (§3: a pair without its clock is the Studio
/// disease).
///
/// Called BEFORE the P29 refusal decides, so a refused command has written the
/// mismatch it refused on — the only way a boundary reaches the panel under a
/// hand drive. Best-effort at the call site: a failed write is a printed line,
/// never a refusal.
pub async fn record_version_pair(
    db: &ChainDb,
    node_spec: i64,
    vendored_spec: i64,
    dart_rev: &str,
    by: &str,
) -> Result<()> {
    sqlx::query(
        "insert into chain_service_status
             (instance, runtime_spec_version, vendored_spec_version, dart_rev,
              version_pair_at, version_pair_by, heartbeat_at, updated_at)
         values ($5, $1, $2, $3, now(), $4, to_timestamp(0), now())
         on conflict (instance) do update set
              runtime_spec_version  = excluded.runtime_spec_version,
              vendored_spec_version = excluded.vendored_spec_version,
              dart_rev              = excluded.dart_rev,
              version_pair_at       = now(),
              version_pair_by       = excluded.version_pair_by,
              updated_at            = now()",
    )
    .bind(node_spec)
    .bind(vendored_spec)
    .bind(dart_rev)
    .bind(by)
    // THE CONTINUOUS INSTANCE, BY ITS ONE NAME (#117; F-E1-2): a hand-typed
    // 'gateway' here would send the pair to a row the panel never reads the
    // day the convention moves, and the contract test would not notice.
    .bind(crate::chain::instance_name())
    .execute(db.untenanted_pool())
    .await
    .context("write the version pair to chain_service_status")?;
    Ok(())
}

/// A heartbeat with nothing else to say.
///
/// SEPARATE FROM `record_status` BECAUSE IT IS CHEAP. The full report needs the
/// chain — four queries and a replica rebuild — and doing that every five
/// seconds would hammer the node to answer a question about ourselves. The pulse
/// is a local write; the chain-derived fields refresh on a slower cadence.
///
/// The columns it does not touch keep their previous values, so a stale
/// root-match sits beside a fresh heartbeat — which is honest: the worker IS
/// alive, and what it last saw of the chain IS older.
pub async fn record_heartbeat(db: &ChainDb, instance: &str) -> Result<()> {
    sqlx::query(
        "insert into chain_service_status (instance, heartbeat_at, updated_at)
         values ($1, now(), now())
         on conflict (instance) do update set heartbeat_at = now(), updated_at = now()",
    )
    .bind(instance)
    .execute(db.untenanted_pool())
    .await
    .context("write heartbeat")?;
    Ok(())
}

/// THE WATCHER'S HALT, BESIDE THE HEARTBEAT — R-46's second half (chain
/// chore 3; migration 0062).
///
/// The halt was the one thing `serve` knew about itself and never wrote to the
/// row the desk reads: on 30 October the testnet's runtime moved under a
/// running `serve`, the watcher halted as built, and the desk said nothing.
/// Written where the banner is first said, with the database's clock, the
/// block the cursor rests on (read from the cursor row by the caller — never
/// parsed from the text) and the halt's own sentence.
///
/// THE INVARIANT: the three `watch_halt*` columns are non-null exactly while a
/// running `serve` knows its watcher to be halted. This writes them; only
/// `clear_watch_halt` nulls them; `record_status` and `record_heartbeat` never
/// touch them.
pub async fn record_watch_halt(
    db: &ChainDb,
    instance: &str,
    cursor_block: i64,
    text: &str,
) -> Result<()> {
    // THE PULSE IS NOT THIS WRITE'S: the epoch on the INSERT branch alone (a
    // cold table renders no worker, which is true), and the conflict branch
    // touches the three columns and `updated_at`, nothing else.
    sqlx::query(
        "insert into chain_service_status
             (instance, heartbeat_at, updated_at,
              watch_halted_at, watch_halt_block, watch_halt_text)
         values ($1, to_timestamp(0), now(), now(), $2, $3)
         on conflict (instance) do update set
              watch_halted_at  = now(),
              watch_halt_block = excluded.watch_halt_block,
              watch_halt_text  = excluded.watch_halt_text,
              updated_at       = now()",
    )
    .bind(instance)
    .bind(cursor_block)
    .bind(text)
    .execute(db.untenanted_pool())
    .await
    .context("write the watcher's halt to chain_service_status")?;
    Ok(())
}

/// THE HALT CLEARED — at `serve`'s start, before its first lap (a restarted
/// `serve` that passed the prologue has no halt yet, and a gap that recurs sets
/// them again within its first cycle), and when the watch resumes. Nulls the
/// three and touches nothing else. See `record_watch_halt` for the invariant.
pub async fn clear_watch_halt(db: &ChainDb, instance: &str) -> Result<()> {
    // An upsert, because `serve`'s first act on a cold table is this: the
    // epoch for the pulse on the INSERT branch alone, as `record_version_pair`
    // leaves it — a clear is not a heartbeat.
    sqlx::query(
        "insert into chain_service_status (instance, heartbeat_at, updated_at)
         values ($1, to_timestamp(0), now())
         on conflict (instance) do update set
              watch_halted_at  = null,
              watch_halt_block = null,
              watch_halt_text  = null,
              updated_at       = now()",
    )
    .bind(instance)
    .execute(db.untenanted_pool())
    .await
    .context("clear the watcher's halt on chain_service_status")?;
    Ok(())
}

/// THE PULSE ON ITS OWN CLOCK — R-9 (chain chore 1): `record_heartbeat` every
/// `every`, for the life of the task, independent of the drain's lap.
///
/// `serve` wrote the heartbeat once per lap, at the lap's top, so a lap that
/// ran long — a catch-up harvest, a two-extrinsic job — starved it, and the
/// panel called a worker stale while it was plainly working. The lap-top write
/// stays; this beats beside it, on the untenanted pool through its own handle,
/// whatever the lap is doing. A failed write is one line, and the next beat
/// tries again.
pub fn spawn_pulse(
    db: ChainDb,
    instance: String,
    every: std::time::Duration,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut beats = tokio::time::interval(every);
        // A beat that falls behind is taken once, late, and the clock moves on
        // from it — never a burst of beats to catch up.
        beats.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            beats.tick().await;
            if let Err(e) = record_heartbeat(&db, &instance).await {
                eprintln!("pulse: heartbeat failed: {e:#}");
            }
        }
    })
}

/// What the service last saw.
#[derive(Debug, Clone)]
pub struct ServiceStatus {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub instance: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub runtime_spec_version: Option<i64>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub dart_rev: Option<String>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub last_synced_block: Option<i64>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub root_matches: Option<bool>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub account_root_age_seconds: Option<i64>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub asset_root_age_seconds: Option<i64>,
}

/// Records what the chain says this asset's total supply is — C49, #108.
///
/// A CHAIN READBACK, never derived from `params`. `chain_assets.supply` is the
/// figure the operator requested; this is the ledger's answer. The panel puts
/// them side by side precisely so they can disagree, and a column that echoed
/// the first would be an audit that cannot fail.
pub async fn record_chain_supply(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    total_supply: i64,
    max_seats: Option<i16>,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "update chain_assets
                    set chain_total_supply = $2, max_seats = $3
                  where id = $1",
            )
            .bind(chain_asset_id)
            .bind(total_supply)
            .bind(max_seats)
            .execute(&mut **tx)
            .await?;
            Ok(())
        })
    })
    .await
}

/// Records the auditor/mediator seats the chain reports — #108.
///
/// READ BACK, not copied from what we submitted. The two should agree; storing
/// the chain's answer is what makes a disagreement visible. Upserted on the
/// slot, because a re-read of the same seat is the same fact observed again.
pub async fn record_seats(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    seats: Vec<Seat>,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            for seat in seats {
                sqlx::query(
                    "insert into chain_asset_seats
                         (tenant_id, chain_asset_id, seat_index, account_key,
                          encryption_key, is_mediator, is_auditor, observed_at)
                     values ($1, $2, $3, $4, $5, $6, $7, now())
                     on conflict (chain_asset_id, seat_index) do update set
                          account_key    = excluded.account_key,
                          encryption_key = excluded.encryption_key,
                          is_mediator    = excluded.is_mediator,
                          is_auditor     = excluded.is_auditor,
                          observed_at    = now()",
                )
                .bind(tenant_id)
                .bind(chain_asset_id)
                .bind(seat.index)
                .bind(&seat.account_key)
                .bind(&seat.encryption_key)
                .bind(seat.is_mediator)
                .bind(seat.is_auditor)
                .execute(&mut **tx)
                .await
                .context("insert chain_asset_seats")?;
            }
            Ok(())
        })
    })
    .await
}

/// Records the issuer's confidential account against its legal entity — C16,
/// and the close of #111's recording gap.
///
/// THE TABLE HAD NO WRITER. Seven tables were born complete at PR 1 and this one
/// stayed empty through four PRs, because `legal_entity_id` is NOT NULL and the
/// service had no way to know the entity — so it registered an account on chain
/// it was structurally unable to write down. The panel then rendered "No
/// confidential account registered yet" above a completed mint, which is how the
/// gap was finally seen: an absence the rest of the screen disproved.
///
/// `do nothing` ON CONFLICT, DELIBERATELY. The row records what was registered,
/// and a confidential account cannot be re-registered or rotated — so a second
/// burst for the same entity has nothing new to say, and an `update` would only
/// let a later run overwrite the first registration's extrinsic with a null. The
/// first write is the true one.
///
/// `registration_extrinsic` is optional for exactly that reason: when
/// `register_accounts` finds the key already on chain it returns no evidence, and
/// a resumed burst therefore knows the keys without knowing which submission
/// registered them. Recording the keys with a null extrinsic is honest; inventing
/// one is not.
///
/// AND `registered_at` FOLLOWS IT, which the first draft of this function got
/// wrong: it stamped `now()` unconditionally, so the resumed path — the only path
/// that can produce a null extrinsic — recorded a registration time that was
/// really the moment we wrote the row, possibly days after the account was
/// registered. The same sentence above forbids it. Both columns are nullable, and
/// `created_at` already records when we wrote; a reader asking WHEN THE ACCOUNT
/// WAS REGISTERED now gets an answer or a null, never a plausible fiction.
pub async fn record_issuer_account(
    db: &ChainDb,
    tenant_id: Uuid,
    legal_entity_id: Uuid,
    account_key: Vec<u8>,
    encryption_key: Vec<u8>,
    derivation_label: String,
    registration_extrinsic: Option<Vec<u8>>,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_issuer_accounts
                     (tenant_id, legal_entity_id, account_public_key, encryption_public_key,
                      derivation_label, registered_at, registration_extrinsic)
                 values ($1, $2, $3, $4, $5,
                         case when $6::bytea is null then null else now() end, $6)
                 on conflict (legal_entity_id) do nothing",
            )
            .bind(tenant_id)
            .bind(legal_entity_id)
            .bind(&account_key)
            .bind(&encryption_key)
            .bind(&derivation_label)
            .bind(&registration_extrinsic)
            .execute(&mut **tx)
            .await
            .context("insert chain_issuer_accounts")?;
            Ok(())
        })
    })
    .await
}

/// Records an investor's confidential account against its participation — C7.
///
/// The issuer's twin, and deliberately the same shape: `do nothing` on conflict
/// because a confidential account cannot be re-registered or rotated, so the
/// first write is the true one and a second burst has nothing new to say.
/// `registered_at` follows `registration_extrinsic` for the reason spelled out
/// on `record_issuer_account` — the resumed path knows the keys without knowing
/// which submission registered them, and a timestamp invented there would be the
/// moment we wrote the row rather than the moment the chain accepted it.
///
/// ANCHORED TO THE PARTICIPATION (C7's granularity): one account per (tenant,
/// marketplace, user), so one compromised account is one investor at one venue.
/// The unique index on `participation_id` is what makes a second impossible.
pub async fn record_investor_account(
    db: &ChainDb,
    tenant_id: Uuid,
    participation_id: Uuid,
    account_key: Vec<u8>,
    encryption_key: Vec<u8>,
    derivation_label: String,
    registration_extrinsic: Option<Vec<u8>>,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_investor_accounts
                     (tenant_id, participation_id, account_public_key, encryption_public_key,
                      derivation_label, registered_at, registration_extrinsic)
                 values ($1, $2, $3, $4, $5,
                         case when $6::bytea is null then null else now() end, $6)
                 on conflict (participation_id) do nothing",
            )
            .bind(tenant_id)
            .bind(participation_id)
            .bind(&account_key)
            .bind(&encryption_key)
            .bind(&derivation_label)
            .bind(&registration_extrinsic)
            .execute(&mut **tx)
            .await
            .context("insert chain_investor_accounts")?;
            Ok(())
        })
    })
    .await
}

/// The settlement row for one order — created BEFORE the first extrinsic (C32).
///
/// Same discipline as `begin` does for a burst, for the same reason: a crash
/// anywhere after this leaves a row saying where it got to, so the next attempt
/// resumes instead of starting again. The row is `pending` and carries no
/// `settlement_ref` yet, because the chain has not issued one.
///
/// `origin = 'platform'` WITH the order id — the two are biconditional by CHECK
/// since 0026 (`chain_settlements_origin_order_biconditional`), and these are its
/// first live rows. An external settlement (PR 8) is the other arm: no order.
///
/// Idempotent on the order: `chain_settlements_order_key` is unique where
/// `order_id is not null`, so a second raise converges on the first row — which
/// is C32 enforced by the schema rather than by the caller remembering.
///
/// THE VERDICT RIDES THE BIRTH (chain chore 1, R-10): the order's verdict and
/// its letter are inserted with the row, FK-checked there. The converge branch
/// returns an existing row AS IT IS — a row born before this chore keeps no
/// verdict, and the operator's recovery is its path, not a back-fill here.
pub async fn begin_settlement(
    db: &ChainDb,
    tenant_id: Uuid,
    order_id: Uuid,
    chain_asset_id: Uuid,
    // THE ORDER'S VERDICT AND ITS LETTER (chain chore 1, R-10), or `None` for a
    // job queued before it — whose settlement is born as before, with none.
    verdict: Option<(Uuid, bool)>,
) -> Result<SettlementRow> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            if let Some(row) = sqlx::query_as::<_, SettlementRow>(
                "select id, settlement_ref, domain_state from chain_settlements
                  where order_id = $1",
            )
            .bind(order_id)
            .fetch_optional(&mut **tx)
            .await?
            {
                return Ok(row);
            }

            // THE VERDICT IS WRITTEN AS THE ROW IS BORN, and the composite FK
            // `(tenant_id, verdict_id, verdict_allowed)` judges it HERE: a
            // verdict that is absent, another tenant's, or that said something
            // else refuses the insert. That is a FAULT named by its constraint
            // — never a wait: the verdict precedes the intent by construction,
            // so its absence is a defect in whatever raised the job.
            let (verdict_id, verdict_allowed) = match verdict {
                Some((id, allowed)) => (Some(id), Some(allowed)),
                None => (None, None),
            };
            let row = sqlx::query_as::<_, SettlementRow>(
                "insert into chain_settlements
                     (tenant_id, origin, order_id, domain_state, chain_asset_id,
                      verdict_id, verdict_allowed)
                 values ($1, 'platform', $2, 'pending', $3, $4, $5)
                 returning id, settlement_ref, domain_state",
            )
            .bind(tenant_id)
            .bind(order_id)
            .bind(chain_asset_id)
            .bind(verdict_id)
            .bind(verdict_allowed)
            .fetch_one(&mut **tx)
            .await
            .map_err(|e| {
                let refused_by = match &e {
                    sqlx::Error::Database(db_err) => db_err.constraint().map(str::to_string),
                    _ => None,
                };
                // THE VERDICT'S SENTENCE FOR THE VERDICT'S CONSTRAINT ONLY: another
                // refusal — the order's own unique key in a race, say — is named
                // by its constraint and not dressed as a verdict it never was.
                match refused_by.as_deref() {
                    Some(constraint @ "chain_settlements_tenant_verdict_fk") => {
                        anyhow::Error::new(e).context(format!(
                            "insert chain_settlements — REFUSED by {constraint}: the settle \
                             job carries a verdict this tenant does not hold, or one that \
                             said something else; no settlement is born against it"
                        ))
                    }
                    Some(constraint) => anyhow::Error::new(e).context(format!(
                        "insert chain_settlements — REFUSED by {constraint}"
                    )),
                    None => anyhow::Error::new(e).context("insert chain_settlements"),
                }
            })?;
            Ok(row)
        })
    })
    .await
}

/// A settlement as this service tracks it.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SettlementRow {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub id: Uuid,
    /// The chain's own identity for it — `None` until a proof has been built.
    pub settlement_ref: Option<Vec<u8>>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub domain_state: String,
}

/// Persists the settlement reference the moment a proof produces it.
///
/// BEFORE THE EXTRINSIC GOES OUT, and that ordering is #113's lesson wearing
/// settlement clothes. The reference is `blake2_256` of the proof, so it is
/// determined at build time and is NOT re-derivable afterwards: a proof built
/// again uses fresh randomness and yields a DIFFERENT reference. Lose it between
/// submission and confirmation and there is no way to ask the chain "was mine the
/// one that landed" — you would have to create a second settlement to find out.
///
/// So it is written first, and the runner asks the chain about the stored
/// reference before building anything new.
/// PROOF THAT A SETTLEMENT REFERENCE HAS BEEN PERSISTED — F1's ordering, in the
/// type system.
///
/// Only `record_settlement_ref` can produce one: the field is private to this
/// module, so no other module can construct it however convenient that would be.
/// `burst::submit_settlement` takes one, so a submission that has not first
/// recorded its reference does not COMPILE.
///
/// The ordering was a comment before, and the comment was wrong: the code built,
/// submitted, confirmed, and only then returned the reference to be written. A
/// crash inside that window lost the only adoptable handle — a rebuilt proof
/// carries fresh randomness and a different reference — and the resume created a
/// SECOND settlement for one order.
///
/// A rule this load-bearing should not be a sentence someone has to keep true.
#[must_use]
pub struct ReferencePersisted(());

#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub async fn record_settlement_ref(
    db: &ChainDb,
    tenant_id: Uuid,
    settlement_id: Uuid,
    settlement_ref: Vec<u8>,
) -> Result<ReferencePersisted> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query("update chain_settlements set settlement_ref = $1 where id = $2")
                .bind(&settlement_ref)
                .bind(settlement_id)
                .execute(&mut **tx)
                .await
                .context("record settlement_ref")?;
            Ok(())
        })
    })
    .await?;
    Ok(ReferencePersisted(()))
}

/// One leg, born complete — C18's first plural truth.
///
/// The schema models the chain's ten because a one-leg assumption frozen into
/// column shapes is a migration waiting to happen; this slice writes exactly one,
/// and the DOMAIN is where that constraint lives (the seam refuses anything else).
pub async fn record_settlement_leg(
    db: &ChainDb,
    tenant_id: Uuid,
    settlement_id: Uuid,
    leg_id: i16,
    sender_account_key: Vec<u8>,
    receiver_account_key: Vec<u8>,
    amount: i64,
) -> Result<()> {
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_settlement_legs
                     (tenant_id, settlement_id, leg_id, sender_account_key,
                      receiver_account_key, amount)
                 values ($1, $2, $3, $4, $5, $6)
                 on conflict (settlement_id, leg_id) do nothing",
            )
            .bind(tenant_id)
            .bind(settlement_id)
            .bind(leg_id)
            .bind(&sender_account_key)
            .bind(&receiver_account_key)
            .bind(amount)
            .execute(&mut **tx)
            .await
            .context("insert chain_settlement_legs")?;
            Ok(())
        })
    })
    .await
}

/// Evidence anchored to a SETTLEMENT — the exactly-one-anchor CHECK's second arm.
///
/// `chain_evidence_exactly_one_anchor` (0028) has required exactly one of an
/// asset or a settlement since it was written, and until now only the asset arm
/// had ever been exercised. These are the first rows on the other side.
pub async fn record_settlement_evidence(
    db: &ChainDb,
    tenant_id: Uuid,
    settlement_id: Uuid,
    evidence: &crate::burst::Evidence,
) -> Result<()> {
    let step = evidence.step.to_string();
    let extrinsic_hash = evidence.extrinsic_hash.clone();
    let block_hash = hex::decode(evidence.block_hash.trim_start_matches("0x")).unwrap_or_default();
    let block_number = evidence.block_number;
    let events = evidence.events.join(", ");

    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_evidence
                     (tenant_id, settlement_id, step, extrinsic_hash,
                      block_number, block_hash, events, observed_at)
                 values ($1, $2, $3, $4, $5, $6, $7, now())",
            )
            .bind(tenant_id)
            .bind(settlement_id)
            .bind(&step)
            .bind(&extrinsic_hash)
            .bind(block_number)
            .bind(&block_hash)
            .bind(&events)
            .execute(&mut **tx)
            .await
            .context("insert chain_evidence (settlement-anchored)")?;
            Ok(())
        })
    })
    .await
}

/// One auditor/mediator slot, as the chain reports it.
#[derive(Debug, Clone)]
pub struct Seat {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub index: i16,
    /// Mediators carry an account key; auditors are keyed by encryption key alone.
    pub account_key: Option<Vec<u8>>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub encryption_key: Vec<u8>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub is_mediator: bool,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub is_auditor: bool,
}
