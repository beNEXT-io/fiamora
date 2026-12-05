//! THE RECORDED-READS SEAM — one home for the storage reads the runners and
//! the classifier make (PR 10, G1; the architect's ruling on r1 §3).
//!
//! # Why one seam
//!
//! Five items of PR 10 each wanted a stand-in for a handful of node reads —
//! `confirm()`'s finality fallback, the prover's replica, the claim's "has the
//! chain already claimed this leg", the burst's "is this account registered",
//! the classifier's leg count and legs. One trait rather than five (rule 9):
//! implemented once for the live `Api` and once for a recorded map, so every
//! red test above drives through the same door, and a recording made from the
//! node once can be replayed for ever.
//!
//! # Finality is the citation
//!
//! `LiveReads::at_finalized` reads `chain_getFinalizedHead` once and every
//! storage read then goes through `query_at(that hash)`. A proof built against
//! these reads is built on a state the chain will not abandon (F-S6-1; item
//! 3(d)) — `api.query()` alone reads at the node's BEST head, which a fork can
//! take away.
//!
//! # Bytes at the boundary
//!
//! Payload reads return SCALE bytes, and the callers decode into their own
//! types — the prover's or the chain's — exactly as they did before. The seam
//! records what the node sent, not what we made of it: that is what makes a
//! recording honest, and what keeps the generated types out of a trait that
//! tests have to construct values for.

use anyhow::{Context, Result};
use codec::{Decode, Encode};
use polymesh_api_client::BlockHash;
use std::collections::BTreeMap;

/// A party on a leg, as `LegAffirmationStatus` is keyed on the chain.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LegParty {
    /// The leg's sender.
    Sender,
    /// The leg's receiver.
    Receiver,
    /// A mediator, by its key index in the asset's mediator set.
    Mediator(u8),
}

impl LegParty {
    /// The pallet's `LegAffirmParty` in SCALE: `Sender` 0, `Receiver` 1,
    /// `Mediator(id)` 2 then the id — decoded into the chain's own type at the
    /// call, so no generated path is named here.
    pub fn encode(self) -> Vec<u8> {
        match self {
            LegParty::Sender => vec![0],
            LegParty::Receiver => vec![1],
            LegParty::Mediator(id) => vec![2, id],
        }
    }

    fn key(self) -> String {
        match self {
            LegParty::Sender => "sender".into(),
            LegParty::Receiver => "receiver".into(),
            LegParty::Mediator(id) => format!("mediator{id}"),
        }
    }
}

/// `AffirmationStatus` as the pallet stores it, by index.
pub mod affirmation {
    /// Nothing recorded for the party yet.
    pub const PENDING: u8 = 0;
    /// The party has affirmed.
    pub const AFFIRMED: u8 = 1;
    /// The party has rejected.
    pub const REJECTED: u8 = 2;
    /// The party's leg is finalized — for a receiver, its claim has landed.
    pub const FINALIZED: u8 = 3;
}

/// `SettlementStatus` as the pallet stores it, by index.
pub mod settlement {
    /// Created; affirmations outstanding.
    pub const PENDING: u8 = 0;
    /// Every party affirmed; the receiver's claim and the sender's counter update are owed.
    pub const EXECUTED: u8 = 1;
    /// A party rejected it.
    pub const REJECTED: u8 = 2;
    /// Every party's final act landed. The pallet's `finalize()` prunes the legs and
    /// every affirmation status at this moment; the state is what survives.
    pub const FINALIZED: u8 = 3;
}

/// The asset tree's current root as the chain publishes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssetRootRead {
    /// The block the root was published at.
    pub block_number: u32,
    /// The chain's clock at that publication, milliseconds.
    pub timestamp_ms: u64,
    /// The root, SCALE-encoded as the chain holds it.
    pub root: Vec<u8>,
}

