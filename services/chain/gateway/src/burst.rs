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
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Pending,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Registering,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Creating,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Minting,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Complete,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Failed,
}

impl BurstState {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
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
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub step: &'static str,
    /// The extrinsic's own hash — what identifies the submission itself.
    pub extrinsic_hash: Vec<u8>,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub block_hash: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub block_number: i64,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub events: Vec<String>,
}

impl Evidence {
    /// THE INCLUSION LINE — P38, on the model of `sender-affirm`: block NUMBER
    /// and extrinsic hash, the two coordinates a person needs to find the act
    /// on chain without following a link. One home, because it was four inline
    /// copies and four runners that printed only a block-hash URL.
    ///
    /// `block_number` is `0` when the header read after inclusion failed (see
    /// `confirm`); a line that printed `block 0` would be a fabricated fact, so
    /// that case says what was not read instead.
    /// `final at block N, extrinsic 0x…` — the FINALIZED block (PR 10, 3(a)):
    /// the line a runner prints when its act is done, and done means final.
    pub fn final_at(&self) -> String {
        if self.block_number == 0 {
            return format!(
                "final (block number not read), extrinsic 0x{}",
                hex::encode(&self.extrinsic_hash)
            );
        }
        format!(
            "final at block {}, extrinsic 0x{}",
            self.block_number,
            hex::encode(&self.extrinsic_hash)
        )
    }

    /// The link the founder opens. Testnet subscan, BY BLOCK NUMBER (PR 10,
    /// 3(c)): a number resolves on the witness once finality has passed,
    /// always; the hash is our claim, printed beside it to compare — a hash
    /// recorded at inclusion named a block the chain abandoned (F-S6-1).
    pub fn subscan(&self) -> String {
        format!(
            "https://polymesh-testnet.subscan.io/block/{}",
            self.block_number
        )
    }
}

/// Everything one burst needs, resolved before the first extrinsic.
pub struct BurstContext {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub api: Api,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub signer: SigningKeyRef,
    /// THE CONFIDENTIAL ACCOUNT THIS JOB IS ABOUT — the issuer's for a
    /// `tokenize`, the investor's for a `provision_investor_account` (C7).
    ///
    /// Named for its ROLE IN THE JOB rather than for one caller. It was
    /// `issuer_keys` while tokenize was the only job that opened a context, and
    /// PR 7 gives the same machinery a second subject: registering an investor's
    /// account is `register_accounts` with a different key, not a second
    /// mechanism. Renaming rather than forking is the charter's instruction, and
    /// leaving it called `issuer_keys` while it held an investor's would be a
    /// name that lies at exactly the point where a mistake costs a wrong account.
    pub subject_keys: ConfidentialKeys,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub platform_keys: ConfidentialKeys,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub did: [u8; 32],
    /// The label `subject_keys` was derived under — kept so the account can be
    /// RECORDED with the anchor it was derived from, rather than with an anchor
    /// re-derived at the write and assumed to match (#111).
    pub subject_label: DerivationLabel,
}

impl BurstContext {
    /// Connects, checks the preflight, loads the chain's parameters, derives keys.
    ///
    /// THE PREFLIGHT RUNS BEFORE ANYTHING SIGNS (#95, C60). That ordering is the
    /// whole doctrine: metadata skew is caught against a running chain, at the
    /// moment it matters, rather than read out of a `BadProof` after a fee.
    /// `subject_label` is the derivation label for this burst's issuing entity —
    /// C16's anchor, built by [`subject_label_for`] from the job that asked.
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
        subject_label: &DerivationLabel,
    ) -> Result<Self> {
        let api = Api::new(&config.node_ws)
            .await
            .with_context(|| format!("REFUSING: could not connect to {}", config.node_ws))?;

        let runtime = named(
            READ_RUNTIME_VERSION,
            api.client().get_block_runtime_version(None),
        )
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
        let cached = named(
            READ_DART_PARAMETERS,
            api.query().confidential_assets().cached_dart_parameters(),
        )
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
            .await
            .with_context(|| format!("{READ_SIGNER_DID} — no extrinsic was submitted"))?
            .context(
                "this service's signing account has no DID. Run `chain-gateway onboard` first — \
                 the chain will not accept an extrinsic from an account it has no identity for.",
            )?
            .0;

        Ok(Self {
            api,
            subject_keys: master.confidential(subject_label)?,
            platform_keys: master.confidential(&DerivationLabel::platform_tier0())?,
            signer,
            did,
            subject_label: subject_label.clone(),
        })
    }
}

/// What the burst tells its caller AS EACH STEP CONFIRMS — the C10 repair (#113).
///
/// # Why a callback and not a return value
///
/// `burst::run` used to hand everything back at the end, and the caller wrote it
/// all down then. That is fine when the burst succeeds and catastrophic when it
/// does not: `create_asset` mints an id that exists on chain from that moment,
/// and a failure at step 3 discarded it. The next attempt saw no id, called
/// `create_asset` again and made a SECOND asset — reproduced on testnet as
/// assets 14 and 16, both carrying the same neutral code.
///
/// **The id cannot be recovered by asking the chain.** On-chain codes are not
/// unique — the pallet lets two assets share a name and symbol, which is exactly
/// what the duplicate proved — so there is no query that maps our code back to
/// one asset id. It has to be REMEMBERED at the moment it is issued.
///
/// # Why the burst still has no database
///
/// `run` takes something that knows how to persist rather than something to
/// persist into. The chain half stays chain-only — which is what lets a burst be
/// driven with no Postgres at all (`NoProgress`) — and the database half stays in
/// `chain.rs`, inside `with_tenant`, where every other write in this service is.
///
/// # On `async fn` in a trait
///
/// Clippy warns that a public async trait cannot express auto-trait bounds on
/// its returned futures — a caller cannot demand `Send`. That matters when the
/// futures are spawned onto a work-stealing runtime; it does not here. The only
/// implementations are in this crate, and `burst::run` awaits them inline on the
/// task that is already driving the burst, so nothing ever needs to move one
/// across threads. Allowed with the reason rather than boxed to satisfy a lint
/// whose hazard is absent.
#[allow(async_fn_in_trait)]
pub trait BurstProgress {
    /// The chain has issued an asset id. MUST be durable before the next
    /// extrinsic is built: everything after this point can fail, and this is the
    /// one fact that cannot be re-derived.
    async fn asset_created(&mut self, asset_id: u32) -> Result<()>;

    /// One extrinsic confirmed — C14, "written as each confirms".
    ///
    /// Also durability rather than tidiness. Evidence used to be written after
    /// the whole burst returned, so a resumed burst recorded only the steps its
    /// LAST attempt ran: create and register were skipped as already-done, and
    /// the asset ended up with two evidence rows describing a four-extrinsic
    /// burst. The rows are append-only (rule 3), so a genuinely repeated step
    /// appends a second row, which is honest — it was a second extrinsic.
    async fn step_confirmed(&mut self, evidence: &Evidence) -> Result<()>;

    /// The burst has entered a state — `chain_assets.burst_state`, written from
    /// INSIDE `run` at the step boundary that makes it true (PR 10, item 6, 5(b)).
    ///
    /// The runner used to write `registering` before `run` and `complete` after
    /// it, and nothing in between: a burst that died at any step, and a burst
    /// whose `create_asset` had landed, both read `registering` — the second with
    /// an asset id beside it. `Step::entering` names the state each step enters;
    /// `run` announces it before the step runs, so the row says what the burst
    /// is doing while it does it.
    async fn state(&mut self, state: BurstState) -> Result<()>;
}

/// For callers with nothing to persist into — the by-hand `tokenize` driver.
///
/// NOT A DEFAULT IMPLEMENTATION ON THE TRAIT. A default would mean a caller that
/// forgot to persist compiled and silently reintroduced #113; this way the
/// choice to remember nothing has to be written down.
pub struct NoProgress;

impl BurstProgress for NoProgress {
    async fn asset_created(&mut self, _asset_id: u32) -> Result<()> {
        Ok(())
    }
    async fn step_confirmed(&mut self, _evidence: &Evidence) -> Result<()> {
        Ok(())
    }
    async fn state(&mut self, _state: BurstState) -> Result<()> {
        Ok(())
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
pub fn subject_label_for(params: Option<&serde_json::Value>) -> Result<DerivationLabel> {
    Ok(DerivationLabel::issuer(
        &crate::jobs::legal_entity_from(params)?.to_string(),
    ))
}

/// The investor derivation label a `provision_investor_account` job asks for —
/// C7, and the Q4 ruling's structured shape.
///
/// # The label
///
/// `investor/<participation-uuid>`, canonical lowercase-hyphenated. Anchored to
/// the PARTICIPATION, which is C7's granularity: one confidential account per
/// (tenant, marketplace, user), so the blast radius of one compromised account is
/// one investor in one venue. Structured rather than an opaque counter (Q4), and
/// the same string is stored in `chain_investor_accounts.derivation_label`, so an
/// operator recovering an account can see what it was for without a lookup table.
///
/// PARSED AS A UUID, NOT PASSED THROUGH AS TEXT — the same reason
/// `legal_entity_from` parses: a label IS a key, and `investor/E1111…` derives a
/// different confidential account from `investor/e1111…`. Two spellings of one
/// participation would be two accounts, each holding assets the other cannot
/// see, discovered only on chain.
///
/// # Why it mirrors `subject_label_for`
///
/// Same shape, same guard ladder, deliberately. #111 was a constant sitting where
/// an anchor belonged, and every other test in that crate passed while every
/// tenant shared one issuer account. The lesson is structural now: the decision
/// of WHICH account a job uses lives in exactly one pure function per class, and
/// each has a test asserting two different jobs get two different labels.
///
/// It sources from `domain_ref` rather than `params` because for this job the
/// participation IS the domain reference — the outbox already carries it as the
/// row's identity, and putting it in `params` as well would be two copies of one
/// fact in one row.
pub fn investor_label_for(domain_ref: &str) -> Result<DerivationLabel> {
    let participation: uuid::Uuid = domain_ref.parse().with_context(|| {
        format!(
            "domain_ref {domain_ref:?} is not a uuid — a provision_investor_account job is \
             keyed on the participation, and the label is derived from it (C7)"
        )
    })?;
    Ok(DerivationLabel::investor(&participation.to_string()))
}

/// A CHAIN READ, NAMED — 22g.3. A runner's read that times out used to say
/// only `Jsonrpsee error: Request timeout`; the claim's connect failure said
/// which socket, the sender-affirm's read one step later said nothing. Every
/// read inside a runner goes through here with its name, and — because every
/// such read precedes the submit — the line says that no extrinsic was
/// submitted, which is the fact an operator reading a failed job needs first.
pub async fn named<T, E>(
    what: impl std::fmt::Display,
    read: impl std::future::Future<Output = std::result::Result<T, E>>,
) -> Result<T>
where
    E: std::error::Error + Send + Sync + 'static,
{
    read.await
        .with_context(|| format!("{what} — no extrinsic was submitted"))
}

/// The names of the reads the dead-socket drill meets first (22g.3's test).
pub const READ_RUNTIME_VERSION: &str = "reading the runtime version";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_DART_PARAMETERS: &str = "reading the chain's DART parameters";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_SIGNER_DID: &str = "reading the signing account's DID";
/// `named` for a read that comes through the seam — an `anyhow` future, which
/// `named`'s `E: std::error::Error` bound does not admit. Same sentence: the
/// read is named, and nothing went out.
pub async fn named_read<T>(
    what: impl std::fmt::Display,
    read: impl std::future::Future<Output = Result<T>>,
) -> Result<T> {
    read.await
        .with_context(|| format!("{what} — no extrinsic was submitted"))
}

/// The asset root read, named (22g.3).
pub const READ_ASSET_ROOT: &str = "reading the asset tree's current root";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_TREE_HEIGHT: &str = "reading the account tree's height";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_NEXT_LEAF: &str = "reading the account tree's next leaf index";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_TREE_UPDATE: &str = "reading the account tree's last update";
#[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
pub const READ_SETTLEMENT_LEG: &str = "reading the settlement leg";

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
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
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
        ("issuer", &ctx.subject_keys),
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

    let call = ctx
        .api
        .call()
        .confidential_assets()
        .register_accounts(chain_proof)?;
    let mut res = submit(ctx, "register_accounts", call).await?;

    Ok(Some(
        confirm(&ctx.api, "register_accounts", &mut res).await?,
    ))
}

/// THE WORDS FOR WHAT POLYMESH 8002000 CAN REFUSE (chain chore 7, stop 5).
///
/// The six errors v8.2.0 adds that a flow of ours can meet, each by the name
/// the chain gives it and in plain English. They are a GLOSS: appended to the
/// refusal's own words (the error's first doc line) for the person reading a
/// job's record, and never branched on — a refusal is a refusal and backs off
/// as one, whatever its name (see `SubmitFailure`). A job that meets
/// `MissingRequiredClaim` — the one the upgrade day itself may show, before
/// Polymesh installs the roles' claims on Testnet — fails as any refusal does;
/// it is not a new state.
///
/// The names are checked against the vendored metadata by a test, so a
/// re-vendor that renames or drops one is red rather than a gloss that never
/// fires.
pub const REFUSAL_WORDS: [(&str, &str); 6] = [
    (
        "ConfidentialAssets.MissingRequiredClaim",
        "Polymesh requires a role claim — for creating a confidential asset, acting as mediator \
         or acting as auditor — that an identity in this call does not hold: the issuer's for \
         creating the asset, the platform seat's for mediating and auditing",
    ),
    (
        "ConfidentialAssets.AssetIsFrozen",
        "the asset is frozen, and no new settlement in it can be made until it is unfrozen",
    ),
    (
        "ConfidentialAssets.AssetFrozenByRoot",
        "the asset was frozen by Polymesh's root authority, and only that authority can change it",
    ),
    (
        "ConfidentialAssets.MissingLegMediators",
        "the chain holds no mediators for this leg, so it cannot check a mediator's affirmation \
         of it",
    ),
    (
        "ConfidentialAssets.SettlementLegCountMismatch",
        "the proof was built for a different number of legs than the settlement holds",
    ),
    (
        "ConfidentialAssets.EncryptionKeyMismatch",
        "an encryption key in the proof is not the one the chain has registered for that account",
    ),
];

/// The refusal's own words, with the plain English for it where there is one.
pub fn with_refusal_words(reason: String, error: &impl polymesh_api_client::EnumInfo) -> String {
    match REFUSAL_WORDS
        .iter()
        .find(|(name, _)| *name == error.as_name())
    {
        Some((name, words)) => format!("{reason} — {name}: {words}"),
        None => reason,
    }
}

/// EVERY SUBMISSION GOES THROUGH HERE — the #113 half-ii instrument.
///
/// Four steps submit extrinsics, and instrumenting them one at a time would be
/// rule 9's fourth copy before it was written. This is the one place, so the
/// nonce a submission used — and where that nonce came from — is reported the
/// same way for all of them, and a failure reports the node's own words.
///
/// # What it watches, and why the nonce
///
/// `register_account_assets` failed at SUBMISSION on two of four bursts (#113),
/// always that step, and the nonce confirmed nothing landed. Step 3 is the first
/// submission that immediately follows another, which makes nonce staleness the
/// hypothesis worth instrumenting for.
///
/// The mechanism is visible in the client: `Call::execute` asks the signer for a
/// nonce, and `PairSigner` answers `None` until one has been set — so the client
/// falls back to `get_nonce`, which reads `System::Account` STORAGE. Storage is
/// not pool-aware. Read it in the moments after the previous extrinsic was
/// included and it can still answer with the old value.
///
/// So this records the tracked nonce before, and reads it back after: the client
/// writes `nonce + 1` on a successful submission, which is what the submission
/// actually used.
/// HOW A SUBMISSION FAILED, typed — because the three ways differ in what the
/// caller is allowed to do next, and a string cannot carry that.
///
/// | outcome | did it land? | is a retry safe? |
/// |---|---|---|
/// | `PoolRefused` | no — nothing was accepted | yes, freely |
/// | `Refused` | YES, and the chain named its reason | no — a blind retry repeats it |
/// | `ResultLost` | unknown (#115's window) | not before checking the on-chain nonce |
///
/// # Why `Refused` is not classified further here
///
/// The tempting next step is to parse the reason for `NullifierAlreadyUsed` and
/// branch on it. That would be rule 15's mirror in prose: `as_short_doc()` returns
/// the error's first DOC LINE, so the matcher would be pinned to upstream's
/// wording and would drift silently the day it is reworded — agreeing with itself
/// forever.
///
/// So the caller does not ask the string what happened. It RE-RESOLVES the prover
/// state (`prover_state::state_for`), and the leaf-and-nullifier pair answers
/// directly: still current means the refusal was something else and is a typed
/// domain refusal; superseded means the cache was overtaken between check and
/// submit, and the heal is the reply. Asking the chain instead of the message is
/// the same discipline the currency check already rests on.
#[derive(Debug, thiserror::Error)]
pub enum SubmitFailure {
    #[error("{step}: the pool refused the submission ({detail})")]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    PoolRefused { step: String, detail: String },
    #[error("{step}: included, and the chain refused it — {reason}")]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    Refused { step: String, reason: String },
    #[error(
        "{step}: submitted, but the result was not retrieved (may have landed — #115): {detail}"
    )]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    ResultLost { step: String, detail: String },
}

