//! SPIKE-0001 step 02 — confidential accounts, and the custody round-trip.
//!
//! Derives the issuer's and investor's confidential accounts plus the PLATFORM's
//! auditor/mediator encryption key, and demonstrates the property slice 2 will
//! cite: destroy every per-account seed, keep only the master, re-derive, and
//! get the same keys back.
use anyhow::Result;
use codec::Encode;
use hkdf::Hkdf;
use polymesh_dart::{AccountKeys, AccountRegistrationProof, EncryptionKeyRegistrationProof};
use sha2::Sha256;

fn account_from_master(master: &str, label: &str) -> Result<AccountKeys> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm).map_err(|e| anyhow::anyhow!("{e}"))?;
    AccountKeys::from_seed(&hex::encode(okm)).map_err(|e| anyhow::anyhow!("{e:?}"))
}

fn did(hex_str: &str) -> [u8; 32] {
    let mut out = [0u8; 32];
    out.copy_from_slice(&hex::decode(hex_str.trim_start_matches("0x")).expect("did hex"));
    out
}

fn main() -> Result<()> {
    polymesh_dart::init::init_params().map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let mut rng = rand::thread_rng();

    // The master secret. In the spike it comes from .env; in a real platform it
    // is the one thing custody protects.
    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());

    let issuer_did = did("0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb");
    let investor_did = did("0x4f444e6e6adc8c25c50be4b70387f09b4968741391352a5e7d818d36e79ccea0");
    let platform_did = did("0xea2091195316943a96249121078effab6f2acf06ac79de9508cdad14594f7652");

    println!("== step 02: confidential accounts, derived HKDF(master, label) ==\n");

    let issuer = account_from_master(&master, "issuer/0")?;
    let investor = account_from_master(&master, "investor/0")?;
    let platform = account_from_master(&master, "platform/auditor")?;

    for (label, k) in [("issuer", &issuer), ("investor", &investor), ("platform", &platform)] {
        let p = k.public_keys();
        println!("{label:9} acct={} enc={}", p.acct.to_string(), p.enc.to_string());
    }

    // The proofs the chain will accept. Each binds to its OWN did.
    println!("\nbuilding registration proofs (each bound to its own DID):");
    for (label, k, d) in [
        ("issuer", &issuer, &issuer_did),
        ("investor", &investor, &investor_did),
    ] {
        let t = std::time::Instant::now();
        let proof = AccountRegistrationProof::<()>::new(&mut rng, &[k.clone()], d)
            .map_err(|e| anyhow::anyhow!("{e:?}"))?;
        let ok = proof.verify(d).is_ok();
        println!("  {label:9} {} bytes in {:?}, verifies={ok}", proof.encode().len(), t.elapsed());
        anyhow::ensure!(ok, "{label} registration proof does not verify");
    }

    // The platform registers an ENCRYPTION key — the auditor/mediator role uses a
    // different extrinsic (registerEncryptionKeys) than an account.
    let t = std::time::Instant::now();
    let enc_proof = EncryptionKeyRegistrationProof::<()>::new(&mut rng, &[platform.enc.clone()], &platform_did)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!("  platform  encryption-key proof {} bytes in {:?}", enc_proof.encode().len(), t.elapsed());

    // THE CUSTODY ROUND-TRIP: forget everything, keep only the master.
    println!("\n== custody round-trip: master secret alone restores every account ==");
    let before: Vec<Vec<u8>> = [&issuer, &investor, &platform]
        .iter().map(|k| k.public_keys().encode()).collect();
    drop(issuer);
    drop(investor);
    drop(platform);

    let restored = [
        account_from_master(&master, "issuer/0")?,
        account_from_master(&master, "investor/0")?,
        account_from_master(&master, "platform/auditor")?,
    ];
    let after: Vec<Vec<u8>> = restored.iter().map(|k| k.public_keys().encode()).collect();

    println!("  per-account keys dropped; re-derived from master alone");
    for (i, label) in ["issuer", "investor", "platform"].iter().enumerate() {
        let same = before[i] == after[i];
        println!("    {label:9} restored identical: {same}");
        anyhow::ensure!(same, "{label} did not restore from the master secret");
    }
    println!("\n  ALL THREE restored from one secret. That is the custody property.");
    Ok(())
}
