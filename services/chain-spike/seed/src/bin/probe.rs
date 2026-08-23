//! THE SCALE JOINT — the one thing the whole Rust-native architecture rests on.
//!
//! polymesh-dart builds the proof. polymesh-api's generated type is what the
//! extrinsic takes. If the bytes of one do not decode as the other, the
//! two-crate plan fails on day one.
use codec::{Decode, Encode};
use polymesh_dart::{AccountKeys, AccountRegistrationProof};

type ChainProof = polymesh_api::polymesh::types::polymesh_dart::bp::keys::AccountRegistrationProof;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    polymesh_dart::init::init_params().map_err(|e| format!("{e:?}"))?;
    let mut rng = rand::thread_rng();

    // Use from_seed, NOT MasterSeed::derive_account_keys — the latter produces
    // keys whose proof does not verify (recorded in the report).
    let keys = AccountKeys::from_seed("spike-scale-joint").map_err(|e| format!("{e:?}"))?;
    let identity = [7u8; 32];

    let proof = AccountRegistrationProof::<()>::new(&mut rng, &[keys], &identity)
        .map_err(|e| format!("{e:?}"))?;
    proof.verify(&identity).map_err(|e| format!("{e:?}"))?;

    let bytes = proof.encode();
    println!("dart proof  : {} bytes, self-verifies", bytes.len());

    match ChainProof::decode(&mut &bytes[..]) {
        Ok(chain) => {
            println!("DECODE      : OK — polymesh-api accepted polymesh-dart's bytes");
            let round = chain.encode();
            println!("re-encode   : {} bytes", round.len());
            println!("byte-identical round trip: {}", round == bytes);
            if round != bytes {
                println!("  !! bytes differ — the joint is lossy");
            }
        }
        Err(e) => {
            println!("DECODE      : FAILED — {e:?}");
            println!("  the Rust-native path does not hold as assumed; reopen Q2.");
        }
    }
    Ok(())
}
