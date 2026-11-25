//! The live client — the ONLY module in this crate that opens a socket.
//!
//! Isolated deliberately: everything C44 asserts is a pure function in
//! `replica`, and this module is the thin layer that fetches bytes for it. That
//! split is what lets the deterministic gate test the replica's refusal without
//! a node (C54), while `chain-info` proves the fetching half by hand.
//!
//! IT SIGNS NOTHING. Every call below is a storage read. There is no signer, no
//! extrinsic and no keypair in this file — PR 4 brings those.

use std::time::Duration;

use crate::{Api, ChainApi};
use anyhow::{Context, Result};
use codec::{Decode, Encode};
use polymesh_dart::curve_tree::*;
use polymesh_dart::{ACCOUNT_TREE_L, ACCOUNT_TREE_M};

use crate::config::Config;
use crate::replica::{check_age, compare_roots, Tree};
use crate::version::{DART_REV, METADATA_SOURCE};

/// The replica: the crate's prover tree over its in-memory backend.
///
/// IN MEMORY FOR PR 3, and that is a scope statement rather than a design
/// choice. ADR-0017 puts the replica in Postgres eventually, but none of the
/// seven tables PR 1 created is a replica table, PR 3 owns no schema criterion,
/// and `fiamora_chain` owns no tables and cannot create one. A replica table is
/// a migration, a grant ruling and a new guard row — a spec surprise, so it is a
/// question in the PR body rather than a table in this diff. SPIKE-0001 proved
/// the shape is identical when the backend swaps.
pub type Replica = ProverCurveTree<
    ACCOUNT_TREE_L,
    ACCOUNT_TREE_M,
    AccountTreeConfig,
    CurveTreeMemoryBackend<ACCOUNT_TREE_L, ACCOUNT_TREE_M, AccountTreeConfig>,
    polymesh_dart::Error,
>;

/// What `chain-info` reports. The founder checkpoint, in one struct.
pub struct ChainInfo {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub spec_version: u32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub dart_rev: &'static str,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub metadata_source: &'static str,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub root_matches: bool,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub leaves: u64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub account_root_age: Duration,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub asset_root_age: Duration,
}

/// The founder checkpoint — SPEC-0004 PR 3.
///
/// "Run the sidecar's `chain-info` command. Expected: it prints the runtime
/// specVersion, the pinned DART rev, the replica's root-match status **true**,
/// and both root ages. Then stop the node in the config and re-run. Expected: it
/// refuses loudly rather than proceeding."
///
/// LOUDLY IS THE REQUIREMENT, so every fallible step below carries context and
/// nothing is swallowed. A dead node must produce a connection error with the
/// endpoint in it, not a hang and not a cheerful zero.
#[tokio::main]
pub async fn chain_info() -> Result<()> {
    let config = Config::from_env()?;

    println!("── configuration ────────────────────────────────");
    println!("network        : {}", config.network);
    println!("node           : {}", config.node_ws);
    println!(
        "single master  : {} (C4: testnet only)",
        config.allow_single_master_seed
    );

    // CONNECT WITH A DEADLINE. Without one a dead endpoint is a hang, and the
    // checkpoint explicitly asks for a refusal rather than a wait — an operator
    // staring at a blank terminal cannot tell "down" from "slow".
    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| {
            anyhow::anyhow!(
                "REFUSING: no response from {} within 20s — the node is unreachable. \
                 Nothing was read and nothing was proved.",
                config.node_ws
            )
        })?
        .with_context(|| format!("REFUSING: could not connect to {}", config.node_ws))?;

    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await
        .context("REFUSING: could not read the runtime version")?
        .context("REFUSING: the node returned no runtime version")?;

    println!("\n── the version pair (C59/C60) ───────────────────");
    println!(
        "runtime spec   : {} ({})",
        runtime.spec_version, runtime.spec_name
    );
    println!("pinned DART rev: {DART_REV}");
    println!("metadata       : {METADATA_SOURCE}");

    // THE PREFLIGHT (issue #95). Reported here even though `chain-info` submits
    // nothing, because this is the command a person runs to ask whether the
    // service is fit to submit — and "the artifact is stale" is the most useful
    // thing it can tell them before they try.
    let vendored = crate::metadata::VendoredMetadata::load()?;
    println!(
        "vendored spec  : {} ({}), {} bytes",
        vendored.spec_version, vendored.spec_name, vendored.bytes
    );
    match crate::metadata::check(&vendored, runtime.spec_version, &runtime.spec_name) {
        Ok(()) => println!("PREFLIGHT      : ok — the artifact matches the running chain"),
        Err(skew) => {
            println!("PREFLIGHT      : SKEW");
            anyhow::bail!("{skew}");
        }
    }

    // The chain's own DART parameters, loaded before any tree work. A cache
    // this pin refuses is stated as a fact with both causes, ours first
    // (`dart_params`; F4, addendum 6, A).
    let cached = api
        .query()
        .confidential_assets()
        .cached_dart_parameters()
        .await
        .context("REFUSING: could not read cached DART parameters")?;
    // R-77 (chain chore 9): which protocol version wrote that cache — a read only.
    let version = api
        .query()
        .confidential_assets()
        .cached_dart_parameters_version()
        .await
        .context("read CachedDartParametersVersion")?
        .map(|v| (u32::from(v.major), u32::from(v.minor), u32::from(v.patch)));
    let bytes = crate::dart_params::load_from_chain(cached)?;
    println!(
        "dart params    : {bytes} bytes, accepted by the pinned revision · {}",
        crate::dart_params::cache_version_words(version)
    );

    // WHETHER EACH ROLE IS OPEN (addendum 6, C 3) — reads only: each role's
    // spec in `RequiredClaims`, kept beside the role it was read for, and
    // resolved as the pallet resolves it (`roles`).
    let mut read = Vec::new();
    for role in crate::roles::Role::ALL {
        let spec = api
            .query()
            .confidential_assets()
            .required_claims(role.kind())
            .await
            .context("REFUSING: could not read ConfidentialAssets::RequiredClaims")?;
        read.push((role, spec.map(|s| s.trusted_issuers.len())));
    }
    for line in crate::roles::lines(&read) {
        println!("{line}");
    }

    println!("\n── the replica (C44) ────────────────────────────");
    let height = api
        .query()
        .confidential_assets()
        .account_curve_tree_height()
        .await?;
    let next_leaf = api
        .query()
        .confidential_assets()
        .next_account_leaf_index()
        .await?;
    let chain_root = api
        .query()
        .confidential_assets()
        .account_curve_tree_current_root()
        .await
        .context("REFUSING: could not read the published account root")?
        // No published root at all is not "no mismatch" — it is a chain with no
        // tree to replicate, and proceeding would compare against nothing.
        .context("REFUSING: the chain has published no account curve-tree root")?;

    let mut tree = Replica::new(height)?;
    let mut inserted = 0u64;
    for idx in 0..next_leaf {
        if let Some(leaf) = api
            .query()
            .confidential_assets()
            .account_leaves(idx)
            .await?
        {
            let decoded = Decode::decode(&mut &leaf.encode()[..])
                .context("decode leaf into the crate's type")?;
            tree.insert(decoded)?;
            inserted += 1;
        }
    }
    println!("height         : {height}");
    println!("leaves         : {inserted} of {next_leaf}");

    // THE CHECK THAT MAKES IT A REPLICA.
    //
    // The chain publishes `TimestampedTreeRoot { root, timestamp }`, so the
    // comparison is against the `root` FIELD — decoded, not hunted for. The
    // spike searched for the local bytes anywhere inside the published encoding
    // and could therefore agree by coincidence; field access is exact, and it is
    // also what makes the pure function below a plain equality rather than
    // offset arithmetic that a wrapper change would silently invalidate.
    let local = tree.root()?.encode();
    let published = chain_root.root.encode();
    let check = compare_roots(&local, &published)?;

    println!(
        "local root     : 0x{}",
        &check.local_hex[..32.min(check.local_hex.len())]
    );
    println!(
        "chain root     : 0x{}",
        &check.chain_hex[..32.min(check.chain_hex.len())]
    );
    println!("ROOT MATCHES   : {}", check.matches);

    println!("\n── root ages against their windows (C31) ────────");
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system clock is after 1970")
        .as_millis() as u64;

    let account_age = age_from_moment(now_ms, chain_root.timestamp.timestamp);
    let asset_root = api
        .query()
        .confidential_assets()
        .asset_curve_tree_current_root()
        .await
        .context("REFUSING: could not read the published asset root")?
        .context("REFUSING: the chain has published no asset curve-tree root")?;
    let asset_age = age_from_moment(now_ms, asset_root.timestamp.timestamp);

    let mut expired = Vec::new();
    for (tree_kind, age) in [(Tree::Account, account_age), (Tree::Asset, asset_age)] {
        let window = tree_kind.window();
        let verdict = match check_age(tree_kind, age) {
            Ok(()) => "inside window".to_string(),
            Err(e) => {
                expired.push(tree_kind.name());
                format!("EXPIRED — {e}")
            }
        };
        println!(
            "{:<7} root age: {}s of {}s — {verdict}",
            tree_kind.name(),
            age.as_secs(),
            window.as_secs()
        );
    }

    // The founder checkpoint expects "both root ages inside their windows". If
    // one is not, that is a finding rather than a footnote, so it exits non-zero
    // rather than printing a tick under a line that says EXPIRED.
    anyhow::ensure!(
        expired.is_empty(),
        "REFUSING: {} root(s) past their perishability window — a proof built against \
         one would be refused on submission (SPEC-0004 C31)",
        expired.join(", ")
    );

    println!("\n✓ chain-info complete");
    Ok(())
}

/// Age of a root from the chain's own millisecond timestamp.
///
/// FROM THE CHAIN'S CLOCK, NOT FROM BLOCK ARITHMETIC. The metadata says
/// `CurveTreeTimestamp { timestamp: T::Moment, block_number }`, and `Moment` is
/// milliseconds since the epoch — so the age is a subtraction rather than an
/// estimate at six seconds a block. An earlier draft here did the block
/// arithmetic and would have been quietly wrong every time the chain's block
/// time drifted, which is exactly when a perishability window matters.
///
/// Saturating, because a node marginally ahead of local wall-clock must read as
/// "brand new", never as an enormous age wrapped around zero.
pub(crate) fn age_from_moment(now_ms: u64, root_ms: u64) -> Duration {
    Duration::from_millis(now_ms.saturating_sub(root_ms))
}

/// Emits the sidecar's health as the seam's `SidecarHealth` JSON — C55.
///
/// THIS IS A CAPTURE, NOT A SERVER. PR 3 has no wire protocol — that is PR 4's —
/// so the way a real sidecar's shape reaches the TypeScript contract test is the
/// same way any fixture does: it is produced by the real thing, written down,
/// and committed. `apps/web`'s `chain:capture` records the mock; this records
/// the process.
///
/// The point is C55's own reason: *"so the mock cannot drift into agreeing with
/// itself"*. Until this existed, both witnesses were the mock.
pub fn emit_health_json() -> Result<()> {
    let health = health_snapshot()?;
    println!("{health}");
    Ok(())
}

/// Builds the health JSON. Split out so the shape is one expression.
///
/// Hand-rolled rather than through `serde_json`, because the field set is the
/// seam's committed `SidecarHealth` interface and writing it out literally is
/// what makes a drift visible in a diff. A derived serialisation would rename a
/// field silently the day somebody renamed a Rust struct member.
#[tokio::main]
async fn health_snapshot() -> Result<String> {
    let config = Config::from_env()?;
    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))?
        .with_context(|| format!("could not connect to {}", config.node_ws))?;

    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await?
        .context("the node returned no runtime version")?;

    let root = api
        .query()
        .confidential_assets()
        .account_curve_tree_current_root()
        .await?
        .context("the chain has published no account root")?;

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system clock is after 1970")
        .as_millis() as u64;
    let age = age_from_moment(now_ms, root.timestamp.timestamp).as_secs();

    Ok(format!(
        "{{\n  \"reachable\": true,\n  \"dartRev\": \"{}\",\n  \"runtimeSpecVersion\": {},\n  \"replicaRootAgeSeconds\": {},\n  \"degraded\": null\n}}",
        DART_REV, runtime.spec_version, age
    ))
}

/// `chain-gateway key-of <label>` — A LABEL'S TWO PUBLIC KEYS, AND NO SECRET
/// (PR 11, item 6, R2's first condition). Before any act on asset 36 the
/// record's claim — that the label `issuer/c1f4c190-1db3-43db-9204-b534f9bb2f9a`
/// derived from the frozen master yields the sender account
/// `0x412bc4c0…59088f` — is checked offline: the same derivation the burst
/// makes (`MasterKeySource::confidential`), the same rendering the tables
/// hold (`0x` + the 32-byte SCALE encoding, as `mint-audit` prints the
/// account), nothing dialled, nothing written. C8 holds: the seed is read
/// from the environment and never printed; the two lines are public halves.
#[tokio::main]
pub async fn key_of(label: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
    // C4 lives in `Config::from_env`, and this command derives keys. First.
    let _config = Config::from_env()?;
    let label = DerivationLabel::parse(label)?;
    let master = EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let (account, encryption) = master.confidential(&label)?.public_key_bytes()?;
    println!("\n── key-of ────────────────────────────────────────");
    println!("label      : {}", label.as_str());
    println!("account    : 0x{}", hex::encode(&account));
    println!("encryption : 0x{}", hex::encode(&encryption));
    println!("  the seed is not printed; compare the account against the row's account_public_key");
    Ok(())
}

/// Downloads the live node's runtime metadata and writes it to disk — issue #95.
///
/// THE ARTIFACT THIS PRODUCES IS COMMITTED, and that is the whole point.
/// `polymesh-api`'s `download_metadata` feature dials a node inside a proc macro
/// at COMPILE time and bakes the result into an rlib with no file input — so
/// every build depends on testnet being reachable, and cargo has nothing to
/// invalidate on, which means the baked metadata survives a runtime upgrade.
/// Stale while reporting itself fresh.
///
/// The doctrine is "never *unknowingly* stale" (C60 as amended). The metadata
/// becomes a vendored file pinned beside the DART revision, codegen reads the
/// file, and a runtime preflight compares the live node against it. This command
/// is how the file is refreshed — deliberately, by a person, in a diff somebody
/// reviews.
///
/// It is NOT part of any build. Nothing invokes it automatically, because a
/// vendored artifact that refreshes itself is a dial with extra steps.
#[tokio::main]
pub async fn vendor_metadata() -> Result<()> {
    use codec::Encode;

    let config = Config::from_env()?;
    println!("fetching runtime metadata from {}", config.node_ws);

    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))?
        .with_context(|| format!("could not connect to {}", config.node_ws))?;

    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await?
        .context("the node returned no runtime version")?;

    let metadata = api
        .client()
        .get_block_metadata(None)
        .await?
        .context("the node returned no metadata")?;

    // SCALE-encoded `RuntimeMetadataPrefixed` — byte-for-byte what
    // `codegen_api(metadata_file = …)` reads back.
    let bytes = metadata.encode();

    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("metadata");
    std::fs::create_dir_all(&dir)?;
    let blob = dir.join("polymesh.meta");
    std::fs::write(&blob, &bytes)?;

    // THE SIDECAR RECORD, and it is what makes the preflight possible. The blob
    // itself does not carry its own specVersion in a form we can read without
    // decoding the whole thing, so the version it was taken at is written down
    // beside it — one fact, one file, read by the preflight rather than typed
    // into a constant.
    let record = format!(
        "{{\n  \"specVersion\": {},\n  \"specName\": \"{}\",\n  \"transactionVersion\": {},\n  \"bytes\": {}\n}}\n",
        runtime.spec_version, runtime.spec_name, runtime.transaction_version, bytes.len()
    );
    std::fs::write(dir.join("polymesh.meta.json"), record)?;

    println!(
        "  spec       : {} ({})",
        runtime.spec_version, runtime.spec_name
    );
    println!("  transaction: {}", runtime.transaction_version);
    println!("  bytes      : {}", bytes.len());
    println!("\n✓ vendored to {}", blob.display());
    println!("  COMMIT BOTH FILES. Codegen reads the blob; the preflight reads the record.");
    Ok(())
}

/// Reads the DID the chain holds for a signing account, if any.
///
/// THE CHAIN IS WHAT DECIDES. Onboarding's HTTP reply reports a DID; this asks
/// the ledger. A service that answered success while its registrar failed would
/// otherwise send the burst on with an identity that does not exist, and the
/// failure would surface three extrinsics later as something unrelated.
pub async fn did_for(api: &Api, account: [u8; 32]) -> Result<Option<crate::identity::Did>> {
    let record = api
        .query()
        .identity()
        .key_records(account.into())
        .await
        .context("read Identity::KeyRecords")?;

    // `KeyRecord` has three arms and only two are an identity. A multisig signer
    // key belongs to a multisig, not to a DID — mapping it to one would invent an
    // identity for an account that has none, and the burst would then submit as
    // something the chain does not recognise. Matched exhaustively so a fourth
    // arm is a compile error rather than a silent default.
    use crate::polymesh::types::polymesh_primitives::secondary_key::KeyRecord;
    Ok(match record {
        Some(KeyRecord::PrimaryKey(did)) => Some(crate::identity::Did(did.0)),
        Some(KeyRecord::SecondaryKey(did)) => Some(crate::identity::Did(did.0)),
        Some(KeyRecord::MultiSigSignerKey(_)) => None,
        None => None,
    })
}

/// Reports the service's chain identity — the founder's funding step.
///
/// The signing address is derived from the master, so it is the same every run
/// and needs funding exactly once. This prints it, says whether the chain knows
/// it, and reports its balance — which is the three things somebody needs before
/// the first burst can pay a fee.
#[tokio::main]
pub async fn identity_info() -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let key = {
        use crate::keys::MasterKeySource;
        master.signing(&crate::keys::DerivationLabel::platform_tier0())?
    };

    println!("── the service's chain identity ─────────────────");
    println!("network   : {}", config.network);
    println!("address   : {}", key.address());

    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))?
        .with_context(|| format!("could not connect to {}", config.node_ws))?;

    let balance = api
        .query()
        .system()
        .account(key.account_id().into())
        .await
        .context("read System::Account")?;
    // POLYX has six decimals. Rendered as a whole number and a remainder rather
    // than a float — the money rules are not suspended because this is a fee
    // balance (iron rule 1's spirit; the chain's own unit is an integer).
    let free = balance.data.free;
    println!(
        "balance   : {}.{:06} POLYX",
        free / 1_000_000,
        free % 1_000_000
    );

    match did_for(&api, key.account_id()).await? {
        Some(did) => {
            println!("DID       : {}", did.hex());
            println!("\n✓ this account has an identity and can submit");
        }
        None => {
            println!("DID       : none");
            println!(
                "\nThis account has no identity yet. On testnet, onboarding issues one \n\
                 together with 100,000 POLYX:\n\n    \
                 cargo run --bin chain-gateway -- onboard\n\n\
                 Measured in SPIKE-0001: onboarding grants an identity and funds, and \n\
                 ZERO CDD claims — do not build a gate on CustomerDueDiligence here."
            );
        }
    }
    Ok(())
}

/// Asks testnet onboarding for an identity, then reads the chain back.
#[tokio::main]
pub async fn onboard_identity() -> Result<()> {
    let config = Config::from_env()?;
    anyhow::ensure!(
        config.network.is_testnet(),
        "onboarding is a testnet-only hosted service; {} is not a testnet",
        config.network
    );

    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let key = {
        use crate::keys::MasterKeySource;
        master.signing(&crate::keys::DerivationLabel::platform_tier0())?
    };

    let api = Api::new(&config.node_ws).await?;
    if let Some(did) = did_for(&api, key.account_id()).await? {
        println!("already onboarded: {}", did.hex());
        return Ok(());
    }

    println!("requesting an identity for {}", key.address());
    crate::identity::onboard(&key).await?;

    // Read it back. Onboarding is asynchronous on the chain's side, so this
    // polls rather than assuming — and reports honestly if it has not landed.
    for attempt in 1..=10 {
        tokio::time::sleep(Duration::from_secs(6)).await;
        if let Some(did) = did_for(&api, key.account_id()).await? {
            println!("\n✓ the chain confirms: {}", did.hex());
            return Ok(());
        }
        println!("  not on chain yet (attempt {attempt}/10)");
    }
    anyhow::bail!(
        "onboarding accepted the request but no identity appeared within a minute. \
         Re-run `identity` to check; do not re-onboard, which is rate limited."
    )
}

/// Rebuilds the prover's view of the account curve tree from chain state.
///
/// THE PROVER CANNOT BUILD A MEMBERSHIP PROOF WITHOUT IT, and it is read at
/// submission rather than cached — a root that has moved makes a proof invalid
/// (C31), so a tree held from an earlier call is a proof that will fail.
///
/// `set_block_number` is not decoration: the proof carries the root's block, and
/// a tree that does not know which block it represents produces a proof the
/// pallet cannot match against its own history.
pub async fn build_account_replica(reads: &impl crate::reads::ChainReads) -> Result<Replica> {
    use crate::burst::{named_read, READ_NEXT_LEAF, READ_TREE_HEIGHT, READ_TREE_UPDATE};
    // EVERY READ NAMED (22g.3): the replica precedes every submit, so a read
    // that times out here says which one, and that nothing went out. AT THE
    // FINALIZED HEAD, through the seam (PR 10, 3(d)): with `confirm()` waiting
    // for finality, the next act's replica read this way holds the previous
    // act's leaf, and never a leaf a fork takes away.
    let height = named_read(READ_TREE_HEIGHT, reads.account_tree_height()).await?;
    let next = named_read(READ_NEXT_LEAF, reads.next_account_leaf_index()).await?;

    let mut tree = Replica::new(height)?;
    for i in 0..next {
        if let Some(leaf) = named_read(
            format!("reading account leaf {i} of {next}"),
            reads.account_leaf(i),
        )
        .await?
        {
            tree.insert(Decode::decode(&mut &leaf[..])?)?;
        }
    }

    let update = named_read(READ_TREE_UPDATE, reads.account_tree_last_update_block()).await?;
    tree.set_block_number(update)?;
    let (head, hash) = reads.at();
    println!(
        "  replica: {next} leaves, root at block {update} · read at finalized #{head} 0x{}…",
        &hex::encode(hash.0)[..8]
    );
    Ok(tree)
}

/// Emits the signer's on-chain state as JSON — THE WALKTHROUGH'S SILENCE WITNESS.
///
/// `chain-gateway emit-signer-json`. Run by hand and by `pnpm chain:walkthrough`,
/// never in the gate: it dials a node (C54).
///
/// # Why the nonce, and not our own tables
///
/// C1 says the chain is silent before tokenization, and the walkthrough asserts
/// that as a NEGATIVE OBSERVATION across entity creation and asset creation. The
/// cheap version of that assertion counts rows in `chain_jobs` and `chain_assets`
/// and finds none — which proves only that WE wrote nothing down. It would pass
/// unchanged if some code path submitted an extrinsic and forgot to record it,
/// and that is exactly the failure C1 is about.
///
/// An account's nonce is the chain's own count of extrinsics it has accepted
/// from that account. It is incremented by the runtime, not by us, and it cannot
/// be incremented without a submission. Reading it at two marks and finding it
/// equal is therefore an observation OF THE CHAIN that nothing was sent — the
/// only claim worth making here, and one no sleep can fake.
#[tokio::main]
pub async fn emit_signer_json() -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let key = {
        use crate::keys::MasterKeySource;
        master.signing(&crate::keys::DerivationLabel::platform_tier0())?
    };

    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))?
        .with_context(|| format!("could not connect to {}", config.node_ws))?;

    let account = api
        .query()
        .system()
        .account(key.account_id().into())
        .await
        .context("read System::Account")?;

    // STDOUT IS THE PAYLOAD, so anything human goes to stderr. The walkthrough
    // parses this, and a stray println here would make it parse a log line.
    println!(
        "{}",
        serde_json::json!({
            "network": config.network.to_string(),
            "address": key.address(),
            // The chain's own extrinsic counter for this account.
            "nonce": account.nonce,
            "free_balance": account.data.free.to_string(),
        })
    );
    Ok(())
}

/// Claims and runs ONE queued tokenize job, then exits — the walkthrough's drain.
///
/// `chain-gateway drain-once`. The same claim and the same `run_tokenize_job`
/// that `serve` uses, so what this proves is what that proves; the only
/// difference is that it terminates, which is what makes it scriptable.
///
/// EXIT CODES ARE THE VERDICT. Zero when a job ran to completion, non-zero when
/// the queue was empty or the job failed — a script that could not tell those
/// apart would report a walkthrough as passing because nothing happened.
/// `requeued N job(s) whose backoff elapsed`, or `nothing due` — one text for
/// `serve`'s tick and the hand command.
pub fn requeue_report(n: u64) -> String {
    if n == 0 {
        "nothing due".to_string()
    } else {
        format!("requeued {n} job(s) whose backoff elapsed")
    }
}

/// `chain-gateway requeue-due` — RUNS `jobs::requeue_due` ONCE (22g.4).
///
/// With `serve` OFF, nothing requeues a failed job whose backoff has elapsed:
/// the founder wrote `update chain_jobs set state = 'queued' …` by hand twice
/// in one drive, which a sitting should never need. This is what `serve` does
/// every tick, as a plain command — not behind the harness feature, because it
/// is production's own act.
#[tokio::main]
pub async fn requeue_due_once() -> Result<()> {
    let config = Config::from_env()?;
    let db = crate::db::ChainDb::from_config(&config).await?;
    let n = crate::jobs::requeue_due(&db).await?;
    println!("{}", requeue_report(n));
    Ok(())
}

/// `chain-gateway holdings-read` — THE PROJECTION'S DERIVED SUM, PRINTED
/// (PR 11, item 1(b); C19, C46).
///
/// One line per `(asset, account)` under each tenant's context in turn, then a
/// summary — `holdings::derive` over the rows, the custody labels beside the
/// keys, the mint record beside an issuer's line (ruling 28: the mint is a
/// record, not a row of the stream). Offline: no node dialled, nothing written.
/// C46's acceptance is this print on the live database and on its restored
/// copy, equal line for line.
#[tokio::main]
pub async fn holdings_read() -> Result<()> {
    let config = Config::from_env()?;
    let db = crate::db::ChainDb::from_config(&config).await?;
    println!("── holdings, derived ─────────────────────────────");
    let mut all = Vec::new();
    for tenant in crate::holdings::tenants_with_holdings(&db).await? {
        for line in crate::holdings::read_tenant(&db, tenant).await? {
            println!(
                "{}",
                crate::holdings::holding_line(
                    &line.holding,
                    line.label.as_deref(),
                    line.mint.as_ref()
                )
            );
            all.push(line.holding);
        }
    }
    println!("{}", crate::holdings::summary_line(&all));
    Ok(())
}

/// What a one-shot pass concluded — the exit code is derived from it in `main`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PassOutcome {
    /// Work was done (or attempted) and reported.
    Interpreted,
    /// The interpreter's cursor is at the watcher's: nothing further harvested.
    CaughtUp,
}

/// What a one-shot drain concluded.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DrainOutcome {
    /// A job ran (its own success is the absence of an error).
    Ran,
    /// The queue was empty.
    Empty,
}

/// EXIT CODES ARE THE VERDICT — 0 ok, 1 anyhow (an error), 2 usage, and 3 for
/// "nothing further": caught up, or an empty queue. A hand loop stops on 3; a
/// script that expected work still sees non-zero.
pub fn exit_code_for_pass(outcome: PassOutcome) -> i32 {
    match outcome {
        PassOutcome::Interpreted => 0,
        PassOutcome::CaughtUp => 3,
    }
}

/// See `exit_code_for_pass`.
pub fn exit_code_for_drain(outcome: DrainOutcome) -> i32 {
    match outcome {
        DrainOutcome::Ran => 0,
        DrainOutcome::Empty => 3,
    }
}

#[tokio::main]
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub async fn drain_once(only: Option<uuid::Uuid>) -> Result<DrainOutcome> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let salt = std::env::var("CHAIN_CODE_SALT")
        .context("CHAIN_CODE_SALT is not set — the neutral code generator needs it (C12)")?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    // The heartbeat and the chain-derived status, so the panel the walkthrough
    // reads next has something honest to show. `serve` writes these every cycle;
    // a one-shot drain that skipped them would leave the panel reporting a dead
    // worker immediately after the worker did its job.
    crate::reconcile::record_heartbeat(&db, INSTANCE_ONCE).await?;

    // ONE DISPATCH, BOTH CHANNELS (rider 2 on #119). This used to call
    // `run_tokenize_job` directly under a hardcoded "tokenize" banner, so a
    // `provision_investor_account` job the shared claim correctly handed it was
    // run as a tokenize and refused for having no supply.
    //
    // AND IT CLAIMS EXACTLY ONCE. The first draft of this fix left the old
    // `claim_next` here for its empty-queue diagnostic and called
    // `claim_and_run` after it — which claims again, so one invocation would
    // have marked TWO jobs running and executed the second. The diagnostic
    // moved below the drain instead.
    let ran = claim_and_run(&db, &config, &master, salt.as_bytes(), only).await?;

    let Some(job) = ran else {
        if let Some(id) = only {
            // A NAMED JOB THAT IS NOT CLAIMABLE is its own fact — it may be done,
            // running, failed, or nonexistent, and "nothing was enqueued" would be
            // a lie about a queue that may be full.
            let state: Option<String> =
                sqlx::query_scalar("select state from chain_jobs where id = $1")
                    .bind(id)
                    .fetch_optional(db.untenanted_pool())
                    .await?;
            match state {
                Some(s) => anyhow::bail!("job {id} is {s}, not queued — nothing to drain"),
                None => anyhow::bail!("no job {id} — it was never enqueued, or it was swept"),
            }
        }
        // TWO DIFFERENT FACTS, and reporting them as one sent a walkthrough
        // failure to the wrong cause. "Nothing was enqueued" and "another worker
        // already took it" both look like an empty queue from here, and only the
        // second one has an obvious fix.
        let running: i64 =
            sqlx::query_scalar("select count(*) from chain_jobs where state = 'running'")
                .fetch_one(db.untenanted_pool())
                .await
                .unwrap_or(0);
        if running > 0 {
            anyhow::bail!(
                "no QUEUED job — but {running} is already running. Another worker \
                 claimed it (is `chain-gateway serve` up?); this drain has nothing to do."
            );
        }

        // THE THIRD FACT, KEPT — a deviation from the charter's "delete it if
        // unreachable", with the reason.
        //
        // The #119 gate deferred this: an empty drain must distinguish "nothing
        // was enqueued" from "another worker has it" from "N queued of kinds this
        // build does not drain". `settle` gains a runner in this PR, so today no
        // producer can enqueue a kind nothing drains — `mediate` has zero live
        // call sites, and `claim`/`revert` have no seam method at all.
        //
        // That makes it CURRENTLY UNUSED, not unreachable. The seam's `mediate`
        // is public and exported, and PR 8 exists to call it; a producer landing
        // one release before its runner is the ordinary shape of this mistake,
        // and it would then present as "nothing was enqueued" about a queue that
        // is not empty — the exact misdirection the #119 gate hit.
        //
        // Deleting a diagnostic because nothing currently triggers it is how
        // silent failures get built. It costs one query on a path that is already
        // failing, and it reads the live queue rather than a list of kinds, so it
        // maintains itself.
        let undrainable: i64 = sqlx::query_scalar(
            "select count(*) from chain_jobs
              where state = 'queued' and kind <> all($1)",
        )
        .bind(DRAINABLE)
        .fetch_one(db.untenanted_pool())
        .await
        .unwrap_or(0);
        if undrainable > 0 {
            anyhow::bail!(
                "no DRAINABLE job — but {undrainable} queued of kinds this build has no runner \
                 for. The producer is ahead of the worker; those jobs wait for the release \
                 that drains them."
            );
        }

        // NOTHING TO DRAIN IS NOT A FAILURE, and it is not success either —
        // exit 3, the same code `interpret-once` uses for "caught up", so the
        // runbook's hand loop can stop on it while a script that expected a job
        // still sees non-zero. Exit 1 stays for a job that failed.
        println!("nothing to drain : the queue is empty");
        return Ok(DrainOutcome::Empty);
    };

    // The one-shot channel reports a failure through its EXIT CODE, which
    // `serve` does not: a script needs to know, and a daemon carries on.
    let state: String = sqlx::query_scalar("select state from chain_jobs where id = $1")
        .bind(job.id)
        .fetch_one(db.untenanted_pool())
        .await?;
    if state == "failed" {
        anyhow::bail!("{} job {} failed — see the message above", job.kind, job.id);
    }

    match full_status(&config, INSTANCE_ONCE).await {
        Ok(status) => crate::reconcile::record_status(&db, &status).await?,
        Err(e) => eprintln!("  status read failed (the job still completed): {e:#}"),
    }
    Ok(DrainOutcome::Ran)
}

/// Writes the import-ready observer material for one tokenized asset.
///
/// `chain-gateway export-observer <domain-asset-uuid>`. The human half of the M1
/// acceptance check: the founder imports these at
/// <https://testnet-confidential.polymesh.live/> and watches the minted balance
/// decrypt to exactly the supply that was tokenized.
///
/// # Nothing here reaches stdout
///
/// The file is written at mode 0600 into `services/chain/.local/`, which is
/// gitignored, and the only thing printed is its path and a count. SPIKE-0001
/// established that handling and it holds unchanged: this is worthless testnet
/// material and is still treated as a secret, because the habit is the control —
/// the day it is not testnet material, the habit is all that stands between the
/// key and a terminal scrollback.
///
/// Treat the keys as burned once the check is done.
#[tokio::main]
pub async fn export_observer(asset_uuid: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, MasterKeySource};
    use std::io::Write as _;

    // FIRST, AND NOT ONLY FOR DOTENV. `Config::from_env` is where C4 lives: it
    // refuses a single master seed on any non-testnet network. This command is
    // the one that writes secret key material to disk, so it is the last place
    // that guard should be skipped — and skipping it was the first draft, which
    // read `CHAIN_DATABASE_URL` directly and worked only because its caller had
    // already loaded the environment.
    let config = Config::from_env()?;

    let asset_id: uuid::Uuid = asset_uuid
        .parse()
        .with_context(|| format!("{asset_uuid:?} is not a uuid"))?;

    let db = crate::db::ChainDb::from_config(&config).await?;

    // THE ISSUER BY THE ENTITY THE JOB NAMES (F-11-G1-2) — through the queue,
    // then under the tenant's context, in `issuer_of_asset`; this used to join
    // on tenant alone and export whichever issuer's keys the scan met first.
    let issuer = issuer_of_asset(&db, asset_id).await?;
    let (code, supply, entity) = (issuer.code, issuer.supply, issuer.legal_entity_id);
    let on_chain = issuer
        .on_chain_asset_id
        .context("the chain asset has no on-chain id yet")?;

    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );

    // The two accounts that can see this asset's balances: the issuer, which
    // holds the minted supply, and the platform seat, which is its mediator AND
    // its auditor (one key, both roles — SPIKE-0001 measured that).
    let roles = [
        ("issuer", DerivationLabel::issuer(&entity.to_string())),
        (
            "platform mediator/auditor",
            DerivationLabel::platform_tier0(),
        ),
    ];

    let mut out = String::new();
    out.push_str("# M1 walkthrough — observation-deck keys (TESTNET, THROWAWAY, BURN AFTER)\n\n");
    out.push_str("Import at <https://testnet-confidential.polymesh.live/>.\n\n");
    out.push_str(&format!(
        "Asset under observation: on-chain id **{on_chain}**, code `{code}`, decimals 0.\n\nTokenized supply: **{supply}** — confirm that the issuer balance it shows EQUALS this.\n\n"
    ));
    out.push_str(
        "These keys are worthless testnet material and are still treated as secrets: this file is gitignored, mode 0600, and nothing here has been printed to a terminal.\n\n",
    );

    for (role, label) in &roles {
        let keys = master.confidential(label)?;
        let (acct, enc) = keys.public_key_bytes()?;
        let seed = master.export_seed_hex(label)?;
        out.push_str(&format!("## {role}\n\n"));
        out.push_str(&format!("- derivation label: `{}`\n", label.as_str()));
        out.push_str(&format!(
            "- account public key   : `0x{}`\n",
            hex::encode(&acct)
        ));
        out.push_str(&format!(
            "- encryption public key: `0x{}`\n",
            hex::encode(&enc)
        ));
        out.push_str(&format!("- **import seed (SECRET)**: `0x{}`\n\n", *seed));
    }

    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.local");
    std::fs::create_dir_all(&dir).context("create services/chain/.local")?;
    let file = dir.join(format!("observer-keys-{code}.md"));

    // 0600 AT CREATION, not chmod'ed afterwards. A file created 0644 and
    // tightened a moment later was world-readable for that moment, and on a
    // shared machine that is the whole window an attacker needs.
    let mut handle = {
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt as _;
            std::fs::OpenOptions::new()
                .write(true)
                .create(true)
                .truncate(true)
                .mode(0o600)
                .open(&file)
        }
        #[cfg(not(unix))]
        {
            std::fs::File::create(&file)
        }
    }
    .with_context(|| format!("open {} for writing", file.display()))?;
    handle.write_all(out.as_bytes())?;

    println!(
        "wrote {} ({} accounts, mode 0600, network {}). Key material NOT printed.",
        file.display(),
        roles.len(),
        config.network
    );
    println!("Import both at https://testnet-confidential.polymesh.live/ — confirm that the");
    println!(
        "issuer balance it shows EQUALS the expected supply, {supply}. Treat the keys as burned afterwards."
    );
    Ok(())
}

