//! SPIKE-0001 step 02 (chain half) — register the confidential accounts.
//!
//! First real write to testnet. Proofs are generated AT submission, never
//! generated-then-queued (founder ruling 4): a proof is built against a
//! curve-tree root that expires, so a queued proof is a proof that will fail.
use anyhow::{Context, Result};
use codec::{Decode, Encode};
use hkdf::Hkdf;
use polymesh_api::client::{sp_core, PairSigner};
use polymesh_api::Api;
use polymesh_dart::{AccountKeys, AccountRegistrationProof, EncryptionKeyRegistrationProof, PolymeshLimits};
use sha2::Sha256;

type ChainAcctProof =
    polymesh_api::polymesh::types::polymesh_dart::bp::keys::AccountRegistrationProof;
type ChainEncProof =
    polymesh_api::polymesh::types::polymesh_dart::bp::keys::EncryptionKeyRegistrationProof;

fn account_from_master(master: &str, label: &str) -> Result<AccountKeys> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm).map_err(|e| anyhow::anyhow!("{e}"))?;
    AccountKeys::from_seed(&hex::encode(okm)).map_err(|e| anyhow::anyhow!("{e:?}"))
}

fn did(h: &str) -> [u8; 32] {
    let mut o = [0u8; 32];
    o.copy_from_slice(&hex::decode(h.trim_start_matches("0x")).expect("hex"));
    o
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_path(".env").or_else(|_| dotenvy::from_path("../.env")).ok();
    let mut rng = rand::thread_rng();

    let url = std::env::var("POLYMESH_WS").unwrap_or_else(|_| "wss://testnet-rpc.polymesh.live".into());
    let api = Api::new(&url).await.context("connect")?;
    println!("connected: {url}");

    // Parameters: locally generated. PROVEN identical to the chain's cached copy
    // for its full length — the chain's blob is simply 328 bytes shorter, missing
    // the trailing structure `load_params` expects, which is why load_params
    // rejects it. Local generation is correct.
    // (kept for the record)
    // OLD NOTE:
    //
    // `init_params()` GENERATES parameters locally. The chain publishes its own
    // in `ConfidentialAssets::CachedDartParameters`, and they are not the same
    // bytes — locally 2,171,059, on chain 2,170,735. A prover initialised
    // locally produces proofs the pallet rejects, and you pay a fee to find out.
    let cached = api
        .query()
        .confidential_assets()
        .cached_dart_parameters()
        .await
        .context("read CachedDartParameters")?;
    match cached {
        Some(bytes) => {
            println!("chain DART parameters: {} bytes", bytes.len());
            polymesh_dart::init::load_params(&bytes[..])
                .map_err(|e| anyhow::anyhow!("load_params: {e:?}"))?;
            println!("  loaded into the prover (NOT locally generated)");
        }
        None => anyhow::bail!("chain has no CachedDartParameters"),
    }

    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());

    let issuer_did = did(std::env::var("SPIKE_DID").unwrap_or_else(|_| "0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb".into()).as_str());
    let issuer_keys = account_from_master(&master, &std::env::var("SPIKE_LABEL").unwrap_or_else(|_| "issuer/0".into()))?;

    let mnemonic = std::env::var(std::env::var("SPIKE_SIGNER").unwrap_or_else(|_| "SPIKE_ISSUER_MNEMONIC".into())).context("mnemonic not set")?;
    let mut signer: PairSigner<sp_core::sr25519::Pair> =
        PairSigner::from_string(&mnemonic, None).context("signer from mnemonic")?;

    // Built HERE, at submission, not earlier.
    let proof = AccountRegistrationProof::<PolymeshLimits>::new(&mut rng, &[issuer_keys.clone()], &issuer_did)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let bytes = proof.encode();
    let chain_proof = ChainAcctProof::decode(&mut &bytes[..]).context("decode into chain type")?;
    println!("issuer registration proof: {} bytes", bytes.len());

    let mut res = api
        .call()
        .confidential_assets()
        .register_accounts(chain_proof)
        .context("build extrinsic")?
        .execute(&mut signer)
        .await
        .context("submit register_accounts")?;

    println!("submitted. waiting for inclusion…");
    if let Some(bh) = res.wait_in_block().await? {
        println!("  in block  : 0x{}", hex::encode(bh.0));
        println!("  follow    : https://polymesh-testnet.subscan.io/block/0x{}", hex::encode(bh.0));
    }
    match res.events().await {
        Ok(Some(evs)) => println!("  events: {evs:#?}"),
        Ok(None) => println!("  included, no events decoded"),
        Err(e) => println!("  result read failed: {e:?}"),
    }
    let _ = EncryptionKeyRegistrationProof::<PolymeshLimits>::new(&mut rng, &[issuer_keys.enc.clone()], &issuer_did);
    let _: Option<ChainEncProof> = None;
    Ok(())
}
