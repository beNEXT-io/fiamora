//! THE PROVER'S MEMORY — ruling 23, and the amendment that seals it.
//!
//! # Why a prover needs to remember at all
//!
//! An affirmation proves membership of the account's committed state, so it needs
//! that state's OPENINGS — the balance, the counter, `rho`, `randomness`. The
//! chain stores commitments and nullifiers and nothing else, so there is no
//! plaintext state to fetch: a prover that cannot remember cannot affirm.
//!
//! # A cache of a derivation, and the leaf is the arbiter
//!
//! The state is derivable — `mint-audit` proved that — so this is an
//! optimisation over replay and never an authority. Every use verifies:
//!
//!   1. read the row and open the seal;
//!   2. ask whether that state is the account's CURRENT one — its commitment is
//!      a leaf, AND its nullifier is unpublished. Both halves; see `is_current`
//!      for why presence alone is not currency;
//!   3. current → use it. Absent, unopenable, or superseded → REPLAY from the
//!      keys and the recorded operations in chain order, verify again, refresh;
//!   4. a mismatch that survives replay HALTS LOUD. That is an unrecorded
//!      operation or a defect, and a finding either way — never a retry, ONCE
//!      the two probes ruling 50 put in front of it have answered: a replica
//!      older than the cached state, and an account never registered for the
//!      asset, each halt with their own words and say WAIT, not finding.
//!
//! STRICTER THAN THE REFERENCE IMPLEMENTATION, deliberately. `dart-testing-cli`
//! persists the blob and trusts it. We persist and verify, because a trusted
//! cache that has silently diverged builds a proof the chain will reject for a
//! reason nothing local can see.
//!
//! # Provisional advances
//!
//! A proof's `&mut` advance happens at BUILD time, before the extrinsic is
//! confirmed. The cache is written only after inclusion (#116), so a submission
//! lost in #115's window leaves the cache behind the chain rather than ahead of
//! it — and the currency check catches that on next use, where replay heals it.
//!
//! The same distinction is why `replay` promotes each operation's pending state:
//! it folds history the chain has already accepted, so every step is confirmed
//! by construction.
use anyhow::{Context, Result};
use codec::{Decode, Encode};
use polymesh_dart::AccountAssetState;
use uuid::Uuid;

use crate::db::ChainDb;
use crate::keys::EnvMasterSeed;

/// P48 — `provenance : cached (observed at block N)`, the cached arm's twin of
/// the derived arm's line. A reader that said where a number came from on one
/// arm and nothing on the other was asking the operator to infer silence.
pub fn cached_provenance_line(observed_block: Option<i64>) -> String {
    match observed_block {
        Some(b) => format!("provenance : cached (observed at block {b})"),
        None => "provenance : cached".to_string(),
    }
}

/// Why a cached state was not usable. Reported so an operator can tell the two
/// ordinary heals apart from the one that is a finding.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CacheMiss {
    /// No row for this (asset, account).
    Absent,
    /// A row that would not open — truncated, tampered, or sealed elsewhere.
    ///
    /// Treated EXACTLY as absent (ruling 23): replay, refresh, log. It is a heal,
    /// not an error to paper over.
    Unsealable,
    /// It opened, and the chain has moved past it.
    Diverged,
}

impl CacheMiss {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub fn as_str(&self) -> &'static str {
        match self {
            CacheMiss::Absent => "no cached state",
            CacheMiss::Unsealable => "the cached state would not open",
            CacheMiss::Diverged => "the chain has moved past the cached state",
        }
    }
}

/// A cached state and the provenance stored beside it.
pub struct Cached {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub state: AccountAssetState,
    /// The tree block this row was written against. `None` for rows written
    /// before provenance was recorded; treated as "unknown", never as "old".
    pub observed_block: Option<i64>,
}

/// THE ISSUER'S OPENING — ruling 28: the first letter is ours by construction.
///
/// The mint does NOT come from the harvest, and that is a ruling rather than a
/// concession. The harvest exists to keep two things: what other people do, and
/// what the chain forgets. Minting is neither — it is issuer-linked and ours
/// alone, so `AssetMinted` stays outside the watcher's ten kinds, and the
/// opening comes from the domain's own per-step mint record instead.
///
/// That record was born chain-anchored for exactly this moment (#116): a
/// `mint_asset` row in `chain_evidence` carries the block and extrinsic hash of
/// the mint that landed, so "did we mint" is answered by a fact the chain
/// witnessed rather than by a local flag.
///
/// AND THE LEAF STILL AUDITS IT. A wrong opening is not trusted any further than
/// a misassembled letter: replay folds it through `AssetMintingProof` like
/// everything else, and `is_current` compares the result against the chain. An
/// opening with the wrong amount fails that comparison exactly as loudly.
///
/// # Two triggers reopen this
///
/// A SECOND non-harvest letter ever appearing — two sources is a pattern, three
/// is a fault line — or minting ceasing to be ours alone, which is welded to the
/// existing mint-target watch item. Either one, and the opening's provenance is
/// a live question again rather than a settled one.
pub async fn opening_for(
    db: &ChainDb,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
) -> Result<Option<Operation>> {
    let row: Option<(i64,)> = db
        .with_tenant(tenant_id, move |tx| {
            Box::pin(async move {
                // THE EVIDENCE IS THE GATE, not the supply column. A `supply`
                // value exists from the moment the operator asks; only the
                // `mint_asset` evidence row says the chain accepted it, and
                // replaying a mint that never landed would advance the state
                // past where the chain is.
                let row = sqlx::query_as(
                    "select ca.supply
                       from chain_assets ca
                      where ca.id = $1
                        and exists (
                          select 1 from chain_evidence e
                           where e.chain_asset_id = ca.id and e.step = 'mint_asset'
                        )",
                )
                .bind(chain_asset_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the issuer's mint record")?;
                Ok(row)
            })
        })
        .await?;

    match row {
        Some((supply,)) => Ok(Some(Operation::Mint {
            amount: crate::widths::tokens(supply)?,
        })),
        // No mint landed. Not an error: an asset registered but not yet minted
        // has an issuer account whose state is exactly what registration made.
        None => Ok(None),
    }
}

/// Which legs are this account's, and how it stands on each.
///
/// Keyed by `(settlement_ref, leg_id)` — the leg's own coordinates — and holding
/// the side, the amount and the ciphertext replay will rebuild the proof from.
type LegAttribution = std::collections::HashMap<(Vec<u8>, i32), (Role, u64, Vec<u8>)>;

/// WHICH SIDE OF A LEG AN ACCOUNT IS ON.
///
/// Decided by the DECRYPTED PARTIES, never by position and never by guess. The
/// same leg reads as one sender affirmation to one account, and as a receiver
/// affirmation followed by a claim to the other — so "whose history is this"
/// cannot be answered from the event stream alone. It is answered by opening the
/// leg and comparing encryption keys.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Role {
    Sender,
    Receiver,
}

/// An account's history IN ONE ASSET, assembled from the harvest — ruling 23's
/// `ops`. The account's state is per asset (`init_asset_state` takes the asset),
/// so a leg counts only where it opens to `on_chain_asset` (chain chore 6).
///
/// # Empty is not unknown
///
/// A returned empty list means one thing only: no harvested event touches this
/// account in this asset, so its state is what registration produced. A payload
/// in scope that does not DECODE returns an ERROR — a fact we hold and cannot
/// read is not a fact we may skip. A leg that opens to another party is SKIPPED,
/// and so is a leg that opens to another asset, and an event whose
/// `(settlement_ref, leg_id)` is not one of ours: the query scopes
/// by settlement reference, and a settlement of ours can carry a leg that is
/// not. Those skips are correct, which is why they are not errors — and the
/// gap they cannot distinguish (a leg of ours whose `SettlementCreated` never
/// reached the harvest) is caught downstream by `is_current`, loudly, not here.
///
/// # The fold is the assembly's auditor
///
/// Nothing here verifies the list it builds, and it does not need to. Replay
/// folds these operations through the crate's own constructors, and a
/// misassembled list — an operation attributed to the wrong side, or ordered
/// wrongly — fails the crate's counter arithmetic or the final leaf comparison,
/// loudly. Ruling 23's design makes assembly errors detectable by construction,
/// which is why this function is allowed to be straightforward.
///
/// # What the harvest cannot supply
///
/// `opening` carries any operation that is NOT a settlement event. In practice
/// that is the issuer's mint: `AssetMinted` is not one of the ten kinds the
/// watcher harvests, so an issuer's history begins with something the harvest
/// does not hold. An INVESTOR never mints, so its history is wholly
/// harvest-derived and `opening` is `None`.
pub async fn history_for(
    db: &ChainDb,
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &crate::watcher::SeatCatalogue,
    account_encryption_key: &[u8],
    on_chain_asset: polymesh_dart::AssetId,
    within: &[[u8; 32]],
    opening: Option<Operation>,
) -> Result<Vec<Operation>> {
    if within.is_empty() {
        return Ok(opening.into_iter().collect());
    }
    // SCOPED BY THE CALLER, not swept globally.
    //
    // The first draft read EVERY harvested `SettlementCreated`, which is wrong
    // twice over: it is O(every settlement on the chain we hold) to answer a
    // question about one account, and one undecodable row anywhere breaks every
    // account's history. The caller supplies the settlements this account's
    // tenant and asset could possibly appear in — `operations_for` names the
    // asset since chain chore 6; before it, the tenant alone — and within that
    // scope a payload that does not decode IS an assembly failure worth refusing
    // on.
    let scope: Vec<Vec<u8>> = within.iter().map(|r| r.to_vec()).collect();
    let created: Vec<(i64, i32, Vec<u8>, Vec<u8>)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select block_number, event_index, settlement_ref, payload
                       from chain_events
                      where kind = 'ConfidentialAssets.SettlementCreated'
                        and settlement_ref = any($1)
                      order by block_number, event_index",
                )
                .bind(&scope)
                .fetch_all(&mut **tx)
                .await
                .context("read the harvested settlements in scope")?;
                Ok(rows)
            })
        })
        .await?;

    // WHOSE. Open each leg with our seat key and compare parties.
    let mut mine: LegAttribution = std::collections::HashMap::new();
    for (_, _, settlement_ref, payload) in &created {
        let legs = crate::watcher::legs_of(payload)?;
        for (leg_id, encrypted) in legs.iter().enumerate() {
            let Some((role, amount)) = attribute_leg(
                seat,
                catalogue,
                account_encryption_key,
                on_chain_asset,
                settlement_ref,
                leg_id,
                encrypted,
            )?
            else {
                continue;
            };
            mine.insert(
                (settlement_ref.clone(), leg_id as i32),
                (role, amount, encrypted.clone()),
            );
        }
    }

    if mine.is_empty() {
        // EMPTY, AND IT MEANS EMPTY. No harvested settlement touches this
        // account; its state is whatever registration produced, plus any opening.
        return Ok(opening.into_iter().collect());
    }

    // ORDER IS (block_number, event_index) — the harvest's own coordinates, which
    // exist precisely so chain order within a block is expressible.
    let refs: Vec<Vec<u8>> = mine.keys().map(|(r, _)| r.clone()).collect();
    let events: Vec<(String, Vec<u8>, Option<i32>)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select kind, settlement_ref, leg_id from chain_events
                      where settlement_ref = any($1) and leg_id is not null
                      order by block_number, event_index",
                )
                .bind(&refs)
                .fetch_all(&mut **tx)
                .await
                .context("read this account's settlement events in chain order")?;
                Ok(rows)
            })
        })
        .await?;

    let mut ops: Vec<Operation> = opening.into_iter().collect();
    for (kind, settlement_ref, leg_id) in events {
        let Some(leg_id) = leg_id else { continue };
        let Some((role, amount, encrypted)) = mine.get(&(settlement_ref.clone(), leg_id)) else {
            continue;
        };
        let Ok(reference) = <[u8; 32]>::try_from(settlement_ref.as_slice()) else {
            anyhow::bail!("a harvested settlement reference is not 32 bytes");
        };
        let operand = LegOperand {
            settlement_ref: reference,
            leg_id: u8::try_from(leg_id).context("a leg id does not fit a u8")?,
            encrypted: encrypted.clone(),
        };

        // WHOSE, APPLIED. The same kind maps to different operations depending on
        // which side of the leg this account is.
        let op = match (kind.as_str(), role) {
            ("ConfidentialAssets.SenderAffirmed", Role::Sender) => {
                Some(Operation::SenderAffirmation {
                    leg: operand,
                    amount: *amount,
                })
            }
            ("ConfidentialAssets.ReceiverAffirmed", Role::Receiver) => {
                Some(Operation::ReceiverAffirmation {
                    leg: operand,
                    amount: *amount,
                })
            }
            ("ConfidentialAssets.ReceiverClaimed", Role::Receiver) => {
                Some(Operation::ReceiverClaim {
                    leg: operand,
                    amount: *amount,
                })
            }
            ("ConfidentialAssets.SenderAffirmationReverted", Role::Sender) => {
                Some(Operation::SenderRevert {
                    leg: operand,
                    amount: *amount,
                })
            }
            ("ConfidentialAssets.ReceiverAffirmationReverted", Role::Receiver) => {
                Some(Operation::ReceiverRevert {
                    leg: operand,
                    amount: *amount,
                })
            }
            ("ConfidentialAssets.SenderCounterUpdated", Role::Sender) => {
                Some(Operation::SenderCounterUpdate {
                    leg: operand,
                    amount: *amount,
                })
            }
            // The other party's events, and the two settlement-level kinds, move
            // nothing in THIS account. Skipped rather than refused: a sender's
            // history legitimately contains the receiver's affirmations, and they
            // are not its operations.
            _ => None,
        };
        if let Some(op) = op {
            ops.push(op);
        }
    }
    Ok(ops)
}

/// ONE HARVESTED LEG, ATTRIBUTED — `history_for`'s per-leg question, pure.
///
/// `Some((role, amount))` when the leg opens under our seat, names
/// `on_chain_asset`, and has this account as sender or receiver; `None` for
/// any other leg (the skips `history_for` documents). Bytes that are not a
/// `LegEncrypted` are an error: a fact we hold and cannot read.
///
/// # A leg of the previous format is refused BY NAME (the review's finding 2)
///
/// `try_open_leg` reads a v0.1.0 leg through `from_v0`, so such a leg opens
/// and is attributed like any other. It cannot be REPLAYED: the converted
/// leg decrypts, and every proof over it is rejected (`polymesh-dart@406b834`
/// `src/bp/leg.rs` 1516–1518). Before this check the first draft skipped the
/// leg — it did not open — and the replay that followed came out a leaf
/// short, which the caller's halt blames on the watcher's history: a halt
/// accusing a neighbour of the precondition it never checked (rule 29). So
/// the precondition is checked here, where it is known, and named.
fn attribute_leg(
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &crate::watcher::SeatCatalogue,
    account_encryption_key: &[u8],
    on_chain_asset: polymesh_dart::AssetId,
    settlement_ref: &[u8],
    leg_id: usize,
    encrypted: &[u8],
) -> Result<Option<(Role, u64)>> {
    let leg = <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &encrypted[..])
        .context("a harvested leg did not decode")?;
    let Some(opened) = crate::watcher::try_open_leg(seat, catalogue, &leg) else {
        // Not one of our assets. Not an attribution failure — the harvest
        // holds only classified settlements, and a leg that does not open
        // under our seat is no asset of ours.
        return Ok(None);
    };
    // ONE ASSET'S HISTORY — the truth per leg (chain chore 6). One seat,
    // through the catalogue's key indices, opens every asset of ours, so a
    // leg of another asset OPENS — and is not this account's history in THIS
    // asset: replayed into this asset's state, the crate refuses it
    // (*Asset-id mismatch between leg config and account state*). The scope
    // names the asset by the settlement's row; this names it by the leg
    // itself, and keeps a settlement's legs of another asset out of this
    // asset's history whatever the scope admits. (The other half of a
    // settlement whose legs span two assets — this asset's legs in a
    // settlement whose row names the other — the row-keyed scope does not
    // admit at all: see `operations_for`.)
    if opened.asset_id != on_chain_asset {
        return Ok(None);
    }
    let role = if opened.sender.encode() == account_encryption_key {
        Role::Sender
    } else if opened.receiver.encode() == account_encryption_key {
        Role::Receiver
    } else {
        return Ok(None);
    };
    if crate::watcher::is_previous_format(&leg) {
        anyhow::bail!(
            "settlement {} leg {leg_id} is this account's ({role:?}) in asset {on_chain_asset}, \
             and it is {}: the account's history began before the chain moved to DART v1.0.0, \
             and no replay can be built on such a leg — every proof over a converted leg is \
             rejected. The watcher's history holds the leg; what this account lacks is a \
             current sealed row (chain_account_states) to prove from, and a pre-upgrade account \
             is not healed by replay",
            hex::encode(settlement_ref),
            crate::watcher::PREVIOUS_FORMAT
        );
    }
    Ok(Some((role, opened.amount)))
}

/// `owner_of_asset` under a name the interpreter can call.
///
/// A thin re-export rather than a second query: the interpreter needs the same
/// mapping the watcher's tier 2 uses, and two copies of one lookup is the mirror
/// this estate has ruled against more than once.
pub async fn owner_of_asset_public(
    db: &ChainDb,
    on_chain_asset_id: u32,
) -> Result<Option<(Uuid, Uuid)>> {
    crate::watcher::owner_of_asset(db, on_chain_asset_id).await
}

/// Reads and opens the cached state, or says why it cannot be used.
///
/// Does NOT verify against the chain — that needs a replica, and the caller
/// already holds one. Separated so the read is testable without a node.
pub async fn read_cached(
    db: &ChainDb,
    master: &EnvMasterSeed,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    account_key: &[u8],
) -> Result<Result<Cached, CacheMiss>> {
    let key = account_key.to_vec();
    let row: Option<(Vec<u8>, Option<i64>)> = db
        .with_tenant(tenant_id, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select sealed_state, observed_block from chain_account_states
                      where chain_asset_id = $1 and account_public_key = $2",
                )
                .bind(chain_asset_id)
                .bind(&key)
                .fetch_optional(&mut **tx)
                .await?;
                Ok(row)
            })
        })
        .await?;

    let Some((sealed, observed_block)) = row else {
        return Ok(Err(CacheMiss::Absent));
    };
    let Some(plain) = master.open_state(&sealed)? else {
        return Ok(Err(CacheMiss::Unsealable));
    };
    match AccountAssetState::decode(&mut &plain[..]) {
        Ok(state) => Ok(Ok(Cached {
            state,
            observed_block,
        })),
        // A blob that opens but does not DECODE is the same class of problem as
        // one that does not open: something we wrote is no longer something we
        // can read. Healed the same way rather than failing the job.
        Err(_) => Ok(Err(CacheMiss::Unsealable)),
    }
}

/// Is this state the account's CURRENT one, as the chain sees it?
///
/// # Presence is not currency — the finding that shaped this function
///
/// The obvious check is "is the commitment a leaf in the account tree?", and it
/// is WRONG. `AccountLeaves` is documented immutable — *"the leaves are
/// immutable, so we use a simple storage map"* — so a superseded state's leaf
/// stays in the tree forever. Every historical state passes a presence test.
/// A cache one mint behind would have been pronounced current, the ruled
/// stale-cache test could never have gone red, and the guard would have agreed
/// with the cache for as long as it was wrong: rule 15's mirror, exactly.
///
/// Currency needs BOTH halves, and the second is where the chain actually keeps
/// the answer:
///
///   * the commitment is a leaf — this state was committed at some point, and a
///     membership proof for it exists; and
///   * its nullifier is **absent** from `AccountStateCommitmentNullifiers` —
///     *"used to ensure that the same account state commitment cannot be used
///     twice"*. Spending a state publishes its nullifier, so a published one is
///     the chain saying this state has been moved past.
///
/// A state that fails the second half would build a proof the chain rejects with
/// `NullifierAlreadyUsed` — a round trip, a failed extrinsic in the record, and
/// a refusal to interpret, to learn what one storage read answers. (Testnet fees
/// are free; the cost here is the round trip and the evidence hygiene, and on
/// mainnet it becomes a fee as well.)
pub async fn is_current(
    tree: &crate::chain::Replica,
    spent: &dyn SpentNullifiers,
    state: &AccountAssetState,
) -> Result<bool> {
    use polymesh_dart::curve_tree::CurveTreeLookup as _;
    let commitment = state
        .current_commitment()
        .map_err(|e| anyhow::anyhow!("commit the cached state: {e:?}"))?;
    let leaf = commitment
        .as_leaf_value()
        .map_err(|e| anyhow::anyhow!("commitment as a leaf value: {e:?}"))?;
    if tree.get_path_to_leaf(leaf).is_err() {
        return Ok(false);
    }
    let nullifier = state
        .current_state
        .nullifier()
        .map_err(|e| anyhow::anyhow!("the state's nullifier: {e:?}"))?;
    Ok(!spent.is_spent(&nullifier).await?)
}

/// WHETHER AN ACCOUNT IS REGISTERED FOR AN ASSET — ruling 50, three ways.
///
/// `register_accounts` registers an ACCOUNT (its keys, its DID). It does not
/// register the account for any ASSET: that is `register_account_assets`, which
/// inserts the account's initial state leaf for one asset into the curve tree,
/// and which the tokenize burst runs for the ISSUER only. An investor's account
/// therefore has no leaf for the asset until something submits that second act
/// — and a proof built for it replays an empty history to a state with no leaf,
/// fails `is_current`, and halts with a diagnosis that blames the watcher for
/// history that never existed. Measured live at the founder's checkpoint on
/// `085f651`: job `7a01ab08…`, asset 36, "replaying 0 recorded operation(s) does
/// not reach the account's current state".
///
/// Three answers, on ruling 45's discipline: only the CHAIN's answer decides.
/// `Unreadable` is not a small amount of evidence for either side.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Registration {
    /// `AccountAssetRegistrations(account, asset)` holds an entry.
    Registered,
    /// The chain answered, and there is no entry — `register_account_assets`
    /// has never been submitted for this pair.
    NotRegistered,
    /// We could not ask.
    Unreadable(String),
}