/// A DOMAIN ASSET'S ISSUER, resolved once for every command that takes the
/// asset's uuid and needs the issuer's account (F-11-G1-2; rule 9).
///
/// `decrypt-balance` and `export-observer` both joined `chain_issuer_accounts`
/// to `chain_assets` on TENANT alone and took the first row — right only while
/// a tenant holds one issuing entity, and the settle precondition had already
/// been fixed once for exactly that shape (F2). Found a third time, it is
/// written once here.
///
/// THROUGH THE QUEUE FIRST. `chain_jobs` is the one table this role may read
/// without a tenant context (#103; `chain_assets` is FORCE RLS and an
/// untenanted read of it returns zero rows and no error — the silent-empty
/// hazard `db.rs` documents). The `tokenize` job's params name the legal
/// entity the burst derived the issuer's label from (`burst::subject_label_for`
/// → `jobs::legal_entity_from`, C21): the identity the account row was created
/// under. `state <> 'failed'` is the idempotency index's own predicate, so at
/// most one row answers — a failed twin can sit beside the job that ran. Then,
/// under the tenant's context, the asset joined to THAT entity's account.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct IssuerOfAsset {
    /// The tenant the tokenize job belongs to — the context the rest was read under.
    pub tenant_id: uuid::Uuid,
    /// The neutral on-chain code (C12).
    pub code: String,
    /// The chain's asset id, once `create_asset` has landed; the width is checked by the caller.
    pub on_chain_asset_id: Option<i64>,
    /// The supply the operator asked for.
    pub supply: i64,
    /// The `totalSupply` the chain reported at the last read, if any (C48a).
    pub chain_total_supply: Option<i64>,
    /// The legal entity the tokenize job named — the label's identity (C16).
    pub legal_entity_id: uuid::Uuid,
    /// That entity's recorded issuer account, 32 bytes.
    pub account_public_key: Vec<u8>,
}

/// See [`IssuerOfAsset`]: the queue untenanted for the tenant and the entity,
/// then the asset and that entity's account under the tenant's context.
pub async fn issuer_of_asset(
    db: &crate::db::ChainDb,
    asset_id: uuid::Uuid,
) -> Result<IssuerOfAsset> {
    let live: Option<(uuid::Uuid, Option<serde_json::Value>)> = sqlx::query_as(
        "select tenant_id, params from chain_jobs
          where kind = 'tokenize' and domain_ref = $1::text and state <> 'failed'",
    )
    .bind(asset_id.to_string())
    .fetch_optional(db.untenanted_pool())
    .await?;
    let (tenant, params) = match live {
        Some(row) => row,
        None => {
            // THE HALT NAMES THE PRECONDITION IT CHECKED (rule 29): a failed
            // job on record is not "never tokenized". AND ITS FIX BY ITS SHAPE
            // (chain chore 5; addendum 1, D): one STOPPED — no retry scheduled,
            // the cap's or a yield's shape — is never returned by `requeue-due`,
            // so it is the console's; one failing with a retry due is the
            // requeue's. THE GATEWAY READS NO ACT (`fiamora_chain` holds nothing
            // on `chain_job_acts`), so a RETIRED job is the stopped shape to it:
            // the words name both and send the person to the page that says which
            // — a stopped one is retried there, a retired one is set aside for
            // good (the review before the PR; rule 29).
            let (stopped, retrying): (i64, i64) = sqlx::query_as(
                "select count(*) filter (where next_attempt_at is null),
                        count(*) filter (where next_attempt_at is not null)
                   from chain_jobs
                  where kind = 'tokenize' and domain_ref = $1::text and state = 'failed'",
            )
            .bind(asset_id.to_string())
            .fetch_one(db.untenanted_pool())
            .await?;
            anyhow::ensure!(
                stopped == 0,
                "{stopped} tokenize job(s) for asset {asset_id} stopped after its attempts, or \
                 retired — the console's jobs page says which: a stopped one is retried there, a \
                 retired one is set aside for good; nothing ran to the end"
            );
            anyhow::ensure!(
                retrying == 0,
                "{retrying} tokenize job(s) for asset {asset_id} and every one failed — \
                 `requeue-due`, then drain; nothing ran to the end"
            );
            anyhow::bail!("no tokenize job for asset {asset_id} — has it been tokenized?");
        }
    };
    let entity = crate::jobs::legal_entity_from(params.as_ref())?;

    db.with_tenant(tenant, move |tx| {
        Box::pin(async move {
            sqlx::query_as::<_, IssuerOfAsset>(
                "select a.tenant_id, a.code, a.on_chain_asset_id, a.supply, a.chain_total_supply,
                        i.legal_entity_id, i.account_public_key
                   from chain_assets a
                   join chain_issuer_accounts i
                     on i.tenant_id = a.tenant_id and i.legal_entity_id = $2
                  where a.asset_id = $1",
            )
            .bind(asset_id)
            .bind(entity)
            .fetch_optional(&mut **tx)
            .await?
            .with_context(|| {
                format!(
                    "no chain asset with a recorded issuer account for entity {entity} and \
                     domain asset {asset_id} — the burst may not have completed"
                )
            })
        })
    })
    .await
}

/// Confirms the issuer's post-mint account state on chain — THE MINT AUDIT,
/// the M1 witness.
///
/// `chain-gateway mint-audit <domain-asset-uuid>`.
///
/// # What it measures, and what it does not
///
/// Nothing here decrypts a ciphertext — the chain holds none to open. It
/// stores an **account state commitment** in a curve tree
/// (`AccountStateCommitment`, one leaf per state), and the balance lives in
/// the commitment's opening, which only the owner reconstructs from their own
/// keys. So the honest question is *"does the chain's committed state for
/// this account agree with a balance of N"*, and that is what this answers:
/// it checks the leaf the chain actually holds rather than trusting a value
/// handed to us. It was named `decrypt-balance` for the milestone's phrase
/// (PR 5–10's records keep that name for what they measured); the name now
/// says what it does (PR 11, item 10). `sender-state` is the spendable
/// balance and the counter, by replay; this is the mint's leaf, found.
///
/// # How
///
/// The account state is deterministic from the keys — the burst already relies
/// on that, rebuilding its state at step 4 rather than carrying it from step 3.
/// So the reconstruction uses exactly the same public calls the burst uses, in
/// the same order, with the same derivation:
///
///   1. `init_asset_state(asset, 0, did)` — the issuer's state at balance zero.
///   2. `AssetMintingProof::new(.., &mut state, .., candidate)` — the crate's own
///      transition, which advances the state to post-mint. **The proof is built
///      and thrown away; nothing is submitted.** It is used for its side effect on
///      the state, because the alternative — reimplementing the transition from
///      the crate's internals — would be a hand-copy that agrees with itself
///      while upstream moves (rule 15).
///   3. `state.current_commitment()` — the leaf that state would occupy.
///   4. Search the chain's account leaves for it.
///
/// Found means the chain's own committed state for this issuer is the state a
/// balance of `candidate` produces. Not found means it is not.
///
/// # An audit that can fail
///
/// Three figures, from three places: the supply the operator asked for, the
/// `totalSupply` the chain reports for the asset, and the balance the issuer's
/// committed account state confirms. They are printed together and any
/// disagreement is stated in a sentence. C8 holds — only public keys are printed,
/// never key bytes — and no new derivation path is introduced.
#[tokio::main]
pub async fn mint_audit(asset_uuid: &str) -> Result<()> {
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
    use crate::keys::DerivationLabel;
    use polymesh_dart::{AccountStateUpdate as _, AssetMintingProof, PolymeshLimits};

    // C4 lives in here, and this command derives keys. First, always.
    let config = Config::from_env()?;

    let asset_id: uuid::Uuid = asset_uuid
        .parse()
        .with_context(|| format!("{asset_uuid:?} is not a uuid"))?;

    let db = crate::db::ChainDb::from_config(&config).await?;

    // THE ISSUER BY THE ENTITY THE JOB NAMES (F-11-G1-2): `issuer_of_asset`
    // reads the queue untenanted, then the asset and THAT entity's account
    // under the tenant's context. The derived-key check below cannot catch a
    // wrong row on its own — label and expected key would both come from it.
    let row = issuer_of_asset(&db, asset_id).await?;

    let on_chain = row
        .on_chain_asset_id
        .context("the chain asset has no on-chain id — the burst did not get past create_asset")
        .and_then(crate::widths::asset_id)?;

    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    // THE SAME DERIVATION THE BURST USES (C16, #111). Not a second path to the
    // same key — the same one, via the same label.
    let label = DerivationLabel::issuer(&row.legal_entity_id.to_string());
    let ctx = crate::burst::BurstContext::open(&config, &master, &label).await?;

    // The derived account must be the one we recorded, or we are auditing a
    // different account and would report its balance as this asset's.
    let (derived_acct, _) = ctx.subject_keys.public_key_bytes()?;
    anyhow::ensure!(
        derived_acct == row.account_public_key,
        "the key derived for entity {} is not the account recorded for this asset — \
         refusing to report a balance for an account this asset does not belong to",
        row.legal_entity_id
    );

    println!("\n── the issuer's balance ─────────────────────────");
    println!("asset      : on-chain {on_chain}, code {}", row.code);
    println!("account    : 0x{}", hex::encode(&derived_acct));
    println!("entity     : {}", row.legal_entity_id);

    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;

    let tree = build_account_replica(&reads).await?;
    let next_leaf = ctx
        .api
        .query()
        .confidential_assets()
        .next_account_leaf_index()
        .await?;

    // The chain's own leaves, encoded once for comparison.
    let mut leaves = Vec::new();
    for i in 0..next_leaf {
        if let Some(leaf) = ctx
            .api
            .query()
            .confidential_assets()
            .account_leaves(i)
            .await?
        {
            leaves.push(leaf.encode());
        }
    }

    // CANDIDATES FROM TWO INDEPENDENT SOURCES, so agreement is a finding rather
    // than a construction. `supply` is what the operator asked for;
    // `chain_total_supply` is what the ledger reported afterwards.
    let mut candidates = vec![("the chain's reported total supply", row.chain_total_supply)];
    if row.chain_total_supply != Some(row.supply) {
        candidates.push(("the supply the operator requested", Some(row.supply)));
    }

    let mut confirmed: Option<i64> = None;
    // THE COUNTER BESIDE THE BALANCE — ruling 39. A balance alone cannot say
    // whether tokens are merely held or already committed to a settlement
    // nobody has claimed or reverted, and that is the difference the refusal
    // arc turns on. Captured from the state that CONFIRMED, so it is the
    // chain's answer rather than an assumption about a fresh mint.
    let mut confirmed_counter: Option<u64> = None;
    for (what, candidate) in &candidates {
        let Some(candidate) = candidate else {
            println!("  {what}: not recorded — nothing to check");
            continue;
        };
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (mut state, _) = ctx
            .subject_keys
            .inner()
            .init_asset_state(on_chain, 0, &ctx.did)
            .map_err(|e| anyhow::anyhow!("init asset state: {e:?}"))?;

        // BUILT, READ, AND DISCARDED. Never submitted — this reaches no `submit`
        // and spends no fee. It is built for the POST-MINT commitment it carries.
        let proof =
            AssetMintingProof::<PolymeshLimits, polymesh_dart::curve_tree::AccountTreeConfig>::new(
                &mut rng,
                ctx.subject_keys.inner(),
                &ctx.did,
                &mut state,
                &tree,
                crate::widths::tokens(*candidate)?,
            )
            .map_err(|e| anyhow::anyhow!("reconstruct the post-mint state: {e:?}"))?;

        // THE PROOF'S OWN UPDATED COMMITMENT, not the state's current one.
        //
        // `state.current_commitment()` is the leaf BEFORE the mint — the one
        // `register_account_assets` already put on chain — and it is identical
        // whatever amount you ask about. Checking it made this audit agree with
        // every candidate: 999 planted against a chain holding 1000 reported
        // "CONFIRMED", which is exactly the audit-that-cannot-fail this command
        // exists to avoid. `updated_account_state_commitment` is the leaf the
        // mint inserts, and it moves with the amount.
        let needle = proof.account_state_commitment().encode();

        if leaves.contains(&needle) {
            println!("  balance {candidate}: CONFIRMED by the chain's committed account state");
            confirmed = Some(*candidate);
            // The post-mint state this candidate reconstructed — the same state
            // whose commitment the chain just matched.
            confirmed_counter = Some(state.current_state.counter);
            break;
        }
        println!("  balance {candidate} ({what}): NOT confirmed — no such leaf on chain");
    }

    println!("\n── the three-way audit ──────────────────────────");
    println!("domain supply (asked for)     : {}", row.supply);
    println!(
        "chain totalSupply (reported)  : {}",
        row.chain_total_supply
            .map(|v| v.to_string())
            .unwrap_or_else(|| "not recorded".into())
    );
    println!(
        "issuer counter (confirmed)    : {}",
        confirmed_counter
            .map(|c| format!("{c}  (outstanding sends not yet claimed or reverted)"))
            .unwrap_or_else(|| "not established — no candidate matched".into())
    );
    println!(
        "issuer balance (confirmed)    : {}",
        confirmed
            .map(|v| v.to_string())
            .unwrap_or_else(|| "NONE CONFIRMED".into())
    );

    match (confirmed, row.chain_total_supply) {
        (Some(b), Some(t)) if b == t && t == row.supply => {
            println!("\n✓ all three agree at {b}.");
            Ok(())
        }
        (Some(b), _) => {
            // A DISAGREEMENT IS THE POINT. An audit that can only agree is not an
            // audit, so this exits non-zero and says which pair differs.
            println!(
                "\n✗ DISAGREEMENT. The chain confirms the issuer holds {b}, the asset's \
                 reported total supply is {:?}, and {} was requested.",
                row.chain_total_supply, row.supply
            );
            anyhow::bail!("the three figures do not agree")
        }
        (None, _) => {
            anyhow::bail!(
                "no candidate balance is confirmed by the chain's committed account state. \
                 Either the issuer's balance is something neither source predicts, or this \
                 account's state has moved since the mint."
            )
        }
    }
}

/// Runs one burst end to end, by hand — the development driver.
///
/// The `serve` daemon drains `chain_jobs`; this takes its arguments directly so
/// a burst can be exercised without a queue behind it. Both call the same
/// `burst::run`, so what this proves is what that proves.
#[tokio::main]
pub async fn tokenize_now(stable_id: &str, supply: u64, legal_entity_id: &str) -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );

    let salt = std::env::var("CHAIN_CODE_SALT")
        .context("CHAIN_CODE_SALT is not set — the neutral code generator needs it (C12)")?;
    let code = crate::code::neutral_code(salt.as_bytes(), stable_id);

    anyhow::ensure!(
        supply > 0 && supply <= 100_000_000,
        "supply {supply} is outside the ceiling of 100,000,000 tokens per asset (SPEC-0004 C13)"
    );

    println!("── burst ────────────────────────────────────────");
    println!("stable id : {stable_id}");
    println!("code      : {code}");
    println!("supply    : {supply}");

    // THE DEV DRIVER TAKES IT AS AN ARGUMENT, and is not allowed a default.
    // A convenience constant here would re-create the very literal the tombstone
    // in `BurstContext::open` records — one shared issuer account, arrived at by
    // a different road.
    let entity: uuid::Uuid = legal_entity_id
        .parse()
        .with_context(|| format!("legal entity {legal_entity_id:?} is not a uuid"))?;
    println!("entity    : {entity}");

    let mut ctx = crate::burst::BurstContext::open(
        &config,
        &master,
        &crate::burst::subject_label_for(Some(&serde_json::json!({
            "legalEntityId": entity.to_string()
        })))?,
    )
    .await?;
    println!("signer    : {}", ctx.signer.address());

    // NOTHING TO PERSIST INTO — this driver has no database by design, which is
    // why `NoProgress` has to be named rather than defaulted. It cannot resume.
    let (asset_id, evidence) =
        crate::burst::run(&mut ctx, &code, supply, None, &mut crate::burst::NoProgress).await?;

    println!("\n── evidence (C14) ───────────────────────────────");
    for e in &evidence {
        println!("{:<26} {}", e.step, e.subscan());
    }
    println!("\n✓ burst complete — chain asset id {asset_id}, code {code}");
    Ok(())
}

/// Persists the burst's progress as each step confirms — the C10 repair (#113).
///
/// Every write goes through `with_tenant`, like every other write in this
/// service. The burst calls this at its own step boundaries and does not know
/// what happens inside.
/// PUBLIC so the C10 guard can drive THIS, and not the writer beneath it.
///
/// The first draft of that guard called `reconcile::record_asset_id` directly
/// and passed with this impl gutted to a no-op — it proved the writer worked,
/// never that the burst reached it, which is the coverage-shaped half of the
/// property. The test now enters where `burst::run` enters.
pub struct DbProgress<'a> {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub db: &'a crate::db::ChainDb,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub tenant_id: uuid::Uuid,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub chain_asset_id: uuid::Uuid,
}

impl crate::burst::BurstProgress for DbProgress<'_> {
    async fn asset_created(&mut self, asset_id: u32) -> Result<()> {
        crate::reconcile::record_asset_id(self.db, self.tenant_id, self.chain_asset_id, asset_id)
            .await?;
        println!(
            "  asset id {asset_id} persisted — a failure from here resumes, it does not re-create"
        );
        Ok(())
    }

    async fn step_confirmed(&mut self, evidence: &crate::burst::Evidence) -> Result<()> {
        crate::reconcile::record_evidence(self.db, self.tenant_id, self.chain_asset_id, evidence)
            .await
    }

    async fn state(&mut self, state: crate::burst::BurstState) -> Result<()> {
        crate::reconcile::set_state(self.db, self.tenant_id, self.chain_asset_id, state).await?;
        println!("  burst_state → {}", state.as_str());
        Ok(())
    }
}

/// THE KINDS THIS WORKER DRAINS, IN DEPENDENCY ORDER.
///
/// Order is not cosmetic. An investor's confidential account must exist on chain
/// before a settlement can name it as a receiver, and an asset must be minted
/// before either — so a cycle that drains `settle` first would fail work whose
/// prerequisite was sitting one row away in the same queue.
///
/// A kind absent from this list is never claimed, which is why adding one to
/// `JOB_KINDS` on the producer side does not silently start executing it.
/// `mediate` comes AFTER `settle` for the same reason the others are ordered:
/// there is nothing to mediate until a settlement exists, and a cycle that drained
/// mediations first would fail work whose prerequisite was one row away.
/// THE KINDS A DRAIN WILL CLAIM, as a live list rather than a written one.
///
/// Published so a test can compare it against the `chain_jobs_kind_check` the
/// DATABASE actually enforces. Two live sources asked for themselves: a kind
/// added to the CHECK with no runner, or a runner with no place in the queue,
/// fails that comparison instead of surfacing as a job marked done that nobody
/// ran (P15).
pub fn drainable_kinds() -> &'static [&'static str] {
    DRAINABLE
}

const DRAINABLE: &[&str] = &[
    "tokenize",
    "provision_investor_account",
    "settle",
    "mediate",
    // AFTER `settle`, BEFORE `mediate`: our own affirmations are what take the
    // settlement's pending_affirms down, and the mediator's is the last of the
    // three. Ordering here costs a cycle of latency and no correctness.
    "affirm",
    // THE FINALISATION ACTS, after the affirmations that make them possible.
    "claim",
    "counter_update",
    // LAST: a revert undoes a refusal, so it cannot precede the mediation that
    // produced one.
    "revert",
    // FIRST AMONG EQUALS, LAST IN THE LIST — ruling 29. An ingest records an
    // external settlement's legs, and everything else that touches such a
    // settlement needs them; but an ingest raised in this cycle is drained in the
    // next, so its position here costs one cycle of latency and no correctness.
    "ingest",
];

/// Claims the first available job across the drainable kinds, in their order.
///
/// `only` names ONE job when the caller knows which it wants (#121) — the
/// walkthrough does, having just enqueued it. `None` is the worker's ordinary
/// take-the-next behaviour.
async fn claim_next(
    db: &crate::db::ChainDb,
    only: Option<uuid::Uuid>,
) -> Result<Option<crate::jobs::Job>> {
    for kind in DRAINABLE {
        if let Some(job) = crate::jobs::claim(db, kind, only).await? {
            return Ok(Some(job));
        }
    }
    Ok(None)
}

/// What running a job concluded.
///
/// A THIRD OUTCOME BESIDE OK AND ERR, and it exists because two of them were not
/// enough. `run_settle_job` defers a job whose precondition is not met — back to
/// `queued`, attempt returned — and then returned `Ok(())`, so `claim_and_run`
/// marked it `done`. The wait was undone by its own caller, one line later, and
/// an obligation that had never run was recorded as complete.
///
/// Caught by the precondition tests, which is what they are for.
pub enum JobOutcome {
    /// The work was performed.
    Done,
    /// A precondition was not met; the job is back in the queue for a later drain.
    Deferred,
    /// The job yielded to a person's hand and will never run (chain chore 4's
    /// review, ruling 9.3): failed, with no retry scheduled, the line its record.
    Yielded(String),
}

/// Dispatches one claimed job to its runner.
///
/// An unknown kind FAILS THE JOB rather than quietly succeeding. A `done` job
/// nobody ran is the worst outcome available here: the producer believes the
/// work happened, and nothing on any surface says otherwise.
async fn run_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    salt: &[u8],
    job: &crate::jobs::Job,
    index: &mut impl PartyIndex,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<JobOutcome> {
    match job.kind.as_str() {
        "tokenize" => run_tokenize_job(db, config, master, salt, job)
            .await
            .map(|()| JobOutcome::Done),
        "provision_investor_account" => run_provision_investor_account_job(db, config, master, job)
            .await
            .map(|()| JobOutcome::Done),
        "settle" => run_settle_job(db, config, master, job).await,
        "mediate" => run_mediate_job(db, config, master, job).await,
        "affirm" => run_affirm_job(db, config, master, job, registry).await,
        "claim" => run_claim_job(db, config, master, job, registry).await,
        "counter_update" => run_counter_update_job(db, config, master, job, registry).await,
        "revert" => run_revert_job(db, config, master, job, registry).await,
        "ingest" => run_ingest_job(db, master, job, index).await,
        other => anyhow::bail!(
            "no runner for job kind {other:?} — it is claimable but not executable, \
             which would mark work done that never ran"
        ),
    }
}

/// CLAIMS THE NEXT JOB AND RUNS IT — the one place both drain channels use.
///
/// # Why this exists as a function
///
/// It did not, and that is where rider 2's defect lived. `serve` dispatched on
/// `job.kind`; `drain-once` still called `run_tokenize_job` directly, a shape
/// left over from before there was a second kind. `claim_next` correctly claimed
/// a `provision_investor_account` job and the one-shot channel ran it as a
/// tokenize, which refused it with "job has no supply in params" — a message
/// about tokenize, printed under a banner that also said `tokenize`, for a job
/// that was nothing of the sort.
///
/// Two channels, one dispatch. A test drives THIS, so it drives what the system
/// runs rather than a parallel copy of it — and a revert of either channel to a
/// direct call takes that test red.
///
/// Returns the job it ran, or `None` when the queue held nothing drainable.
pub async fn claim_and_run(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    salt: &[u8],
    only: Option<uuid::Uuid>,
) -> Result<Option<crate::jobs::Job>> {
    let mut index = ChainPartyIndex::new(
        &config.node_ws,
        config.lookup_fails("encryption_key_account"),
    );
    let registry = crate::prover_state::ChainRegistry::new(&config.node_ws);
    claim_and_run_with(db, config, master, salt, only, &mut index, &registry).await
}

/// As `claim_and_run`, with the party index named by the caller.
///
/// EXISTS FOR ONE REASON, and it is ruling 45(a)'s. The `Absent` branch — the
/// chain answering "I have no such account" — could otherwise only be reached in
/// a test by pointing at a dead socket, which produces `Unreadable`. Under the
/// defect those were the same value, so the test that was supposed to prove the
/// bound was reaching it through the bug. A branch a test can only reach through
/// the defect is a branch no test covers.
///
/// No test double ships here: `PartyIndex` is public and a test writes its own.
pub async fn claim_and_run_with(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    salt: &[u8],
    only: Option<uuid::Uuid>,
    index: &mut impl PartyIndex,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<Option<crate::jobs::Job>> {
    let Some(job) = claim_next(db, only).await? else {
        return Ok(None);
    };

    // THE BANNER PRINTS THE KIND IT CLAIMED. It used to print the literal
    // "tokenize", which is what sent the checkpoint's diagnosis down the wrong
    // road: the operator read the right error against the wrong job.
    println!("▶ {} job {} (attempt {})", job.kind, job.id, job.attempts);

    match run_job(db, config, master, salt, &job, index, registry).await {
        Ok(JobOutcome::Done) => {
            crate::jobs::done(db, &job).await?;
            println!("  job done");
        }
        // DELIBERATELY NOT `done`. `run_settle_job` has already put the job back
        // to `queued`; marking it done here would record an obligation that never
        // ran as complete, which is what the first draft did.
        Ok(JobOutcome::Deferred) => {
            println!("  job deferred — waiting for a precondition");
        }
        // NEITHER DONE NOR FAILING: the engine's job yielded to a person's hand, and
        // ends — `failed` with no retry, so `requeue_due` never brings it back.
        Ok(JobOutcome::Yielded(line)) => {
            crate::jobs::yielded(db, &job, line.trim()).await?;
            println!("{line}");
        }
        Err(e) => {
            let why = format!("{e:#}");
            crate::jobs::failed(db, &job, &why).await?;
            eprintln!("  job failed: {why}");
        }
    }
    Ok(Some(job))
}

/// Registers one investor's confidential account — C7, and the M2 opening act.
///
/// # The timing is the criterion, and it is enforced upstream
///
/// C7 places this at the participation's FIRST ACCEPTED ORDER. That decision
/// lives in `platform`, which raises the job at exactly that moment; this end
/// simply does what the queue asks. What this end guarantees is the OTHER half
/// of C7: one account per participation, whatever happens to the queue.
///
/// Idempotent twice over. The job is idempotent on `(kind, domain_ref)` so
/// repeated raises converge on one row of work, and `register_accounts` asks the
/// CHAIN whether the key is already registered rather than trusting a local flag
/// — so a retry after an ambiguous failure adopts what is there instead of
/// paying a second fee for a dispatch error.
///
/// SAME MACHINERY AS THE BURST, not a second copy of it. The context, the
/// preflight, the DART parameter load, the split `submit` and its accepted-but-
/// lost reporting (#115) are all `burst`'s — the only difference is which
/// account the label derives.
async fn run_provision_investor_account_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
) -> Result<()> {
    let participation: uuid::Uuid = job
        .domain_ref
        .parse()
        .with_context(|| format!("domain_ref {:?} is not a uuid", job.domain_ref))?;

    // THE LABEL IS DECIDED IN ONE PLACE (C7, and #111's lesson made structural).
    let label = crate::burst::investor_label_for(&job.domain_ref)?;
    let mut ctx = crate::burst::BurstContext::open(config, master, &label).await?;

    println!("  investor account for participation {participation}");
    println!("  label      : {}", label.as_str());

    let evidence = crate::burst::register_accounts(&mut ctx).await?;
    match &evidence {
        Some(e) => {
            println!("  registered — {}", e.final_at());
            println!("  subscan    : {}", e.subscan());
        }
        None => println!("  already registered on chain — adopting it"),
    }

    // RECORDED WHETHER OR NOT THIS RUN REGISTERED IT. The adopted path produces
    // no evidence, and that is exactly the case #111's recording gap was found
    // in: an account registered on chain that nothing wrote down.
    let (account_key, encryption_key) = ctx.subject_keys.public_key_bytes()?;
    crate::reconcile::record_investor_account(
        db,
        job.tenant_id,
        participation,
        account_key,
        encryption_key,
        label.as_str().to_string(),
        evidence.as_ref().map(|e| e.extrinsic_hash.clone()),
    )
    .await?;

    // The evidence row is anchored to nothing in this slice: `chain_evidence`
    // requires exactly one of an asset or a settlement (the 0028 CHECK), and an
    // account registration is neither. Printed for the operator and recorded
    // when the settlement that uses this account is raised.
    println!("  ✓ investor account recorded against participation {participation}");
    Ok(())
}

/// What a settle job's preconditions found. A wait is not a failure.
enum SettlePrecondition {
    Ready {
        /// The `chain_assets` row this order's asset resolves to (ruling 30).
        chain_asset_id: uuid::Uuid,
        on_chain_asset_id: u32,
        participation: uuid::Uuid,
        settlement_ref: Option<Vec<u8>>,
    },
    Wait(String),
}

/// Creates one settlement on chain for an accepted order — C32, C18, C33.
///
/// # Both preconditions, RE-READ AT RUN TIME
///
/// The seam checked the asset's chain half at ENQUEUE time (ruling 18), and that
/// is not the same fact as its being true now: a job may legitimately arrive long
/// after its order — 7a's raise heals on retry, and its crash window leaves the
/// operator re-raise as the vehicle for the rest — so nothing here assumes
/// freshness anywhere.
///
///   1. The asset is still complete WITH an on-chain id. Since #116 an asset
///      carries an id from the moment `create_asset` confirms, so an id alone
///      would admit an asset that exists on chain holding nothing.
///   2. The investor's confidential account is registered (C7). A `settle` job
///      can outrun the `provision_investor_account` job it depends on: drain
///      order helps, it does not guarantee.
///
/// # The chain permits what we refuse
///
/// Measured on the Phase-0 probe: the chain created a settlement toward an
/// account that had NEVER been registered. Nothing on chain enforces precondition
/// 2 — it is ours, and the reason is that a settlement toward an unregistered
/// account is an obligation the mechanism cannot execute: the receiver cannot
/// affirm, cannot claim, and the leg would sit pending forever.
///
/// So it is tested here rather than left to a chain refusal that does not exist.
///
/// # A missing precondition WAITS
///
/// `defer` puts the job back to `queued` and gives the attempt back. Failing it
/// would spend ruling 20's failed-rows-fall-out-of-the-key on work that is merely
/// early, and every re-raise would then add another row for one obligation.
async fn run_settle_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
) -> Result<JobOutcome> {
    let order_id: uuid::Uuid = job
        .domain_ref
        .parse()
        .with_context(|| format!("domain_ref {:?} is not a uuid", job.domain_ref))?;

    let params = job.params.as_ref();
    let asset_id: uuid::Uuid = crate::jobs::string_param(params, "assetId")?.parse()?;
    let participation: uuid::Uuid =
        crate::jobs::string_param(params, "participationId")?.parse()?;
    let tokens: i64 = crate::jobs::string_param(params, "tokens")?
        .parse()
        .context("params.tokens is not a whole number")?;
    // THE SENDER (F2, ruling 13) — part of the intent, and checked with the rest.
    let entity: uuid::Uuid = crate::jobs::string_param(params, "legalEntityId")?
        .parse()
        .context("params.legalEntityId is not a uuid")?;
    // THE ORDER'S VERDICT (chain chore 1, R-10), written on the settlement as it
    // is born so the mediator's affirmation has a verdict to sign against.
    let verdict = settle_verdict(params)?;

    let tenant = job.tenant_id;
    let checked: SettlePrecondition = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                // `id` RIDES ALONG — ruling 30. This read already keyed on
                // `asset_id` precisely; carrying the row's own id is what lets
                // the settlement name its asset instead of a consumer guessing.
                let asset: Option<(uuid::Uuid, String, Option<i64>)> = sqlx::query_as(
                    "select id, burst_state, on_chain_asset_id from chain_assets
                      where asset_id = $1",
                )
                .bind(asset_id)
                .fetch_optional(&mut **tx)
                .await?;

                let (ready_chain_asset, ready_asset) = match asset {
                    Some((row_id, state, Some(id))) if state == "complete" => {
                        (row_id, crate::widths::asset_id(id)?)
                    }
                    Some((_, state, _)) => {
                        return Ok(SettlePrecondition::Wait(format!(
                            "asset {asset_id} chain half is {state}, not complete-with-id"
                        )));
                    }
                    None => {
                        return Ok(SettlePrecondition::Wait(format!(
                            "asset {asset_id} has no chain asset yet"
                        )));
                    }
                };

                // THE SENDER'S ACCOUNT, KEYED ON THE ENTITY. This used to join
                // `chain_issuer_accounts` to `chain_assets` on TENANT alone and
                // take the first row, so a tenant with two issuing entities got an
                // arbitrary one — and a settlement signed by the wrong entity's
                // account is an unaffirmable stuck obligation no retry can fix.
                let issuer: Option<(uuid::Uuid,)> = sqlx::query_as(
                    "select legal_entity_id from chain_issuer_accounts where legal_entity_id = $1",
                )
                .bind(entity)
                .fetch_optional(&mut **tx)
                .await?;
                if issuer.is_none() {
                    return Ok(SettlePrecondition::Wait(format!(
                        "entity {entity} has no recorded issuer account yet"
                    )));
                }

                let investor: Option<(Vec<u8>,)> = sqlx::query_as(
                    "select account_public_key from chain_investor_accounts
                      where participation_id = $1",
                )
                .bind(participation)
                .fetch_optional(&mut **tx)
                .await?;
                if investor.is_none() {
                    return Ok(SettlePrecondition::Wait(format!(
                        "participation {participation} has no registered investor account yet"
                    )));
                }

                let settlement = sqlx::query_as::<_, crate::reconcile::SettlementRow>(
                    "select id, settlement_ref, domain_state from chain_settlements
                      where order_id = $1",
                )
                .bind(order_id)
                .fetch_optional(&mut **tx)
                .await?;

                Ok(SettlePrecondition::Ready {
                    chain_asset_id: ready_chain_asset,
                    on_chain_asset_id: ready_asset,
                    participation,
                    settlement_ref: settlement.and_then(|s| s.settlement_ref),
                })
            })
        })
        .await?;

    let (chain_asset_id, on_chain_asset_id, participation, mut settlement_ref) = match checked {
        SettlePrecondition::Wait(why) => {
            println!("  waiting: {why}");
            crate::jobs::defer(db, job, &why).await?;
            return Ok(JobOutcome::Deferred);
        }
        SettlePrecondition::Ready {
            chain_asset_id,
            on_chain_asset_id,
            participation,
            settlement_ref,
        } => (
            chain_asset_id,
            on_chain_asset_id,
            participation,
            settlement_ref,
        ),
    };

    // THE ROW BEFORE THE EXTRINSIC (C32, and #116's discipline). `origin =
    // 'platform'` with the order id — the biconditional CHECK's first live rows.
    let settlement =
        crate::reconcile::begin_settlement(db, tenant, order_id, chain_asset_id, verdict).await?;
    settlement_ref = settlement.settlement_ref.clone().or(settlement_ref);
    println!("  chain_settlements {} — order {order_id}", settlement.id);

    // THE JOB NAMES WHAT IT PRODUCED — ruling 38. `domain_ref` is this job's
    // identity and for `settle` that is the ORDER; nothing else would ever name
    // the settlement, so `tenant_of_settlement` — which must read `chain_jobs`
    // un-contexted, because `chain_settlements` is FORCE-RLS'd — could not find
    // a freshly settled row and refused it.
    //
    // Written HERE, immediately after the row exists and before the extrinsic,
    // so a crash between them leaves a job that names a settlement that exists.
    // Idempotent by construction: `begin_settlement` converges on one row, so a
    // retry writes the same id.
    crate::jobs::record_settlement(db, job, settlement.id).await?;

    let issuer_label = crate::keys::DerivationLabel::issuer(&entity.to_string());
    let mut ctx = crate::burst::BurstContext::open(config, master, &issuer_label).await?;
    let receiver = {
        use crate::keys::MasterKeySource;
        master.confidential(&crate::burst::investor_label_for(
            &participation.to_string(),
        )?)?
    };

    // ADOPTION, ASKED OF THE CHAIN (C30). A stored reference means a previous
    // attempt built a proof; whether it LANDED is a question only the chain can
    // answer, and #115's window is exactly the case where we cannot know locally.
    let adopted = match &settlement_ref {
        Some(r) => {
            let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
            let known = crate::burst::settlement_exists(&reads, r).await?;
            if known {
                println!(
                    "  settlement 0x{} already on chain — adopting it",
                    hex::encode(r)
                );
            } else {
                println!("  the stored reference is not on chain — that proof never landed");
            }
            known
        }
        None => false,
    };

    for step in crate::burst::settlement_plan(adopted) {
        match step {
            crate::burst::SettlementStep::CreateSettlement => {
                println!("\n[1/1] create_settlement — asset {on_chain_asset_id}, {tokens} tokens");

                // THE ORDER IS STRUCTURAL (F1), not a comment anyone must keep
                // true. Build does no I/O; the reference is written; and
                // `submit_settlement` takes a token only the write can produce,
                // so submitting first does not compile.
                // THE ONE FETCH, BEFORE THE PURE BUILD (F5). One O(1) storage
                // read, checked against C31's 24h window, never cached — a proof
                // binds to the root it was built against, so a stale one fails at
                // submission for a reason nothing local can see.
                let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
                let asset_root = crate::burst::current_asset_root(&reads).await?;
                let built = crate::burst::build_settlement_proof(
                    &ctx,
                    on_chain_asset_id,
                    &receiver,
                    crate::widths::tokens(tokens)?,
                    &asset_root,
                )?;
                let persisted = crate::reconcile::record_settlement_ref(
                    db,
                    tenant,
                    settlement.id,
                    built.settlement_ref.clone(),
                )
                .await?;
                settlement_ref = Some(built.settlement_ref.clone());

                let evidence =
                    crate::burst::submit_settlement(&mut ctx, &built, &persisted).await?;
                crate::reconcile::record_settlement_evidence(db, tenant, settlement.id, &evidence)
                    .await?;
                println!("  create_settlement — {}", evidence.final_at());
                println!("  subscan    : {}", evidence.subscan());
            }
        }
    }

    if adopted {
        // AN ADOPTED SETTLEMENT IS EVIDENCE-SILENT, and that is recorded rather
        // than passed over. `chain_evidence` requires a block number and hash,
        // and adoption knows neither: the settlement exists, and the submission
        // that created it was one whose result we lost.
        //
        // #115's bounded event scan is the completing mechanism — it resolves an
        // accepted-but-unconfirmed submission to the block it landed in, which is
        // exactly the missing pair. Deferred to it rather than written with a
        // zero block, which would be a fabricated fact in the evidence table.
        println!(
            "  NOTE: adopted, so no evidence row — the creating block is unknown \
             until #115's event scan can resolve it"
        );
    }

    // THE LEG, born complete (C18). One, issuer to investor — the seam refused
    // anything else before this job existed.
    let (sender_key, _) = ctx.subject_keys.public_key_bytes()?;
    let (receiver_key, _) = receiver.public_key_bytes()?;
    crate::reconcile::record_settlement_leg(
        db,
        tenant,
        settlement.id,
        0,
        sender_key,
        receiver_key,
        tokens,
    )
    .await?;

    println!(
        "\n  ✓ settlement {} pending — ref 0x{}",
        settlement.id,
        settlement_ref.map(hex::encode).unwrap_or_default()
    );
    Ok(JobOutcome::Done)
}

