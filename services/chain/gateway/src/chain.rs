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
type Replica = ProverCurveTree<
    ACCOUNT_TREE_L,
    ACCOUNT_TREE_M,
    AccountTreeConfig,
    CurveTreeMemoryBackend<ACCOUNT_TREE_L, ACCOUNT_TREE_M, AccountTreeConfig>,
    polymesh_dart::Error,
>;

/// What `chain-info` reports. The founder checkpoint, in one struct.
pub struct ChainInfo {
    pub spec_version: u32,
    pub dart_rev: &'static str,
    pub metadata_source: &'static str,
    pub root_matches: bool,
    pub leaves: u64,
    pub account_root_age: Duration,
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

    // The chain's own DART parameters, loaded before any tree work. Loading
    // these against the wrong revision is where `InvalidProof` starts.
    let cached = api
        .query()
        .confidential_assets()
        .cached_dart_parameters()
        .await
        .context("REFUSING: could not read cached DART parameters")?
        .context("REFUSING: the chain published no DART parameters")?;
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| {
        anyhow::anyhow!(
            "REFUSING: chain DART parameters rejected by the pinned \
             revision ({DART_REV}) — this is the version-skew signature: {e:?}"
        )
    })?;
    println!(
        "dart params    : {} bytes, accepted by the pinned revision",
        cached.len()
    );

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
fn age_from_moment(now_ms: u64, root_ms: u64) -> Duration {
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