/// The reads. Every one is taken at the head `at()` names.
#[allow(async_fn_in_trait)]
pub trait ChainReads {
    /// The finalized head the reads are taken at — number and hash.
    fn at(&self) -> (u32, BlockHash);
    /// The finalized head as it is NOW — a fresh `chain_getFinalizedHead`, for a
    /// caller waiting for finality to pass a block. `at()` is fixed; this moves.
    async fn finalized_head_now(&self) -> Result<(u32, BlockHash)>;
    /// The block number of a hash, from its header — `None` for a hash the node does not hold.
    async fn header_number(&self, hash: BlockHash) -> Result<Option<u32>>;
    /// The canonical hash at a number on the finalized chain — `None` past the head.
    async fn block_hash(&self, number: u32) -> Result<Option<BlockHash>>;
    /// Whether the block at `hash` carries the extrinsic with that hash.
    async fn block_holds_extrinsic(&self, hash: BlockHash, extrinsic: &[u8; 32]) -> Result<bool>;
    /// `SettlementState(ref)` — the status, SCALE-encoded, or `None` when the chain holds no settlement.
    async fn settlement_state(&self, reference: &[u8; 32]) -> Result<Option<Vec<u8>>>;
    /// `SettlementLegCount(ref)`.
    async fn settlement_leg_count(&self, reference: &[u8; 32]) -> Result<Option<u32>>;
    /// `SettlementLegs((ref, leg))` — the ciphertext, SCALE-encoded; `None` once finalization cleared it.
    async fn settlement_leg(&self, reference: &[u8; 32], leg_id: u8) -> Result<Option<Vec<u8>>>;
    /// `LegAffirmationStatus((ref, leg, party))` — the status index (see [`affirmation`]), or `None`.
    async fn leg_affirmation_status(
        &self,
        reference: &[u8; 32],
        leg_id: u8,
        party: LegParty,
    ) -> Result<Option<u8>>;
    /// `AccountAssetRegistrations((account, asset))` — a `ValueQuery`: `false` for a pair never seen.
    async fn account_asset_registered(&self, account_key: &[u8], asset: u32) -> Result<bool>;
    /// The account tree's height.
    async fn account_tree_height(&self) -> Result<u8>;
    /// `NextAccountLeafIndex`.
    async fn next_account_leaf_index(&self) -> Result<u64>;
    /// `AccountLeaves(index)` — the commitment, SCALE-encoded.
    async fn account_leaf(&self, index: u64) -> Result<Option<Vec<u8>>>;
    /// `AccountCurveTreeCurrentRoot`'s block — the block at which anyone last updated the account tree.
    async fn account_tree_last_update_block(&self) -> Result<u32>;
    /// `AssetCurveTreeCurrentRoot`.
    async fn asset_tree_current_root(&self) -> Result<Option<AssetRootRead>>;
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// The recording's keys — one function per read, shared by the recorder and
/// the stand-in so a key typed twice cannot drift.
pub mod keys {
    use super::{hex, LegParty};
    /// `header_number:<hash>`.
    pub fn header_number(hash: &[u8]) -> String {
        format!("header_number:{}", hex(hash))
    }
    /// `block_hash:<number>`.
    pub fn block_hash(number: u32) -> String {
        format!("block_hash:{number}")
    }
    /// `block_holds_extrinsic:<block hash>:<extrinsic hash>`.
    pub fn block_holds_extrinsic(hash: &[u8], extrinsic: &[u8]) -> String {
        format!("block_holds_extrinsic:{}:{}", hex(hash), hex(extrinsic))
    }
    /// `settlement_state:<ref>`.
    pub fn settlement_state(reference: &[u8]) -> String {
        format!("settlement_state:{}", hex(reference))
    }
    /// `settlement_leg_count:<ref>`.
    pub fn settlement_leg_count(reference: &[u8]) -> String {
        format!("settlement_leg_count:{}", hex(reference))
    }
    /// `settlement_leg:<ref>:<leg>`.
    pub fn settlement_leg(reference: &[u8], leg_id: u8) -> String {
        format!("settlement_leg:{}:{leg_id}", hex(reference))
    }
    /// `leg_affirmation_status:<ref>:<leg>:<party>`.
    pub fn leg_affirmation_status(reference: &[u8], leg_id: u8, party: LegParty) -> String {
        format!(
            "leg_affirmation_status:{}:{leg_id}:{}",
            hex(reference),
            party.key()
        )
    }
    /// `account_asset_registered:<account key>:<asset>`.
    pub fn account_asset_registered(account_key: &[u8], asset: u32) -> String {
        format!("account_asset_registered:{}:{asset}", hex(account_key))
    }
    /// `account_tree_height`.
    pub const ACCOUNT_TREE_HEIGHT: &str = "account_tree_height";
    /// `next_account_leaf_index`.
    pub const NEXT_ACCOUNT_LEAF_INDEX: &str = "next_account_leaf_index";
    /// `account_leaf:<index>`.
    pub fn account_leaf(index: u64) -> String {
        format!("account_leaf:{index}")
    }
    /// `account_tree_last_update_block`.
    pub const ACCOUNT_TREE_LAST_UPDATE_BLOCK: &str = "account_tree_last_update_block";
    /// `asset_tree_current_root`.
    pub const ASSET_TREE_CURRENT_ROOT: &str = "asset_tree_current_root";
}

// ── The live reads ──────────────────────────────────────────────────────────

/// The node's storage, read at the finalized head fixed when this was made.
pub struct LiveReads<'a> {
    api: &'a crate::Api,
    number: u32,
    hash: BlockHash,
}

