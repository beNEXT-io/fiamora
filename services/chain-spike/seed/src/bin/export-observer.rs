//! Export import-ready confidential-account material for the hosted testnet UI.
//! Writes to a gitignored file. Never prints key material.
use anyhow::Result;
use hkdf::Hkdf;
use polymesh_dart::AccountKeys;
use sha2::Sha256;
use std::fmt::Write as _;

fn seed_hex(master: &str, label: &str) -> Result<String> {
    let hk = Hkdf::<Sha256>::new(Some(b"fiamora-spike-0001"), master.as_bytes());
    let mut okm = [0u8; 32];
    hk.expand(label.as_bytes(), &mut okm).map_err(|e| anyhow::anyhow!("{e}"))?;
    Ok(hex::encode(okm))
}

fn main() -> Result<()> {
    dotenvy::from_path(".env").ok();
    polymesh_dart::init::init_params().map_err(|e| anyhow::anyhow!("{e:?}"))?;
    let master = std::env::var("SPIKE_MASTER_SECRET")
        .unwrap_or_else(|_| "spike-0001-master-throwaway".into());

    let rows = [
        ("issuer",   "issuer/3",         "5GU5mGBydNV5EfCsD2U14Fjd6coKhdUv8XEj1oGFCcZYcexK", "0x56121724b1981ec1a2e093839294dc2556478d804e20dcf43d23de3770992deb"),
        ("investor", "investor/0",       "5D743Tz1PTcLYMBQS1eJhtSWcKNRS2gibwG6D2Ci1vBRUqFk", "0x4f444e6e6adc8c25c50be4b70387f09b4968741391352a5e7d818d36e79ccea0"),
        ("platform", "platform/auditor", "5E1w9hEhF3j7Ru31XwtxuWUfRemKF3YxL3sxQZWPT48eWW5s", "0xea2091195316943a96249121078effab6f2acf06ac79de9508cdad14594f7652"),
    ];

    let mut out = String::new();
    writeln!(out, "# SPIKE-0001 — observation-deck keys (TESTNET, THROWAWAY, BURN AFTER)\n")?;
    writeln!(out, "Import at https://testnet-confidential.polymesh.live/")?;
    writeln!(out, "Asset under observation: id **3** (FSPK, \"Fiamora Spike Equity\", decimals 0).\n")?;
    writeln!(out, "These keys are worthless testnet material and are still treated as secrets:")?;
    writeln!(out, "this file is gitignored, and nothing here has been pasted into chat or a PR.\n")?;
    writeln!(out, "Derivation: HKDF-SHA256(master, salt=\"fiamora-spike-0001\", info=label) -> hex -> AccountKeys::from_seed\n")?;

    for (role, label, ss58, did) in rows {
        let s = seed_hex(&master, label)?;
        let k = AccountKeys::from_seed(&s).map_err(|e| anyhow::anyhow!("{e:?}"))?;
        let p = k.public_keys();
        writeln!(out, "## {role}\n")?;
        writeln!(out, "- signer (SS58): `{ss58}`")?;
        writeln!(out, "- identity DID : `{did}`")?;
        writeln!(out, "- derivation label: `{label}`")?;
        writeln!(out, "- account public key   : `0x{}`", p.acct.to_string())?;
        writeln!(out, "- encryption public key: `0x{}`", p.enc.to_string())?;
        writeln!(out, "- **import seed (SECRET)**: `0x{s}`\n")?;
    }
    writeln!(out, "The platform's encryption key is asset 3's sole auditor key AND its mediator key")?;
    writeln!(out, "(mediators map to index 0 of encKeys) — one key, both roles.")?;

    std::fs::write(".local/observer-keys.md", out)?;
    println!("wrote .local/observer-keys.md ({} accounts). Key material NOT printed.", rows.len());
    Ok(())
}