impl SubmitFailure {
    /// Did this definitely NOT land? Only the pool refusal can promise that.
    ///
    /// EXHAUSTIVE ON PURPOSE, not `matches!`. Getting this wrong lets a caller
    /// retry something that landed — a double submission of a money-moving
    /// extrinsic. A `matches!` would answer `false` for a variant added later and
    /// say nothing about it; an exhaustive `match` makes that addition a COMPILE
    /// ERROR, so the next person has to decide rather than inherit a default.
    pub fn nothing_landed(&self) -> bool {
        match self {
            SubmitFailure::PoolRefused { .. } => true,
            SubmitFailure::Refused { .. } => false,
            SubmitFailure::ResultLost { .. } => false,
        }
    }

    /// Did the chain answer with a decision, rather than the answer being lost?
    /// The caller re-resolves on this; see the type's own note on why it is not
    /// classified further here. Exhaustive for the same reason as above.
    pub fn is_decision(&self) -> bool {
        match self {
            SubmitFailure::Refused { .. } => true,
            SubmitFailure::PoolRefused { .. } => false,
            SubmitFailure::ResultLost { .. } => false,
        }
    }
}

async fn submit(
    ctx: &mut BurstContext,
    step: &str,
    call: polymesh_api_client::Call<crate::Api>,
) -> Result<polymesh_api_client::TransactionResults<crate::Api>> {
    use polymesh_api_client::Signer as _;

    let mut signer = ctx.signer.signer();
    let offered = signer.nonce().await;
    let source = match offered {
        // The client's own condition for falling back to a storage read.
        Some(0) | None => "queried from System::Account storage (not pool-aware)",
        Some(_) => "tracked locally from a previous submission",
    };

    // PHASE 1 — SUBMISSION. The pool either takes the extrinsic or refuses it.
    let mut res = match call.submit_and_watch(&mut signer).await {
        Ok(res) => res,
        Err(e) => {
            eprintln!("  {step}: THE POOL REFUSED THE SUBMISSION");
            eprintln!("    nonce offered : {offered:?} — {source}");
            eprintln!("    error Display : {e}");
            eprintln!("    error Debug   : {e:?}");
            // Nothing was accepted, so nothing can have landed. Safe to retry.
            return Err(anyhow::Error::new(SubmitFailure::PoolRefused {
                step: step.to_string(),
                detail: format!("{e}"),
            }));
        }
    };

    let accepted_as = signer.nonce().await.map(|n| n.saturating_sub(1));
    println!(
        "  submit {step}: nonce {} — {source}",
        accepted_as
            .map(|n| n.to_string())
            .unwrap_or_else(|| "?".into())
    );

    // PHASE 2 — THE RESULT. SPLIT FROM PHASE 1 DELIBERATELY (#113, #115).
    //
    // `Call::execute` does both and reports one error, and that conflation sent a
    // whole experiment down the wrong road: a failure here was read as "the
    // submission was rejected", the hypothesis became nonce staleness, and the
    // instrument's own first draft printed "REJECTED" for an extrinsic the node
    // had ACCEPTED. The two are not degrees of the same thing:
    //
    //   phase 1 failed — nothing was accepted, nothing can land, retry is free.
    //   phase 2 failed — the node took it. We do not know whether it landed, and
    //                    a retry may double-submit. That is #115's window.
    //
    // Measured, not assumed: on the reproduction the client advanced its nonce to
    // 64 (so the node accepted at 63) and the ON-CHAIN nonce stayed 63 — accepted
    // into the pool, never included. The distinction is the whole diagnosis.
    // PHASE 2 IS ITSELF TWO OUTCOMES, and `res.ok()` collapses them.
    //
    // `ok()` returns `Err` both when the result could not be retrieved (`None` —
    // #115's window, where landing is genuinely unknown) and when the extrinsic
    // was INCLUDED AND DISPATCHED WITH AN ERROR (`Failed`). Those are opposites.
    // A dispatch failure is the most certain outcome there is: it landed, the fee
    // is spent, and the chain named its reason. Reporting it under "whether it
    // landed is unknown" is the same conflation phase 1 and phase 2 were split to
    // end (#113/#115) — surviving one level further in.
    //
    // The distinction is load-bearing rather than cosmetic: an unknown result must
    // not be retried without checking the on-chain nonce, whereas a named refusal
    // must not be retried BLINDLY at all. It is decision-class, and it routes to
    // re-resolve-and-heal (ruling 15).
    match res.extrinsic_result().await {
        Ok(Some(r)) if r.is_success() => {}
        Ok(Some(r)) => {
            let reason = match r.ok() {
                Err(e) => format!("{e}"),
                // `is_success` was false, so `ok()` is an `Err` — but the
                // compiler cannot know that and a lie here would be worse than
                // a clumsy sentence.
                Ok(()) => "the chain reported a failure it did not name".to_string(),
            };
            // THE WORDS FOR WHAT 8002000 CAN REFUSE (chain chore 7, stop 5),
            // appended — never branched on. Every other refusal reads exactly
            // as it did.
            let reason = match &r {
                polymesh_api_client::ExtrinsicResult::Failed(_, err) => {
                    with_refusal_words(reason, err)
                }
                polymesh_api_client::ExtrinsicResult::Success(_) => reason,
            };
            eprintln!("  {step}: INCLUDED, AND THE CHAIN REFUSED IT");
            eprintln!("    nonce accepted at : {accepted_as:?} — {source}");
            eprintln!("    reason            : {reason}");
            eprintln!(
                "    THIS LANDED. The refusal is the chain's own answer, recorded on chain — \
                 it is a decision, not a fault, and a blind retry repeats it."
            );
            return Err(anyhow::Error::new(SubmitFailure::Refused {
                step: step.to_string(),
                reason,
            }));
        }
        Ok(None) | Err(_) => {
            let detail = match res.extrinsic_result().await {
                Err(e) => format!("{e}"),
                _ => "the node returned no extrinsic result".to_string(),
            };
            eprintln!("  {step}: SUBMITTED, BUT THE RESULT WAS NOT RETRIEVED");
            eprintln!("    nonce accepted at : {accepted_as:?} — {source}");
            eprintln!("    error             : {detail}");
            eprintln!(
                "    THE NODE TOOK THIS EXTRINSIC. Whether it landed is unknown from here — \
                 compare the signer's ON-CHAIN nonce before retrying (#115)."
            );
            return Err(anyhow::Error::new(SubmitFailure::ResultLost {
                step: step.to_string(),
                detail,
            }));
        }
    }

    Ok(res)
}

/// One settlement's step list — the C10 shape, applied to settlement from birth.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SettlementStep {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    CreateSettlement,
}

/// WHICH STEPS THIS ATTEMPT WILL RUN, decided in one place.
///
/// The same arrangement `plan` uses for a burst, and here from the start rather
/// than after a defect: a settlement whose reference is already on chain must
/// not create a SECOND settlement, and the absence of the step is what makes
/// that structural rather than a branch someone has to keep correct.
///
/// `adopted` means the chain already holds the settlement this row's stored
/// reference names — asked of the chain, never inferred from a local flag.
pub fn settlement_plan(adopted: bool) -> Vec<SettlementStep> {
    if adopted {
        Vec::new()
    } else {
        vec![SettlementStep::CreateSettlement]
    }
}

/// Builds and submits the settlement — C32/C18, and ruling 22's revealed asset id.
///
/// # One leg, issuer to investor
///
/// The plural schema models the chain's ten; the DOMAIN constrains this slice to
/// one, and the seam refuses anything else before a job is ever enqueued. What
/// arrives here is already exactly one.
///
/// # The leg names its asset (ruling 22)
///
/// `reveal_asset_id` is set. Measured on the Phase-0 probe, against the default
/// hidden-id path: proof 2,199 bytes rather than 5,312; built in 0.51s rather
/// than 3.01s; fee 1,178,938 rather than 1,490,238 — and, decisively, NO asset
/// curve-tree replica at all. The hidden path needs a membership proof in a
/// non-append-only tree whose size tracks every asset on the chain and which any
/// stranger's update invalidates; the probe measured 9.5s to build it at 29
/// leaves, per settlement.
///
/// Amount and holdings confidentiality are untouched by this: the leg's
/// encryption is unchanged, and only the asset id becomes visible — an id that
/// C12 already keeps neutral, on assets already clusterable through their
/// published seats.
///
/// # The reference is determined at BUILD time
///
/// `settlement_ref` is `blake2_256` of the proof, so it exists before submission
/// and cannot be re-derived after: a rebuilt proof carries fresh randomness and a
/// different reference. The caller persists it before this submits, and asks the
/// chain about the stored one before building anything new.
/// The asset tree's current root, with the block it belongs to.
///
/// ONE O(1) STORAGE READ, not a replica. F5's fix, and it settles ruling 22's
/// fork rather than reopening it: a REVEALED leg never asks the lookup for a
/// membership path — only for its root and block — so what the builder needs is
/// this pair, not a reconstruction of every asset on the chain.
pub struct AssetRootAtBlock {
    block_number: polymesh_dart::BlockNumber,
    root: polymesh_dart::curve_tree::CompressedCurveTreeRoot<
        { polymesh_dart::ASSET_TREE_L },
        { polymesh_dart::ASSET_TREE_M },
        polymesh_dart::curve_tree::AssetTreeConfig,
    >,
    /// How old the chain says it is. Checked against C31's 24h window.
    pub age: std::time::Duration,
}

/// Reads the asset tree's current root — THE ONLY I/O the settlement build needs.
///
/// # Fetched every time, never cached (C31)
///
/// Asset roots expire in 24 hours, and a proof binds to the root it was built
/// against — so a cached root is a proof that fails at submission for a reason
/// nothing local can see. The read is one storage lookup; caching it would trade
/// something cheap for a staleness class this service has no discipline for yet.
///
/// The age is checked here rather than reported: a root already past its window
/// cannot produce a usable proof, and finding that out after a fee is the
/// discovery C31 exists to prevent.
pub async fn current_asset_root(reads: &impl crate::reads::ChainReads) -> Result<AssetRootAtBlock> {
    // AT THE FINALIZED HEAD, through the seam (PR 10, 3(d)): the proof binds
    // to a root the finalized chain published, never to one a fork can take
    // away — the pallet keeps a root history and refuses a root it never had.
    let published = named_read(READ_ASSET_ROOT, reads.asset_tree_current_root())
        .await?
        .context("the chain published no asset root")?;

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("system clock is after 1970")
        .as_millis() as u64;
    let age = crate::chain::age_from_moment(now_ms, published.timestamp_ms);
    crate::replica::check_age(crate::replica::Tree::Asset, age)
        .map_err(|e| anyhow::anyhow!("{e}"))?;

    let root =
        Decode::decode(&mut &published.root[..]).context("asset root into the prover's type")?;
    Ok(AssetRootAtBlock {
        block_number: published.block_number,
        root,
        age,
    })
}

/// A settlement proof, built and not yet submitted — F1's two halves, separated.
///
/// Carries its own reference because that is the fact the ordering exists to
/// protect: `settlement_ref` is `blake2_256` of the proof, so it is determined at
/// BUILD time and is not re-derivable afterwards. A proof built again uses fresh
/// randomness and yields a different reference, and there is then no handle to
/// ask the chain "was mine the one that landed".
pub struct BuiltSettlement {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub settlement_ref: Vec<u8>,
    encoded: Vec<u8>,
}