impl<'a> LiveReads<'a> {
    /// Fixes the finalized head — one `chain_getFinalizedHead` and its header —
    /// and reads everything after at that hash.
    pub async fn at_finalized(api: &'a crate::Api) -> Result<Self> {
        use crate::ChainApi as _;
        let hash = api
            .client()
            .get_finalized_block()
            .await
            .context("read the finalized head (chain_getFinalizedHead)")?;
        let number = api
            .client()
            .get_block_header(Some(hash))
            .await
            .context("read the finalized head's header")?
            .context("the finalized head has no header")?
            .number;
        Ok(Self { api, number, hash })
    }

    fn chain_ref(
        reference: &[u8; 32],
    ) -> Result<crate::polymesh::types::polymesh_dart::bp::leg::SettlementRef> {
        let ours = polymesh_dart::SettlementRef(*reference);
        Decode::decode(&mut &ours.encode()[..]).context("the reference as the chain's own type")
    }
}

impl ChainReads for LiveReads<'_> {
    fn at(&self) -> (u32, BlockHash) {
        (self.number, self.hash)
    }

    async fn finalized_head_now(&self) -> Result<(u32, BlockHash)> {
        use crate::ChainApi as _;
        let hash = self
            .api
            .client()
            .get_finalized_block()
            .await
            .context("read the finalized head (chain_getFinalizedHead)")?;
        let number = self
            .header_number(hash)
            .await?
            .context("the finalized head has no header")?;
        Ok((number, hash))
    }

    async fn header_number(&self, hash: BlockHash) -> Result<Option<u32>> {
        use crate::ChainApi as _;
        Ok(self
            .api
            .client()
            .get_block_header(Some(hash))
            .await
            .with_context(|| format!("read the header of 0x{}", hex(&hash.0)))?
            .map(|h| h.number))
    }

    async fn block_hash(&self, number: u32) -> Result<Option<BlockHash>> {
        use crate::ChainApi as _;
        self.api
            .client()
            .get_block_hash(number)
            .await
            .with_context(|| format!("read the canonical hash at block {number}"))
    }

    async fn block_holds_extrinsic(&self, hash: BlockHash, extrinsic: &[u8; 32]) -> Result<bool> {
        use crate::ChainApi as _;
        let block = self
            .api
            .client()
            .get_block(Some(hash))
            .await
            .with_context(|| format!("read block 0x{}", hex(&hash.0)))?;
        Ok(block
            .map(|b| {
                b.find_extrinsic(polymesh_api_client::TxHash::from_slice(extrinsic))
                    .is_some()
            })
            .unwrap_or(false))
    }

    async fn settlement_state(&self, reference: &[u8; 32]) -> Result<Option<Vec<u8>>> {
        let state = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .settlement_state(Self::chain_ref(reference)?)
            .await
            .context("read SettlementState")?;
        Ok(state.map(|s| s.encode()))
    }

    /// The chain stores the count as `Compact<u32>`, and since codegen 3.9.1
    /// the generated accessor keeps the wrapper (chain chore 8): unwrapped here,
    /// so the trait still answers a plain `u32`.
    async fn settlement_leg_count(&self, reference: &[u8; 32]) -> Result<Option<u32>> {
        let count = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .settlement_leg_count(Self::chain_ref(reference)?)
            .await
            .context("read SettlementLegCount")?;
        Ok(count.map(|count| count.0))
    }

    async fn settlement_leg(&self, reference: &[u8; 32], leg_id: u8) -> Result<Option<Vec<u8>>> {
        let leg = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .settlement_legs(Self::chain_ref(reference)?, leg_id)
            .await
            .with_context(|| format!("read SettlementLegs leg {leg_id}"))?;
        Ok(leg.map(|l| l.encode()))
    }

    async fn leg_affirmation_status(
        &self,
        reference: &[u8; 32],
        leg_id: u8,
        party: LegParty,
    ) -> Result<Option<u8>> {
        let party_chain = Decode::decode(&mut &party.encode()[..])
            .context("the party as the chain's own type")?;
        let status = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .leg_affirmation_status(Self::chain_ref(reference)?, leg_id, party_chain)
            .await
            .with_context(|| format!("read LegAffirmationStatus leg {leg_id}"))?;
        // The status by INDEX: the enum's SCALE encoding is its variant index.
        Ok(status.map(|s| s.encode()).and_then(|b| b.first().copied()))
    }

    async fn account_asset_registered(&self, account_key: &[u8], asset: u32) -> Result<bool> {
        let key = Decode::decode(&mut &account_key[..])
            .context("the account key as the chain's own type")?;
        self.api
            .query_at(self.hash)
            .confidential_assets()
            .account_asset_registrations(key, asset)
            .await
            .context("read AccountAssetRegistrations")
    }

    async fn account_tree_height(&self) -> Result<u8> {
        let height = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .account_curve_tree_height()
            .await
            .context("read the account tree's height")?;
        Ok(height)
    }

    async fn next_account_leaf_index(&self) -> Result<u64> {
        self.api
            .query_at(self.hash)
            .confidential_assets()
            .next_account_leaf_index()
            .await
            .context("read NextAccountLeafIndex")
    }

    async fn account_leaf(&self, index: u64) -> Result<Option<Vec<u8>>> {
        let leaf = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .account_leaves(index)
            .await
            .with_context(|| format!("read AccountLeaves {index}"))?;
        Ok(leaf.map(|l| l.encode()))
    }

    async fn account_tree_last_update_block(&self) -> Result<u32> {
        let update = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .account_curve_tree_last_update()
            .await
            .context("read the account tree's last update")?;
        Ok(update.block_number)
    }

    async fn asset_tree_current_root(&self) -> Result<Option<AssetRootRead>> {
        let published = self
            .api
            .query_at(self.hash)
            .confidential_assets()
            .asset_curve_tree_current_root()
            .await
            .context("read AssetCurveTreeCurrentRoot")?;
        Ok(published.map(|p| AssetRootRead {
            block_number: p.timestamp.block_number,
            timestamp_ms: p.timestamp.timestamp,
            root: p.root.encode(),
        }))
    }
}