/// The chain's account-asset registry, behind a trait — the same reason
/// `SpentNullifiers` is: C54 keeps `pnpm chain` network-free, and the fifth act's
/// three outcomes have to be drivable without a node.
///
/// `probe` is the read; `register` is the act. Both live on one trait because the
/// runner that asks is the runner that must then submit, and a test double that
/// records `register` calls is what proves the act happened BEFORE the proof —
/// offline, where the proof itself can never be built.
#[async_trait::async_trait]
pub trait AccountAssetRegistry: Sync {
    /// Is `account_key` (the SCALE-encoded account public key) registered for
    /// `asset`?
    async fn probe(&self, account_key: &[u8], asset: u32) -> Result<Registration>;

    /// Submit `register_account_assets` for the account `label` derives, on the
    /// platform signer's nonce, and wait for inclusion.
    async fn register(
        &self,
        config: &crate::config::Config,
        master: &EnvMasterSeed,
        label: &crate::keys::DerivationLabel,
        asset: u32,
    ) -> Result<crate::burst::Evidence>;
}

/// The registry as the chain holds it.
///
/// DIALS PER CALL. A probe is one storage read and a registration is one
/// `BurstContext`, and both happen at most once per receiver act — the second
/// only the first time an account meets an asset. Holding a connection open
/// across the runner's own `BurstContext::open` would be two handles to one node
/// for the sake of a call that is usually skipped.
pub struct ChainRegistry {
    node_ws: String,
}

impl ChainRegistry {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub fn new(node_ws: &str) -> Self {
        Self {
            node_ws: node_ws.to_string(),
        }
    }
}

#[async_trait::async_trait]
impl AccountAssetRegistry for ChainRegistry {
    async fn probe(&self, account_key: &[u8], asset: u32) -> Result<Registration> {
        let api = match tokio::time::timeout(
            std::time::Duration::from_secs(20),
            crate::Api::new(&self.node_ws),
        )
        .await
        {
            Ok(Ok(api)) => api,
            Ok(Err(e)) => return Ok(Registration::Unreadable(format!("{e}"))),
            Err(_) => {
                return Ok(Registration::Unreadable(
                    "connecting to the node timed out".into(),
                ))
            }
        };
        // THE STORAGE, NOT THE TREE — through the seam, at the finalized head
        // (PR 10, G1). `AccountAssetRegistrations` is the pallet's own record —
        // "the chain must prevent the same account from registering the same
        // asset multiple times" — a `ValueQuery` double map: `true` for a
        // registered pair, `false` for one it has never seen. Asking the tree
        // instead (is the initial leaf present?) would answer the same question
        // through our replica, which is one more thing that can be stale. A key
        // that does not decode is our failure, not the chain's — and still not
        // an answer: the seam's read errors, and an error is Unreadable.
        use crate::reads::ChainReads as _;
        let reads = match crate::reads::LiveReads::at_finalized(&api).await {
            Ok(reads) => reads,
            Err(e) => return Ok(Registration::Unreadable(format!("{e:#}"))),
        };
        match reads.account_asset_registered(account_key, asset).await {
            Ok(true) => Ok(Registration::Registered),
            Ok(false) => Ok(Registration::NotRegistered),
            Err(e) => Ok(Registration::Unreadable(format!(
                "AccountAssetRegistrations was unreadable: {e:#}"
            ))),
        }
    }

    async fn register(
        &self,
        config: &crate::config::Config,
        master: &EnvMasterSeed,
        label: &crate::keys::DerivationLabel,
        asset: u32,
    ) -> Result<crate::burst::Evidence> {
        let mut ctx = crate::burst::BurstContext::open(config, master, label).await?;
        let (_, evidence) = crate::burst::register_account_assets(&mut ctx, asset).await?;
        evidence.context("register_account_assets confirmed without evidence")
    }
}

/// The chain's answer to "has this state been spent?", behind a trait.
///
/// A trait rather than a direct query for one reason: C54 keeps `pnpm chain`
/// network-free, and the ruled stale-cache test has to advance the chain past a
/// cached state. With the node behind this seam a test can say "this nullifier
/// is now published" in one line, and the production implementation is the
/// storage read it stands for.
#[async_trait::async_trait]
pub trait SpentNullifiers: Sync {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    async fn is_spent(&self, nullifier: &polymesh_dart::AccountStateNullifier) -> Result<bool>;
}

/// Writes the cache — AFTER inclusion is confirmed, never before (#116).
///
/// Sealed on the way in. `observed_block` is provenance, not authority: it says
/// how far this row believes it has folded operations in. Two things read it and
/// neither takes it for truth — `cached_provenance_line` shows it to the
/// operator (P48), and `state_for` refuses to judge a rebuild against a replica
/// OLDER than it, which is a wait rather than a verdict.
pub async fn write_cached(
    db: &ChainDb,
    master: &EnvMasterSeed,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    account_key: &[u8],
    state: &AccountAssetState,
    observed_block: Option<i64>,
) -> Result<()> {
    let sealed = master.seal_state(&state.encode())?;
    let key = account_key.to_vec();
    db.with_tenant(tenant_id, move |tx| {
        Box::pin(async move {
            sqlx::query(
                "insert into chain_account_states
                     (tenant_id, chain_asset_id, account_public_key, sealed_state, observed_block)
                 values ($1, $2, $3, $4, $5)
                 on conflict (chain_asset_id, account_public_key) do update set
                     sealed_state = excluded.sealed_state,
                     observed_block = excluded.observed_block,
                     updated_at = now()",
            )
            .bind(tenant_id)
            .bind(chain_asset_id)
            .bind(&key)
            .bind(&sealed)
            .bind(observed_block)
            .execute(&mut **tx)
            .await
            .context("write the sealed prover state")?;
            Ok(())
        })
    })
    .await
}

/// An operation that moved an account's state, in the order the chain saw it.
///
/// Replay's alphabet. It is deliberately an ENUM rather than a closure: every
/// transition the prover can fold has to be nameable, so that "we cannot rebuild
/// this account" is a compile-time shape rather than a silent gap. C42's
/// exhaustiveness discipline, applied to state rather than to events.
///
/// **Replay is only as complete as this list**, and keeping it complete is the
/// watcher's job (ruling 23). A transition that reaches the chain without a
/// variant here produces a mismatch that survives replay — which halts loud,
/// by design, rather than proving a stale state.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Operation {
    /// `AssetMintingProof` — the issuer minted into its own account.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Mint { amount: u64 },
    /// `SenderAffirmationProof` — the sender committed the amount out.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    SenderAffirmation { leg: LegOperand, amount: u64 },
    /// `ReceiverAffirmationProof` — the receiver accepted the leg. The balance
    /// does not move; since v1.0.0 the proof is handed the leg's AMOUNT, which
    /// it ties to what the sender encrypted (see `build_receiver_affirmation`).
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    ReceiverAffirmation { leg: LegOperand, amount: u64 },
    /// `ReceiverClaimProof` — the receiver took the tokens into its balance.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    ReceiverClaim { leg: LegOperand, amount: u64 },

    // ── ENUMERATED; THE TWO REVERTS AND THE COUNTER UPDATE FOLD (R47, R49,
    // F4), THE REST HALT BY NAME ──
    //
    // Every variant below advances `AccountAssetState` in the pinned crate. The
    // two reverts and the counter update have replay arms and FOLD — the
    // sender's revert since ruling 49, the receiver's since ruling 47, the
    // counter update since F4 — because the refusal arc and the approve arc
    // produce them. The two instant affirmations this platform's flows do not
    // produce, and they are NAMED so that meeting one HALTS with its own name
    // rather than being absent from the alphabet: a vocabulary short a letter
    // fires the halt on a complete history and blames the watcher for the gap.
    /// `SenderRevertAffirmationProof` — WITH THE AMOUNT (R49): the proof is
    /// `with_balance!` and puts back exactly what the affirmation took down.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    SenderRevert { leg: LegOperand, amount: u64 },
    /// `ReceiverRevertAffirmationProof` — arrives with the R2 refusal arc.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    ReceiverRevert { leg: LegOperand, amount: u64 },
    /// `SenderCounterUpdateProof` — the sender's finalisation, the fourth act:
    /// raised at Executed by the interpreter, run by `counter_update`, and
    /// folded here (F4).
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    SenderCounterUpdate { leg: LegOperand, amount: u64 },
    /// `InstantSenderAffirmationProof` — `execute_instant_settlement`, a flow
    /// this platform does not use.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    InstantSenderAffirmation { leg: LegOperand, amount: u64 },
    /// `InstantReceiverAffirmationProof` — the same flow's other half.
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    InstantReceiverAffirmation { leg: LegOperand, amount: u64 },
}

/// What an operation needs from the harvest to be replayed: the leg it acted on.
///
/// THE LEG COMES FROM OUR RECORDS, NOT THE CHAIN. `SettlementLegs` is cleaned up
/// at finalization, so for any SETTLED account the chain has forgotten the
/// ciphertext every one of these proofs is built against — and the harvest's
/// verbatim `SettlementCreated` payload is the only place it still exists.
///
/// The two moments read different sources and there is no contradiction between
/// them: at ACT time the settlement is live and the chain is authoritative; at
/// REPLAY time the chain has forgotten and the harvest is all there is.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LegOperand {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub settlement_ref: [u8; 32],
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub leg_id: u8,
    /// The leg ciphertext, as harvested.
    pub encrypted: Vec<u8>,
}

impl LegOperand {
    /// The reference and ciphertext this operation acted on, as the crate's types.
    fn decode(&self, index: usize) -> Result<(polymesh_dart::LegRef, polymesh_dart::LegEncrypted)> {
        // FULLY QUALIFIED, because `LegEncrypted` has its OWN inherent `decode`
        // that unwraps to the inner `LegEncryption` — a different thing entirely.
        // The unqualified call compiled to the wrong one.
        let encrypted =
            <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &self.encrypted[..])
                .with_context(|| format!("operation {index}: the harvested leg did not decode"))?;
        Ok((
            polymesh_dart::LegRef::new(
                polymesh_dart::SettlementRef(self.settlement_ref),
                self.leg_id,
            ),
            encrypted,
        ))
    }
}

impl Operation {
    /// The crate API this operation replays through. Used by the census guard
    /// and by the halt, so the accusation can name the letter it could not read.
    pub fn crate_api(&self) -> &'static str {
        match self {
            Operation::Mint { .. } => "AssetMintingProof",
            Operation::SenderAffirmation { .. } => "SenderAffirmationProof",
            Operation::ReceiverAffirmation { .. } => "ReceiverAffirmationProof",
            Operation::ReceiverClaim { .. } => "ReceiverClaimProof",
            Operation::SenderRevert { .. } => "SenderRevertAffirmationProof",
            Operation::ReceiverRevert { .. } => "ReceiverRevertAffirmationProof",
            Operation::SenderCounterUpdate { .. } => "SenderCounterUpdateProof",
            Operation::InstantSenderAffirmation { .. } => "InstantSenderAffirmationProof",
            Operation::InstantReceiverAffirmation { .. } => "InstantReceiverAffirmationProof",
        }
    }
}

/// EVERY STATE-ADVANCING API IN THE PINNED CRATE, enumerated rather than
/// designed — ruling 27.
///
/// Derived by reading `polymesh-dart@bbfb31e` for every public constructor that
/// takes `&mut AccountAssetState`, and RE-DERIVED at `406b834` (DART v1.0.0,
/// chain chore 7): the same nine — `src/bp/asset.rs:315` and the two macros'
/// eight at `src/bp/affirmation_proofs.rs` 291/313 and 734/756, with the
/// machinery at 104/123, 547/566 and `src/bp/mint_split.rs:59`. At the first
/// reading:
///
///   * `src/bp/asset.rs:268` — `AssetMintingProof::new`
///   * `src/bp/affirmation_proofs.rs` — eight types generated by the
///     `with_balance!` and `no_balance!` macros: SenderAffirmation,
///     ReceiverAffirmation, ReceiverClaim, SenderRevertAffirmation,
///     SenderCounterUpdate, ReceiverRevertAffirmation,
///     InstantSenderAffirmation, InstantReceiverAffirmation
///
/// Two further `&mut` sites are internal machinery of those same constructors —
/// `MintHostProtocol::init` (`src/bp/mint_split.rs:55`) and the macros' own
/// `HostProtocol::init` — not operations in their own right.
///
/// Account REGISTRATION is absent deliberately: `init_asset_state` CREATES a
/// state rather than advancing one, which is why replay begins there.
pub const CRATE_STATE_ADVANCING_APIS: [&str; 9] = [
    "AssetMintingProof",
    "SenderAffirmationProof",
    "ReceiverAffirmationProof",
    "ReceiverClaimProof",
    "SenderRevertAffirmationProof",
    "ReceiverRevertAffirmationProof",
    "SenderCounterUpdateProof",
    "InstantSenderAffirmationProof",
    "InstantReceiverAffirmationProof",
];

/// Rebuilds an account's state from the keys and the recorded operations.
///
/// Uses the crate's OWN transitions — each operation replays by building the
/// proof that produced it and taking its `&mut` advance, exactly as
/// `mint-audit` does. The proofs are built and discarded; nothing is
/// submitted and nothing reaches the chain. Reimplementing the transitions from the
/// crate's internals would be a hand-copy that agrees with itself while upstream
/// moves — rule 15's mirror, in Rust.
pub fn replay(
    keys: &crate::keys::ConfidentialKeys,
    did: &[u8; 32],
    on_chain_asset: polymesh_dart::AssetId,
    tree: &crate::chain::Replica,
    ops: &[Operation],
) -> Result<AccountAssetState> {
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
    use polymesh_dart::{AssetMintingProof, PolymeshLimits};

    let (mut state, _) = keys
        .inner()
        .init_asset_state(on_chain_asset, 0, did)
        .map_err(|e| anyhow::anyhow!("init the asset state for replay: {e:?}"))?;

    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    for (i, op) in ops.iter().enumerate() {
        // EVERY ARM REPLAYS THROUGH THE CRATE'S OWN CONSTRUCTOR. The proofs are
        // built and thrown away; only the `&mut` advance is wanted. Nothing is
        // submitted and nothing reaches the chain.
        match op {
            Operation::Mint { amount } => {
                let _discarded = AssetMintingProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng, keys.inner(), did, &mut state, tree, *amount
                )
                .map_err(|e| anyhow::anyhow!("replay operation {i} (mint {amount}): {e:?}"))?;
            }
            Operation::SenderAffirmation { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::SenderAffirmationProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    *amount,
                    &encrypted,
                    &mut state,
                    tree,
                )
                .map_err(|e| anyhow::anyhow!("replay operation {i} (sender affirmation): {e:?}"))?;
            }
            Operation::ReceiverAffirmation { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::ReceiverAffirmationProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    &encrypted,
                    *amount,
                    &mut state,
                    tree,
                )
                .map_err(|e| {
                    anyhow::anyhow!("replay operation {i} (receiver affirmation): {e:?}")
                })?;
            }
            Operation::ReceiverClaim { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::ReceiverClaimProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    *amount,
                    &encrypted,
                    &mut state,
                    tree,
                )
                .map_err(|e| anyhow::anyhow!("replay operation {i} (receiver claim): {e:?}"))?;
            }

            // THE RECEIVER'S REVERT FOLDS — ruling 47.
            //
            // It did not, and that was survivable only while a revert was the
            // LAST act of a settlement and the cache stayed warm:
            // `resolve_for_proof` reads the cache first and replays only on a
            // miss, which is why Sitting Four never met it. It stops being
            // survivable the moment a receiver revert is producible and the
            // account goes on to be used again — the next cache miss would halt
            // on history the chain has already accepted.
            //
            // NO BALANCE — `no_balance!`. The receiver never held the tokens, so
            // only the counter comes down. Since v1.0.0 the proof is handed the
            // leg's amount, which it ties to the leg without moving the balance.
            Operation::ReceiverRevert { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::ReceiverRevertAffirmationProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    &encrypted,
                    *amount,
                    &mut state,
                    tree,
                )
                .map_err(|e| anyhow::anyhow!("replay operation {i} (receiver revert): {e:?}"))?;
            }

            // THE SENDER'S REVERT FOLDS — ruling 49. `with_balance!`: the balance
            // goes back up by exactly what the affirmation took down and the
            // counter comes down by one, through the crate's own constructor
            // (`get_state_for_reversing_send`), as the live path does. Until
            // this arm existed a refused settlement whose sender was ours left
            // a history the next cache miss could not replay — survivable only
            // while the revert stayed the last act of the account's life.
            Operation::SenderRevert { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::SenderRevertAffirmationProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    *amount,
                    &encrypted,
                    &mut state,
                    tree,
                )
                .map_err(|e| anyhow::anyhow!("replay operation {i} (sender revert): {e:?}"))?;
            }

            // THE SENDER'S COUNTER UPDATE FOLDS — F4 (the PR 9 review, PR 9b).
            // `no_balance!`, and the same `get_state_for_decreasing_counter` the
            // receiver's revert takes: the counter comes down by one and the
            // balance does not move, through the crate's own constructor, as
            // `custody_act` builds it live. The variant carries the leg's amount
            // because v1.0.0's proof takes it (and the balance still does not
            // move); until then it carried none. Producible since PR 9 raised
            // `counter_update` at Executed, so an issuer's history holds one
            // after every completed settlement and the next cache miss —
            // Diverged, Unsealable or Absent — has to replay it. Ruling 49's
            // argument, one operation along.
            Operation::SenderCounterUpdate { leg, amount } => {
                let (leg_ref, encrypted) = leg.decode(i)?;
                let _discarded = polymesh_dart::SenderCounterUpdateProof::<
                    PolymeshLimits,
                    polymesh_dart::curve_tree::AccountTreeConfig,
                >::new(
                    &mut rng,
                    keys.inner(),
                    &leg_ref,
                    &encrypted,
                    *amount,
                    &mut state,
                    tree,
                )
                .map_err(|e| {
                    anyhow::anyhow!("replay operation {i} (sender counter update): {e:?}")
                })?;
            }

            // ENUMERATED, NOT FOLDABLE HERE — and that is a THIRD condition,
            // distinct from both of the other refusals that BLAME someone. (The
            // two WAITs in `state_for` — stale replica, unregistered account —
            // conclude nothing and blame nobody, which is why they are not in
            // this list.)
            //
            //   * this arm       — the letter IS in the alphabet and THIS BUILD
            //                      cannot replay it. Blames the build.
            //   * `UNKNOWN LETTER` — a crate API absent from the alphabet
            //                      entirely. Blames the alphabet, and
            //                      `the_alphabet_covers_the_crate` is what stops
            //                      it arising.
            //   * `INCOMPLETE HISTORY` — everything folded and the chain still
            //                      disagrees. Blames the watcher's record.
            //
            // Confusing them sends the debugger down the wrong road: the first is
            // a feature to write, the second a crate upgrade to absorb, the third
            // a gap in what we harvested.
            other => anyhow::bail!(
                "HALTED (RECOGNISED BUT NOT FOLDABLE): operation {i} is a {} — the alphabet \
                 names it, because it advances `AccountAssetState` in the pinned crate, and \
                 this build has no replay for it. This is NOT an incomplete history and NOT \
                 an unknown letter: the watcher recorded correctly and the alphabet is whole. \
                 The replay for {} has not been written.",
                other.crate_api(),
                other.crate_api()
            ),
        }
        // PROMOTED, BECAUSE REPLAY REPLAYS CONFIRMED HISTORY.
        //
        // A proof's advance lands in `pending_state`; `current_state` moves only
        // when `commit_pending_state` is called, which production does after
        // inclusion. Replay folds operations the chain has ALREADY accepted, so
        // each one is confirmed by construction. Omitting this leaves
        // `current_state` at the pre-operation value — whose leaf is in the
        // append-only tree but whose nullifier is published — so the rebuild
        // would be judged not-current and every replay would halt.
        let promoted = state
            .commit_pending_state()
            .map_err(|e| anyhow::anyhow!("promote replayed operation {i}: {e:?}"))?;
        anyhow::ensure!(
            promoted,
            "replay operation {i} left no pending state to promote — the transition did not advance the account"
        );
    }
    Ok(state)
}

/// Where a usable state came from. Reported so an operator can see a heal
/// happen rather than infer it from timing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// The cache held it and the chain agreed. The ordinary path.
    Cache,
    /// The cache could not be used, and replay produced a state the chain
    /// agrees with. A heal — logged, never silent, and never an error.
    Replay(CacheMiss),
}

#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub struct Resolved {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub state: AccountAssetState,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub source: Source,
}

/// DEBUG THAT CANNOT LEAK. `AccountAssetState` derives `Debug` and its fields
/// are the prover's secret openings — balance, `rho`, `randomness`. A derived
/// `Debug` here would put all of it into the first `{:?}` anyone reaches for in
/// a panic message or an error log, which is C8's boundary failing quietly at
/// the least convenient moment. So the state is named, never printed.
impl std::fmt::Debug for Resolved {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Resolved")
            .field("source", &self.source)
            .field("state", &"<withheld>")
            .finish()
    }
}

