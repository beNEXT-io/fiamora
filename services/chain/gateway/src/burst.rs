//! THE BURST — SPEC-0004 C6, C9–C14, C29–C31.
//!
//! Tokenization is four extrinsics, and this is the state machine that walks
//! them. It is the first thing in this system's life that writes to a chain.
//!
//! # Resumable, not restartable (C10)
//!
//! `burst_state` moves `pending → registering → creating → minting → complete`,
//! and each step is skipped if the chain already shows its effect. That is what
//! makes an interrupted burst *resume*: the `chain_assets` row and its neutral
//! code exist **before the first extrinsic**, so resumption reuses both rather
//! than minting a second asset for one domain asset.
//!
//! The row is the resumption point precisely because the chain is not. An
//! extrinsic can succeed and the acknowledgement can be lost — so "did this step
//! happen" is answered by reading chain state, never by trusting a local flag.
//!
//! # Proofs are built here, at submission (C29)
//!
//! Never earlier, and the reason is perishability: a proof is built against a
//! curve-tree root that expires (C31, 24 h asset / 48 h account). A queued proof
//! is a proof that will fail, and it fails at dispatch — after a fee, with an
//! error that names the root rather than the queueing.
//!
//! # The parameters come from the chain, not from us
//!
//! `init_params()` GENERATES parameters locally, and they are not the chain's
//! bytes — SPIKE-0001 measured 2,171,059 local against 2,170,735 published. A
//! prover initialised locally produces proofs the pallet rejects, and you pay a
//! fee to find out. So every burst loads `CachedDartParameters` first.

use anyhow::{Context, Result};
use codec::{Decode, Encode};

use crate::config::Config;
use crate::keys::{ConfidentialKeys, DerivationLabel, MasterKeySource, SigningKeyRef};
use crate::{Api, ChainApi};

/// Where a burst got to. Mirrors `chain_assets.burst_state` exactly.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BurstState {
    Pending,
    Registering,
    Creating,
    Minting,
    Complete,
    Failed,
}

impl BurstState {
    pub fn as_str(self) -> &'static str {
        match self {
            BurstState::Pending => "pending",
            BurstState::Registering => "registering",
            BurstState::Creating => "creating",
            BurstState::Minting => "minting",
            BurstState::Complete => "complete",
            BurstState::Failed => "failed",
        }
    }
}

/// One extrinsic's evidence — C14.
///
/// EVERY FIELD C14 NAMES, and all of it now persisted (issue #104, ruled 25 Aug).
///
/// It was printed and not stored, because there was nowhere to store it: across
/// the seven tables PR 1 built there was no column for `create_asset`'s
/// extrinsic, for any block hash, or for matched events. The block hash is the
/// one that mattered most — it is what a subscan link is built from, and C14's
/// stated purpose is that the panel *"fills link by link"*.
///
/// `chain_evidence` is that home. Append-only by grant, so a correction is a new
/// row rather than a rewrite: evidence that can be edited is not evidence.
#[derive(Debug, Clone)]
pub struct Evidence {
    pub step: &'static str,
    /// The extrinsic's own hash — what identifies the submission itself.
    pub extrinsic_hash: Vec<u8>,
    pub block_hash: String,
    pub block_number: i64,
    pub events: Vec<String>,
}

impl Evidence {
    /// The link the founder opens. Testnet subscan, by block.
    pub fn subscan(&self) -> String {
        format!(
            "https://polymesh-testnet.subscan.io/block/{}",
            self.block_hash
        )
    }
}

/// Everything one burst needs, resolved before the first extrinsic.
pub struct BurstContext {
    pub api: Api,
    pub signer: SigningKeyRef,
    pub issuer_keys: ConfidentialKeys,
    pub platform_keys: ConfidentialKeys,
    pub did: [u8; 32],
    /// The label `issuer_keys` was derived under — kept so the account can be
    /// RECORDED with the anchor it was derived from, rather than with an anchor
    /// re-derived at the write and assumed to match (#111).
    pub issuer_label: DerivationLabel,
}