// ── The recorded reads ──────────────────────────────────────────────────────

/// One recorded answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Recorded {
    /// A SCALE payload the node sent (or a block hash's 32 bytes).
    Bytes(Vec<u8>),
    /// A `ValueQuery` boolean.
    Bool(bool),
    /// A small integer — a status index, a height.
    U8(u8),
    /// A block number or a count.
    U32(u32),
    /// A leaf index.
    U64(u64),
    /// The asset tree's root.
    AssetRoot(AssetRootRead),
    /// The chain holds nothing under the key (`OptionQuery` → `None`).
    Absent,
    /// The read failed with this text — for the callers' `Unreadable` arms.
    Unreadable(String),
}

/// Storage answers recorded once — from the node with their provenance, or
/// planted by a test — replayed at a fixed head.
///
/// A READ NOBODY RECORDED IS AN ERROR, NOT AN ABSENCE. `Absent` is a recorded
/// fact ("the chain held nothing"); a missing key is the stand-in's gap, and it
/// says so, naming the key, so a test that forgot a read fails on the read and
/// not on some downstream consequence of a silent `None`.
#[derive(Debug)]
pub struct RecordedReads {
    number: u32,
    hash: BlockHash,
    values: BTreeMap<String, Recorded>,
    /// The finalized heads `finalized_head_now` hands out in turn; the last one
    /// repeats once the sequence is spent, and an empty sequence answers `at()`.
    heads: std::sync::Mutex<std::collections::VecDeque<(u32, BlockHash)>>,
}