/// THE ONE WAY TO GET A PROVER STATE. Ruling 23, in a function.
///
/// The leaf is the arbiter at every step: the cache is used only when the chain
/// agrees, replay is accepted only when the chain agrees, and when neither
/// agrees the job HALTS rather than proving something false.
///
/// # Why the halt is loud, and not a retry — and the two questions asked first
///
/// Replay folds the operations we recorded. If its result is not the chain's
/// leaf, the chain saw an operation we did not — so the recorded history is
/// incomplete, and no number of retries adds the missing row. That is a finding
/// about the watcher, and it is reported as one.
///
/// It is reported as one ONLY after two probes refuse to conclude in its place
/// (ruling 50): a replica older than the cached state cannot judge that state,
/// and an account never registered for this asset has no leaf to reach. Each
/// says WAIT in its own words and blames nobody. Three of the four exits from a
/// failed `is_current` are therefore not findings at all.
#[allow(clippy::too_many_arguments)]
pub async fn state_for(
    db: &ChainDb,
    master: &EnvMasterSeed,
    keys: &crate::keys::ConfidentialKeys,
    did: &[u8; 32],
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    on_chain_asset: polymesh_dart::AssetId,
    tree: &crate::chain::Replica,
    spent: &dyn SpentNullifiers,
    registry: &dyn AccountAssetRegistry,
    ops: &[Operation],
) -> Result<Resolved> {
    let (account_key, _) = keys.public_key_bytes()?;

    let (miss, cached_at) =
        match read_cached(db, master, tenant_id, chain_asset_id, &account_key).await? {
            Ok(cached) => {
                if is_current(tree, spent, &cached.state).await? {
                    return Ok(Resolved {
                        state: cached.state,
                        source: Source::Cache,
                    });
                }
                (CacheMiss::Diverged, cached.observed_block)
            }
            Err(miss) => (miss, None),
        };

    // LOGGED, ALWAYS. A heal that happens silently is indistinguishable from a
    // cache that is working, and the difference is exactly what an operator
    // needs to see when divergence becomes frequent.
    eprintln!(
        "prover state: rebuilding by replay — asset {chain_asset_id}, {} ({} recorded operation(s))",
        miss.as_str(),
        ops.len()
    );

    let rebuilt = replay(keys, did, on_chain_asset, tree, ops)?;
    if !is_current(tree, spent, &rebuilt).await? {
        // BEFORE ACCUSING THE WATCHER, CHECK THE INSTRUMENT.
        //
        // The halt says "the chain saw an operation we did not record". That is a
        // serious claim and it sends someone hunting. It is only true if the tree
        // being consulted is at least as current as the state being judged — a
        // replica built BEFORE the cached state's operation landed cannot hold
        // that leaf, so both the cache and the rebuild look absent and the
        // mismatch "survives replay" for a reason that has nothing to do with the
        // watcher.
        //
        // Not reachable today: every caller builds a fresh replica at head and
        // writes the cache afterwards. It becomes reachable the moment the
        // watcher holds one replica across a range of blocks, which is the next
        // thing built — so the check goes in with the halt rather than after the
        // first false alarm (rule 14's cost).
        use polymesh_dart::curve_tree::CurveTreeLookup as _;
        let tree_block = tree
            .get_block_number()
            .map_err(|e| anyhow::anyhow!("the replica's block number: {e:?}"))?;
        if let Some(cached_at) = cached_at {
            if i64::from(tree_block) < cached_at {
                anyhow::bail!(
                    "the replica is at block {tree_block} and the cached state was written \
                     against block {cached_at} — this replica is too old to judge that state, \
                     so no conclusion is drawn. Rebuild the replica and retry; this is a WAIT, \
                     not a finding about the watcher."
                );
            }
        }

        // BEFORE ACCUSING THE WATCHER, ASK WHETHER THERE WAS EVER A LEAF TO
        // REACH — ruling 50(b).
        //
        // An account that was never registered for this asset has NO leaf in the
        // tree, so a replay of its (correctly empty) history reaches a state whose
        // commitment is nowhere, and `is_current` says false. Read as "the chain
        // saw an operation we did not record", that is a false accusation: the
        // watcher recorded everything, and the missing thing is an act nobody has
        // performed yet. Measured live at the founder's checkpoint — an investor
        // whose account `register_accounts` had registered, for an asset
        // `register_account_assets` had never been run against.
        //
        // Only the chain's answer decides (ruling 45): an unreadable probe judges
        // nothing and says so, as the too-old-replica branch above does.
        match registry.probe(&account_key, on_chain_asset).await? {
            Registration::NotRegistered => anyhow::bail!(
                "HALTED: account 0x{} is not registered for asset {on_chain_asset} — \
                 register_account_assets has never been submitted for it; this is a \
                 precondition, not a watcher finding. The receiver-side runners perform \
                 that registration before their first proof (ruling 50); a hand act that \
                 reaches here has skipped it.",
                hex::encode(&account_key)
            ),
            Registration::Unreadable(why) => anyhow::bail!(
                "could not ask the chain whether account 0x{} is registered for asset \
                 {on_chain_asset} ({why}) — the rebuild is not judged, so no conclusion is \
                 drawn about the watcher. Retry; this is a WAIT, not a finding.",
                hex::encode(&account_key)
            ),
            Registration::Registered => {}
        }

        // NOT A RETRY. See the doc comment: a mismatch that survives replay is
        // an unrecorded operation, and the next attempt replays the same
        // incomplete history to the same wrong answer.
        anyhow::bail!(
            "HALTED: the prover state for chain asset {chain_asset_id} could not be rebuilt — \
             replaying {} recorded operation(s) does not reach the account's current state on chain \
             (cache: {}). The chain has seen an operation this service did not record; \
             the watcher's history is incomplete. This is a finding, not a transient fault.",
            ops.len(),
            miss.as_str()
        );
    }

    // Refreshed only once the chain has AGREED with the rebuilt state, so a bad
    // rebuild can never be written back as the new truth.
    write_cached(
        db,
        master,
        tenant_id,
        chain_asset_id,
        &account_key,
        &rebuilt,
        None,
    )
    .await?;

    Ok(Resolved {
        state: rebuilt,
        source: Source::Replay(miss),
    })
}

/// The production `SpentNullifiers` — the storage read the trait stands for.
pub struct ChainNullifiers<'a>(pub &'a crate::Api);

#[async_trait::async_trait]
impl SpentNullifiers for ChainNullifiers<'_> {
    async fn is_spent(&self, nullifier: &polymesh_dart::AccountStateNullifier) -> Result<bool> {
        use codec::{Decode, Encode};
        // Crossing the prover/chain type boundary the way the replica build
        // does — by SCALE, never by transmuting a look-alike. The two crates
        // define these types independently and only the encoding is contracted.
        let key = Decode::decode(&mut &nullifier.encode()[..])
            .context("the nullifier as the chain's own type")?;
        let found = self
            .0
            .query()
            .confidential_assets()
            .account_state_commitment_nullifiers(key)
            .await
            .context("read the account state commitment nullifiers")?;
        Ok(found.is_some())
    }
}

/// THE ALPHABET IS AS LONG AS THE CRATE'S — ruling 27's census.
///
/// Reads the PINNED CRATE'S SOURCE for every public constructor that takes
/// `&mut AccountAssetState` and asserts our alphabet covers all of them. A crate
/// upgrade that adds a state-advancing API reddens this, rather than silently
/// leaving our vocabulary a letter short against theirs — and a vocabulary short
/// a letter fires the halt on a COMPLETE history, blaming the watcher for a gap
/// that is ours.
///
/// It reads the crate rather than a list of the crate: the roster is derived
/// every run from the source that actually builds.
#[cfg(test)]
fn crate_state_advancing_apis() -> Result<Vec<String>> {
    // The pinned checkout, found from the build's own dependency path rather
    // than hardcoded — a literal would drift from `Cargo.toml`'s rev.
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(|p| p.parent())
        .map(|p| p.join("target"))
        .context("locate the build directory")?;
    let _ = root;

    let checkouts = std::path::Path::new(
        &std::env::var("CARGO_HOME")
            .unwrap_or_else(|_| format!("{}/.cargo", std::env::var("HOME").unwrap_or_default())),
    )
    .join("git/checkouts");
    let mut dart: Option<std::path::PathBuf> = None;
    for entry in std::fs::read_dir(&checkouts).context("read cargo git checkouts")? {
        let path = entry?.path();
        if !path
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with("polymesh-dart-"))
        {
            continue;
        }
        for rev in std::fs::read_dir(&path)? {
            let rev = rev?.path();
            if rev.join("src/bp/affirmation_proofs.rs").exists() {
                dart = Some(rev);
            }
        }
    }
    let dart = dart.context(
        "the pinned polymesh-dart checkout was not found — this census cannot read the crate \
         it is supposed to be checking, and a census that reads nothing agrees with everything",
    )?;

    let mut found = Vec::new();

    // The macro-generated proofs: every `split_proof:` in the macro invocations.
    let macros = std::fs::read_to_string(dart.join("src/bp/affirmation_proofs.rs"))?;
    for line in macros.lines() {
        let line = line.trim();
        if let Some(name) = line.strip_prefix("split_proof:") {
            let name = name.trim().trim_end_matches(',');
            // The macro DEFINITION carries `$SplitProof:ident`; only invocations
            // name a real type.
            if !name.starts_with('$') {
                found.push(name.to_string());
            }
        }
    }

    // The non-macro constructor: `AssetMintingProof::new` in asset.rs.
    let asset = std::fs::read_to_string(dart.join("src/bp/asset.rs"))?;
    if asset.contains("account_asset: &mut AccountAssetState") {
        found.push("AssetMintingProof".to_string());
    }

    found.sort();
    found.dedup();
    Ok(found)
}

/// THE CHAIN OF CUSTODY, END TO END — ruling 23's production caller.
///
/// Scope from the rows, history from the harvest, opening from the mint record,
/// state from the fold, and — the caller's job — proof from the state, cache
/// only after the chain says yes.
///
/// # Why this is one function
///
/// Every step depends on the one before, and each has a distinct failure that
/// must not be confused with its neighbours: a missing scope is a settlement we
/// never raised, an unreadable history is our record's fault, an unfoldable
/// letter is this build's, and a state the chain does not recognise is the
/// watcher's. Spread across call sites, those four collapse into "it didn't
/// work". Together, each one names itself.
///
/// # What it deliberately does NOT do
///
/// It does not write the cache. The advance a proof makes is provisional until
/// inclusion, so the cache is written by the caller AFTER the chain has
/// confirmed — per step, never in a batch. That is the single discipline ruling
/// 23 exists to protect, and putting it here would hide it inside a resolve.
#[allow(clippy::too_many_arguments)]
pub async fn resolve_for_proof(
    db: &ChainDb,
    master: &EnvMasterSeed,
    account: &crate::keys::ConfidentialKeys,
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &crate::watcher::SeatCatalogue,
    did: &[u8; 32],
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    on_chain_asset: polymesh_dart::AssetId,
    tree: &crate::chain::Replica,
    spent: &dyn SpentNullifiers,
    registry: &dyn AccountAssetRegistry,
    is_issuer: bool,
) -> Result<Resolved> {
    let ops = operations_for(
        db,
        account,
        seat,
        catalogue,
        tenant_id,
        chain_asset_id,
        is_issuer,
    )
    .await?;

    // 4 — THE STATE, from the fold — cache first, replay if the chain disagrees,
    //     halt if replay cannot reach it.
    let resolved = state_for(
        db,
        master,
        account,
        did,
        tenant_id,
        chain_asset_id,
        on_chain_asset,
        tree,
        spent,
        registry,
        &ops,
    )
    .await?;
    Ok(resolved)
}