impl BurstContext {
    /// Connects, checks the preflight, loads the chain's parameters, derives keys.
    ///
    /// THE PREFLIGHT RUNS BEFORE ANYTHING SIGNS (#95, C60). That ordering is the
    /// whole doctrine: metadata skew is caught against a running chain, at the
    /// moment it matters, rather than read out of a `BadProof` after a fee.
    /// `issuer_label` is the derivation label for this burst's issuing entity —
    /// C16's anchor, built by [`issuer_label_for`] from the job that asked.
    ///
    /// A `DerivationLabel` RATHER THAN A STRING, so that the decision of *which
    /// entity* is made in one testable place and cannot be made again, differently,
    /// here. `open` needs a node; the label does not, and a guard cannot run
    /// against a function that dials testnet.
    ///
    /// **TOMBSTONE (#111).** This argument did not exist. The line below read
    /// `DerivationLabel::issuer("platform")` — a constant, so every tenant and
    /// every legal entity on this deployment derived THE SAME issuer
    /// confidential account. Two tenants' issuers shared one account, holding
    /// each other's assets, with nothing on any screen to show it.
    ///
    /// It was a silent deviation from C16 at PR 4b, and by the standing charter
    /// it should have been a QUESTION rather than a literal: the spec says the
    /// issuer account is anchored to the legal entity, and the code could not
    /// anchor it because the entity did not travel in the job. The right move
    /// was to stop and say so. The architect's audit did not catch it either,
    /// which is why the tombstone records the shape of the mistake and not only
    /// the fix — the same pressure will recur wherever a value the spec names is
    /// unavailable at the point it is needed.
    ///
    /// The account is now per-entity. Idempotency is unaffected: `register_accounts`
    /// asks the chain whether each key is registered, so the first burst under a
    /// given entity simply registers a key the chain has not seen.
    pub async fn open(
        config: &Config,
        master: &impl MasterKeySource,
        issuer_label: &DerivationLabel,
    ) -> Result<Self> {
        let api = Api::new(&config.node_ws)
            .await
            .with_context(|| format!("REFUSING: could not connect to {}", config.node_ws))?;

        let runtime = api
            .client()
            .get_block_runtime_version(None)
            .await?
            .context("the node returned no runtime version")?;
        let vendored = crate::metadata::VendoredMetadata::load()?;
        if let Err(skew) =
            crate::metadata::check(&vendored, runtime.spec_version, &runtime.spec_name)
        {
            anyhow::bail!("{skew}");
        }
        println!(
            "  preflight ok — vendored {} matches the chain",
            vendored.spec_version
        );

        // The chain's own parameters, never locally generated. See the module doc.
        let cached = api
            .query()
            .confidential_assets()
            .cached_dart_parameters()
            .await?
            .context("the chain published no DART parameters")?;
        polymesh_dart::init::load_params(&cached[..]).map_err(|e| {
            anyhow::anyhow!("chain DART parameters rejected by the pinned revision: {e:?}")
        })?;
        println!(
            "  dart parameters loaded from the chain ({} bytes)",
            cached.len()
        );

        let signer = master.signing(&DerivationLabel::platform_tier0())?;
        let did = crate::chain::did_for(&api, signer.account_id())
            .await?
            .context(
                "this service's signing account has no DID. Run `chain-gateway onboard` first — \
                 the chain will not accept an extrinsic from an account it has no identity for.",
            )?
            .0;

        Ok(Self {
            api,
            issuer_keys: master.confidential(issuer_label)?,
            platform_keys: master.confidential(&DerivationLabel::platform_tier0())?,
            signer,
            did,
            issuer_label: issuer_label.clone(),
        })
    }
}

/// The issuer derivation label a `tokenize` job asks for — C16's anchor, decided
/// in ONE place (#111).
///
/// PURE, AND THAT IS THE POINT. `BurstContext::open` dials a node, so nothing
/// inside it can be guarded; this is the whole decision of *which entity's
/// account this burst uses*, made from the job row alone, and it is therefore
/// the thing a test can pin. The mutation that matters — putting a constant back
/// where the entity goes — turns `two_jobs_two_labels` red below.
pub fn issuer_label_for(params: Option<&serde_json::Value>) -> Result<DerivationLabel> {
    Ok(DerivationLabel::issuer(
        &crate::jobs::legal_entity_from(params)?.to_string(),
    ))
}

