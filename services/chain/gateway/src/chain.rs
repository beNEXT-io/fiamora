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
pub async fn build_account_replica(api: &Api) -> Result<Replica> {
    let height = api
        .query()
        .confidential_assets()
        .account_curve_tree_height()
        .await?;
    let next = api
        .query()
        .confidential_assets()
        .next_account_leaf_index()
        .await?;

    let mut tree = Replica::new(height)?;
    for i in 0..next {
        if let Some(leaf) = api.query().confidential_assets().account_leaves(i).await? {
            tree.insert(Decode::decode(&mut &leaf.encode()[..])?)?;
        }
    }

    let update = api
        .query()
        .confidential_assets()
        .account_curve_tree_last_update()
        .await?;
    tree.set_block_number(update.block_number)?;
    println!(
        "  replica: {next} leaves, root at block {}",
        update.block_number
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
#[tokio::main]
pub async fn drain_once() -> Result<()> {
    let config = Config::from_env()?;
    let master = crate::keys::EnvMasterSeed::new(
        std::env::var("CHAIN_MASTER_SEED").context("CHAIN_MASTER_SEED is not set")?,
    );
    let salt = std::env::var("CHAIN_CODE_SALT")
        .context("CHAIN_CODE_SALT is not set — the neutral code generator needs it (C12)")?;
    let db = crate::db::ChainDb::connect(
        &std::env::var("CHAIN_DATABASE_URL").context("CHAIN_DATABASE_URL is not set")?,
    )
    .await?;

    // The heartbeat and the chain-derived status, so the panel the walkthrough
    // reads next has something honest to show. `serve` writes these every cycle;
    // a one-shot drain that skipped them would leave the panel reporting a dead
    // worker immediately after the worker did its job.
    crate::reconcile::record_heartbeat(&db, INSTANCE).await?;

    let job = match crate::jobs::claim(&db, "tokenize").await? {
        Some(job) => job,
        None => {
            // TWO DIFFERENT FACTS, and reporting them as one sent a walkthrough
            // failure to the wrong cause. "Nothing was enqueued" and "another
            // worker already took it" both look like an empty queue from here,
            // and only the second one has an obvious fix.
            let running: i64 = sqlx::query_scalar(
                "select count(*) from chain_jobs where kind = 'tokenize' and state = 'running'",
            )
            .fetch_one(db.untenanted_pool())
            .await
            .unwrap_or(0);
            if running > 0 {
                anyhow::bail!(
                    "no QUEUED tokenize job — but {running} is already running. Another worker \
                     claimed it (is `chain-gateway serve` up?); this drain has nothing to do."
                );
            }
            anyhow::bail!("no queued tokenize job to drain — nothing was enqueued");
        }
    };

    println!("▶ tokenize job {} (attempt {})", job.id, job.attempts);
    match run_tokenize_job(&db, &config, &master, salt.as_bytes(), &job).await {
        Ok(()) => {
            crate::jobs::done(&db, &job).await?;
            println!("  job done");
        }
        Err(e) => {
            let why = format!("{e:#}");
            crate::jobs::failed(&db, &job, &why).await?;
            anyhow::bail!("job failed: {why}");
        }
    }

    match full_status(&config).await {
        Ok(status) => crate::reconcile::record_status(&db, &status).await?,
        Err(e) => eprintln!("  status read failed (the job still completed): {e:#}"),
    }
    Ok(())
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

    let db = crate::db::ChainDb::connect(
        &std::env::var("CHAIN_DATABASE_URL").context("CHAIN_DATABASE_URL is not set")?,
    )
    .await?;

    // THROUGH THE QUEUE, not `chain_assets` directly. That table is tenant-scoped
    // with FORCE RLS, so an untenanted read of it returns zero rows and no error —
    // the silent-empty hazard `db.rs` documents, and the one that made the #110
    // healing pass silently heal nothing. `chain_jobs` is the one table this role
    // may read un-contexted (#103), so the tenant is discovered there first.
    let tenant: uuid::Uuid = sqlx::query_scalar(
        "select tenant_id from chain_jobs where kind = 'tokenize' and domain_ref = $1::text",
    )
    .bind(asset_id.to_string())
    .fetch_optional(db.untenanted_pool())
    .await?
    .with_context(|| format!("no tokenize job for asset {asset_id} — has it been tokenized?"))?;

    let (code, on_chain, supply, entity): (String, Option<i64>, i64, uuid::Uuid) = db
        .with_tenant(tenant, move |tx| {
            Box::pin(async move {
                let row = sqlx::query_as(
                    "select a.code, a.on_chain_asset_id, a.supply, i.legal_entity_id
                       from chain_assets a
                       join chain_issuer_accounts i on i.tenant_id = a.tenant_id
                      where a.asset_id = $1",
                )
                .bind(asset_id)
                .fetch_optional(&mut **tx)
                .await?
                .context(
                    "no chain asset with a recorded issuer account for that domain asset —                      the burst may not have completed",
                )?;
                Ok(row)
            })
        })
        .await?;

    let on_chain = on_chain.context("the chain asset has no on-chain id yet")?;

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
        "Asset under observation: on-chain id **{on_chain}**, code `{code}`, decimals 0.\n\nTokenized supply: **{supply}** — the issuer balance must decrypt to exactly this.\n\n"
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
    println!("Import both at https://testnet-confidential.polymesh.live/ — the issuer balance");
    println!("must decrypt to exactly {supply}. Treat the keys as burned afterwards.");
    Ok(())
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
        &crate::burst::issuer_label_for(Some(&serde_json::json!({
            "legalEntityId": entity.to_string()
        })))?,
    )
    .await?;
    println!("signer    : {}", ctx.signer.address());

    let (asset_id, evidence) = crate::burst::run(&mut ctx, &code, supply, None).await?;

    println!("\n── evidence (C14) ───────────────────────────────");
    for e in &evidence {
        println!("{:<26} {}", e.step, e.subscan());
    }
    println!("\n✓ burst complete — chain asset id {asset_id}, code {code}");
    Ok(())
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
    let issuer_label = crate::burst::issuer_label_for(job.params.as_ref())?;
    anyhow::ensure!(
        supply > 0 && supply <= 100_000_000,
        "supply {supply} is outside the ceiling of 100,000,000 tokens per asset (C13)"
    );

    let chain_asset = crate::reconcile::begin(db, job.tenant_id, asset_id, supply, salt).await?;
    println!(
        "  chain_assets {} — code {}, supply {}, state {}",
        chain_asset.id, chain_asset.code, chain_asset.supply, chain_asset.burst_state
    );

    let mut ctx = crate::burst::BurstContext::open(config, master, &issuer_label).await?;

    crate::reconcile::set_state(
        db,
        job.tenant_id,
        chain_asset.id,
        crate::burst::BurstState::Registering,
    )
    .await?;
    let (on_chain, evidence) = crate::burst::run(
        &mut ctx,
        &chain_asset.code,
        chain_asset.supply as u64,
        chain_asset.on_chain_asset_id.map(|v| v as u32),
    )
    .await?;

    crate::reconcile::record_asset_id(db, job.tenant_id, chain_asset.id, on_chain).await?;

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
    match ctx.issuer_keys.public_key_bytes() {
        Ok((account_key, encryption_key)) => {
            crate::reconcile::record_issuer_account(
                db,
                job.tenant_id,
                legal_entity_id,
                account_key,
                encryption_key,
                ctx.issuer_label.as_str().to_string(),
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

    // NOTARISED AS EACH STEP CONFIRMED (C14). Written after the burst rather than
    // inside it because `burst::run` has no database — it is the chain half, and
    // keeping it that way is what lets the `tokenize` driver run a burst with no
    // Postgres at all.
    for e in &evidence {
        crate::reconcile::record_evidence(db, job.tenant_id, chain_asset.id, e).await?;
    }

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
        println!("    {:<26} {}", e.step, e.subscan());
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
    let db = crate::db::ChainDb::connect(
        &std::env::var("CHAIN_DATABASE_URL").context("CHAIN_DATABASE_URL is not set")?,
    )
    .await?;

    println!("── chain gateway, serving ───────────────────────");
    println!("network : {}", config.network);
    println!("node    : {}", config.node_ws);
    println!("draining chain_jobs every 5s. Ctrl-C to stop.\n");

    // Immediately, so the panel has a report before the first minute elapses.
    let mut last_full_report = std::time::Instant::now() - Duration::from_secs(3600);

    loop {
        // THE PULSE, every cycle. Staleness is how a stopped worker shows on the
        // panel — a heartbeat written only on success would go stale whenever
        // the queue was merely empty, which is the common case and not a fault.
        if let Err(e) = crate::reconcile::record_heartbeat(&db, INSTANCE).await {
            eprintln!("heartbeat failed: {e:#}");
        }

        // The chain-derived half refreshes on a slower cadence: it costs four
        // queries and a replica rebuild, and doing that every five seconds would
        // hammer the node to answer a question about ourselves.
        if last_full_report.elapsed() >= Duration::from_secs(60) {
            match full_status(&config).await {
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
            Ok(n) if n > 0 => println!("requeued {n} job(s) whose backoff elapsed"),
            Ok(_) => {}
            Err(e) => eprintln!("requeue failed: {e:#}"),
        }

        match crate::jobs::claim(&db, "tokenize").await {
            Ok(Some(job)) => {
                println!("\n▶ tokenize job {} (attempt {})", job.id, job.attempts);
                match run_tokenize_job(&db, &config, &master, salt.as_bytes(), &job).await {
                    Ok(()) => {
                        crate::jobs::done(&db, &job).await?;
                        println!("  job done\n");
                    }
                    Err(e) => {
                        // The message, not a stack: `last_error` is read by a
                        // person with psql.
                        let why = format!("{e:#}");
                        eprintln!("  job failed: {why}");
                        crate::jobs::failed(&db, &job, &why).await?;
                    }
                }
            }
            Ok(None) => {}
            Err(e) => eprintln!("claim failed: {e:#}"),
        }

        tokio::time::sleep(Duration::from_secs(5)).await;
    }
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

    // The seats, as the CHAIN holds them. `mediators` is a map of account key →
    // key_index; `auditors` is a set of encryption keys. One key commonly holds
    // both roles at one index, costing one slot rather than two — so the seats
    // are assembled by index and the roles are flags on the slot.
    let mut seats: std::collections::BTreeMap<i16, crate::reconcile::Seat> =
        std::collections::BTreeMap::new();

    for (account_key, key_index) in keys.mediators.iter() {
        let index = i16::from(*key_index);
        let entry = seats
            .entry(index)
            .or_insert_with(|| crate::reconcile::Seat {
                index,
                account_key: None,
                encryption_key: Vec::new(),
                is_mediator: false,
                is_auditor: false,
            });
        entry.account_key = Some(account_key.encode());
        entry.is_mediator = true;
    }

    for (position, enc_key) in keys.enc_keys.iter().enumerate() {
        let index = i16::try_from(position).unwrap_or(0);
        let entry = seats
            .entry(index)
            .or_insert_with(|| crate::reconcile::Seat {
                index,
                account_key: None,
                encryption_key: Vec::new(),
                is_mediator: false,
                is_auditor: false,
            });
        entry.encryption_key = enc_key.encode();
        entry.is_auditor = true;
    }

    // A mediator slot with no encryption key would violate the table's own
    // requirement; the chain always pairs them, and if it ever did not, this is
    // where we would rather find out than at the INSERT.
    let seats: Vec<_> = seats
        .into_values()
        .filter(|s| !s.encryption_key.is_empty())
        .collect();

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
    pub total_supply: i64,
    pub max_seats: Option<i16>,
    pub seats: Vec<crate::reconcile::Seat>,
}

/// This worker's name in `chain_service_status`.
///
/// One row per instance, addressed by name so a second worker takes its own
/// rather than racing for a shared one.
const INSTANCE: &str = "gateway";

/// Everything the service can say about itself and the chain — #108.
///
/// Reads the node, so it is called on a slow cadence and its failure is
/// survivable: the heartbeat keeps ticking, and the chain-derived columns keep
/// their previous values. A stale root-match beside a fresh heartbeat is honest
/// — the worker IS alive, and what it last saw of the chain IS older.
async fn full_status(config: &Config) -> Result<crate::reconcile::ServiceStatus> {
    let api = tokio::time::timeout(Duration::from_secs(20), Api::new(&config.node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {} within 20s", config.node_ws))??;

    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await?
        .context("the node returned no runtime version")?;

    let cached = api
        .query()
        .confidential_assets()
        .cached_dart_parameters()
        .await?
        .context("no DART parameters")?;
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| anyhow::anyhow!("{e:?}"))?;

    let chain_root = api
        .query()
        .confidential_assets()
        .account_curve_tree_current_root()
        .await?
        .context("no published account root")?;

    let tree = build_account_replica(&api).await?;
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
        instance: INSTANCE.to_string(),
        runtime_spec_version: Some(i64::from(runtime.spec_version)),
        dart_rev: Some(crate::version::DART_REV.to_string()),
        last_synced_block: Some(i64::from(chain_root.timestamp.block_number)),
        root_matches: Some(root_matches),
        account_root_age_seconds: Some(account_age),
        asset_root_age_seconds: Some(asset_age),
    })
}

/// Re-attempts the chain readback for bursts that completed without one.
///
/// THE OBLIGATION THE LABEL IMPLIES. "Not yet read back" promises a later
/// attempt; this is that attempt. Without it the promise is decorative, and the
/// panel's supply audit stays permanently one-sided for any asset whose readback
/// happened to fail.
///
/// Untenanted discovery, tenant-scoped writes — the same shape as the drain
/// (#103), and for the same reason: the tenant is a column on the row we have
/// not read yet.
async fn heal_readbacks(db: &crate::db::ChainDb, config: &Config) -> Result<()> {
    use sqlx::Row as _;

    // DISCOVERY GOES THROUGH THE QUEUE, and the first draft did not — it queried
    // `chain_assets` on the untenanted pool and silently found NOTHING, because
    // that table is tenant-scoped with FORCE RLS and #103's widening is
    // `chain_jobs` alone, deliberately. An un-contexted read there is an empty
    // answer, not an error, which is the exact failure shape `db.rs` documents
    // and the reason the healing pass appeared to work while healing nothing.
    //
    // `chain_jobs` IS visible un-contexted, and every completed burst left a
    // `done` row there carrying its tenant. So the queue supplies the tenant,
    // and the asset is read inside it — the same two-step shape the drain uses.
    let tenants = sqlx::query(
        "select distinct tenant_id from chain_jobs where kind = 'tokenize' and state = 'done'",
    )
    .fetch_all(db.untenanted_pool())
    .await
    .context("find tenants with completed bursts")?;

    let mut unhealed: Vec<(uuid::Uuid, uuid::Uuid, i64)> = Vec::new();
    for row in tenants {
        let tenant_id: uuid::Uuid = row.get("tenant_id");
        let found = db
            .with_tenant(tenant_id, move |tx| {
                Box::pin(async move {
                    let rows = sqlx::query(
                        "select id, on_chain_asset_id
                           from chain_assets
                          where burst_state = 'complete'
                            and chain_total_supply is null
                            and on_chain_asset_id is not null
                          limit 25",
                    )
                    .fetch_all(&mut **tx)
                    .await?;
                    Ok(rows
                        .into_iter()
                        .map(|r| {
                            (
                                r.get::<uuid::Uuid, _>("id"),
                                r.get::<i64, _>("on_chain_asset_id"),
                            )
                        })
                        .collect::<Vec<_>>())
                })
            })
            .await?;
        unhealed.extend(
            found
                .into_iter()
                .map(|(id, on_chain)| (id, tenant_id, on_chain)),
        );
    }

    if unhealed.is_empty() {
        return Ok(());
    }
    println!(
        "healing {} asset(s) whose readback never landed",
        unhealed.len()
    );

    let api = Api::new(&config.node_ws).await?;
    for (chain_asset_id, tenant_id, on_chain) in unhealed {
        match read_asset_back(&api, on_chain as u32).await {
            Ok(readback) => {
                crate::reconcile::record_chain_supply(
                    db,
                    tenant_id,
                    chain_asset_id,
                    readback.total_supply,
                    readback.max_seats,
                )
                .await?;
                crate::reconcile::record_seats(db, tenant_id, chain_asset_id, readback.seats)
                    .await?;
                println!("  healed asset {on_chain}");
            }
            // Left unhealed for the next cycle rather than marked failed. The
            // burst succeeded; only the read did not, and a read that fails
            // twice may succeed on the third.
            Err(e) => eprintln!("  asset {on_chain} still unreadable: {e:#}"),
        }
    }
    Ok(())
}