/// THE ACCOUNT'S RECORDED HISTORY — steps 1 to 3, and nothing that writes.
///
/// Extracted from `resolve_for_proof` so a READ-ONLY caller can have the same
/// operations without the fold that persists them (ruling 39). `state_for`
/// writes the cache on a heal, which is right for a prover and wrong for a
/// reader; everything before it only reads.
///
/// One definition because two callers need it, and two copies of the scope query
/// would agree with each other forever.
///
/// # One asset's history (chain chore 6)
///
/// An account's state is per asset, so its history is too. The scope names the
/// asset by the settlement's row (`chain_asset_id`), and `history_for` checks
/// each opened leg against the asset as the chain names it — read here from the
/// chain asset's own row, so the two can never disagree. Until 11 November the
/// scope was every settlement the tenant held, and attribution was by party
/// alone: an investor in two assets had the first's operations replayed into
/// the second's state, and the crate refused (*Asset-id mismatch between leg
/// config and account state*, the founder's console at R2a's walk). Every test
/// before it gave an account one asset, which is why none could see it.
///
/// A settlement whose legs span two assets of ours is in scope only for the
/// asset its row names (the ingest names it after the first leg that opens):
/// there the per-leg check keeps the other asset's legs out, and for the other
/// asset the settlement is out of scope. No runner acts on such a settlement
/// today — each takes the row's one asset for every leg — and the day one does,
/// the scope must name each leg's asset rather than the row's.
pub async fn operations_for(
    db: &ChainDb,
    account: &crate::keys::ConfidentialKeys,
    seat: &polymesh_dart::EncryptionKeyPair,
    catalogue: &crate::watcher::SeatCatalogue,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    is_issuer: bool,
) -> Result<Vec<Operation>> {
    // 1 — SCOPE, from our own rows. Which settlements could this account appear
    //     in at all: this tenant's, IN THIS ASSET. Caller-supplied scope is what
    //     keeps the assembly from sweeping every settlement we hold to answer one
    //     account's question about one asset. And the asset as the chain names
    //     it, from the same row — one source, never a second argument that could
    //     name another asset (chain chore 6's review).
    let (rows, on_chain) = db
        .with_tenant(tenant_id, move |tx| {
            Box::pin(async move {
                let on_chain: Option<Option<i64>> =
                    sqlx::query_scalar("select on_chain_asset_id from chain_assets where id = $1")
                        .bind(chain_asset_id)
                        .fetch_optional(&mut **tx)
                        .await
                        .context("read the chain asset's on-chain id")?;
                let rows: Vec<(Vec<u8>,)> = sqlx::query_as(
                    "select cs.settlement_ref
                       from chain_settlements cs
                       join chain_settlement_legs l
                         on l.tenant_id = cs.tenant_id and l.settlement_id = cs.id
                      where cs.settlement_ref is not null
                        and cs.chain_asset_id = $1",
                )
                .bind(chain_asset_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlements this account could appear in")?;
                Ok((rows, on_chain.flatten()))
            })
        })
        .await?;
    let Some(on_chain) = on_chain else {
        anyhow::bail!(
            "chain asset {chain_asset_id} has no on-chain id — its burst never reached \
             create_asset, so no settlement of it can have a history to gather"
        );
    };
    let on_chain_asset = crate::widths::asset_id(on_chain)?;
    let scope: Vec<[u8; 32]> = rows
        .into_iter()
        .filter_map(|(r,)| <[u8; 32]>::try_from(r.as_slice()).ok())
        .collect();

    // 2 — THE OPENING, from the mint record (ruling 28) and only for an issuer.
    //     An investor never mints, so its history is wholly harvest-derived.
    let opening = if is_issuer {
        opening_for(db, tenant_id, chain_asset_id).await?
    } else {
        None
    };

    // 3 — THE HISTORY, from the harvest, attributed by decrypted parties and by
    //     the asset each leg opens to.
    let (_account_key, account_enc) = account.public_key_bytes()?;
    history_for(
        db,
        seat,
        catalogue,
        &account_enc,
        on_chain_asset,
        &scope,
        opening,
    )
    .await
}

/// WRITES THE CACHE, AFTER THE CHAIN HAS SAID YES.
///
/// The last link, and the one that must not move. A proof's advance lands in
/// `pending_state`; this promotes it and seals the result — and it is called
/// only once inclusion is confirmed, per step.
///
/// Written after rather than before for a reason that has been measured: #115's
/// window loses a submission's acknowledgement without losing the submission, so
/// a cache written at build time can be AHEAD of the chain, which no check can
/// heal — the state is real, the chain has not seen it, and nothing local knows
/// which. Written after, the worst case is BEHIND, and behind is exactly what
/// the leaf-and-nullifier check heals by replay.
pub async fn commit_after_inclusion(
    db: &ChainDb,
    master: &EnvMasterSeed,
    account: &crate::keys::ConfidentialKeys,
    tenant_id: Uuid,
    chain_asset_id: Uuid,
    state: &mut AccountAssetState,
    block: i64,
) -> Result<()> {
    anyhow::ensure!(
        state
            .commit_pending_state()
            .map_err(|e| anyhow::anyhow!("promote the confirmed advance: {e:?}"))?,
        "there was no pending advance to promote — this state did not come from a proof \
         that was just submitted, and caching it would record a step that never happened"
    );
    let (account_key, _) = account.public_key_bytes()?;
    write_cached(
        db,
        master,
        tenant_id,
        chain_asset_id,
        &account_key,
        state,
        Some(block),
    )
    .await
}

#[cfg(test)]
/// THE PROVER'S CACHE, AND THE LEAF THAT ARBITRATES IT — ruling 23.
//
/// Seventeen tests. The four ruled by name are cache-hit, stale-cache heal,
/// cold-start replay, and the mismatch that survives replay and halts; the rest
/// are the refusals, folds and alphabet guards added since — a census that had
/// said "four" through twelve of them. Network-free (C54): the
/// chain is an in-memory account tree plus a set of published nullifiers, which
/// is exactly the pair the production check reads.
//
/// # What "the chain advanced" means here, and why it is two things
//
/// `AccountLeaves` is immutable — leaves are never removed — so advancing the
/// chain past a state is NOT "its leaf went away". It is: the successor's leaf
/// is inserted, AND the predecessor's nullifier is published. A test that only
/// did the first would leave the stale cache passing a presence check forever,
/// and the stale-cache test could not go red.
mod tests {
    use super::*;
    use std::collections::HashSet;

    use crate::chain::Replica;
    use crate::db::ChainDb;
    use crate::keys::{EnvMasterSeed, MasterKeySource as _};
    use codec::Encode;

    const MASTER: &str = "1111111111111111111111111111111111111111111111111111111111111111";
    const DID: [u8; 32] = [7u8; 32];
    const ASSET: u32 = 4242;
    const MINTED: u64 = 5_000;

    fn urls() -> Option<(String, String)> {
        crate::gate::database_urls().map(|u| (u.chain, u.owner))
    }

    /// The chain's nullifier set, in memory. `insert` is "this state was spent".
    #[derive(Default)]
    struct Published(HashSet<Vec<u8>>);

    impl Published {
        fn publish(&mut self, state: &polymesh_dart::AccountAssetState) {
            self.0.insert(
                state
                    .current_state
                    .nullifier()
                    .expect("a nullifier")
                    .encode(),
            );
        }
    }

    #[async_trait::async_trait]
    impl SpentNullifiers for Published {
        async fn is_spent(&self, n: &polymesh_dart::AccountStateNullifier) -> anyhow::Result<bool> {
            Ok(self.0.contains(&n.encode()))
        }
    }

    /// A REGISTRY THAT SAYS ONE THING — ruling 50(b)'s probe, answered by the
    /// test. `state_for` only ever ASKS; registering is the runners' act, and a
    /// `state_for` that reached `register` would be judging by doing.
    struct Says(Registration);

    #[async_trait::async_trait]
    impl AccountAssetRegistry for Says {
        async fn probe(&self, _: &[u8], _: u32) -> anyhow::Result<Registration> {
            Ok(self.0.clone())
        }

        async fn register(
            &self,
            _: &crate::config::Config,
            _: &EnvMasterSeed,
            _: &crate::keys::DerivationLabel,
            _: u32,
        ) -> anyhow::Result<crate::burst::Evidence> {
            anyhow::bail!("state_for judges; it never registers")
        }
    }

    fn insert_leaf(tree: &mut Replica, state: &polymesh_dart::AccountAssetState) {
        let leaf = state
            .current_commitment()
            .expect("a commitment")
            .as_leaf_value()
            .expect("a leaf value");
        tree.insert(leaf).expect("insert the leaf");
    }

    /// FIXTURES PER TEST — `n` separates tenant, asset, slug, on-chain id and key
    /// bytes, every one of which is globally unique somewhere in the schema. Cargo
    /// runs a file's tests concurrently and shared fixtures race.
    fn ids(n: u8) -> (String, String, String) {
        let f = |slot: u8| format!("c0ffee00-{n:04}-4000-8000-{slot:012}");
        (f(1), f(2), f(3))
    }

    async fn seed(owner: &sqlx::PgPool, n: u8) -> (String, uuid::Uuid) {
        let (tenant, entity, asset) = ids(n);
        // SWEPT BY PREFIX, BROADER THAN WHAT IS PLANTED (rule 3) — a sweep keyed on
        // exactly what a test creates can only ever catch a failed DELETE.
        for t in [
            "chain_account_states",
            // The recorded-mint reader test plants one; FK'd to chain_assets.
            "chain_evidence",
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
        sqlx::query("insert into tenants (id, name, slug) values ($1::uuid,'Cache Co',$2)")
            .bind(&tenant)
            .bind(format!("cache-23-{n}"))
            .execute(owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
             values ($1::uuid,$2::uuid,'Cache Ltd','company','GB',$3)")
            .bind(&entity).bind(&tenant).bind(format!("CACHE{n:03}"))
            .execute(owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Cache Ordinaries','equity_share',5000)")
            .bind(&asset).bind(&tenant).bind(&entity)
            .execute(owner).await.expect("asset");
        let chain_asset: uuid::Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
             values ($1::uuid,$2::uuid,$3,5000,'complete',$4) returning id")
            .bind(&tenant).bind(&asset).bind(format!("ZZCACHE{n:03}"))
            .bind(700 + n as i64)
            .fetch_one(owner).await.expect("chain asset");
        (tenant, chain_asset)
    }

    /// The world a test operates on: keys, a tree holding the account's committed
    /// leaf, and the nullifiers published so far.
    struct World {
        keys: crate::keys::ConfidentialKeys,
        tree: Replica,
        published: Published,
        initial: polymesh_dart::AccountAssetState,
    }

    fn world(n: u8) -> World {
        // BEFORE ANY PROOF WORK — these tests are what exposed the rayon deadlock.
        crate::warm_dart_parameters();
        let master = EnvMasterSeed::new(MASTER.into());
        let keys = master
            .confidential(&crate::keys::DerivationLabel::issuer(&format!("cache-{n}")))
            .expect("confidential keys");
        let mut tree = Replica::new(1).expect("an account tree");
        let (initial, _) = keys
            .inner()
            .init_asset_state(ASSET, 0, &DID)
            .expect("the registered state");
        insert_leaf(&mut tree, &initial);
        World {
            keys,
            tree,
            published: Published::default(),
            initial,
        }
    }

    /// Advances the world by one confirmed mint: the successor's leaf is
    /// inserted and the predecessor's nullifier is published. BOTH halves, for
    /// the reason in this module's header.
    fn mint_lands(w: &mut World) -> AccountAssetState {
        let after = replay(
            &w.keys,
            &DID,
            ASSET,
            &w.tree,
            &[Operation::Mint { amount: MINTED }],
        )
        .expect("replay the mint");
        insert_leaf(&mut w.tree, &after);
        w.published.publish(&w.initial);
        after
    }

    async fn dbs(n: u8) -> Option<(ChainDb, String, uuid::Uuid)> {
        let (chain_url, owner_url) = urls()?;
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let (tenant, chain_asset) = seed(&owner, n).await;
        let db = ChainDb::connect(&chain_url)
            .await
            .expect("connect as fiamora_chain");
        Some((db, tenant, chain_asset))
    }

    /// COLD START — no row at all. Replay rebuilds, the chain agrees, the cache
    /// is refreshed. The path every account takes exactly once.
    #[tokio::test]
    async fn a_cold_start_rebuilds_by_replay() {
        let Some((db, tenant, chain_asset)) = dbs(1).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let w = world(1);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();

        let got = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &[],
        )
        .await
        .expect("a cold start resolves");

        assert_eq!(got.source, Source::Replay(CacheMiss::Absent));
        assert_eq!(
            got.state.current_commitment().unwrap().encode(),
            w.initial.current_commitment().unwrap().encode(),
            "replaying no operations must reproduce the registered state"
        );
        // AND IT REFRESHED THE CACHE — otherwise every use is a cold start and
        // the table is decoration.
        let cached = read_cached(
            &db,
            &master,
            tenant_id,
            chain_asset,
            &w.keys.public_key_bytes().unwrap().0,
        )
        .await
        .expect("read back");
        assert!(cached.is_ok(), "the rebuild must be written back");
    }

    /// RULING 39 — A READER DERIVES ON `Absent` AND WRITES NOTHING.
    ///
    /// # The reading that could not be taken
    ///
    /// The cache is written only by `commit_after_inclusion`, so before an
    /// account's FIRST affirmation there is no row and `sender-state` printed
    /// "balance: UNKNOWN … this reader does not build one, deliberately". That
    /// deliberateness was right about the CACHE and wrong about the ANSWER: R0,
    /// the baseline C41's arc measures against, was unreachable.
    ///
    /// # What this asserts
    ///
    /// The exact path the reader now takes on `Absent` — `operations_for` to
    /// read the history, `replay` to fold it IN MEMORY — and then the property
    /// that makes it a measurement rather than a mutation: `chain_account_states`
    /// holds exactly as many rows after as before.
    ///
    /// The decisive comparison is against `state_for`, which answers the same
    /// question and DOES write. Both are run here, in that order, so the
    /// assertion is not "nothing wrote" in the abstract but "this path does not
    /// write where the prover's path does".
    ///
    /// # What it does not cover, stated rather than implied
    ///
    /// `sender_state` itself dials a node — `BurstContext::open`,
    /// `build_account_replica` — so the command end to end is the walkthrough's.
    /// What is deterministic is the assembly it performs, and that is what runs
    /// here.
    #[tokio::test]
    async fn a_reader_derives_an_absent_state_and_persists_nothing() {
        let Some((db, tenant, chain_asset)) = dbs(9).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let w = world(9);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let account_key = w.keys.public_key_bytes().unwrap().0;

        // COLD, and asserted so — a warm cache would make the whole test vacuous.
        assert!(
            read_cached(&db, &master, tenant_id, chain_asset, &account_key)
                .await
                .expect("read back")
                .is_err(),
            "this test is about the Absent path; a cached row would bypass it"
        );
        // COUNTED INSIDE THE TENANT. `chain_account_states` is FORCE-RLS'd, so
        // an un-contexted count returns 0 no matter what the table holds — the
        // silent-empty hazard, and the first draft of this test counted that way
        // and passed vacuously at 0 == 0. The prover contrast below is what
        // exposed it.
        async fn rows(db: &ChainDb, tenant_id: Uuid) -> i64 {
            db.with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let n: i64 = sqlx::query_scalar("select count(*) from chain_account_states")
                        .fetch_one(&mut **tx)
                        .await?;
                    Ok(n)
                })
            })
            .await
            .expect("count chain_account_states")
        }
        let before = rows(&db, tenant_id).await;

        // THE READER'S PATH: read the history, fold it in memory. No `state_for`.
        let seat = {
            use crate::keys::MasterKeySource as _;
            EnvMasterSeed::new(MASTER.into())
                .confidential(&crate::keys::DerivationLabel::platform_tier0())
                .expect("seat")
        };
        let catalogue = crate::watcher::seat_catalogue(&db)
            .await
            .expect("catalogue");
        let ops = operations_for(
            &db,
            &w.keys,
            &seat.inner().enc,
            &catalogue,
            tenant_id,
            chain_asset,
            true,
        )
        .await
        .expect("the recorded history reads");
        let derived = replay(&w.keys, &DID, ASSET, &w.tree, &ops).expect("the fold");

        assert_eq!(
            derived.current_commitment().unwrap().encode(),
            w.initial.current_commitment().unwrap().encode(),
            "with no recorded operations the fold reproduces the registered state — \
             the baseline R0 needs"
        );

        let after = rows(&db, tenant_id).await;
        assert_eq!(
            after, before,
            "A MEASUREMENT THAT MUTATES ITS SUBJECT IS NOT ONE — deriving a state must \
             leave chain_account_states exactly as it found it"
        );

        // THE CONTRAST THAT GIVES THE ASSERTION ITS MEANING. `state_for` answers
        // the same question and WRITES; if it did not, "after == before" would
        // hold for a path that simply never had the chance to persist.
        state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &ops,
        )
        .await
        .expect("the prover's path resolves");
        let after_prover = rows(&db, tenant_id).await;
        assert_eq!(
            after_prover,
            before + 1,
            "the prover's path DOES write — which is what makes the reader's silence a \
             property rather than an accident"
        );
    }

    /// CACHE HIT — the row is there and the chain agrees. The ordinary path,
    /// and the one that must NOT replay.
    #[tokio::test]
    async fn a_warm_cache_is_used() {
        let Some((db, tenant, chain_asset)) = dbs(2).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let w = world(2);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let key = w.keys.public_key_bytes().unwrap().0;
        write_cached(
            &db,
            &master,
            tenant_id,
            chain_asset,
            &key,
            &w.initial,
            Some(1),
        )
        .await
        .expect("seed the cache");

        let got = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &[],
        )
        .await
        .expect("a warm cache resolves");

        assert_eq!(
            got.source,
            Source::Cache,
            "a fresh cache must be used as-is"
        );
    }

    /// STALE CACHE — the chain moved on and the cache did not. The heal: replay
    /// past the divergence and proceed, without an error and without a stop.
    ///
    /// THIS IS THE MUTATION TARGET. Trusting the cache without the currency
    /// check turns this into `Source::Cache` and the assertion goes red.
    #[tokio::test]
    async fn a_stale_cache_heals_by_replay() {
        let Some((db, tenant, chain_asset)) = dbs(3).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let mut w = world(3);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let key = w.keys.public_key_bytes().unwrap().0;

        // The cache is seeded with the PRE-mint state, then the mint lands.
        write_cached(
            &db,
            &master,
            tenant_id,
            chain_asset,
            &key,
            &w.initial,
            Some(1),
        )
        .await
        .expect("seed the stale cache");
        let expected = mint_lands(&mut w);

        let got = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &[Operation::Mint { amount: MINTED }],
        )
        .await
        .expect("a stale cache heals rather than failing");

        assert_eq!(
            got.source,
            Source::Replay(CacheMiss::Diverged),
            "the stale cache must be detected and replayed past"
        );
        assert_eq!(
            got.state.current_commitment().unwrap().encode(),
            expected.current_commitment().unwrap().encode(),
            "the healed state must be the one the chain holds"
        );
        // THE STALE ROW IS GONE, replaced by the healed one — a heal that does
        // not refresh heals again on every single use.
        let back = read_cached(&db, &master, tenant_id, chain_asset, &key)
            .await
            .expect("read back")
            .expect("a row");
        assert_eq!(
            back.state.current_commitment().unwrap().encode(),
            expected.current_commitment().unwrap().encode(),
        );
    }

    /// THE MISMATCH THAT SURVIVES REPLAY — the chain has an operation we never
    /// recorded, so the rebuild lands somewhere the chain does not recognise.
    ///
    /// HALTS. It is not retried, because replaying the same incomplete history
    /// reaches the same wrong answer, and it is not proved-anyway, because the
    /// proof would be built on a state the chain has already moved past.
    #[tokio::test]
    async fn a_mismatch_that_survives_replay_halts() {
        // THE GENUINE CASE: the chain says the account IS registered for the
        // asset (ruling 50b), so the missing leaf can only be missing history.
        let Some((db, tenant, chain_asset)) = dbs(4).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let mut w = world(4);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let _ = mint_lands(&mut w);

        // The mint HAPPENED on chain and is absent from the operation list —
        // exactly the incomplete-history condition the watcher exists to prevent.
        let err = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &[],
        )
        .await
        .expect_err("an unrecorded operation must halt");

        let text = format!("{err}");
        assert!(
            text.contains("HALTED"),
            "the halt must announce itself: {text}"
        );
        assert!(
            text.contains("watcher"),
            "and name where the missing history belongs: {text}"
        );
    }

    /// RULING 50(b) — THE HALT NAMES ITS PRECONDITION.
    ///
    /// The same evidence as the test above — an empty operation list, a tree the
    /// rebuilt state cannot be found in — but the chain says this account was
    /// never registered for the asset. Then there is no missing history to
    /// accuse the watcher of: the leaf the replay is looking for was never
    /// inserted, because the act that inserts it (`register_account_assets`) has
    /// not been performed. Measured live on 085f651, where exactly this case
    /// wore the message above's clothes and sent the founder hunting the watcher.
    #[tokio::test]
    async fn an_unregistered_account_halts_on_its_precondition_not_the_watcher() {
        let Some((db, tenant, chain_asset)) = dbs(6).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let mut w = world(6);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let _ = mint_lands(&mut w);

        let err = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::NotRegistered),
            &[],
        )
        .await
        .expect_err("an unregistered account cannot be judged");

        let text = format!("{err}");
        assert!(text.contains("HALTED"), "it is still a halt: {text}");
        assert!(
            text.contains("is not registered for asset"),
            "and it names the precondition: {text}"
        );
        assert!(
            text.contains("precondition, not a watcher finding"),
            "and says which kind of thing it is: {text}"
        );
        assert!(
            !text.contains("watcher's history is incomplete"),
            "and does NOT accuse the watcher: {text}"
        );
    }

    /// RULING 50(b), THE THIRD ANSWER — AN UNREADABLE PROBE IS A WAIT (ruling 45).
    ///
    /// No conclusion about the watcher is drawn from a chain that could not be
    /// asked. Neither message fires; what fires says "retry", and carries the
    /// reason the chain gave.
    #[tokio::test]
    async fn an_unreadable_registration_probe_is_a_wait_not_a_halt() {
        let Some((db, tenant, chain_asset)) = dbs(7).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let mut w = world(7);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let _ = mint_lands(&mut w);

        let err = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Unreadable("the node is away".into())),
            &[],
        )
        .await
        .expect_err("an unanswerable probe must refuse to conclude");

        let text = format!("{err}");
        assert!(text.contains("WAIT"), "it must say retry: {text}");
        assert!(
            text.contains("the node is away"),
            "and carry the chain's reason: {text}"
        );
        assert!(
            !text.contains("HALTED"),
            "and must NOT halt on evidence it does not have: {text}"
        );
    }

    /// RULING 49 — THE SENDER'S REVERT FOLDS: mint → sender affirm → sender
    /// revert replays to (minted, 0).
    ///
    /// In memory, network-free, through the crate's own constructors. Each
    /// intermediate leaf is inserted into the tree before the next step, as the
    /// live replica would hold it; the fold is recomputed from the registered
    /// state each time, which is what proves the transitions are deterministic —
    /// replay depends on exactly that.
    #[test]
    fn a_sender_revert_folds_the_amount_back() {
        use codec::Encode as _;
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        let mut w = world(40);
        let master = EnvMasterSeed::new(MASTER.into());
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let receiver = master
            .confidential(&crate::keys::DerivationLabel::investor("r49-receiver"))
            .expect("a receiver");

        // The leg the sender affirmed and then withdrew from.
        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc])
            .expect("asset state");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        const AMOUNT: u64 = 400;
        let (_, encrypted, _) = Leg::new(
            w.keys.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");
        let leg = LegOperand {
            settlement_ref: [9u8; 32],
            leg_id: 0,
            encrypted: encrypted.encode(),
        };

        // Step by step, so the tree holds each leaf the next proof needs.
        let mint = Operation::Mint { amount: MINTED };
        let affirm = Operation::SenderAffirmation {
            leg: leg.clone(),
            amount: AMOUNT,
        };
        let revert = Operation::SenderRevert {
            leg,
            amount: AMOUNT,
        };

        let after_mint =
            replay(&w.keys, &DID, ASSET, &w.tree, std::slice::from_ref(&mint)).expect("mint");
        insert_leaf(&mut w.tree, &after_mint);
        let after_affirm = replay(
            &w.keys,
            &DID,
            ASSET,
            &w.tree,
            &[mint.clone(), affirm.clone()],
        )
        .expect("mint, then affirm");
        assert_eq!(
            (
                after_affirm.current_state.balance,
                after_affirm.current_state.counter
            ),
            (MINTED - AMOUNT, 1),
            "the affirmation took the amount down and the counter up"
        );
        insert_leaf(&mut w.tree, &after_affirm);

        let after_revert = replay(&w.keys, &DID, ASSET, &w.tree, &[mint, affirm, revert])
            .expect("the sender revert must fold — ruling 49");
        assert_eq!(
            (
                after_revert.current_state.balance,
                after_revert.current_state.counter
            ),
            (MINTED, 0),
            "the revert puts back exactly what the affirmation took, and the counter comes down"
        );
    }

    /// F4 (the PR 9 review, confirmed) — THE SENDER'S COUNTER UPDATE FOLDS.
    ///
    /// Producible since PR 9 raised `counter_update` at Executed, so an issuer's
    /// history holds one after every completed settlement, and the next cache
    /// miss has to replay it. Ruling 49's argument, one operation along. The
    /// revert fold test's shape step for step; three assertions: the fold
    /// succeeds (red on c372aa1 with the HALTED line naming
    /// `SenderCounterUpdateProof`), the state reads the pair only a counter
    /// update produces, and the fold's leaf is byte-equal to the leaf the live
    /// constructor — the one `custody_act` submits — builds from the same
    /// state (§5(b): the measured constructor pinned against the new fold).
    #[test]
    fn a_sender_counter_update_folds_the_counter_down() {
        use codec::Encode as _;
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        let mut w = world(41);
        let master = EnvMasterSeed::new(MASTER.into());
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let receiver = master
            .confidential(&crate::keys::DerivationLabel::investor("f4-receiver"))
            .expect("a receiver");

        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc])
            .expect("asset state");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        const AMOUNT: u64 = 400;
        let (_, encrypted, _) = Leg::new(
            w.keys.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");
        let leg = LegOperand {
            settlement_ref: [10u8; 32],
            leg_id: 0,
            encrypted: encrypted.encode(),
        };

        let mint = Operation::Mint { amount: MINTED };
        let affirm = Operation::SenderAffirmation {
            leg: leg.clone(),
            amount: AMOUNT,
        };
        let update = Operation::SenderCounterUpdate {
            leg: leg.clone(),
            amount: AMOUNT,
        };

        let after_mint =
            replay(&w.keys, &DID, ASSET, &w.tree, std::slice::from_ref(&mint)).expect("mint");
        insert_leaf(&mut w.tree, &after_mint);
        let after_affirm = replay(
            &w.keys,
            &DID,
            ASSET,
            &w.tree,
            &[mint.clone(), affirm.clone()],
        )
        .expect("mint, then affirm");
        assert_eq!(
            (
                after_affirm.current_state.balance,
                after_affirm.current_state.counter
            ),
            (MINTED - AMOUNT, 1),
            "the affirmation took the amount down and the counter up"
        );
        insert_leaf(&mut w.tree, &after_affirm);

        let after_update = replay(&w.keys, &DID, ASSET, &w.tree, &[mint, affirm, update])
            .expect("the sender counter update must fold — F4");
        // THE PAIR ONLY A COUNTER UPDATE PRODUCES (rule 20): an affirmation
        // reads counter 1, a sender revert reads the balance back at MINTED.
        assert_eq!(
            (
                after_update.current_state.balance,
                after_update.current_state.counter
            ),
            (MINTED - AMOUNT, 0),
            "the counter update leaves the balance where the affirmation put it and takes the \
             counter down by one"
        );

        // THE LEAF THE CHAIN HOLDS: the live constructor, from the same state.
        let mut live = after_affirm.clone();
        let (leg_ref, encrypted) = leg.decode(2).expect("the operand decodes");
        // THE LEG'S AMOUNT, NOT A CHOICE (chain chore 7; the review's finding
        // 4): one more than the leg encrypts is REFUSED WHEN BUILT, by the
        // crate's own check against the leg — measured, not left to a verifier.
        let refused = crate::burst::build_sender_counter_update(
            &w.keys,
            &leg_ref,
            &encrypted,
            AMOUNT + 1,
            &mut after_affirm.clone(),
            &w.tree,
        )
        .expect_err("a counter update for another amount does not build");
        assert!(
            format!("{refused:#}").contains("amount does not match"),
            "{refused:#}"
        );
        let _proof = crate::burst::build_sender_counter_update(
            &w.keys, &leg_ref, &encrypted, AMOUNT, &mut live, &w.tree,
        )
        .expect("the live constructor");
        assert!(
            live.commit_pending_state().expect("promote"),
            "the live build advanced the account"
        );
        assert_eq!(
            after_update
                .current_commitment()
                .expect("the fold's leaf")
                .encode(),
            live.current_commitment().expect("the live leaf").encode(),
            "the fold's leaf is the leaf custody_act submitted"
        );
    }

    /// §6a — THE READER WITH A RECORDED MINT, the empty-history case's twin.
    ///
    /// `opening_for` is gated on the `mint_asset` EVIDENCE row, not the supply
    /// column; with that row present the reader's history is exactly one mint
    /// and its fold is the state `mint_lands` produces. Beside P48's cached
    /// line because it is the same commit's other arm.
    #[tokio::test]
    async fn a_reader_derives_a_state_with_a_recorded_mint() {
        let Some((db, tenant, chain_asset)) = dbs(10).await else {
            return;
        };
        let (_, owner_url) = urls().expect("urls");
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        // THE MINT LANDED: its evidence row is what opens the history.
        sqlx::query(
            "insert into chain_evidence
                 (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash, events,
                  observed_at)
             values ($1, $2, 'mint_asset', decode('ab','hex'), 1, decode('cd','hex'), 'MintAsset',
                     now())",
        )
        .bind(tenant_id)
        .bind(chain_asset)
        .execute(&owner)
        .await
        .expect("the mint's evidence");

        let mut w = world(10);
        let expected = mint_lands(&mut w);

        let seat = {
            use crate::keys::MasterKeySource as _;
            EnvMasterSeed::new(MASTER.into())
                .confidential(&crate::keys::DerivationLabel::platform_tier0())
                .expect("seat")
        };
        let catalogue = crate::watcher::seat_catalogue(&db)
            .await
            .expect("catalogue");
        let ops = operations_for(
            &db,
            &w.keys,
            &seat.inner().enc,
            &catalogue,
            tenant_id,
            chain_asset,
            true,
        )
        .await
        .expect("the recorded history reads");
        assert_eq!(
            ops,
            vec![Operation::Mint { amount: MINTED }],
            "one recorded operation: the mint the evidence says landed"
        );
        let derived = replay(&w.keys, &DID, ASSET, &w.tree, &ops).expect("the fold");
        assert_eq!(
            derived.current_commitment().unwrap().encode(),
            expected.current_commitment().unwrap().encode(),
            "the reader's fold is the minted state"
        );
        assert_eq!(
            cached_provenance_line(Some(77)),
            "provenance : cached (observed at block 77)"
        );
        assert_eq!(cached_provenance_line(None), "provenance : cached");
    }

    /// A REPLICA TOO OLD TO BE AN ARBITER draws no conclusion.
    ///
    /// The halt accuses the watcher of an incomplete history, and that accusation
    /// is only meaningful from a tree current enough to hold the state being
    /// judged. Judged from an older one, the cache and the rebuild are BOTH
    /// absent — and the difference between "the watcher missed something" and
    /// "you asked a stale instrument" is the difference between a hunt and a
    /// retry.
    #[tokio::test]
    async fn a_replica_older_than_the_cache_refuses_to_conclude() {
        let Some((db, tenant, chain_asset)) = dbs(5).await else {
            return;
        };
        let master = EnvMasterSeed::new(MASTER.into());
        let mut w = world(5);
        let tenant_id: uuid::Uuid = tenant.parse().unwrap();
        let key = w.keys.public_key_bytes().unwrap().0;

        // The chain moved and the cache holds the superseded state — the ordinary
        // stale-cache setup, which without the guard reaches the halt because the
        // operation list is empty.
        let _ = mint_lands(&mut w);
        write_cached(
            &db,
            &master,
            tenant_id,
            chain_asset,
            &key,
            &w.initial,
            // WRITTEN AGAINST A LATER BLOCK THAN THE TREE BELOW. This is the
            // whole condition: provenance says block 100, the instrument is at 50.
            Some(100),
        )
        .await
        .expect("seed the cache with later provenance");
        w.tree.set_block_number(50).expect("age the replica");

        let err = state_for(
            &db,
            &master,
            &w.keys,
            &DID,
            tenant_id,
            chain_asset,
            ASSET,
            &w.tree,
            &w.published,
            &Says(Registration::Registered),
            &[],
        )
        .await
        .expect_err("an unjudgeable replica must refuse");

        let text = format!("{err}");
        assert!(
            text.contains("too old to judge"),
            "it must say the instrument is stale: {text}"
        );
        assert!(
            !text.contains("HALTED"),
            "and must NOT accuse the watcher on this evidence: {text}"
        );
    }

    /// THE ALPHABET COVERS THE CRATE — ruling 27's census, run every build.
    ///
    /// Our `Operation` variants are the vocabulary the halt judges history
    /// against. If the crate gains a state-advancing API and we do not, replay
    /// meets an operation it has no letter for — and the halt then accuses the
    /// WATCHER of an incomplete history when the record was perfect and the
    /// alphabet was short. That is the wrong accusation, sending a debugger
    /// after a gap that does not exist.
    #[test]
    fn the_alphabet_covers_the_crate() {
        let theirs = crate_state_advancing_apis().expect("read the pinned crate");
        assert!(
            theirs.len() >= 9,
            "the census found only {} state-advancing APIs — it has stopped finding the code \
             it was written for, which is the mirror failure it exists to avoid: {theirs:?}",
            theirs.len()
        );

        let mut ours: Vec<String> = CRATE_STATE_ADVANCING_APIS
            .iter()
            .map(|s| s.to_string())
            .collect();
        ours.sort();
        assert_eq!(
            theirs, ours,
            "the pinned crate's state-advancing APIs and our alphabet must match exactly. \
             A letter of theirs we lack fires the halt on a complete history; a letter of \
             ours they lack is a variant nothing can produce."
        );
    }

    /// EVERY ENUMERATED LETTER IS REACHABLE FROM `crate_api`, so the halt can
    /// always name what it could not fold.
    #[test]
    fn every_variant_names_its_crate_api() {
        let leg = LegOperand {
            settlement_ref: [1u8; 32],
            leg_id: 0,
            encrypted: Vec::new(),
        };
        let all = [
            Operation::Mint { amount: 1 },
            Operation::SenderAffirmation {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::ReceiverAffirmation {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::ReceiverClaim {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::SenderRevert {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::ReceiverRevert {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::SenderCounterUpdate {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::InstantSenderAffirmation {
                leg: leg.clone(),
                amount: 1,
            },
            Operation::InstantReceiverAffirmation { leg, amount: 1 },
        ];
        let named: Vec<&str> = all.iter().map(|o| o.crate_api()).collect();
        assert_eq!(
            named.len(),
            CRATE_STATE_ADVANCING_APIS.len(),
            "one variant per enumerated API, or the alphabet and the enum disagree"
        );
        for api in CRATE_STATE_ADVANCING_APIS {
            assert!(named.contains(&api), "no variant names {api}");
        }
    }

    /// AN ENUMERATED-BUT-UNFOLDED LETTER HALTS WITH ITS OWN ACCUSATION.
    ///
    /// Three refusals live in this module and they blame three different
    /// parties. This asserts the one that blames THE BUILD says so, and does not
    /// say what the other two say — a debugger reading "incomplete history" here
    /// would go looking for a gap in the harvest that is not there.
    #[test]
    fn an_unfolded_operation_halts_without_blaming_the_watcher() {
        crate::warm_dart_parameters();
        let master = EnvMasterSeed::new(MASTER.into());
        let keys = master
            .confidential(&crate::keys::DerivationLabel::issuer("alphabet"))
            .expect("keys");
        let tree = crate::chain::Replica::new(1).expect("tree");
        let leg = LegOperand {
            settlement_ref: [2u8; 32],
            leg_id: 0,
            encrypted: Vec::new(),
        };

        let err = replay(
            &keys,
            &DID,
            ASSET,
            &tree,
            &[Operation::InstantSenderAffirmation { leg, amount: 5 }],
        )
        .expect_err("an enumerated-but-unfolded operation must halt");
        let text = format!("{err:#}");

        assert!(
            text.contains("RECOGNISED BUT NOT FOLDABLE"),
            "it must name its own condition: {text}"
        );
        assert!(
            text.contains("InstantSenderAffirmationProof"),
            "and name the crate API it could not fold: {text}"
        );
        assert!(
            !text.contains("INCOMPLETE HISTORY") && !text.contains("watcher's history is"),
            "and it must NOT blame the watcher, whose record is fine: {text}"
        );
    }

    /// THE SAME LEG READS DIFFERENTLY TO EACH SIDE — the assembly's whole point.
    ///
    /// One settlement, one leg, one set of harvested events. To the sender it is
    /// a sender affirmation; to the receiver it is a receiver affirmation
    /// followed by a claim. Nothing in the event stream says which — the answer
    /// comes from opening the leg and comparing encryption keys, which is why
    /// "whose history is this" cannot be answered by position or by guess.
    ///
    /// And a THIRD account, party to neither side, gets an EMPTY history rather
    /// than somebody else's.
    #[tokio::test]
    async fn one_leg_reads_as_sender_to_one_account_and_receiver_to_the_other() {
        let Some((chain_url, owner_url)) = urls_pair() else {
            return;
        };
        crate::warm_dart_parameters();
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = ChainDb::connect(&chain_url).await.expect("chain pool");

        // FRESH IDENTITIES PER RUN, derived from a free block number.
        //
        // `chain_events` is append-only and nobody holds DELETE, so a FIXED
        // derivation label means the SAME ACCOUNT across runs — and that account
        // accumulates real settlements. The first draft asserted one affirmation
        // and got two on its second run: not a bug, a correct history of an
        // account that had genuinely settled twice. The fix is a fresh account,
        // never a looser assertion.
        let block: i64 =
            sqlx::query_scalar("select coalesce(max(block_number),0) + 5000 from chain_events")
                .fetch_one(&owner)
                .await
                .expect("a free block");

        let master = EnvMasterSeed::new(MASTER.into());
        let seat = master
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("seat");
        let sender = master
            .confidential(&crate::keys::DerivationLabel::issuer(&format!(
                "hist-e{block}"
            )))
            .expect("sender");
        let receiver = master
            .confidential(&crate::keys::DerivationLabel::investor(&format!(
                "hist-p{block}"
            )))
            .expect("receiver");
        let stranger = master
            .confidential(&crate::keys::DerivationLabel::investor(&format!(
                "hist-x{block}"
            )))
            .expect("a third party to neither side");

        const ASSET: u32 = 51;
        const AMOUNT: u64 = 700;
        let p = seat.inner().public_keys();
        let asset_state = polymesh_dart::AssetState::new::<polymesh_dart::PolymeshLimits>(
            ASSET,
            &[(p.acct, p.enc)],
            &[p.enc],
        )
        .expect("asset");
        let (enc_keys, med_keys) = asset_state
            .get_encryption_and_mediator_keys()
            .expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = polymesh_dart::Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        // A harvested SettlementCreated carrying that leg, then the per-leg
        // events both sides produce, in chain order.
        let mut reference = [0u8; 32];
        reference[0] = 0xf1;
        reference[24..32].copy_from_slice(&block.to_be_bytes());

        let mut fields = reference.to_vec();
        fields.push(0);
        fields.extend_from_slice(&7u32.encode());
        fields.push(1 << 2);
        fields.extend_from_slice(&encrypted.encode());
        let mut payload = vec![70u8, 7];
        payload.extend_from_slice(&fields);

        let plant = |kind: &'static str, idx: i32, leg: Option<i32>, body: Vec<u8>| {
            let owner = owner.clone();
            let r = reference.to_vec();
            async move {
                sqlx::query(
                    "insert into chain_events
                         (block_number, event_index, kind, settlement_ref, leg_id, payload)
                     values ($1,$2,$3,$4,$5,$6) on conflict do nothing",
                )
                .bind(block)
                .bind(idx)
                .bind(kind)
                .bind(r)
                .bind(leg)
                .bind(body)
                .execute(&owner)
                .await
                .expect("plant");
            }
        };
        plant("ConfidentialAssets.SettlementCreated", 0, None, payload).await;
        plant("ConfidentialAssets.SenderAffirmed", 1, Some(0), vec![70, 8]).await;
        plant(
            "ConfidentialAssets.ReceiverAffirmed",
            2,
            Some(0),
            vec![70, 9],
        )
        .await;
        plant(
            "ConfidentialAssets.ReceiverClaimed",
            3,
            Some(0),
            vec![70, 15],
        )
        .await;

        let catalogue = crate::watcher::SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(100),
            supplies: [(ASSET, 1_000_000)].into(),
        };
        let enc_of = |k: &crate::keys::ConfidentialKeys| k.inner().public_keys().enc.encode();

        // THE SENDER'S READING.
        let his = history_for(
            &db,
            &seat.inner().enc,
            &catalogue,
            &enc_of(&sender),
            ASSET,
            &[reference],
            None,
        )
        .await
        .expect("the sender's history");
        assert_eq!(
            his.iter().map(|o| o.crate_api()).collect::<Vec<_>>(),
            vec!["SenderAffirmationProof"],
            "to the sender, this leg is one affirmation — the receiver's events are \
             in the same stream and are not its operations"
        );
        assert!(matches!(
            his[0],
            Operation::SenderAffirmation { amount: AMOUNT, .. }
        ));

        // THE RECEIVER'S READING — the same events, a different history.
        let hers = history_for(
            &db,
            &seat.inner().enc,
            &catalogue,
            &enc_of(&receiver),
            ASSET,
            &[reference],
            None,
        )
        .await
        .expect("the receiver's history");
        assert_eq!(
            hers.iter().map(|o| o.crate_api()).collect::<Vec<_>>(),
            vec!["ReceiverAffirmationProof", "ReceiverClaimProof"],
            "to the receiver, the same leg is an affirmation THEN a claim, in chain order"
        );

        // A THIRD PARTY. Empty means empty — not somebody else's history.
        let none = history_for(
            &db,
            &seat.inner().enc,
            &catalogue,
            &enc_of(&stranger),
            ASSET,
            &[reference],
            None,
        )
        .await
        .expect("a stranger's history is readable, and it is empty");
        assert!(
            none.is_empty(),
            "an account party to neither side has no operations here: {none:?}"
        );

        // AND AN OPENING IS CARRIED. The issuer's mint is not a settlement event
        // — `AssetMinted` is not one of the ten kinds harvested — so it arrives
        // as an opening rather than from the harvest.
        let opened = history_for(
            &db,
            &seat.inner().enc,
            &catalogue,
            &enc_of(&sender),
            ASSET,
            &[reference],
            Some(Operation::Mint { amount: 5_000 }),
        )
        .await
        .expect("history with an opening");
        assert_eq!(
            opened.iter().map(|o| o.crate_api()).collect::<Vec<_>>(),
            vec!["AssetMintingProof", "SenderAffirmationProof"],
            "the opening comes FIRST — it is what the settlements act upon"
        );
    }

    fn urls_pair() -> Option<(String, String)> {
        dotenvy::from_path("../.env").ok();
        dotenvy::from_path(".env").ok();
        let chain = std::env::var("CHAIN_DATABASE_URL")
            .ok()
            .filter(|u| !u.trim().is_empty());
        let owner = std::env::var("CHAIN_TEST_OWNER_DATABASE_URL")
            .ok()
            .filter(|u| !u.trim().is_empty());
        if (chain.is_none() || owner.is_none()) && std::env::var("CI").is_ok() {
            panic!("CI must provide both database URLs; the assembly must not skip here.");
        }
        Some((chain?, owner?))
    }

    /// RULING 28 — THE OPENING IS GATED BY THE MINT'S CHAIN EVIDENCE.
    ///
    /// `supply` exists from the moment an operator asks. Only the `mint_asset`
    /// evidence row says the CHAIN accepted it, and replaying a mint that never
    /// landed would advance the state past where the chain is — which
    /// `is_current` would then report as an incomplete history, blaming the
    /// watcher for our own optimism.
    #[tokio::test]
    async fn the_opening_waits_for_the_mint_to_have_landed() {
        let Some((chain_url, owner_url)) = urls_pair() else {
            return;
        };
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = ChainDb::connect(&chain_url).await.expect("chain pool");

        let n: u8 = 7;
        let f = |slot: u8| format!("dd11ee00-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        for t in [
            "chain_evidence",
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
        sqlx::query("insert into tenants (id,name,slug) values ($1::uuid,'Open Co',$2)")
            .bind(&tenant)
            .bind(format!("open-28-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id,tenant_id,legal_name,entity_kind,jurisdiction,registration_ref)
             values ($1::uuid,$2::uuid,'Open Ltd','company','GB',$3)")
            .bind(f(2)).bind(&tenant).bind(format!("OPEN28{n:02}"))
            .execute(&owner).await.expect("entity");
        sqlx::query(
            "insert into assets (id,tenant_id,legal_entity_id,name,instrument_type,total_supply)
             values ($1::uuid,$2::uuid,$3::uuid,'Open','equity_share',900)",
        )
        .bind(f(3))
        .bind(&tenant)
        .bind(f(2))
        .execute(&owner)
        .await
        .expect("asset");
        let chain_asset: Uuid = sqlx::query_scalar(
            "insert into chain_assets (tenant_id,asset_id,code,supply,burst_state,on_chain_asset_id)
             values ($1::uuid,$2::uuid,'ZZOPEN0028',900,'complete',9280) returning id")
            .bind(&tenant).bind(f(3))
            .fetch_one(&owner).await.expect("chain asset");

        let tenant_id: Uuid = tenant.parse().unwrap();

        // SUPPLY IS SET, NO EVIDENCE YET. The operator asked; the chain has not
        // confirmed. There is no opening.
        assert_eq!(
            opening_for(&db, tenant_id, chain_asset)
                .await
                .expect("read"),
            None,
            "a supply with no mint evidence is a request, not a mint"
        );

        // THE MINT LANDS, chain-anchored (#116).
        sqlx::query(
            "insert into chain_evidence
                 (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash,
                  events, observed_at)
             values ($1::uuid,$2,'mint_asset',decode('bb','hex'),4242,'0xbeef','{}',now())",
        )
        .bind(&tenant)
        .bind(chain_asset)
        .execute(&owner)
        .await
        .expect("mint evidence");

        assert_eq!(
            opening_for(&db, tenant_id, chain_asset)
                .await
                .expect("read"),
            Some(Operation::Mint { amount: 900 }),
            "once the chain has witnessed the mint, the opening is the supply it minted"
        );
    }

    /// THE CACHE IS WRITTEN ONLY AFTER INCLUSION — and only from a state that
    /// actually came from a submitted proof.
    ///
    /// `commit_after_inclusion` refuses a state with no pending advance. Caching
    /// one would record a step that never happened, and the cache would then be
    /// AHEAD of the chain — the one direction the leaf-and-nullifier check
    /// cannot heal, because the state is real and nothing local knows the chain
    /// has not seen it.
    #[tokio::test]
    async fn the_cache_refuses_a_state_that_no_proof_advanced() {
        let Some((chain_url, _)) = urls_pair() else {
            return;
        };
        crate::warm_dart_parameters();
        let db = ChainDb::connect(&chain_url).await.expect("chain pool");
        let master = EnvMasterSeed::new(MASTER.into());
        let keys = master
            .confidential(&crate::keys::DerivationLabel::issuer("no-advance"))
            .expect("keys");
        let (mut state, _) = keys
            .inner()
            .init_asset_state(ASSET, 0, &DID)
            .expect("a registered state, never proved against");

        let err =
            commit_after_inclusion(&db, &master, &keys, Uuid::nil(), Uuid::nil(), &mut state, 1)
                .await
                .expect_err("a state with nothing pending must not be cached");
        assert!(
            format!("{err:#}").contains("no pending advance"),
            "and it must say why: {err:#}"
        );
    }

    // ══════════════════════════════════════════════════════════════════════
    // CHAIN CHORE 6 — AN ACCOUNT IN TWO ASSETS (the founder's console at R2a's
    // walk, 11 November 2026). An investor holding one asset could not receive a
    // second: the account's history was gathered across every asset of the
    // tenant, so an operation of the first was replayed into the second's state,
    // and the crate refused — *Asset-id mismatch between leg config and account
    // state: leg config = 40, account = 41*. Every test above gives an account
    // one asset, which is why none of them could see it.
    //
    // THE NAMESPACE (rule 27): ids `cc6a0000-{n:04}-…`, on-chain asset ids
    // `9600 + 10n` and `9601 + 10n` — used nowhere else in the crate — for n in
    // 1 to 5 (`LAST_N`, asserted); accounts and settlement references fresh per
    // run from a free block a million past the max, a lane of a hundred per n
    // (`LANE`, asserted), since `chain_events` is append-only and nobody deletes
    // from it; every other row swept at each test's start and end.
    // ══════════════════════════════════════════════════════════════════════

    /// Which of the tenant's two assets.
    #[derive(Clone, Copy, Debug)]
    enum Which {
        A,
        B,
    }

    /// Each asset's supply — and, for an issuer whose mint is recorded, the
    /// opening `opening_for` reads from it. TWO FIGURES, so a test can tell which
    /// asset's mint opened a history (rule 20: the pair that diverges); one figure
    /// for both would pass an opening read from the wrong asset (the review's 5).
    fn supply_of(which: Which) -> u64 {
        match which {
            Which::A => 5_000,
            Which::B => 7_000,
        }
    }

    /// THE NAMESPACE'S CEILINGS, stated and asserted (rule 27): n in 1 to 5, and a
    /// settlement's offset under a hundred — the lane each n holds.
    const LAST_N: u8 = 5;
    const LANE: i64 = 100;

    /// Every row a two-asset test plants, by its tenant — at its start and again
    /// at its end, so a green run leaves nothing (the review's 8); a red run's
    /// rows go at the next start. Broader than the plants (rule 3): the account
    /// states and evidence a test never writes are swept too.
    async fn sweep_two_assets(owner: &sqlx::PgPool, tenant: &str) {
        for t in [
            "chain_settlement_legs",
            "chain_settlements",
            "chain_account_states",
            "chain_evidence",
            "chain_assets",
            "assets",
            "legal_entities",
            "tenants",
        ] {
            let col = if t == "tenants" { "id" } else { "tenant_id" };
            sqlx::query(&format!("delete from {t} where {col} = $1::uuid"))
                .bind(tenant)
                .execute(owner)
                .await
                .unwrap_or_else(|e| panic!("sweep {t}: {e}"));
        }
    }

    /// One tenant holding two assets on chain, the platform seat that opens the
    /// legs of both, and the means to plant settlements in either as the
    /// harvest records them.
    struct TwoAssets {
        owner: sqlx::PgPool,
        db: ChainDb,
        tenant: Uuid,
        /// `(chain_assets.id, its on-chain id)` — asset A's, then B's.
        a: (Uuid, u32),
        b: (Uuid, u32),
        n: u8,
        block: i64,
        seat: crate::keys::ConfidentialKeys,
        catalogue: crate::watcher::SeatCatalogue,
    }

    async fn two_assets(n: u8) -> Option<TwoAssets> {
        assert!(
            (1..=LAST_N).contains(&n),
            "the two-asset namespace holds n in 1 to {LAST_N} (rule 27): {n}"
        );
        let (chain_url, owner_url) = urls()?;
        crate::warm_dart_parameters();
        let owner = sqlx::PgPool::connect(&owner_url).await.expect("owner pool");
        let db = ChainDb::connect(&chain_url)
            .await
            .expect("connect as fiamora_chain");
        let f = |slot: u8| format!("cc6a0000-{n:04}-4000-8000-{slot:012}");
        let tenant = f(1);
        sweep_two_assets(&owner, &tenant).await;
        sqlx::query("insert into tenants (id, name, slug) values ($1::uuid, 'Two Assets Co', $2)")
            .bind(&tenant)
            .bind(format!("cc6-two-{n}"))
            .execute(&owner)
            .await
            .expect("tenant");
        sqlx::query(
            "insert into legal_entities (id, tenant_id, legal_name, entity_kind, jurisdiction, registration_ref)
             values ($1::uuid, $2::uuid, 'Two Assets Ltd', 'company', 'GB', $3)",
        )
        .bind(f(2))
        .bind(&tenant)
        .bind(format!("CC6TWO{n:02}"))
        .execute(&owner)
        .await
        .expect("entity");
        let mut chain_assets = Vec::new();
        for (slot, which, name) in [(3u8, Which::A, "A"), (4u8, Which::B, "B")] {
            let supply = i64::try_from(supply_of(which)).expect("a supply");
            sqlx::query(
                "insert into assets (id, tenant_id, legal_entity_id, name, instrument_type, total_supply)
                 values ($1::uuid, $2::uuid, $3::uuid, $4, 'equity_share', $5)",
            )
            .bind(f(slot))
            .bind(&tenant)
            .bind(f(2))
            .bind(format!("Two {name}"))
            .bind(supply)
            .execute(&owner)
            .await
            .expect("asset");
            let on_chain = 9600 + 10 * u32::from(n) + u32::from(slot - 3);
            let id: Uuid = sqlx::query_scalar(
                "insert into chain_assets (tenant_id, asset_id, code, supply, burst_state, on_chain_asset_id)
                 values ($1::uuid, $2::uuid, $3, $4, 'complete', $5) returning id",
            )
            .bind(&tenant)
            .bind(f(slot))
            .bind(format!("ZZCC6{n:02}{name}"))
            .bind(supply)
            .bind(i64::from(on_chain))
            .fetch_one(&owner)
            .await
            .expect("chain asset");
            chain_assets.push((id, on_chain));
        }
        // A FREE BLOCK, past every other fixture's (the review's 2). The crate's
        // fixtures each add a constant to the `max(block_number)` they read —
        // the interpreter's lanes 1,000 + 300n, its +14,800 and +7,000, this
        // file's +5,000 — at most about fifteen thousand. Ours adds a million, so
        // no other fixture's block can meet one of ours whichever read the max
        // first; and a lane of a hundred per n, so these five never meet.
        let block: i64 = sqlx::query_scalar(
            "select coalesce(max(block_number), 0) + 1000000 + $2 * $1 from chain_events",
        )
        .bind(i64::from(n))
        .bind(LANE)
        .fetch_one(&owner)
        .await
        .expect("a free block");
        let seat = EnvMasterSeed::new(MASTER.into())
            .confidential(&crate::keys::DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let (a, b) = (chain_assets[0], chain_assets[1]);
        // ONE SEAT OPENS BOTH: one key index, and the bounds cover both assets.
        let catalogue = crate::watcher::SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(b.1),
            supplies: [(a.1, 1_000_000), (b.1, 1_000_000)].into(),
        };
        Some(TwoAssets {
            owner,
            db,
            tenant: tenant.parse().expect("a uuid"),
            a,
            b,
            n,
            block,
            seat,
            catalogue,
        })
    }

    impl TwoAssets {
        /// The test's end: its rows swept, so a green run leaves nothing.
        async fn sweep(&self) {
            sweep_two_assets(&self.owner, &self.tenant.to_string()).await;
        }

        fn on_chain(&self, which: Which) -> u32 {
            match which {
                Which::A => self.a.1,
                Which::B => self.b.1,
            }
        }

        fn chain_asset(&self, which: Which) -> Uuid {
            match which {
                Which::A => self.a.0,
                Which::B => self.b.0,
            }
        }

        /// A fresh account for this run — an investor's or an issuer's.
        fn account(&self, investor: bool, who: &str) -> crate::keys::ConfidentialKeys {
            let label = format!("cc6-{who}-{}-{}", self.n, self.block);
            let label = if investor {
                crate::keys::DerivationLabel::investor(&label)
            } else {
                crate::keys::DerivationLabel::issuer(&label)
            };
            EnvMasterSeed::new(MASTER.into())
                .confidential(&label)
                .expect("an account")
        }

        /// The account's registered state in one asset, its leaf in the tree.
        fn registered(
            &self,
            account: &crate::keys::ConfidentialKeys,
            which: Which,
            tree: &mut Replica,
        ) -> AccountAssetState {
            // AT THIS DOOR, as everywhere that can reach proving (`dart_gate`).
            crate::warm_dart_parameters();
            let (state, _) = account
                .inner()
                .init_asset_state(self.on_chain(which), 0, &DID)
                .expect("the registered state");
            insert_leaf(tree, &state);
            state
        }

        /// An issuer's registered and minted states in one asset, both leaves in
        /// the tree — as the live replica holds them before the first send.
        fn minted(&self, issuer: &crate::keys::ConfidentialKeys, which: Which, tree: &mut Replica) {
            self.registered(issuer, which, tree);
            let after = replay(
                issuer,
                &DID,
                self.on_chain(which),
                tree,
                &[Operation::Mint {
                    amount: supply_of(which),
                }],
            )
            .expect("the mint folds");
            insert_leaf(tree, &after);
        }

        /// The mint landed: its evidence row is what opens an issuer's history
        /// (ruling 28).
        async fn mint_recorded(&self, which: Which) {
            let mut extrinsic = vec![0xc6, self.n, which as u8];
            extrinsic.extend_from_slice(&self.block.to_be_bytes());
            sqlx::query(
                "insert into chain_evidence
                     (tenant_id, chain_asset_id, step, extrinsic_hash, block_number, block_hash,
                      events, observed_at)
                 values ($1, $2, 'mint_asset', $3, 1, decode('cd', 'hex'), 'MintAsset', now())",
            )
            .bind(self.tenant)
            .bind(self.chain_asset(which))
            .bind(extrinsic)
            .execute(&self.owner)
            .await
            .expect("the mint's evidence");
        }

        /// A harvested event, which must be new: a silent `on conflict` would be
        /// another test's row standing in for this one's.
        async fn plant(
            &self,
            block: i64,
            index: i32,
            kind: &str,
            reference: [u8; 32],
            leg: Option<i32>,
            body: Vec<u8>,
        ) {
            let done = sqlx::query(
                "insert into chain_events
                     (block_number, event_index, kind, settlement_ref, leg_id, payload)
                 values ($1, $2, $3, $4, $5, $6) on conflict do nothing",
            )
            .bind(block)
            .bind(index)
            .bind(kind)
            .bind(reference.to_vec())
            .bind(leg)
            .bind(body)
            .execute(&self.owner)
            .await
            .expect("plant a harvested event");
            assert_eq!(
                done.rows_affected(),
                1,
                "a harvested event met one already planted at block {block} — the namespace is not free (rule 27)"
            );
        }

        /// A settlement of one leg in one asset, `offset` blocks after this run's
        /// first: its harvested `SettlementCreated` with the leg encrypted to the
        /// seat, the per-leg events named, and its row and leg under the tenant
        /// (external and pending — the scope reads no more). Returns the leg as an
        /// operation acts on it: its reference, its index and its ciphertext.
        #[allow(clippy::too_many_arguments)]
        async fn settle(
            &self,
            which: Which,
            offset: i64,
            sender: &crate::keys::ConfidentialKeys,
            receiver: &crate::keys::ConfidentialKeys,
            amount: u64,
            kinds: &[&str],
        ) -> LegOperand {
            let encrypted = self.encrypt(which, sender, receiver, amount);
            let (block, reference) = self.reference(offset);
            self.created(block, reference, std::slice::from_ref(&encrypted))
                .await;
            for (i, kind) in kinds.iter().enumerate() {
                let index = i32::try_from(i + 1).expect("a small index");
                self.plant(block, index, kind, reference, Some(0), vec![70, 8])
                    .await;
            }
            self.row(which, reference, amount).await;
            LegOperand {
                settlement_ref: reference,
                leg_id: 0,
                encrypted,
            }
        }

        /// ONE SETTLEMENT, TWO LEGS IN TWO ASSETS — leg 0 in A, leg 1 in B, the
        /// same two parties on each (the review's 6). The case the per-leg check
        /// exists for: one `SettlementCreated`, so one reference for both legs,
        /// and only the leg's own asset tells them apart. Each leg's events are
        /// planted under its own leg id; no row is planted, since `history_for`
        /// is handed its scope and this settlement is read through it alone.
        /// Returns the reference.
        async fn settle_across(
            &self,
            offset: i64,
            sender: &crate::keys::ConfidentialKeys,
            receiver: &crate::keys::ConfidentialKeys,
            kinds: &[&str],
        ) -> [u8; 32] {
            let legs = [
                self.encrypt(Which::A, sender, receiver, 60),
                self.encrypt(Which::B, sender, receiver, 70),
            ];
            let (block, reference) = self.reference(offset);
            self.created(block, reference, &legs).await;
            let mut index = 1;
            for leg in 0..2 {
                for kind in kinds {
                    self.plant(block, index, kind, reference, Some(leg), vec![70, 8])
                        .await;
                    index += 1;
                }
            }
            reference
        }

        /// A leg in one asset, encrypted to the seat, as encoded bytes.
        fn encrypt(
            &self,
            which: Which,
            sender: &crate::keys::ConfidentialKeys,
            receiver: &crate::keys::ConfidentialKeys,
            amount: u64,
        ) -> Vec<u8> {
            let asset = self.on_chain(which);
            let p = self.seat.inner().public_keys();
            let state = polymesh_dart::AssetState::new::<polymesh_dart::PolymeshLimits>(
                asset,
                &[(p.acct, p.enc)],
                &[p.enc],
            )
            .expect("the asset's keys");
            let (enc_keys, med_keys) = state
                .get_encryption_and_mediator_keys()
                .expect("encryption and mediator keys");
            let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
            // THE LEG NAMES ITS ASSET, as the platform's own legs do (ruling 22,
            // `burst.rs`' `reveal_asset_id`). Hidden, the crate cannot compare the
            // leg's asset with the account's, and the misattribution passes the
            // first fold to fail one later, at the tree, as `LeafNotFound` — not
            // the founder's line. The first draft of these tests hid it, and met
            // exactly that.
            let config = polymesh_dart::LegConfig {
                reveal_asset_id: true,
                ..Default::default()
            };
            let (_, encrypted, _) = polymesh_dart::Leg::new(
                sender.inner().public_keys().enc,
                receiver.inner().public_keys().enc,
                asset,
                amount,
            )
            .expect("a leg")
            .encrypt(&mut rng, config.into(), enc_keys, med_keys, Vec::new())
            .expect("encrypt the leg");
            encrypted.encode()
        }

        /// THE HARVESTED `SettlementCreated`, in the shape the watcher records:
        /// the reference, then the legs, each already encoded.
        async fn created(&self, block: i64, reference: [u8; 32], legs: &[Vec<u8>]) {
            let mut fields = reference.to_vec();
            fields.push(0);
            fields.extend_from_slice(&7u32.encode());
            fields.extend_from_slice(
                &codec::Compact(u32::try_from(legs.len()).expect("a few legs")).encode(),
            );
            for leg in legs {
                fields.extend_from_slice(leg);
            }
            let mut payload = vec![70u8, 7];
            payload.extend_from_slice(&fields);
            self.plant(
                block,
                0,
                "ConfidentialAssets.SettlementCreated",
                reference,
                None,
                payload,
            )
            .await;
        }

        /// A settlement's block and reference, `offset` blocks after this run's
        /// first — the test's number and the block in it, so no two runs or tests
        /// share one.
        fn reference(&self, offset: i64) -> (i64, [u8; 32]) {
            assert!(
                (0..LANE).contains(&offset),
                "a settlement's offset stays inside its test's lane of {LANE} (rule 27): {offset}"
            );
            let block = self.block + offset;
            let mut reference = [0u8; 32];
            reference[0] = 0xc6;
            reference[1] = self.n;
            reference[2] = u8::try_from(offset).expect("a small offset");
            reference[24..32].copy_from_slice(&block.to_be_bytes());
            (block, reference)
        }

        /// A settlement's row and its one leg under the tenant, in one asset —
        /// external and pending: the scope reads no more.
        async fn row(&self, which: Which, reference: [u8; 32], amount: u64) {
            let id: Uuid = sqlx::query_scalar(
                "insert into chain_settlements (tenant_id, origin, settlement_ref, domain_state, chain_asset_id)
                 values ($1, 'external', $2, 'pending', $3) returning id",
            )
            .bind(self.tenant)
            .bind(reference.to_vec())
            .bind(self.chain_asset(which))
            .fetch_one(&self.owner)
            .await
            .expect("the settlement's row");
            sqlx::query(
                "insert into chain_settlement_legs
                     (tenant_id, settlement_id, leg_id, sender_account_key, receiver_account_key,
                      amount, sender_status, receiver_status, mediator_status)
                 values ($1, $2, 0, decode(repeat('a2', 32), 'hex'), decode(repeat('b3', 32), 'hex'),
                         $3, 'pending', 'pending', 'pending')",
            )
            .bind(self.tenant)
            .bind(id)
            .bind(i64::try_from(amount).expect("an amount"))
            .execute(&self.owner)
            .await
            .expect("the settlement's leg");
        }

        /// A settlement in one asset whose harvested `SettlementCreated` does not
        /// decode — its row and leg as any other's, its payload no event.
        async fn unreadable(&self, which: Which, offset: i64) {
            let (block, reference) = self.reference(offset);
            self.plant(
                block,
                0,
                "ConfidentialAssets.SettlementCreated",
                reference,
                None,
                vec![70, 7, 0xde, 0xad],
            )
            .await;
            self.row(which, reference, 1).await;
        }

        /// `operations_for` as the prover and the reader call it, for one asset.
        async fn ops(
            &self,
            which: Which,
            account: &crate::keys::ConfidentialKeys,
            is_issuer: bool,
        ) -> Vec<Operation> {
            operations_for(
                &self.db,
                account,
                &self.seat.inner().enc,
                &self.catalogue,
                self.tenant,
                self.chain_asset(which),
                is_issuer,
            )
            .await
            .expect("the recorded history reads")
        }
    }

    /// The settlement each operation acted on — `None` for the mint, which acts
    /// on none.
    fn refs(ops: &[Operation]) -> Vec<Option<[u8; 32]>> {
        legs(ops)
            .into_iter()
            .map(|leg| leg.map(|(reference, _)| reference))
            .collect()
    }

    /// The leg each operation acted on, by its settlement and its leg id — `None`
    /// for the mint.
    fn legs(ops: &[Operation]) -> Vec<Option<([u8; 32], u8)>> {
        ops.iter()
            .map(|op| match op {
                Operation::Mint { .. } => None,
                Operation::SenderAffirmation { leg, .. }
                | Operation::ReceiverAffirmation { leg, .. }
                | Operation::ReceiverClaim { leg, .. }
                | Operation::SenderRevert { leg, .. }
                | Operation::ReceiverRevert { leg, .. }
                | Operation::SenderCounterUpdate { leg, .. }
                | Operation::InstantSenderAffirmation { leg, .. }
                | Operation::InstantReceiverAffirmation { leg, .. } => {
                    Some((leg.settlement_ref, leg.leg_id))
                }
            })
            .collect()
    }

    /// THE INVESTOR — Tom's case. A receiver in a settlement of asset A, then in
    /// one of asset B. B's history must be B's: on `ef22415` it held A's
    /// affirmation first, and the fold refused it at operation 0 with the
    /// crate's own words, the founder's console line. A's history must be A's.
    #[tokio::test]
    async fn an_investor_in_two_assets_has_one_history_in_each() {
        let Some(w) = two_assets(1).await else {
            return;
        };
        let issuer = w.account(false, "issuer");
        let tom = w.account(true, "tom");
        // A FIRST, THEN B — chain order, as Tom bought Walkthrough Ordinaries
        // before Riverside Loan Notes.
        let in_a = w
            .settle(
                Which::A,
                0,
                &issuer,
                &tom,
                600,
                &["ConfidentialAssets.ReceiverAffirmed"],
            )
            .await;
        let in_b = w
            .settle(
                Which::B,
                1,
                &issuer,
                &tom,
                170,
                &["ConfidentialAssets.ReceiverAffirmed"],
            )
            .await;
        let mut tree = Replica::new(1).expect("an account tree");
        w.registered(&tom, Which::A, &mut tree);
        w.registered(&tom, Which::B, &mut tree);

        // B'S HISTORY FOLDS INTO B'S STATE — the receiver's job on its next attempt.
        let in_b_ops = w.ops(Which::B, &tom, false).await;
        replay(&tom, &DID, w.on_chain(Which::B), &tree, &in_b_ops)
            .expect("B's recorded history folds into B's state");
        assert_eq!(
            refs(&in_b_ops),
            vec![Some(in_b.settlement_ref)],
            "B's history holds B's affirmation alone — not A's, harvested before it"
        );
        let in_a_ops = w.ops(Which::A, &tom, false).await;
        replay(&tom, &DID, w.on_chain(Which::A), &tree, &in_a_ops).expect("and A's into A's");
        assert_eq!(
            refs(&in_a_ops),
            vec![Some(in_a.settlement_ref)],
            "A's history holds A's affirmation alone — not B's, harvested since"
        );

        // THE FOUNDER'S LINE, PINNED BY ITS TEXT: an operation of A folded into
        // B's state is what the crate refuses — the guard that caught this.
        let refused = replay(&tom, &DID, w.on_chain(Which::B), &tree, &in_a_ops)
            .expect_err("an operation of asset A, folded into asset B's state");
        assert!(
            format!("{refused:#}")
                .contains("Asset-id mismatch between leg config and account state"),
            "the crate's own refusal, as the founder's console read it: {refused:#}"
        );
        w.sweep().await;
    }

    /// THE ISSUER'S MIRROR — the sender's side. One issuer account sends in
    /// asset A, then in asset B. B's history is B's mint, then B's affirmation,
    /// and its fold sends from B's supply alone.
    #[tokio::test]
    async fn an_issuer_in_two_assets_sends_in_each_from_its_own_history() {
        let Some(w) = two_assets(2).await else {
            return;
        };
        let issuer = w.account(false, "issuer");
        let investor = w.account(true, "investor");
        w.mint_recorded(Which::A).await;
        w.mint_recorded(Which::B).await;
        w.settle(
            Which::A,
            0,
            &issuer,
            &investor,
            600,
            &["ConfidentialAssets.SenderAffirmed"],
        )
        .await;
        let in_b = w
            .settle(
                Which::B,
                1,
                &issuer,
                &investor,
                170,
                &["ConfidentialAssets.SenderAffirmed"],
            )
            .await;
        let mut tree = Replica::new(1).expect("an account tree");
        w.minted(&issuer, Which::A, &mut tree);
        w.minted(&issuer, Which::B, &mut tree);

        let in_b_ops = w.ops(Which::B, &issuer, true).await;
        // B'S OWN MINT, FIRST: B's supply is not A's, so an opening read from A
        // shows here, by name, before the fold could fail on it as a stray leaf.
        assert_eq!(
            in_b_ops.first(),
            Some(&Operation::Mint {
                amount: supply_of(Which::B)
            }),
            "B's history opens with B's mint"
        );
        let state = replay(&issuer, &DID, w.on_chain(Which::B), &tree, &in_b_ops)
            .expect("B's recorded history folds into B's state");
        assert_eq!(
            refs(&in_b_ops),
            vec![None, Some(in_b.settlement_ref)],
            "B's mint, then B's affirmation — not A's, harvested before it"
        );
        assert_eq!(
            (state.current_state.balance, state.current_state.counter),
            (supply_of(Which::B) - 170, 1),
            "B's balance is B's supply less B's send"
        );
        w.sweep().await;
    }

    /// THE READER'S PATH — `chain.rs`' `sender_state` on an absent cache, its
    /// shape exactly: `operations_for` as an issuer, `replay` in memory with the
    /// on-chain id read from the chain asset's row. The holdings of asset A, read
    /// after the account has since sent in asset B.
    #[tokio::test]
    async fn a_reader_reads_the_first_asset_after_the_account_acted_in_a_second() {
        let Some(w) = two_assets(3).await else {
            return;
        };
        let issuer = w.account(false, "issuer");
        let investor = w.account(true, "investor");
        w.mint_recorded(Which::A).await;
        w.mint_recorded(Which::B).await;
        let in_a = w
            .settle(
                Which::A,
                0,
                &issuer,
                &investor,
                600,
                &["ConfidentialAssets.SenderAffirmed"],
            )
            .await;
        w.settle(
            Which::B,
            1,
            &issuer,
            &investor,
            170,
            &["ConfidentialAssets.SenderAffirmed"],
        )
        .await;
        let mut tree = Replica::new(1).expect("an account tree");
        w.minted(&issuer, Which::A, &mut tree);
        w.minted(&issuer, Which::B, &mut tree);
        // AND THE LEAF A'S SEND LEFT, as the chain's tree holds it: the reader
        // reads the state the account is in, after everything it did in A.
        let sent = replay(
            &issuer,
            &DID,
            w.on_chain(Which::A),
            &tree,
            &[
                Operation::Mint {
                    amount: supply_of(Which::A),
                },
                Operation::SenderAffirmation {
                    leg: in_a.clone(),
                    amount: 600,
                },
            ],
        )
        .expect("A's mint and send fold");
        insert_leaf(&mut tree, &sent);

        // THE ON-CHAIN ID FROM THE ROW, as the reader reads it.
        let on_chain: i64 =
            sqlx::query_scalar("select on_chain_asset_id from chain_assets where id = $1")
                .bind(w.chain_asset(Which::A))
                .fetch_one(&w.owner)
                .await
                .expect("the chain asset's row");
        let on_chain = crate::widths::asset_id(on_chain).expect("an asset id");

        let ops = w.ops(Which::A, &issuer, true).await;
        let state = replay(&issuer, &DID, on_chain, &tree, &ops)
            .expect("A's holdings read after the account acted in B");
        assert_eq!(
            refs(&ops),
            vec![None, Some(in_a.settlement_ref)],
            "A's mint, then A's affirmation — not B's, harvested since"
        );
        assert_eq!(
            (state.current_state.balance, state.current_state.counter),
            (supply_of(Which::A) - 600, 1),
            "A's balance is A's supply less A's send"
        );
        w.sweep().await;
    }

    /// THE TRUTH PER LEG — `history_for`'s own check, proven alone. Handed a
    /// scope holding a settlement of each asset, it returns the asking asset's
    /// legs only; and handed ONE settlement whose two legs are in two assets —
    /// the ingest records every leg that opens, so such a settlement has one
    /// reference for both — it returns the asking asset's leg of it, by its leg
    /// id (the review's 6). One seat opens both assets, so opening is no test of
    /// the asset; the leg's own `asset_id` is. The scope's predicate cannot do
    /// this, which is why both are kept: with the check dropped and the predicate
    /// in place, the three tests above stay green and this one alone goes red.
    /// (Through `operations_for`, the two-leg settlement is in scope only for the
    /// asset its row names — the half no runner reaches today; see there.)
    #[tokio::test]
    async fn a_leg_of_another_asset_opens_and_is_not_this_assets_history() {
        let Some(w) = two_assets(4).await else {
            return;
        };
        let issuer = w.account(false, "issuer");
        let tom = w.account(true, "tom");
        let in_a = w
            .settle(
                Which::A,
                0,
                &issuer,
                &tom,
                600,
                &["ConfidentialAssets.ReceiverAffirmed"],
            )
            .await;
        let in_b = w
            .settle(
                Which::B,
                1,
                &issuer,
                &tom,
                170,
                &["ConfidentialAssets.ReceiverAffirmed"],
            )
            .await;
        // THE ACCOUNT'S KEY AS `operations_for` READS IT.
        let (_, enc) = tom.public_key_bytes().expect("the account's keys");
        let both = [in_a.settlement_ref, in_b.settlement_ref];
        for (which, own) in [(Which::B, &in_b), (Which::A, &in_a)] {
            let ops = history_for(
                &w.db,
                &w.seat.inner().enc,
                &w.catalogue,
                &enc,
                w.on_chain(which),
                &both,
                None,
            )
            .await
            .expect("the history reads");
            assert_eq!(
                refs(&ops),
                vec![Some(own.settlement_ref)],
                "asset {which:?}'s history, from a scope holding both assets' settlements, \
                 holds its own leg alone"
            );
        }

        // ONE SETTLEMENT, A LEG IN EACH ASSET — leg 0 in A, leg 1 in B.
        let across = w
            .settle_across(2, &issuer, &tom, &["ConfidentialAssets.ReceiverAffirmed"])
            .await;
        for (which, leg) in [(Which::B, 1u8), (Which::A, 0u8)] {
            let ops = history_for(
                &w.db,
                &w.seat.inner().enc,
                &w.catalogue,
                &enc,
                w.on_chain(which),
                &[across],
                None,
            )
            .await
            .expect("the history reads");
            assert_eq!(
                legs(&ops),
                vec![Some((across, leg))],
                "asset {which:?}'s history, from one settlement with a leg in each asset, \
                 holds its own leg — leg {leg} — alone"
            );
        }
        w.sweep().await;
    }

    /// THE SCOPE NAMES THE ASSET — its own predicate, proven alone. An
    /// undecodable `SettlementCreated` in a settlement of asset A is A's to
    /// refuse: B's history reads as if it were not there. While the scope was the
    /// tenant's every settlement, one unreadable payload anywhere in the tenant
    /// broke the history of every account of the tenant, in every asset — the
    /// failure the scope was written to contain (`history_for`'s own reason). The per-leg check cannot do this: an
    /// undecodable payload never reaches a leg. With the predicate dropped and the
    /// check in place, the three tests above stay green and this one goes red.
    #[tokio::test]
    async fn an_unreadable_settlement_in_one_asset_leaves_anothers_history_readable() {
        let Some(w) = two_assets(5).await else {
            return;
        };
        let issuer = w.account(false, "issuer");
        let tom = w.account(true, "tom");
        w.unreadable(Which::A, 0).await;
        let in_b = w
            .settle(
                Which::B,
                1,
                &issuer,
                &tom,
                170,
                &["ConfidentialAssets.ReceiverAffirmed"],
            )
            .await;
        let mut tree = Replica::new(1).expect("an account tree");
        w.registered(&tom, Which::B, &mut tree);

        let in_b_ops = w.ops(Which::B, &tom, false).await;
        assert_eq!(
            refs(&in_b_ops),
            vec![Some(in_b.settlement_ref)],
            "B's history is B's, A's unreadable settlement outside its scope"
        );
        replay(&tom, &DID, w.on_chain(Which::B), &tree, &in_b_ops)
            .expect("and it folds into B's state");

        // A'S OWN HISTORY STILL REFUSES IT: within the scope, a fact we hold and
        // cannot read is not one we may skip.
        operations_for(
            &w.db,
            &tom,
            &w.seat.inner().enc,
            &w.catalogue,
            w.tenant,
            w.chain_asset(Which::A),
            false,
        )
        .await
        .expect_err("A's own unreadable settlement, in A's scope");
        w.sweep().await;
    }

    // ═══════════════════════════════════════════════════════════════════════
    // THE GOLDEN — chain chore 7, the order's stop 2 (e).
    //
    // The prover rebuilds an account's state by replaying the operations we
    // recorded, from `init_asset_state` (`replay`). A move of the crate that
    // changes what those operations rebuild to — the opening, a transition, the
    // commitment — strands every account already on the chain: its leaf is no
    // longer the state we derive, and its first proof meets `LeafNotFound`. So
    // the states and commitments this build derives were captured ONCE, on
    // `main`'s tree at DART v0.1.0 (`76f766f`, chain chore 6 merged), and every
    // later build must rebuild the same commitments from the same recorded
    // operations, against a tree that holds ONLY the recorded commitments — as
    // the chain does.
    //
    //   GOLDEN_CAPTURE=1 cargo test … the_golden   writes the fixture (once)
    //   cargo test … the_golden                    compares (always)
    //
    // A missing fixture FAILS rather than skips (rule 28). The world is the
    // test master's issuer and investor in two assets: the four operations the
    // order names — a mint, a sender's affirmation, a counter update, a
    // receiver's claim — and the investor party to both assets (chain chore
    // 6's case). The legs are recorded as encrypted, so a later build replays
    // the ciphertexts the chain recorded rather than ones it made itself. Every
    // leg operation records the leg's amount, including the three whose v0.1.0
    // proof did not need it, so a build whose proofs do reads it from here.
    // And every state is recorded with the bytes `write_cached` stores for it
    // — the row a later build proves from before it replays (addendum 2, B).
    // ═══════════════════════════════════════════════════════════════════════

    const GOLDEN: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/tests/fixtures/prover_state/golden.json"
    );
    /// The golden's two assets: numbers in the crate's state, no row anywhere.
    const GOLDEN_A: u32 = 9700;
    const GOLDEN_B: u32 = 9701;

    /// Who, which asset, and each operation with its leg's amount.
    type GoldenPlan = Vec<(&'static str, u32, Vec<(Operation, u64)>)>;

    struct GoldenWorld {
        issuer: crate::keys::ConfidentialKeys,
        investor: crate::keys::ConfidentialKeys,
        seat: crate::keys::ConfidentialKeys,
        /// The tests' master, which seals the cache's rows as `write_cached` does.
        master: EnvMasterSeed,
    }

    impl GoldenWorld {
        fn new() -> Self {
            crate::warm_dart_parameters();
            let master = EnvMasterSeed::new(MASTER.into());
            let keys = |label: crate::keys::DerivationLabel| {
                master.confidential(&label).expect("confidential keys")
            };
            let (issuer, investor, seat) = (
                keys(crate::keys::DerivationLabel::issuer("golden")),
                keys(crate::keys::DerivationLabel::investor("golden")),
                keys(crate::keys::DerivationLabel::platform_tier0()),
            );
            GoldenWorld {
                issuer,
                investor,
                seat,
                master,
            }
        }

        /// The bytes `write_cached` stores for a state: its SCALE encoding, sealed.
        fn sealed(&self, state: &AccountAssetState) -> String {
            hex::encode(
                self.master
                    .seal_state(&state.encode())
                    .expect("seal the state"),
            )
        }

        fn keys(&self, who: &str) -> &crate::keys::ConfidentialKeys {
            match who {
                "issuer" => &self.issuer,
                "investor" => &self.investor,
                other => panic!("the golden names no account {other:?}"),
            }
        }

        /// One leg, issuer to investor, encrypted as the platform encrypts it:
        /// the asset id revealed (ruling 22), the platform seat at index 0.
        fn leg(&self, asset: u32, amount: u64, settlement: u8) -> LegOperand {
            use polymesh_dart::{AssetState, Leg, LegConfig, PolymeshLimits};
            let p = self.seat.inner().public_keys();
            let state = AssetState::new::<PolymeshLimits>(asset, &[(p.acct, p.enc)], &[p.enc])
                .expect("asset state");
            let (enc_keys, med_keys) = state.get_encryption_and_mediator_keys().expect("keys");
            let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
            let config = LegConfig {
                reveal_asset_id: true,
                ..Default::default()
            };
            let (_, encrypted, _) = Leg::new(
                self.issuer.inner().public_keys().enc,
                self.investor.inner().public_keys().enc,
                asset,
                amount,
            )
            .expect("leg")
            .encrypt(&mut rng, config.into(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");
            let mut settlement_ref = [0xc7u8; 32];
            settlement_ref[1] = settlement;
            LegOperand {
                settlement_ref,
                leg_id: 0,
                encrypted: encrypted.encode(),
            }
        }

        /// The plan: who, which asset, which operations — in the order the
        /// chain would see them, so each account's leaves are in the tree before
        /// the next proof needs them.
        fn plan(&self) -> GoldenPlan {
            let one = self.leg(GOLDEN_A, 300, 1);
            let two = self.leg(GOLDEN_B, 100, 2);
            vec![
                (
                    "issuer",
                    GOLDEN_A,
                    vec![
                        (Operation::Mint { amount: 5_000 }, 0),
                        (
                            Operation::SenderAffirmation {
                                leg: one.clone(),
                                amount: 300,
                            },
                            300,
                        ),
                        (
                            Operation::SenderCounterUpdate {
                                leg: one.clone(),
                                amount: 300,
                            },
                            300,
                        ),
                    ],
                ),
                (
                    "issuer",
                    GOLDEN_B,
                    vec![
                        (Operation::Mint { amount: 7_000 }, 0),
                        (
                            Operation::SenderAffirmation {
                                leg: two.clone(),
                                amount: 100,
                            },
                            100,
                        ),
                    ],
                ),
                (
                    "investor",
                    GOLDEN_A,
                    vec![
                        (
                            Operation::ReceiverAffirmation {
                                leg: one.clone(),
                                amount: 300,
                            },
                            300,
                        ),
                        (
                            Operation::ReceiverClaim {
                                leg: one,
                                amount: 300,
                            },
                            300,
                        ),
                    ],
                ),
                (
                    "investor",
                    GOLDEN_B,
                    vec![
                        (
                            Operation::ReceiverAffirmation {
                                leg: two.clone(),
                                amount: 100,
                            },
                            100,
                        ),
                        (
                            Operation::ReceiverClaim {
                                leg: two,
                                amount: 100,
                            },
                            100,
                        ),
                    ],
                ),
            ]
        }
    }

    fn golden_leg_json(leg: &LegOperand) -> serde_json::Value {
        serde_json::json!({
            "settlement_ref": hex::encode(leg.settlement_ref),
            "leg_id": leg.leg_id,
            "encrypted": hex::encode(&leg.encrypted),
        })
    }

    fn golden_leg_of(v: &serde_json::Value) -> LegOperand {
        let bytes = |key: &str| hex::decode(v[key].as_str().expect(key)).expect(key);
        LegOperand {
            settlement_ref: bytes("settlement_ref").try_into().expect("32 bytes"),
            leg_id: v["leg_id"].as_u64().expect("leg_id") as u8,
            encrypted: bytes("encrypted"),
        }
    }

    /// An operation as the golden records it. `leg_amount` is the leg's amount
    /// for every operation that acts on a leg, whether or not its proof took it.
    fn golden_op_json(op: &Operation, leg_amount: u64) -> serde_json::Value {
        match op {
            Operation::Mint { amount } => serde_json::json!({ "op": "mint", "amount": amount }),
            Operation::SenderAffirmation { leg, amount } => serde_json::json!({
                "op": "sender_affirmation", "leg": golden_leg_json(leg), "amount": amount,
                "leg_amount": leg_amount,
            }),
            Operation::SenderCounterUpdate { leg, .. } => serde_json::json!({
                "op": "sender_counter_update", "leg": golden_leg_json(leg), "leg_amount": leg_amount,
            }),
            Operation::ReceiverAffirmation { leg, .. } => serde_json::json!({
                "op": "receiver_affirmation", "leg": golden_leg_json(leg), "leg_amount": leg_amount,
            }),
            Operation::ReceiverClaim { leg, amount } => serde_json::json!({
                "op": "receiver_claim", "leg": golden_leg_json(leg), "amount": amount,
                "leg_amount": leg_amount,
            }),
            other => panic!("the golden records the four operations the order names: {other:?}"),
        }
    }

    fn golden_op_of(v: &serde_json::Value) -> Operation {
        let amount = || v["amount"].as_u64().expect("amount");
        let leg_amount = || v["leg_amount"].as_u64().expect("leg_amount");
        let leg = || golden_leg_of(&v["leg"]);
        match v["op"].as_str().expect("op") {
            "mint" => Operation::Mint { amount: amount() },
            "sender_affirmation" => Operation::SenderAffirmation {
                leg: leg(),
                amount: amount(),
            },
            // THE LEG'S AMOUNT, RECORDED FOR THIS: v0.1.0's proofs for these two
            // took none, v1.0.0's take it — read from the golden, never changed.
            "sender_counter_update" => Operation::SenderCounterUpdate {
                leg: leg(),
                amount: leg_amount(),
            },
            "receiver_affirmation" => Operation::ReceiverAffirmation {
                leg: leg(),
                amount: leg_amount(),
            },
            "receiver_claim" => Operation::ReceiverClaim {
                leg: leg(),
                amount: amount(),
            },
            other => panic!("the golden names no operation {other:?}"),
        }
    }

    fn golden_commitment(state: &AccountAssetState) -> String {
        hex::encode(state.current_commitment().expect("a commitment").encode())
    }

    fn golden_insert(tree: &mut Replica, commitment_hex: &str) {
        let bytes = hex::decode(commitment_hex).expect("hex");
        let commitment =
            <polymesh_dart::AccountStateCommitment as codec::Decode>::decode(&mut &bytes[..])
                .expect("a recorded commitment");
        tree.insert(commitment.as_leaf_value().expect("a leaf value"))
            .expect("insert the recorded leaf");
    }

    /// Which of the state's own fields differ from the recorded state's — the
    /// golden's diagnosis when a commitment does not match.
    fn golden_fields_differing(ours: &AccountAssetState, recorded_hex: &str) -> String {
        let bytes = hex::decode(recorded_hex).expect("hex");
        let Ok(recorded) = <AccountAssetState as codec::Decode>::decode(&mut &bytes[..]) else {
            return "the recorded state does not decode in this build's layout".to_string();
        };
        let (a, b) = (&ours.current_state, &recorded.current_state);
        let fields: [(&str, bool); 9] = [
            ("keys", a.keys.encode() == b.keys.encode()),
            ("balance", a.balance == b.balance),
            ("counter", a.counter == b.counter),
            ("identity", a.identity.encode() == b.identity.encode()),
            ("asset_id", a.asset_id == b.asset_id),
            ("rho", a.rho.encode() == b.rho.encode()),
            (
                "current_rho",
                a.current_rho.encode() == b.current_rho.encode(),
            ),
            ("randomness", a.randomness.encode() == b.randomness.encode()),
            (
                "current_randomness",
                a.current_randomness.encode() == b.current_randomness.encode(),
            ),
        ];
        let differ: Vec<&str> = fields
            .iter()
            .filter(|(_, same)| !same)
            .map(|(name, _)| *name)
            .collect();
        format!("fields that differ from the recorded state: {differ:?}")
    }

    /// Writes the fixture: on `main`'s tree, at v0.1.0, once — and on no other
    /// build. The golden IS v0.1.0's states; a capture on a later pin would
    /// overwrite the evidence with the thing it is evidence against.
    fn golden_capture(w: &GoldenWorld) {
        assert_eq!(
            crate::version::DART_REV,
            "76f766f732fbf290525fce663487d3c7fcc910c8",
            "the golden is captured on DART v0.1.0's tree only (commit 0)"
        );
        crate::warm_dart_parameters();
        let mut tree = Replica::new(1).expect("an account tree");
        let mut accounts = Vec::new();
        for (who, asset, steps) in w.plan() {
            let keys = w.keys(who);
            let (opening, _) = keys
                .inner()
                .init_asset_state(asset, 0, &DID)
                .expect("the registered state");
            insert_leaf(&mut tree, &opening);
            let ops: Vec<Operation> = steps.iter().map(|(op, _)| op.clone()).collect();
            let mut recorded = Vec::new();
            for (k, (op, leg_amount)) in steps.iter().enumerate() {
                let state = replay(keys, &DID, asset, &tree, &ops[..=k])
                    .unwrap_or_else(|e| panic!("{who} in {asset}, operation {k}: {e:#}"));
                insert_leaf(&mut tree, &state);
                recorded.push(serde_json::json!({
                    "operation": golden_op_json(op, *leg_amount),
                    "state": hex::encode(state.encode()),
                    "sealed": w.sealed(&state),
                    "commitment": golden_commitment(&state),
                }));
            }
            let public = keys.inner().public_keys();
            accounts.push(serde_json::json!({
                "who": who,
                "asset": asset,
                "account_public": hex::encode(public.acct.encode()),
                "encryption_public": hex::encode(public.enc.encode()),
                "opening": {
                    "state": hex::encode(opening.encode()),
                    "sealed": w.sealed(&opening),
                    "commitment": golden_commitment(&opening),
                },
                "steps": recorded,
            }));
        }
        let golden = serde_json::json!({
            "provenance": {
                "what": "the states and commitments the prover derives for the test master's issuer \
                         and investor in two assets, from the operations recorded here; chain chore 7, \
                         the order's stop 2 (e)",
                "captured_on": "main at de83461 (chain chore 6 merged), run/chain-chore-7 commit 0",
                "dart": crate::version::DART_REV,
                "by": "prover_state::tests::the_golden_rebuilds_from_its_recorded_operations, \
                       GOLDEN_CAPTURE=1",
                "master": "the tests' MASTER; labels issuer:golden, investor:golden, platform_tier0",
                "sealed": "each state as write_cached stores it in chain_account_states: its SCALE \
                           encoding sealed by the master (seal_state); addendum 2, B",
                "did": hex::encode(DID),
            },
            "accounts": accounts,
        });
        std::fs::create_dir_all(std::path::Path::new(GOLDEN).parent().expect("a directory"))
            .expect("the fixture directory");
        std::fs::write(
            GOLDEN,
            serde_json::to_string_pretty(&golden).expect("json") + "\n",
        )
        .expect("write the golden");
    }

    /// THE HEAL, COMPARED: every account's opening, then every step, rebuilt by
    /// this build from the recorded operations against a tree of the recorded
    /// commitments alone. `None` when all thirteen match; else the first that
    /// does not, naming the account, the step and the fields that differ. The
    /// keys are asserted outright: they must not move on any build.
    fn golden_heal_first_difference(w: &GoldenWorld) -> Option<String> {
        let text = std::fs::read_to_string(GOLDEN).unwrap_or_else(|e| {
            panic!(
                "the golden is missing ({GOLDEN}): {e} — it is captured once on v0.1.0's tree \
                 with GOLDEN_CAPTURE=1; a missing golden fails, never skips (rule 28)"
            )
        });
        let golden: serde_json::Value = serde_json::from_str(&text).expect("the golden's json");
        let accounts = golden["accounts"].as_array().expect("accounts");
        assert_eq!(accounts.len(), 4, "two accounts in two assets");

        // THE TREE THE CHAIN HOLDS: the recorded commitments and nothing else.
        let mut tree = Replica::new(1).expect("an account tree");
        for account in accounts {
            golden_insert(
                &mut tree,
                account["opening"]["commitment"].as_str().expect("opening"),
            );
            for step in account["steps"].as_array().expect("steps") {
                golden_insert(&mut tree, step["commitment"].as_str().expect("commitment"));
            }
        }

        for account in accounts {
            let who = account["who"].as_str().expect("who");
            let asset = account["asset"].as_u64().expect("asset") as u32;
            let keys = w.keys(who);
            let public = keys.inner().public_keys();
            assert_eq!(
                (
                    hex::encode(public.acct.encode()),
                    hex::encode(public.enc.encode())
                ),
                (
                    account["account_public"].as_str().expect("key").to_string(),
                    account["encryption_public"]
                        .as_str()
                        .expect("key")
                        .to_string()
                ),
                "{who}: this build derives different keys from the same master and label"
            );

            crate::warm_dart_parameters();
            let (opening, _) = keys
                .inner()
                .init_asset_state(asset, 0, &DID)
                .expect("the registered state");
            if golden_commitment(&opening)
                != account["opening"]["commitment"].as_str().expect("opening")
            {
                return Some(format!(
                    "{who} in {asset}: the opening this build derives is not the opening the chain \
                     holds — {}",
                    golden_fields_differing(
                        &opening,
                        account["opening"]["state"].as_str().expect("state")
                    )
                ));
            }

            let steps = account["steps"].as_array().expect("steps");
            let ops: Vec<Operation> = steps
                .iter()
                .map(|s| golden_op_of(&s["operation"]))
                .collect();
            for (k, step) in steps.iter().enumerate() {
                let state = match replay(keys, &DID, asset, &tree, &ops[..=k]) {
                    Ok(state) => state,
                    Err(e) => {
                        return Some(format!(
                            "{who} in {asset}: the recorded operations 0..={k} do not replay: {e:#}"
                        ))
                    }
                };
                if golden_commitment(&state) != step["commitment"].as_str().expect("commitment") {
                    return Some(format!(
                        "{who} in {asset}, after operation {k} ({}): the state this build \
                         rebuilds is not the state the chain holds — {}",
                        step["operation"]["op"],
                        golden_fields_differing(&state, step["state"].as_str().expect("state"))
                    ));
                }
            }
        }
        None
    }

    /// (ii) THE HEAL AS IT STANDS — pinned as the measured fact it is on DART
    /// v1.0.0, not left red (addendum 2, B (ii); the paper `fiamora-chain-
    /// chore-7-f1-measured-12nov.md`). A pre-upgrade account cannot be rebuilt
    /// by replay from this build's opening: the first account fails at its
    /// opening, and exactly the identity and the four random fields differ —
    /// the keys, the balance, the counter and the asset do not. If the heal is
    /// ever mended (the founder's ruling: re-tokenise, or a migration of ours
    /// — (iii) below measures one), THIS test is what changes with it.
    ///
    /// On commit 0's tree (v0.1.0) the same comparison found no difference;
    /// `GOLDEN_CAPTURE=1` still routes here, and `golden_capture` refuses any
    /// build but that one.
    #[test]
    fn the_golden_heal_as_it_stands_cannot_rebuild_a_pre_upgrade_account() {
        let w = GoldenWorld::new();
        if std::env::var_os("GOLDEN_CAPTURE").is_some() {
            golden_capture(&w);
        }
        assert_eq!(
            golden_heal_first_difference(&w).as_deref(),
            Some(
                "issuer in 9700: the opening this build derives is not the opening the chain \
                 holds — fields that differ from the recorded state: [\"identity\", \"rho\", \
                 \"current_rho\", \"randomness\", \"current_randomness\"]"
            ),
            "the heal as it stands, on DART v1.0.0"
        );
    }

    /// THE CACHE'S ROWS, AS RECORDED (addendum 2, B). The gateway proves from a
    /// row of `chain_account_states` where it is current, and replays only
    /// where it is absent or stale (`resolve_for_proof`). So the golden holds
    /// each state as `write_cached` sealed it, and this asks of every one:
    /// does the row this build opens decode to the state recorded beside it,
    /// committing to the same leaf? Sealing is ours, not the crate's; the
    /// decode is the crate's layout. Whether such a row is current and still
    /// PROVES on a later build is asked where that build is.
    #[test]
    fn the_golden_sealed_rows_open_to_its_states() {
        let w = GoldenWorld::new();
        let text = std::fs::read_to_string(GOLDEN).expect("the golden");
        let golden: serde_json::Value = serde_json::from_str(&text).expect("the golden's json");
        let mut rows = 0;
        for account in golden["accounts"].as_array().expect("accounts") {
            let who = account["who"].as_str().expect("who");
            let asset = account["asset"].as_u64().expect("asset");
            let steps = account["steps"].as_array().expect("steps");
            for recorded in std::iter::once(&account["opening"]).chain(steps.iter()) {
                let sealed =
                    hex::decode(recorded["sealed"].as_str().expect("sealed")).expect("hex");
                let plain = w
                    .master
                    .open_state(&sealed)
                    .expect("open the row")
                    .unwrap_or_else(|| panic!("{who} in {asset}: the row does not open"));
                let state = <AccountAssetState as codec::Decode>::decode(&mut &plain[..])
                    .unwrap_or_else(|e| {
                        panic!("{who} in {asset}: the row opens and does not decode: {e}")
                    });
                assert_eq!(
                    golden_commitment(&state),
                    recorded["commitment"].as_str().expect("commitment"),
                    "{who} in {asset}: the row opens to another state — {}",
                    golden_fields_differing(&state, recorded["state"].as_str().expect("state"))
                );
                rows += 1;
            }
        }
        assert_eq!(rows, 13, "four openings and nine steps");
    }

    // ── ADDENDUM 2, B: THE THREE QUESTIONS OF A PRE-UPGRADE ACCOUNT ──────────
    //
    // (i) the cache: does a row sealed before the pin moved still prove after?
    //     `the_golden_sealed_rows_open_to_its_states` above, and
    //     `the_golden_sealed_rows_are_current_and_still_prove` below.
    // (ii) the heal as it stands:
    //     `the_golden_heal_as_it_stands_cannot_rebuild_a_pre_upgrade_account` —
    //     it cannot, on DART v1.0.0, at the opening, as the reading measured;
    //     pinned as that fact.
    // (iii) the heal with the legacy opening and a `from_v0` history:
    //     `the_golden_heals_with_the_legacy_opening_and_a_previous_format_history`,
    //     test-only. It measures what a migration of ours would cost and whether
    //     it reproduces the leaves. It is NOT the migration: nothing of it enters
    //     this module's production code until the founder rules.

    fn golden_json() -> serde_json::Value {
        serde_json::from_str(&std::fs::read_to_string(GOLDEN).expect("the golden"))
            .expect("the golden's json")
    }

    /// A recorded row, opened as `read_cached` opens one.
    fn golden_open(w: &GoldenWorld, recorded: &serde_json::Value) -> AccountAssetState {
        let sealed = hex::decode(recorded["sealed"].as_str().expect("sealed")).expect("hex");
        let plain = w
            .master
            .open_state(&sealed)
            .expect("open the row")
            .expect("the row opens");
        <AccountAssetState as codec::Decode>::decode(&mut &plain[..]).expect("the row decodes")
    }

    /// (i) THE CACHE, ON THIS BUILD. The rows a v0.1.0 build sealed, opened
    /// here: each account's last row is CURRENT against the chain's own tree
    /// and spent nullifiers — its leaf present, its nullifier unpublished —
    /// while the opening it moved past is not (rule 20's pair). And a sender's
    /// and a receiver's affirmation built FROM those rows, on a new leg of the
    /// old asset made by this build, verify under the crate's own verifier.
    /// Green means an account that has acted proves on from its row after the
    /// upgrade, and only the heal is in question.
    #[tokio::test]
    async fn the_golden_sealed_rows_are_current_and_still_prove() {
        let w = GoldenWorld::new();
        let golden = golden_json();
        let accounts = golden["accounts"].as_array().expect("accounts");

        // THE CHAIN AS THE GOLDEN LEFT IT: every recorded leaf in the tree, and
        // the nullifier of every state an account moved past, published.
        let mut tree = Replica::new(1).expect("an account tree");
        let mut published = Published::default();
        let mut last: Vec<(String, u32, AccountAssetState)> = Vec::new();
        for account in accounts {
            let who = account["who"].as_str().expect("who").to_string();
            let asset = account["asset"].as_u64().expect("asset") as u32;
            let steps = account["steps"].as_array().expect("steps");
            let rows: Vec<&serde_json::Value> = std::iter::once(&account["opening"])
                .chain(steps.iter())
                .collect();
            let states: Vec<AccountAssetState> = rows.iter().map(|r| golden_open(&w, r)).collect();
            for row in &rows {
                golden_insert(&mut tree, row["commitment"].as_str().expect("commitment"));
            }
            let (current, moved_past) = states.split_last().expect("an opening at least");
            for state in moved_past {
                published.publish(state);
            }
            last.push((who, asset, current.clone()));
        }

        for (who, asset, state) in &last {
            assert!(
                is_current(&tree, &published, state)
                    .await
                    .expect("judge the row"),
                "{who} in {asset}: the row a v0.1.0 build sealed is current on this build"
            );
        }
        let superseded = golden_open(&w, &accounts[0]["opening"]);
        assert!(
            !is_current(&tree, &published, &superseded)
                .await
                .expect("judge the row"),
            "and a row the account moved past is not — the same leaf, its nullifier published"
        );

        // A NEW LEG OF THE OLD ASSET, made by this build: the issuer sends 50 of
        // asset 9700 to the investor, each proving from its v0.1.0 row.
        const NEW: u64 = 50;
        let leg = w.leg(GOLDEN_A, NEW, 3);
        let (leg_ref, encrypted) = leg.decode(0).expect("this build's own leg");
        tree.set_block_number(9_701)
            .expect("the tree knows its block");
        let root = tree.root().expect("a root to verify against");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let row = |who: &str| {
            last.iter()
                .find(|(w, a, _)| w == who && *a == GOLDEN_A)
                .map(|(_, _, s)| s.clone())
                .expect("the account's row in the old asset")
        };

        let mut issuer = row("issuer");
        let sender = crate::burst::build_sender_affirmation(
            &w.issuer,
            &leg_ref,
            NEW,
            &encrypted,
            &mut issuer,
            &tree,
        )
        .expect("a sender's affirmation builds from the v0.1.0 row");
        sender
            .verify(&encrypted, &root, &mut rng)
            .expect("and the crate's own verifier accepts it");

        let mut investor = row("investor");
        let receiver = crate::burst::build_receiver_affirmation(
            &w.investor,
            &leg_ref,
            &encrypted,
            NEW,
            &mut investor,
            &tree,
        )
        .expect("a receiver's affirmation builds from the v0.1.0 row");
        receiver
            .verify(&encrypted, &root, &mut rng)
            .expect("and the crate's own verifier accepts it");
    }

    /// THE LEGACY OPENING — test-only (iii). v0.1.0 derived an account's
    /// opening with arkworks' field hasher as it was released before the
    /// fork's RFC 9380 correction (`arkworks-algebra` `ece0f9c`), which the fork
    /// keeps as `LegacyFieldHasher`: once for the identity scalar (label
    /// "account-identity"), once for the commitment randomness (label
    /// "commitment and rho randomness" over `secret // identity // asset_id //
    /// counter`, `polymesh-dart@76f766f` `src/bp/keys.rs` 229–250). Built here
    /// through the crate's public `new_given_randomness`.
    fn legacy_opening(
        keys: &crate::keys::ConfidentialKeys,
        asset: u32,
        did: &[u8],
    ) -> AccountAssetState {
        use ark_ff::field_hashers::{HashToField, LegacyFieldHasher};
        use blake2::Blake2b512;
        use polymesh_dart::PallasScalar;
        const COUNTER: u16 = 0;
        let keys = keys.inner();
        let id: PallasScalar =
            <LegacyFieldHasher<Blake2b512> as HashToField<PallasScalar>>::new(b"account-identity")
                .hash_to_field::<1>(did)[0];
        let mut seed = keys.acct.secret.encode();
        seed.extend(b"//");
        seed.extend(did);
        seed.extend(b"//");
        seed.extend(asset.to_le_bytes());
        seed.extend(b"//");
        seed.extend(COUNTER.to_le_bytes());
        let [randomness, rho_randomness]: [PallasScalar; 2] =
            <LegacyFieldHasher<Blake2b512> as HashToField<PallasScalar>>::new(
                b"commitment and rho randomness",
            )
            .hash_to_field(&seed);
        let state = polymesh_dart_bp::account::AccountState::new_given_randomness(
            id,
            keys.acct.public.get_affine().expect("the account point"),
            keys.enc.public.get_affine().expect("the encryption point"),
            asset,
            COUNTER,
            randomness,
            rho_randomness,
            polymesh_dart::poseidon_params().params.clone(),
        )
        .expect("the legacy opening");
        AccountAssetState {
            current_state: state.try_into().expect("the wrapper's state"),
            pending_state: None,
        }
    }

    /// (iii) THE HEAL WITH THE LEGACY OPENING AND A `from_v0` HISTORY — test-
    /// only, and what it measures is a migration's cost and reach:
    ///
    /// - the opening: `legacy_opening`, compared with the recorded opening;
    /// - the history: each recorded leg is a v0.1.0 leg, which this build does
    ///   not decode (asserted) and `LegEncrypted::from_v0` does — opened in the
    ///   account's own role, its amount compared with the operation's;
    /// - the fold: each operation advanced through the crate's own state
    ///   methods (`mint`, `get_sender_affirm_state`, …, `commit_pending_state`)
    ///   — the transitions v1.0.0's proofs take (`state_method` in
    ///   `src/bp/affirmation_proofs.rs`' macros) — rather than through a proof
    ///   over the converted leg, which the crate says "decrypts but every
    ///   affirmation proof for it is rejected" (`src/bp/leg.rs` 1516–1518); and
    ///   every step compared with the recorded leaf.
    #[test]
    fn the_golden_heals_with_the_legacy_opening_and_a_previous_format_history() {
        use polymesh_dart::LegRole;
        let w = GoldenWorld::new();
        let golden = golden_json();
        for account in golden["accounts"].as_array().expect("accounts") {
            let who = account["who"].as_str().expect("who");
            let asset = account["asset"].as_u64().expect("asset") as u32;
            let keys = w.keys(who);
            let mut state = legacy_opening(keys, asset, &DID);
            assert_eq!(
                golden_commitment(&state),
                account["opening"]["commitment"].as_str().expect("opening"),
                "{who} in {asset}: the legacy opening is not the leaf the chain holds — {}",
                golden_fields_differing(
                    &state,
                    account["opening"]["state"].as_str().expect("state")
                )
            );
            for (k, step) in account["steps"]
                .as_array()
                .expect("steps")
                .iter()
                .enumerate()
            {
                let recorded = &step["operation"];
                if let Some(leg) = recorded.get("leg") {
                    let leg = golden_leg_of(leg);
                    let encrypted = <polymesh_dart::LegEncrypted as codec::Decode>::decode(
                        &mut &leg.encrypted[..],
                    )
                    .expect("the harvested bytes are a LegEncrypted");
                    assert!(
                        encrypted.decode().is_err(),
                        "{who} in {asset}, step {k}: this build does not read a v0.1.0 leg"
                    );
                    let (converted, revealed, _mediators) = encrypted
                        .from_v0()
                        .expect("from_v0 reads the previous format");
                    assert_eq!(revealed, Some(asset), "the v0.1.0 leg revealed its asset");
                    let role = if who == "issuer" {
                        LegRole::sender()
                    } else {
                        LegRole::receiver()
                    };
                    let opened = converted
                        .decrypt(role, keys.inner())
                        .expect("and decrypts in the account's own role");
                    assert_eq!(
                        opened.amount,
                        recorded["leg_amount"].as_u64().expect("leg_amount"),
                        "{who} in {asset}, step {k}: the leg's amount, read through from_v0"
                    );
                }
                let change = match golden_op_of(recorded) {
                    Operation::Mint { amount } => state.mint(amount),
                    Operation::SenderAffirmation { amount, .. } => {
                        state.get_sender_affirm_state(amount)
                    }
                    Operation::SenderCounterUpdate { .. } => {
                        state.get_state_for_decreasing_counter()
                    }
                    Operation::ReceiverAffirmation { .. } => state.get_receiver_affirm_state(),
                    Operation::ReceiverClaim { amount, .. } => {
                        state.get_state_for_claiming_received(amount)
                    }
                    other => panic!("the golden records no {other:?}"),
                };
                change.unwrap_or_else(|e| panic!("{who} in {asset}, step {k}: {e:?}"));
                assert!(state.commit_pending_state().expect("promote"));
                assert_eq!(
                    golden_commitment(&state),
                    step["commitment"].as_str().expect("commitment"),
                    "{who} in {asset}, after step {k}: the legacy heal is not the leaf the chain \
                     holds — {}",
                    golden_fields_differing(&state, step["state"].as_str().expect("state"))
                );
            }
        }
    }

    /// The golden's seat catalogue: the platform seat at index 0 on both assets,
    /// each bounded by the issuer's mint.
    fn golden_catalogue() -> crate::watcher::SeatCatalogue {
        crate::watcher::SeatCatalogue {
            key_indices: vec![0],
            mediator_indices: vec![0],
            max_asset_id: Some(GOLDEN_B),
            supplies: [(GOLDEN_A, 5_000), (GOLDEN_B, 5_000)].into(),
        }
    }

    /// A recorded leg: `(settlement_ref, leg_id, bytes, asset, the leg's amount)`.
    type GoldenLeg = ([u8; 32], u8, Vec<u8>, u32, u64);

    /// Every leg the golden records, once — v0.1.0's ciphertexts, as the chain
    /// holds them.
    fn golden_legs() -> Vec<GoldenLeg> {
        let golden = golden_json();
        let mut out: Vec<GoldenLeg> = Vec::new();
        for account in golden["accounts"].as_array().expect("accounts") {
            let asset = account["asset"].as_u64().expect("asset") as u32;
            for step in account["steps"].as_array().expect("steps") {
                let recorded = &step["operation"];
                if let Some(leg) = recorded.get("leg") {
                    let leg = golden_leg_of(leg);
                    let amount = recorded["leg_amount"].as_u64().expect("leg_amount");
                    if !out
                        .iter()
                        .any(|(r, i, ..)| (*r, *i) == (leg.settlement_ref, leg.leg_id))
                    {
                        out.push((leg.settlement_ref, leg.leg_id, leg.encrypted, asset, amount));
                    }
                }
            }
        }
        out
    }

    /// THE REVIEW'S FINDING 1, ON OUR OWN SIDE — A PRE-UPGRADE LEG OF OURS
    /// OPENS, READ THROUGH. The golden's legs are v0.1.0's, encrypted to the
    /// golden's platform seat: this build's layout does not decode one, and
    /// `try_open_leg` — the one opener tier 2, the ingest, the leg rows and the
    /// history share — opens every one under the seat, to the recorded asset
    /// and amount. The first draft named and set such a leg aside, so the
    /// watcher would have dropped a pre-upgrade settlement of ours that v0.1.0
    /// kept; the stranger's half is the watcher's
    /// (`a_leg_of_the_previous_format_is_read_through_and_classified_as_before`).
    #[test]
    fn a_pre_upgrade_leg_of_ours_opens_read_through() {
        let w = GoldenWorld::new();
        let legs = golden_legs();
        assert_eq!(legs.len(), 2, "the golden settles two legs, one per asset");
        for (settlement_ref, leg_id, bytes, asset, amount) in legs {
            let leg = <polymesh_dart::LegEncrypted as codec::Decode>::decode(&mut &bytes[..])
                .expect("the harvested bytes are a LegEncrypted");
            assert!(
                crate::watcher::is_previous_format(&leg),
                "{}/{leg_id}: a v0.1.0 leg",
                hex::encode(settlement_ref)
            );
            let opened =
                crate::watcher::try_open_leg(&w.seat.inner().enc, &golden_catalogue(), &leg)
                    .unwrap_or_else(|| {
                        panic!(
                            "{}/{leg_id}: a pre-upgrade leg of ours does not open under our seat",
                            hex::encode(settlement_ref)
                        )
                    });
            assert_eq!((opened.asset_id, opened.amount), (asset, amount));
            assert_eq!(
                opened.sender.encode(),
                w.issuer.inner().public_keys().enc.encode(),
                "the issuer sent it"
            );
        }
    }

    /// THE REVIEW'S FINDING 2 — THE HISTORY REFUSES A PRE-UPGRADE LEG BY NAME
    /// (rule 29). Each golden leg, attributed to its sender and to its
    /// receiver, is an error that names the leg, the side, the asset and the
    /// previous format, and says the watcher's history holds it; this build's
    /// own leg of the same shape attributes as it always did, and a leg of the
    /// other asset is no part of this asset's history — refused by nothing.
    #[test]
    fn the_history_refuses_a_pre_upgrade_leg_by_name() {
        let w = GoldenWorld::new();
        let seat = &w.seat.inner().enc;
        let catalogue = golden_catalogue();
        let issuer = w.issuer.inner().public_keys().enc.encode();
        let investor = w.investor.inner().public_keys().enc.encode();
        for (settlement_ref, leg_id, bytes, asset, _) in golden_legs() {
            for (account, side) in [(&issuer, "Sender"), (&investor, "Receiver")] {
                let refused = attribute_leg(
                    seat,
                    &catalogue,
                    account,
                    asset,
                    &settlement_ref,
                    usize::from(leg_id),
                    &bytes,
                )
                .expect_err("a pre-upgrade leg is not attributed for a replay");
                let words = format!("{refused:#}");
                for needle in [
                    format!("settlement {} leg {leg_id}", hex::encode(settlement_ref)),
                    format!("({side}) in asset {asset}"),
                    crate::watcher::PREVIOUS_FORMAT.to_string(),
                    "The watcher's history holds the leg".to_string(),
                ] {
                    assert!(words.contains(&needle), "{needle:?} not in: {words}");
                }
            }
            let other = if asset == GOLDEN_A {
                GOLDEN_B
            } else {
                GOLDEN_A
            };
            assert_eq!(
                attribute_leg(
                    seat,
                    &catalogue,
                    &issuer,
                    other,
                    &settlement_ref,
                    usize::from(leg_id),
                    &bytes
                )
                .expect("another asset's leg is skipped, not refused"),
                None
            );
        }
        let current = w.leg(GOLDEN_A, 300, 9);
        assert_eq!(
            attribute_leg(
                seat,
                &catalogue,
                &issuer,
                GOLDEN_A,
                &current.settlement_ref,
                0,
                &current.encrypted
            )
            .expect("this build's leg attributes"),
            Some((Role::Sender, 300))
        );
        assert_eq!(
            attribute_leg(
                seat,
                &catalogue,
                &investor,
                GOLDEN_A,
                &current.settlement_ref,
                0,
                &current.encrypted
            )
            .expect("this build's leg attributes"),
            Some((Role::Receiver, 300))
        );
    }
}
