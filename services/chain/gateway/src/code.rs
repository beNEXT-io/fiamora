//! THE NEUTRAL ON-CHAIN CODE — SPEC-0004 C12.
//!
//! # Everything in `createAsset` is public forever
//!
//! Name, symbol, decimals, and the full auditor/mediator key sets are on chain
//! in the clear, and `AssetMinted` publishes amount and total supply. Only
//! holdings and transfers are private. So the name and symbol are the one place
//! a tenant's identity, an instrument type or a deal's shape could leak — and
//! once leaked, permanently, to anyone who opens the explorer.
//!
//! **The u32 is the identity.** The chain asset id is the only identifier the
//! protocol cares about. The name and symbol are labels, and this slice treats
//! them as **opaque codes with no semantic load**: nothing reads them back to
//! decide anything.
//!
//! # The generator, and why each property is required
//!
//! `code = BASE32(HMAC-SHA256(salt, chain_asset_stable_id))[0..n]`
//!
//! **Deterministic** — a burst interrupted after `create_asset` resumes and
//! regenerates the same code rather than minting a second asset (C10). This is
//! why the code is a pure function of a stored id rather than a random draw
//! recorded afterwards: the recorded value could be lost between the draw and
//! the write, and the resumption would have no way to know.
//!
//! **Off the stable row id, not the domain asset id** — deliberately. It keeps
//! the generator independent of domain identifiers that might themselves carry
//! meaning, and the row's id exists before the first extrinsic, so the code
//! exists before there is anything to name.
//!
//! **Not invertible without the salt** — HMAC, not a hash of the id alone. A
//! public code plus a guess at the id would otherwise confirm the guess. With
//! the salt held only by the service, a code reveals nothing about tenant,
//! instrument, or deal.
//!
//! **Alphabet restricted to the symbol-safe set** — Polymesh symbols are
//! uppercase-ish and length-bounded, so the encoding is chosen to fit rather
//! than to be maximally dense. RFC 4648 base32 without padding is already
//! `A–Z2–7`, which is exactly the safe set.

use hmac::{Hmac, Mac};
use sha2::Sha256;

type HmacSha256 = Hmac<Sha256>;

/// RFC 4648 base32, uppercase, no padding. `A–Z` and `2–7`.
///
/// Written out rather than pulled from a crate: it is five lines, the alphabet
/// is the load-bearing part, and a dependency here would be a dependency in the
/// one place where "what characters can reach the chain" must be obvious.
const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/// Polymesh's symbol limit is 12; the code is shorter so it is comfortably
/// inside it and identical in name and symbol.
const CODE_LEN: usize = 10;

/// Encodes bytes as base32 over `ALPHABET`, taking `len` characters.
fn base32(bytes: &[u8], len: usize) -> String {
    let mut out = String::with_capacity(len);
    let mut acc: u32 = 0;
    let mut bits = 0u32;
    for &byte in bytes {
        acc = (acc << 8) | u32::from(byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            let idx = ((acc >> bits) & 0x1f) as usize;
            out.push(ALPHABET[idx] as char);
            if out.len() == len {
                return out;
            }
        }
    }
    out
}

/// The one generator. Defined once, reused by every caller (C12).
///
/// `stable_id` is the `chain_assets` row's own uuid, as a string; `salt` is the
/// deployment secret. Neither is ever rendered.
pub fn neutral_code(salt: &[u8], stable_id: &str) -> String {
    let mut mac = HmacSha256::new_from_slice(salt).expect("HMAC accepts any key length");
    mac.update(stable_id.as_bytes());
    base32(&mac.finalize().into_bytes(), CODE_LEN)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SALT: &[u8] = b"a-deployment-salt";
    const ID: &str = "6f1b2c3d-4e5f-4a6b-8c9d-0e1f2a3b4c5d";

    #[test]
    fn is_deterministic_so_a_resumed_burst_reuses_its_code() {
        // C10. A burst interrupted after `create_asset` must regenerate the same
        // code, or resumption mints a second asset for one domain asset.
        assert_eq!(neutral_code(SALT, ID), neutral_code(SALT, ID));
    }

    #[test]
    fn gives_different_ids_different_codes_across_a_large_sample() {
        // C12's collision property. Not a proof — a 50-bit prefix of an HMAC
        // cannot be proven collision-free by sampling — but it catches a
        // generator that ignores its input, which is the realistic failure.
        let codes: std::collections::HashSet<String> = (0..20_000)
            .map(|i| neutral_code(SALT, &format!("{ID}-{i}")))
            .collect();
        assert_eq!(codes.len(), 20_000, "collision within 20k ids");
    }

    #[test]
    fn changes_completely_when_the_salt_changes() {
        // The salt must be an input, not decoration. A generator that ignored it
        // would pass every other test here and be invertible by anyone.
        assert_ne!(neutral_code(SALT, ID), neutral_code(b"another-salt", ID));
    }

    #[test]
    fn leaks_no_word_from_the_domain() {
        // C12 states this directly: the code contains no substring of the tenant,
        // entity, asset or venue names. Asserted by generating codes for ids
        // built FROM those words — if any of it survived into the output, the
        // generator would be passing its input through somewhere.
        for word in ["acme", "ordinary", "equity", "fiamora", "london", "share"] {
            let id = format!("{word}-{ID}");
            let generated = neutral_code(SALT, &id);
            assert!(
                !generated.to_lowercase().contains(word),
                "{generated} leaks {word}"
            );
        }
    }

    #[test]
    fn emits_only_symbol_safe_characters() {
        // What reaches the chain has to survive Polymesh's symbol rules. A
        // generator that emitted `+` or `/` — base64's alphabet, the obvious
        // wrong reach — would fail at `create_asset`, on chain, after money.
        for i in 0..2_000 {
            let generated = neutral_code(SALT, &format!("{ID}-{i}"));
            assert_eq!(generated.len(), CODE_LEN);
            assert!(
                generated.bytes().all(|b| ALPHABET.contains(&b)),
                "{generated} contains a character outside the symbol-safe set"
            );
        }
    }

    #[test]
    fn is_not_invertible_without_the_salt() {
        // Stated as the property that actually holds: knowing the id and the
        // code tells you nothing usable without the salt, because HMAC is not a
        // plain hash of the id. Demonstrated by showing that the same id under
        // an unknown salt is unpredictable — an attacker who could invert would
        // be able to produce this without holding it.
        let known = neutral_code(SALT, ID);
        let unknown_salt = neutral_code(b"secret-nobody-has", ID);
        assert_ne!(known, unknown_salt);
        // And the code is not a prefix of anything derived from the id alone.
        let naive = base32(
            {
                use sha2::Digest;
                &sha2::Sha256::digest(ID.as_bytes())
            },
            CODE_LEN,
        );
        assert_ne!(known, naive, "the code must not be a plain hash of the id");
    }
}