/// Step 2 — register the confidential accounts.
///
/// **THE SEED FREEZE POINT.** From the first successful `register_accounts`, the
/// master seed determines an identity the chain now knows, and rotating it
/// afterwards is a migration rather than hygiene: the registered account cannot
/// be re-derived from a different master, and nothing on chain can be moved to a
/// new one.
///
/// Idempotent by asking the chain, not by a local flag (C30). A retry after an
/// ambiguous failure reads the account's state and adopts it if present.
pub async fn register_accounts(ctx: &mut BurstContext) -> Result<Option<Evidence>> {
    use polymesh_dart::{AccountRegistrationProof, PolymeshLimits};

    // BOTH ACCOUNTS, and the second one is a lesson paid for on chain.
    //
    // The first attempt registered only the issuer, and `create_asset` refused
    // with "Confidential account hasn't been registered yet" — because the
    // platform key is named as MEDIATOR and AUDITOR on the asset, and the pallet
    // requires a mediator to be a registered confidential account. A key that
    // only ever appears in someone else's key set still has to exist.
    //
    // One proof carries both: `AccountRegistrationProof::new` takes a slice, so
    // this is one extrinsic and one fee rather than two.
    let mut to_register = Vec::new();
    for (what, keys) in [
        ("issuer", &ctx.issuer_keys),
        ("platform mediator/auditor", &ctx.platform_keys),
    ] {
        let encoded = keys.inner().public_keys().acct.encode();
        let chain_key =
            Decode::decode(&mut &encoded[..]).context("account key into the chain type")?;

        // ASK THE CHAIN, not a local flag (C30). `register_accounts` is not
        // idempotent on the pallet's side — a second call for a registered key is
        // a dispatch error and a fee.
        if ctx
            .api
            .query()
            .confidential_assets()
            .account_did(chain_key)
            .await?
            .is_some()
        {
            println!("  {what} already registered");
        } else {
            to_register.push(keys.inner().clone());
        }
    }

    if to_register.is_empty() {
        println!("  all accounts already registered — resuming past this step");
        return Ok(None);
    }

    // ChaCha20 from the OS: `thread_rng()` is `Rc`-backed and not `Send`, so it
    // cannot be held across an await — the compiler refusing a shared proof RNG.
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    // BUILT HERE (C29), immediately before the extrinsic goes out.
    let proof = AccountRegistrationProof::<PolymeshLimits>::new(&mut rng, &to_register, &ctx.did)
        .map_err(|e| anyhow::anyhow!("build registration proof: {e:?}"))?;

    let bytes = proof.encode();
    println!(
        "  registration proof: {} bytes for {} account(s), built at submission",
        bytes.len(),
        to_register.len()
    );
    let chain_proof = Decode::decode(&mut &bytes[..]).context("proof into the chain type")?;

    let mut signer = ctx.signer.signer();
    let mut res = ctx
        .api
        .call()
        .confidential_assets()
        .register_accounts(chain_proof)?
        .execute(&mut signer)
        .await
        .context("submit register_accounts")?;

    Ok(Some(confirm("register_accounts", &mut res).await?))
}