/// THE VERDICT A SETTLE JOB CARRIES — chain chore 1, R-10.
///
/// The app carries the verdict that accepted the order — `verdictId`, and its
/// letter as `outcome` — so the settlement can be born carrying it: the row is
/// born HERE, and nothing else could put a verdict on it before the mediator's
/// affirmation needs one. The outcome is parsed by name, as the mediate runner
/// parses it: a third value is refused, never coerced.
///
/// BOTH OR NEITHER. A settle job queued before this chore carries neither, and
/// it is still a settle job: its settlement is born without a verdict, exactly
/// as before, and the operator's recovery (`platform-affirm.mts`) is its path to
/// a mediator's affirmation. Half a verdict is not a command anyone wrote — it
/// fails, naming what is missing.
///
/// AND AN OUTCOME THAT ALLOWS — R-14 (chain chore 4, ruling 9.1). A rejected
/// order raises no settlement, and a settlement born with a verdict is born
/// cleared, so a settle job carrying a refusing verdict is not a command anyone
/// wrote either: the run fails as a defect, by name, rather than birthing a row
/// the interpreter's ratchet must then hold. The seam refuses it at the app's
/// door (`ChainSeam.settle`, `RefusingVerdict`); this is the gateway's. The
/// letter returned is therefore always `true` — kept in the type so the row is
/// written from what the job said, never from what this function assumes.
fn settle_verdict(params: Option<&serde_json::Value>) -> Result<Option<(uuid::Uuid, bool)>> {
    let has = |name: &str| params.and_then(|p| p.get(name)).is_some();
    match (has("verdictId"), has("outcome")) {
        (false, false) => Ok(None),
        (true, true) => {
            let verdict: uuid::Uuid = crate::jobs::string_param(params, "verdictId")?
                .parse()
                .context("params.verdictId is not a uuid")?;
            let outcome = VerdictOutcome::parse(crate::jobs::string_param(params, "outcome")?)?;
            anyhow::ensure!(
                outcome.allowed(),
                "a settle job carries a refusing verdict — a rejected order raises no settlement, \
                 and a settlement born with a verdict is born cleared; this job is not a command \
                 anyone wrote"
            );
            Ok(Some((verdict, outcome.allowed())))
        }
        _ => anyhow::bail!(
            "a settle job's params carry half a verdict — `verdictId` and `outcome` travel \
             together or not at all, and a reference without its letter (or a letter without \
             its reference) is not a command anyone wrote"
        ),
    }
}

/// Runs one claimed tokenize job to completion.
///
/// The row is created BEFORE the first extrinsic (C10) and moved through its
/// states as each confirms, so a crash anywhere leaves a row saying where it got
/// to — and the next run resumes from there rather than starting again.
async fn run_tokenize_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    salt: &[u8],
    job: &crate::jobs::Job,
) -> Result<()> {
    let asset_id: uuid::Uuid = job
        .domain_ref
        .parse()
        .with_context(|| format!("domain_ref {:?} is not a uuid", job.domain_ref))?;

    // THE SUPPLY TRAVELS IN THE JOB (C29, and PR 4b's `params` column).
    //
    // It cannot come from `assets.total_supply`: C21 grants the chain role
    // nothing on SPEC-0003's tables, and trying it is refused with "permission
    // denied for table assets" — which is that clause working, not a bug. The
    // operator chose a supply at the screen, and the outbox is the only channel
    // between the app that took it and the worker that acts on it.
    // The worker's half of the outbox's type contract, extracted into `jobs` so
    // it can be tested without a chain — see `jobs::supply_from`.
    let supply = crate::jobs::supply_from(job.params.as_ref())?;
    // AND THE ISSUING ENTITY (#111), by the same law and through the same
    // channel. C16 anchors the issuer's confidential account to it, and C21
    // denies this service `assets`, so the outbox carries it or nothing does.
    let legal_entity_id = crate::jobs::legal_entity_from(job.params.as_ref())?;
    let subject_label = crate::burst::subject_label_for(job.params.as_ref())?;
    anyhow::ensure!(
        supply > 0 && supply <= 100_000_000,
        "supply {supply} is outside the ceiling of 100,000,000 tokens per asset (C13)"
    );

    let chain_asset = crate::reconcile::begin(db, job.tenant_id, asset_id, supply, salt).await?;
    println!(
        "  chain_assets {} — code {}, supply {}, state {}",
        chain_asset.id, chain_asset.code, chain_asset.supply, chain_asset.burst_state
    );

    let mut ctx = crate::burst::BurstContext::open(config, master, &subject_label).await?;

    // THE STATE IS WRITTEN FROM INSIDE `run` (5(b)), at each step's entry, through
    // `DbProgress::state` — not here, before the first step, and then nowhere
    // until `complete`.
    let mut progress = DbProgress {
        db,
        tenant_id: job.tenant_id,
        chain_asset_id: chain_asset.id,
    };
    let (on_chain, evidence) = crate::burst::run(
        &mut ctx,
        &chain_asset.code,
        crate::widths::tokens(chain_asset.supply)?,
        // THE ADOPTION (C10). A persisted id means step 2 is already done, and
        // the burst skips it rather than minting a second asset (#113).
        chain_asset
            .on_chain_asset_id
            .map(crate::widths::asset_id)
            .transpose()?,
        &mut progress,
    )
    .await?;

    // THE ISSUER ACCOUNT IS RECORDED (#111) — the table's first writer.
    //
    // After the burst rather than inside it, for the reason the evidence loop
    // below gives: `burst::run` has no database, and keeping it that way is what
    // lets a burst be driven with no Postgres at all.
    //
    // UNCONDITIONAL, not gated on `register_accounts` having returned evidence.
    // A resumed burst finds the key already on chain and produces none — and
    // that is exactly the case the gap was discovered in, so writing only when
    // fresh evidence exists would leave the resumed path unrecorded forever.
    // The extrinsic is what may be absent, not the account.
    match ctx.subject_keys.public_key_bytes() {
        Ok((account_key, encryption_key)) => {
            crate::reconcile::record_issuer_account(
                db,
                job.tenant_id,
                legal_entity_id,
                account_key,
                encryption_key,
                ctx.subject_label.as_str().to_string(),
                evidence
                    .iter()
                    .find(|e| e.step == "register_accounts")
                    .map(|e| e.extrinsic_hash.clone()),
            )
            .await?;
            println!("  issuer account recorded against entity {legal_entity_id}");
        }
        // Same posture as the readback below: the extrinsics landed. Failing the
        // job to fix a local write would retry four confirmed submissions.
        Err(e) => eprintln!("  issuer account not recorded (the burst still completed): {e:#}"),
    }

    // NOTARISED AS EACH STEP CONFIRMED (C14) — and now that is literally when,
    // not "after the burst returned". `DbProgress::step_confirmed` writes each
    // row at its own step boundary, so a burst that dies at step 3 keeps the
    // evidence for steps 1 and 2 instead of discarding it. The old loop here
    // recorded nothing at all on a failed attempt, and a resumed burst then left
    // an asset whose four extrinsics were described by two rows.

    // THE CHAIN'S OWN ACCOUNT, read back after the mint (#108). This is the
    // second source the panel's supply comparison needs — without it the two
    // columns would both descend from `params.supply` and agree by
    // construction.
    match read_asset_back(&ctx.api, on_chain).await {
        Ok(readback) => {
            crate::reconcile::record_chain_supply(
                db,
                job.tenant_id,
                chain_asset.id,
                readback.total_supply,
                readback.max_seats,
            )
            .await?;
            crate::reconcile::record_seats(db, job.tenant_id, chain_asset.id, readback.seats)
                .await?;
            println!("  chain reports total supply {}", readback.total_supply);
        }
        // THE BURST STILL COMPLETED. The extrinsics landed and the evidence is
        // written; a failed readback means the panel shows "not recorded" for
        // one column, which is exactly what it says when a fact is missing.
        // Failing the job here would retry four confirmed extrinsics to fix a
        // read.
        Err(e) => eprintln!("  readback failed (the burst still completed): {e:#}"),
    }

    crate::reconcile::complete(db, job.tenant_id, chain_asset.id).await?;

    println!("\n  ✓ asset {on_chain}, code {}", chain_asset.code);
    for e in &evidence {
        println!("    {:<26} {}", e.step, e.final_at());
        println!("    {:<26} {}", "", e.subscan());
    }
    Ok(())
}

/// The long-lived worker — `chain-gateway serve`.
///
/// POLLING, NOT A SUBSCRIPTION, and that is a scope statement. ADR-0017 says the
/// watcher subscribes to events; this drains the outbox on an interval, which is
/// what PR 4's burst needs and no more. The subscription arrives with the
/// settlement watcher that needs it (PR 8).
///
/// It must be RUNNING for "within a minute the burst completes" to mean
/// anything — and it must be stoppable, because "tokenize succeeds with the
/// sidecar dead" is the outbox's acceptance test and the way to test it is to
/// not start this.
#[tokio::main]
pub async fn serve() -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let salt = std::env::var("CHAIN_CODE_SALT")
        .context("CHAIN_CODE_SALT is not set — the neutral code generator needs it (C12)")?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("── chain gateway, serving ───────────────────────");
    println!("network : {}", config.network);
    println!("node    : {}", config.node_ws);
    println!("draining chain_jobs every 5s. Ctrl-C to stop.\n");

    // THE PULSE ON ITS OWN CLOCK (R-9): every five seconds for the life of the
    // process, whatever the lap below is doing. See `spawn_pulse`.
    let _pulse =
        crate::reconcile::spawn_pulse(db.clone(), INSTANCE.to_string(), Duration::from_secs(5));

    // Immediately, so the panel has a report before the first minute elapses.
    let mut last_full_report = std::time::Instant::now() - Duration::from_secs(3600);
    // Set by a gap the node cannot fill, and retried on a long backoff until
    // the node fills it (R-8). See the cycle below and `WatchHalt`.
    let mut watch_halt = WatchHalt::new();
    // The halt as the console says it: the block the cursor rests on, and the
    // halt's own sentence — set at the halt, gone at the resume.
    let mut halt_said: Option<(i64, String)> = None;

    // AT START, BEFORE THE FIRST LAP (chain chore 3): the status row's halt
    // cleared — a `serve` that passed the prologue knows of no halt yet, and a
    // gap that recurs sets it again within the first cycle — and the jobs a
    // dead process left `running` returned to the queue, unless a one-shot is
    // live (R-23). Each failure is a line; neither stops `serve`.
    match crate::reconcile::clear_watch_halt(&db, INSTANCE).await {
        Ok(()) => println!("watch halt: none known at start — the status row's halt cleared"),
        Err(e) => eprintln!("watch halt: the clear at start failed: {e:#}"),
    }
    match crate::jobs::reclaim_running(&db, INSTANCE_ONCE).await {
        Ok(reclaim) => {
            if let Some(line) = crate::jobs::reclaim_report(reclaim) {
                println!("{line}");
            }
        }
        Err(e) => eprintln!("reclaim failed: {e:#}"),
    }

    loop {
        // THE PULSE, every cycle — and beside it the pulse task's, which beats
        // even while a lap runs long (R-9). Staleness is how a stopped worker
        // shows on the panel — a heartbeat written only on success would go
        // stale whenever the queue was merely empty, which is the common case
        // and not a fault.
        if let Err(e) = crate::reconcile::record_heartbeat(&db, INSTANCE).await {
            eprintln!("heartbeat failed: {e:#}");
        }

        // The chain-derived half refreshes on a slower cadence: it costs four
        // queries and a replica rebuild, and doing that every five seconds would
        // hammer the node to answer a question about ourselves.
        if last_full_report.elapsed() >= Duration::from_secs(60) {
            // THE HALT IN FRONT OF EVERY MINUTE'S REPORT while it stands
            // (chain chore 3, ruling 9.3): a glance at the console says it.
            let now = std::time::Instant::now();
            if let (Some(age), Some((block, text))) = (watch_halt.halted_for(now), &halt_said) {
                println!("{}", halted_line(age, *block, text));
            }
            match full_status(&config, INSTANCE).await {
                Ok(status) => {
                    if let Err(e) = crate::reconcile::record_status(&db, &status).await {
                        eprintln!("status write failed: {e:#}");
                    }
                }
                Err(e) => eprintln!("status read failed (heartbeat still fresh): {e:#}"),
            }
            // THE HEALING PASS.
            //
            // `record_chain_supply` and `record_seats` run once, right after the
            // mint. One dropped connection in those seconds and the column reads
            // "not yet read back" — honestly, and FOREVER, because nothing ever
            // tried again. A label whose "yet" no mechanism can make true is not
            // an honest absence, it is a promise.
            //
            // Bounded to assets that are actually unhealed: one query finds
            // complete bursts with no chain supply, and the common case returns
            // nothing.
            if let Err(e) = heal_readbacks(&db, &config).await {
                eprintln!("readback healing failed: {e:#}");
            }

            last_full_report = std::time::Instant::now();
        }

        match crate::jobs::requeue_due(&db).await {
            Ok(n) if n > 0 => println!("{}", requeue_report(n)),
            Ok(_) => {}
            Err(e) => eprintln!("requeue failed: {e:#}"),
        }

        // THE SAME CORE THE ONE-SHOT CHANNEL USES (rider 2 on #119). Both
        // channels dispatch here or the guard on it proves the wrong one; a
        // daemon differs from the script only in carrying on after a failure.
        // The worker takes whatever is next; only a script names a job.
        if let Err(e) = claim_and_run(&db, &config, &master, salt.as_bytes(), None).await {
            eprintln!("claim failed: {e:#}");
        }

        // THE WATCHER'S CYCLE — ruling 24. Runs in the same loop as the drain,
        // deliberately: one process doing one thing at a time is also what keeps
        // two DART operations from overlapping, and the doc comment above about
        // "the subscription arrives with PR 8" is now this.
        //
        // HALTED, it is QUIET between retries — the banner is said ONCE, not
        // every five seconds, because a halt that floods the log is a halt
        // nobody reads — and tried again when `WatchHalt` says a retry is due,
        // from the same cursor. The drain above and the interpretation below
        // run on every lap whatever the watch is doing.
        let tick = watch_halt.tick(std::time::Instant::now());
        if let HaltTick::Retry { halted_for } = tick {
            println!(
                "watch halted {} min ago — trying again",
                halted_for.as_secs() / 60
            );
        }
        // THE BANNER AGAIN, ONCE AN HOUR while the halt stands (chain chore 3,
        // ruling 9.3) — the same banner, with the fix.
        if watch_halt.banner_due(std::time::Instant::now()) {
            if let Some((_, text)) = halt_said.as_ref() {
                print_halt_banner(text);
            }
        }
        if tick != HaltTick::Quiet {
            match watch_cycle(&db, &config, &master).await {
                Ok(r) => {
                    if let Some(down) = watch_halt.resumed(std::time::Instant::now()) {
                        println!(
                            "the watch resumed at block {} (halted {} min)",
                            r.from,
                            down.as_secs() / 60
                        );
                        // THE HALT CLEARED ON THE ROW the desk reads (chain chore 3).
                        halt_said = None;
                        if let Err(e) = crate::reconcile::clear_watch_halt(&db, INSTANCE).await {
                            eprintln!("watch halt: the clear at the resume failed: {e:#}");
                        }
                    }
                    // `undecided` joins the reasons to speak: a cycle that could
                    // not decide something is a cycle worth a line, even if
                    // nothing landed. A crossing speaks too: the boundary line is
                    // the measurement even when the blocks around it harvested
                    // nothing (PR 9b).
                    if !r.crossings.is_empty()
                        || (r.blocks > 0 && (r.harvested > 0 || r.foreign > 0 || r.undecided > 0))
                    {
                        report_cycle(&r);
                    }
                }
                Err(e) => {
                    let text = format!("{e:#}");
                    if matches!(tick, HaltTick::Retry { .. }) {
                        // A FAILED RETRY is one line with the fault's own text,
                        // and the wait doubles to its bound.
                        eprintln!("watch retry failed: {text}");
                        watch_halt.retry_failed(std::time::Instant::now());
                    } else if let Some(halt) = e.downcast_ref::<crate::watcher::WatchHalted>() {
                        // A HALT IS A TYPE (chain chore 3; addendum 1, B) — asked
                        // of the error, never found in its text.
                        if watch_halt.halted(std::time::Instant::now()) {
                            print_halt_banner(&text);
                            halt_said = Some(record_halt(&db, halt).await);
                        }
                    } else {
                        // Ordinary faults — a dropped socket, a slow node — are
                        // retried next cycle. Only a gap halts.
                        eprintln!("watch cycle failed (will retry): {text}");
                    }
                }
            }
        }

        // INTERPRETATION FOLLOWS THE HARVEST, in the same loop and after it.
        // It never reads past the watcher's cursor, so a block half-harvested is
        // never half-interpreted; and it is at-least-once, so a failure here
        // costs a re-run rather than a gap.
        // THE SEAT IS WHAT LETS THE INTERPRETER INGEST. It classifies an external
        // settlement by opening a leg — offline, from the harvested ciphertext
        // and a derived key — which is the only way the tenant is knowable, and
        // therefore the only place the row can be raised.
        let ingesting = {
            use crate::keys::MasterKeySource as _;
            match master.confidential(&crate::keys::DerivationLabel::platform_tier0()) {
                Ok(seat) => match crate::watcher::seat_catalogue(&db).await {
                    Ok(catalogue) => Some((seat, catalogue)),
                    Err(e) => {
                        eprintln!("seat catalogue unavailable, ingesting paused: {e:#}");
                        None
                    }
                },
                Err(e) => {
                    eprintln!("platform seat unavailable, ingesting paused: {e:#}");
                    None
                }
            }
        };
        let seat_ref = ingesting.as_ref().map(|(s, c)| (&s.inner().enc, c));

        match crate::interpret::interpret_pending(&db, seat_ref, 250).await {
            Ok(r) if r.applied > 0 || r.deferred > 0 => {
                println!("interpreter: {}", r.pass_line());
                if let Some(line) = r.holdings_line() {
                    println!("interpreter: {}", line.trim_start());
                }
            }
            Ok(_) => {}
            Err(e) => eprintln!("interpretation failed (will retry): {e:#}"),
        }

        tokio::time::sleep(Duration::from_secs(5)).await;
    }
}

/// THE SEATS FROM THE CHAIN'S TWO KEY SETS — pure, so the pairing is pinned
/// without a node (chain chore 7; the review's finding 3).
///
/// One key commonly holds both roles at one index, costing one slot rather
/// than two — so a seat is a slot by index and the roles are flags on it.
///
/// SINCE 8002000 (DART v1.0.0) `Keys` holds two SORTED SETS: the encryption
/// keys of auditors and mediators together, and the mediators' affirmation
/// keys (`polymesh-dart@406b834` `src/bp/asset.rs` 110–144, `new_bounded`).
/// It was a map of affirmation key → encryption-key index; the pairing the
/// map carried is gone from the chain — `create_asset` still sends it, and
/// `new_bounded` sorts the two halves apart. So the pairing is EXACT only where
/// the chain leaves one choice: no mediator (every encryption key an
/// auditor's slot, by its position), or one mediator and one encryption key —
/// every asset of ours, which `create_asset` registers with one platform seat
/// holding both roles at 0. Anything else is refused by name rather than
/// paired by the sets' sort order, which the first draft did: it would have
/// put a mediator's account key on another party's encryption key whenever
/// the two sets sorted differently.
pub fn seats_from_keys(
    asset_id: u32,
    mediators: &[Vec<u8>],
    enc_keys: &[Vec<u8>],
) -> Result<Vec<crate::reconcile::Seat>> {
    anyhow::ensure!(
        mediators.is_empty() || (mediators.len() == 1 && enc_keys.len() == 1),
        "asset {asset_id} holds {} mediator key(s) and {} encryption key(s): since spec 8002000 \
         the chain keeps an asset's mediator keys and its encryption keys as two sorted sets, \
         and which encryption key a mediator holds is not on the chain. The seats are paired \
         only where the chain leaves one choice — no mediator, or one mediator and one \
         encryption key, as `create_asset` registers every asset of ours — and this asset's \
         pairing is not guessed",
        mediators.len(),
        enc_keys.len()
    );
    enc_keys
        .iter()
        .enumerate()
        .map(|(position, enc_key)| {
            let index = i16::try_from(position).with_context(|| {
                format!("asset {asset_id}: encryption key {position} does not fit a seat index")
            })?;
            Ok(crate::reconcile::Seat {
                index,
                account_key: mediators.first().filter(|_| index == 0).cloned(),
                encryption_key: enc_key.clone(),
                is_mediator: index == 0 && !mediators.is_empty(),
                is_auditor: true,
            })
        })
        .collect()
}

/// Reads the chain's own account of an asset — supply and seats (#108).
///
/// THE SECOND SOURCE. Everything else the panel knows about an asset descends
/// from what the operator asked for; this is what the ledger says afterwards.
/// The two columns exist to be able to disagree.
pub async fn read_asset_back(api: &Api, asset_id: u32) -> Result<AssetReadback> {
    let details = api
        .query()
        .confidential_assets()
        .details(asset_id)
        .await
        .context("read ConfidentialAssets::AssetDetails")?
        .with_context(|| format!("the chain has no asset {asset_id}"))?;

    // THE KEYS ARE A SEPARATE STORAGE ITEM. `AssetDetails` carries only
    // total_supply, owner_did and data — the auditor and mediator sets live in
    // `Keys`, which is why this is two reads rather than one.
    let keys = api
        .query()
        .confidential_assets()
        .keys(asset_id)
        .await
        .context("read ConfidentialAssets::Keys")?
        .with_context(|| format!("the chain has no key set for asset {asset_id}"))?;

    // The seats, as the CHAIN holds them: `seats_from_keys`, which says when
    // the chain no longer says enough to pair them.
    let mediators: Vec<Vec<u8>> = keys.mediators.iter().map(|k| k.encode()).collect();
    let enc_keys: Vec<Vec<u8>> = keys.enc_keys.iter().map(|k| k.encode()).collect();
    let seats = seats_from_keys(asset_id, &mediators, &enc_keys)?;

    // THE CHAIN'S OWN CEILING, read from the metadata's CONSTANTS section — not
    // a `2` this codebase believes. Pallet limits are not storage, so no query
    // reaches them and `polymesh-api` generates no accessor; `seats::max_seats`
    // decodes the artifact we already vendor. Offline, and from the same bytes
    // the bindings were generated from.
    //
    // `None` means the runtime stopped declaring it, which the panel renders as
    // "unknown" rather than as a number nobody read.
    let max_seats = crate::seats::max_seats()?.map(|n| i16::try_from(n).unwrap_or(i16::MAX));

    Ok(AssetReadback {
        total_supply: i64::try_from(details.total_supply).unwrap_or(i64::MAX),
        max_seats,
        seats,
    })
}

/// What the chain says about an asset.
pub struct AssetReadback {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub total_supply: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub max_seats: Option<i16>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub seats: Vec<crate::reconcile::Seat>,
}

/// This worker's name in `chain_service_status`.
///
/// One row per instance, addressed by name so a second worker takes its own
/// rather than racing for a shared one.
/// The continuous worker's instance name.
///
/// PINNED TO A COMMITTED CONTRACT (#117). This and `INSTANCE_ONCE` are read by
/// TypeScript too — the panel's service-status filter and the walkthrough's
/// competing-worker preflight — and the convention used to be written by hand in
/// all three places. Both readers fail SILENTLY when they disagree with this
/// writer, so the agreement is asserted rather than trusted:
/// `instance_contract.rs` compares these two literals against
/// `apps/web/src/modules/chain/instances.json`, the same file the TypeScript
/// side imports. Rust cannot `const`-import JSON, which is why the literals
/// remain here and a test binds them — the shape `job-row.json` already uses for
/// the outbox contract.
const INSTANCE: &str = "gateway";

/// The one-shot drain's own instance name — DISTINCT FROM `serve`'s, deliberately.
///
/// Both write a heartbeat, and for a while both wrote it as "gateway". The
/// walkthrough refuses to start while a worker is beating, because a `serve`
/// would claim its job and leave the script reporting an empty queue — and with
/// one shared name, a `drain-once` that had ALREADY FINISHED looked exactly like
/// a `serve` that was still running. Two consecutive walkthroughs were refused
/// that way, the second by the first's own corpse.
///
/// A finished one-shot steals nothing. Naming it apart is what lets the refusal
/// mean "something is competing with you" rather than "something ran recently".
const INSTANCE_ONCE: &str = "gateway-once";

/// The two names, for the contract test. Accessors rather than `pub const`s so
/// the constants stay private to this module and the binding still has something
/// to read.
pub fn instance_name() -> &'static str {
    INSTANCE
}

/// See [`instance_name`].
pub fn instance_name_once() -> &'static str {
    INSTANCE_ONCE
}

/// Everything the service can say about itself and the chain — #108.
///
/// Reads the node, so it is called on a slow cadence and its failure is
/// survivable: the heartbeat keeps ticking, and the chain-derived columns keep
/// their previous values. A stale root-match beside a fresh heartbeat is honest
/// — the worker IS alive, and what it last saw of the chain IS older.
/// `instance` is the caller's own name — `serve` and `drain-once` must not share
/// one. Both write a status row, and this function used to stamp `INSTANCE` on
/// it whoever called; a finished one-shot then looked, to anything reading the
/// heartbeat, exactly like a running worker.
async fn full_status(config: &Config, instance: &str) -> Result<crate::reconcile::ServiceStatus> {
    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))??;

    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await?
        .context("the node returned no runtime version")?;

    // THE SAME DOOR AS THE BURST'S (`dart_params`): its words reach the status
    // line, `status read failed (heartbeat still fresh): REFUSING: …`.
    let cached = api
        .query()
        .confidential_assets()
        .cached_dart_parameters()
        .await?;
    crate::dart_params::load_from_chain(cached)?;

    let chain_root = api
        .query()
        .confidential_assets()
        .account_curve_tree_current_root()
        .await?
        .context("no published account root")?;

    let reads = crate::reads::LiveReads::at_finalized(&api).await?;

    let tree = build_account_replica(&reads).await?;
    let local = tree.root()?.encode();
    let published = chain_root.root.encode();
    // The same pure comparison the gate tests drive with committed bytes.
    let root_matches = crate::replica::compare_roots(&local, &published).is_ok();

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system clock is after 1970")
        .as_millis() as u64;
    let account_age = age_from_moment(now_ms, chain_root.timestamp.timestamp).as_secs() as i64;

    let asset_root = api
        .query()
        .confidential_assets()
        .asset_curve_tree_current_root()
        .await?
        .context("no published asset root")?;
    let asset_age = age_from_moment(now_ms, asset_root.timestamp.timestamp).as_secs() as i64;

    Ok(crate::reconcile::ServiceStatus {
        instance: instance.to_string(),
        runtime_spec_version: Some(i64::from(runtime.spec_version)),
        dart_rev: Some(crate::version::DART_REV.to_string()),
        last_synced_block: Some(i64::from(chain_root.timestamp.block_number)),
        root_matches: Some(root_matches),
        account_root_age_seconds: Some(account_age),
        asset_root_age_seconds: Some(asset_age),
    })
}

/// One unhealed asset, found under its OWN tenant — R-7 (chain chore 1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Unhealed {
    /// The `chain_assets` row.
    pub chain_asset_id: uuid::Uuid,
    /// The tenant the ROW names — never the tenant whose pass happened to find it.
    pub tenant_id: uuid::Uuid,
    /// The asset's id on chain.
    pub on_chain_asset_id: i64,
}

/// THE HEALING PASS'S DISCOVERY — R-7 (chain chore 1): every complete asset
/// whose readback never landed, once each, under its own tenant.
///
/// DISCOVERY GOES THROUGH THE QUEUE, and the first draft did not — it queried
/// `chain_assets` on the untenanted pool and silently found NOTHING, because
/// that table is tenant-scoped with FORCE RLS and #103's widening is
/// `chain_jobs` alone, deliberately. An un-contexted read there is an empty
/// answer, not an error, which is the exact failure shape `db.rs` documents
/// and the reason the healing pass appeared to work while healing nothing.
///
/// `chain_jobs` IS visible un-contexted, and every completed burst left a
/// `done` row there carrying its tenant. So the queue supplies the tenants,
/// and the assets are read inside each — the same two-step shape the drain
/// uses.
///
/// THE ROW'S TENANT, NEVER THE PASS'S (R-7). Migration 0037 gave this role a
/// SELECT-only discovery policy on `chain_assets` (`USING (true)`), so every
/// tenant's pass sees EVERY tenant's unhealed rows. The pass used to tag each
/// with the tenant whose pass found it: two tenants with a completed burst
/// each meant four findings, two of them wrong, and the wrong ones wrote
/// nothing (the supply update matched no row) and then tripped RLS on the seat
/// upsert, which ended the pass. Now each read selects the row's own
/// `tenant_id`, and the set is deduped by `id`.
///
/// AND EACH PASS NAMES ITS OWN TENANT (chain chore 1 commit 4, declared). The
/// widening also defeated the pass's bound: a read that did not name its tenant
/// took the same twenty-five rows of the WHOLE table in every pass, so one
/// tenant's assets could go unfound behind another's — measured on the gate
/// database, where 115 unhealed rows were visible and the two the discovery
/// test plants were never among the twenty-five. With `tenant_id = $1` the
/// bound is per tenant, a tenant with no completed burst is not this pass's to
/// heal, and the dedupe is the belt: a row can arrive only by its own tenant's
/// pass.
pub async fn discover_unhealed(db: &crate::db::ChainDb) -> Result<Vec<Unhealed>> {
    use sqlx::Row as _;

    let tenants = sqlx::query(
        "select distinct tenant_id from chain_jobs where kind = 'tokenize' and state = 'done'",
    )
    .fetch_all(db.untenanted_pool())
    .await
    .context("find tenants with completed bursts")?;

    let mut seen = std::collections::HashSet::new();
    let mut unhealed: Vec<Unhealed> = Vec::new();
    for row in tenants {
        let tenant_id: uuid::Uuid = row.get("tenant_id");
        let found = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let rows = sqlx::query(
                        "select id, tenant_id, on_chain_asset_id
                           from chain_assets
                          where tenant_id = $1
                            and burst_state = 'complete'
                            and chain_total_supply is null
                            and on_chain_asset_id is not null
                          limit 25",
                    )
                    .bind(tenant_id)
                    .fetch_all(&mut **tx)
                    .await?;
                    Ok(rows
                        .into_iter()
                        .map(|r| Unhealed {
                            chain_asset_id: r.get("id"),
                            tenant_id: r.get("tenant_id"),
                            on_chain_asset_id: r.get("on_chain_asset_id"),
                        })
                        .collect::<Vec<_>>())
                })
            })
            .await
            .with_context(|| format!("read the unhealed assets under tenant {tenant_id}"))?;
        unhealed.extend(
            found
                .into_iter()
                .filter(|asset| seen.insert(asset.chain_asset_id)),
        );
    }
    Ok(unhealed)
}

/// What `serve` does with the watch on one lap — R-8 (chain chore 1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum HaltTick {
    /// Not halted: the watch cycle runs as it always has.
    Watch,
    /// Halted, and the next retry is not due: nothing is said.
    Quiet,
    /// Halted, and a retry is due now.
    Retry {
        /// How long ago the watch halted.
        halted_for: Duration,
    },
}

/// THE HALTED WATCH, RETRIED — R-8 (chain chore 1). A pure piece: a clock in,
/// the next retry out.
///
/// The watcher halts on a GAP — a block the node cannot give, or a runtime
/// this build must not decode — and halts loud rather than skip, because a gap
/// in the harvest is a gap in the replay history. What it must not do is stay
/// halted for a gap that was never real: a public RPC behind a balancer at two
/// heads can answer "no such block" once for a block it has. So `serve` tries
/// the same watch again, from the same cursor — never past the block — five
/// minutes after the halt, the wait doubling on each failed retry to a bound
/// of twenty minutes: a reminder every few minutes, not a flood, and no
/// restart for a node that recovers. A runtime halt fails every retry by the
/// same path with its fix text, and its fix is still a rebuild.
///
/// A FAILED CONNECT NEVER REACHES THIS. `watcher::retry_connect` makes five
/// attempts and its exhaustion error carries no `HALTED` — asserted by
/// `a_connect_that_fails_is_retried_with_bounded_backoff` — so `serve` reads
/// it as an ordinary fault and tries again on the next lap.
#[derive(Debug, Default)]
pub struct WatchHalt {
    since: Option<std::time::Instant>,
    next: Option<std::time::Instant>,
    backoff: Duration,
    /// When the banner was last said — at the halt, then once an hour.
    banner_at: Option<std::time::Instant>,
}

impl WatchHalt {
    /// The first retry after a halt.
    pub const FIRST_RETRY: Duration = Duration::from_secs(5 * 60);
    /// The longest wait between retries.
    pub const MAX_RETRY: Duration = Duration::from_secs(20 * 60);
    /// How often the banner is said again while the watch stays halted
    /// (chain chore 3, ruling 9.3): often enough that a console left open
    /// shows it, rarely enough that it is still read.
    pub const BANNER_EVERY: Duration = Duration::from_secs(60 * 60);

    /// How long the watch has been halted at `now`, or `None` when it is not.
    pub fn halted_for(&self, now: std::time::Instant) -> Option<Duration> {
        self.since.map(|since| now.saturating_duration_since(since))
    }