/// Builds the settlement proof. NO I/O — the root is fetched before this is called.
///
/// # The root is a parameter, and that is F5's fix
///
/// This called `SettlementBuilder::new(memo).leg(..).build(rng)`, and `new`
/// leaves `paths: None`, so `build` returned `CurveTreeRootNotFound`
/// unconditionally. Not a warm-versus-cold artefact and not a race — no process
/// state could have made it pass.
///
/// The Phase-0 probe called `encrypt_and_prove(rng, &tree)`, handing the replica
/// in explicitly. Removing the replica for the runner, the call became `build`,
/// which needs paths `new` never sets — so the revealed path was never exercised
/// through `build` anywhere. The probe proved the API in its own shape; the
/// runner ran a different one.
///
/// `new_root` takes the pair a revealed leg actually needs. The I/O boundary sits
/// outside this function, so the build stays pure and testable without a chain —
/// which is what `a_settlement_builder_without_a_root_refuses_to_build` now
/// watches.
///
/// # The leg names its asset (ruling 22, and it stands)
///
/// Measured on the probe against the hidden path: proof 2,199 bytes rather than
/// 5,312, built in 0.51s rather than 3.01s, fee 1,178,938 rather than 1,490,238.
/// The hidden path additionally needs a membership proof in a non-append-only
/// tree whose size tracks every asset on the chain — 9.5s at 29 leaves, per
/// settlement. What replaces it here is ONE O(1) root read.
pub fn build_settlement_proof(
    ctx: &BurstContext,
    asset_id: u32,
    receiver: &ConfidentialKeys,
    amount: u64,
    asset_root: &AssetRootAtBlock,
) -> Result<BuiltSettlement> {
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
    use polymesh_dart::{AssetState, LegBuilder, PolymeshLimits, SettlementBuilder};

    // The asset's seats as the burst created them: ONE platform key holding both
    // the mediator and the auditor role.
    //
    // ASSUMED, NOT READ, and it fails loud rather than quietly: a mismatch makes
    // the proof invalid and the chain rejects it. PR 8 reads the real seats.
    let p = ctx.platform_keys.inner().public_keys();
    let asset_state = AssetState::new::<PolymeshLimits>(asset_id, &[(p.acct, p.enc)], &[p.enc])
        .map_err(|e| anyhow::anyhow!("asset state for {asset_id}: {e:?}"))?;

    let mut leg = LegBuilder::new(
        ctx.subject_keys.inner().public_keys(),
        receiver.inner().public_keys(),
        asset_state,
        amount,
        Vec::new(),
    );
    leg.config.reveal_asset_id = true;

    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    // BUILT AT SUBMISSION TIME (C29) — called immediately before the submission
    // it feeds, with only the reference write between them.
    let proof = SettlementBuilder::<PolymeshLimits>::new_root(
        b"fiamora",
        asset_root.block_number,
        asset_root.root.clone(),
    )
    .leg(leg)
    .build(&mut rng)
    .map_err(|e| anyhow::anyhow!("build settlement proof: {e:?}"))?;

    let settlement_ref = proof.settlement_ref().0.to_vec();
    let encoded = proof.encode();
    println!(
        "  settlement proof: {} bytes, bound to asset root at block {} ({}s old) — ref 0x{}",
        encoded.len(),
        asset_root.block_number,
        asset_root.age.as_secs(),
        hex::encode(&settlement_ref)
    );
    Ok(BuiltSettlement {
        settlement_ref,
        encoded,
    })
}