impl RecordedReads {
    /// A recording at this finalized head, empty.
    pub fn at(number: u32, hash: BlockHash) -> Self {
        Self {
            number,
            hash,
            values: BTreeMap::new(),
            heads: std::sync::Mutex::new(std::collections::VecDeque::new()),
        }
    }

    /// Records one answer under its key (see [`keys`]).
    pub fn record(mut self, key: impl Into<String>, value: Recorded) -> Self {
        self.values.insert(key.into(), value);
        self
    }

    /// The finalized heads a waiting caller sees, in order.
    pub fn heads(self, sequence: impl IntoIterator<Item = (u32, BlockHash)>) -> Self {
        self.heads.lock().expect("heads").extend(sequence);
        self
    }

    fn get(&self, key: &str) -> Result<&Recorded> {
        match self.values.get(key) {
            Some(Recorded::Unreadable(why)) => anyhow::bail!("{key}: {why}"),
            Some(v) => Ok(v),
            None => anyhow::bail!(
                "not recorded: {key} — the stand-in has no answer for this read; record it or the \
                 test is asserting against a gap"
            ),
        }
    }

    fn bytes(&self, key: &str) -> Result<Option<Vec<u8>>> {
        match self.get(key)? {
            Recorded::Bytes(b) => Ok(Some(b.clone())),
            Recorded::Absent => Ok(None),
            other => anyhow::bail!("{key}: recorded as {other:?}, read as bytes"),
        }
    }
}

impl ChainReads for RecordedReads {
    fn at(&self) -> (u32, BlockHash) {
        (self.number, self.hash)
    }

    async fn finalized_head_now(&self) -> Result<(u32, BlockHash)> {
        let mut heads = self.heads.lock().expect("heads");
        if heads.len() > 1 {
            return Ok(heads.pop_front().expect("non-empty"));
        }
        Ok(heads.front().copied().unwrap_or((self.number, self.hash)))
    }

    async fn header_number(&self, hash: BlockHash) -> Result<Option<u32>> {
        match self.get(&keys::header_number(&hash.0))? {
            Recorded::U32(n) => Ok(Some(*n)),
            Recorded::Absent => Ok(None),
            other => anyhow::bail!("header_number: recorded as {other:?}"),
        }
    }

    async fn block_hash(&self, number: u32) -> Result<Option<BlockHash>> {
        Ok(self
            .bytes(&keys::block_hash(number))?
            .map(|b| BlockHash::from_slice(&b)))
    }