    /// Whether the banner is due again at `now` — true once an hour from the
    /// halt while it stands, and each true moves the hour on (chain chore 3,
    /// ruling 9.3). The halt's own banner is `halted`'s, not this.
    pub fn banner_due(&mut self, now: std::time::Instant) -> bool {
        match (self.since, self.banner_at) {
            // FROM WHEN IT WAS SAID, not from the hour it was due: a lap that
            // ran long says it once, late, never twice to catch up.
            (Some(_), Some(said)) if now >= said + Self::BANNER_EVERY => {
                self.banner_at = Some(now);
                true
            }
            _ => false,
        }
    }

    /// Not halted.
    pub fn new() -> Self {
        Self::default()
    }

    /// The watch halted at `now`. True the FIRST time — the banner — and
    /// false while it stays halted: a halt reported again leaves the clock
    /// where it was, so a retry that halts again is a failed retry, not a new
    /// halt.
    pub fn halted(&mut self, now: std::time::Instant) -> bool {
        if self.since.is_some() {
            return false;
        }
        self.since = Some(now);
        self.backoff = Self::FIRST_RETRY;
        self.next = Some(now + Self::FIRST_RETRY);
        self.banner_at = Some(now);
        true
    }

    /// What this lap does with the watch.
    pub fn tick(&self, now: std::time::Instant) -> HaltTick {
        match (self.since, self.next) {
            (None, _) => HaltTick::Watch,
            (Some(since), Some(next)) if now >= next => HaltTick::Retry {
                halted_for: now.saturating_duration_since(since),
            },
            (Some(_), _) => HaltTick::Quiet,
        }
    }

    /// A retry at `now` failed: the wait doubles, bounded, and runs from the
    /// failure.
    pub fn retry_failed(&mut self, now: std::time::Instant) {
        if self.since.is_none() {
            return;
        }
        self.backoff = (self.backoff * 2).min(Self::MAX_RETRY);
        self.next = Some(now + self.backoff);
    }

    /// A watch cycle succeeded at `now`: the halt clears. How long it lasted,
    /// or `None` when there was none.
    pub fn resumed(&mut self, now: std::time::Instant) -> Option<Duration> {
        let since = self.since.take()?;
        self.next = None;
        self.backoff = Duration::ZERO;
        self.banner_at = None;
        Some(now.saturating_duration_since(since))
    }
}

/// THE BANNER — said at the halt and once an hour while it stands (R-8;
/// chain chore 3, ruling 9.3). A halt that floods the log is a halt nobody
/// reads; one said once and never again is one nobody sees.
fn print_halt_banner(text: &str) {
    eprintln!("\n════ THE WATCHER HAS HALTED ════");
    eprintln!("{text}");
    eprintln!("The drain keeps running; chain-derived state is now STALE.");
    eprintln!("════════════════════════════════\n");
}

/// AT THE HALT, ON THE ROW THE DESK READS (chain chore 3, R-46's second
/// half): the block the watcher stands on and the halt's own sentence,
/// written beside the heartbeat — and returned for the console's line. A
/// failed write is a line; the watcher's halt does not wait on it.
///
/// THE BLOCK IS THE CURSOR'S OWN ROW (addendum 1, B), never the halt's block
/// less one: for a parent the node cannot give, the cursor is still at the
/// window's start. A database with no cursor yet, or one whose cursor cannot
/// be read, says the block before the one the watcher would not read — and
/// the second says why.
async fn record_halt(
    db: &crate::db::ChainDb,
    halted: &crate::watcher::WatchHalted,
) -> (i64, String) {
    let stands = match crate::watcher::cursor(db).await {
        Ok(Some(block)) => block,
        Ok(None) => halted.at - 1,
        Err(fault) => {
            eprintln!("watch halt: cursor unreadable ({fault:#}); saying the block before");
            halted.at - 1
        }
    };
    let recorded = crate::reconcile::record_watch_halt(db, INSTANCE, stands, &halted.line).await;
    if let Err(fault) = recorded {
        eprintln!("watch halt: the record failed: {fault:#}");
    }
    (stands, halted.line.clone())
}

/// A HALT'S AGE, FOR THE CONSOLE (chain chore 3, the order §0.3): `n min`
/// under an hour, `h h n min` from an hour, `d d h h` from a day — whole
/// units, never rounded up. One function, its table a test.
pub fn age_words(age: Duration) -> String {
    let secs = age.as_secs();
    let (days, hours, minutes) = (secs / 86_400, secs % 86_400 / 3_600, secs % 3_600 / 60);
    if days > 0 {
        format!("{days} d {hours} h")
    } else if hours > 0 {
        format!("{hours} h {minutes} min")
    } else {
        format!("{minutes} min")
    }
}

/// THE LINE IN FRONT OF EVERY MINUTE'S REPORT WHILE THE WATCH IS HALTED
/// (chain chore 3, ruling 9.3; addendum 1, J): `HALTED ⟨age⟩ · the watcher
/// stands at block N — ⟨the halt's text after "HALTED: "⟩`, so a glance at
/// the console says it without scrolling back to the banner.
pub fn halted_line(halted_for: Duration, block: i64, text: &str) -> String {
    let said = text.strip_prefix("HALTED: ").unwrap_or(text);
    format!(
        "HALTED {} · the watcher stands at block {block} — {said}",
        age_words(halted_for)
    )
}

/// Re-attempts the chain readback for bursts that completed without one.
///
/// THE OBLIGATION THE LABEL IMPLIES. "Not yet read back" promises a later
/// attempt; this is that attempt. Without it the promise is decorative, and the
/// panel's supply audit stays permanently one-sided for any asset whose readback
/// happened to fail.
///
/// Untenanted discovery (`discover_unhealed`), tenant-scoped writes under the
/// tenant each ROW names — the same shape as the drain (#103), and for the same
/// reason: the tenant is a column on the row we have not read yet.
///
/// ONE ASSET THAT CANNOT HEAL NO LONGER ENDS THE PASS (R-7). Each asset's read,
/// supply and seats are one fallible step; its failure is one line naming the
/// asset, and the pass ends only when the list does. The last line names what
/// healed and what did not.
async fn heal_readbacks(db: &crate::db::ChainDb, config: &Config) -> Result<()> {
    let unhealed = discover_unhealed(db).await?;
    if unhealed.is_empty() {
        return Ok(());
    }
    println!(
        "healing {} asset(s) whose readback never landed",
        unhealed.len()
    );

    let api = Api::new(&config.node_ws).await?;
    let mut healed: Vec<i64> = Vec::new();
    let mut not_healed: Vec<i64> = Vec::new();
    for asset in unhealed {
        match heal_one(db, &api, asset).await {
            Ok(()) => {
                println!("  healed asset {}", asset.on_chain_asset_id);
                healed.push(asset.on_chain_asset_id);
            }
            // Left unhealed for the next cycle rather than marked failed. The
            // burst succeeded; only the read or its record did not, and a step
            // that fails twice may succeed on the third.
            Err(e) => {
                eprintln!(
                    "  asset {} could not be healed: {e:#}",
                    asset.on_chain_asset_id
                );
                not_healed.push(asset.on_chain_asset_id);
            }
        }
    }
    println!(
        "healing pass: healed {} · unhealed {}",
        asset_list(&healed),
        asset_list(&not_healed)
    );
    Ok(())
}

/// ONE ASSET'S HEALING, as one fallible step: the chain's answer read back,
/// then the seats and the supply recorded under the tenant the row names.
///
/// THE SUPPLY LAST, because it is the marker: discovery looks for
/// `chain_total_supply is null`, so a supply written before a seat write that
/// then failed would leave the asset looking healed with no seats — never
/// retried, and the mediate runner waiting on the seat for ever. Seats first
/// (an upsert, so a retry re-records the same facts), and a failure anywhere
/// in the step leaves the asset for the next pass (chain chore 1, commit 9 —
/// the review's catch).
async fn heal_one(db: &crate::db::ChainDb, api: &Api, asset: Unhealed) -> Result<()> {
    let readback = read_asset_back(api, crate::widths::asset_id(asset.on_chain_asset_id)?)
        .await
        .context("read the asset back")?;
    crate::reconcile::record_seats(db, asset.tenant_id, asset.chain_asset_id, readback.seats)
        .await
        .context("record the seats")?;
    crate::reconcile::record_chain_supply(
        db,
        asset.tenant_id,
        asset.chain_asset_id,
        readback.total_supply,
        readback.max_seats,
    )
    .await
    .context("record the chain's supply")?;
    Ok(())
}

/// On-chain asset ids as a reader scans them: `36, 38, 39`, or `none`.
fn asset_list(ids: &[i64]) -> String {
    if ids.is_empty() {
        return "none".to_string();
    }
    ids.iter()
        .map(i64::to_string)
        .collect::<Vec<_>>()
        .join(", ")
}

/// ONE WATCHER CYCLE — ruling 24, wired into `serve`.
///
/// Connects, derives the seat, scans from the cursor to the finalized head, and
/// reports only when something happened. A quiet chain should be quiet in the
/// log: the heartbeat already says the worker is alive, and a line every five
/// seconds saying "nothing" is how a log stops being read.
///
/// # How many blocks a cycle may take
///
/// Bounded, because a watcher that has been down for a day must not try to
/// consume a day in one pass. Each block commits with its own cursor advance, so
/// the bound costs nothing but latency on catch-up and buys a process that can
/// be stopped at any moment without losing more than one block's work.
async fn watch_cycle(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
) -> Result<crate::watcher::ScanReport> {
    use crate::keys::{DerivationLabel, MasterKeySource as _};

    /// A cycle's worth of catch-up. At roughly one finalized block every six
    /// seconds, 250 is about twenty-five minutes of chain per five-second cycle
    /// — fast enough to catch up from an outage, small enough that a cycle
    /// finishes.
    const MAX_BLOCKS_PER_CYCLE: u64 = 250;

    // RETRIED, BOUNDED — P30. A connect timeout is a moment, not a verdict;
    // the runbook's hand loop used to stop on the first one.
    let node_ws = config.node_ws.clone();
    let connecting = std::time::Instant::now();
    let api = crate::watcher::retry_connect(
        crate::watcher::Backoff::WATCH,
        "watch",
        || {
            let node_ws = node_ws.clone();
            async move {
                tokio::time::timeout(Duration::from_secs(20), Api::new(&node_ws))
                    .await
                    .context("connecting to the node timed out")?
                    .with_context(|| format!("could not connect to {node_ws}"))
            }
        },
        tokio::time::sleep,
        |line| eprintln!("{line}"),
    )
    .await?;

    // THE SEAT IS THE PLATFORM'S TIER-0 KEY, one label for every asset — the
    // same key `create_asset` registers as both mediator and auditor at index 0.
    // Derived per cycle and dropped with it; nothing here is stored (C8).
    let connect_ms = u64::try_from(connecting.elapsed().as_millis()).unwrap_or(u64::MAX);
    let seat = master.confidential(&DerivationLabel::platform_tier0())?;

    let mut report =
        crate::watcher::scan_once(db, &api, &seat.inner().enc, MAX_BLOCKS_PER_CYCLE).await?;
    // THE COST LINE NAMES THE CONNECT AND THE PROLOGUE (PR 9b, 5(f)): the
    // measurement first; the optimisation is PR 10's, on this number.
    report.connect_ms = connect_ms;
    report.prologue_ms = crate::boot::prologue_elapsed_ms().unwrap_or(0);
    Ok(report)
}

/// One line for a cycle worth mentioning.
///
/// `serve` calls this only when something happened — a quiet chain should be
/// quiet in the log, because a line every five seconds saying "nothing" is how a
/// log stops being read. `watch-once` calls it always, because a person who
/// typed the command is owed an answer either way.
fn report_cycle(report: &crate::watcher::ScanReport) {
    // THE CROSSING, FIRST AND ONCE (PR 9b, §2): a runtime boundary inside the
    // window names the first block executed under the new spec, both specs,
    // and the decision. An absence is not a measurement.
    for crossing in &report.crossings {
        println!("{}", crossing.line());
    }
    // THE COST FIGURE IS MEASURED (P31): milliseconds, per block, and the node
    // round trips the cycle made — so the next figure is a measurement.
    // THE PREVIOUS FORMAT ONLY WHEN MET (chain chore 7, stop 2 (b)): a cycle
    // that met none prints the line it always printed, word for word.
    let previous = if report.previous_format > 0 {
        format!(", previous format {}", report.previous_format)
    } else {
        String::new()
    };
    println!(
        "watcher: blocks {}..{} ({} consumed) — harvested {} (ours {}, external {}, \
         undecided {}), foreign {} dropped{previous} — {}",
        report.from,
        report.to,
        report.blocks,
        report.harvested,
        report.ours,
        report.external,
        report.undecided,
        report.foreign,
        report.cost()
    );
}

/// `chain-gateway watch-once` — ONE WATCHER CYCLE, BY HAND.
///
/// The operator's door onto ruling 24, and this PR's founder checkpoint: run it
/// and it says which finalized blocks it consumed, how many events it kept, and
/// how much foreign traffic it dropped. Run it twice and the second run consumes
/// only what arrived in between — which is the cursor being real.
///
/// Dials a node, so it belongs with the walkthrough's commands rather than in
/// `pnpm chain` (C54).
#[tokio::main]
pub async fn watch_once() -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("── watcher, one cycle ───────────────────────────");
    println!("network : {}", config.network);
    println!("node    : {}", config.node_ws);
    match crate::watcher::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c}"),
        None => println!("cursor  : none — this is a cold start"),
    }

    report_cycle(&watch_cycle(&db, &config, &master).await?);

    match crate::watcher::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c} (after)"),
        None => println!("cursor  : still none — nothing was consumed"),
    }
    Ok(())
}

/// `chain-gateway harvest-range <from> <to>` — A BOUNDED HARVEST BELOW THE
/// CURSOR, BY HAND (PR 11, item 6; R2). The watcher's own path
/// (`watcher::harvest_range` → `scan_window`) over an explicit finalized
/// range, each block at its height's canonical hash, every row written as a
/// cycle writes it, the cursor's `last_finalized_block` untouched by
/// construction; refused in words for a range above the cursor, past the
/// head, or on a database with no cursor. The tenant-one classification
/// needs the settlement's row to exist first (`chain_settlements` by
/// reference) and the asset's `chain_assets` row for tier 2's catalogue —
/// the planting precedes the harvest, as the procedure page orders it.
#[tokio::main]
pub async fn harvest_range(from: &str, to: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, MasterKeySource as _};
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let from: i64 = from
        .parse()
        .with_context(|| format!("{from:?} is not a block number"))?;
    let to: i64 = to
        .parse()
        .with_context(|| format!("{to:?} is not a block number"))?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("── harvest-range, one window ────────────────────");
    println!("network : {}", config.network);
    println!("node    : {}", config.node_ws);
    println!("range   : blocks {from}..={to} ({} blocks)", to - from + 1);
    match crate::watcher::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c}"),
        None => println!("cursor  : none"),
    }

    let node_ws = config.node_ws.clone();
    let connecting = std::time::Instant::now();
    let api = crate::watcher::retry_connect(
        crate::watcher::Backoff::WATCH,
        "harvest-range",
        || {
            let node_ws = node_ws.clone();
            async move {
                tokio::time::timeout(Duration::from_secs(20), Api::new(&node_ws))
                    .await
                    .context("connecting to the node timed out")?
                    .with_context(|| format!("could not connect to {node_ws}"))
            }
        },
        tokio::time::sleep,
        |line| eprintln!("{line}"),
    )
    .await?;
    // THE COST LINE'S CONNECT AND PROLOGUE ARE MEASURED, as watch-once's are
    // (P31): the rehearsal's line read `connect 0 ms, prologue 0 ms` after a
    // first dial that had timed out at 20 s — figures never taken, printed as
    // if they had been. The connect here spans the retries.
    let connect_ms = u64::try_from(connecting.elapsed().as_millis()).unwrap_or(u64::MAX);
    let seat = master.confidential(&DerivationLabel::platform_tier0())?;
    let mut report = crate::watcher::harvest_range(&db, &api, &seat.inner().enc, from, to).await?;
    report.connect_ms = connect_ms;
    report.prologue_ms = crate::boot::prologue_elapsed_ms().unwrap_or(0);
    report_cycle(&report);
    match crate::watcher::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c} (after — untouched by construction)"),
        None => println!("cursor  : none"),
    }
    Ok(())
}

/// `chain-gateway interpret-once` — ONE INTERPRETATION PASS, BY HAND.
///
/// The operator's door onto the transitions: it says which blocks it read, how
/// many events it applied, and how many it deferred because their settlement is
/// not one we hold a row for. Reads the harvest and writes the domain tables —
/// it touches no node, so unlike `watch-once` this one COULD live in the gate.
/// It does not, because it needs a database with a harvest in it, and the gate's
/// database is replayed empty.
#[tokio::main]
pub async fn interpret_once() -> Result<PassOutcome> {
    // FIRST, AND THIS IS THE FIX. Every sibling subcommand opens with
    // `Config::from_env()`; this one did not, and `Config::from_env` is the only
    // `.env` loader in the service. So `interpret-once` alone required a shell
    // that had already sourced `.env`, and in a clean one it failed naming the
    // variable rather than the omission.
    let config = Config::from_env()?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("── interpreter, one pass ────────────────────────");
    match crate::interpret::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c}"),
        None => println!("cursor  : none — starts at the harvest's beginning"),
    }
    // `interpret-once` reads the harvest and writes the domain tables; ingesting
    // needs the platform seat, which this command has no reason to withhold.
    let seat = {
        use crate::keys::MasterKeySource as _;
        let master = crate::keys::EnvMasterSeed::new(
            std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
        );
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    let r = crate::interpret::interpret_pending(&db, Some((&seat.inner().enc, &catalogue)), 250)
        .await?;
    // CAUGHT UP IS THE EXISTING EARLY RETURN — F-C2 — not an empty window. An
    // empty window with more harvested ahead has zero events and is NOT caught
    // up: Sitting Four's overnight gap would have stopped a loop that judged
    // by the count after its first 250 empty blocks. The predicate is
    // `from > harvested_to`, the branch that used to print `N+1..N`.
    if r.caught_up {
        println!("{}", r.caught_up_line());
        interpret_epilogue(&db).await?;
        return Ok(PassOutcome::CaughtUp);
    }
    println!("{}", r.pass_line());
    if let Some(line) = r.holdings_line() {
        println!("{line}");
    }
    match crate::interpret::cursor(&db).await? {
        Some(c) => println!("cursor  : block {c} (after)"),
        None => println!("cursor  : still none"),
    }
    interpret_epilogue(&db).await?;
    Ok(PassOutcome::Interpreted)
}

/// `chain-gateway interpret-once --until-caught-up` — THE PASSES IN ONE
/// PROCESS (PR 11, item 1(c); R5). The same passes of 250 `interpret-once`
/// makes one at a time, looped until the interpreter's cursor is at the
/// watcher's — the baby-steps table built once, every pass line printed as
/// the hand loop would print it, the epilogue once at the end, a closing
/// `passes : N`, exit 3. The rebuild of the projection from its harvest
/// (1(c)) walks ~150,000 blocks this way in minutes; under the hand loop each
/// pass is a process paying the table.
#[tokio::main]
pub async fn interpret_until_caught_up() -> Result<PassOutcome> {
    let config = Config::from_env()?;
    let db = crate::db::ChainDb::from_config(&config).await?;
    let seat = {
        use crate::keys::MasterKeySource as _;
        let master = crate::keys::EnvMasterSeed::new(
            std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
        );
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    println!("── interpreter, until caught up ─────────────────");
    let mut passes = 0u64;
    loop {
        match crate::interpret::cursor(&db).await? {
            Some(c) => println!("cursor  : block {c}"),
            None => println!("cursor  : none — starts at the harvest's beginning"),
        }
        let r =
            crate::interpret::interpret_pending(&db, Some((&seat.inner().enc, &catalogue)), 250)
                .await?;
        if r.caught_up {
            println!("{}", r.caught_up_line());
            interpret_epilogue(&db).await?;
            println!("passes  : {passes}");
            return Ok(PassOutcome::CaughtUp);
        }
        passes += 1;
        println!("{}", r.pass_line());
        if let Some(line) = r.holdings_line() {
            println!("{line}");
        }
        match crate::interpret::cursor(&db).await? {
            Some(c) => println!("cursor  : block {c} (after)"),
            None => println!("cursor  : still none"),
        }
    }
}

/// THE EPILOGUE — 3(e) (PR 10, item 3): every done job the harvest never
/// carried, by the cursor as it stands after the pass. A print, never a state
/// change; nothing when there is nothing to say, and nothing before the
/// interpreter has a cursor to measure against.
async fn interpret_epilogue(db: &crate::db::ChainDb) -> Result<()> {
    // EARLY, NOT YET REPLAYED — F-S5C-1 (item 4): leg writes that preceded
    // their legs and whose ingest has not run yet. Zero is the ordinary word.
    println!(
        "  early, not yet replayed: {}",
        crate::interpret::early_not_yet_replayed(db).await?
    );
    let Some(cursor) = crate::interpret::cursor(db).await? else {
        return Ok(());
    };
    for line in
        crate::interpret::done_not_harvested(db, cursor, crate::interpret::NOT_HARVESTED_LAG)
            .await?
    {
        println!("  {line}");
    }
    Ok(())
}

/// THE VERDICT'S ANSWER, as a VALUE — ruling 26.
///
/// Never a bare `bool` crossing the seam. A boolean in a job's params is a
/// truth claim with no name on it: `true` reads the same whether it meant
/// "approved", "the caller defaulted it", or "somebody flipped a flag". A named
/// value has to be spelled, and an unrecognised spelling is refused rather than
/// coerced.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VerdictOutcome {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Approved,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Rejected,
}

impl VerdictOutcome {
    /// The stored `verdicts.allowed` this outcome claims. Written into the FK,
    /// which then refuses it if the verdict says otherwise.
    fn allowed(self) -> bool {
        match self {
            VerdictOutcome::Approved => true,
            VerdictOutcome::Rejected => false,
        }
    }

    /// Parsed by name. A third value is a REFUSAL, not a default — an outcome
    /// nobody defined must never become an affirmation by falling through.
    fn parse(raw: &str) -> Result<Self> {
        match raw {
            "approved" => Ok(VerdictOutcome::Approved),
            "rejected" => Ok(VerdictOutcome::Rejected),
            other => anyhow::bail!(
                "MEDIATION REFUSED: params.outcome is {other:?}, which is neither \"approved\" \
                 nor \"rejected\". An outcome this build does not recognise cannot be derived \
                 into a signature, and defaulting it either way would sign something nobody \
                 authorised."
            ),
        }
    }
}

/// THE VERDICT GATE — ruling 25, C34.
///
/// Writes the job's verdict onto its settlement BEFORE any proof is built. If
/// the verdict does not exist, or belongs to another tenant, the write is
/// refused and this returns an error — so no proof is built and no signature is
/// attempted.
///
/// # The FK is an existence oracle across a grant wall
///
/// `fiamora_chain` holds NOTHING on `verdicts` (C21) and must not: a service
/// that can read judgments is a service that can be asked to make them. But
/// referential integrity checks are performed by Postgres itself, so a writer
/// can prove a row EXISTS in a table it cannot read — which is exactly the
/// minimal fact C34 needs and exactly nothing more.
///
/// # Why here and not at the seam
///
/// Two other placements were tried and both were refused by the estate, which
/// is why this one is a ruling rather than a preference. Asking `compliance`
/// from the seam is a SIBLING edge — `module-boundaries` ranks the two modules
/// equal and was written in advance to refuse exactly that import. Writing
/// `verdict_id` from the seam needs UPDATE on `chain_settlements`, which the app
/// does not have and must never be given (C23).
///
/// And beyond grants: both are ENQUEUE-time checks, and an enqueue-time
/// precondition is a hope by run time (#122's doctrine). The check and the
/// signature belong in the same breath.
///
/// # Decision, never a wait
///
/// The verdict precedes the intent by construction — a mediate job exists
/// because something already judged. Its absence is therefore a DEFECT, not
/// work that arrived early, so this never defers and never retries blindly.
async fn link_verdict(
    db: &crate::db::ChainDb,
    tenant: uuid::Uuid,
    settlement_id: uuid::Uuid,
    verdict_id: uuid::Uuid,
    outcome: VerdictOutcome,
) -> Result<bool> {
    let claimed = outcome.allowed();
    let outcome: std::result::Result<u64, String> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                // SAVEPOINT, because a constraint violation ABORTS the enclosing
                // transaction: every later statement then fails with "current
                // transaction is aborted", the commit included. Without this the
                // refusal is replaced by an unrelated error at commit time and
                // the real reason never reaches the caller.
                use sqlx::Acquire as _;
                let mut attempt = tx.begin().await.context("savepoint")?;
                let done =
                    // THE PAIR, WRITTEN TOGETHER. The widened key
                    // `(tenant_id, verdict_id, verdict_allowed)` refuses the
                    // absent, the cross-tenant and the MISMATCHED alike — so a
                    // job claiming "approved" against a verdict that said no
                    // cannot be recorded, and therefore cannot be signed.
                    sqlx::query(
                        "update chain_settlements
                            set verdict_id = $1, verdict_allowed = $2
                          where id = $3",
                    )
                    .bind(verdict_id)
                    .bind(claimed)
                    .bind(settlement_id)
                    .execute(&mut *attempt)
                    .await;

                match done {
                    Ok(r) => {
                        attempt.commit().await.context("release savepoint")?;
                        Ok(Ok(r.rows_affected()))
                    }
                    Err(e) => {
                        attempt.rollback().await.ok();
                        // THE DRIVER'S OWN FIELD, not the message. sqlx renders a
                        // violation's `message` as the failing statement; the
                        // constraint's NAME is a structured field, and matching
                        // prose would drift the day the renderer changes.
                        let constraint = match &e {
                            sqlx::Error::Database(db_err) => {
                                db_err.constraint().map(|c| c.to_string())
                            }
                            _ => None,
                        };
                        match constraint.as_deref() {
                            // ONE CONSTRAINT, THREE REFUSALS. The key cannot say
                            // WHICH of the three failed, and the message says so
                            // rather than guessing — naming only "does not
                            // exist" would send someone hunting a missing row
                            // when the real fault was a mismatched outcome.
                            Some("chain_settlements_tenant_verdict_fk") => Ok(Err(format!(
                                "verdict {verdict_id} with outcome {outcome:?} is not a verdict \
                                 this tenant holds — it does not exist, belongs to another \
                                 tenant, or SAID SOMETHING ELSE"
                            ))),
                            // Any other database error is a FAULT and must not be
                            // dressed up as a domain answer (C27).
                            _ => Err(anyhow::Error::new(e).context("link the verdict")),
                        }
                    }
                }
            })
        })
        .await?;

    match outcome {
        Ok(0) => anyhow::bail!(
            "settlement {settlement_id} is not in tenant {tenant} — the mediate job names a \
             settlement this tenant does not hold, and no signature will be attempted"
        ),
        // DERIVED FROM WHAT THE SCHEMA SWORE TO, not from the parameter. The
        // write succeeded, so the FK has confirmed the verdict exists, is this
        // tenant's, and carries exactly this outcome. Only now does a boolean
        // appear, and it is that one.
        Ok(_) => Ok(claimed),
        Err(why) => anyhow::bail!(
            "MEDIATION REFUSED: {why}. C34 — the mediator signs against a persisted verdict or \
             not at all, and `chain_settlements_tenant_verdict_fk` is what makes that true \
             rather than remembered. This is a DECISION, not a wait: the verdict precedes the \
             intent, so its absence is a defect in whatever raised this job."
        ),
    }
}

/// Runs a `mediate` job — ruling 25's gate, then the affirmation.
///
/// `domain_ref` is `{settlementId}:{verdictId}`, composed by the seam so that
/// `unique(kind, domain_ref)` makes "mediate this settlement with this verdict"
/// the idempotency key (C24).
async fn run_mediate_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
) -> Result<JobOutcome> {
    let (settlement, verdict) = job.domain_ref.split_once(':').with_context(|| {
        format!(
            "domain_ref {:?} is not `{{settlementId}}:{{verdictId}}`",
            job.domain_ref
        )
    })?;
    let settlement_id: uuid::Uuid = settlement
        .parse()
        .with_context(|| format!("{settlement:?} is not a settlement uuid"))?;
    let verdict_id: uuid::Uuid = verdict
        .parse()
        .with_context(|| format!("{verdict:?} is not a verdict uuid"))?;

    // THE OUTCOME TRAVELS IN THE PARAMS — ruling 26, and ruling 13's doctrine:
    // the outbox carries the WHOLE intent. `platform` is the only rank that may
    // read both `compliance` and `chain`, so it authors this; the gate below is
    // what stops that authorship being taken on trust.
    let outcome =
        VerdictOutcome::parse(crate::jobs::string_param(job.params.as_ref(), "outcome")?)?;

    // A PERSON'S HAND FIRST — chain chore 4's review (ruling 9.3: a laid hand is
    // final). The interpreter yields at the raise; a job raised before the hand
    // and failed comes back by `requeue_due`, and linking its verdict now would
    // overwrite the person's and sign — the engine resuming. Under the
    // settlement's lock: a job that is the person's own decision runs; any other
    // yields, links nothing, signs nothing, and is never retried.
    if let Some(hand) =
        crate::interpret::hand_against(db, job.tenant_id, settlement_id, verdict_id).await?
    {
        let line = crate::interpret::runner_yield_line(job.id, settlement_id, verdict_id, &hand);
        return Ok(JobOutcome::Yielded(line));
    }

    // THE GATE, BEFORE ANYTHING ELSE. Nothing below this line may run without a
    // persisted verdict that SAID THIS, and nothing below builds a proof until
    // the database has confirmed both.
    let accept = link_verdict(db, job.tenant_id, settlement_id, verdict_id, outcome).await?;
    println!(
        "  mediate: verdict {verdict_id} ({outcome:?}) linked to settlement {settlement_id}; \
         affirming with accept={accept}"
    );

    // THE AFFIRMATION ITSELF IS NOT BUILT YET, and this returns `Deferred`
    // rather than `Done` so the job is not marked complete for work that has not
    // happened. The gate is what ruling 25 settles; the mediator's proof and its
    // submission follow, and marking this `Done` now would report a signature
    // that does not exist — the exact class of untruth C48a forbids on the panel.
    // WHAT THE AFFIRMATION NEEDS, read under the tenant's own scope: the
    // settlement's on-chain reference, and the seat index we occupy on its asset.
    let tenant = job.tenant_id;
    let context: Option<(Vec<u8>, i16)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                // KEYED ON THE SETTLEMENT'S OWN ASSET — ruling 30 §3.
                //
                // This joined `chain_asset_seats` on TENANT alone, so it read
                // the lowest mediator seat of ANY asset the tenant holds. The
                // comment above always said "the seat index we occupy on ITS
                // asset"; the predicate said the tenant's. `seat_index` becomes
                // `key_index` in `build_mediator_affirmation`, selecting
                // `leg.mediator_encryption(key_index)` — so a wrong index
                // affirms as the wrong mediator or cannot decrypt at all.
                //
                // It also defeated the defer branch below: an asset with no
                // seats read back yet would still return a row borrowed from a
                // sibling asset, and the runner would build and submit instead
                // of waiting. `chain_asset_seats_slot_key` is UNIQUE
                // (chain_asset_id, seat_index) — per asset, never per tenant —
                // so only this predicate makes the row the one asked for.
                let row = sqlx::query_as(
                    "select cs.settlement_ref, seats.seat_index
                       from chain_settlements cs
                       join chain_asset_seats seats
                         on seats.tenant_id = cs.tenant_id
                        and seats.chain_asset_id = cs.chain_asset_id
                      where cs.id = $1 and seats.is_mediator
                      order by seats.seat_index
                      limit 1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement reference and our mediator seat")?;
                Ok(row)
            })
        })
        .await?;

    // THE SEAT IS READ, NOT ASSUMED. `create_asset` puts one platform key at
    // index 0 holding both roles, but an asset registered otherwise would affirm
    // as the wrong mediator — or fail to decrypt at all — and writing `0` here
    // would make that silent. A settlement whose asset records no mediator seat
    // is a WAIT: the seats arrive with the readback, which may not have run yet.
    let Some((reference, seat_index)) = context else {
        let why = format!(
            "settlement {settlement_id} has no recorded mediator seat yet — the asset's \
             seats are read back after its burst, so this is early rather than wrong"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    };
    let seat_index = u8::try_from(seat_index).context("a seat index does not fit a u8")?;
    let settlement_ref = crate::burst::settlement_ref_from(&reference)?;

    // THE PROOF IS BUILT UNDER THE PLATFORM'S TIER-0 SEAT — one key for every
    // asset, the same one `create_asset` registers as mediator and auditor.
    let mut ctx = crate::burst::BurstContext::open(
        config,
        master,
        &crate::keys::DerivationLabel::platform_tier0(),
    )
    .await?;

    // ONE LEG IN THIS SLICE (C33's single-leg domain on a plural schema), so leg
    // 0. The leg's ciphertext comes from the chain rather than from our tables:
    // it is what the mediator's own encryption slice is carved out of, and a
    // local copy could be stale in a way the proof would not survive.
    let leg_id: u8 = 0;
    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
    let leg = crate::burst::read_settlement_leg(&reads, settlement_ref, leg_id).await?;
    let leg_ref = polymesh_dart::LegRef::new(settlement_ref, leg_id);

    let proof = crate::burst::build_mediator_affirmation(
        &leg_ref,
        &leg,
        &ctx.subject_keys,
        seat_index,
        accept,
    )?;
    let evidence = crate::burst::submit_mediator_affirmation(&mut ctx, proof).await?;
    println!("  mediator affirmation — {}", evidence.final_at());
    println!("  subscan    : {}", evidence.subscan());

    crate::reconcile::record_settlement_evidence(db, tenant, settlement_id, &evidence).await?;
    Ok(JobOutcome::Done)
}

/// WHOSE A LEG'S SENDER IS — every custody table, not one.
///
/// `Ours` names the key we hold and the label that derives it. `Unbuilt` is a
/// key we DO custody through a path no runner exists for: reported loudly rather
/// than skipped, because a silent "not ours" would leave our own balance
/// encumbered forever — the exact harm the `AMOUNT - 1` mutation dramatises,
/// delivered quietly. `Foreign` is a key in neither table, and only that is
/// grounds for reporting the obligation discharged.
enum LegSender {
    Ours(crate::keys::DerivationLabel),
    Unbuilt(&'static str),
    Foreign,
}

/// H1 STEP 3 — the stranger raises a settlement in OUR asset (ruling 32a, D3).
///
/// # What is being measured
///
/// D3 asked whether `create_settlement` accepts a sender whose CONFIDENTIAL
/// account was never registered in the pallet. **MEASURED, AND THE ANSWER IS
/// YES** — accepted first try, `SettlementCreated` + `ExtrinsicSuccess`,
/// extrinsic `0xaf2da6d0…` in block 25667898.
///
/// So the calibration now reads in full: **creation is permitted toward an
/// unregistered receiver (Phase-0) and from an unregistered sender (D3) — the
/// platform's preconditions are ours alone, by design, measured on both sides.
/// That is the reason the refusal arc exists.** The chain will let anyone raise
/// a settlement in our asset; what it will not do is move the tokens without
/// our mediator, and the refusal is how we decline.
///
/// THE TARGET ASSET IS A PARAMETER, never a constant. D3 was measured against
/// abandoned asset 31, but Part 3 runs against whatever asset the sitting
/// tokenized — an act hardwired to one id is a tool that cannot perform its own
/// step.
///
/// # Why the settlement is honestly external
///
/// No `chain_settlements` row is written, so tier 1 cannot match it and the
/// watcher must classify it on its own evidence — trial decryption under our
/// seat key. That is why `submit_unrecorded_settlement` exists and why it is
/// fenced.
///
/// Both leg parties are the STRANGER's own keys, so `UNKNOWN_COUNTERPARTY` is
/// the truth rather than a simulation. The asset's seats are READ FROM THE
/// CHAIN, as a stranger with no access to our database would read them.
///
/// The stranger signs and pays throughout. Our platform signer is not touched.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn stranger_raise(tag: &str, on_chain_asset: &str, tokens: &str) -> Result<()> {
    crate::warm_dart_parameters();
    use crate::keys::{DerivationLabel, MasterKeySource};

