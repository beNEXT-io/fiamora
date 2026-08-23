//! Compare locally-generated DART parameters against the chain's cached copy.
use anyhow::{Context, Result};
use polymesh_api::Api;

#[tokio::main]
async fn main() -> Result<()> {
    dotenvy::from_path(".env").ok();
    let api = Api::new(&std::env::var("POLYMESH_WS").unwrap_or_else(|_| "wss://testnet-rpc.polymesh.live".into())).await?;

    let chain = api.query().confidential_assets().cached_dart_parameters().await
        .context("read cache")?.context("cache empty")?;
    println!("chain  : {} bytes", chain.len());
    println!("  head : {}", hex::encode(&chain[..32.min(chain.len())]));

    polymesh_dart::init::init_params().map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let mut local = Vec::new();
    polymesh_dart::init::save_params(&mut local).map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!("local  : {} bytes", local.len());
    println!("  head : {}", hex::encode(&local[..32.min(local.len())]));

    println!("identical: {}", local == chain);
    if local.len() == chain.len() {
        let diff = local.iter().zip(chain.iter()).filter(|(a, b)| a != b).count();
        println!("same length, {diff} differing bytes");
    } else {
        println!("length differs by {}", local.len() as i64 - chain.len() as i64);
        // Does the chain blob start where ours does, offset by a prefix?
        for off in [0usize, 1, 2, 4, 8] {
            if chain.len() > off && local.len() >= chain.len() - off {
                let m = local[..(chain.len() - off).min(64)] == chain[off..(off + 64).min(chain.len())];
                println!("  chain[{off}..] matches local[0..]: {m}");
            }
        }
    }
    Ok(())
}
