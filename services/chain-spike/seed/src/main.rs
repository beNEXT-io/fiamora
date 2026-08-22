//! SPIKE-0001 — `fiamora-dart`
//!
//! A throwaway CLI that drives the confidential-asset loop against Polymesh
//! TESTNET. Every subcommand prints what it did so the console output is the
//! demo, which is what the spike is for.
//!
//! Two dependencies, deliberately:
//!   - `polymesh-dart` (GPL-3.0, pinned by rev) — proofs, keys, leg decryption
//!   - `polymesh-api`  (Apache-2.0)             — extrinsics, storage, events
//!
//! The crate does no chain I/O of its own; the pallet accepts nothing but
//! proofs. That split is the architecture, and it was decided by the system
//! rather than by us.

use anyhow::{Context, Result};
use codec::Encode;
use polymesh_dart::{AccountKeys, AccountRegistrationProof, MasterSeed};

fn main() -> Result<()> {
    let cmd = std::env::args().nth(1).unwrap_or_else(|| "selftest".into());
    match cmd.as_str() {
        "selftest" => selftest(),
        other => {
            eprintln!("unknown subcommand: {other}");
            eprintln!("usage: fiamora-dart selftest");
            std::process::exit(2);
        }
    }
}

/// Offline, free, no chain: prove the pieces fit before spending anything.
fn selftest() -> Result<()> {
    println!("== fiamora-dart selftest (offline) ==\n");

    // 1. Parameters. Must run before ANY key generation or proving.
    let t0 = std::time::Instant::now();
    let size = polymesh_dart::init::init_params().map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!("init_params: {size} bytes of parameters in {:?}", t0.elapsed());

    // 2. Key material, and its serialised shape (Q3).
    let seed = MasterSeed::from_seed("spike-0001-throwaway-issuer");
    let derived = seed
        .derive_account_keys("m/0")
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let pubs = derived.public_keys();
    println!("\nderived account keys from a master seed at path m/0");
    println!("  account public key    : {}", pubs.acct.to_string());
    println!("  encryption public key : {}", pubs.enc.to_string());
    println!("  account pk SCALE bytes: {}", pubs.acct.encode().len());
    println!("  enc     pk SCALE bytes: {}", pubs.enc.encode().len());
    println!("  AccountPublicKeys pair: {} bytes", pubs.encode().len());

    // The round-trip that matters for platform custody later.
    let again = MasterSeed::from_seed("spike-0001-throwaway-issuer")
        .derive_account_keys("m/0")
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let deterministic = again.public_keys().encode() == pubs.encode();
    println!("  same seed + path -> same keys: {deterministic}");
    anyhow::ensure!(deterministic, "key derivation is not deterministic");

    let from_str = AccountKeys::from_seed("spike-0001-throwaway-investor")
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!(
        "  AccountKeys::from_seed also works (investor): {}",
        from_str.public_keys().acct.to_string()
    );

    // 3. THE JOINT. A real proof, SCALE-encoded — the bytes that must decode
    //    into polymesh-api's generated type for the Rust-native path to hold.
    let mut rng = rand::thread_rng();
    let identity = [7u8; 32]; // stands in for a DID until step 01 mints a real one
    let t1 = std::time::Instant::now();
    let proof = AccountRegistrationProof::<()>::new(&mut rng, &[derived], &identity)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let elapsed = t1.elapsed();
    let bytes = proof.encode();
    println!("\nAccountRegistrationProof (1 account)");
    println!("  generated in : {elapsed:?}");
    println!("  SCALE size   : {} bytes", bytes.len());

    match proof.verify(&identity) {
        Ok(()) => println!("  self-verify  : OK"),
        Err(e) => println!("  self-verify  : FAILED -> {e:?}"),
    }

    // Which key source produces a verifiable proof? Isolate it rather than guess.
    println!("\n  isolating by key source:");
    for (label, keys) in [
        ("AccountKeys::rand", AccountKeys::rand(&mut rng).map_err(|e| anyhow::anyhow!("{e:?}"))?),
        ("AccountKeys::from_seed", AccountKeys::from_seed("iso-seed").map_err(|e| anyhow::anyhow!("{e:?}"))?),
        ("MasterSeed::derive m/0", MasterSeed::from_seed("iso-master").derive_account_keys("m/0").map_err(|e| anyhow::anyhow!("{e:?}"))?),
    ] {
        let p = AccountRegistrationProof::<()>::new(&mut rng, &[keys], &identity)
            .map_err(|e| anyhow::anyhow!("{e:?}"))?;
        match p.verify(&identity) {
            Ok(()) => println!("    {label:24} -> verifies"),
            Err(e) => println!("    {label:24} -> FAILS: {e:?}"),
        }
    }

    // And does the identity have to match?
    let k = AccountKeys::from_seed("iso-identity").map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let p = AccountRegistrationProof::<()>::new(&mut rng, &[k], &identity)
        .map_err(|e| anyhow::anyhow!("{e:?}"))?;
    println!("    same identity            -> {:?}", p.verify(&identity).is_ok());
    println!("    different identity       -> {:?}", p.verify(&[9u8; 32]).is_ok());

    // The swap could not be tested from outside: `AccountKeys.enc` is an
    // `EncryptionKeyPair` and `.acct` an `AccountKeyPair`, so the two cannot be
    // exchanged in caller code. Worth noting for the bug report — both wrap
    // scalars/points on the SAME curve, so a swapped assignment inside the
    // crate would not be caught by the type system either.

    println!("\n  first 64 bytes: 0x{}", hex::encode(&bytes[..64.min(bytes.len())]));
    Ok(())
}