    async fn block_holds_extrinsic(&self, hash: BlockHash, extrinsic: &[u8; 32]) -> Result<bool> {
        match self.get(&keys::block_holds_extrinsic(&hash.0, extrinsic))? {
            Recorded::Bool(b) => Ok(*b),
            other => anyhow::bail!("block_holds_extrinsic: recorded as {other:?}"),
        }
    }

    async fn settlement_state(&self, reference: &[u8; 32]) -> Result<Option<Vec<u8>>> {
        self.bytes(&keys::settlement_state(reference))
    }

    async fn settlement_leg_count(&self, reference: &[u8; 32]) -> Result<Option<u32>> {
        match self.get(&keys::settlement_leg_count(reference))? {
            Recorded::U32(n) => Ok(Some(*n)),
            Recorded::Absent => Ok(None),
            other => anyhow::bail!("settlement_leg_count: recorded as {other:?}"),
        }
    }

    async fn settlement_leg(&self, reference: &[u8; 32], leg_id: u8) -> Result<Option<Vec<u8>>> {
        self.bytes(&keys::settlement_leg(reference, leg_id))
    }

    async fn leg_affirmation_status(
        &self,
        reference: &[u8; 32],
        leg_id: u8,
        party: LegParty,
    ) -> Result<Option<u8>> {
        match self.get(&keys::leg_affirmation_status(reference, leg_id, party))? {
            Recorded::U8(s) => Ok(Some(*s)),
            Recorded::Absent => Ok(None),
            other => anyhow::bail!("leg_affirmation_status: recorded as {other:?}"),
        }
    }

    async fn account_asset_registered(&self, account_key: &[u8], asset: u32) -> Result<bool> {
        match self.get(&keys::account_asset_registered(account_key, asset))? {
            Recorded::Bool(b) => Ok(*b),
            other => anyhow::bail!("account_asset_registered: recorded as {other:?}"),
        }
    }

    async fn account_tree_height(&self) -> Result<u8> {
        match self.get(keys::ACCOUNT_TREE_HEIGHT)? {
            Recorded::U8(h) => Ok(*h),
            other => anyhow::bail!("account_tree_height: recorded as {other:?}"),
        }
    }

    async fn next_account_leaf_index(&self) -> Result<u64> {
        match self.get(keys::NEXT_ACCOUNT_LEAF_INDEX)? {
            Recorded::U64(n) => Ok(*n),
            other => anyhow::bail!("next_account_leaf_index: recorded as {other:?}"),
        }
    }

    async fn account_leaf(&self, index: u64) -> Result<Option<Vec<u8>>> {
        self.bytes(&keys::account_leaf(index))
    }

    async fn account_tree_last_update_block(&self) -> Result<u32> {
        match self.get(keys::ACCOUNT_TREE_LAST_UPDATE_BLOCK)? {
            Recorded::U32(n) => Ok(*n),
            other => anyhow::bail!("account_tree_last_update_block: recorded as {other:?}"),
        }
    }

