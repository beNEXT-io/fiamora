//! SPIKE-0001 step 03 — create ONE confidential asset with the platform as
//! auditor AND mediator.
//!
//! FOUNDER RULING (Q6): decimals = 0. On-chain amounts are TOKEN COUNTS, not
//! money. Money lives in the ledger; whole-token settlement keeps realistic legs
//! inside the flat decrypt zone, and fractionalisation is a deliberate
//! per-instrument decision made against the sqrt-cost table.
use anyhow::{Context, Result};
use hkdf::Hkdf;
use polymesh_api::client::{sp_core, PairSigner};
use polymesh_api::Api;
use polymesh_dart::AccountKeys;
use sha2::Sha256;

fn account_from_master(master: &str, label: &str) -> Result<AccountKeys> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm).map_err(|e| anyhow::anyhow!("{e}"))?;
    AccountKeys::from_seed(&hex::encode(okm)).map_err(|e| anyhow::anyhow!("{e:?}"))
}

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_path(".env").ok();
    let api = Api::new(&std::env::var("POLYMESH_WS")
        .unwrap_or_else(|_| "wss://testnet-rpc.polymesh.live".into())).await?;

    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());
    let platform = account_from_master(&master, "platform/auditor")?;
    let pk = platform.public_keys();

    let mut signer: PairSigner<sp_core::sr25519::Pair> =
        PairSigner::from_string(&std::env::var("SPIKE_ISSUER_MNEMONIC")?, None)?;

    println!("platform acct = {}", pk.acct.to_string());
    println!("platform enc  = {}", pk.enc.to_string());

    let before = api.query().confidential_assets().next_asset_id().await?;
    println!("nextAssetId before: {before}");

    let mut res = api
        .call()
        .confidential_assets()
        .create_asset(
            polymesh_api::polymesh::types::polymesh_primitives::erc20::Name("Fiamora Spike Equity".into()),
            polymesh_api::polymesh::types::polymesh_primitives::erc20::Symbol("FSPK".into()),
            0, // decimals — founder ruling: token counts, not money
            vec![(
                codec::Decode::decode(&mut &codec::Encode::encode(&pk.acct)[..])?,
                codec::Decode::decode(&mut &codec::Encode::encode(&pk.enc)[..])?,
            )].into_iter().collect(),
            vec![codec::Decode::decode(&mut &codec::Encode::encode(&pk.enc)[..])?]
                .into_iter().collect(),
            br#"{"schema":"fiamora.spike.v1","note":"SPIKE-0001"}"#.to_vec(),
        )?
        .execute(&mut signer)
        .await
        .context("submit create_asset")?;

    if let Some(bh) = res.wait_in_block().await? {
        println!("  in block  : 0x{}", hex::encode(bh.0));
        println!("  follow    : https://polymesh-testnet.subscan.io/block/0x{}", hex::encode(bh.0));
    }
    match res.events().await {
        Ok(Some(evs)) => {
            let s = format!("{evs:?}");
            for line in s.split("event: ").skip(1) {
                println!("  event: {}", &line[..line.find(',').unwrap_or(80).min(120)]);
            }
            if s.contains("AssetCreated") { println!("  AssetCreated ✓"); }
        }
        Ok(None) => println!("  no events"),
        Err(e) => println!("  result read failed: {e:?}"),
    }

    let after = api.query().confidential_assets().next_asset_id().await?;
    println!("nextAssetId after : {after}");
    if after > before { println!("ASSET ID = {before}"); }
    Ok(())
}
