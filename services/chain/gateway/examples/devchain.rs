//! THE LOCAL CHAIN'S OWN ACTS — how the next upgrade is rehearsed (chain chore
//! 7, stop 4; `services/chain/README.md`, *The local chain*). Not the gateway:
//! an example beside it, built with `cargo build --example devchain`, never in
//! the production binary.
//!
//! ```text
//! devchain params <out.json>        OFFLINE: the genesis entry for the chain's DART parameter cache
//! devchain params-check <file>      OFFLINE: does this pin load a chain's cached parameter bytes?
//! devchain status <ss58>            an account's balance and DID
//! devchain cdd <ss58>               an identity for the account (if it has none), then 5,000 POLYX
//! devchain claims <ss58>            the three roles' default claims to the account's DID
//! ```
//!
//! The last three sign with the DEVELOPMENT chain's published genesis keys and
//! nothing else, and REFUSE a node that is not loopback (`CHAIN_NODE_WS`) and a
//! chain whose name is not *Polymesh Testnet Develop*. Those keys hold nothing
//! on any other chain; nothing here can sign on Testnet or Mainnet.
use anyhow::{bail, Context, Result};
use fiamora_chain_gateway::polymesh::types::polymesh_primitives::identity_claim::{Claim, Scope};
use fiamora_chain_gateway::Api;
use polymesh_api_client::sp_core::crypto::Ss58Codec as _;
use polymesh_api_client::sp_core::{sr25519, Pair as _};
use polymesh_api_client::{AccountId, ChainApi as _, IdentityId, PairSigner};

const POLYX: u128 = 1_000_000;

/// The one chain these acts are for, by the name its spec gives it.
const DEVELOPMENT_CHAIN: &str = "Polymesh Testnet Develop";

/// testnet-dev's identity 1: the genesis's only DID registrar and its
/// `confidentialAssets.trustedIssuer` (Polymesh `src/chain_spec/testnet_runtime.rs`
/// 124, 133–135, at 5a69307). `//Eve`, a CDD provider, is refused a
/// registration — *Only DID registrars (formerly CDD service providers) are
/// allowed* — and its transfer was refused too, so every act here is identity 1's.
const IDENTITY_ONE: &str = "//polymesh_1";

#[tokio::main]
async fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().collect();
    let (command, target) = match args.as_slice() {
        [_, c, t] => (c.as_str(), t.as_str()),
        _ => bail!(
            "usage: devchain <params|params-check> <file> | devchain <status|cdd|claims> <ss58>"
        ),
    };
    match command {
        "params" => return params(target),
        "params-check" => return params_check(target),
        _ => {}
    }

    let ws = std::env::var("CHAIN_NODE_WS").context("CHAIN_NODE_WS is not set")?;
    if !ws.starts_with("ws://127.0.0.1:") {
        bail!("REFUSING: {ws} is not a loopback node");
    }
    let api = Api::new(&ws)
        .await
        .with_context(|| format!("connect {ws}"))?;
    let chain: String = api
        .client()
        .request("system_chain", Default::default())
        .await
        .context("system_chain")?;
    if chain != DEVELOPMENT_CHAIN {
        bail!("REFUSING: the node's chain is {chain:?}, not {DEVELOPMENT_CHAIN:?}");
    }
    let account = AccountId::from_ss58check(target)
        .map_err(|e| anyhow::anyhow!("{target}: not an SS58 address: {e:?}"))?;
    let raw: [u8; 32] = account.0;
    println!("chain     : {chain} at {ws}");
    println!("account   : {target}");

    match command {
        "status" => {}
        "cdd" => {
            if let Some(did) = fiamora_chain_gateway::chain::did_for(&api, raw).await? {
                println!(
                    "· the account already has DID {} — not registered again",
                    did.hex()
                );
            } else {
                // The registration grants 100,000 POLYX on this runtime (measured).
                let call =
                    api.call()
                        .identity()
                        .cdd_register_did_with_cdd(account, vec![], None)?;
                settle(
                    &api,
                    "identity.cdd_register_did_with_cdd (identity 1, the DID registrar)",
                    call.submit_and_watch(&mut signer(IDENTITY_ONE)?).await?,
                )
                .await?;
            }
            // Each genesis key holds 6,000 POLYX: 100,000 is refused `FundsUnavailable`.
            let call = api
                .call()
                .balances()
                .transfer_allow_death(account.into(), 5_000 * POLYX)?;
            settle(
                &api,
                "balances.transfer_allow_death 5,000 POLYX (identity 1)",
                call.submit_and_watch(&mut signer(IDENTITY_ONE)?).await?,
            )
            .await?;
        }
        "claims" => {
            // ONE DID, ALL THREE ROLES: the platform signer creates the asset,
            // and registers the seat's encryption key and DART account, which is
            // where the pallet checks the auditor's and mediator's claims.
            let did = fiamora_chain_gateway::chain::did_for(&api, raw)
                .await?
                .context("the account has no DID — run `cdd` first")?;
            let mut issuer = signer(IDENTITY_ONE)?;
            for scope in ["DART:AssetCreator", "DART:Auditor", "DART:Mediator"] {
                let call = api.call().identity().add_claim(
                    IdentityId(did.0),
                    Claim::KnowYourCustomer(Scope::Custom(scope.as_bytes().to_vec())),
                    None,
                )?;
                settle(
                    &api,
                    &format!("identity.add_claim KnowYourCustomer(Custom({scope:?})) (identity 1)"),
                    call.submit_and_watch(&mut issuer).await?,
                )
                .await?;
            }
        }
        other => bail!("unknown command {other:?}"),
    }

    let free = api.query().system().account(account).await?.data.free;
    println!("balance   : {}.{:06} POLYX", free / POLYX, free % POLYX);
    match fiamora_chain_gateway::chain::did_for(&api, raw).await? {
        Some(did) => println!("DID       : {}", did.hex()),
        None => println!("DID       : none"),
    }
    Ok(())
}

