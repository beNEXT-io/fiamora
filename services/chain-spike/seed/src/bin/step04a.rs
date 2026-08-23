//! SPIKE-0001 step 04a — register the issuer's account FOR asset 3.
//! An account must hold state for an asset before it can be minted to.
use anyhow::{Context, Result};
use codec::{Decode, Encode};
use hkdf::Hkdf;
use polymesh_api::client::{sp_core, PairSigner};
use polymesh_api::Api;
use polymesh_dart::{AccountKeys, BatchedAccountAssetRegistrationProof, PolymeshLimits};
use sha2::Sha256;

type ChainProof = polymesh_api::polymesh::types::polymesh_dart::bp::account::BatchedAccountAssetRegistrationProof;

fn account_from_master(master: &str, label: &str) -> Result<AccountKeys> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm).map_err(|e| anyhow::anyhow!("{e}"))?;
    AccountKeys::from_seed(&hex::encode(okm)).map_err(|e| anyhow::anyhow!("{e:?}"))
}
fn did(h: &str) -> [u8; 32] {
    let mut o = [0u8; 32];
    o.copy_from_slice(&hex::decode(h.trim_start_matches("0x")).unwrap());
    o
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_path(".env").ok();
    let api = Api::new(&std::env::var("POLYMESH_WS")
        .unwrap_or_else(|_| "wss://testnet-rpc.polymesh.live".into())).await?;

    // Parameters from the chain — v0.1.0's load_params accepts the chain's cache.
    let cached = api.query().confidential_assets().cached_dart_parameters().await?
        .context("no cached params")?;
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!("loaded {} bytes of chain DART parameters", cached.len());

    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());
    let label = std::env::var("SPIKE_LABEL").unwrap_or_else(|_| "issuer/3".into());
    let did_hex = std::env::var("SPIKE_DID")
        .unwrap_or_else(|_| "0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb".into());
    let signer_var = std::env::var("SPIKE_SIGNER").unwrap_or_else(|_| "SPIKE_ISSUER_MNEMONIC".into());
    let asset_id: u32 = std::env::var("SPIKE_ASSET").unwrap_or_else(|_| "3".into()).parse()?;

    let keys = account_from_master(&master, &label)?;
    let identity = did(&did_hex);
    // thread_rng is neither Send nor Sync; the batched prover parallelises.
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();
    let params = polymesh_dart::curve_tree::get_account_curve_tree_parameters();

    let t = std::time::Instant::now();
    let (proof, _state) = BatchedAccountAssetRegistrationProof::<PolymeshLimits>::new(
        &mut rng, &[(keys.clone(), asset_id, 0)], &identity, params,
    ).map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let bytes = proof.encode();
    println!("account-asset registration proof: {} bytes in {:?}", bytes.len(), t.elapsed());

    let chain_proof = ChainProof::decode(&mut &bytes[..]).context("decode into chain type")?;
    let mut signer: PairSigner<sp_core::sr25519::Pair> =
        PairSigner::from_string(&std::env::var(&signer_var)?, None)?;

    let mut res = api.call().confidential_assets()
        .register_account_assets(chain_proof)?
        .execute(&mut signer).await.context("submit register_account_assets")?;

    if let Some(bh) = res.wait_in_block().await? {
        println!("  in block  : 0x{}", hex::encode(bh.0));
        println!("  follow    : https://polymesh-testnet.subscan.io/block/0x{}", hex::encode(bh.0));
    }
    match res.events().await {
        Ok(Some(evs)) => {
            let s = format!("{evs:?}");
            for m in ["AccountAssetRegistered", "ExtrinsicSuccess", "ExtrinsicFailed"] {
                if s.contains(m) { println!("  event: {m}"); }
            }
        }
        Ok(None) => println!("  no events"),
        Err(e) => println!("  result read failed: {e:?}"),
    }
    Ok(())
}