    let config = Config::from_env()?;
    let stranger = load_stranger(tag)?;
    let amount: u64 = tokens.parse().context("tokens is not a whole number")?;
    anyhow::ensure!(amount > 0, "a settlement of zero tokens measures nothing");
    // THE ON-CHAIN ASSET ID, NOT A DOMAIN UUID — and this is a correction worth
    // recording. The first draft resolved the asset through `chain_jobs` and
    // `chain_assets`, which is how every OTHER command finds an asset. That was
    // wrong here for a reason that goes past convenience: A STRANGER HAS NO
    // ACCESS TO OUR DATABASE. Requiring one made the harness depend on rows a
    // real external party could never see, and would have quietly made this act
    // less external than it claims to be.
    //
    // It now takes what is public — the on-chain id — and reads everything else
    // off the ledger. The command touches no database at all.
    let on_chain = crate::widths::asset_id(
        on_chain_asset
            .parse::<i64>()
            .context("the on-chain asset id is not a number")?,
    )?;

    let sender_label = DerivationLabel::issuer(tag);
    let mut ctx = crate::burst::BurstContext::open(&config, &stranger, &sender_label).await?;
    // A SECOND PARTY, ALSO NOT OURS. Both ends must fail to resolve for
    // UNKNOWN_COUNTERPARTY to be the truth about this settlement.
    let receiver = stranger.confidential(&DerivationLabel::investor(tag))?;

    println!("── the stranger raises (HARNESS, D3) ────────────");
    println!("tag        : {tag}");
    println!(
        "signer     : {}  (the stranger's own)",
        ctx.signer.address()
    );
    println!("asset      : on-chain {on_chain}  (read from the ledger, not our database)");
    println!("amount     : {amount}");

    // THE SEATS, FROM THE CHAIN. A stranger cannot read our database.
    let readback = read_asset_back(&ctx.api, on_chain).await?;
    let mut mediator_keys = Vec::new();
    let mut mediator_accounts = Vec::new();
    let mut auditor_keys = Vec::new();
    for seat in &readback.seats {
        let enc: polymesh_dart::EncryptionPublicKey =
            Decode::decode(&mut &seat.encryption_key[..]).context("seat encryption key")?;
        if seat.is_mediator {
            let acct_bytes = seat
                .account_key
                .as_ref()
                .context("a mediator seat with no account key")?;
            let acct: polymesh_dart::AccountPublicKey =
                Decode::decode(&mut &acct_bytes[..]).context("seat account key")?;
            mediator_keys.push(enc);
            mediator_accounts.push(acct);
        }
        if seat.is_auditor {
            auditor_keys.push(enc);
        }
    }
    println!(
        "seats      : {} read from chain — {} mediator, {} auditor",
        readback.seats.len(),
        mediator_keys.len(),
        auditor_keys.len()
    );
    anyhow::ensure!(
        !mediator_keys.is_empty(),
        "the asset registers no mediator seat on chain — our key could not gate this settlement, \
         and the watcher could not open its legs"
    );

    // D3's STARTING STATE, reported before the attempt so the record is honest
    // about what was tried.
    let encoded = ctx.subject_keys.inner().public_keys().acct.encode();
    let chain_key = Decode::decode(&mut &encoded[..]).context("sender key into the chain type")?;
    let sender_registered = ctx
        .api
        .query()
        .confidential_assets()
        .account_did(chain_key)
        .await
        .context("read AccountDid for the stranger's sender account")?;
    println!(
        "sender acct: {}",
        match &sender_registered {
            Some(d) => format!("REGISTERED to 0x{}", hex::encode(d.0)),
            None => "UNREGISTERED — this is what D3 asks about".into(),
        }
    );

    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;

    let root = crate::burst::current_asset_root(&reads).await?;
    let built = crate::burst::build_stranger_settlement(
        &ctx.subject_keys,
        &receiver,
        on_chain,
        amount,
        &mediator_keys,
        &auditor_keys,
        &mediator_accounts,
        &root,
    )?;

    println!("\nattempting create_settlement, UNRECORDED and unregistered…");
    match crate::burst::submit_unrecorded_settlement(&mut ctx, &built).await {
        Ok(evidence) => {
            println!("\n✓ THE CHAIN ACCEPTED IT — D3's answer is YES");
            println!(
                "  create_settlement accepts a sender whose confidential account is unregistered."
            );
            println!("  ref       : 0x{}", hex::encode(&built.settlement_ref));
            println!("  extrinsic : 0x{}", hex::encode(&evidence.extrinsic_hash));
            println!(
                "  block     : {} ({})",
                evidence.block_number, evidence.block_hash
            );
            println!("  subscan   : {}", evidence.subscan());
            println!("  events    : {}", evidence.events.len());
            for e in &evidence.events {
                println!("    {e}");
            }
            println!(
                "\nNo chain_settlements row was written. The watcher must classify this on its \
                 own evidence:\n    chain-gateway watch-once\n    chain-gateway interpret-once"
            );
        }
        Err(e) => {
            println!("\n✗ THE CHAIN REFUSED IT — D3's answer is NO");
            println!("  create_settlement requires the sender's confidential account registered.");
            println!("  refusal   : {e}");
            println!("  refusal   : {e:?}");
            println!(
                "\nThe ruled next step is the stranger registering ITS OWN account, with its own \
                 signer and its own nonce, then retrying:\n    chain-gateway stranger-register {tag} {on_chain_asset}"
            );
            anyhow::bail!("D3 measured: create_settlement refused an unregistered sender");
        }
    }
    Ok(())
}

/// H1 STEP 2b — onboard the stranger, AS THE STRANGER (ruling 32a).
///
/// Reached only when `stranger-status` reports the identity layer unsettled:
/// the funding was a bare transfer, so the key holds POLYX and no DID, and
/// Polymesh will not accept an extrinsic from an account it has no identity
/// for.
///
/// # As the stranger, never as us
///
/// The ruling's words, and they are load-bearing. This calls the SAME public
/// testnet onboarding endpoint any participant would use, with the STRANGER's
/// own signing key. Nothing of ours signs, sponsors or vouches for it — an
/// identity we procured on its behalf would make the stranger our creature
/// again, and the detection it exists to exercise would be theatre.
///
/// Onboarding also grants POLYX of its own, so the funding hand-act may prove
/// to have been unnecessary. That is recorded rather than hidden: the next
/// gate's runbook should know which step actually pays.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn stranger_onboard(tag: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, MasterKeySource};
    use std::time::Duration;

    let config = Config::from_env()?;
    let stranger = load_stranger(tag)?;
    // `platform_tier0` under the stranger's root — the key `BurstContext` signs
    // with, which is the only key whose identity matters for the raise.
    let key = stranger.signing(&DerivationLabel::platform_tier0())?;
    let api = Api::new(&config.node_ws).await?;

    println!("── onboarding the stranger (HARNESS) ────────────");
    println!("tag        : {tag}");
    println!("address    : {}", key.address());

    if let Some(did) = did_for(&api, key.account_id()).await? {
        println!("already onboarded: {}", did.hex());
        return Ok(());
    }

    let before = api
        .query()
        .system()
        .account(key.account_id().into())
        .await?
        .data
        .free;
    println!("balance before: {before}");

    println!("requesting an identity from the public testnet endpoint, as the stranger");
    crate::identity::onboard(&key).await?;

    for attempt in 1..=10 {
        tokio::time::sleep(Duration::from_secs(6)).await;
        if let Some(did) = did_for(&api, key.account_id()).await? {
            let after = api
                .query()
                .system()
                .account(key.account_id().into())
                .await?
                .data
                .free;
            println!("\n✓ the chain confirms: {}", did.hex());
            println!(
                "balance after : {after}  (delta {})",
                after as i128 - before as i128
            );
            return Ok(());
        }
        println!("  not on chain yet (attempt {attempt}/10)");
    }
    anyhow::bail!(
        "onboarding did not land within a minute. The endpoint accepted the request but the \
         chain shows no identity — report this rather than retrying blindly."
    )
}

/// H1 STEP 2 — what the chain knows about the stranger (ruling 32a, D3).
///
/// # Two layers, deliberately not conflated
///
/// The IDENTITY layer is a substrate key plus a DID. Polymesh will not accept
/// an extrinsic from an account it has no identity for — `BurstContext::open`
/// already encodes that fact for our own signer, and it applies to a stranger
/// identically. Whether the funding hand-act settled this layer is a question
/// about what that extrinsic WAS: a bare transfer leaves the key unable to act
/// at all; an onboarding grants a DID along with the POLYX.
///
/// The CONFIDENTIAL-ACCOUNT layer is registration in the confidential-assets
/// pallet, and it is D3's actual open question: whether `create_settlement`
/// accepts a sender whose confidential account was never registered.
///
/// This reports the first so the second can be measured rather than assumed.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn stranger_status(tag: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, MasterKeySource};
    let config = Config::from_env()?;
    let stranger = load_stranger(tag)?;
    // The same two labels the raise will use: the context signs with
    // `platform_tier0` under this root, and the sender is `issuer(tag)`.
    let signing = stranger.signing(&DerivationLabel::platform_tier0())?;
    let confidential = stranger.confidential(&DerivationLabel::issuer(tag))?;

    let api = Api::new(&config.node_ws)
        .await
        .with_context(|| format!("connect to {}", config.node_ws))?;

    println!("── the stranger's chain status (HARNESS) ────────");
    println!("tag        : {tag}");
    println!("address    : {}", signing.address());

    let account = api
        .query()
        .system()
        .account(signing.account_id().into())
        .await
        .context("read System::Account for the stranger")?;
    let free = account.data.free;
    println!(
        "balance    : {}.{:06} POLYX  (raw {free})",
        free / 1_000_000,
        free % 1_000_000
    );
    println!("nonce      : {}", account.nonce);

    // LAYER ONE — the identity. This is what the funding act did or did not do.
    let did = crate::chain::did_for(&api, signing.account_id()).await?;
    match &did {
        Some(d) => println!(
            "DID        : 0x{}  — the identity layer IS settled",
            hex::encode(d.0)
        ),
        None => println!(
            "DID        : NONE — the identity layer is NOT settled. The funding was a bare \
             transfer, and Polymesh will not accept an extrinsic from an account it has no \
             identity for. The stranger cannot act until it is onboarded."
        ),
    }

    // LAYER TWO — the confidential account. D3's question is whether a
    // settlement may NAME this key as a sender while the pallet holds no
    // registration for it. Reported, never assumed: the answer is the chain's.
    // Encoded then decoded into the chain's own type, exactly as
    // `register_accounts` does — the two crates carry distinct types for one key.
    let encoded = confidential.inner().public_keys().acct.encode();
    let chain_key = Decode::decode(&mut &encoded[..]).context("account key into the chain type")?;
    let registered = api
        .query()
        .confidential_assets()
        .account_did(chain_key)
        .await
        .context("read ConfidentialAssets::AccountDid for the stranger")?;
    match registered {
        Some(d) => println!(
            "conf acct  : REGISTERED to DID 0x{} — D3 cannot be measured on this key",
            hex::encode(d.0)
        ),
        None => println!(
            "conf acct  : UNREGISTERED — this is the state D3 asks about, and the state the \
             raise will attempt from"
        ),
    }

    println!();
    match did {
        Some(_) => println!("READY: the stranger can sign. Proceed to the raise."),
        None => println!(
            "BLOCKED: the stranger holds POLYX but no identity. This is a FINDING, not a \
             detail to work around — report it before going further."
        ),
    }
    Ok(())
}

/// Reads a stranger's material back from its 0600 file. The seed never prints.
#[cfg(feature = "harness")]
fn load_stranger(tag: &str) -> Result<crate::keys::EnvMasterSeed> {
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../.local")
        .join(format!("stranger-{tag}.env"));
    let body = std::fs::read_to_string(&file).with_context(|| {
        format!(
            "read {} — has `stranger-keys {tag}` been run?",
            file.display()
        )
    })?;
    for line in body.lines() {
        if let Some(v) = line.strip_prefix("STRANGER_SEED=") {
            return Ok(crate::keys::EnvMasterSeed::new(v.trim().to_string()));
        }
    }
    anyhow::bail!("{} holds no STRANGER_SEED", file.display())
}

/// H1 STEP 1 — mint a stranger, print only its address (ruling 32a).
///
/// # A stranger must actually be a stranger
///
/// The gate needs a settlement whose sender is a party we do not custody, so
/// that `UNKNOWN_COUNTERPARTY` is the TRUTH rather than a simulation. That
/// requires key material with no relationship to `CHAIN_MASTER_SEED`: derived
/// from it, however obscurely, and `sender_of` would eventually be able to
/// recognise its own — the finding would be theatre.
///
/// So the root here is 32 bytes from the OS RNG, and the SAME derivation
/// machinery hangs off it. Different root, identical mechanism: the stranger is
/// a peer of the platform, not a puppet of it.
///
/// # The secret never crosses the terminal
///
/// C8's law, and the one `export-observer` already lives under: key material
/// leaves only into a file, created 0600 AT CREATION rather than chmod'ed
/// afterwards — a file born 0644 has already been readable. The address is the
/// only thing printed, because the address is the only thing the funding
/// hand-act needs.
///
/// Treat the stranger as BURNED after the gate, exactly as the observer keys are.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn stranger_keys(tag: &str) -> Result<()> {
    use crate::keys::{DerivationLabel, MasterKeySource};
    use std::io::Write as _;

    // FIRST, AND FOR C4. This command writes secret key material to disk, so it
    // is the last place that guard should be skipped.
    let config = Config::from_env()?;
    anyhow::ensure!(
        !tag.is_empty(),
        "a tag is required — it names the stranger's file, and a gate that ran twice \
         must not overwrite the first stranger's material"
    );

    // INDEPENDENT ENTROPY. Not HKDF of ours, not a constant, not a seed with a
    // memorable shape: 32 bytes from the OS.
    let mut seed = [0u8; 32];
    {
        use rand::RngCore as _;
        rand::rngs::OsRng.fill_bytes(&mut seed);
    }
    let seed_hex = hex::encode(seed);
    let stranger = crate::keys::EnvMasterSeed::new(seed_hex.clone());

    // The stranger's own two key classes, under its own root. The label is
    // `issuer` because on ITS side of the world it is the sender of its own
    // asset movement — the namespace is the stranger's, not ours.
    // THE SIGNER IS `platform_tier0` UNDER THE STRANGER'S ROOT, and this cost a
    // funding hand-act to learn. `BurstContext::open` derives its signer from
    // `DerivationLabel::platform_tier0()` REGARDLESS of the label it is handed —
    // the label selects `subject_keys`, not the signer. So the first draft
    // printed `issuer(tag)`'s address, the founder funded it, and the raise then
    // refused because the key it would actually sign with had no identity.
    //
    // The address printed here is now the one the context will use. Different
    // roots, same machinery: this is the stranger's Tier-0 seat.
    let signer_label = DerivationLabel::platform_tier0();
    let subject_label = DerivationLabel::issuer(tag);
    let signing = stranger.signing(&signer_label)?;
    let confidential = stranger.confidential(&subject_label)?;
    let address = signing.address();
    let acct = hex::encode(confidential.inner().public_keys().acct.encode());

    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../.local");
    std::fs::create_dir_all(&dir).context("create services/chain/.local")?;
    let file = dir.join(format!("stranger-{tag}.env"));
    anyhow::ensure!(
        !file.exists(),
        "{} already exists — refusing to overwrite a stranger's material, which would \
         orphan whatever was funded under it",
        file.display()
    );

    // 0600 AT CREATION. A file created 0644 and chmod'ed afterwards was
    // world-readable for the width of that window.
    let mut f = {
        use std::os::unix::fs::OpenOptionsExt as _;
        std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .mode(0o600)
            .open(&file)
            .with_context(|| format!("create {} at 0600", file.display()))?
    };
    writeln!(
        f,
        "# THE STRANGER — ruling 32a H1. Independent of CHAIN_MASTER_SEED.\n\
         # Testnet only. Treat as BURNED after the gate; never reuse.\n\
         STRANGER_TAG={tag}\n\
         STRANGER_SEED={seed_hex}\n\
         STRANGER_ADDRESS={address}\n\
         STRANGER_ACCOUNT_KEY=0x{acct}\n"
    )
    .context("write the stranger's material")?;

    println!("── the stranger (TEST-HARNESS ACT) ──────────────");
    println!("network    : {:?}", config.network);
    println!("tag        : {tag}");
    println!("address    : {address}");
    println!("material   : {} (0600, never printed)", file.display());
    println!();
    // THE SEQUENCE, AS THE RUNBOOK RUNS IT — not the faucet, not a domain uuid.
    // `stranger-onboard` onboards AND funds (ruling 32a: no faucet act), and
    // `stranger-raise` takes the ON-CHAIN asset id. This text was stale on both
    // counts and the pr-8 runbook told operators to ignore it; now it is the
    // runbook's own order.
    println!("NEXT, in order:");
    println!(
        "  chain-gateway stranger-onboard {tag}            onboards AND funds it — no faucet act"
    );
    println!("  chain-gateway stranger-status {tag}             expect DID settled, conf acct UNREGISTERED");
    println!("  chain-gateway stranger-raise {tag} <on-chain-asset-id> <tokens>");
    println!(
        "  chain-gateway stranger-register {tag} <on-chain-asset-id>   if the raise is refused \
         for an unregistered sender"
    );
    Ok(())
}

/// THE TENANT A SETTLEMENT BELONGS TO, established through the queue.
///
/// `chain_settlements` is tenant-scoped with FORCE RLS, so reading it
/// un-contexted returns zero rows and NO error — the silent-empty hazard.
/// `chain_jobs` is the one table this role may read without a context (#103),
/// and every job naming a settlement carries its tenant: `revert` keys on the
/// settlement id, `mediate` on `settlement:verdict`.
///
/// DISTINCT, NOT `limit 1`. If two tenants' jobs ever named one settlement id,
/// taking the first would be a guess — ruling 30's pattern, one table over.
/// There can only be one, so proving it costs nothing and assuming it costs
/// everything.
///
/// ONE DEFINITION because two commands need it, and two copies of one lookup
/// agree with each other forever.
/// `pub` so the ruling-38 regression can drive the real lookup rather than a
/// copy of its query — a test that reimplements what it checks is a mirror.
pub async fn tenant_of_settlement(
    db: &crate::db::ChainDb,
    settlement_id: uuid::Uuid,
) -> Result<uuid::Uuid> {
    tenant_of_settlement_inner(db, settlement_id).await
}

/// WHERE THE READER LOOKED — P35. A uuid on the command line is a settlement
/// id or a job id, and the line says which door answered.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Located {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub settlement_id: uuid::Uuid,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub tenant: uuid::Uuid,
    /// `chain_jobs` when the argument was a job id, `chain_settlements` when
    /// it was a settlement's.
    pub looked_in: &'static str,
}

impl Located {
    /// `looked in  : chain_jobs — job <id> names settlement <id>`, or
    /// `looked in  : chain_settlements — settlement <id>`.
    pub fn line(&self, argument: uuid::Uuid) -> String {
        match self.looked_in {
            "chain_jobs" => format!(
                "looked in  : chain_jobs — job {argument} names settlement {}",
                self.settlement_id
            ),
            table => format!("looked in  : {table} — settlement {argument}"),
        }
    }
}

/// Resolves the reader's argument: a JOB id first (its row names the settlement
/// and the tenant directly), else a SETTLEMENT id through its jobs, as before.
/// `pub` so the test drives the real lookup and not a copy of its queries.
pub async fn locate_settlement(db: &crate::db::ChainDb, argument: uuid::Uuid) -> Result<Located> {
    // THE JOB DOOR. `chain_jobs` is the one table this role reads without a
    // context (#103). A job names its settlement in `settlement_id` (P34) or,
    // for a `settle` job that has not yet run, not at all — then its
    // `domain_ref` is an order, not a settlement, and the door says so.
    let job: Option<(uuid::Uuid, Option<uuid::Uuid>, String, String)> = sqlx::query_as(
        "select tenant_id, settlement_id, domain_ref, kind from chain_jobs where id = $1",
    )
    .bind(argument)
    .fetch_optional(db.untenanted_pool())
    .await
    .context("look the argument up among the jobs")?;
    if let Some((tenant, settlement_id, domain_ref, kind)) = job {
        // THE COLUMN OR NOTHING. A `settle` job's `domain_ref` is an ORDER id and
        // a `tokenize` job's an asset's — both parse as uuids, and reading one as
        // a settlement would be a guess with a valid shape. Since P34 every
        // settlement-bearing job writes the column at raise; a settle job writes
        // it when it runs. Null means "names no settlement yet", and says so.
        let Some(settlement_id) = settlement_id else {
            anyhow::bail!(
                "job {argument} ({kind}) names no settlement yet — its settlement_id is null \
                 and its domain_ref {domain_ref:?} is not read as one; a settle job names \
                 its settlement only once it has run"
            );
        };
        return Ok(Located {
            settlement_id,
            tenant,
            looked_in: "chain_jobs",
        });
    }
    let tenant = tenant_of_settlement_inner(db, argument).await?;
    Ok(Located {
        settlement_id: argument,
        tenant,
        looked_in: "chain_settlements",
    })
}

async fn tenant_of_settlement_inner(
    db: &crate::db::ChainDb,
    settlement_id: uuid::Uuid,
) -> Result<uuid::Uuid> {
    let tenants: Vec<uuid::Uuid> = sqlx::query_scalar(
        // THREE WAYS A JOB CAN NAME A SETTLEMENT, and ruling 38 added the third.
        // `revert` and `ingest` key their `domain_ref` on the settlement itself;
        // `mediate` on `settlement:verdict`; and `settle` on the ORDER, which is
        // why it recorded nothing here until `settlement_id` existed. A platform
        // settlement's only job is the settle job, so before this column the
        // platform path was the one path this lookup could not serve.
        // BOUND AS A UUID, cast to text where the comparison is textual.
        // `domain_ref` is text and `settlement_id` is a uuid, so one parameter
        // serves both only if it enters as the uuid — binding the string form
        // instead made `settlement_id = $1` a uuid-to-text comparison and the
        // query errored rather than returning nothing, which is at least the
        // loud failure of the two.
        "select distinct tenant_id from chain_jobs
          where settlement_id = $1
             or domain_ref = $1::text
             or domain_ref like $1::text || ':%'",
    )
    .bind(settlement_id)
    .fetch_all(db.untenanted_pool())
    .await
    .context("find the settlement's tenant through its jobs")?;
    match tenants.as_slice() {
        [one] => Ok(*one),
        [] => anyhow::bail!(
            "no chain job names settlement {settlement_id}, so its tenant cannot be \
             established — these commands act on a settlement that has been acted on"
        ),
        many => anyhow::bail!(
            "settlement {settlement_id} is named by jobs in {} different tenants; refusing \
             to pick one",
            many.len()
        ),
    }
}

/// THE CHAIN'S RECORD OF A SETTLEMENT'S STATUS, as we harvested it: the FINAL
/// BASE64 GROUP of the last `SettlementStatusUpdated` payload — its last one
/// to three bytes, by the alignment the whole encoding has, the SQL mirror of
/// `interpret::final_group` — and where it was; or `None` if the harvest holds
/// no status event for the reference yet. The group rather than the byte
/// (5(d), Sitting Five's register): the byte alone rendered a tail Studio
/// never shows, and the two renderings of one byte read as two facts.
#[cfg(feature = "harness")]
pub async fn recorded_status(
    db: &crate::db::ChainDb,
    settlement_ref: &[u8],
) -> Result<Option<(Vec<u8>, i64, i32)>> {
    let row: Option<(Vec<u8>, i64, i32)> = sqlx::query_as(
        "select substring(payload from ((octet_length(payload) - 1) / 3) * 3 + 1),
                block_number, event_index
           from chain_events
          where kind = 'ConfidentialAssets.SettlementStatusUpdated' and settlement_ref = $1
          order by block_number desc, event_index desc
          limit 1",
    )
    .bind(settlement_ref)
    .fetch_optional(db.untenanted_pool())
    .await
    .context("read the settlement's recorded status")?;
    Ok(row)
}

/// P26 — `mediator-reject <settlement> [--force]`: A HARNESS ACT THAT MEASURES
/// THE PALLET, NOT US.
///
/// # What it measures
///
/// Founder addition 2: a mediator reject attempted AFTER the settlement is
/// `Executed` is refused by the pallet. The product path can never reach that
/// measurement — `run_mediate_job` signs only against a persisted verdict, and
/// the platform never raises one for an executed settlement — so the harness
/// must bypass OUR preconditions to let the chain's own refusal be seen.
///
/// # What it does not do
///
/// No verdict is written, `link_verdict` is not called, and no evidence is
/// recorded: OUR RECORD IS UNCHANGED, and the pallet's answer is printed by
/// `burst::submit` in one of its two shapes (pool-refused, or included-and-
/// refused with `nonce accepted at`). Whether a refused reject consumes a nonce
/// is a live measurement, not a claim made here.
///
/// # Our guard, and why `--force` exists
///
/// Without `--force` this refuses BEFORE ANY DIAL when our record says the
/// settlement is executed — so an operator who runs it by habit meets our
/// refusal, not the chain's. `--force` is the statement "I know, and I want to
/// measure the pallet"; only then does the submit path run. A settlement our
/// record does not show as executed is refused either way: for a pending one
/// the product path (`platform-reject`, with a verdict) is the act, and this
/// harness is not a second door to it.
#[cfg(feature = "harness")]
pub async fn mediator_reject_inner(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    settlement_id: uuid::Uuid,
    force: bool,
) -> Result<()> {
    let located = locate_settlement(db, settlement_id).await?;
    let tenant = located.tenant;
    let settlement_id = located.settlement_id;

    let context: Option<(Option<Vec<u8>>, i16)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, seats.seat_index
                       from chain_settlements cs
                       join chain_asset_seats seats
                         on seats.tenant_id = cs.tenant_id
                        and seats.chain_asset_id = cs.chain_asset_id
                      where cs.id = $1 and seats.is_mediator
                      order by seats.seat_index
                      limit 1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement reference and our mediator seat")?;
                Ok(row)
            })
        })
        .await?;
    let Some((Some(reference), seat_index)) = context else {
        anyhow::bail!(
            "settlement {settlement_id} has no on-chain reference or no recorded mediator seat \
             of ours — there is nothing to reject against"
        );
    };

    // OUR GUARD: the harvest's last status byte for this reference.
    let status = recorded_status(db, &reference).await?;
    println!("── mediator-reject (HARNESS: this measures the PALLET, not us) ──");
    println!("settlement : {settlement_id}");
    match &status {
        Some((tail, block, index)) => println!(
            "record     : {} — settlement {settlement_id} at {block}:{index}",
            crate::interpret::status_line(tail)
        ),
        None => println!("record     : no status event harvested for this settlement"),
    }
    let executed = matches!(
        status.as_ref().and_then(|(tail, _, _)| tail.last()),
        Some(1..=3)
    );
    if !executed {
        anyhow::bail!(
            "REFUSING: settlement {settlement_id} is not Executed on our record — \
             mediator-reject measures the pallet's refusal of a reject AFTER execution; for a \
             pending settlement the act is platform-reject, the product path, with a verdict"
        );
    }
    if !force {
        anyhow::bail!(
            "REFUSING: settlement {settlement_id} is Executed on our record — a mediator reject \
             after execution is refused by the pallet; pass --force to measure that refusal. \
             This guard is OURS; what --force measures is the chain's."
        );
    }

    // THE SUBMIT PATH, bypassing the verdict gate deliberately (P26).
    let seat_index = u8::try_from(seat_index).context("a seat index does not fit a u8")?;
    let settlement_ref = crate::burst::settlement_ref_from(&reference)?;
    println!("force      : yes — our guard is bypassed; the pallet answers");
    let mut ctx = crate::burst::BurstContext::open(
        config,
        master,
        &crate::keys::DerivationLabel::platform_tier0(),
    )
    .await?;
    let leg_id: u8 = 0;
    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
    let leg = crate::burst::read_settlement_leg(&reads, settlement_ref, leg_id).await?;
    let leg_ref = polymesh_dart::LegRef::new(settlement_ref, leg_id);
    let proof = crate::burst::build_mediator_affirmation(
        &leg_ref,
        &leg,
        &ctx.subject_keys,
        seat_index,
        false,
    )?;
    match crate::burst::submit_mediator_affirmation(&mut ctx, proof).await {
        Ok(evidence) => {
            println!("  THE PALLET ACCEPTED IT — {}", evidence.final_at());
            println!("  subscan    : {}", evidence.subscan());
            println!("  (founder addition 2 expected a refusal; this is the measurement)");
        }
        Err(e) => {
            println!("  THE PALLET'S ANSWER (see the two shapes above): {e:#}");
        }
    }
    println!("record     : unchanged — no verdict, no link, no evidence written");
    Ok(())
}

/// `chain-gateway mediator-reject <settlement> [--force]` — see `mediator_reject_inner`.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn mediator_reject(settlement: &str, force: bool) -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let settlement_id: uuid::Uuid = settlement
        .parse()
        .with_context(|| format!("{settlement:?} is not a uuid"))?;
    let db = crate::db::ChainDb::from_config(&config).await?;
    mediator_reject_inner(&db, &config, &master, settlement_id, force).await
}

/// `chain-gateway stranger-register <tag> <on-chain-asset-id>` — THE STRANGER
/// REGISTERS ITS OWN ACCOUNT FOR THE ASSET, with its own signer and its own
/// nonce (ruling 32a). The act `stranger-raise`'s refusal branch has named since
/// PR 8 without a command behind it.
///
/// Idempotent by asking the chain (C30): `register_accounts` already asks; the
/// asset registration asks `AccountAssetRegistrations` through the same probe
/// the fifth act uses (ruling 50), so a second run submits nothing.
#[cfg(feature = "harness")]
#[tokio::main]
pub async fn stranger_register(tag: &str, on_chain_asset: &str) -> Result<()> {
    use crate::keys::DerivationLabel;
    use crate::prover_state::{AccountAssetRegistry as _, Registration};

    let config = Config::from_env()?;
    let stranger = load_stranger(tag)?;
    let asset: u32 = on_chain_asset
        .parse()
        .with_context(|| format!("{on_chain_asset:?} is not an on-chain asset id"))?;
    let sender_label = DerivationLabel::issuer(tag);

    println!("── stranger-register (HARNESS) ──────────────────");
    println!("tag        : {tag}");
    println!("asset      : on-chain {asset}");

    let mut ctx = crate::burst::BurstContext::open(&config, &stranger, &sender_label).await?;
    match crate::burst::register_accounts(&mut ctx).await? {
        Some(e) => println!("  account    : registered — {}", e.final_at()),
        None => println!("  account    : already registered"),
    }

    let key = ctx.subject_keys.public_key_bytes()?.0;
    let registry = crate::prover_state::ChainRegistry::new(&config.node_ws);
    match registry.probe(&key, asset).await? {
        Registration::Registered => {
            println!("  asset      : already registered for asset {asset} — nothing submitted");
        }
        Registration::Unreadable(why) => {
            anyhow::bail!(
                "could not ask whether the stranger is registered for asset {asset}: {why}"
            )
        }
        Registration::NotRegistered => {
            let (_, evidence) = crate::burst::register_account_assets(&mut ctx, asset).await?;
            match evidence {
                Some(e) => {
                    println!(
                        "  asset      : registered for asset {asset} — {}",
                        e.final_at()
                    );
                    println!("  subscan    : {}", e.subscan());
                }
                None => println!("  asset      : registered for asset {asset}"),
            }
        }
    }
    println!("\nThen retry the raise:\n    chain-gateway stranger-raise {tag} {asset} <tokens>");
    Ok(())
}

/// H2 — A TEST-HARNESS ACT: build and submit OUR leg's sender affirmation.
///
/// # Why this is a hand act as well as a runner
///
/// The drain has affirmed senders since PR 9: the interpreter raises the job
/// `<settlement>:sender` when `SettlementCreated` is ours to act on (ruling
/// 42(a)), `affirm` is a DRAINABLE kind, and `run_affirm_job`'s
/// `AffirmSide::Sender` arm builds and submits the same proof this command
/// does. This command survives because Part 4 of the gate runbook needs the
/// sender's balance to move with `serve` OFF — R1 = R0 − leg amount is the
/// measurement A1 discharges on — and a runbook step is a one-line act a
/// person performs, not a worker to start and stop. It is named a harness act
/// here, in its doc, and in its output.
///
/// Plan Q1 (SPEC-0004-pr9-plan.md) intended this to become a THIN driver that
/// enqueues the job and drains it, so the code under the runbook's act is
/// production's. It is not that yet: the proof below is built by hand, so this
/// body and the runner's Sender arm are two copies of one act.
///
/// `serve` must be OFF while this runs, exactly as for `drain-once`: a worker
/// holding the same asset would race this command's replica and cache.
///
/// # Ruling 23's discipline, verbatim
///
/// The proof advances the account into `pending_state` and `current_state` does
/// NOT move. `commit_after_inclusion` is called only after the chain confirms a
/// block, so a proof built and lost leaves the cache BEHIND the chain — the one
/// direction that heals, because a replay can catch up while nothing can undo a
/// cache that ran ahead.
///
/// # It asserts nothing about the balance
///
/// The debit is the GATE's reading, not this command's claim. It submits and
/// reports; `sender-state` is what measures, and a founder reads R1 there. A
/// command that asserted its own effect would be marking its own homework.
#[tokio::main]
pub async fn sender_affirm(settlement_uuid: &str) -> Result<()> {
    crate::warm_dart_parameters();
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let settlement_id: uuid::Uuid = settlement_uuid
        .parse()
        .with_context(|| format!("{settlement_uuid:?} is not a uuid"))?;

    let db = crate::db::ChainDb::from_config(&config).await?;

    let tenant = tenant_of_settlement(&db, settlement_id).await?;

    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement")?;
                Ok(row)
            })
        })
        .await?;
    let Some((settlement_ref, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };
    let Some(reference) = settlement_ref else {
        anyhow::bail!(
            "settlement {settlement_id} has no on-chain reference yet — its create_settlement \
             has not confirmed, so there is no leg to affirm"
        );
    };
    let Some(on_chain) = on_chain else {
        anyhow::bail!("the settlement's asset has no on-chain id — its burst never completed");
    };
    let on_chain = crate::widths::asset_id(on_chain)?;
    let settlement_ref = crate::burst::settlement_ref_from(&reference)?;

    println!("── sender affirmation (TEST-HARNESS ACT) ────────");
    println!("settlement : {settlement_id}");
    println!("domain     : {domain_state}");
    println!("reference  : 0x{}", hex::encode(&reference));
    println!("asset      : on-chain {on_chain}");

    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select leg_id, sender_account_key, amount from chain_settlement_legs
                      where settlement_id = $1 order by leg_id",
                )
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;
    anyhow::ensure!(
        !legs.is_empty(),
        "settlement {settlement_id} carries no leg — there is nothing to affirm"
    );

    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    // For `state_for`'s registration check (ruling 50b). A SENDER is registered
    // by the burst, so this is only ever consulted on the halt path — and there
    // it turns a false accusation of the watcher into a named precondition.
    let registry = crate::prover_state::ChainRegistry::new(&config.node_ws);
    let mut affirmed = 0usize;

    for (leg_id, sender_key, amount) in legs {
        let leg_id_u8 = u8::try_from(leg_id).context("a leg id does not fit a u8")?;
        let tokens = crate::widths::tokens(amount)?;
        println!("\nleg {leg_id}");
        println!("  amount     : {amount}");

        let label = match sender_of(&db, tenant, sender_key).await? {
            LegSender::Ours(label) => label,
            LegSender::Unbuilt(table) => {
                println!(
                    "  skipped    : sent by a key we custody in {table}, for which no sender \
                     path exists. NOT foreign — the act simply is not built for that kind."
                );
                continue;
            }
            LegSender::Foreign => {
                println!(
                    "  skipped    : sent by a key we do not hold. A stranger affirms their own \
                     leg; we cannot and must not."
                );
                continue;
            }
        };

        let mut ctx = crate::burst::BurstContext::open(&config, &master, &label).await?;
        // FRESH PER PROOF (F-A) — the proof binds to the tree as it stands now.
        let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
        let tree = build_account_replica(&reads).await?;
        let spent = crate::prover_state::ChainNullifiers(&ctx.api);
        let mut resolved = crate::prover_state::resolve_for_proof(
            &db,
            &master,
            &ctx.subject_keys,
            &seat.inner().enc,
            &catalogue,
            &ctx.did,
            tenant,
            chain_asset_id,
            on_chain,
            &tree,
            &spent,
            &registry,
            // An issuer sender opens with the mint (ruling 28).
            true,
        )
        .await?;
        println!("  state      : resolved from {:?}", resolved.source);

        let leg = crate::burst::read_settlement_leg(&reads, settlement_ref, leg_id_u8).await?;
        let leg_ref = polymesh_dart::LegRef::new(settlement_ref, leg_id_u8);
        let proof = crate::burst::build_sender_affirmation(
            &ctx.subject_keys,
            &leg_ref,
            tokens,
            &leg,
            &mut resolved.state,
            &tree,
        )?;
        let evidence = crate::burst::submit_sender_affirmation(&mut ctx, proof).await?;

        println!("  extrinsic  : 0x{}", hex::encode(&evidence.extrinsic_hash));
        println!(
            "  block      : {} ({})",
            evidence.block_number, evidence.block_hash
        );
        println!("  subscan    : {}", evidence.subscan());
        println!("  events     : {}", evidence.events.len());
        for e in &evidence.events {
            println!("    {e}");
        }

        // THE CACHE, AND ONLY NOW — ruling 23. Written before, a lost
        // acknowledgement leaves it AHEAD of the chain, which nothing heals.
        crate::prover_state::commit_after_inclusion(
            &db,
            &master,
            &ctx.subject_keys,
            tenant,
            chain_asset_id,
            &mut resolved.state,
            evidence.block_number,
        )
        .await?;
        crate::reconcile::record_settlement_evidence(&db, tenant, settlement_id, &evidence).await?;
        println!(
            "  cache      : committed at block {}",
            evidence.block_number
        );
        affirmed += 1;
    }

    anyhow::ensure!(
        affirmed > 0,
        "no leg of settlement {settlement_id} is sent by a key we hold — there was nothing \
         for this act to affirm"
    );
    println!(
        "\n✓ {affirmed} leg(s) affirmed. Read the debit with:\n    chain-gateway sender-state {settlement_id}"
    );
    Ok(())
}