/// THE GENESIS ENTRY FOR THE PARAMETER CACHE (F4). The gateway proves with the
/// chain's own parameters, `ConfidentialAssets::CachedDartParameters`, and a
/// chain built from genesis never caches them: only `on_runtime_upgrade` does
/// (measured at `5a69307` and at `df73b93`). At `5a69307` an upgrade left an
/// existing cache in place; since `df73b93` (#2031) an upgrade regenerates a
/// cache that the current protocol version did not write. This writes
/// `{key, value}`: the storage key, and the SCALE value of
/// `polymesh_dart::init::save_params` at this pin — the bytes `load_params`
/// reads, and what an upgrade of the matching protocol version writes. Add the
/// pair to `genesis.raw.top` of `build-spec --chain testnet-dev --raw`.
fn params(out: &str) -> Result<()> {
    let mut bytes = Vec::new();
    polymesh_dart::init::save_params(&mut bytes)
        .map_err(|e| anyhow::anyhow!("save_params: {e:?}"))?;
    let mut key = polymesh_api_client::sp_core::hashing::twox_128(b"ConfidentialAssets").to_vec();
    key.extend(polymesh_api_client::sp_core::hashing::twox_128(
        b"CachedDartParameters",
    ));
    let value = codec::Encode::encode(&bytes);
    let json = format!(
        "{{\"key\":\"0x{}\",\"value\":\"0x{}\",\"params_len\":{}}}\n",
        hex::encode(&key),
        hex::encode(&value),
        bytes.len()
    );
    std::fs::write(out, json).with_context(|| format!("write {out}"))?;
    println!(
        "params    : {} B ({} B as SCALE) under 0x{} → {out}",
        bytes.len(),
        value.len(),
        hex::encode(&key)
    );
    Ok(())
}

/// WHAT THIS PIN MAKES OF A CHAIN'S CACHED PARAMETER BYTES (F4): its own
/// parameters first, generated; then the file loaded as the gateway loads the
/// chain's (`load_params`); then saved back and compared with both. Measured
/// with Testnet's cache on 12 November: `REFUSED — ArkworksSerializationError(InvalidData)`.
fn params_check(file: &str) -> Result<()> {
    let mut own = Vec::new();
    polymesh_dart::init::save_params(&mut own)
        .map_err(|e| anyhow::anyhow!("save_params: {e:?}"))?;
    let cached = std::fs::read(file).with_context(|| format!("read {file}"))?;
    println!("this pin's own : {} B", own.len());
    println!("the file       : {} B", cached.len());
    match polymesh_dart::init::load_params(&cached[..]) {
        Err(e) => println!("load_params    : REFUSED — {e:?}"),
        Ok(()) => {
            let mut after = Vec::new();
            polymesh_dart::init::save_params(&mut after)
                .map_err(|e| anyhow::anyhow!("save_params after load: {e:?}"))?;
            println!("load_params    : accepted");
            println!(
                "saved back     : {} B — equal to the file: {} · equal to this pin's own: {}",
                after.len(),
                after == cached,
                after == own
            );
        }
    }
    Ok(())
}

fn signer(uri: &str) -> Result<PairSigner<sr25519::Pair>> {
    let pair =
        sr25519::Pair::from_string(uri, None).map_err(|e| anyhow::anyhow!("{uri}: {e:?}"))?;
    Ok(PairSigner::new(pair))
}

/// Waits for the extrinsic's finalized block and says it, or names the refusal.
async fn settle(
    api: &Api,
    what: &str,
    mut res: polymesh_api_client::TransactionResults<Api>,
) -> Result<()> {
    let hash = res
        .wait_finalized()
        .await?
        .context("no finalized block for the extrinsic")?;
    if let Err(e) = res.ok().await {
        let detail = match res.extrinsic_result().await? {
            Some(polymesh_api_client::ExtrinsicResult::Failed(_, err)) => {
                use polymesh_api_client::EnumInfo as _;
                format!("{} — {}", err.as_name(), err.as_docs().join(" "))
            }
            Some(_) => "the result reads as success".to_string(),
            None => "no extrinsic result".to_string(),
        };
        bail!("{what}: refused — {e} — {detail}");
    }
    let header = api
        .client()
        .get_block_header(Some(hash))
        .await?
        .context("the block's header")?;
    println!("✓ {what} — finalized in block {} ({hash:?})", header.number);
    Ok(())
}
