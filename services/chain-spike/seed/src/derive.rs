//! Account derivation for the spike.
//!
//! FOUNDER RULING: accounts derive as `HKDF(master_seed, account_label)` fed to
//! `AccountKeys::from_seed`.
//!
//! WHY NOT THE CRATE'S OWN PATH: `MasterSeed::derive_account_keys("m/i")`
//! produces keys whose registration proof does not verify (see the report's Q3
//! and the upstream bug appendix). `from_seed` verifies, so the hierarchy is
//! rebuilt one level up — HKDF gives us the single-master property the custody
//! question needs, and `from_seed` gives us keys that work.
//!
//! CAVEAT, recorded rather than buried: this is OUR KDF path, not the crate's
//! `m/i` path. They are different schemes and they derive different keys. Which
//! one becomes permanent is an explicit decision for the custody slice —
//! especially if upstream fixes `derive_account_keys`, which would make the
//! crate's own hierarchy available again.
use anyhow::Result;
use hkdf::Hkdf;
use polymesh_dart::AccountKeys;
use sha2::Sha256;

/// Derives one account's keys from the master secret and a stable label.
pub fn account_from_master(master: &str, label: &str) -> Result<AccountKeys> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm)
        .map_err(|e| anyhow::anyhow!("hkdf expand: {e}"))?;
    // `from_seed` takes a &str and hashes it; hex keeps it printable and stable.
    AccountKeys::from_seed(&hex::encode(okm)).map_err(|e| anyhow::anyhow!("{e:?}"))
}