/// THE SENDER'S STATE FOR ONE SETTLEMENT — C41's reader, A1's instrument.
///
/// # It reads and does nothing else
///
/// No signature, no submission, no database write, no cache write. `state_for`
/// is deliberately NOT used: it writes the cache on a miss, and a measurement
/// instrument that mutates what it measures is not one. This composes
/// `read_cached` with `is_current` instead — the first reads, the second only
/// asks the tree and the nullifier set.
///
/// # What the chain actually keeps, in the crate's words
///
/// There is NO "encumbered" field. `AccountState` carries `balance: Balance`
/// and `counter: PendingTxnCounter`, and the send debits the balance outright:
///
/// ```text
/// get_state_for_send(amount):            balance -= amount;  counter += 1
/// get_state_for_reversing_send(amount):  balance += amount;  counter -= 1
/// ```
///
/// The second is the exact inverse of the first, and that inversion IS the
/// measurement. The encumbered AMOUNT is not in the account state at all — it
/// lives in the settlement's leg — so this prints the leg amount beside the two
/// figures, and one invocation carries every fact the reconciliation needs.
///
/// # The four readings this serves
///
/// R0 before the sender affirms · R1 after it (balance down by exactly the leg
/// amount, counter up one) · R2 after the rejection, which MUST EQUAL R1
/// because `MediatorAffirmationProof` takes no `AccountAssetState` and so
/// touches no account · R3 after the revert, which MUST EQUAL R0 in both
/// figures. R2 = R1 is a measurement, not a gap: it proves the rejection alone
/// releases nothing.
///
/// # Three senders, and none of them printed as a number it does not know
///
/// A leg's sender is ours, custodied-but-unbuilt, or foreign. Only the first
/// has a balance we can decrypt. The other two are SAID, never rendered as
/// zero — a reader prints what it cannot know as unknown.
///
/// # Staleness is reported, never silently served
///
/// `is_current` asks whether the cached state is still the chain's: leaf
/// present AND nullifier absent. When it is not, this says so and names the
/// remedy rather than printing a number that was true yesterday.
#[tokio::main]
pub async fn sender_state(settlement_uuid: &str) -> Result<()> {
    crate::warm_dart_parameters();
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let argument: uuid::Uuid = settlement_uuid
        .parse()
        .with_context(|| format!("{settlement_uuid:?} is not a uuid"))?;

    let db = crate::db::ChainDb::from_config(&config).await?;

    // A SETTLEMENT ID OR A JOB ID — P35 — and the line says which table answered.
    let located = locate_settlement(&db, argument).await?;
    println!("{}", located.line(argument));
    let settlement_id = located.settlement_id;
    let tenant = located.tenant;

    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement")?;
                Ok(row)
            })
        })
        .await?;
    let Some((settlement_ref, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };
    let Some(on_chain) = on_chain else {
        anyhow::bail!("the settlement's asset has no on-chain id — its burst never completed");
    };
    let on_chain = crate::widths::asset_id(on_chain)?;

    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select leg_id, sender_account_key, amount from chain_settlement_legs
                      where settlement_id = $1 order by leg_id",
                )
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;

    // THE SEAT AND THE CATALOGUE — needed only to derive a history when the
    // cache is Absent (ruling 39), and read here so the loop stays a loop.
    // Both are reads; neither writes.
    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };

    println!("\n── the sender's state ───────────────────────────");
    println!("settlement : {settlement_id}");
    println!("domain     : {domain_state}");
    println!(
        "reference  : {}",
        settlement_ref
            .as_ref()
            .map(|r| format!("0x{}", hex::encode(r)))
            .unwrap_or_else(|| "not yet recorded".into())
    );
    println!("asset      : on-chain {on_chain}");
    if legs.is_empty() {
        println!("\nlegs       : none recorded — there is no sender to read");
        return Ok(());
    }

    for (leg_id, sender_key, amount) in legs {
        println!("\nleg {leg_id}");
        println!("  leg amount : {amount}");
        println!("  sender key : 0x{}", hex::encode(&sender_key));

        let label = match sender_of(&db, tenant, sender_key).await? {
            LegSender::Ours(label) => label,
            // SAID, NOT ZEROED. We custody this key and have no reader for its
            // account kind; printing 0 would be a number where there is none.
            LegSender::Unbuilt(table) => {
                println!(
                    "  balance    : UNKNOWN — sent by a key we custody in {table}, for which \
                     no state reader exists. Not foreign, and not zero."
                );
                continue;
            }
            LegSender::Foreign => {
                println!(
                    "  balance    : UNKNOWN — sent by a key we do not hold. A stranger's \
                     balance is not ours to decrypt (C8), and no figure can be reported."
                );
                continue;
            }
        };

        let ctx = crate::burst::BurstContext::open(&config, &master, &label).await?;
        let (account_key, _) = ctx.subject_keys.public_key_bytes()?;
        let cached =
            crate::prover_state::read_cached(&db, &master, tenant, chain_asset_id, &account_key)
                .await?;
        // STALENESS IS REPORTED, NEVER SILENTLY SERVED. `is_current` is the
        // leaf-and-nullifier pair: present in the tree AND unspent.
        let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
        let tree = build_account_replica(&reads).await?;
        let spent = crate::prover_state::ChainNullifiers(&ctx.api);

        // ABSENT IS NOT UNKNOWABLE — ruling 39.
        //
        // The cache is written only by `commit_after_inclusion`, so before an
        // account's FIRST affirmation there is no row and this printed "balance:
        // UNKNOWN … this reader does not build one, deliberately". The
        // deliberateness was right about the CACHE and wrong about the ANSWER: a
        // baseline that cannot be taken is exactly the reading C41's arc needs
        // first, and R0 was unreachable.
        //
        // The mechanism was already here. `resolve_for_proof` answers the same
        // question by replaying the recorded operations, and the gate watched it
        // do so — "resolved from Replay(Absent)". This takes that half and stops
        // before the half that persists: `operations_for` reads, `replay` folds
        // IN MEMORY, and `state_for` — the one that writes — is never called.
        //
        // Unsealable and Diverged keep their wording. A blob that will not open
        // and a state the chain has moved past are findings about the cache; an
        // absent row is merely a history nobody has folded yet.
        let (derived, provenance) = match &cached {
            Ok(c) => {
                // P48 — the cached arm says so, as the derived arm always has.
                println!(
                    "  {}",
                    crate::prover_state::cached_provenance_line(c.observed_block)
                );
                (c.state.clone(), "cached")
            }
            Err(crate::prover_state::CacheMiss::Absent) => {
                let ops = crate::prover_state::operations_for(
                    &db,
                    &ctx.subject_keys,
                    &seat.inner().enc,
                    &catalogue,
                    tenant,
                    chain_asset_id,
                    // ALWAYS AN ISSUER HERE. `sender_of` returns `Ours` only
                    // for a key in `chain_issuer_accounts`; an investor's key
                    // comes back `Unbuilt` and never reaches this branch. So the
                    // opening is the mint (ruling 28), exactly as
                    // `sender-affirm` passes it.
                    true,
                )
                .await?;
                let state = crate::prover_state::replay(
                    &ctx.subject_keys,
                    &ctx.did,
                    on_chain,
                    &tree,
                    &ops,
                )?;
                println!(
                    "  provenance : derived by replay — not cached ({} recorded operation(s))",
                    ops.len()
                );
                (state, "replayed")
            }
            Err(miss) => {
                println!(
                    "  balance    : UNKNOWN — {} ({miss:?}). This reader does not rebuild a \
                     cache it cannot trust: a blob that will not open, or a state the chain \
                     has moved past, is a finding about the cache rather than a history \
                     waiting to be folded. Run a job that resolves it, then read again.",
                    miss.as_str()
                );
                continue;
            }
        };
        let _ = provenance;

        let current = crate::prover_state::is_current(&tree, &spent, &derived).await?;

        let state = &derived.current_state;
        println!("  balance    : {}", state.balance);
        // REWORDED — ruling 39. "pending transactions outstanding" sat directly
        // above "pending: none", which read as a contradiction. `counter` counts
        // SENDS the account has made that nobody has claimed or reverted;
        // `pending_state` is a provisional successor awaiting inclusion. Two
        // different things that both wanted the word "pending".
        println!(
            "  counter    : {}  (outstanding sends not yet claimed or reverted)",
            state.counter
        );
        println!(
            "  pending    : {}",
            match &derived.pending_state {
                Some(p) => format!(
                    "provisional state present — balance {}, counter {}",
                    p.balance, p.counter
                ),
                None => "none — the committed state is the whole story".into(),
            }
        );
        if current {
            println!("  freshness  : CURRENT — this state is the chain's, checked just now");
        } else {
            println!(
                "  freshness  : STALE — the chain has moved past this cached state. The \
                 figures above are NOT current; run `chain-gateway watch-once` and \
                 `chain-gateway drain-once` until the queue is empty, then read again."
            );
        }
    }

    Ok(())
}

/// THE VANTAGE TABLE, READ — `vantage-read <settlement-id | job-id>` (C53,
/// A2's discharge; PR 10, item 1). Read-only; dials the node; writes nothing.
///
/// A settlement of ours, read at the finalized head — one `chain_getFinalizedHead`,
/// every storage read at that hash: `SettlementState` for the state word,
/// `SettlementLegs` for each leg's ciphertext; where the storage is cleared
/// (Finalized prunes the legs and their statuses), the harvested
/// `SettlementCreated` still carries the creation's ciphertext and the harvest's
/// last status byte carries the state. Then four attempts per leg: the sender's
/// account keys, the receiver's, the platform seat, and a key we do not hold.
/// The keys are resolved from the settlement's OWN rows — the leg's party keys
/// looked up in the custody tables, the label built from the row's id by the
/// constructors, never a stored string, never a scan (`custody_label_of`).
/// One line per key, in words; a read that fails is `unreadable — <which read>`
/// on its line and the other lines still print.
#[tokio::main]
pub async fn vantage_read(settlement_uuid: &str) -> Result<()> {
    use crate::keys::MasterKeySource as _;
    use crate::reads::ChainReads as _;
    use crate::vantage::{self, Answer, Source};
    crate::warm_dart_parameters();
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let argument: uuid::Uuid = settlement_uuid
        .parse()
        .with_context(|| format!("{settlement_uuid:?} is not a uuid"))?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("── vantage-read ─────────────────────────────────");
    let located = locate_settlement(&db, argument).await?;
    println!("{}", located.line(argument));
    let settlement_id = located.settlement_id;
    let tenant = located.tenant;

    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, String, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.code, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement")?;
                Ok(row)
            })
        })
        .await?;
    let Some((reference, code, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };
    let Some(reference) = reference else {
        anyhow::bail!(
            "settlement {settlement_id} has no settlement_ref yet — nothing on chain to read"
        );
    };
    let reference_arr: [u8; 32] = reference
        .as_slice()
        .try_into()
        .context("the settlement_ref is not 32 bytes")?;
    println!(
        "settlement : {settlement_id} · ref 0x{} · asset {} ({code}) · ours: {domain_state}",
        hex::encode(&reference),
        on_chain
            .map(|n| n.to_string())
            .unwrap_or_else(|| "?".into())
    );

    let legs: Vec<(i16, Vec<u8>, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select leg_id, sender_account_key, receiver_account_key, amount
                       from chain_settlement_legs
                      where settlement_id = $1
                      order by leg_id",
                )
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;

    // THE SEAT AND THE CATALOGUE — reads, no writes.
    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    let seat = master.confidential(&crate::keys::DerivationLabel::platform_tier0())?;
    let seat_key = format!(
        "platform tier-0, index {}",
        catalogue
            .key_indices
            .iter()
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",")
    );

    // THE FINALIZED HEAD, ONCE; every read at it.
    let api = Api::new(&config.node_ws)
        .await
        .with_context(|| format!("connect to {}", config.node_ws))?;
    let reads = crate::reads::LiveReads::at_finalized(&api).await?;
    let (head_number, head_hash) = reads.at();
    println!(
        "head       : finalized #{head_number} 0x{}",
        hex::encode(head_hash.0)
    );

    // THE STATE: the chain's, or the harvest's when the storage is cleared.
    let state = match reads.settlement_state(&reference_arr).await {
        Ok(Some(bytes)) => vantage::state_word(bytes.first().copied()),
        Ok(None) => {
            let reference_q = reference.clone();
            let last: Option<(Vec<u8>, i64, i32)> = db
                .untenanted_transaction(move |tx| {
                    Box::pin(async move {
                        let row = sqlx::query_as(
                            "select payload, block_number, event_index from chain_events
                              where kind = 'ConfidentialAssets.SettlementStatusUpdated'
                                and settlement_ref = $1
                              order by block_number desc, event_index desc
                              limit 1",
                        )
                        .bind(&reference_q)
                        .fetch_optional(&mut **tx)
                        .await
                        .context("read the harvest's last status")?;
                        Ok(row)
                    })
                })
                .await?;
            match last {
                Some((payload, block, index)) => format!(
                    "{} (from the harvest at {block}:{index} — the storage is cleared)",
                    vantage::state_word(payload.last().copied())
                ),
                None => vantage::state_word(None),
            }
        }
        Err(e) => format!("unreadable — SettlementState ({e:#})"),
    };
    println!("state      : {state}");

    // THE CREATION'S CIPHERTEXT, for when the storage is cleared.
    let reference_q = reference.clone();
    let created: Option<(Vec<u8>, i64, i32)> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select payload, block_number, event_index from chain_events
                      where kind = 'ConfidentialAssets.SettlementCreated'
                        and settlement_ref = $1
                      order by block_number, event_index
                      limit 1",
                )
                .bind(&reference_q)
                .fetch_optional(&mut **tx)
                .await
                .context("read the harvested SettlementCreated")?;
                Ok(row)
            })
        })
        .await?;
    let harvested_legs: Option<(Vec<Vec<u8>>, i64, i32)> = match &created {
        Some((payload, block, index)) => Some((crate::watcher::legs_of(payload)?, *block, *index)),
        None => None,
    };

    let leg_count = legs.len().max(
        harvested_legs
            .as_ref()
            .map(|(l, _, _)| l.len())
            .unwrap_or(0),
    );
    if leg_count == 0 {
        println!("legs       : none recorded and none harvested — nothing to read yet");
        return Ok(());
    }

    for leg_index in 0..leg_count {
        let id = u8::try_from(leg_index).context("a leg index does not fit a u8")?;
        let row = legs.iter().find(|(l, _, _, _)| *l == i16::from(id));
        match row {
            Some((_, _, _, amount)) => println!("leg {id}      : amount {amount} (recorded)"),
            None => println!("leg {id}      : no row recorded — the ingest has not written it"),
        }

        // THE CIPHERTEXT: storage at the head, else the harvested creation.
        let (source, ciphertext): (String, std::result::Result<Vec<u8>, Answer>) =
            match reads.settlement_leg(&reference_arr, id).await {
                Ok(Some(bytes)) => (
                    vantage::source_words(&Source::Storage { block: head_number }),
                    Ok(bytes),
                ),
                Ok(None) => match &harvested_legs {
                    Some((hl, block, index)) if leg_index < hl.len() => (
                        vantage::source_words(&Source::Harvest {
                            block: *block,
                            index: *index,
                        }),
                        Ok(hl[leg_index].clone()),
                    ),
                    _ => {
                        let (words, answer) = vantage::unreadable(
                            "SettlementLegs cleared and no harvested SettlementCreated",
                        );
                        (words, Err(answer))
                    }
                },
                Err(e) => {
                    let (words, answer) =
                        vantage::unreadable(&format!("SettlementLegs leg {id} ({e:#})"));
                    (words, Err(answer))
                }
            };
        let leg: std::result::Result<polymesh_dart::LegEncrypted, Answer> = match ciphertext {
            Ok(bytes) => match <polymesh_dart::LegEncrypted as Decode>::decode(&mut &bytes[..]) {
                Ok(l) => Ok(l),
                Err(e) => Err(Answer::Unreadable(format!("leg {id} did not decode: {e}"))),
            },
            Err(a) => Err(a),
        };
        // A LEG OF THE PREVIOUS FORMAT is read through by each vantage, and its
        // lines say so (chain chore 7).
        let source = match &leg {
            Ok(l) => vantage::with_previous_format(source, l),
            Err(_) => source,
        };

        // THE FOUR KEYS.
        let mut lines = Vec::new();
        for (who, role, key) in [
            (
                "sender",
                polymesh_dart::LegRole::sender(),
                row.map(|r| r.1.clone()),
            ),
            (
                "receiver",
                polymesh_dart::LegRole::receiver(),
                row.map(|r| r.2.clone()),
            ),
        ] {
            let label = match key {
                Some(k) => custody_label_of(&db, tenant, k).await?,
                None => None,
            };
            let (key_words, answer) = match (&leg, label) {
                (Err(a), _) => ("no ciphertext".to_string(), a.clone()),
                (Ok(_), None) => ("not a key we hold".to_string(), Answer::NotHeld),
                (Ok(l), Some(label)) => {
                    let keys = master.confidential(&label)?;
                    (
                        label.as_str().replacen('/', " ", 1),
                        vantage::open_as_party(l, role, &keys, vantage::TRIAL_LIMIT),
                    )
                }
            };
            lines.push(vantage::vantage_line(
                who, &key_words, &state, &source, &answer,
            ));
        }
        let seat_answer = match &leg {
            Ok(l) => vantage::open_as_seat(l, &seat, &catalogue, vantage::TRIAL_LIMIT),
            Err(a) => a.clone(),
        };
        lines.push(vantage::vantage_line(
            "seat",
            &seat_key,
            &state,
            &source,
            &seat_answer,
        ));
        let control_answer = match &leg {
            Ok(l) => vantage::open_as_control(l, &catalogue, vantage::TRIAL_LIMIT),
            Err(a) => a.clone(),
        };
        lines.push(vantage::vantage_line(
            "control",
            "a key we do not hold",
            &state,
            &source,
            &control_answer,
        ));
        for line in lines {
            println!("  {line}");
        }
    }
    Ok(())
}

/// Looks one leg's sender up across every table that holds custody keys.
async fn sender_of(
    db: &crate::db::ChainDb,
    tenant: uuid::Uuid,
    sender_key: Vec<u8>,
) -> Result<LegSender> {
    let issuer_key = sender_key.clone();
    let issuer: Option<uuid::Uuid> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select legal_entity_id from chain_issuer_accounts
                      where account_public_key = $1",
                )
                .bind(&issuer_key)
                .fetch_optional(&mut **tx)
                .await
                .context("look the sender up among issuer accounts")?;
                Ok(v)
            })
        })
        .await?;
    if let Some(entity) = issuer {
        // THE ENTITY, NOT A STORED LABEL STRING. `DerivationLabel::parse` is
        // `key-of`'s argument door and canonicalises through these same
        // constructors; a stored string never becomes a key here. The
        // constructors are the invariant, so a label always has the shape its
        // kind promises.
        return Ok(LegSender::Ours(crate::keys::DerivationLabel::issuer(
            &entity.to_string(),
        )));
    }

    // AND THE OTHER CUSTODY TABLE. Unreachable today — no flow makes an investor
    // a sender — but "unreachable" is not "absent", and the day one does, a
    // one-table probe would report Done while our own investor's balance stayed
    // locked.
    let investor: Option<uuid::Uuid> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select participation_id from chain_investor_accounts
                      where account_public_key = $1",
                )
                .bind(&sender_key)
                .fetch_optional(&mut **tx)
                .await
                .context("look the sender up among investor accounts")?;
                Ok(v)
            })
        })
        .await?;
    if investor.is_some() {
        return Ok(LegSender::Unbuilt("chain_investor_accounts"));
    }

    Ok(LegSender::Foreign)
}

/// THE CHAIN'S WORD FOR A LEG WHOSE FINAL ACT HAS ALREADY LANDED — F5 (PR 10, item 5).
///
/// Printed by the claim and the counter update when they converge instead of
/// submitting. A result lost after inclusion (#115 — `FinalityTimeout`,
/// `Dropped`) failed the job; the retry rebuilt the proof and resubmitted it,
/// and the pallet refused the second final act with `AlreadyFinalized`
/// (`set_party_status`, `pallets/confidential-assets/src/settlement.rs`): a
/// party whose status is `Finalized` may not finalize again. The retry was
/// failing a job whose work was done. Now the runner asks first, at the
/// finalized head, and this is the word it prints when the answer is yes.
pub const LEG_FINALIZED: &str = "LEG_FINALIZED";

/// What the chain said when asked whether a party's final act has landed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ChainSays {
    /// Not final. Build the proof and submit it.
    Proceed,
    /// The party's leg is final on chain — the act landed. Converge; submit nothing.
    AlreadyFinal,
}

/// Asks the chain, at the finalized head `reads` fixes, whether `party`'s final
/// act on leg `leg_id` of `reference` has landed.
///
/// Two reads, because the pallet keeps two records and prunes one. While another
/// party's final act is still owed, the party's own `LegAffirmationStatus` is
/// `Finalized`. When the LAST party finalizes, `finalize()` removes every leg
/// and every affirmation status and sets `SettlementState` to `Finalized` — so
/// a counter update retried after a lost result finds no status at all, and
/// only the settlement's state says why. The state is read first: it is the
/// answer that survives the pruning, and when it says final nothing else is read.
///
/// A read that fails is an ERROR, never `Proceed`. A blind resubmit is the thing
/// this exists to end, and "could not ask" is not "not final".
pub async fn party_already_final(
    reads: &impl crate::reads::ChainReads,
    reference: &[u8; 32],
    leg_id: u8,
    party: crate::reads::LegParty,
) -> Result<ChainSays> {
    use crate::reads::{affirmation, settlement};
    let state = reads.settlement_state(reference).await?;
    if state.as_deref().and_then(|b| b.first().copied()) == Some(settlement::FINALIZED) {
        return Ok(ChainSays::AlreadyFinal);
    }
    let status = reads
        .leg_affirmation_status(reference, leg_id, party)
        .await?;
    if status == Some(affirmation::FINALIZED) {
        return Ok(ChainSays::AlreadyFinal);
    }
    Ok(ChainSays::Proceed)
}

/// What the pre-act probe of `sender-withdraw` concluded (PR 11, item 6; R2).
#[derive(Debug, PartialEq, Eq)]
pub enum Withdrawable {
    /// Pending on chain, the sender's leg affirmed: the revert may be built.
    Proceed,
    /// The settlement is not Pending on chain — its first status byte, or
    /// `None` when the chain holds no settlement under the reference.
    NotPending(Option<u8>),
    /// The sender's leg is not `Affirmed` — its status byte, or `None`.
    SenderNotAffirmed(Option<u8>),
}

/// THE PRE-ACT PROBE OF THE WITHDRAWAL — `party_already_final`'s shape (R2):
/// a pure read over `ChainReads`, the settlement's state first, then the
/// sender's leg status; a typed answer, and "could not ask" an ERROR, never
/// `Proceed`. `CHAIN_FAIL_LOOKUP=settlement_state` (item 11) is honoured
/// here, AFTER the connect that produced `reads`: the lookup answers in the
/// override's own words, so a sitting can produce "could not ask" by hand.
pub async fn withdrawable(
    reads: &impl crate::reads::ChainReads,
    fail_settlement_state: bool,
    reference: &[u8; 32],
    leg_id: u8,
) -> Result<Withdrawable> {
    use crate::reads::{affirmation, settlement, LegParty};
    if fail_settlement_state {
        anyhow::bail!(overridden_lookup("SettlementState"));
    }
    let state = reads.settlement_state(reference).await?;
    let first = state.as_deref().and_then(|b| b.first().copied());
    if first != Some(settlement::PENDING) {
        return Ok(Withdrawable::NotPending(first));
    }
    let status = reads
        .leg_affirmation_status(reference, leg_id, LegParty::Sender)
        .await?;
    if status != Some(affirmation::AFFIRMED) {
        return Ok(Withdrawable::SenderNotAffirmed(status));
    }
    Ok(Withdrawable::Proceed)
}

/// `chain-gateway sender-withdraw <settlement>` — THE SENDER'S REVERT OF A
/// PENDING SETTLEMENT, BY HAND, ONE PROOF BUILDER (PR 11, item 6; R2).
///
/// Asset 36's settlement was in flight when Sitting Five's database was
/// lost: created, the sender (our issuer) affirmed 400 of 1000, the receiver
/// never affirmed. The pallet allows the sender's revert while Pending, and
/// that one act rejects and — with no other final act owed — finalizes in
/// the same call: the 400 released, `SenderAffirmationReverted` and the
/// status `03` emitted, one nonce, no mediator, no receiver. The revert
/// runner cannot do it (it defers a settlement that is not `rejected`,
/// rightly, for the refusal arc), so this is the hand command, in the
/// runner's own shape with the runner's own builder: `burst::build_sender_revert`
/// and `burst::submit_sender_revert` are the ONE builder and the ONE
/// submitter; nothing is duplicated but the door.
///
/// THE DOOR: `withdrawable` — the chain must read Pending at the finalized
/// head and the sender's leg Affirmed, or this refuses in words; the leg's
/// sender must be a key we custody as an issuer (`sender_of`, rule 26), or
/// this refuses. The prover state is resolved by replay (`resolve_for_proof`,
/// `is_issuer`: the mint's opening from the planted record — `chain_assets`
/// gated by its `mint_asset` evidence — then the harvested affirmation →
/// (600, 1) for asset 36) and verified against the chain's leaves and
/// nullifiers before the proof is built. The evidence row lands at finality;
/// the cache commits after it. Then the live watcher harvests the two
/// events and the interpreter's `03` arm folds the ending as `reverted`
/// (its residual case) — measured at the sitting, since no revert of a
/// Pending settlement is in the tree's record yet.
#[tokio::main]
pub async fn sender_withdraw(settlement: &str) -> Result<()> {
    crate::warm_dart_parameters();
    use crate::keys::{DerivationLabel, MasterKeySource as _};
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let argument: uuid::Uuid = settlement
        .parse()
        .with_context(|| format!("{settlement:?} is not a uuid"))?;
    let db = crate::db::ChainDb::from_config(&config).await?;

    println!("\n── sender-withdraw ───────────────────────────────");
    let located = locate_settlement(&db, argument).await?;
    println!("{}", located.line(argument));
    let settlement_id = located.settlement_id;
    let tenant = located.tenant;

    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement to withdraw from")?;
                Ok(row)
            })
        })
        .await?;
    let Some((reference, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };
    // NULL UNTIL `SettlementCreated` — the column is nullable, and a settlement
    // whose create_settlement never confirmed is refused in the command's
    // words, as `sender_affirm` refuses it, not in sqlx's.
    let Some(reference) = reference else {
        anyhow::bail!(
            "settlement {settlement_id} has no on-chain reference yet — its create_settlement \
             has not confirmed, so there is no affirmation to withdraw"
        );
    };
    let on_chain = on_chain
        .context("the settlement's asset has no on-chain id — its burst never completed")
        .and_then(crate::widths::asset_id)?;
    let settlement_ref = crate::burst::settlement_ref_from(&reference)?;
    println!("reference : 0x{}", hex::encode(reference));
    println!("asset     : on-chain {on_chain} · domain_state {domain_state}");

    // THE SENDER'S LEG — the one leg a platform-raised settlement carries;
    // more than one is refused, as the settle path refuses it (Q5).
    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(
                    "select leg_id, sender_account_key, amount from chain_settlement_legs
                      where settlement_id = $1 and sender_key_kind = 'account'
                      order by leg_id",
                )
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;
    anyhow::ensure!(
        legs.len() == 1,
        "settlement {settlement_id} carries {} leg(s) with an account sender; the withdrawal \
         is one leg's (Q5)",
        legs.len()
    );
    let (leg_id, party_key, amount) = legs.into_iter().next().expect("one leg");
    let leg_id_u8 = u8::try_from(leg_id).context("a leg id does not fit a u8")?;
    let amount = crate::widths::tokens(amount)?;
    // `is_issuer` IS BOUND HERE, IN THE ARM THAT FOUND THE KEY (rule 26): the
    // runner's revert does the same, and a bare `true` sixty lines from the
    // match is the drift its tombstone warns of — build the `Unbuilt` arm one
    // day and the literal would open an investor sender with a mint it never
    // received.
    let (label, is_issuer) = match sender_of(&db, tenant, party_key.clone()).await? {
        LegSender::Ours(label) => (label, true),
        LegSender::Unbuilt(table) => anyhow::bail!(
            "REFUSING: leg {leg_id}'s sender is a key we custody in {table}, and no revert \
             path exists for that account kind"
        ),
        LegSender::Foreign => anyhow::bail!(
            "REFUSING: leg {leg_id}'s sender 0x{} is not an account of ours — its revert is \
             its own",
            hex::encode(&party_key)
        ),
    };
    println!(
        "leg       : {leg_id} · sender {} · amount {amount}",
        label.as_str()
    );

    // THE DOOR, at the finalized head, after the connect.
    let mut ctx = crate::burst::BurstContext::open(&config, &master, &label).await?;
    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
    let (head_number, _) = crate::reads::ChainReads::at(&reads);
    match withdrawable(
        &reads,
        config.lookup_fails("settlement_state"),
        &settlement_ref.0,
        leg_id_u8,
    )
    .await?
    {
        Withdrawable::Proceed => {
            println!("chain     : Pending at finalized #{head_number} · sender's leg Affirmed")
        }
        Withdrawable::NotPending(None) => anyhow::bail!(
            "REFUSING: the chain holds no settlement under this reference at finalized \
             #{head_number} — check the reference before the state: a planted row's bytes, \
             or a settlement already finalized and pruned"
        ),
        Withdrawable::NotPending(Some(state)) => anyhow::bail!(
            "REFUSING: the chain does not read Pending for this settlement at finalized \
             #{head_number} (state byte {state:#04x}) — a withdrawal reverts a Pending \
             affirmation and nothing else; if this is your own withdrawal already landed, the \
             harvest says so"
        ),
        Withdrawable::SenderNotAffirmed(status) => anyhow::bail!(
            "REFUSING: the sender's leg is not Affirmed on chain at finalized #{head_number} \
             (status byte {status:?}) — there is no affirmation to revert"
        ),
    }

    // THE PROVER STATE, by replay, verified against the chain before a proof.
    let seat = master.confidential(&DerivationLabel::platform_tier0())?;
    let catalogue = crate::watcher::seat_catalogue(&db).await?;
    let registry = crate::prover_state::ChainRegistry::new(&config.node_ws);
    let tree = build_account_replica(&reads).await?;
    let spent = crate::prover_state::ChainNullifiers(&ctx.api);
    let mut resolved = crate::prover_state::resolve_for_proof(
        &db,
        &master,
        &ctx.subject_keys,
        &seat.inner().enc,
        &catalogue,
        &ctx.did,
        tenant,
        chain_asset_id,
        on_chain,
        &tree,
        &spent,
        &registry,
        is_issuer,
    )
    .await?;
    println!(
        "state     : resolved from {:?} — balance {} · counter {}",
        resolved.source, resolved.state.current_state.balance, resolved.state.current_state.counter
    );

    let leg = crate::burst::read_settlement_leg(&reads, settlement_ref, leg_id_u8).await?;
    let leg_ref = polymesh_dart::LegRef::new(settlement_ref, leg_id_u8);
    let proof = crate::burst::build_sender_revert(
        &ctx.subject_keys,
        &leg_ref,
        amount,
        &leg,
        &mut resolved.state,
        &tree,
    )?;
    let evidence = crate::burst::submit_sender_revert(&mut ctx, proof).await?;
    println!("reverted  : {}", evidence.final_at());
    crate::prover_state::commit_after_inclusion(
        &db,
        &master,
        &ctx.subject_keys,
        tenant,
        chain_asset_id,
        &mut resolved.state,
        evidence.block_number,
    )
    .await?;
    crate::reconcile::record_settlement_evidence(&db, tenant, settlement_id, &evidence).await?;
    println!(
        "evidence  : sender_revert_affirmation at block {} · cache committed",
        evidence.block_number
    );
    println!("  next: watch-once harvests SenderAffirmationReverted and the 03; interpret-once folds the ending; sender-state reads the balance back");
    Ok(())
}

/// What the fifth act concluded.
enum FifthAct {
    /// The account is registered for the asset — either it already was, or it
    /// has just been, with the evidence recorded. Build the proof.
    Proceed,
    /// The chain could not be asked. The job is back in the queue.
    Deferred,
}

/// THE FIFTH ACT — ruling 50. The receiver's account is registered for the
/// asset before its first proof.
///
/// # Why there is a fifth act at all
///
/// `register_accounts` registers an account. It does not register the account
/// for any asset — that is `register_account_assets`, which inserts the account's
/// initial state leaf for ONE asset, and until PR 9 only the tokenize burst ran
/// it, for the issuer. So every investor account had keys, a DID, and no leaf
/// for any asset, and the first receiver-side proof replayed an empty history to
/// a state with nothing to reach and halted blaming the watcher. Found live at
/// the founder's checkpoint, on the first `affirm :receiver` ever drained.
///
/// # One helper, three callers, one side
///
/// `affirm :receiver`, `claim`, and `revert :receiver` call this before they open
/// their `BurstContext`. The SENDER's side does not: the burst registers the
/// issuer for the asset it mints, so a sender is registered by construction.
///
/// # Only the chain's answer decides — ruling 45
///
/// `Registered` proceeds; `NotRegistered` submits the registration on the
/// platform signer's nonce, waits for inclusion, records the evidence against the
/// settlement, prints it, then proceeds; `Unreadable` DEFERS. An unreadable probe
/// is not evidence that the account is registered, and it is not evidence that it
/// is not — so nothing is submitted and nothing is built on it.
///
/// Idempotent by the chain's own record: a registered account is never
/// re-registered, because the probe asks `AccountAssetRegistrations` rather than
/// a local flag (C30).
async fn ensure_registered_for_asset(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
    label: &crate::keys::DerivationLabel,
    account_key: &[u8],
    on_chain: u32,
    settlement_id: uuid::Uuid,
) -> Result<FifthAct> {
    use crate::prover_state::Registration;
    match registry.probe(account_key, on_chain).await? {
        Registration::Registered => Ok(FifthAct::Proceed),
        Registration::Unreadable(why) => {
            let reason = format!(
                "could not ask whether account 0x{} is registered for asset {on_chain} — {why}; \
                 the act waits rather than guessing",
                hex::encode(account_key)
            );
            println!("  waiting: {reason}");
            crate::jobs::defer(db, job, &reason).await?;
            Ok(FifthAct::Deferred)
        }
        Registration::NotRegistered => {
            println!(
                "  registering: account 0x{} for asset {on_chain} — register_account_assets has \
                 never been submitted for it",
                hex::encode(account_key)
            );
            let evidence = registry.register(config, master, label, on_chain).await?;
            println!(
                "  registered: 0x{} for asset {on_chain} — {}",
                hex::encode(account_key),
                evidence.final_at()
            );
            crate::reconcile::record_settlement_evidence(
                db,
                job.tenant_id,
                settlement_id,
                &evidence,
            )
            .await?;
            Ok(FifthAct::Proceed)
        }
    }
}

