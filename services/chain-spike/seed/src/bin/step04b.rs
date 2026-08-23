//! SPIKE-0001 step 04b — mint to the issuer's confidential account.
//!
//! Q10(e) EXHIBIT: the mint amount is PUBLIC. `AssetMinted` carries amount and
//! total_supply in the clear. Only holdings and transfers are private; issuance
//! is not.
use anyhow::{Context, Result};
use codec::{Decode, Encode};
use hkdf::Hkdf;
use polymesh_api::client::{sp_core, PairSigner};
use polymesh_api::Api;
use polymesh_dart::curve_tree::*;
use polymesh_dart::{AccountKeys, AssetMintingProof, PolymeshLimits, ACCOUNT_TREE_L, ACCOUNT_TREE_M};
use sha2::Sha256;

type Replica = ProverCurveTree<
    ACCOUNT_TREE_L, ACCOUNT_TREE_M, AccountTreeConfig,
    CurveTreeMemoryBackend<ACCOUNT_TREE_L, ACCOUNT_TREE_M, AccountTreeConfig>,
    polymesh_dart::Error,
>;
type ChainMintProof = polymesh_api::polymesh::types::polymesh_dart::bp::asset::AssetMintingProof;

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

/// Reads every committed leaf and rebuilds the prover's view of the account tree.
async fn build_replica(api: &Api) -> Result<Replica> {
    let height = api.query().confidential_assets().account_curve_tree_height().await?;
    let next = api.query().confidential_assets().next_account_leaf_index().await?;
    let mut tree = Replica::new(height)?;
    for i in 0..next {
        if let Some(leaf) = api.query().confidential_assets().account_leaves(i).await? {
            tree.insert(Decode::decode(&mut &leaf.encode()[..])?)?;
        }
    }
    let upd = api.query().confidential_assets().account_curve_tree_last_update().await?;
    tree.set_block_number(upd.block_number)?;
    println!("replica: {next} leaves, root block {}", upd.block_number);
    Ok(tree)
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_path(".env").ok();
    let api = Api::new(&std::env::var("POLYMESH_WS")
        .unwrap_or_else(|_| "wss://testnet-rpc.polymesh.live".into())).await?;
    let cached = api.query().confidential_assets().cached_dart_parameters().await?
        .context("no params")?;
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| anyhow::anyhow!("{e:?}"))?;

    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());
    let asset_id: u32 = std::env::var("SPIKE_ASSET").unwrap_or_else(|_| "3".into()).parse()?;
    let amount: u64 = std::env::var("SPIKE_AMOUNT").unwrap_or_else(|_| "1000".into()).parse()?;
    let issuer_did = did("0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb");
    let keys = account_from_master(&master, "issuer/3")?;

    let (mut state, _) = keys.init_asset_state(asset_id, 0, &issuer_did)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;

    let tree = build_replica(&api).await?;
    let mut rng = <rand_chacha::ChaCha20Rng as rand::SeedableRng>::from_entropy();

    let t = std::time::Instant::now();
    let proof = AssetMintingProof::<PolymeshLimits, AccountTreeConfig>::new(
        &mut rng, &keys, &issuer_did, &mut state, &tree, amount,
    ).map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let bytes = proof.encode();
    println!("mint proof: {} bytes in {:?} (amount {amount})", bytes.len(), t.elapsed());

    let mut signer: PairSigner<sp_core::sr25519::Pair> =
        PairSigner::from_string(&std::env::var("SPIKE_ISSUER_MNEMONIC")?, None)?;
    let mut res = api.call().confidential_assets()
        .mint_asset(ChainMintProof::decode(&mut &bytes[..])?)?
        .execute(&mut signer).await.context("submit mint_asset")?;

    if let Some(bh) = res.wait_in_block().await? {
        println!("  in block  : 0x{}", hex::encode(bh.0));
        println!("  follow    : https://polymesh-testnet.subscan.io/block/0x{}", hex::encode(bh.0));
    }
    match res.events().await {
        Ok(Some(evs)) => {
            let s = format!("{evs:?}");
            for m in ["AssetMinted", "AccountStateLeafInserted", "ExtrinsicSuccess", "ExtrinsicFailed"] {
                if s.contains(m) { println!("  event: {m}"); }
            }
            // Q10(e): the amount is in the clear in the event.
            if let Some(i) = s.find("AssetMinted") {
                println!("\n  Q10(e) EXHIBIT — AssetMinted, in the clear:");
                println!("  {}", &s[i..(i + 260).min(s.len())].replace('\n', " "));
            }
        }
        Ok(None) => println!("  no events"),
        Err(e) => println!("  result read failed: {e:?}"),
    }

    let d = api.query().confidential_assets().details(asset_id).await?;
    println!("\n  asset {asset_id} totalSupply now: {:?}", d.map(|x| x.total_supply));
    Ok(())
}