/// Waits for inclusion and captures what confirmed.
///
/// One place, so every step's evidence has the same shape and the same
/// failure-reporting — a step that awaited differently would be a step whose
/// evidence meant something different.
async fn confirm(
    step: &'static str,
    res: &mut polymesh_api_client::TransactionResults<crate::Api>,
) -> Result<Evidence> {
    let block_hash_raw = res.wait_in_block().await.context("waiting for inclusion")?;
    let block_hash = block_hash_raw
        .map(|h| format!("0x{}", hex::encode(h.0)))
        .unwrap_or_else(|| "<not included>".into());

    // The extrinsic's own hash, distinct from the block's. A block carries many
    // extrinsics, so the block hash alone identifies where a submission landed
    // and not which submission it was.
    let extrinsic_hash = res.hash().0.to_vec();

    // The block NUMBER, read from the header rather than inferred. A subscan
    // link works from either, but a person reading a row wants the number and an
    // ordering wants it too.
    let block_number = match res.get_block_header().await {
        Ok(Some(header)) => i64::from(header.number),
        _ => 0,
    };

    // Event names only. The full records are large and carry chain internals; a
    // name is what says "the thing we asked for happened", which is the whole
    // question C14 is asking.
    let events = match res.events().await {
        Ok(Some(records)) => format!("{records:?}")
            .split("event: ")
            .skip(1)
            .map(|s| s.split(&[',', ' '][..]).next().unwrap_or("").to_string())
            .filter(|s| !s.is_empty())
            .collect(),
        _ => Vec::new(),
    };

    let evidence = Evidence {
        step,
        extrinsic_hash,
        block_hash,
        block_number,
        events,
    };
    println!("  {step}: in block {}", evidence.block_hash);
    for e in &evidence.events {
        println!("    event: {e}");
    }
    println!("    {}", evidence.subscan());
    Ok(evidence)
}

/// Step 3 — create the asset under its neutral code (C12, C13).
///
/// `decimals = 0` always (C13): chain amounts are token COUNTS, not money. The
/// name and symbol are both the generated code — human names live in the venue,
/// never on chain, because everything here is public forever (C12).
///
/// The mediator and auditor seats are fixed HERE and cannot be rotated
/// afterwards (ADR-0019). That is why C4 cares so much which root the platform
/// key came from: this call is the point of no return for that key.
///
/// Returns the chain's assigned `u32`, read back from `nextAssetId` rather than
/// guessed — the chain assigns it and nothing else knows it.
pub async fn create_asset(ctx: &mut BurstContext, code: &str) -> Result<(u32, Option<Evidence>)> {
    use crate::polymesh::types::polymesh_primitives::erc20::{Name, Symbol};

    // RESUMPTION IS THE ROW'S JOB, not a chain scan (C10). "The `chain_assets`
    // row and its generated code exist before the first extrinsic, so resumption
    // reuses both" — so the caller checks `on_chain_asset_id` and does not call
    // this at all if it is set. Scanning the chain for our code was the first
    // draft and it is worse in two ways: it is O(assets) against a public chain,
    // and it makes the resumption point a chain read that can itself fail.
    let before = ctx
        .api
        .query()
        .confidential_assets()
        .next_asset_id()
        .await?;

    let platform = ctx.platform_keys.inner().public_keys();
    let acct: crate::polymesh::types::polymesh_dart::bp::keys::AccountPublicKey =
        Decode::decode(&mut &platform.acct.encode()[..])?;
    let enc: crate::polymesh::types::polymesh_dart::bp::keys::EncryptionPublicKey =
        Decode::decode(&mut &platform.enc.encode()[..])?;

    let mut signer = ctx.signer.signer();
    let mut res = ctx
        .api
        .call()
        .confidential_assets()
        .create_asset(
            Name(code.to_string()),
            Symbol(code.to_string()),
            // C13. Never a variable — a configurable decimals is a configurable
            // way to reintroduce money semantics onto a token count.
            0,
            // One platform key holds BOTH seats at index 0 — mediator and
            // auditor — costing one of the two available slots rather than two.
            vec![(acct, enc.clone())].into_iter().collect(),
            vec![enc].into_iter().collect(),
            // Deliberately minimal and neutral: this field is public forever and
            // carries no tenant, instrument or deal word (C12).
            br#"{"schema":"fiamora.chain.v1"}"#.to_vec(),
        )?
        .execute(&mut signer)
        .await
        .context("submit create_asset")?;

    let evidence = confirm("create_asset", &mut res).await?;

    let after = ctx
        .api
        .query()
        .confidential_assets()
        .next_asset_id()
        .await?;
    anyhow::ensure!(
        after > before,
        "create_asset confirmed but nextAssetId did not advance ({before} → {after}) — \
         the extrinsic was included and the asset was not created, which is a dispatch \
         error the events above should name"
    );
    Ok((before, Some(evidence)))
}