/// WHICH SIDE OF A LEG AN `affirm` JOB IS FOR.
///
/// Carried by the `domain_ref`, not by `params` — ruling 42's consequence.
/// `chain_jobs` keys idempotency on `(kind, domain_ref)`, so one `affirm` kind
/// for two obligations on one settlement would collide and the second would
/// silently do nothing. A `params.party` beside a `domain_ref` that already says
/// it would be two sources of truth for one fact.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AffirmSide {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Sender,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Receiver,
}

impl AffirmSide {
    fn parse(domain_ref: &str) -> Option<(uuid::Uuid, Self)> {
        let (id, side) = domain_ref.split_once(':')?;
        let side = match side {
            "sender" => Self::Sender,
            "receiver" => Self::Receiver,
            _ => return None,
        };
        Some((id.parse().ok()?, side))
    }

    /// The leg column holding this side's key.
    fn column(self) -> &'static str {
        match self {
            Self::Sender => "sender_account_key",
            Self::Receiver => "receiver_account_key",
        }
    }

    /// And the column saying WHICH KIND of key that one holds (migration 0045).
    ///
    /// Not `{column}_kind`: the pair is `sender_account_key` and
    /// `sender_key_kind`, and deriving one name from the other produced
    /// `sender_account_key_kind`, which does not exist. Two names, so two
    /// accessors.
    fn kind_column(self) -> &'static str {
        match self {
            Self::Sender => "sender_key_kind",
            Self::Receiver => "receiver_key_kind",
        }
    }
}

/// The derivation label for a key WE CUSTODY, from either table.
///
/// `sender_of` answers a different question and keeps its own shape: it reports
/// an investor sender as `Unbuilt`, because no flow makes one and a runner that
/// pretended otherwise would report Done over work it had not done. This one is
/// for the affirm runner, where BOTH tables are live — the issuer sends, the
/// investor receives — so an investor key is an answer rather than a gap.
async fn custody_label_of(
    db: &crate::db::ChainDb,
    tenant: uuid::Uuid,
    key: Vec<u8>,
) -> Result<Option<crate::keys::DerivationLabel>> {
    let issuer_key = key.clone();
    let issuer: Option<uuid::Uuid> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select legal_entity_id from chain_issuer_accounts
                      where account_public_key = $1",
                )
                .bind(&issuer_key)
                .fetch_optional(&mut **tx)
                .await
                .context("look a party up among issuer accounts")?;
                Ok(v)
            })
        })
        .await?;
    if let Some(entity) = issuer {
        return Ok(Some(crate::keys::DerivationLabel::issuer(
            &entity.to_string(),
        )));
    }

    let investor: Option<uuid::Uuid> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select participation_id from chain_investor_accounts
                      where account_public_key = $1",
                )
                .bind(&key)
                .fetch_optional(&mut **tx)
                .await
                .context("look a party up among investor accounts")?;
                Ok(v)
            })
        })
        .await?;
    Ok(investor.map(|p| crate::keys::DerivationLabel::investor(&p.to_string())))
}

/// Runs an `affirm` job — ruling 42, the eighth job kind.
///
/// # One kind, either side
///
/// The charter named `affirm` for the receiver alone and left the issuer's own
/// affirmation open. It is one kind carrying its side in the `domain_ref`,
/// because in the product BOTH are the platform's custody act rather than an
/// operator's click — and a sender path that only the harness ever exercises is
/// a path the product does not test. `sender-affirm` survives as the hand act
/// the runbook drives; it and this runner build the same proof.
///
/// # A wait is not a failure
///
/// Every precondition is re-read at RUN time and an unmet one DEFERS. The
/// settlement's reference arrives when `create_settlement` confirms, its legs
/// when the ingest or the settle path records them, and an `affirm` raised by
/// the interpreter can outrun either.
///
/// # It signs, so the verdict gate does not apply
///
/// An affirmation is a custody act, not a policy one: it moves our own tokens
/// under an obligation the chain has already recorded. The mediator's
/// affirmation is the one gated on a verdict (0040), and it is a different
/// runner.
async fn run_affirm_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<JobOutcome> {
    let Some((settlement_id, side)) = AffirmSide::parse(&job.domain_ref) else {
        anyhow::bail!(
            "affirm job {} has domain_ref {:?}, which does not name a settlement and a side \
             — the shape is `<settlement-uuid>:sender` or `<settlement-uuid>:receiver`",
            job.id,
            job.domain_ref
        );
    };
    let tenant = job.tenant_id;

    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement")?;
                Ok(row)
            })
        })
        .await?;
    let Some((settlement_ref, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };

    // AFFIRMING A SETTLEMENT THE CHAIN HAS FINISHED WITH IS NOT EARLY, IT IS
    // WRONG. A rejected or reverted settlement will never accept an
    // affirmation, and deferring would queue the obligation for ever.
    if domain_state != "pending" {
        println!("  affirm: settlement {settlement_id} is {domain_state} — nothing to affirm");
        return Ok(JobOutcome::Done);
    }

    let Some(reference) = settlement_ref else {
        let why = format!(
            "settlement {settlement_id} has no on-chain reference yet — its create_settlement \
             has not confirmed, so there is no leg to affirm"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    };
    let Some(on_chain) = on_chain else {
        let why = format!(
            "the asset of settlement {settlement_id} has no on-chain id — its burst has not \
             completed"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    };
    let on_chain = crate::widths::asset_id(on_chain)?;
    let settlement_ref_typed = crate::burst::settlement_ref_from(&reference)?;

    let column = side.column();
    let kind_column = side.kind_column();
    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(&format!(
                    "select leg_id, {column}, amount from chain_settlement_legs
                      where settlement_id = $1 and {kind_column} = 'account'
                      order by leg_id"
                ))
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;
    if legs.is_empty() {
        let why = format!(
            "settlement {settlement_id} carries no leg with a resolved {side:?} key yet — the \
             ingest or the settle path records them, and this job can outrun either"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    }

    let catalogue = crate::watcher::seat_catalogue(db).await?;
    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let mut affirmed = 0usize;

    for (leg_id, party_key, amount) in legs {
        let leg_id_u8 = u8::try_from(leg_id).context("a leg id does not fit a u8")?;
        let party_key_bytes = party_key.clone();
        let Some(label) = custody_label_of(db, tenant, party_key).await? else {
            // NOT OURS. A stranger affirms their own side; we cannot and must
            // not. Skipped rather than failed — the settlement is still ours to
            // the extent of the legs we hold.
            println!("  affirm: leg {leg_id}'s {side:?} is not a key we hold — skipped");
            continue;
        };
        let is_issuer = matches!(side, AffirmSide::Sender);

        // THE FIFTH ACT, receiver side only — ruling 50. Before the context,
        // before the replica, before any proof: is this account registered for
        // this asset, and if not, register it.
        if side == AffirmSide::Receiver {
            match ensure_registered_for_asset(
                db,
                config,
                master,
                job,
                registry,
                &label,
                &party_key_bytes,
                on_chain,
                settlement_id,
            )
            .await?
            {
                FifthAct::Proceed => {}
                FifthAct::Deferred => return Ok(JobOutcome::Deferred),
            }
        }

        let mut ctx = crate::burst::BurstContext::open(config, master, &label).await?;
        let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
        let tree = build_account_replica(&reads).await?;
        let spent = crate::prover_state::ChainNullifiers(&ctx.api);
        let mut resolved = crate::prover_state::resolve_for_proof(
            db,
            master,
            &ctx.subject_keys,
            &seat.inner().enc,
            &catalogue,
            &ctx.did,
            tenant,
            chain_asset_id,
            on_chain,
            &tree,
            &spent,
            registry,
            is_issuer,
        )
        .await?;

        let leg =
            crate::burst::read_settlement_leg(&reads, settlement_ref_typed, leg_id_u8).await?;
        let leg_ref = polymesh_dart::LegRef::new(settlement_ref_typed, leg_id_u8);

        let evidence = match side {
            AffirmSide::Sender => {
                let tokens = crate::widths::tokens(amount)?;
                let proof = crate::burst::build_sender_affirmation(
                    &ctx.subject_keys,
                    &leg_ref,
                    tokens,
                    &leg,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_sender_affirmation(&mut ctx, proof).await?
            }
            AffirmSide::Receiver => {
                // THE LEG'S OWN AMOUNT, since v1.0.0: the proof ties it to what
                // the leg carries, so it is the order's figure or nothing proves
                // — see its builder. The balance does not move.
                let tokens = crate::widths::tokens(amount)?;
                let proof = crate::burst::build_receiver_affirmation(
                    &ctx.subject_keys,
                    &leg_ref,
                    &leg,
                    tokens,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_receiver_affirmation(&mut ctx, proof).await?
            }
        };

        println!(
            "  affirm: {side:?} affirmed leg {leg_id} — {}",
            evidence.final_at()
        );

        crate::prover_state::commit_after_inclusion(
            db,
            master,
            &ctx.subject_keys,
            tenant,
            chain_asset_id,
            &mut resolved.state,
            evidence.block_number,
        )
        .await?;
        crate::reconcile::record_settlement_evidence(db, tenant, settlement_id, &evidence).await?;
        affirmed += 1;
    }

    anyhow::ensure!(
        affirmed > 0,
        "no leg of settlement {settlement_id} has a {side:?} we hold — there was nothing for \
         this job to affirm, and a job that affirms nothing must not report done"
    );
    Ok(JobOutcome::Done)
}

/// What every custody runner needs before it can build anything.
///
/// Extracted because `affirm`, `claim` and `counter_update` read the same facts
/// and defer on the same preconditions, and rule 9 counts a third copy as the
/// one that gets missed.
struct SettlementContext {
    reference: polymesh_dart::SettlementRef,
    chain_asset_id: uuid::Uuid,
    on_chain: u32,
}

/// THREE ANSWERS, NOT TWO — the same discipline ruling 45(a) put on the party
/// index. "Ready", "there is nothing left to do" and "not yet" are different
/// outcomes, and a caller that folded any two together would either defer a
/// finished settlement for ever or report done over work it never did.
enum ContextOutcome {
    Ready(Box<SettlementContext>),
    /// The chain has finished with this settlement. `Done`, not a wait.
    Terminal,
    /// A precondition is missing; the job is already back in the queue.
    Deferred,
}

/// Reads it, or defers the job and says which precondition is missing.
async fn settlement_context(
    db: &crate::db::ChainDb,
    job: &crate::jobs::Job,
    settlement_id: uuid::Uuid,
) -> Result<ContextOutcome> {
    let tenant = job.tenant_id;
    #[allow(clippy::type_complexity)]
    let header: Option<(Option<Vec<u8>>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement")?;
                Ok(row)
            })
        })
        .await?;
    let Some((settlement_ref, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };
    // A SETTLEMENT THE CHAIN HAS FINISHED WITH TAKES NO MORE ACTS. Rejected or
    // reverted, no proof will be accepted, and deferring would queue the
    // obligation for ever — ruling 36's lesson, one runner along. `settled` is
    // NOT terminal here: the claim has landed but the counter update may not
    // have, and that act is what clears the chain's own storage.
    if matches!(domain_state.as_str(), "rejected" | "reverted") {
        println!("  settlement {settlement_id} is {domain_state} — nothing more to do");
        return Ok(ContextOutcome::Terminal);
    }
    let Some(reference) = settlement_ref else {
        let why = format!(
            "settlement {settlement_id} has no on-chain reference yet — its create_settlement \
             has not confirmed"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(ContextOutcome::Deferred);
    };
    let Some(on_chain) = on_chain else {
        let why =
            format!("the asset of settlement {settlement_id} has no on-chain id — no burst yet");
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(ContextOutcome::Deferred);
    };
    Ok(ContextOutcome::Ready(Box::new(SettlementContext {
        reference: crate::burst::settlement_ref_from(&reference)?,
        chain_asset_id,
        on_chain: crate::widths::asset_id(on_chain)?,
    })))
}

/// Runs a `claim` job — C37, and the act that makes a settlement *Settled*.
///
/// # The platform drives it, and that is the product decision
///
/// Investors never perform chain actions (C37). The receiver's claim is the last
/// act of the happy path and the one the investor's word turns on, so it is ours
/// to run, as the affirmations are.
///
/// # It does not write `settled`
///
/// The INTERPRETER does, from the harvested `ReceiverClaimed`, once every leg of
/// ours is claimed (commit 6). This runner submits and stops. A runner that also
/// wrote the domain state would be a second writer of one fact, and the two
/// would drift the first time an extrinsic landed that we did not submit.
async fn run_claim_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<JobOutcome> {
    custody_act(db, config, master, job, registry, CustodyAct::Claim).await
}

/// Runs a `counter_update` job — the sender's finalisation, the ninth kind.
///
/// # What it costs
///
/// A real zero-knowledge proof, not a light extrinsic: the crate generates
/// `SenderCounterUpdateProof` from `no_balance!` with
/// `verifier_has_counter_decreased: Some(true)`. It proves the outstanding-send
/// counter came down and nothing about a balance, so it carries none of the
/// range work an affirmation does — cheaper, and not free. The seconds are a
/// measurement for the gate, never a figure stated here.
///
/// # Nothing else produces it
///
/// `SenderCounterUpdated` (0x0c) has been decoded and recorded since the watcher
/// was built and no code path emitted it. `pending_final` therefore never
/// reached zero from our side, so no settlement of ours could reach the chain's
/// `Finalized` — the housekeeping that clears its storage.
async fn run_counter_update_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<JobOutcome> {
    custody_act(db, config, master, job, registry, CustodyAct::CounterUpdate).await
}

/// The two finalisation acts, which differ only in the proof they build.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CustodyAct {
    /// The receiver's, against `receiver_account_key`.
    Claim,
    /// The sender's, against `sender_account_key`.
    CounterUpdate,
}

impl CustodyAct {
    fn side(self) -> AffirmSide {
        match self {
            Self::Claim => AffirmSide::Receiver,
            Self::CounterUpdate => AffirmSide::Sender,
        }
    }

    fn word(self) -> &'static str {
        match self {
            Self::Claim => "claim",
            Self::CounterUpdate => "counter_update",
        }
    }
}

/// One leg, one proof, one submission — shared by both finalisation runners.
async fn custody_act(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
    act: CustodyAct,
) -> Result<JobOutcome> {
    let settlement_id: uuid::Uuid = job.domain_ref.parse().with_context(|| {
        format!(
            "domain_ref {:?} is not a settlement uuid — {} keys on the settlement itself, \
             because there is exactly one of each per leg and this slice is single-leg",
            job.domain_ref,
            act.word()
        )
    })?;
    let tenant = job.tenant_id;

    let facts = match settlement_context(db, job, settlement_id).await? {
        ContextOutcome::Ready(c) => c,
        ContextOutcome::Terminal => return Ok(JobOutcome::Done),
        ContextOutcome::Deferred => return Ok(JobOutcome::Deferred),
    };

    let side = act.side();
    let column = side.column();
    let kind_column = side.kind_column();
    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(&format!(
                    "select leg_id, {column}, amount from chain_settlement_legs
                      where settlement_id = $1 and {kind_column} = 'account'
                      order by leg_id"
                ))
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;
    if legs.is_empty() {
        let why =
            format!("settlement {settlement_id} carries no leg with a resolved {side:?} key yet");
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    }

    let catalogue = crate::watcher::seat_catalogue(db).await?;
    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let mut acted = 0usize;

    for (leg_id, party_key, amount) in legs {
        let leg_id_u8 = u8::try_from(leg_id).context("a leg id does not fit a u8")?;
        let party_key_bytes = party_key.clone();
        let Some(label) = custody_label_of(db, tenant, party_key).await? else {
            println!(
                "  {}: leg {leg_id}'s {side:?} is not a key we hold — skipped",
                act.word()
            );
            continue;
        };
        let is_issuer = matches!(side, AffirmSide::Sender);

        // THE FIFTH ACT for the receiver's claim — ruling 50. The counter update
        // is the sender's, and the sender is registered by the burst.
        if side == AffirmSide::Receiver {
            match ensure_registered_for_asset(
                db,
                config,
                master,
                job,
                registry,
                &label,
                &party_key_bytes,
                facts.on_chain,
                settlement_id,
            )
            .await?
            {
                FifthAct::Proceed => {}
                FifthAct::Deferred => return Ok(JobOutcome::Deferred),
            }
        }

        let mut ctx = crate::burst::BurstContext::open(config, master, &label).await?;
        // ONE FINALIZED HEAD PER LEG (PR 10, 3(d) and item 5). The question
        // below, the replica and the leg are all read at it — after the fifth
        // act, so that a registration it just landed is in the head the
        // replica is built from.
        let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;

        // THE CHAIN IS ASKED BEFORE THE BUILD — F5 (PR 10, item 5). A claim or
        // counter update retried after a lost result finds its act already
        // landed; it converges and submits nothing, rather than building a
        // proof the pallet will refuse with `AlreadyFinalized`. No evidence row
        // is written here: the harvest carries the landed act's event, and a row
        // this runner did not observe is not this runner's to invent.
        let party = match side {
            AffirmSide::Sender => crate::reads::LegParty::Sender,
            AffirmSide::Receiver => crate::reads::LegParty::Receiver,
        };
        match party_already_final(&reads, &facts.reference.0, leg_id_u8, party).await? {
            ChainSays::AlreadyFinal => {
                println!(
                    "  {}: leg {leg_id} already final on chain ({LEG_FINALIZED}) — converging, \
                     nothing to submit",
                    act.word()
                );
                acted += 1;
                continue;
            }
            ChainSays::Proceed => {}
        }

        let tree = build_account_replica(&reads).await?;
        let spent = crate::prover_state::ChainNullifiers(&ctx.api);
        let mut resolved = crate::prover_state::resolve_for_proof(
            db,
            master,
            &ctx.subject_keys,
            &seat.inner().enc,
            &catalogue,
            &ctx.did,
            tenant,
            facts.chain_asset_id,
            facts.on_chain,
            &tree,
            &spent,
            registry,
            is_issuer,
        )
        .await?;

        let leg = crate::burst::read_settlement_leg(&reads, facts.reference, leg_id_u8).await?;
        let leg_ref = polymesh_dart::LegRef::new(facts.reference, leg_id_u8);

        let evidence = match act {
            CustodyAct::Claim => {
                let tokens = crate::widths::tokens(amount)?;
                let proof = crate::burst::build_receiver_claim(
                    &ctx.subject_keys,
                    &leg_ref,
                    tokens,
                    &leg,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_receiver_claim(&mut ctx, proof).await?
            }
            CustodyAct::CounterUpdate => {
                let tokens = crate::widths::tokens(amount)?;
                let proof = crate::burst::build_sender_counter_update(
                    &ctx.subject_keys,
                    &leg_ref,
                    &leg,
                    tokens,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_sender_counter_update(&mut ctx, proof).await?
            }
        };

        println!(
            "  {}: leg {leg_id} {} — {}",
            act.word(),
            match act {
                CustodyAct::Claim => "claimed",
                CustodyAct::CounterUpdate => "finalized",
            },
            evidence.final_at()
        );

        crate::prover_state::commit_after_inclusion(
            db,
            master,
            &ctx.subject_keys,
            tenant,
            facts.chain_asset_id,
            &mut resolved.state,
            evidence.block_number,
        )
        .await?;
        crate::reconcile::record_settlement_evidence(db, tenant, settlement_id, &evidence).await?;
        acted += 1;
    }

    anyhow::ensure!(
        acted > 0,
        "no leg of settlement {settlement_id} has a {side:?} we hold — there was nothing for \
         this job to do, and a job that does nothing must not report done"
    );
    Ok(JobOutcome::Done)
}

/// Runs a `revert` job — C40's obligation, and the custody chain's first caller.
///
/// # The obligation
///
/// A refusal that leaves a balance locked is not a refusal. When the mediator
/// rejects, the sender's tokens stay encumbered until someone reverts, and for
/// every sender whose keys we hold — by the closed-holder invariant, every
/// sender with a balance on our assets — that someone is us.
///
/// # EVERY LEG, NOT THE FIRST
///
/// The first draft read `order by leg_id limit 1`, which is correct for every
/// settlement we RAISE — single leg, issuer sender, the seam refusing more. It
/// is wrong for a settlement we ADOPT: those are multi-leg with a different
/// sender per leg, and our key can sit on leg 2 while leg 0's is a stranger's.
/// Reading only the first would have concluded "not ours", reported Done, and
/// left our own leg encumbered.
///
/// Not reachable today — external settlements have no `chain_settlements` row
/// yet, so their events are deferred and no revert is raised for them — and it
/// arms the moment external ingest lands. Fixed before the thing that arms it.
///
/// # The chain of custody, walked once per leg of ours
///
/// Scope from our rows, history from the harvest, opening from the mint record,
/// state from the fold, proof from the state — and the cache written ONLY after
/// the chain says yes. Per leg, because each leg's sender is its own account
/// with its own keys, its own history and its own state.
async fn run_revert_job(
    db: &crate::db::ChainDb,
    config: &Config,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    registry: &dyn crate::prover_state::AccountAssetRegistry,
) -> Result<JobOutcome> {
    // A REVERT PER SIDE — ruling 47, and it keys exactly as `affirm` does.
    //
    // This parsed a BARE settlement uuid and reverted the sender only, which
    // was right while the sender's was the only affirmation we produced. Once
    // `our_affirmed_legs` counts an affirmed RECEIVER of ours as encumbrance —
    // and clause (d) requires no leg of ours still affirmed before the
    // settlement may read `reverted` — one job could no longer discharge what
    // the interpreter demands. Both sides affirmed left the receiver's
    // affirmation standing, the settlement `rejected` for ever and the investor
    // reading *Not completed* for ever.
    //
    // The side lives in the `domain_ref` for the same reason it does on
    // `affirm`: `(kind, domain_ref)` is the idempotency key, and one kind for
    // two obligations on one settlement would collide. No migration — the
    // column is text.
    let Some((settlement_id, side)) = AffirmSide::parse(&job.domain_ref) else {
        anyhow::bail!(
            "revert job {} has domain_ref {:?}, which does not name a settlement and a side \
             — the shape is `<settlement-uuid>:sender` or `<settlement-uuid>:receiver`",
            job.id,
            job.domain_ref
        );
    };
    let tenant = job.tenant_id;

    // Re-read at RUN time rather than trusted from enqueue time (#122).
    #[allow(clippy::type_complexity)]
    let header: Option<(Vec<u8>, uuid::Uuid, Option<i64>, String)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                // KEYED ON THE SETTLEMENT'S OWN ASSET — ruling 30. This join
                // was on tenant alone with `limit 1`, so a tenant holding two
                // assets could have this revert built against the wrong
                // `on_chain_asset_id` — a proof aimed at an asset the
                // settlement has nothing to do with.
                let row = sqlx::query_as(
                    "select cs.settlement_ref, ca.id, ca.on_chain_asset_id, cs.domain_state
                       from chain_settlements cs
                       join chain_assets ca
                         on ca.tenant_id = cs.tenant_id and ca.id = cs.chain_asset_id
                      where cs.id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement this revert is for")?;
                Ok(row)
            })
        })
        .await?;

    let Some((reference, chain_asset_id, on_chain, domain_state)) = header else {
        anyhow::bail!(
            "settlement {settlement_id} is not in tenant {tenant} — a revert names a settlement \
             this tenant holds or it names nothing"
        );
    };

    // ONLY A REJECTED SETTLEMENT IS REVERTED. A revert enqueued the instant a
    // rejection is interpreted may legitimately arrive before the domain state
    // has caught up, so this WAITS rather than failing.
    if domain_state != "rejected" {
        let why = format!(
            "settlement {settlement_id} is {domain_state}, not rejected — a revert undoes a \
             refusal, and there is not yet one to undo"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    }

    let Some(on_chain) = on_chain else {
        anyhow::bail!("the settlement's asset has no on-chain id — its burst never completed");
    };
    let on_chain = crate::widths::asset_id(on_chain)?;
    let settlement_ref = crate::burst::settlement_ref_from(&reference)?;

    // EVERY LEG, on THIS SIDE.
    let column = side.column();
    let kind_column = side.kind_column();
    let legs: Vec<(i16, Vec<u8>, i64)> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let rows = sqlx::query_as(&format!(
                    "select leg_id, {column}, amount from chain_settlement_legs
                      where settlement_id = $1 and {kind_column} = 'account'
                      order by leg_id"
                ))
                .bind(settlement_id)
                .fetch_all(&mut **tx)
                .await
                .context("read the settlement's legs")?;
                Ok(rows)
            })
        })
        .await?;
    anyhow::ensure!(
        !legs.is_empty(),
        "settlement {settlement_id} carries no leg — there is nothing to revert, and a \
         rejected settlement with no legs is a defect rather than a no-op"
    );

    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let catalogue = crate::watcher::seat_catalogue(db).await?;
    let mut reverted = 0usize;

    for (leg_id, party_key, amount) in legs {
        let leg_id_u8 = u8::try_from(leg_id).context("a leg id does not fit a u8")?;
        let amount = crate::widths::tokens(amount)?;
        let party_key_bytes = party_key.clone();

        // EACH SIDE THROUGH ITS OWN DOOR — ruling 47, and the sender's is the
        // EXISTING one, unchanged.
        //
        // A first draft used `custody_label_of` for both and deleted
        // `sender_of`'s `Unbuilt` arm on the reasoning that "an investor is
        // exactly who a receiver is". That was wrong in a way a test caught: an
        // investor SENDER would then have resolved with `is_issuer = true` and
        // opened with a mint it never received. The `Unbuilt` halt exists for
        // that case and still does — what ruling 47 builds is the RECEIVER's
        // path, and an investor receiver opens with nothing, which is right.
        let (label, is_issuer) = match side {
            AffirmSide::Sender => match sender_of(db, tenant, party_key).await? {
                LegSender::Ours(label) => (label, true),
                LegSender::Unbuilt(table) => anyhow::bail!(
                    "HALTED (RECOGNISED BUT NOT BUILT): leg {leg_id} of settlement \
                     {settlement_id} is sent by a key we custody in {table}, and no revert \
                     path exists for that account kind. This is NOT a foreign sender — \
                     reporting it done would leave OUR OWN balance encumbered forever. \
                     Build the path."
                ),
                LegSender::Foreign => {
                    println!(
                        "  revert: leg {leg_id} is sent by a key we do not hold — its revert \
                         is its own, and our reject is what unblocked it (C40)"
                    );
                    continue;
                }
            },
            AffirmSide::Receiver => match custody_label_of(db, tenant, party_key).await? {
                // AN INVESTOR, AND THEREFORE NO MINT TO OPEN WITH.
                Some(label) => (label, false),
                None => {
                    println!(
                        "  revert: leg {leg_id}'s receiver is a key we do not hold — its \
                         revert is its own (C40)"
                    );
                    continue;
                }
            },
        };

        // THE FIFTH ACT for the receiver's revert — ruling 50. A receiver that
        // affirmed is already registered (the affirm registered it), but a revert
        // asks anyway: the probe is the chain's record, not our assumption, and
        // a registered account costs one read and no submission.
        if side == AffirmSide::Receiver {
            match ensure_registered_for_asset(
                db,
                config,
                master,
                job,
                registry,
                &label,
                &party_key_bytes,
                on_chain,
                settlement_id,
            )
            .await?
            {
                FifthAct::Proceed => {}
                FifthAct::Deferred => return Ok(JobOutcome::Deferred),
            }
        }

        let mut ctx = crate::burst::BurstContext::open(config, master, &label).await?;
        // THE REPLICA IS FRESH PER PROOF (F-A) — and per LEG, because each leg's
        // proof binds to the tree as it stands when that proof is built.
        let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
        let tree = build_account_replica(&reads).await?;
        let spent = crate::prover_state::ChainNullifiers(&ctx.api);
        let mut resolved = crate::prover_state::resolve_for_proof(
            db,
            master,
            &ctx.subject_keys,
            &seat.inner().enc,
            &catalogue,
            &ctx.did,
            tenant,
            chain_asset_id,
            on_chain,
            &tree,
            &spent,
            registry,
            // FROM THE TABLE THE KEY WAS FOUND IN, not from the side. An issuer
            // opens with the mint (ruling 28); an investor opens with nothing,
            // and deriving this from the side alone is what would have given an
            // investor sender a mint it never received.
            is_issuer,
        )
        .await?;
        println!(
            "  revert: leg {leg_id} {side:?} prover state resolved from {:?}",
            resolved.source
        );

        let leg = crate::burst::read_settlement_leg(&reads, settlement_ref, leg_id_u8).await?;
        let leg_ref = polymesh_dart::LegRef::new(settlement_ref, leg_id_u8);
        let evidence = match side {
            AffirmSide::Sender => {
                // WITH THE AMOUNT: the sender's balance goes back up by exactly
                // what the affirmation took down (`with_balance!`).
                let proof = crate::burst::build_sender_revert(
                    &ctx.subject_keys,
                    &leg_ref,
                    amount,
                    &leg,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_sender_revert(&mut ctx, proof).await?
            }
            AffirmSide::Receiver => {
                // NO BALANCE PUT BACK: the receiver never held the tokens, so
                // only the counter comes down (`no_balance!`). Since v1.0.0 the
                // proof is still handed the leg's amount, which it ties to the
                // leg without moving the balance — see its builder.
                let proof = crate::burst::build_receiver_revert(
                    &ctx.subject_keys,
                    &leg_ref,
                    &leg,
                    amount,
                    &mut resolved.state,
                    &tree,
                )?;
                crate::burst::submit_receiver_revert(&mut ctx, proof).await?
            }
        };
        println!(
            "  revert: leg {leg_id} {side:?} reverted — {}",
            evidence.final_at()
        );

        // THE CACHE, AND ONLY NOW. Written before, a lost acknowledgement would
        // leave it AHEAD of the chain, which nothing can heal.
        crate::prover_state::commit_after_inclusion(
            db,
            master,
            &ctx.subject_keys,
            tenant,
            chain_asset_id,
            &mut resolved.state,
            evidence.block_number,
        )
        .await?;
        crate::reconcile::record_settlement_evidence(db, tenant, settlement_id, &evidence).await?;
        reverted += 1;
    }

    // DONE ONLY WHEN NO LEG WAS OURS. Reverting nothing because nothing was ours
    // is a discharged obligation; reverting nothing because we looked at one leg
    // is a balance left locked.
    if reverted == 0 {
        println!(
            "  revert: no leg of settlement {settlement_id} has a {side:?} we hold — the \
             obligation was discharged by the reject that unblocked their own reverts"
        );
    }
    Ok(JobOutcome::Done)
}

/// Resolves one party's ENCRYPTION key to the ACCOUNT key the legs table stores.
///
/// # Our parties cost no read
///
/// Both custody tables hold the pair, so an account we provisioned is answered
/// from Postgres. Only a STRANGER needs the chain — and every external
/// settlement has at least one, or we would have raised it ourselves.
///
/// # The chain is asked LAZILY, and only about strangers
///
/// Ours cost no read at all, so the index is consulted only when a party is not
/// in custody. Before ruling 36 the runner dialled unconditionally at the top of
/// the job, so a settlement whose parties were both ours still failed on a
/// socket, and R36's behaviour could not be covered without a node at all.
///
/// # Three answers, not two — ruling 45(a)
///
/// This returned `Option`, folding "the chain says it has no such account" into
/// "we could not ask". The ingest's bound counted both, so a node outage lasting
/// three drains recorded a false `unindexed`. A chain-facing failure still
/// DEGRADES rather than halting (ruling 34's partition) — it is a wait — but it
/// is a different wait, and only `Absent` is evidence about the chain.
///
/// `Absent` remains deliberately ambiguous between "not registered YET" and
/// "never will be", because the index answers the same thing to both. That
/// ambiguity is what the bound is for. `Unreadable` is not ambiguous; it is
/// simply not an answer.
async fn account_key_for(
    db: &crate::db::ChainDb,
    index: &mut impl PartyIndex,
    tenant: uuid::Uuid,
    encryption_key: &polymesh_dart::EncryptionPublicKey,
) -> Result<PartyLookup> {
    let ours = encryption_key.encode();
    let probe = ours.clone();
    let held: Option<Vec<u8>> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select account_public_key from chain_issuer_accounts
                      where encryption_public_key = $1
                     union all
                     select account_public_key from chain_investor_accounts
                      where encryption_public_key = $1
                     limit 1",
                )
                .bind(&probe)
                .fetch_optional(&mut **tx)
                .await
                .context("look a party up among the accounts we custody")?;
                Ok(v)
            })
        })
        .await?;
    if let Some(k) = held {
        return Ok(PartyLookup::Found(k));
    }

    // THE ONE READ, and only for a stranger.
    index.account_for(encryption_key).await
}
/// WHAT THE PARTY INDEX SAID — ruling 45(a), and the distinction is the ruling.
///
/// `Absent` and `Unreadable` were one `None` and the ingest's bound counted
/// both, so three refused sockets during a node outage recorded a settlement as
/// permanently `unindexed`. "Not indexed by the chain" is a claim ABOUT THE
/// CHAIN; a read we could not perform is not weak evidence for it, it is none.
pub enum PartyLookup {
    /// The chain has an account for this encryption key.
    Found(Vec<u8>),
    /// The chain ANSWERED, and it has no account for this key. The only answer
    /// that may advance the bound.
    Absent,
    /// We could not ask. Says nothing about the chain; never advances the bound.
    Unreadable(String),
}

/// The chain's map from an encryption key to an account key.
///
/// A trait so the ANSWERED-`Absent` path can be driven without a node (C54).
/// Before this, the only way to reach `Absent` in a test was to point at a dead
/// socket — which produced `Unreadable` and, under the defect, was
/// indistinguishable. A test that can only reach a branch through the bug is not
/// a test of that branch.
///
/// No test double lives here: the trait is public and a test writes its own.
pub trait PartyIndex {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    fn account_for(
        &mut self,
        encryption_key: &polymesh_dart::EncryptionPublicKey,
    ) -> impl std::future::Future<Output = Result<PartyLookup>> + Send;
}

/// The real index: the chain, dialled on first need.
pub struct ChainPartyIndex<'a> {
    dial: ChainDial<'a>,
    /// `CHAIN_FAIL_LOOKUP=encryption_key_account` (PR 11, item 11; P1a): the
    /// lookup answers `Unreadable` AFTER the dial succeeds, so the arm
    /// "could not ask; the bound is not spent" is producible by hand.
    fail: bool,
}

impl<'a> ChainPartyIndex<'a> {
    /// The index over `node_ws`; `fail` is `config.lookup_fails("encryption_key_account")`.
    pub fn new(node_ws: &'a str, fail: bool) -> Self {
        Self {
            dial: ChainDial::new(node_ws),
            fail,
        }
    }
}

/// The override's own words, one text: the hand-drive aid, not the chain.
pub fn overridden_lookup(lookup: &str) -> String {
    format!(
        "{lookup}: CHAIN_FAIL_LOOKUP names this lookup — the hand-drive override (P1a), not \
         the chain; the connect succeeded and the lookup was made to fail"
    )
}

/// WHAT THE INDEX ANSWERS ONCE THE NODE IS REACHED, BEFORE IT IS ASKED: the
/// override's `Unreadable`, or `None` — ask the chain. Pure, and the arm a
/// dead socket cannot produce: the gate has no node, so `account_for`'s
/// override arm was reached by no test (the G3 review, tests-guards lens) —
/// the decision is lifted here so it has one, as `withdrawable` takes its
/// override as a parameter. What stays untested under the gate is only that
/// `account_for` consults this after its dial, which the hand drive proves.
pub fn override_after_connect(fail: bool) -> Option<PartyLookup> {
    fail.then(|| PartyLookup::Unreadable(overridden_lookup("EncryptionKeyAccount")))
}

impl PartyIndex for ChainPartyIndex<'_> {
    async fn account_for(
        &mut self,
        encryption_key: &polymesh_dart::EncryptionPublicKey,
    ) -> Result<PartyLookup> {
        let ours = encryption_key.encode();
        let key: crate::polymesh::types::polymesh_dart::bp::keys::EncryptionPublicKey =
            match Decode::decode(&mut &ours[..]) {
                Ok(k) => k,
                // OUR OWN CONVERSION, so this one is not a chain failure — but
                // it is still not the chain saying "no". Unreadable.
                Err(e) => {
                    return Ok(PartyLookup::Unreadable(format!(
                        "the key did not decode: {e}"
                    )))
                }
            };
        let Some(api) = self.dial.get().await else {
            return Ok(PartyLookup::Unreadable(
                "the node could not be reached".into(),
            ));
        };
        // THE OVERRIDE, AFTER THE CONNECT (item 11): "could not ask" with the
        // node reachable — the arm a dead socket cannot produce.
        if let Some(overridden) = override_after_connect(self.fail) {
            return Ok(overridden);
        }
        match api
            .query()
            .confidential_assets()
            .encryption_key_account(key)
            .await
        {
            Ok(Some(k)) => Ok(PartyLookup::Found(k.encode())),
            Ok(None) => Ok(PartyLookup::Absent),
            Err(e) => Ok(PartyLookup::Unreadable(format!(
                "EncryptionKeyAccount was unreadable: {e}"
            ))),
        }
    }
}