/// Submits a proof whose reference is ALREADY PERSISTED — F1, enforced by the type.
///
/// `ReferencePersisted` can only be produced by `reconcile::record_settlement_ref`,
/// whose field is private to that module. So the ordering is not a convention
/// anyone has to remember: submitting before recording does not compile.
///
/// The token is otherwise unused, and that is the point — it is evidence, not a
/// parameter.
pub async fn submit_settlement(
    ctx: &mut BurstContext,
    built: &BuiltSettlement,
    _reference_is_persisted: &crate::reconcile::ReferencePersisted,
) -> Result<Evidence> {
    let chain_proof =
        Decode::decode(&mut &built.encoded[..]).context("proof into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .create_settlement(chain_proof)?;
    let mut res = submit(ctx, "create_settlement", call).await?;
    confirm(&ctx.api, "create_settlement", &mut res).await
}

/// The stored 32 bytes as the chain's own reference type — F4.
///
/// CONSTRUCTED FROM A FIXED ARRAY, never by encoding a `Vec` and decoding the
/// result. `SettlementRef` wraps `[u8; 32]`, which SCALE encodes with NO length
/// prefix; a `Vec<u8>` encodes WITH one. Round-tripping through the `Vec` form
/// therefore prepends a compact length, and decoding a fixed-width type from
/// those bytes reads the prefix as payload and shifts everything by a byte.
///
/// It would not error. It would produce a valid-looking reference that matches
/// nothing, so `settlement_exists` would answer "no" forever — adoption would
/// never fire and every resume would create a second settlement, which is F1's
/// duplicate arriving through the back door.
pub fn settlement_ref_from(bytes: &[u8]) -> Result<polymesh_dart::SettlementRef> {
    let fixed: [u8; 32] = bytes
        .try_into()
        .map_err(|_| anyhow::anyhow!("a settlement reference is 32 bytes, got {}", bytes.len()))?;
    Ok(polymesh_dart::SettlementRef(fixed))
}

/// Does the chain already hold this settlement? — C30's ask-the-chain idempotency.
///
/// A stored `settlement_ref` means a previous attempt BUILT a proof. Whether that
/// proof was ever included is a question only the chain can answer: #115's window
/// is precisely the case where the node accepted a submission and we lost the
/// result, and re-creating on that basis would produce a second settlement for
/// one order.
pub async fn settlement_exists(
    reads: &impl crate::reads::ChainReads,
    settlement_ref: &[u8],
) -> Result<bool> {
    // THROUGH THE SEAM, AT THE FINALIZED HEAD (PR 10, G1). A read that fails is
    // an error, never "does not exist": "not found" and "could not ask" are the
    // two facts C30 keeps apart, and #115's window lives in the second.
    let reference = settlement_ref_from(settlement_ref)?.0;
    Ok(reads.settlement_state(&reference).await?.is_some())
}

/// Waits for FINALITY and captures what the chain kept — one place, so every
/// step's evidence has the same shape and the same failure-reporting
/// (`finality::finalized_evidence`; PR 10 item 3(a), F-S6-1). A step that
/// awaited differently would be a step whose evidence meant something
/// different — and an inclusion is not evidence.
async fn confirm(
    api: &crate::Api,
    step: &'static str,
    res: &mut polymesh_api_client::TransactionResults<crate::Api>,
) -> Result<Evidence> {
    let reads = crate::reads::LiveReads::at_finalized(api).await?;
    crate::finality::finalized_evidence(step, res, &reads, crate::finality::FinalityPolicy::LIVE)
        .await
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

    let call = ctx.api.call().confidential_assets().create_asset(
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
    )?;
    let mut res = submit(ctx, "create_asset", call).await?;

    let evidence = confirm(&ctx.api, "create_asset", &mut res).await?;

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

/// What step 3 does, decided from the chain's answer — 5(a) (PR 10, item 6).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StepThree {
    /// The chain holds no registration for the pair: build the proof and submit.
    Submit,
    /// The chain already holds it — a previous attempt landed and the result
    /// was lost (#115). Nothing to submit; resume past the step.
    Skip,
    /// The chain could not be asked. Nothing is built on a guess; the burst
    /// stops here and the job retries.
    Halt(String),
}

/// Decides step 3 from the read of `AccountAssetRegistrations((account, asset))`.
///
/// Pure, so the three arms are pinned without a node. `register_account_assets`
/// is not idempotent on the pallet's side — "the chain must prevent the same
/// account from registering the same asset multiple times" — so a resumed burst
/// whose first attempt landed step 3 and lost the result used to resubmit it
/// blind and fail on the refusal. Step 1 already asks (`settlement_exists`,
/// C30); step 3 now asks the same way. `Unreadable` HALTS: "could not ask" is
/// not "not registered", exactly as the fifth act's probe holds (ruling 45).
pub fn step_three_action(read: Result<bool>) -> StepThree {
    match read {
        Ok(true) => StepThree::Skip,
        Ok(false) => StepThree::Submit,
        Err(e) => StepThree::Halt(format!("{e:#}")),
    }
}

/// Step 4a — register the issuer's account against the asset.
///
/// Idempotent by asking the chain, not by a local flag (C30, and 5(a)): the
/// pair's `AccountAssetRegistrations` entry is read at the finalized head
/// through the seam, and [`step_three_action`] says whether to submit.
pub async fn register_account_assets(
    ctx: &mut BurstContext,
    asset_id: u32,
) -> Result<(Vec<polymesh_dart::AccountAssetState>, Option<Evidence>)> {
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
    use polymesh_dart::{BatchedAccountAssetRegistrationProof, PolymeshLimits};

    // ASK THE CHAIN FIRST (5(a)). The account key as the chain stores it, the
    // registry as the chain holds it, at the finalized head.
    use crate::reads::ChainReads as _;
    let account_key = ctx.subject_keys.inner().public_keys().acct.encode();
    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
    match step_three_action(reads.account_asset_registered(&account_key, asset_id).await) {
        StepThree::Submit => {}
        StepThree::Skip => {
            println!("  issuer already registered for asset {asset_id} — resuming past this step");
            return Ok((Vec::new(), None));
        }
        StepThree::Halt(why) => anyhow::bail!(
            "register_account_assets: could not ask whether the issuer is registered for \
             asset {asset_id} — {why}; nothing was submitted"
        ),
    }

    // ChaCha20 seeded from the OS, not `thread_rng()`. `thread_rng` is `Rc`-backed
    // and therefore not `Send`, so holding one across an `.await` does not
    // compile — which is the borrow checker catching a real hazard rather than
    // an inconvenience: a proof RNG shared across tasks is a proof RNG that can
    // repeat.
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let params = polymesh_dart::curve_tree::get_account_curve_tree_parameters();

    // BUILT HERE (C29). The returned state is not incidental — the mint needs it,
    // which is why this returns it rather than dropping it.
    // NO FORCE-TRANSFER KEY (`pk_t`, v1.0.0): it escrows the account's
    // `rho`/`randomness` to an issuer key for freezing and force transfers —
    // out of this platform (chain chore 7's order, §5). It is also the only
    // value the chain accepts today: Polymesh 8002000 verifies every
    // registration against an EMPTY force-transfer lookup
    // (`pallets/confidential-assets/src/lib.rs` 1721–1724 at 5a69307).
    let (proof, state) = BatchedAccountAssetRegistrationProof::<PolymeshLimits>::new(
        &mut rng,
        &[(ctx.subject_keys.inner().clone(), asset_id, 0, None)],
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

    let call = ctx
        .api
        .call()
        .confidential_assets()
        .register_account_assets(chain_proof)?;
    let mut res = submit(ctx, "register_account_assets", call).await?;

    let evidence = confirm(&ctx.api, "register_account_assets", &mut res).await?;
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
    // THE GATE, AT THIS DOOR. `warm_dart_parameters` is a `Once`, so every call
    // after the first is a load and a branch — which is what lets it sit at every
    // entry that can reach proving rather than on a list somebody maintains.
    // Structural beats audited: the gate IS the door.
    crate::warm_dart_parameters();
    use polymesh_dart::{AssetMintingProof, PolymeshLimits};

    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();

    // The issuer's own view of its asset state. Rebuilt from the keys rather than
    // carried from step 4a, so a resumed burst can mint without having run 4a in
    // the same process — which is the whole point of resumability.
    let (mut state, _) = ctx
        .subject_keys
        .inner()
        .init_asset_state(asset_id, 0, &ctx.did)
        .map_err(|e| anyhow::anyhow!("init asset state: {e:?}"))?;

    // THE REPLICA, BUILT AT SUBMISSION AND CHECKED BEFORE USE (C44, C31). A
    // membership proof is built against a curve-tree root, and a root that has
    // moved makes the proof invalid — so the tree is read now rather than cached.
    let reads = crate::reads::LiveReads::at_finalized(&ctx.api).await?;
    let tree = crate::chain::build_account_replica(&reads).await?;

    let proof =
        AssetMintingProof::<PolymeshLimits, polymesh_dart::curve_tree::AccountTreeConfig>::new(
            &mut rng,
            ctx.subject_keys.inner(),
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

    let call = ctx
        .api
        .call()
        .confidential_assets()
        .mint_asset(chain_proof)?;
    let mut res = submit(ctx, "mint_asset", call).await?;

    Ok(Some(confirm(&ctx.api, "mint_asset", &mut res).await?))
}

/// One extrinsic the burst may submit.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Step {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    RegisterAccounts,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    CreateAsset,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    RegisterAccountAssets,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    MintAsset,
}

impl Step {
    /// The state the burst enters when this step begins — `None` when the state
    /// does not move (the mint is still `minting`). 5(b): `run` announces it
    /// through `BurstProgress::state` before the step runs, so the row never
    /// says `registering` once `create_asset` has landed.
    pub fn entering(self) -> Option<BurstState> {
        match self {
            Step::RegisterAccounts => Some(BurstState::Registering),
            Step::CreateAsset => Some(BurstState::Creating),
            Step::RegisterAccountAssets => Some(BurstState::Minting),
            Step::MintAsset => None,
        }
    }
}

/// WHICH STEPS THIS ATTEMPT WILL RUN — the C10 adoption, decided in one place.
///
/// # Why a plan rather than four `if`s inside `run`
///
/// The property #113 needs is *"a resume with a persisted id does not build the
/// create extrinsic at all"*, and a test cannot watch for the absence of an
/// extrinsic without a chain to not-send it to. Written as a plan, the absence
/// is a value: `plan(Some(id))` simply has no `CreateAsset` in it.
///
/// `run` below iterates exactly this list, so the plan is not a description of
/// what `run` does — it is what `run` does. A test asserting on the plan is
/// asserting on the live decision, which is the difference between proving the
/// property and mirroring it (rule 15).
pub fn plan(known_asset_id: Option<u32>) -> Vec<Step> {
    let mut steps = vec![Step::RegisterAccounts];
    // THE ADOPTION. An id already persisted means the chain issued it and we
    // remembered — so this attempt must not mint another (#113). On-chain codes
    // are not unique, so a duplicate is not detectable after the fact.
    if known_asset_id.is_none() {
        steps.push(Step::CreateAsset);
    }
    steps.push(Step::RegisterAccountAssets);
    steps.push(Step::MintAsset);
    steps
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
    progress: &mut impl BurstProgress,
) -> Result<(u32, Vec<Evidence>)> {
    let mut evidence = Vec::new();
    // `run` EXECUTES THE PLAN — it does not re-decide. A step absent from the
    // plan has no arm to reach, so "the create extrinsic is not built" is a
    // structural fact rather than a branch someone has to keep correct.
    let steps = plan(known_asset_id);
    let total = steps.len();
    let mut asset_id = known_asset_id;

    if let Some(id) = known_asset_id {
        println!("\n  resuming: asset {id} already created and remembered — adopting it");
    }

    for (i, step) in steps.iter().enumerate() {
        let n = i + 1;
        // THE STATE, AS IT BECOMES TRUE (5(b)) — before the step, from here.
        if let Some(state) = step.entering() {
            progress.state(state).await?;
        }
        let confirmed = match step {
            Step::RegisterAccounts => {
                println!("\n[{n}/{total}] register_accounts");
                register_accounts(ctx).await?
            }
            Step::CreateAsset => {
                println!("\n[{n}/{total}] create_asset — code {code}, decimals 0");
                let (id, e) = create_asset(ctx, code).await?;
                println!("  ASSET ID = {id}");
                // PERSISTED BEFORE ANYTHING ELSE CAN FAIL, and before its own
                // evidence. Everything after this line may blow up; none of it
                // may cost us the id.
                progress.asset_created(id).await?;
                asset_id = Some(id);
                e
            }
            Step::RegisterAccountAssets => {
                let id = asset_id.context("register_account_assets without an asset id")?;
                println!("\n[{n}/{total}] register_account_assets — asset {id}");
                register_account_assets(ctx, id).await?.1
            }
            Step::MintAsset => {
                let id = asset_id.context("mint_asset without an asset id")?;
                println!("\n[{n}/{total}] mint_asset — {supply} tokens");
                mint_asset(ctx, id, supply).await?
            }
        };

        if let Some(e) = confirmed {
            // Durable at the step boundary (C14), not after the burst returns.
            progress.step_confirmed(&e).await?;
            evidence.push(e);
        }
    }

    Ok((
        asset_id.context("the burst produced no asset id")?,
        evidence,
    ))
}

/// BUILDS THE MEDIATOR'S AFFIRMATION — pure, and that is deliberate.
///
/// No chain, no submission, no database. Everything it needs is an argument, so
/// the construction can be exercised in the deterministic gate exactly as tier
/// 2's decryption is (C54), and only the submission needs a node.
///
/// # `accept` arrives already proven
///
/// The caller does not decide it. Ruling 26 puts the outcome in the job's params
/// as a NAMED value and the widened key
/// `chain_settlements_tenant_verdict_fk (tenant_id, verdict_id, verdict_allowed)`
/// refuses the absent, the cross-tenant and the mismatched alike — so by the
/// time a boolean reaches this function, the database has sworn a persisted
/// verdict of this tenant's said exactly that. No truth value exists here that
/// the schema has not already confirmed.
///
/// # The seat index is read, not assumed
///
/// `key_index` says WHICH mediator we are, and it indexes into the asset's
/// registered encryption-key set. Our `create_asset` puts one platform key at
/// index 0 holding both roles, but the caller reads that from
/// `chain_asset_seats` rather than writing `0` here — the seats rider, and the
/// reason an asset registered differently would otherwise affirm as the wrong
/// mediator or fail to decrypt at all.
///
/// # Revealed, because our legs reveal their asset id (chain chore 7, F2)
///
/// At v1.0.0 the proof's `inner` is `MediatorAffirmationInner`, `Hidden` or
/// `Revealed` (`polymesh-dart@406b834` `src/bp/leg/proofs.rs` 105–116):
///
/// - `Hidden` is a ring affirmation over the leg's own mediator entry — and a
///   leg that reveals its asset id has NO mediator entry (`dart-bp/src/leg/mod.rs`
///   483–490). Its mediators are the asset's registered affirmation keys, which
///   the chain stores per leg at `create_settlement` (`LegMediators`) and checks
///   the proof against (`pallets/confidential-assets/src/settlement.rs` 373–384
///   at 5a69307).
/// - `Revealed` is a proof of knowledge of that affirmation key, and its
///   `key_index` is the seat's position among the asset's registered
///   mediators. For our assets that is the same index `chain_asset_seats`
///   holds: `create_asset` registers one platform seat, at 0 in both lists.
///
/// Every leg we make reveals its asset id (ruling 22), so every proof we send
/// is `Revealed`. A leg that hides it — none of ours — still gets the ring form
/// over its mediator entry, so this builds what the chain verifies either way.
pub fn build_mediator_affirmation(
    leg_ref: &polymesh_dart::LegRef,
    leg: &polymesh_dart::LegEncrypted,
    seat: &crate::keys::ConfidentialKeys,
    key_index: u8,
    accept: bool,
) -> Result<polymesh_dart::MediatorAffirmationProof<polymesh_dart::PolymeshLimits>> {
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();

    let revealed = leg
        .is_asset_id_revealed()
        .map_err(|e| anyhow::anyhow!("the leg did not decode: {e:?}"))?;
    if revealed {
        return polymesh_dart::MediatorAffirmationProof::new_revealed(
            &mut rng,
            leg_ref,
            seat.inner(),
            key_index,
            accept,
        )
        .map_err(|e| anyhow::anyhow!("build the mediator affirmation: {e:?}"));
    }

    // A HIDDEN ASSET ID: THE MEDIATOR'S OWN SLICE OF THE LEG. Such a leg carries
    // an encryption per registered mediator; this takes ours by index, and fails
    // rather than guessing if the asset has no seat there.
    let mine = leg.mediator_encryption(key_index).map_err(|e| {
        anyhow::anyhow!(
            "the leg carries no mediator encryption at seat {key_index}: {e:?} — the asset's \
             registered seats and the index we affirmed under disagree"
        )
    })?;
    polymesh_dart::MediatorAffirmationProof::new(
        &mut rng,
        leg_ref,
        &mine,
        seat.inner(),
        key_index,
        accept,
    )
    .map_err(|e| anyhow::anyhow!("build the mediator affirmation: {e:?}"))
}

/// Submits a mediator affirmation and confirms it.
///
/// The two-phase `submit` is used like every other extrinsic here, so a pool
/// refusal and a lost result stay distinguishable (#113/#115) and an included
/// dispatch failure is a decision rather than an unknown.
pub async fn submit_mediator_affirmation(
    ctx: &mut BurstContext,
    proof: polymesh_dart::MediatorAffirmationProof<polymesh_dart::PolymeshLimits>,
) -> Result<Evidence> {
    let chain_proof =
        Decode::decode(&mut &proof.encode()[..]).context("the affirmation into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .mediator_affirmation(chain_proof)?;
    let mut res = submit(ctx, "mediator_affirmation", call).await?;
    confirm(&ctx.api, "mediator_affirmation", &mut res).await
}

/// Reads a settlement's leg ciphertext from the chain.
///
/// FROM THE CHAIN, NOT OUR TABLES. The mediator's encryption slice is carved out
/// of this exact ciphertext, and the proof is built against it — a local copy
/// could differ in a way only the verifier would notice, by which point the
/// failure is a round trip and a rejected extrinsic in the permanent record
/// rather than a question we could have asked first.
pub async fn read_settlement_leg(
    reads: &impl crate::reads::ChainReads,
    settlement: polymesh_dart::SettlementRef,
    leg_id: u8,
) -> Result<polymesh_dart::LegEncrypted> {
    // THE SAME FINALIZED STATE AS THE ROOT (PR 10, 3(d)): the ciphertext the
    // proof is built against and the tree it is proved in are one head.
    let raw = reads
        .settlement_leg(&settlement.0, leg_id)
        .await
        .with_context(|| format!("{READ_SETTLEMENT_LEG} {leg_id} — no extrinsic was submitted"))?
        .with_context(|| {
            format!(
                "the chain holds no leg {leg_id} for this settlement — it may already have been \
                 finalized, which cleans its legs up"
            )
        })?;
    Decode::decode(&mut &raw[..]).context("the leg as the prover's type")
}

/// The account-tree config every affirmation in this slice proves against.
type AccountTree = polymesh_dart::curve_tree::AccountTreeConfig;

/// BUILDS THE SENDER'S AFFIRMATION — pure, and it ADVANCES THE STATE.
///
/// # The `&mut` is the whole hazard
///
/// The proof does not read the account state, it MOVES it: balance down,
/// counter on, `rho` and `randomness` rotated, with the successor parked in
/// `pending_state`. That advance happens here, at BUILD time, before anything
/// has been submitted — so a proof built and then lost leaves the caller holding
/// a state the chain never accepted.
///
/// Ruling 23 is what makes that survivable: the cache is written only after
/// inclusion, so a lost submission leaves it BEHIND the chain rather than ahead,
/// and the leaf-and-nullifier check heals it by replay on next use. Callers must
/// therefore `commit_pending_state` only once inclusion is confirmed.
///
/// # The replica is fresh per proof (F-A)
///
/// `tree` is an argument rather than something this reaches for, because the
/// freshness is the CALLER's discipline and a stale replica is not something a
/// pure function can detect. The proof binds to the tree's block, and the
/// verifier looks that block up — F5's lesson, which cost a cold-path failure.
pub fn build_sender_affirmation(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    amount: u64,
    leg: &polymesh_dart::LegEncrypted,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::SenderAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>> {
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    polymesh_dart::SenderAffirmationProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        amount,
        leg,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the sender affirmation: {e:?}"))
}

/// BUILDS THE RECEIVER'S AFFIRMATION — pure, and it advances the state too.
///
/// The receiver does not CHOOSE what it is receiving: the amount is inside the
/// leg, and the receiver proves against what the sender encrypted. Until v1.0.0
/// the proof took no amount at all; a receiver that could name its own amount
/// could name a different one.
///
/// # Since v1.0.0 it is handed the leg's amount — and still cannot choose it
///
/// `no_balance!` at v1.0.0 links the proof to the leg's amount
/// (`LegProverConfig { amount, has_balance_changed: false, .. }`,
/// `polymesh-dart@406b834` `src/bp/affirmation_proofs.rs` 564–620): the
/// receiver shows the leg ENCRYPTS `amount`, so the figure is the one the
/// sender encrypted, read from our own records of the leg. Any other is
/// REFUSED WHEN THE PROOF IS BUILT — the crate checks it against the leg
/// (`Leg 0: amount does not match ct_amount`, measured: the test's
/// `AMOUNT + 1`) — so no wrong proof reaches the chain. The balance does not
/// move.
pub fn build_receiver_affirmation(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    leg: &polymesh_dart::LegEncrypted,
    amount: u64,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::ReceiverAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>> {
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    polymesh_dart::ReceiverAffirmationProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        leg,
        amount,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the receiver affirmation: {e:?}"))
}

/// BUILDS THE RECEIVER'S CLAIM — pure, and it advances the state like the rest.
///
/// # The receiver's balance moves here, and did not when it affirmed
///
/// `ReceiverAffirmationProof` moves no balance: the receiver proves against
/// what the SENDER encrypted (since v1.0.0 handed that amount, which the proof
/// ties to the leg), so it cannot name a different one. The claim is the
/// other side of that — by now the receiver has decrypted the leg and is taking
/// a specific quantity into its own balance, and the verifier checks the balance
/// went UP and the counter came DOWN. Naming it is how the claim says what it is
/// claiming; the leg is what stops it naming something else.
///
/// # Claiming is what "settled" means (C38)
///
/// `Executed` is not settled — the sender is debited and the receiver holds
/// nothing spendable until this lands. This proof is the transition the
/// investor's plain words wait for.
pub fn build_receiver_claim(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    amount: u64,
    leg: &polymesh_dart::LegEncrypted,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::ReceiverClaimProof<polymesh_dart::PolymeshLimits, AccountTree>> {
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    polymesh_dart::ReceiverClaimProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        amount,
        leg,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the receiver claim: {e:?}"))
}

/// Submits a receiver claim and confirms it.
pub async fn submit_receiver_claim(
    ctx: &mut BurstContext,
    proof: polymesh_dart::ReceiverClaimProof<polymesh_dart::PolymeshLimits, AccountTree>,
) -> Result<Evidence> {
    let chain_proof =
        Decode::decode(&mut &proof.encode()[..]).context("the claim into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .receiver_claim(chain_proof)?;
    let mut res = submit(ctx, "receiver_claim", call).await?;
    confirm(&ctx.api, "receiver_claim", &mut res).await
}

/// BUILDS THE SENDER'S REVERT — C40, and the other end of an affirmation.
///
/// # What a revert is, in the balance
///
/// The crate generates this from `with_balance!` with
/// `verifier_has_balance_decreased: Some(false)` and
/// `verifier_has_counter_decreased: Some(true)` — the balance goes back UP and
/// the counter comes back DOWN. It is the sender's affirmation undone, not a
/// second movement, which is why the amount is the same one the affirmation
/// committed.
///
/// # Why the platform drives it
///
/// A refusal that leaves a balance locked is not a refusal. When the mediator
/// rejects, the sender's tokens stay encumbered until someone reverts, and for
/// every sender whose keys we hold — by the closed-holder invariant, every
/// sender with a balance on our assets — that someone is us. A keyless-to-us
/// sender's revert is their own; ours is issued promptly and on-chain precisely
/// so theirs is unblocked (C36a).
pub fn build_sender_revert(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    amount: u64,
    leg: &polymesh_dart::LegEncrypted,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::SenderRevertAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>>
{
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    polymesh_dart::SenderRevertAffirmationProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        amount,
        leg,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the sender revert: {e:?}"))
}

/// H1'S DOOR — submits a `create_settlement` whose reference was NEVER recorded.
///
/// # Why this exists, and why it is fenced
///
/// Production's `submit_settlement` demands a `ReferencePersisted` token that
/// only `reconcile::record_settlement_ref` can mint, so "submitting before
/// recording does not compile" (F1). F1's guarantee is precisely: **a settlement
/// THE PLATFORM raises is recorded before it is submitted.**
///
/// A stranger's settlement is not platform-raised — that is the entire point of
/// H1. The watcher must classify it `origin='external'` on its OWN evidence,
/// which it can only do if no row of ours anticipates it. So this door does not
/// breach F1's guarantee; it exists so the gate can simulate a party F1 never
/// governed.
///
/// THE FENCE EXISTS BECAUSE A DOOR IS A DOOR. Built without `--features
/// harness`, this function is not in the binary, so no argument about who may
/// call it can arise.
#[cfg(feature = "harness")]
pub async fn submit_unrecorded_settlement(
    ctx: &mut BurstContext,
    built: &BuiltSettlement,
) -> Result<Evidence> {
    let chain_proof =
        Decode::decode(&mut &built.encoded[..]).context("proof into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .create_settlement(chain_proof)?;
    let mut res = submit(ctx, "create_settlement (UNRECORDED, harness)", call).await?;
    confirm(
        &ctx.api,
        "create_settlement (UNRECORDED, harness)",
        &mut res,
    )
    .await
}

/// H1'S PROOF — a settlement built from a STRANGER's keys against OUR asset.
///
/// Mirrors `build_settlement` with two differences that are the whole point:
/// the sender and receiver are the stranger's own keys, and the asset's seats
/// are READ FROM THE CHAIN rather than assumed from our platform key. A real
/// stranger has no access to our database; it reads the asset's registered
/// mediator and auditor keys off the ledger, which is public, and encrypts to
/// them. That is what makes our watcher able to open the leg at all.
#[cfg(feature = "harness")]
#[allow(clippy::too_many_arguments)]
pub fn build_stranger_settlement(
    sender: &crate::keys::ConfidentialKeys,
    receiver: &crate::keys::ConfidentialKeys,
    asset_id: u32,
    amount: u64,
    mediator_keys: &[polymesh_dart::EncryptionPublicKey],
    auditor_keys: &[polymesh_dart::EncryptionPublicKey],
    mediator_accounts: &[polymesh_dart::AccountPublicKey],
    asset_root: &AssetRootAtBlock,
) -> Result<BuiltSettlement> {
    crate::warm_dart_parameters();
    use polymesh_dart::{AssetState, LegBuilder, PolymeshLimits, SettlementBuilder};

    let pairs: Vec<_> = mediator_accounts
        .iter()
        .zip(mediator_keys.iter())
        .map(|(a, e)| (*a, *e))
        .collect();
    let asset_state = AssetState::new::<PolymeshLimits>(asset_id, &pairs, auditor_keys)
        .map_err(|e| anyhow::anyhow!("asset state for {asset_id} from chain-read seats: {e:?}"))?;

    let mut leg = LegBuilder::new(
        sender.inner().public_keys(),
        receiver.inner().public_keys(),
        asset_state,
        amount,
        Vec::new(),
    );
    leg.config.reveal_asset_id = true;

    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let proof = SettlementBuilder::<PolymeshLimits>::new_root(
        b"fiamora",
        asset_root.block_number,
        asset_root.root.clone(),
    )
    .leg(leg)
    .build(&mut rng)
    .map_err(|e| anyhow::anyhow!("build stranger settlement proof: {e:?}"))?;

    let settlement_ref = proof.settlement_ref().0.to_vec();
    let encoded = proof.encode();
    println!(
        "  stranger settlement proof: {} bytes, bound to asset root at block {} ({}s old) — ref 0x{}",
        encoded.len(),
        asset_root.block_number,
        asset_root.age.as_secs(),
        hex::encode(&settlement_ref)
    );
    Ok(BuiltSettlement {
        settlement_ref,
        encoded,
    })
}

/// Submits a sender affirmation — the act that ENCUMBERS the sender's balance.
///
/// TWO CALLERS, and both build the same proof: `run_affirm_job`'s
/// `AffirmSide::Sender` arm — the production drain, since PR 9 — and the
/// test-harness act `chain::sender_affirm`, the runbook step that runs with
/// `serve` OFF so the gate can measure the sender's balance move by hand.
/// The pallet call is `sender_affirmation`, read from the committed metadata
/// rather than remembered.
pub async fn submit_sender_affirmation(
    ctx: &mut BurstContext,
    proof: polymesh_dart::SenderAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>,
) -> Result<Evidence> {
    let chain_proof = Decode::decode(&mut &proof.encode()[..])
        .context("the sender affirmation into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .sender_affirmation(chain_proof)?;
    let mut res = submit(ctx, "sender_affirmation", call).await?;
    confirm(&ctx.api, "sender_affirmation", &mut res).await
}

/// Submits the RECEIVER's affirmation — the second of the pallet's four
/// affirmations and the one that had no submitter.
///
/// `build_receiver_affirmation` has existed since PR 5 and nothing called it
/// outside a test: the receiver's side is PR 9's. The proof takes no amount —
/// the receiver proves against what the leg carries, not against a figure we
/// supply — so there is no `tokens` argument here and none is wanted.
pub async fn submit_receiver_affirmation(
    ctx: &mut BurstContext,
    proof: polymesh_dart::ReceiverAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>,
) -> Result<Evidence> {
    let chain_proof = Decode::decode(&mut &proof.encode()[..])
        .context("the receiver affirmation into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .receiver_affirmation(chain_proof)?;
    let mut res = submit(ctx, "receiver_affirmation", call).await?;
    confirm(&ctx.api, "receiver_affirmation", &mut res).await
}

/// BUILDS THE SENDER'S COUNTER UPDATE — the fourth act, and the cheap one.
///
/// # What it costs, in the crate's own terms
///
/// The crate generates this from `no_balance!` with
/// `verifier_has_counter_decreased: Some(true)` and no balance predicate at
/// all. So it IS a zero-knowledge proof — there is no light extrinsic here —
/// but it proves only that the outstanding-send counter came down, with none of
/// the balance range work an affirmation carries. Cheaper than an affirmation,
/// and not free; the actual seconds are a measurement for the gate rather than
/// a figure to state here.
pub fn build_sender_counter_update(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    leg: &polymesh_dart::LegEncrypted,
    amount: u64,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::SenderCounterUpdateProof<polymesh_dart::PolymeshLimits, AccountTree>> {
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    // THE LEG'S AMOUNT, NOT A BALANCE CHANGE. At v0.1.0 `no_balance!` proofs
    // took none; at v1.0.0 they link the leg's amount (`polymesh-dart@406b834`
    // `src/bp/affirmation_proofs.rs` 564–620) while the balance stays where it
    // is — the counter is still the only thing proved down. Another amount is
    // refused when built (`amount does not match ct_amount`, measured in
    // `prover_state`'s counter-update test), never sent.
    polymesh_dart::SenderCounterUpdateProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        leg,
        amount,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the sender counter update: {e:?}"))
}

/// Submits the sender's counter update and confirms it.
pub async fn submit_sender_counter_update(
    ctx: &mut BurstContext,
    proof: polymesh_dart::SenderCounterUpdateProof<polymesh_dart::PolymeshLimits, AccountTree>,
) -> Result<Evidence> {
    let chain_proof = Decode::decode(&mut &proof.encode()[..])
        .context("the sender counter update into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        // `sender_update_counter`, NOT `sender_counter_update`. The pallet's
        // own word order, read out of the vendored metadata rather than
        // guessed from the event name (`SenderCounterUpdated`).
        .sender_update_counter(chain_proof)?;
    let mut res = submit(ctx, "sender_update_counter", call).await?;
    confirm(&ctx.api, "sender_update_counter", &mut res).await
}

/// Submits a sender revert and confirms it — the refusal arc's sender-side
/// undo (ruling 49): after a mediator's rejection, the sender takes back
/// exactly what the affirmation encumbered. Run by `run_revert_job`; the
/// pallet call is `sender_revert_affirmation`, read from the committed
/// metadata rather than remembered.
pub async fn submit_sender_revert(
    ctx: &mut BurstContext,
    proof: polymesh_dart::SenderRevertAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>,
) -> Result<Evidence> {
    let chain_proof =
        Decode::decode(&mut &proof.encode()[..]).context("the revert into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .sender_revert_affirmation(chain_proof)?;
    let mut res = submit(ctx, "sender_revert_affirmation", call).await?;
    confirm(&ctx.api, "sender_revert_affirmation", &mut res).await
}

/// BUILDS THE RECEIVER'S REVERT — ruling 47, the other side of C40.
///
/// # Why the receiver has one at all
///
/// A receiver's affirmation raises their outstanding-send counter exactly as a
/// sender's does; the pallet holds it up until something reverts or claims. So a
/// rejection after OUR receiver affirmed leaves our own investor encumbered, and
/// a refusal that leaves a counter raised is not a refusal — the same argument
/// C40 makes for the sender, one side across.
///
/// # It returns no amount
///
/// `no_balance!` with `verifier_has_counter_decreased: Some(true)` and no
/// balance predicate: the receiver never held the tokens, so there is no balance
/// to put back. Only the counter comes down. At v1.0.0 the proof is nonetheless
/// HANDED the leg's amount, which it links to the leg without moving the
/// balance (`polymesh-dart@406b834` `src/bp/affirmation_proofs.rs` 564–620) —
/// where `build_sender_revert`, `with_balance!`, puts its amount back. It is
/// the receiver affirmation's `no_balance!` path, whose refusal of another
/// amount at build is measured there; this builder's is not measured.
pub fn build_receiver_revert(
    keys: &crate::keys::ConfidentialKeys,
    leg_ref: &polymesh_dart::LegRef,
    leg: &polymesh_dart::LegEncrypted,
    amount: u64,
    state: &mut polymesh_dart::AccountAssetState,
    tree: &crate::chain::Replica,
) -> Result<polymesh_dart::ReceiverRevertAffirmationProof<polymesh_dart::PolymeshLimits, AccountTree>>
{
    crate::warm_dart_parameters();
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    polymesh_dart::ReceiverRevertAffirmationProof::new(
        &mut rng,
        keys.inner(),
        leg_ref,
        leg,
        amount,
        state,
        tree,
    )
    .map_err(|e| anyhow::anyhow!("build the receiver revert: {e:?}"))
}

/// Submits the receiver's revert and confirms it.
///
/// `receiver_revert_affirmation` — the pallet's own word, read out of the
/// vendored metadata beside `sender_revert_affirmation`, not inferred from the
/// event name (`ReceiverAffirmationReverted`).
pub async fn submit_receiver_revert(
    ctx: &mut BurstContext,
    proof: polymesh_dart::ReceiverRevertAffirmationProof<
        polymesh_dart::PolymeshLimits,
        AccountTree,
    >,
) -> Result<Evidence> {
    let chain_proof = Decode::decode(&mut &proof.encode()[..])
        .context("the receiver revert into the chain type")?;
    let call = ctx
        .api
        .call()
        .confidential_assets()
        .receiver_revert_affirmation(chain_proof)?;
    let mut res = submit(ctx, "receiver_revert_affirmation", call).await?;
    confirm(&ctx.api, "receiver_revert_affirmation", &mut res).await
}

#[cfg(test)]
mod tests {
    /// 22g.3 — the dead-socket drill's message for the two reads it meets first:
    /// the read is named, and the line says no extrinsic was submitted.
    #[tokio::test]
    async fn a_named_read_says_which_read_and_that_nothing_was_submitted() {
        let timeout =
            || async { Err::<(), _>(std::io::Error::other("Jsonrpsee error: Request timeout")) };
        let err = named(READ_DART_PARAMETERS, timeout())
            .await
            .expect_err("it failed");
        assert_eq!(
            format!("{err:#}"),
            "reading the chain's DART parameters — no extrinsic was submitted: Jsonrpsee error: \
             Request timeout"
        );
        let err = named(READ_TREE_HEIGHT, timeout())
            .await
            .expect_err("it failed");
        assert!(format!("{err:#}")
            .starts_with("reading the account tree's height — no extrinsic was submitted: "));
    }

    use super::*;
    use polymesh_dart::SettlementBuilder;
    use serde_json::json;

    /// PR 10, 3(c) — THE EXPLORER LINK IS BY BLOCK NUMBER. A number resolves on
    /// the witness once finality has passed, always; a hash we stored at
    /// inclusion may name a block the chain abandoned (F-S6-1), and the link
    /// built from it was dead at Sitting Six.
    #[test]
    fn the_subscan_link_is_by_block_number_never_by_hash() {
        let e = Evidence {
            step: "x",
            extrinsic_hash: vec![0xab],
            block_hash: format!("0x{}", "eb".repeat(32)),
            block_number: 25_833_460,
            events: Vec::new(),
        };
        assert_eq!(
            e.subscan(),
            "https://polymesh-testnet.subscan.io/block/25833460"
        );
        assert!(!e.subscan().contains("0xeb"), "never the hash in the link");
    }

    /// P38 — the inclusion line, and the one case that must not fabricate a block.
    #[test]
    fn the_inclusion_line_carries_block_and_extrinsic_or_says_what_it_lacks() {
        let mut e = Evidence {
            step: "x",
            extrinsic_hash: vec![0xab, 0xcd],
            block_hash: "0x00".into(),
            block_number: 25_761_283,
            events: Vec::new(),
        };
        assert_eq!(e.final_at(), "final at block 25761283, extrinsic 0xabcd");
        e.block_number = 0;
        assert_eq!(
            e.final_at(),
            "final (block number not read), extrinsic 0xabcd",
            "block 0 is a header read that failed, not a block"
        );
    }

    const ENTITY_A: &str = "e1111111-1111-4111-8111-111111111111";
    const ENTITY_B: &str = "e2222222-2222-4222-8222-222222222222";

    /// THE GUARD (rule 15) — the label follows the JOB, not a constant.
    ///
    /// This is the property #111 was about. `issuer("platform")` satisfied every
    /// other test in this crate: it derived deterministically, it separated from
    /// the investor and platform namespaces, it round-tripped. What it did not do
    /// was DIFFER between entities — so every tenant landed on one confidential
    /// account, and no test asked.
    /// THE C10 GUARD (#113) — a resume does not build the create extrinsic.
    ///
    /// Asserted on the plan `run` iterates, not on a description of it. If this
    /// list ever contains `CreateAsset` while an id is already persisted, the
    /// burst mints a second asset under the same neutral code — which is what
    /// assets 14 and 16 are.
    #[test]
    fn a_resume_with_a_persisted_id_does_not_create() {
        let steps = plan(Some(14));
        assert!(
            !steps.contains(&Step::CreateAsset),
            "a resume must ADOPT the persisted asset id, never mint another — \
             on-chain codes are not unique, so the duplicate is undetectable afterwards (#113)"
        );
        // The whole sequence, not just the absence: a plan that dropped the mint
        // would also satisfy the assertion above and leave an asset with no supply.
        assert_eq!(
            steps,
            vec![
                Step::RegisterAccounts,
                Step::RegisterAccountAssets,
                Step::MintAsset
            ]
        );
    }

    #[test]
    fn a_first_attempt_creates() {
        // The other half. A plan that never created would satisfy the resume
        // test forever — the shape of a guard that agrees with itself.
        let steps = plan(None);
        assert!(steps.contains(&Step::CreateAsset));
        assert_eq!(
            steps,
            vec![
                Step::RegisterAccounts,
                Step::CreateAsset,
                Step::RegisterAccountAssets,
                Step::MintAsset
            ]
        );
    }

    #[test]
    fn create_is_the_only_step_a_resume_skips() {
        // Registration and the mint still run on a resume, because both ask the
        // chain what is already true. Only `create_asset` is unconditional and
        // therefore only it must be planned away.
        let first = plan(None);
        let resumed = plan(Some(14));
        let skipped: Vec<_> = first.iter().filter(|s| !resumed.contains(s)).collect();
        assert_eq!(skipped, vec![&Step::CreateAsset]);
    }

    /// 5(a) — STEP 3 ASKS THE CHAIN, and the three answers are three actions.
    /// `register_account_assets` is not idempotent on the pallet's side: a second
    /// registration of a pair is a dispatch error and a fee, and a resumed burst
    /// whose first attempt landed step 3 and lost the result (#115) used to
    /// resubmit it blind. The chain's `AccountAssetRegistrations` decides —
    /// and "could not ask" HALTS. It is not "not registered".
    #[test]
    fn step_three_is_decided_by_the_chains_answer_and_halts_when_it_cannot_ask() {
        assert_eq!(step_three_action(Ok(true)), StepThree::Skip);
        assert_eq!(step_three_action(Ok(false)), StepThree::Submit);
        match step_three_action(Err(anyhow::anyhow!(
            "read AccountAssetRegistrations: timed out"
        ))) {
            StepThree::Halt(why) => assert!(why.contains("timed out"), "{why}"),
            other => panic!("an unreadable answer must halt, not {other:?}"),
        }
    }

    /// 5(b) — THE STATE MOVES WITH THE STEPS, from inside `run`. `burst_state`
    /// used to be written to `registering` by the runner before `run` and to
    /// `complete` after it, so a burst that died anywhere in between — and a
    /// burst whose `create_asset` had LANDED — read `registering` with an asset
    /// id beside it. Each step names the state it enters; `run` announces it
    /// before the step, and the plan is what pins the order.
    #[test]
    fn the_state_a_burst_reads_after_create_asset_landed_is_never_registering() {
        let entered: Vec<BurstState> = plan(None).iter().filter_map(|s| s.entering()).collect();
        assert_eq!(
            entered,
            vec![
                BurstState::Registering,
                BurstState::Creating,
                BurstState::Minting
            ]
        );
        // The step after `create_asset` moves the state past `registering`.
        assert_eq!(
            Step::RegisterAccountAssets.entering(),
            Some(BurstState::Minting)
        );
        // The mint is still minting; no state to enter.
        assert_eq!(Step::MintAsset.entering(), None);
        // A resume adopts the id and never re-enters `creating`.
        let resumed: Vec<BurstState> = plan(Some(14)).iter().filter_map(|s| s.entering()).collect();
        assert_eq!(resumed, vec![BurstState::Registering, BurstState::Minting]);
    }

    const PARTICIPATION_A: &str = "aa111111-1111-4111-8111-111111111111";
    const PARTICIPATION_B: &str = "bb222222-2222-4222-8222-222222222222";

    /// THE C7 GUARD, mirroring the issuer's — two participations, two accounts.
    ///
    /// The property #111 taught. A constant here would satisfy determinism,
    /// namespace separation and round-tripping, and would put every investor in
    /// the venue on ONE confidential account able to decrypt each other's legs.
    /// F5 — THE BUILDER REFUSES WITHOUT A ROOT, and this is the test that was
    /// missing when the strict gate failed cold.
    ///
    /// `SettlementBuilder::new(memo)` leaves `paths: None`, and `build()` returns
    /// `CurveTreeRootNotFound` unconditionally for such a builder. It is not a
    /// warm-versus-cold artefact and not a freshness race: no process state can
    /// make it pass.
    ///
    /// The Phase-0 probe called `encrypt_and_prove(rng, &tree)`, handing the
    /// replica in explicitly. Removing the replica for the runner, I swapped to
    /// `build(rng)` — which needs paths `new()` never sets — and the revealed
    /// path was never exercised through `build` anywhere. The probe proved the
    /// API in its own shape; the runner ran a different one.
    ///
    /// ENTIRELY OFFLINE. `init_params` needs no chain, so the seam that broke is
    /// now watched by the deterministic gate rather than only by a dial.
    #[test]
    fn a_settlement_builder_without_a_root_refuses_to_build() {
        // GATED HERE, not only through `probe_leg`. The census guard cannot see
        // that a helper called on the line above happens to warm the parameters,
        // and it should not have to: a test reordered so the builder runs first
        // would be ungated with nothing to notice. It is a `Once` — a load and a
        // branch — so stating it at the door is cheaper than reasoning about it.
        crate::warm_dart_parameters();
        let (leg, mut rng) = probe_leg();
        let err = SettlementBuilder::<polymesh_dart::PolymeshLimits>::new(b"fiamora")
            .leg(leg)
            .build(&mut rng)
            .expect_err("a builder with no root cannot produce a proof");
        assert!(
            format!("{err:?}").contains("CurveTreeRootNotFound"),
            "the refusal must be the missing root, not something else: {err:?}"
        );
    }

    /// The other half: given a root, the same builder produces a proof.
    ///
    /// Which is what makes the first test a statement about the ROOT rather than
    /// about legs, keys or parameters being wrong.
    #[test]
    fn a_settlement_builder_with_a_root_builds() {
        // GATED HERE, not only through `probe_leg`. The census guard cannot see
        // that a helper called on the line above happens to warm the parameters,
        // and it should not have to: a test reordered so the builder runs first
        // would be ungated with nothing to notice. It is a `Once` — a load and a
        // branch — so stating it at the door is cheaper than reasoning about it.
        crate::warm_dart_parameters();
        let (leg, mut rng) = probe_leg();
        let root = empty_asset_root();
        let proof =
            SettlementBuilder::<polymesh_dart::PolymeshLimits>::new_root(b"fiamora", 42, root)
                .leg(leg)
                .build(&mut rng)
                .expect("a builder given a root builds");
        assert_eq!(
            proof.root_block, 42,
            "the proof binds to the block the root came from"
        );
        assert_eq!(proof.settlement_ref().0.len(), 32);
    }

    /// A revealed leg between two derived accounts. No chain.
    fn probe_leg() -> (polymesh_dart::LegBuilder, rand_chacha::ChaCha20Rng) {
        use crate::keys::MasterKeySource as _;
        use polymesh_dart::{AssetState, LegBuilder, PolymeshLimits};
        // THE ONE GATE (see `warm_dart_parameters`). A bare `init_params()` here
        // raced the prover-state tests' proof work and deadlocked rayon.
        crate::warm_dart_parameters();
        // 32 bytes of nothing — the keys only have to be well-formed.
        const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let source = crate::keys::EnvMasterSeed::new(MASTER.into());
        let issuer = source
            .confidential(&DerivationLabel::issuer("e-1"))
            .unwrap();
        let investor = source
            .confidential(&DerivationLabel::investor("p-1"))
            .unwrap();
        let platform = source
            .confidential(&DerivationLabel::platform_tier0())
            .unwrap();
        let p = platform.inner().public_keys();
        let asset_state =
            AssetState::new::<PolymeshLimits>(7, &[(p.acct, p.enc)], &[p.enc]).unwrap();
        let mut leg = LegBuilder::new(
            issuer.inner().public_keys(),
            investor.inner().public_keys(),
            asset_state,
            100,
            Vec::new(),
        );
        // RULING 22 — the shape the runner actually builds.
        leg.config.reveal_asset_id = true;
        (
            leg,
            <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy(),
        )
    }

    /// An empty asset tree's root. Enough for a REVEALED leg, which never asks
    /// the lookup for a membership path — only for its root and block.
    fn empty_asset_root() -> polymesh_dart::curve_tree::CompressedCurveTreeRoot<
        { polymesh_dart::ASSET_TREE_L },
        { polymesh_dart::ASSET_TREE_M },
        polymesh_dart::curve_tree::AssetTreeConfig,
    > {
        use polymesh_dart::curve_tree::{AssetTreeConfig, CurveTreeMemoryBackend, ProverCurveTree};
        let tree: ProverCurveTree<
            { polymesh_dart::ASSET_TREE_L },
            { polymesh_dart::ASSET_TREE_M },
            AssetTreeConfig,
            CurveTreeMemoryBackend<
                { polymesh_dart::ASSET_TREE_L },
                { polymesh_dart::ASSET_TREE_M },
                AssetTreeConfig,
            >,
            polymesh_dart::Error,
        > = ProverCurveTree::new(1).expect("an empty asset tree");
        tree.root().expect("its root")
    }

    /// F4 — THE REFERENCE SURVIVES THE ROUNDTRIP, offline.
    ///
    /// `SettlementRef` wraps `[u8; 32]`, which SCALE encodes with no length
    /// prefix; a `Vec<u8>` encodes with one. Building the chain type by encoding a
    /// `Vec` and decoding the result therefore shifts every byte, and it does so
    /// SILENTLY — a valid-looking reference that matches nothing. Adoption would
    /// never fire and every resume would create a second settlement.
    #[test]
    fn a_settlement_reference_roundtrips_byte_for_byte() {
        let bytes: Vec<u8> = (0u8..32).collect();
        let ours = settlement_ref_from(&bytes).expect("32 bytes is a reference");
        assert_eq!(ours.0.to_vec(), bytes, "the bytes must survive unchanged");

        // The encoding a fixed array produces carries NO length prefix — which is
        // the whole reason the Vec route is wrong.
        assert_eq!(
            ours.encode().len(),
            32,
            "a fixed 32-byte reference encodes to 32 bytes; a length prefix here is the bug"
        );
        assert_ne!(
            bytes.encode().len(),
            32,
            "a Vec DOES carry a prefix — if this ever stops being true the hazard is gone"
        );
    }

    #[test]
    fn a_reference_of_the_wrong_width_refuses() {
        // Loud rather than truncating. A short or long reference is corruption,
        // and silently padding it would produce the same never-matches failure.
        assert!(settlement_ref_from(&[0u8; 31]).is_err());
        assert!(settlement_ref_from(&[0u8; 33]).is_err());
        assert!(settlement_ref_from(&[]).is_err());
    }

    #[test]
    fn two_participations_two_investor_labels() {
        let a = investor_label_for(PARTICIPATION_A).unwrap();
        let b = investor_label_for(PARTICIPATION_B).unwrap();
        assert_ne!(
            a, b,
            "two participations must derive two investor accounts — a constant label here \
             puts every investor on ONE account (C7, and #111's lesson)"
        );
    }

    #[test]
    fn the_investor_label_names_the_participation_the_job_carries() {
        // Not merely "different": THIS participation's. A label that hashed the
        // job id would pass the test above and leave the account unrecoverable
        // from the participation it belongs to.
        let label = investor_label_for(PARTICIPATION_A).unwrap();
        assert_eq!(label.as_str(), format!("investor/{PARTICIPATION_A}"));
    }

    #[test]
    fn the_investor_label_canonicalises_case() {
        // Why it parses rather than passing text through. Two spellings of one
        // participation must not become two confidential accounts.
        assert_eq!(
            investor_label_for(&PARTICIPATION_A.to_uppercase()).unwrap(),
            investor_label_for(PARTICIPATION_A).unwrap()
        );
    }

    #[test]
    fn an_investor_job_without_a_participation_refuses_rather_than_defaulting() {
        // The failure mode that produced #111 was a DEFAULT, not an error.
        assert!(investor_label_for("").is_err());
        assert!(investor_label_for("platform").is_err());
        assert!(investor_label_for("not-a-uuid").is_err());
    }

    #[test]
    fn issuer_and_investor_labels_never_collide() {
        // The two namespaces are separate by prefix. If a participation uuid ever
        // equalled a legal-entity uuid, the two accounts must still differ.
        let issuer = DerivationLabel::issuer(PARTICIPATION_A);
        let investor = investor_label_for(PARTICIPATION_A).unwrap();
        assert_ne!(issuer, investor);
    }

    #[test]
    fn two_jobs_two_labels() {
        let a = subject_label_for(Some(&json!({"legalEntityId": ENTITY_A}))).unwrap();
        let b = subject_label_for(Some(&json!({"legalEntityId": ENTITY_B}))).unwrap();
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
        let label = subject_label_for(Some(&json!({"legalEntityId": ENTITY_A}))).unwrap();
        assert_eq!(label.as_str(), format!("issuer/{ENTITY_A}"));
    }

    #[test]
    fn a_job_without_an_entity_refuses_rather_than_defaulting() {
        // The failure mode that produced #111 was a DEFAULT, not an error. A
        // burst with no entity must stop, because the alternative is a burst that
        // silently picks someone.
        assert!(subject_label_for(Some(&json!({"supply": "1000"}))).is_err());
        assert!(subject_label_for(None).is_err());
    }

    #[test]
    fn the_label_matches_the_committed_contract() {
        // End to end across the seam, on the file both languages read: the job
        // the app writes derives the label this service will use.
        let contract = crate::jobs::tests_support::committed_contract();
        let label = subject_label_for(contract.get("params")).unwrap();
        assert_eq!(label.as_str(), format!("issuer/{ENTITY_A}"));
    }

    /// C30's ask-the-chain, THROUGH THE SEAM (PR 10, G1): the settle runner asks
    /// `SettlementState` at the finalized head and adopts a settlement the chain
    /// holds. Driven through a recorded stand-in — the first caller of the seam.
    #[tokio::test]
    async fn settlement_exists_asks_settlement_state_through_the_seam() {
        use crate::reads::{keys, Recorded, RecordedReads};
        let held = [0x11u8; 32];
        let unknown = [0x22u8; 32];
        let reads = RecordedReads::at(
            25_871_126,
            polymesh_api_client::BlockHash::from_slice(&[7u8; 32]),
        )
        .record(keys::settlement_state(&held), Recorded::Bytes(vec![0]))
        .record(keys::settlement_state(&unknown), Recorded::Absent);
        assert!(
            settlement_exists(&reads, &held).await.unwrap(),
            "the chain holds it"
        );
        assert!(
            !settlement_exists(&reads, &unknown).await.unwrap(),
            "the chain has never seen it"
        );
        // A read the stand-in cannot answer is an ERROR, never "does not exist":
        // "not found" and "could not ask" are the two facts C30 keeps apart.
        assert!(settlement_exists(&reads, &[0x33u8; 32]).await.is_err());
    }

    /// 3(d) — THE ASSET ROOT AT THE FINALIZED HEAD, through the seam: the
    /// prover binds its settlement proof to the root the finalized chain
    /// published, never to one a fork can take away. Fresh and stale.
    #[tokio::test]
    async fn current_asset_root_reads_the_root_at_the_finalized_head() {
        use crate::reads::{keys, AssetRootRead, Recorded, RecordedReads};
        crate::warm_dart_parameters();
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("after 1970")
            .as_millis() as u64;
        let root = empty_asset_root();
        let fresh = RecordedReads::at(
            25_871_126,
            polymesh_api_client::BlockHash::from_slice(&[7u8; 32]),
        )
        .record(
            keys::ASSET_TREE_CURRENT_ROOT,
            Recorded::AssetRoot(AssetRootRead {
                block_number: 25_871_100,
                timestamp_ms: now_ms - 1_000,
                root: root.encode(),
            }),
        );
        let read = current_asset_root(&fresh).await.expect("a fresh root");
        assert_eq!(read.block_number, 25_871_100);
        assert!(
            read.age < std::time::Duration::from_secs(60),
            "{:?}",
            read.age
        );
        assert_eq!(read.root.encode(), root.encode(), "the root, as published");

        // Older than the asset window (24 h): refused BEFORE a proof is built.
        let stale = RecordedReads::at(1, polymesh_api_client::BlockHash::from_slice(&[7u8; 32]))
            .record(
                keys::ASSET_TREE_CURRENT_ROOT,
                Recorded::AssetRoot(AssetRootRead {
                    block_number: 1,
                    timestamp_ms: now_ms - 2 * 24 * 3600 * 1000,
                    root: root.encode(),
                }),
            );
        assert!(
            current_asset_root(&stale).await.is_err(),
            "a stale root is refused"
        );
    }

    /// 3(d) — A LEG READ AT THE SAME FINALIZED STATE AS THE ROOT, through the seam.
    #[tokio::test]
    async fn read_settlement_leg_decodes_the_seams_bytes_and_names_a_cleared_leg() {
        use crate::reads::{keys, Recorded, RecordedReads};
        use polymesh_dart::{AssetState, Leg, PolymeshLimits};
        crate::warm_dart_parameters();
        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .unwrap();
        let a = source
            .confidential(&DerivationLabel::issuer("l-1"))
            .unwrap();
        let b = source
            .confidential(&DerivationLabel::investor("l-2"))
            .unwrap();
        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(3, &[(p.acct, p.enc)], &[p.enc]).unwrap();
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().unwrap();
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            a.inner().public_keys().enc,
            b.inner().public_keys().enc,
            3,
            5,
        )
        .unwrap()
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .unwrap();
        let reference = polymesh_dart::SettlementRef([0x5au8; 32]);
        let reads = RecordedReads::at(9, polymesh_api_client::BlockHash::from_slice(&[9u8; 32]))
            .record(
                keys::settlement_leg(&reference.0, 0),
                Recorded::Bytes(encrypted.encode()),
            )
            .record(keys::settlement_leg(&reference.0, 1), Recorded::Absent);
        let leg = read_settlement_leg(&reads, reference, 0)
            .await
            .expect("the leg");
        assert_eq!(
            leg.encode(),
            encrypted.encode(),
            "decoded from the seam's bytes, byte for byte"
        );
        let err = read_settlement_leg(&reads, reference, 1)
            .await
            .unwrap_err()
            .to_string();
        assert!(err.contains("holds no leg 1"), "{err}");
    }

    /// THE MEDIATOR'S AFFIRMATION, BUILT OFFLINE — the first proof this PR signs.
    ///
    /// No chain: a leg is encrypted to our seat directly, the mediator's slice is
    /// taken out of it by index, and the proof is built and VERIFIED against that
    /// same slice. `verify` is the crate's own check, so this is not a test that
    /// the constructor returned something — it is a test that what it returned
    /// satisfies the verifier the pallet will run.
    ///
    /// Both directions, because `accept` is the whole decision: an approval and a
    /// rejection must each build and each verify, and a constructor that ignored
    /// the flag would pass a test that only tried one.
    #[test]
    fn the_mediator_affirmation_builds_and_verifies_both_ways() {
        use polymesh_dart::{AssetState, Leg, LegRef, PolymeshLimits, SettlementRef};
        crate::warm_dart_parameters();

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let issuer = source
            .confidential(&DerivationLabel::issuer("aff-e1"))
            .expect("issuer");
        let investor = source
            .confidential(&DerivationLabel::investor("aff-p1"))
            .expect("investor");

        // The asset registers our platform key at index 0 holding BOTH roles,
        // exactly as `create_asset` does.
        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(11, &[(p.acct, p.enc)], &[p.enc])
            .expect("an asset state");
        let (enc_keys, med_keys) = asset
            .get_encryption_and_mediator_keys()
            .expect("the seat's keys");

        let leg = Leg::new(
            issuer.inner().public_keys().enc,
            investor.inner().public_keys().enc,
            11,
            500,
        )
        .expect("a leg");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = leg
            .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");

        let leg_ref = LegRef::new(SettlementRef([9u8; 32]), 0);
        let mine = encrypted
            .mediator_encryption(0)
            .expect("our seat's slice of the leg");

        for accept in [true, false] {
            let proof = build_mediator_affirmation(&leg_ref, &encrypted, &seat, 0, accept)
                .unwrap_or_else(|e| panic!("build with accept={accept}: {e:#}"));
            assert_eq!(
                proof.accept, accept,
                "the proof must carry the decision it was built with"
            );
            assert_eq!(proof.key_index, 0, "and the seat it was built under");
            proof
                .verify(&mine)
                .unwrap_or_else(|e| panic!("verify with accept={accept}: {e:?}"));
        }
    }

    /// A SEAT WE DO NOT OCCUPY REFUSES, rather than affirming as somebody else.
    ///
    /// `key_index` indexes the asset's registered encryption keys. Asking for an
    /// index the leg has no mediator at must fail loudly — an affirmation built
    /// under the wrong seat is either unverifiable or, worse, a signature
    /// attributed to a mediator who did not make it.
    #[test]
    fn an_affirmation_under_a_seat_we_do_not_hold_refuses() {
        use polymesh_dart::{AssetState, Leg, LegRef, PolymeshLimits, SettlementRef};
        crate::warm_dart_parameters();

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(12, &[(p.acct, p.enc)], &[p.enc])
            .expect("an asset state");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        // DISTINCT PARTIES. The crate refuses a leg from an account to itself
        // (`SameSenderAndReceiverNotAllowed`) — a rule worth knowing, and one the
        // first draft of this fixture tripped over.
        let from = source
            .confidential(&DerivationLabel::issuer("aff-e2"))
            .expect("sender");
        let to = source
            .confidential(&DerivationLabel::investor("aff-p2"))
            .expect("receiver");
        let leg = Leg::new(
            from.inner().public_keys().enc,
            to.inner().public_keys().enc,
            12,
            1,
        )
        .expect("a leg");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = leg
            .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");

        let leg_ref = LegRef::new(SettlementRef([3u8; 32]), 0);
        // The asset has ONE mediator, at index 0. Seat 7 is nobody's.
        let err = build_mediator_affirmation(&leg_ref, &encrypted, &seat, 7, true)
            .expect_err("a seat we do not hold must refuse");
        let text = format!("{err:#}");
        assert!(
            text.contains("no mediator encryption at seat 7"),
            "the refusal must name the seat: {text}"
        );
    }

    /// SENDER AND RECEIVER AFFIRMATIONS, BUILT AND VERIFIED OFFLINE.
    ///
    /// Both are proved against the crate's own `verify`, so this is not "the
    /// constructor returned something" — it is "the verifier the pallet runs
    /// accepts what we built".
    ///
    /// DISTINCT KEYS FROM BIRTH. The crate refuses a leg from an account to
    /// itself (`SameSenderAndReceiverNotAllowed`), so a self-settlement is not
    /// representable and no fixture may reach for one key twice. Written that
    /// way here rather than discovered, which is how the mediator fixture met it.
    ///
    /// THE REPLICA IS FRESH AND CARRIES ITS BLOCK. A proof binds to the tree's
    /// block and the verifier looks that block up — F5's lesson, which cost a
    /// cold-path failure when a builder was handed a tree with no root.
    #[test]
    fn sender_and_receiver_affirmations_build_and_verify() {
        use polymesh_dart::{AssetState, Leg, LegRef, PolymeshLimits, SettlementRef};
        crate::warm_dart_parameters();

        const ASSET: u32 = 21;
        const AMOUNT: u64 = 400;

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("the platform seat");
        let sender = source
            .confidential(&DerivationLabel::issuer("sr-e1"))
            .expect("sender");
        let receiver = source
            .confidential(&DerivationLabel::investor("sr-p1"))
            .expect("receiver");
        assert_ne!(
            sender.inner().public_keys().enc.encode(),
            receiver.inner().public_keys().enc.encode(),
            "distinct keys from birth — a self-settlement is unrepresentable"
        );

        // The asset, with our platform key as the single mediator/auditor seat.
        let p = seat.inner().public_keys();
        let asset = AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc])
            .expect("asset state");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");

        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let leg = Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg");
        let (_, encrypted, _) = leg
            .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
            .expect("encrypt");

        // Both accounts registered, and the SENDER funded — a sender affirming
        // more than it holds is a different test; this one is about the proof.
        let did = [4u8; 32];
        let (mut sender_state, _) = sender
            .inner()
            .init_asset_state(ASSET, 0, &did)
            .expect("sender state");
        let (mut receiver_state, _) = receiver
            .inner()
            .init_asset_state(ASSET, 0, &did)
            .expect("receiver state");

        let mut tree: crate::chain::Replica = crate::chain::Replica::new(2).expect("account tree");
        for state in [&sender_state, &receiver_state] {
            let leaf = state
                .current_commitment()
                .expect("commitment")
                .as_leaf_value()
                .expect("leaf");
            tree.insert(leaf).expect("insert");
        }

        // FUND THE SENDER through the crate's own mint transition, so the state
        // it affirms from is one the protocol produced rather than one we posed.
        let minted = crate::prover_state::replay(
            &sender,
            &did,
            ASSET,
            &tree,
            &[crate::prover_state::Operation::Mint { amount: 1_000 }],
        )
        .expect("mint into the sender");
        sender_state = minted;
        let leaf = sender_state
            .current_commitment()
            .expect("commitment")
            .as_leaf_value()
            .expect("leaf");
        tree.insert(leaf).expect("insert the funded leaf");
        tree.set_block_number(77).expect("the tree knows its block");

        let root = tree.root().expect("a root to verify against");
        let leg_ref = LegRef::new(SettlementRef([5u8; 32]), 0);

        // THE SENDER.
        let before = sender_state.current_commitment().unwrap().encode();
        let sender_proof = build_sender_affirmation(
            &sender,
            &leg_ref,
            AMOUNT,
            &encrypted,
            &mut sender_state,
            &tree,
        )
        .expect("the sender affirmation builds");
        sender_proof
            .verify(&encrypted, &root, &mut rng)
            .expect("and the verifier the pallet runs accepts it");

        // THE ADVANCE IS PROVISIONAL, and this is what ruling 23 rests on: the
        // successor sits in `pending_state` and `current_state` has NOT moved,
        // so nothing is committed until inclusion promotes it.
        assert_eq!(
            sender_state.current_commitment().unwrap().encode(),
            before,
            "building a proof must not advance the CURRENT state — the successor is pending"
        );
        assert!(
            sender_state.pending_state.is_some(),
            "and the successor must be waiting there"
        );

        // THE LEG'S AMOUNT, NOT A CHOICE (chain chore 7; the review's finding
        // 4): one more than the leg encrypts is REFUSED WHEN BUILT, by the
        // crate's own check against the leg — measured, not left to a verifier.
        let refused = build_receiver_affirmation(
            &receiver,
            &leg_ref,
            &encrypted,
            AMOUNT + 1,
            &mut receiver_state.clone(),
            &tree,
        )
        .expect_err("a receiver affirmation for another amount does not build");
        assert!(
            format!("{refused:#}").contains("amount does not match"),
            "{refused:#}"
        );

        // THE RECEIVER, against the same leg.
        let receiver_proof = build_receiver_affirmation(
            &receiver,
            &leg_ref,
            &encrypted,
            AMOUNT,
            &mut receiver_state,
            &tree,
        )
        .expect("the receiver affirmation builds");
        receiver_proof
            .verify(&encrypted, &root, &mut rng)
            .expect("and verifies");
        assert!(
            receiver_state.pending_state.is_some(),
            "the receiver's advance is provisional too"
        );
    }

    /// THE WHOLE ARC OFFLINE: affirm, promote, claim — and the promote is the
    /// hinge ruling 23 turns on.
    ///
    /// Each proof advances the account into `pending_state`. Production promotes
    /// that ONLY after inclusion is confirmed, and this test does the same
    /// between steps — so the claim is built from a state the chain has
    /// (notionally) accepted, exactly as the runner will do it.
    ///
    /// Building the claim without promoting first is the mutation below, and it
    /// is the mistake that would otherwise be found on chain.
    #[test]
    fn the_receiver_affirms_then_claims_from_a_promoted_state() {
        use polymesh_dart::{AssetState, Leg, LegRef, PolymeshLimits, SettlementRef};
        crate::warm_dart_parameters();

        const ASSET: u32 = 31;
        const AMOUNT: u64 = 250;

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let sender = source
            .confidential(&DerivationLabel::issuer("claim-e1"))
            .expect("sender");
        let receiver = source
            .confidential(&DerivationLabel::investor("claim-p1"))
            .expect("receiver");

        let p = seat.inner().public_keys();
        let asset =
            AssetState::new::<PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc]).expect("asset");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        let did = [6u8; 32];
        let (mut state, _) = receiver
            .inner()
            .init_asset_state(ASSET, 0, &did)
            .expect("receiver state");

        let mut tree: crate::chain::Replica = crate::chain::Replica::new(2).expect("tree");
        let insert = |tree: &mut crate::chain::Replica, st: &polymesh_dart::AccountAssetState| {
            let leaf = st
                .current_commitment()
                .expect("commitment")
                .as_leaf_value()
                .expect("leaf");
            tree.insert(leaf).expect("insert");
        };
        insert(&mut tree, &state);
        tree.set_block_number(101).expect("block");
        let leg_ref = LegRef::new(SettlementRef([8u8; 32]), 0);

        // STEP 1 — affirm. The successor is pending; current has not moved.
        let affirmation =
            build_receiver_affirmation(&receiver, &leg_ref, &encrypted, AMOUNT, &mut state, &tree)
                .expect("the receiver affirmation builds");
        affirmation
            .verify(&encrypted, tree.root().expect("root"), &mut rng)
            .expect("and verifies");
        assert!(state.pending_state.is_some(), "provisional until included");

        // STEP 2 — INCLUSION CONFIRMED, so the advance is promoted and the new
        // leaf joins the tree. This is the only place production writes the
        // cache, and the only reason the claim below has a state to work from.
        assert!(
            state.commit_pending_state().expect("promote"),
            "there was a pending state to promote"
        );
        insert(&mut tree, &state);
        tree.set_block_number(102).expect("block");

        // STEP 3 — claim, from the promoted state and a replica that holds it.
        let claim =
            build_receiver_claim(&receiver, &leg_ref, AMOUNT, &encrypted, &mut state, &tree)
                .expect("the claim builds from a promoted state");
        claim
            .verify(&encrypted, tree.root().expect("root"), &mut rng)
            .expect("and the verifier the pallet runs accepts it");
        assert!(
            state.pending_state.is_some(),
            "the claim's own advance is provisional too — the cache waits for inclusion again"
        );
    }

    /// THE REFUSAL ARC, OFFLINE: affirm, promote, revert — and the revert
    /// verifies against the same leg the affirmation committed.
    ///
    /// A refusal that leaves a balance locked is not a refusal (C40), so this is
    /// the proof that unlocks it. The crate generates it with
    /// `verifier_has_balance_decreased: Some(false)` — the balance comes back —
    /// and the amount is the SAME one the affirmation committed, because a
    /// revert is an affirmation undone rather than a second movement.
    ///
    /// The mutation naming a different amount is the one that matters: a revert
    /// for less would leave part of the balance encumbered forever, and a revert
    /// for more would be a mint by another name. Both fail verification.
    #[test]
    fn a_sender_affirms_then_reverts_the_same_amount() {
        use polymesh_dart::{AssetState, Leg, LegRef, SettlementRef};
        crate::warm_dart_parameters();

        const ASSET: u32 = 61;
        const AMOUNT: u64 = 320;

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let sender = source
            .confidential(&DerivationLabel::issuer("rev-e1"))
            .expect("sender");
        let receiver = source
            .confidential(&DerivationLabel::investor("rev-p1"))
            .expect("receiver");

        let p = seat.inner().public_keys();
        let asset =
            AssetState::new::<polymesh_dart::PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc])
                .expect("asset");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        let did = [9u8; 32];
        let (state, _) = sender
            .inner()
            .init_asset_state(ASSET, 0, &did)
            .expect("sender state");
        let mut tree: crate::chain::Replica = crate::chain::Replica::new(2).expect("tree");
        let insert = |tree: &mut crate::chain::Replica, st: &polymesh_dart::AccountAssetState| {
            let leaf = st
                .current_commitment()
                .expect("commitment")
                .as_leaf_value()
                .expect("leaf");
            tree.insert(leaf).expect("insert");
        };
        insert(&mut tree, &state);

        // Fund the sender through the crate's own mint, so what it affirms from
        // is a state the protocol produced.
        let mut state = crate::prover_state::replay(
            &sender,
            &did,
            ASSET,
            &tree,
            &[crate::prover_state::Operation::Mint { amount: 1_000 }],
        )
        .expect("mint");
        insert(&mut tree, &state);
        tree.set_block_number(201).expect("block");

        let leg_ref = LegRef::new(SettlementRef([7u8; 32]), 0);

        // AFFIRM, then promote as inclusion would.
        let affirmed =
            build_sender_affirmation(&sender, &leg_ref, AMOUNT, &encrypted, &mut state, &tree)
                .expect("the sender affirmation builds");
        affirmed
            .verify(&encrypted, tree.root().expect("root"), &mut rng)
            .expect("and verifies");
        assert!(state.commit_pending_state().expect("promote"));
        insert(&mut tree, &state);
        tree.set_block_number(202).expect("block");

        // REVERT the same amount, from the promoted state.
        let reverted =
            build_sender_revert(&sender, &leg_ref, AMOUNT, &encrypted, &mut state, &tree)
                .expect("the revert builds from the affirmed state");
        reverted
            .verify(&encrypted, tree.root().expect("root"), &mut rng)
            .expect("and the verifier the pallet runs accepts it");
        assert!(
            state.pending_state.is_some(),
            "the revert's advance is provisional too — the cache waits for inclusion"
        );
    }

    /// C41'S FOUR READINGS, OFFLINE — the gate's measurement proven in miniature.
    ///
    /// `sender-state` prints `balance` and `counter` for a settlement's sender.
    /// This drives the same affirm → reject → revert arc the gate performs and
    /// asserts the relationships the founder will read off the screen, so the
    /// measurement is proven before it is ever performed live.
    ///
    ///   R0  before the affirmation
    ///   R1  after it            — balance down by EXACTLY the leg amount, counter +1
    ///   R2  after the rejection — MUST EQUAL R1
    ///   R3  after the revert    — MUST EQUAL R0, both figures, to the digit
    ///
    /// R2 IS THE ONE WORTH EXPLAINING. `MediatorAffirmationProof` takes no
    /// `AccountAssetState`, so a rejection cannot touch any account — there is
    /// no call to make between R1 and R2, and the assertion is that nothing
    /// moved. An invariance is a measurement: it proves the rejection alone
    /// releases nothing, and that only the revert does.
    ///
    /// This is the arithmetic, not the plumbing. The reader's node-dialling and
    /// database halves are the walkthrough's; what can be proven deterministically
    /// is that the figures it reports stand in these relations (C54).
    #[test]
    fn the_refusal_arc_restores_the_sender_to_the_digit() {
        use polymesh_dart::{AssetState, Leg, LegRef, SettlementRef};
        crate::warm_dart_parameters();

        const ASSET: u32 = 62;
        const AMOUNT: u64 = 320;
        const MINTED: u64 = 1_000;

        let source = crate::keys::EnvMasterSeed::new(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef".into(),
        );
        let seat = source
            .confidential(&DerivationLabel::platform_tier0())
            .expect("seat");
        let sender = source
            .confidential(&DerivationLabel::issuer("c41-e1"))
            .expect("sender");
        let receiver = source
            .confidential(&DerivationLabel::investor("c41-p1"))
            .expect("receiver");

        let p = seat.inner().public_keys();
        let asset =
            AssetState::new::<polymesh_dart::PolymeshLimits>(ASSET, &[(p.acct, p.enc)], &[p.enc])
                .expect("asset");
        let (enc_keys, med_keys) = asset.get_encryption_and_mediator_keys().expect("keys");
        let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
        let (_, encrypted, _) = Leg::new(
            sender.inner().public_keys().enc,
            receiver.inner().public_keys().enc,
            ASSET,
            AMOUNT,
        )
        .expect("leg")
        .encrypt(&mut rng, Default::default(), enc_keys, med_keys, Vec::new())
        .expect("encrypt");

        let did = [9u8; 32];
        let (state, _) = sender
            .inner()
            .init_asset_state(ASSET, 0, &did)
            .expect("sender state");
        let mut tree: crate::chain::Replica = crate::chain::Replica::new(2).expect("tree");
        let insert = |tree: &mut crate::chain::Replica, st: &polymesh_dart::AccountAssetState| {
            let leaf = st
                .current_commitment()
                .expect("commitment")
                .as_leaf_value()
                .expect("leaf");
            tree.insert(leaf).expect("insert");
        };
        insert(&mut tree, &state);

        let mut state = crate::prover_state::replay(
            &sender,
            &did,
            ASSET,
            &tree,
            &[crate::prover_state::Operation::Mint { amount: MINTED }],
        )
        .expect("mint");
        insert(&mut tree, &state);
        tree.set_block_number(301).expect("block");

        // R0 — what the reader prints before anything is affirmed.
        let r0 = (state.current_state.balance, state.current_state.counter);
        assert_eq!(
            r0.0, MINTED,
            "the mint is the sender's whole balance before the arc begins"
        );

        let leg_ref = LegRef::new(SettlementRef([8u8; 32]), 0);

        // R1 — the sender affirms, and inclusion promotes.
        build_sender_affirmation(&sender, &leg_ref, AMOUNT, &encrypted, &mut state, &tree)
            .expect("the sender affirmation builds");
        assert!(state.commit_pending_state().expect("promote"));
        insert(&mut tree, &state);
        tree.set_block_number(302).expect("block");
        let r1 = (state.current_state.balance, state.current_state.counter);

        assert_eq!(
            r1.0,
            r0.0 - AMOUNT,
            "the send DEBITS the balance by exactly the leg amount — there is no separate \
             encumbrance field, which is why the leg amount is printed beside it"
        );
        assert_eq!(
            r1.1,
            r0.1 + 1,
            "and raises the pending-transaction counter by one"
        );

        // R2 — the mediator rejects. THERE IS NO CALL TO MAKE HERE, and that is
        // the point: `MediatorAffirmationProof` takes no `AccountAssetState`, so
        // a rejection cannot reach an account. The assertion is that nothing
        // moved, which is what proves the rejection alone releases nothing.
        let r2 = (state.current_state.balance, state.current_state.counter);
        assert_eq!(
            r2, r1,
            "a rejection must not move the sender's balance or counter — if this ever \
             differs, the mediator has grown a reach into accounts that it must not have"
        );

        // R3 — the revert, promoted as inclusion would.
        build_sender_revert(&sender, &leg_ref, AMOUNT, &encrypted, &mut state, &tree)
            .expect("the revert builds from the affirmed state");
        assert!(state.commit_pending_state().expect("promote"));
        let r3 = (state.current_state.balance, state.current_state.counter);

        assert_eq!(
            r3, r0,
            "the revert restores the sender to the digit — `get_state_for_reversing_send` is \
             the exact inverse of `get_state_for_send`, and A1 discharges on this equality"
        );
        assert_eq!(r3.0, MINTED, "balance back to the mint");
        assert_eq!(r3.1, r0.1, "and the counter back to where it started");
    }

    /// The vendored chain's `ConfidentialAssets` errors, by name and index —
    /// read from the metadata the bindings were generated from, not a list.
    fn confidential_asset_errors() -> Vec<(String, u8)> {
        use scale_info::TypeDef;
        let v14 = crate::metadata::vendored_v14().expect("the vendored metadata");
        let pallet = v14
            .pallets
            .iter()
            .find(|p| p.name == "ConfidentialAssets")
            .expect("the pallet");
        let ty = v14
            .types
            .resolve(pallet.error.as_ref().expect("its errors").ty.id)
            .expect("the error type");
        let TypeDef::Variant(errors) = &ty.type_def else {
            panic!("the pallet's errors are an enum");
        };
        errors
            .variants
            .iter()
            .map(|v| (v.name.clone(), v.index))
            .collect()
    }

    /// STOP 5 — EVERY GLOSSED REFUSAL IS ONE THE VENDORED CHAIN CAN RAISE.
    /// Read from the live metadata (rule 15), so a re-vendor that renames or
    /// drops one is red here rather than a gloss that silently never fires.
    #[test]
    fn every_glossed_refusal_is_an_error_the_vendored_chain_can_raise() {
        let errors = confidential_asset_errors();
        for (name, _) in REFUSAL_WORDS {
            let short = name
                .strip_prefix("ConfidentialAssets.")
                .expect("a ConfidentialAssets error");
            assert!(
                errors.iter().any(|(n, _)| n == short),
                "{name} is not an error of the vendored ConfidentialAssets pallet"
            );
        }
    }

    /// STOP 5 — THE REFUSAL READS IN PLAIN ENGLISH, AND ONLY THE SIX GAIN WORDS.
    /// A `MissingRequiredClaim` decoded as the chain's own dispatch error —
    /// `Module { index: 70, error: [<its index>, 0, 0, 0] }` — gains its
    /// sentence after the refusal's own words; a refusal outside the six
    /// (`SettlementNotPending`) reads exactly as it did.
    #[test]
    fn a_missing_claim_refusal_reads_in_plain_english() {
        let errors = confidential_asset_errors();
        let index_of = |name: &str| {
            errors
                .iter()
                .find(|(n, _)| n == name)
                .map(|(_, i)| *i)
                .unwrap_or_else(|| panic!("{name} in the vendored metadata"))
        };
        let decode = |name: &str| {
            let bytes = [3u8, 70, index_of(name), 0, 0, 0];
            <crate::polymesh::types::sp_runtime::DispatchError as Decode>::decode(&mut &bytes[..])
                .unwrap_or_else(|e| panic!("{name} as the chain's DispatchError: {e}"))
        };
        let missing = decode("MissingRequiredClaim");
        let read = with_refusal_words("the refusal's own words".into(), &missing);
        assert_eq!(
            read,
            format!(
                "the refusal's own words — ConfidentialAssets.MissingRequiredClaim: {}",
                REFUSAL_WORDS[0].1
            )
        );
        assert!(read.contains("Polymesh requires a role claim"), "{read}");
        let other = decode("SettlementNotPending");
        assert_eq!(
            with_refusal_words("the refusal's own words".into(), &other),
            "the refusal's own words",
            "a refusal outside the six reads exactly as it did"
        );
    }
}