    async fn asset_tree_current_root(&self) -> Result<Option<AssetRootRead>> {
        match self.get(keys::ASSET_TREE_CURRENT_ROOT)? {
            Recorded::AssetRoot(r) => Ok(Some(r.clone())),
            Recorded::Absent => Ok(None),
            other => anyhow::bail!("asset_tree_current_root: recorded as {other:?}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn head() -> BlockHash {
        BlockHash::from_slice(&[7u8; 32])
    }

    #[tokio::test]
    async fn a_recorded_answer_is_replayed_and_an_absence_is_none() {
        let reference = [0xabu8; 32];
        let reads = RecordedReads::at(100, head())
            .record(keys::settlement_state(&reference), Recorded::Bytes(vec![1]))
            .record(keys::settlement_leg(&reference, 0), Recorded::Absent);
        assert_eq!(reads.at(), (100, head()));
        assert_eq!(
            reads.settlement_state(&reference).await.unwrap(),
            Some(vec![1])
        );
        assert_eq!(reads.settlement_leg(&reference, 0).await.unwrap(), None);
    }

    /// THE GAP IS LOUD. A read nobody recorded must not read as `None`: that
    /// would let a test pass on a stand-in that never answered the question.
    #[tokio::test]
    async fn a_read_nobody_recorded_fails_naming_the_key() {
        let reads = RecordedReads::at(1, head());
        let err = reads
            .settlement_state(&[1u8; 32])
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("not recorded"), "{err}");
        assert!(err.contains("settlement_state:0101"), "{err}");
    }

    #[tokio::test]
    async fn an_unreadable_recording_is_the_read_failing() {
        let reads = RecordedReads::at(1, head()).record(
            keys::account_asset_registered(&[9u8; 32], 38),
            Recorded::Unreadable("timed out".into()),
        );
        let err = reads
            .account_asset_registered(&[9u8; 32], 38)
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("timed out"), "{err}");
    }

    #[test]
    fn the_party_encodes_as_the_pallets_enum() {
        assert_eq!(LegParty::Sender.encode(), vec![0]);
        assert_eq!(LegParty::Receiver.encode(), vec![1]);
        assert_eq!(LegParty::Mediator(3).encode(), vec![2, 3]);
    }

    /// THE CHAIN'S OWN BYTE, DECODED INTO THE TYPE THE GENERATED ACCESSOR
    /// DECODES INTO (chain chore 8, stop 0).
    ///
    /// The chain stores `SettlementLegCount` as `Compact<u32>`
    /// (`pallets/confidential-assets/src/lib.rs` 1418–1419 at `v8.2.0`), so one
    /// leg is the single byte `0x04`. The seam is the generated accessor's own
    /// signature: `value_of` names the `V` of its `Result<Option<V>>`, which is
    /// the type `LiveReads::settlement_leg_count` hands to the client's
    /// `get_storage_by_key`, and the test decodes the chain's byte into it. No
    /// node: the recorded stand-in answers a decoded `u32` and so never meets
    /// the decode.
    ///
    /// Where the generated type is a bare `u32` (`polymesh-api-codegen` 3.8.0
    /// dropped the wrapper on storage values), one byte cannot fill four, and
    /// this is red with the words the watcher met on 36 of other people's
    /// settlements: *Not enough data to fill buffer*.
    #[test]
    fn the_generated_leg_count_decodes_the_byte_the_chain_stores_for_one_leg() {
        use std::future::Future;
        use std::marker::PhantomData;

        /// The `V` of an accessor's `Result<Option<V>>`, named from the
        /// accessor's own signature — whatever the bindings generate.
        fn value_of<'q, S: 'q, K, F, Fut, V>(_accessor: F) -> PhantomData<V>
        where
            F: Fn(&'q S, K) -> Fut,
            Fut: Future<Output = polymesh_api_client::error::Result<Option<V>>>,
        {
            PhantomData
        }

        /// Decodes all of `bytes` as `V`, as the client's storage read does.
        fn decode_as<V: Decode + Into<u32>>(
            _: PhantomData<V>,
            mut bytes: &[u8],
        ) -> std::result::Result<u32, String> {
            let value = V::decode(&mut bytes).map_err(|e| e.to_string())?;
            if !bytes.is_empty() {
                return Err(format!("{} byte(s) left undecoded", bytes.len()));
            }
            Ok(value.into())
        }

        let generated = value_of(
            crate::polymesh::api::confidential_assets::ConfidentialAssetsQueryApi::settlement_leg_count,
        );
        assert_eq!(
            decode_as(generated, &[0x04]),
            Ok(1),
            "SettlementLegCount for one leg is the chain's Compact<u32> byte 0x04; the generated \
             accessor must decode it as 1"
        );
    }
}
