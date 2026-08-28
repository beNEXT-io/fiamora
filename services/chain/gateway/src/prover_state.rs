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
//! The state is derivable — `decrypt-balance` proved that — so this is an
//! optimisation over replay and never an authority. Every use verifies:
//!
//!   1. read the row and open the seal;
//!   2. ask whether that state is the account's CURRENT one — its commitment is
//!      a leaf, AND its nullifier is unpublished. Both halves; see `is_current`
//!      for why presence alone is not currency;
//!   3. current → use it. Absent, unopenable, or superseded → REPLAY from the
//!      keys and the recorded operations in chain order, verify again, refresh;
//!   4. a mismatch that survives replay HALTS LOUD. That is an unrecorded
//!      operation or a defect, and a finding either way — never a retry.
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
    pub state: AccountAssetState,
    /// The tree block this row was written against. `None` for rows written
    /// before provenance was recorded; treated as "unknown", never as "old".
    pub observed_block: Option<i64>,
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

/// The chain's answer to "has this state been spent?", behind a trait.
///
/// A trait rather than a direct query for one reason: C52 keeps `pnpm chain`
/// network-free, and the ruled stale-cache test has to advance the chain past a
/// cached state. With the node behind this seam a test can say "this nullifier
/// is now published" in one line, and the production implementation is the
/// storage read it stands for.
#[async_trait::async_trait]
pub trait SpentNullifiers: Sync {
    async fn is_spent(&self, nullifier: &polymesh_dart::AccountStateNullifier) -> Result<bool>;
}

/// Writes the cache — AFTER inclusion is confirmed, never before (#116).
///
/// Sealed on the way in. `observed_block` is provenance, not authority: it says
/// how far this row believes it has folded operations in, and nothing reads it
/// as truth.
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
    /// The issuer minted into its own account. The only transition M1 produces.
    Mint { amount: u64 },
}

/// Rebuilds an account's state from the keys and the recorded operations.
///
/// Uses the crate's OWN transitions — each operation replays by building the
/// proof that produced it and taking its `&mut` advance, exactly as
/// `decrypt-balance` does. The proofs are built and discarded; nothing is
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

pub struct Resolved {
    pub state: AccountAssetState,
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
/// # Why the halt is loud, and not a retry
///
/// Replay folds the operations we recorded. If its result is not the chain's
/// leaf, the chain saw an operation we did not — so the recorded history is
/// incomplete, and no number of retries adds the missing row. That is a finding
/// about the watcher, and it is reported as one.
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

#[cfg(test)]
/// THE PROVER'S CACHE, AND THE LEAF THAT ARBITRATES IT — ruling 23.
//
/// Four tests, ruled by name: cache-hit, stale-cache heal, cold-start replay,
/// and the mismatch that survives replay and halts. Network-free (C52): the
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
        dotenvy::from_path("../.env").ok();
        dotenvy::from_path(".env").ok();
        let chain = std::env::var("CHAIN_DATABASE_URL")
            .ok()
            .filter(|u| !u.trim().is_empty());
        let owner = std::env::var("CHAIN_TEST_OWNER_DATABASE_URL")
            .ok()
            .filter(|u| !u.trim().is_empty());
        if (chain.is_none() || owner.is_none()) && std::env::var("CI").is_ok() {
            panic!("CI must provide both database URLs; these guards must not skip here.");
        }
        Some((chain?, owner?))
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
            eprintln!("SKIPPED: database URLs not set");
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

    /// CACHE HIT — the row is there and the chain agrees. The ordinary path,
    /// and the one that must NOT replay.
    #[tokio::test]
    async fn a_warm_cache_is_used() {
        let Some((db, tenant, chain_asset)) = dbs(2).await else {
            eprintln!("SKIPPED: database URLs not set");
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
            eprintln!("SKIPPED: database URLs not set");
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
        let Some((db, tenant, chain_asset)) = dbs(4).await else {
            eprintln!("SKIPPED: database URLs not set");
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
            eprintln!("SKIPPED: database URLs not set");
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
}