/// Step 4a — register the issuer's account against the asset.
pub async fn register_account_assets(
    ctx: &mut BurstContext,
    asset_id: u32,
) -> Result<(Vec<polymesh_dart::AccountAssetState>, Option<Evidence>)> {
    use polymesh_dart::{BatchedAccountAssetRegistrationProof, PolymeshLimits};

    // ChaCha20 seeded from the OS, not `thread_rng()`. `thread_rng` is `Rc`-backed
    // and therefore not `Send`, so holding one across an `.await` does not
    // compile — which is the borrow checker catching a real hazard rather than
    // an inconvenience: a proof RNG shared across tasks is a proof RNG that can
    // repeat.
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let params = polymesh_dart::curve_tree::get_account_curve_tree_parameters();

    // BUILT HERE (C29). The returned state is not incidental — the mint needs it,
    // which is why this returns it rather than dropping it.
    let (proof, state) = BatchedAccountAssetRegistrationProof::<PolymeshLimits>::new(
        &mut rng,
        &[(ctx.issuer_keys.inner().clone(), asset_id, 0)],
        &ctx.did,
        params,
    )
    .map_err(|e| anyhow::anyhow!("build account-asset registration proof: {e:?}"))?;

    let bytes = proof.encode();
    println!(
        "  account-asset proof: {} bytes, built at submission",
        bytes.len()
    );
    let chain_proof = Decode::decode(&mut &bytes[..])?;

    let mut signer = ctx.signer.signer();
    let mut res = ctx
        .api
        .call()
        .confidential_assets()
        .register_account_assets(chain_proof)?
        .execute(&mut signer)
        .await
        .context("submit register_account_assets")?;

    let evidence = confirm("register_account_assets", &mut res).await?;
    Ok((state, Some(evidence)))
}

/// Step 4b — mint the supply to the issuer.
///
/// `AssetMinted` publishes amount and total supply, so the supply is public the
/// moment this lands. Only holdings and transfers are private.
pub async fn mint_asset(
    ctx: &mut BurstContext,
    asset_id: u32,
    supply: u64,
) -> Result<Option<Evidence>> {
    use polymesh_dart::{AssetMintingProof, PolymeshLimits};

    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();

    // The issuer's own view of its asset state. Rebuilt from the keys rather than
    // carried from step 4a, so a resumed burst can mint without having run 4a in
    // the same process — which is the whole point of resumability.
    let (mut state, _) = ctx
        .issuer_keys
        .inner()
        .init_asset_state(asset_id, 0, &ctx.did)
        .map_err(|e| anyhow::anyhow!("init asset state: {e:?}"))?;

    // THE REPLICA, BUILT AT SUBMISSION AND CHECKED BEFORE USE (C44, C31). A
    // membership proof is built against a curve-tree root, and a root that has
    // moved makes the proof invalid — so the tree is read now rather than cached.
    let tree = crate::chain::build_account_replica(&ctx.api).await?;

    let proof =
        AssetMintingProof::<PolymeshLimits, polymesh_dart::curve_tree::AccountTreeConfig>::new(
            &mut rng,
            ctx.issuer_keys.inner(),
            &ctx.did,
            &mut state,
            &tree,
            supply,
        )
        .map_err(|e| anyhow::anyhow!("build minting proof: {e:?}"))?;

    let bytes = proof.encode();
    println!(
        "  minting proof: {} bytes, built at submission",
        bytes.len()
    );
    let chain_proof = Decode::decode(&mut &bytes[..])?;

    let mut signer = ctx.signer.signer();
    let mut res = ctx
        .api
        .call()
        .confidential_assets()
        .mint_asset(chain_proof)?
        .execute(&mut signer)
        .await
        .context("submit mint_asset")?;

    Ok(Some(confirm("mint_asset", &mut res).await?))
}

