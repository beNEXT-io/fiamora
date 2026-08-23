//! Emit a registration proof as hex so a polkadot.js driver can submit it and
//! decode the dispatch error precisely. The prover/submitter split the
//! dart-testing-cli uses via --write/--read, for the same reason.
use anyhow::Result;
use codec::Encode;
use hkdf::Hkdf;
use polymesh_dart::{AccountKeys, AccountRegistrationProof, EncryptionKeyRegistrationProof, PolymeshLimits};
use sha2::Sha256;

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

fn main() -> Result<()> {
    polymesh_dart::init::init_params().map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let mut rng = rand::thread_rng();
    let master = std::env::var("SPIKE_MASTER_SECRET").unwrap_or_else(|_| "spike-0001-master-throwaway".into());
    let issuer_did = did("0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb");
    let label = std::env::var("SPIKE_LABEL").unwrap_or_else(|_| "issuer/0".into());
    let k = account_from_master(&master, &label)?;
    eprintln!("label: {label}");

    let acct = AccountRegistrationProof::<PolymeshLimits>::new(&mut rng, &[k.clone()], &issuer_did)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let enc = EncryptionKeyRegistrationProof::<PolymeshLimits>::new(&mut rng, &[k.enc.clone()], &issuer_did)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;

    println!("ACCT_PROOF=0x{}", hex::encode(acct.encode()));
    println!("ENC_PROOF=0x{}", hex::encode(enc.encode()));
    println!("ACCT_PUBKEY=0x{}", hex::encode(k.public_keys().acct.encode()));
    println!("ENC_PUBKEY=0x{}", hex::encode(k.public_keys().enc.encode()));
    Ok(())
}