/// One leg as the ingest will record it.
///
/// A struct rather than a tuple because it grew a sixth field with ruling 36 and
/// `(i16, Vec<u8>, Vec<u8>, i64, &str, &str)` says nothing about which key is
/// whose — the two `&str`s in particular are the kind of pair that gets
/// transposed silently.
struct LegRow {
    leg_id: i16,
    sender: Vec<u8>,
    receiver: Vec<u8>,
    amount: i64,
    /// `account` or `encryption` — see migration 0045.
    sender_kind: &'static str,
    receiver_kind: &'static str,
}

/// A node connection opened on FIRST NEED and never before.
///
/// Not an `Option<&Api>` passed in from above: the point is that a job whose
/// parties are all ours never opens a socket, and a caller deciding that in
/// advance would have to know the answer the loop is about to compute.
struct ChainDial<'a> {
    node_ws: &'a str,
    opened: Option<Option<Api>>,
}

impl<'a> ChainDial<'a> {
    fn new(node_ws: &'a str) -> Self {
        Self {
            node_ws,
            opened: None,
        }
    }

    /// `None` means the node could not be reached — a wait, never an error.
    /// Dialled at most once per job, success or failure.
    async fn get(&mut self) -> Option<&Api> {
        if self.opened.is_none() {
            let attempt = tokio::time::timeout(Duration::from_secs(20), Api::new(self.node_ws))
                .await
                .map_err(|_| anyhow::anyhow!("connecting to the node timed out"))
                .and_then(|r| r.map_err(anyhow::Error::from));
            self.opened = Some(match attempt {
                Ok(api) => Some(api),
                Err(e) => {
                    eprintln!("  the node is unreachable, treated as a wait: {e:#}");
                    None
                }
            });
        }
        self.opened.as_ref().and_then(|o| o.as_ref())
    }
}

/// Runs an `ingest` job — ruling 29. Records an external settlement's legs.
///
/// # It signs nothing
///
/// A read-and-record job: it resolves party keys, writes legs, and stops. That
/// is why it stands outside the verdict FK gate BY NATURE rather than by
/// exemption — there is no signature here for a verdict to gate. If it ever
/// grows a reason to touch one, that is a finding, not an edit.
///
/// # Idempotent
///
/// Legs already filled is DONE, not an error. The obligation is "this settlement
/// has its legs", not "this job did the filling".
///
/// # It reaches a terminal, honest disposition — ruling 36
///
/// Every path out of here that records legs also records WHAT IT CONCLUDED, in
/// `chain_settlements.ingest_disposition`:
///
/// - `recorded` — every party resolved; the legs carry ACCOUNT keys.
/// - `cleared` — a `SettlementStatusUpdated 03` for this reference is already in
///   the harvest, so the settlement is history rather than live state and
///   nothing further will change it.
/// - `unindexed` — a party did not resolve and the bound is spent. The legs are
///   recorded from what the chain PUBLISHED, carrying the parties' encryption
///   keys, with `*_key_kind` saying which key each column holds.
///
/// THE BOUND IS THE DECISION PROCEDURE, and it is not a shortcut for a question
/// we could have asked. `EncryptionKeyAccount` answers the same `None` to a party
/// registering right now and to one that never will; a node we cannot reach
/// answers nothing at all. Nothing distinguishes them AT THE MOMENT OF READING.
/// So the runner waits `INGEST_PARTY_ATTEMPTS` times and then records what it
/// can see — because the alternative, measured twice at the gate, is a job that
/// defers every thirty seconds for ever, which is honest and useless.
///
/// The bound cannot tell the two apart; the RECORD can. Each deferral prints and
/// stores its own reason, so "the chain said no" and "we could not ask" are
/// distinguishable in `last_error` even though they lead to the same place.
/// HOW MANY TIMES THE INGEST WAITS FOR A PARTY BEFORE CALLING IT UNINDEXED.
///
/// Three, and the reason is the retry cadence rather than a feel. `defer`
/// re-queues at +30 s, so three attempts spans roughly a minute from the first
/// read — about ten testnet blocks at 6 s. A registration in flight is a SINGLE
/// extrinsic: if it has not been indexed ten blocks after we first looked, it is
/// not in flight, it is absent. Three is also the smallest number that can
/// distinguish transient from permanent at all — one cannot wait, two cannot
/// show a trend — and every further attempt buys thirty seconds of the same
/// answer.
///
/// A measurement to revisit at the gate, not a constant to defend.
const INGEST_PARTY_ATTEMPTS: i32 = 3;

async fn run_ingest_job(
    db: &crate::db::ChainDb,
    master: &crate::keys::EnvMasterSeed,
    job: &crate::jobs::Job,
    index: &mut impl PartyIndex,
) -> Result<JobOutcome> {
    let settlement_id: uuid::Uuid = job
        .domain_ref
        .parse()
        .with_context(|| format!("domain_ref {:?} is not a settlement uuid", job.domain_ref))?;
    let tenant = job.tenant_id;

    let existing: i64 = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let n: i64 = sqlx::query_scalar(
                    "select count(*) from chain_settlement_legs where settlement_id = $1",
                )
                .bind(settlement_id)
                .fetch_one(&mut **tx)
                .await
                .context("count the settlement's legs")?;
                Ok(n)
            })
        })
        .await?;
    if existing > 0 {
        println!("  ingest: settlement {settlement_id} already has its legs");
        return Ok(JobOutcome::Done);
    }

    // The harvested `SettlementCreated` is where the legs are — the chain has
    // forgotten them if this settlement has finalized, and the harvest has not.
    let reference: Option<Vec<u8>> = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select settlement_ref from chain_settlements where id = $1",
                )
                .bind(settlement_id)
                .fetch_optional(&mut **tx)
                .await
                .context("read the settlement's reference")?;
                Ok(v)
            })
        })
        .await?;
    let Some(reference) = reference else {
        anyhow::bail!("settlement {settlement_id} is not in tenant {tenant}");
    };

    // KEPT FOR THE SECOND READ. The payload query moves it into its closure.
    let reference_bytes = reference.clone();
    let reference_for_replay = reference.clone();
    let payload: Option<Vec<u8>> = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let v = sqlx::query_scalar(
                    "select payload from chain_events
                      where kind = 'ConfidentialAssets.SettlementCreated'
                        and settlement_ref = $1
                      order by block_number, event_index
                      limit 1",
                )
                .bind(&reference)
                .fetch_optional(&mut **tx)
                .await
                .context("read the harvested SettlementCreated")?;
                Ok(v)
            })
        })
        .await?;
    let Some(payload) = payload else {
        let why = format!(
            "settlement {settlement_id} has no harvested SettlementCreated yet — the watcher \
             has not reached its block, which is early rather than wrong"
        );
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    };

    let seat = {
        use crate::keys::MasterKeySource as _;
        master.confidential(&crate::keys::DerivationLabel::platform_tier0())?
    };
    let catalogue = crate::watcher::seat_catalogue(db).await?;

    // HAS THE CHAIN ALREADY CLOSED IT? Read from OUR harvest, never from
    // storage: the pallet clears a finalized settlement's keys in the same
    // extrinsic, so asking the chain "is this still live" answers "no" for both
    // a settlement that never existed and one that completed. The harvest keeps
    // both, in order, permanently.
    let finalized: bool = db
        .untenanted_transaction(move |tx| {
            Box::pin(async move {
                let n: i64 = sqlx::query_scalar(
                    "select count(*) from chain_events
                      where kind = 'ConfidentialAssets.SettlementStatusUpdated'
                        and settlement_ref = $1
                        and get_byte(payload, octet_length(payload) - 1) = 3",
                )
                .bind(&reference_bytes)
                .fetch_one(&mut **tx)
                .await
                .context("has the chain already finalized this settlement")?;
                Ok(n > 0)
            })
        })
        .await?;

    let legs = crate::watcher::legs_of(&payload)?;
    // THE TWO WAITS, KEPT APART — ruling 45(a). `absent` is the chain answering
    // "no such account"; `unreadable` is our failure to ask. Only the first may
    // ever advance the bound.
    let mut absent: Option<String> = None;
    let mut unreadable: Option<String> = None;
    let mut rows: Vec<LegRow> = Vec::new();
    for (leg_index, raw) in legs.iter().enumerate() {
        let encrypted = <polymesh_dart::LegEncrypted as Decode>::decode(&mut &raw[..])
            .context("a harvested leg did not decode")?;
        let Some(opened) = crate::watcher::try_open_leg(&seat.inner().enc, &catalogue, &encrypted)
        else {
            // A leg of a settlement that spans assets: this one is not in an
            // asset we hold a seat on, so we cannot read it and do not record
            // it. Skipped rather than failed — the settlement is still ours to
            // the extent of the legs we CAN open.
            println!("  ingest: leg {leg_index} opens under none of our seats — not recorded");
            continue;
        };

        let sender_lookup = account_key_for(db, index, tenant, &opened.sender).await?;
        let receiver_lookup = account_key_for(db, index, tenant, &opened.receiver).await?;

        // WHAT THE LEG CARRIES, when the index cannot give us what we custody.
        // Both keys are 32 bytes and the width CHECK cannot tell them apart, so
        // the row says which kind it holds (migration 0045).
        let mut kind_of = |lookup: PartyLookup,
                           published: &polymesh_dart::EncryptionPublicKey,
                           side: &str|
         -> (Vec<u8>, &'static str) {
            match lookup {
                PartyLookup::Found(k) => (k, "account"),
                PartyLookup::Absent => {
                    absent.get_or_insert_with(|| {
                        format!("leg {leg_index}'s {side} is not indexed by the chain")
                    });
                    (published.encode(), "encryption")
                }
                PartyLookup::Unreadable(why) => {
                    unreadable.get_or_insert_with(|| {
                        format!("leg {leg_index}'s {side} could not be looked up — {why}")
                    });
                    (published.encode(), "encryption")
                }
            }
        };
        let (sender, sender_kind) = kind_of(sender_lookup, &opened.sender, "sender");
        let (receiver, receiver_kind) = kind_of(receiver_lookup, &opened.receiver, "receiver");

        rows.push(LegRow {
            leg_id: i16::try_from(leg_index).context("a leg index does not fit a smallint")?,
            sender,
            receiver,
            amount: i64::try_from(opened.amount).context("a leg amount does not fit an i64")?,
            sender_kind,
            receiver_kind,
        });
    }

    // FINALIZED WINS — ruling 45(b). The chain is DONE with this settlement, so
    // no amount of waiting can change who is on it; the legs' key kinds already
    // say what each column holds. Waiting here would defer a settlement whose
    // every remaining fact is already in the harvest, which is the same
    // useless honesty ruling 36 exists to end.
    let disposition = if finalized {
        "cleared"
    } else if let Some(what) = &unreadable {
        // WE COULD NOT ASK, so we have learned nothing about the chain and the
        // bound is untouched (ruling 45(a)). This wait is unbounded on purpose:
        // a node outage must never age into a false statement about a party.
        let why = format!("{what} — could not ask; the bound is not spent");
        println!("  waiting: {why}");
        crate::jobs::defer(db, job, &why).await?;
        return Ok(JobOutcome::Deferred);
    } else if let Some(what) = &absent {
        // THE CHAIN ANSWERED. `absent_reads` is the count, never `deferrals`:
        // a deferral for any other reason must not advance this.
        let attempt = job.absent_reads + 1;
        if attempt < INGEST_PARTY_ATTEMPTS {
            let why = format!(
                "{what} — attempt {attempt} of {INGEST_PARTY_ATTEMPTS}; a settlement can \
                 reach us before `EncryptionKeyAccount` has both, which is early rather \
                 than wrong"
            );
            println!("  waiting: {why}");
            crate::jobs::defer_absent(db, job, &why).await?;
            return Ok(JobOutcome::Deferred);
        }
        println!(
            "  ingest: {what} after {attempt} answers from the chain — recording what it published"
        );
        "unindexed"
    } else {
        "recorded"
    };

    anyhow::ensure!(
        !rows.is_empty(),
        "settlement {settlement_id} yielded no readable leg — the interpreter classified it as \
         ours and this job cannot open any of it, which is a disagreement rather than an \
         empty settlement"
    );

    // ONE TRANSACTION FOR THE LEGS AND THE CONCLUSION. A disposition recorded
    // without its legs, or legs without the disposition that explains what kind
    // of keys they hold, is a half-truth either way.
    let written = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let mut n = 0u64;
                for row in &rows {
                    let r = sqlx::query(
                        "insert into chain_settlement_legs
                             (tenant_id, settlement_id, leg_id, sender_account_key,
                              receiver_account_key, amount, sender_status, receiver_status,
                              mediator_status, sender_key_kind, receiver_key_kind)
                         values ($1, $2, $3, $4, $5, $6, 'pending', 'pending', 'pending',
                                 $7, $8)
                         on conflict (settlement_id, leg_id) do nothing",
                    )
                    .bind(tenant)
                    .bind(settlement_id)
                    .bind(row.leg_id)
                    .bind(&row.sender)
                    .bind(&row.receiver)
                    .bind(row.amount)
                    .bind(row.sender_kind)
                    .bind(row.receiver_kind)
                    .execute(&mut **tx)
                    .await
                    .context("record an external settlement's leg")?;
                    n += r.rows_affected();
                }
                sqlx::query("update chain_settlements set ingest_disposition = $2 where id = $1")
                    .bind(settlement_id)
                    .bind(disposition)
                    .execute(&mut **tx)
                    .await
                    .context("record what the ingest concluded")?;
                // THE REPLAY — F-S5C-1 (PR 10, item 4), in this transaction, after
                // the legs and whatever the disposition: every harvested per-leg
                // event of this reference, through the interpreter's own
                // transition table. A leg write the interpreter made before these
                // rows existed was EARLY; it lands now. Stranger B's leg read
                // `pending` where the chain said `rejected` because this did not.
                let (replayed, _holdings) = crate::interpret::replay_leg_events(
                    tx,
                    tenant,
                    settlement_id,
                    &reference_for_replay,
                )
                .await?;
                Ok((n, replayed))
            })
        })
        .await?;
    let (written, replayed) = written;

    println!(
        "  ingest: settlement {settlement_id} {disposition} with {written} leg(s) — {replayed} \
         harvested leg event(s) replayed"
    );
    Ok(JobOutcome::Done)
}

#[cfg(test)]
mod replica_tests {
    use super::*;
    use crate::keys::{DerivationLabel, MasterKeySource as _};
    use crate::reads::{keys, Recorded, RecordedReads};
    use codec::Encode;

    /// 3(d) — THE REPLICA IS BUILT FROM THE SEAM'S READS, at the finalized head:
    /// the same leaves through the recorded stand-in give the same root as a
    /// tree built directly, and the tree knows the block the chain last
    /// updated it at. With `confirm()` waiting for finality (3(a)), the next
    /// act's replica read this way holds the previous act's leaf.
    #[tokio::test]
    async fn the_replica_is_built_from_the_seams_reads() {
        crate::warm_dart_parameters();
        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let did = [4u8; 32];
        let leaves: Vec<Vec<u8>> = ["r-1", "r-2"]
            .iter()
            .map(|tag| {
                let keys = source
                    .confidential(&DerivationLabel::investor(tag))
                    .unwrap();
                let (state, _) = keys.inner().init_asset_state(3, 0, &did).unwrap();
                state
                    .current_commitment()
                    .unwrap()
                    .as_leaf_value()
                    .unwrap()
                    .encode()
            })
            .collect();

        let mut direct = Replica::new(2).unwrap();
        for l in &leaves {
            direct
                .insert(codec::Decode::decode(&mut &l[..]).unwrap())
                .unwrap();
        }
        direct.set_block_number(77).unwrap();

        let reads = RecordedReads::at(
            25_871_126,
            polymesh_api_client::BlockHash::from_slice(&[7u8; 32]),
        )
        .record(keys::ACCOUNT_TREE_HEIGHT, Recorded::U8(2))
        .record(keys::NEXT_ACCOUNT_LEAF_INDEX, Recorded::U64(2))
        .record(keys::account_leaf(0), Recorded::Bytes(leaves[0].clone()))
        .record(keys::account_leaf(1), Recorded::Bytes(leaves[1].clone()))
        .record(keys::ACCOUNT_TREE_LAST_UPDATE_BLOCK, Recorded::U32(77));
        let replica = build_account_replica(&reads).await.expect("the replica");
        assert_eq!(
            replica.root().unwrap().encode(),
            direct.root().unwrap().encode(),
            "the same leaves, the same root"
        );
    }
}

#[cfg(test)]
mod claim_tests {
    use super::*;
    use crate::reads::{affirmation, keys, settlement, LegParty, Recorded, RecordedReads};

    fn at() -> RecordedReads {
        RecordedReads::at(
            25_871_126,
            polymesh_api_client::BlockHash::from_slice(&[7u8; 32]),
        )
    }

    /// A settlement executed and awaiting its final acts — the state every
    /// retried claim finds, and every counter update but the last.
    fn executed(reference: &[u8; 32]) -> RecordedReads {
        at().record(
            keys::settlement_state(reference),
            Recorded::Bytes(vec![settlement::EXECUTED]),
        )
    }

    /// PR 11, item 6 — THE WITHDRAWAL'S DOOR, through recorded reads: Pending
    /// and the sender Affirmed proceeds; Executed (the receiver's affirmation
    /// changed the state) and an absent settlement are NotPending; a Pending
    /// settlement whose sender never affirmed is SenderNotAffirmed; an
    /// unreadable state is an ERROR ("could not ask"), never Proceed; and the
    /// override `CHAIN_FAIL_LOOKUP=settlement_state` fails the lookup in its
    /// own words after the connect. The mutation named in the commit: the
    /// affirmed check dropped — a never-affirmed leg would be "withdrawn".
    #[tokio::test]
    async fn the_withdrawal_proceeds_only_from_pending_with_the_sender_affirmed() {
        let reference = [0x36u8; 32];
        let pending = |status: u8| {
            at().record(
                keys::settlement_state(&reference),
                Recorded::Bytes(vec![settlement::PENDING]),
            )
            .record(
                keys::leg_affirmation_status(&reference, 0, LegParty::Sender),
                Recorded::U8(status),
            )
        };
        assert_eq!(
            withdrawable(&pending(affirmation::AFFIRMED), false, &reference, 0)
                .await
                .expect("answers"),
            Withdrawable::Proceed
        );
        assert_eq!(
            withdrawable(&pending(affirmation::PENDING), false, &reference, 0)
                .await
                .expect("answers"),
            Withdrawable::SenderNotAffirmed(Some(affirmation::PENDING))
        );
        assert_eq!(
            withdrawable(&executed(&reference), false, &reference, 0)
                .await
                .expect("answers"),
            Withdrawable::NotPending(Some(settlement::EXECUTED))
        );
        let absent = at().record(keys::settlement_state(&reference), Recorded::Absent);
        assert_eq!(
            withdrawable(&absent, false, &reference, 0)
                .await
                .expect("answers"),
            Withdrawable::NotPending(None)
        );
        let unreadable = at().record(
            keys::settlement_state(&reference),
            Recorded::Unreadable("timed out".into()),
        );
        let err = withdrawable(&unreadable, false, &reference, 0)
            .await
            .expect_err("could not ask is never Proceed");
        assert!(format!("{err:#}").contains("timed out"));
        // THE OVERRIDE: after the connect (the reads exist), in its own words.
        let err = withdrawable(&pending(affirmation::AFFIRMED), true, &reference, 0)
            .await
            .expect_err("the override fails the lookup");
        let text = format!("{err:#}");
        assert!(
            text.contains("SettlementState: CHAIN_FAIL_LOOKUP names this lookup"),
            "{text}"
        );
    }

    /// F5 — THE CHAIN SAYS WHEN A PARTY'S LEG IS ALREADY FINAL. A claim retried
    /// after a lost result (#115) whose first attempt landed finds the
    /// receiver's status Finalized on chain; the runner converges instead of
    /// resubmitting a claim the pallet would refuse (`AlreadyFinalized`) and
    /// failing the job over work already done.
    #[tokio::test]
    async fn the_chain_says_when_a_partys_leg_is_already_final() {
        let reference = [0x5au8; 32];
        // While another party's final act is owed, the party's own status says it.
        for (status, expected) in [
            (affirmation::FINALIZED, ChainSays::AlreadyFinal),
            (affirmation::AFFIRMED, ChainSays::Proceed),
            (affirmation::PENDING, ChainSays::Proceed),
        ] {
            let reads = executed(&reference).record(
                keys::leg_affirmation_status(&reference, 0, LegParty::Receiver),
                Recorded::U8(status),
            );
            assert_eq!(
                party_already_final(&reads, &reference, 0, LegParty::Receiver)
                    .await
                    .unwrap(),
                expected,
                "status {status}"
            );
        }
        // No status recorded for the party: nothing is final; proceed.
        let reads = executed(&reference).record(
            keys::leg_affirmation_status(&reference, 0, LegParty::Sender),
            Recorded::Absent,
        );
        assert_eq!(
            party_already_final(&reads, &reference, 0, LegParty::Sender)
                .await
                .unwrap(),
            ChainSays::Proceed
        );
    }

    /// THE LAST PARTY'S ACT PRUNED EVERY STATUS. The pallet's `finalize()`
    /// removes the legs and every `LegAffirmationStatus` and leaves
    /// `SettlementState = Finalized` — a counter update retried after the last
    /// lost result finds no status at all. The state answers, and NO status is
    /// read: none is recorded here, and a read nobody recorded is an error.
    #[tokio::test]
    async fn a_finalized_settlement_is_final_for_every_party_with_no_status_left() {
        let reference = [0x5bu8; 32];
        let reads = at().record(
            keys::settlement_state(&reference),
            Recorded::Bytes(vec![settlement::FINALIZED]),
        );
        assert_eq!(
            party_already_final(&reads, &reference, 0, LegParty::Sender)
                .await
                .unwrap(),
            ChainSays::AlreadyFinal
        );
    }

    /// THE CHAIN COULD NOT BE ASKED — either read: an ERROR, never "proceed".
    /// A blind resubmit is the thing this exists to end.
    #[tokio::test]
    async fn an_unreadable_answer_is_an_error_not_a_proceed() {
        let reference = [0x5cu8; 32];
        let reads = at().record(
            keys::settlement_state(&reference),
            Recorded::Unreadable("timed out".into()),
        );
        let err = party_already_final(&reads, &reference, 0, LegParty::Receiver)
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("timed out"), "{err}");

        let reads = executed(&reference).record(
            keys::leg_affirmation_status(&reference, 0, LegParty::Receiver),
            Recorded::Unreadable("timed out".into()),
        );
        let err = party_already_final(&reads, &reference, 0, LegParty::Receiver)
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("timed out"), "{err}");
    }

    #[test]
    fn the_word_the_runner_prints_is_the_constant() {
        assert_eq!(LEG_FINALIZED, "LEG_FINALIZED");
    }
}

#[cfg(test)]
mod seats_from_keys_tests {
    use super::*;

    /// A seat as `(index, account key, encryption key, mediator, auditor)`.
    type SeatLine = (i16, Option<Vec<u8>>, Vec<u8>, bool, bool);

    fn summary(seats: &[crate::reconcile::Seat]) -> Vec<SeatLine> {
        seats
            .iter()
            .map(|s| {
                (
                    s.index,
                    s.account_key.clone(),
                    s.encryption_key.clone(),
                    s.is_mediator,
                    s.is_auditor,
                )
            })
            .collect()
    }

    /// THE REVIEW'S FINDING 3 (chain chore 7). Every asset of ours — one
    /// platform seat holding both roles at 0 — reads back as that one seat;
    /// an asset of auditors alone reads each key at its position; and an
    /// asset whose mediators the chain no longer pairs with their encryption
    /// keys is REFUSED BY NAME, where the first draft paired them by the two
    /// sets' sort order. The chain holds no pairing to check such a guess
    /// against, so the refusal does not depend on the keys' values.
    #[test]
    fn the_seats_pair_only_where_the_chain_leaves_one_choice() {
        let (m, e) = (vec![0xa1; 32], vec![0xe1; 32]);
        assert_eq!(
            summary(
                &seats_from_keys(7, std::slice::from_ref(&m), std::slice::from_ref(&e))
                    .expect("ours")
            ),
            vec![(0, Some(m.clone()), e.clone(), true, true)],
            "one seat, both roles, index 0 — as `create_asset` registers"
        );

        let auditors = vec![vec![0xe1; 32], vec![0xe2; 32]];
        assert_eq!(
            summary(&seats_from_keys(7, &[], &auditors).expect("auditors alone")),
            vec![
                (0, None, auditors[0].clone(), false, true),
                (1, None, auditors[1].clone(), false, true)
            ],
            "every encryption key an auditor's slot, by its position"
        );

        let mediators = vec![vec![0xa1; 32], vec![0xa2; 32]];
        let enc_keys = vec![vec![0xe1; 32], vec![0xe2; 32]];
        let refused = seats_from_keys(7, &mediators, &enc_keys)
            .expect_err("two mediators are not paired by sort order");
        let words = format!("{refused:#}");
        assert!(
            words.contains("asset 7 holds 2 mediator key(s) and 2 encryption key(s)")
                && words.contains("is not guessed"),
            "{words}"
        );
        assert!(
            seats_from_keys(7, std::slice::from_ref(&m), &enc_keys).is_err(),
            "one mediator among two encryption keys is no less a guess"
        );
    }
}

#[cfg(test)]
mod pass_outcome_tests {
    use super::*;

    /// EXIT CODES ARE THE VERDICT: 0 ok, 3 nothing further. 1 and 2 are anyhow's
    /// and usage's, and neither is produced here.
    #[test]
    fn nothing_further_exits_three_and_work_exits_zero() {
        assert_eq!(exit_code_for_pass(PassOutcome::Interpreted), 0);
        assert_eq!(exit_code_for_pass(PassOutcome::CaughtUp), 3);
        assert_eq!(exit_code_for_drain(DrainOutcome::Ran), 0);
        assert_eq!(exit_code_for_drain(DrainOutcome::Empty), 3);
    }

    /// P35 — the two doors say which table answered.
    #[test]
    fn the_looked_in_line_names_its_door() {
        let s: uuid::Uuid = "00000000-0000-4000-8000-000000000001".parse().unwrap();
        let j: uuid::Uuid = "00000000-0000-4000-8000-000000000002".parse().unwrap();
        let t = uuid::Uuid::nil();
        let by_job = Located {
            settlement_id: s,
            tenant: t,
            looked_in: "chain_jobs",
        };
        assert_eq!(
            by_job.line(j),
            format!("looked in  : chain_jobs — job {j} names settlement {s}")
        );
        let by_settlement = Located {
            settlement_id: s,
            tenant: t,
            looked_in: "chain_settlements",
        };
        assert_eq!(
            by_settlement.line(s),
            format!("looked in  : chain_settlements — settlement {s}")
        );
    }
}

#[cfg(test)]
mod watch_halt_tests {
    use super::*;
    use std::time::Instant;

    /// R-8 (c), chain chore 1 — A HALTED WATCH IS RETRIED ON A LONG BACKOFF,
    /// THE BANNER ONCE, CLEARED BY A SUCCESS. Driven with a clock, no node.
    ///
    /// The watcher halts for good on a gap — a block the node cannot give —
    /// and `serve` used to set a flag and never try again until restarted. A
    /// node that answers "no such block" ONCE for a block it has (a public RPC
    /// at two heads) therefore stopped the watch until someone noticed. The
    /// policy is the fix: quiet between retries, a retry when due, a failed
    /// retry doubling the wait to a bound, a success clearing it.
    #[test]
    fn a_halted_watch_is_retried_on_a_long_backoff_the_banner_once_and_resumed_on_success() {
        let t0 = Instant::now();
        let at = |secs: u64| t0 + Duration::from_secs(secs);
        let mut halt = WatchHalt::new();
        assert_eq!(halt.tick(t0), HaltTick::Watch, "not halted: the watch runs");
        assert_eq!(
            halt.resumed(t0),
            None,
            "nothing to resume when nothing halted"
        );

        // THE HALT — and the banner once.
        assert!(halt.halted(t0), "the first halt prints the banner");
        assert!(
            !halt.halted(at(1)),
            "a halt reported while already halted prints nothing"
        );

        // QUIET until the first retry: five minutes, not the five-second lap.
        assert_eq!(halt.tick(at(5)), HaltTick::Quiet);
        assert_eq!(halt.tick(at(299)), HaltTick::Quiet);
        assert_eq!(
            halt.tick(at(300)),
            HaltTick::Retry {
                halted_for: Duration::from_secs(300)
            },
            "the tick at the first retry tries again"
        );

        // A FAILED RETRY DOUBLES THE WAIT — ten minutes from the failure …
        halt.retry_failed(at(300));
        assert_eq!(halt.tick(at(899)), HaltTick::Quiet);
        assert_eq!(
            halt.tick(at(900)),
            HaltTick::Retry {
                halted_for: Duration::from_secs(900)
            }
        );
        // … then twenty, and twenty is the bound.
        halt.retry_failed(at(900));
        assert_eq!(halt.tick(at(2099)), HaltTick::Quiet);
        assert_eq!(
            halt.tick(at(2100)),
            HaltTick::Retry {
                halted_for: Duration::from_secs(2100)
            }
        );
        halt.retry_failed(at(2100));
        assert_eq!(
            halt.tick(at(3299)),
            HaltTick::Quiet,
            "bounded: twenty minutes, not forty"
        );
        assert_eq!(
            halt.tick(at(3300)),
            HaltTick::Retry {
                halted_for: Duration::from_secs(3300)
            }
        );

        // A SUCCESS CLEARS IT, and says how long the watch was down.
        assert_eq!(halt.resumed(at(3300)), Some(Duration::from_secs(3300)));
        assert_eq!(halt.tick(at(3301)), HaltTick::Watch);

        // AND A LATER HALT IS A NEW ONE: the banner again, the wait back at five.
        assert!(halt.halted(at(4000)), "a new halt prints the banner again");
        assert_eq!(halt.tick(at(4299)), HaltTick::Quiet);
        assert_eq!(
            halt.tick(at(4300)),
            HaltTick::Retry {
                halted_for: Duration::from_secs(300)
            }
        );
    }

    /// CHAIN CHORE 3, ruling 9.3 — THE BANNER ONCE AN HOUR WHILE THE HALT
    /// STANDS, and how long it has stood. Driven with a clock, no node: the
    /// halt's own banner is `halted`'s; `banner_due` is false until the hour,
    /// true at it, and each true moves the hour on; a resume ends it, and a
    /// later halt starts its own hour.
    #[test]
    fn the_banner_is_said_again_once_an_hour_while_the_halt_stands() {
        let t0 = Instant::now();
        let at = |secs: u64| t0 + Duration::from_secs(secs);
        let mut halt = WatchHalt::new();
        assert!(!halt.banner_due(t0), "not halted: no banner");
        assert_eq!(halt.halted_for(t0), None, "not halted: no age");

        assert!(halt.halted(t0), "the halt's own banner");
        assert!(!halt.banner_due(at(1)), "not again a second later");
        assert!(!halt.banner_due(at(3599)), "nor a second before the hour");
        assert!(halt.banner_due(at(3600)), "the hour: the banner again");
        assert!(!halt.banner_due(at(3601)), "and the hour moves on from it");
        assert!(!halt.banner_due(at(7199)));
        assert!(halt.banner_due(at(7200)), "the second hour");
        assert_eq!(halt.halted_for(at(7980)), Some(Duration::from_secs(7980)));

        // A failed retry is not a new halt: the hour runs from the halt.
        halt.retry_failed(at(8000));
        assert!(!halt.banner_due(at(10_799)));
        assert!(
            halt.banner_due(at(10_800)),
            "the third hour, retries notwithstanding"
        );

        assert!(halt.resumed(at(11_000)).is_some());
        assert!(!halt.banner_due(at(14_400)), "resumed: no banner");
        assert_eq!(halt.halted_for(at(14_400)), None, "resumed: no age");

        assert!(halt.halted(at(20_000)), "a new halt");
        assert!(
            !halt.banner_due(at(23_599)),
            "its own hour, not the old one's"
        );
        assert!(halt.banner_due(at(23_600)));
    }

    /// CHAIN CHORE 3, the order §0.3 — THE HALT'S AGE: minutes under an
    /// hour, hours and minutes from an hour, days and hours from a day, whole
    /// units, never rounded up.
    #[test]
    fn a_halts_age_is_minutes_then_hours_and_minutes_then_days_and_hours() {
        for (secs, said) in [
            (0, "0 min"),
            (59, "0 min"),
            (60, "1 min"),
            (59 * 60 + 59, "59 min"),
            (3_600, "1 h 0 min"),
            (2 * 3_600 + 13 * 60 + 59, "2 h 13 min"),
            (23 * 3_600 + 59 * 60 + 59, "23 h 59 min"),
            (86_400, "1 d 0 h"),
            (3 * 86_400 + 4 * 3_600 + 59 * 60, "3 d 4 h"),
        ] {
            assert_eq!(age_words(Duration::from_secs(secs)), said, "{secs} s");
        }
    }

    /// CHAIN CHORE 3, ruling 9.3; addendum 1, J — THE LINE IN FRONT OF EVERY
    /// MINUTE'S REPORT: the age, the block the cursor rests on, and the halt's
    /// text after its `HALTED: ` — the runtime halt of 30 October as the case.
    #[test]
    fn the_halted_line_says_the_age_the_cursor_and_the_halt() {
        let text = crate::watcher::halt_line(26_495_436, 8_001_030, 8_001_020);
        assert_eq!(
            halted_line(Duration::from_secs(2 * 3_600 + 13 * 60), 26_495_435, &text),
            "HALTED 2 h 13 min · the watcher stands at block 26495435 — block 26495436 executed \
             under runtime 8001030 — neither vendored 8001020 nor a proven-compatible prior spec; \
             fix: vendor-metadata against 8001030, prove the roster's layouts, commit both"
        );
        // A text without the prefix is said whole: nothing is cut that is not there.
        assert_eq!(
            halted_line(Duration::from_secs(300), 7, "no prefix here"),
            "HALTED 5 min · the watcher stands at block 7 — no prefix here"
        );
    }
}

#[cfg(test)]
mod settle_verdict_tests {
    use super::*;

    const VERDICT: &str = "00000000-0000-4000-8000-0000000000c4";

    /// CHAIN CHORE 4, R-14 — THE GATEWAY'S DOOR. An approving verdict rides
    /// onto the settlement as it is born, its id and its letter.
    #[test]
    fn an_approving_verdict_is_carried_onto_the_settlement() {
        let params = serde_json::json!({ "verdictId": VERDICT, "outcome": "approved" });
        let carried = settle_verdict(Some(&params)).expect("an approving verdict passes");
        assert_eq!(carried, Some((VERDICT.parse().unwrap(), true)));
    }

    /// A REFUSING VERDICT NEVER BIRTHS A SETTLEMENT: a rejected order raises
    /// none, and a settlement born with a verdict is born cleared — so a settle
    /// job carrying one is not a command anyone wrote, and the run fails as a
    /// defect, by name, rather than birthing a row the ratchet must then hold.
    #[test]
    fn a_refusing_verdict_is_refused_by_name() {
        let params = serde_json::json!({ "verdictId": VERDICT, "outcome": "rejected" });
        let refused = settle_verdict(Some(&params))
            .expect_err("a refusing verdict never births a settlement");
        let said = format!("{refused:#}");
        assert!(
            said.contains("a settle job carries a refusing verdict"),
            "{said}"
        );
        assert!(
            said.contains("a rejected order raises no settlement"),
            "{said}"
        );
    }

    /// NEITHER KEY is a referred order's intent, or one queued before chain
    /// chore 1: no verdict, and the settlement is born without one.
    #[test]
    fn neither_key_passes_as_no_verdict() {
        assert_eq!(settle_verdict(None).expect("no params at all"), None);
        let params = serde_json::json!({ "assetId": "the rest of the intent" });
        assert_eq!(
            settle_verdict(Some(&params)).expect("no verdict keys"),
            None
        );
    }

    /// HALF A VERDICT still fails, as it did before this chore.
    #[test]
    fn half_a_verdict_still_fails() {
        for params in [
            serde_json::json!({ "verdictId": VERDICT }),
            serde_json::json!({ "outcome": "approved" }),
        ] {
            let failed = settle_verdict(Some(&params)).expect_err("half a verdict");
            assert!(
                format!("{failed:#}").contains("half a verdict"),
                "{failed:#}"
            );
        }
    }
}