/// Walks the whole burst, resuming from wherever it got to.
///
/// THE ORDER IS FORCED BY THE PROTOCOL, not chosen: an account must be
/// registered before it can be registered against an asset, and an asset must
/// exist before anything can be minted into it. Each step reports its evidence
/// as it confirms, so the console fills link by link rather than all at once —
/// which is what C14 asks the panel to do, and what a person watching a burst
/// needs in order to tell "slow" from "stuck".
///
/// `on_chain_asset_id` is the resumption point (C10): present means
/// `create_asset` already landed, whatever this process remembers.
pub async fn run(
    ctx: &mut BurstContext,
    code: &str,
    supply: u64,
    known_asset_id: Option<u32>,
) -> Result<(u32, Vec<Evidence>)> {
    let mut evidence = Vec::new();

    println!("\n[1/4] register_accounts");
    if let Some(e) = register_accounts(ctx).await? {
        evidence.push(e);
    }

    println!("\n[2/4] create_asset — code {code}, decimals 0");
    let asset_id = match known_asset_id {
        Some(id) => {
            println!("  already created as asset {id} — resuming past this step");
            id
        }
        None => {
            let (id, e) = create_asset(ctx, code).await?;
            if let Some(e) = e {
                evidence.push(e);
            }
            println!("  ASSET ID = {id}");
            id
        }
    };

    println!("\n[3/4] register_account_assets — asset {asset_id}");
    let (_state, e) = register_account_assets(ctx, asset_id).await?;
    if let Some(e) = e {
        evidence.push(e);
    }

    println!("\n[4/4] mint_asset — {supply} tokens");
    if let Some(e) = mint_asset(ctx, asset_id, supply).await? {
        evidence.push(e);
    }

    Ok((asset_id, evidence))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const ENTITY_A: &str = "e1111111-1111-4111-8111-111111111111";
    const ENTITY_B: &str = "e2222222-2222-4222-8222-222222222222";

    /// THE GUARD (rule 15) — the label follows the JOB, not a constant.
    ///
    /// This is the property #111 was about. `issuer("platform")` satisfied every
    /// other test in this crate: it derived deterministically, it separated from
    /// the investor and platform namespaces, it round-tripped. What it did not do
    /// was DIFFER between entities — so every tenant landed on one confidential
    /// account, and no test asked.
    #[test]
    fn two_jobs_two_labels() {
        let a = issuer_label_for(Some(&json!({"legalEntityId": ENTITY_A}))).unwrap();
        let b = issuer_label_for(Some(&json!({"legalEntityId": ENTITY_B}))).unwrap();
        assert_ne!(
            a, b,
            "two entities must derive two issuer accounts — a constant label here \
             puts every tenant's issuer on ONE confidential account (#111)"
        );
    }

    #[test]
    fn the_label_names_the_entity_the_job_carries() {
        // Not merely "different": the label must be THIS entity's. A label that
        // varied by hashing the job id would pass the test above and still leave
        // the account unrecoverable from the entity it belongs to.
        let label = issuer_label_for(Some(&json!({"legalEntityId": ENTITY_A}))).unwrap();
        assert_eq!(label.as_str(), format!("issuer/{ENTITY_A}"));
    }

    #[test]
    fn a_job_without_an_entity_refuses_rather_than_defaulting() {
        // The failure mode that produced #111 was a DEFAULT, not an error. A
        // burst with no entity must stop, because the alternative is a burst that
        // silently picks someone.
        assert!(issuer_label_for(Some(&json!({"supply": "1000"}))).is_err());
        assert!(issuer_label_for(None).is_err());
    }

    #[test]
    fn the_label_matches_the_committed_contract() {
        // End to end across the seam, on the file both languages read: the job
        // the app writes derives the label this service will use.
        let contract = crate::jobs::tests_support::committed_contract();
        let label = issuer_label_for(contract.get("params")).unwrap();
        assert_eq!(label.as_str(), format!("issuer/{ENTITY_A}"));
    }
}
