//! HOW MANY AUDITOR/MEDIATOR SEATS THE CHAIN PERMITS — read, not believed.
//!
//! # Why this is not a `2`
//!
//! The panel says "1 of 2 free", and that claim is only worth showing if the 2
//! came from the chain. A constant in our source is a belief about someone
//! else's runtime, and the day it changes the panel would keep asserting the old
//! number confidently.
//!
//! # Why it needed decoding rather than a query
//!
//! Pallet limits are not storage — they are **constants**, and a storage query
//! cannot reach them. `polymesh-api` generates accessors for storage items and
//! calls; it generates none for constants, so there is no
//! `api.constants().confidential_assets()…` to call.
//!
//! But the values are right there in the metadata we already vendored (#95), so
//! this decodes that blob and reads them. **Offline and deterministic**: the
//! same artifact the bindings were generated from, read at runtime, with no node
//! involved. If the artifact is refreshed and the chain's limits have moved, the
//! new numbers arrive with it.
//!
//! # Which limit is a "seat"
//!
//! A seat is a slot in the asset's encryption-key set — `key_index` in a
//! mediator affirmation indexes into it — and one key commonly holds BOTH the
//! mediator and auditor roles at one index, costing one slot rather than two.
//! So `MaxAssetEncryptionKeys` is the seat count. `MaxAssetAuditors` and
//! `MaxAssetMediators` bound the ROLES, which is a different question and one
//! the panel does not currently ask.

use anyhow::{Context, Result};
use codec::Decode;
use frame_metadata::RuntimeMetadataPrefixed;

/// The vendored metadata, compiled in — the same bytes codegen read.
const METADATA: &[u8] = include_bytes!("../metadata/polymesh.meta");

/// Reads a `u32`-valued constant from a pallet in the vendored metadata.
///
/// Returns `None` rather than erroring when the constant is absent: a runtime
/// that does not declare it is a fact to report, not a crash — and the caller
/// renders "unknown" instead of a number it made up.
pub fn pallet_constant_u32(pallet: &str, name: &str) -> Result<Option<u32>> {
    let prefixed = RuntimeMetadataPrefixed::decode(&mut &METADATA[..])
        .context("the vendored metadata did not decode — is metadata/polymesh.meta intact?")?;

    let frame_metadata::RuntimeMetadata::V14(v14) = prefixed.1 else {
        // Stated rather than silently returning None: a metadata version change
        // is a real event, and "the seat limit is unknown" would be a misleading
        // way to report it.
        anyhow::bail!("vendored metadata is not V14 — the constant reader needs updating");
    };

    let Some(entry) = v14
        .pallets
        .iter()
        .find(|p| p.name == pallet)
        .and_then(|p| p.constants.iter().find(|c| c.name == name))
    else {
        return Ok(None);
    };

    // Constants are SCALE-encoded values of their declared type. These limits
    // are `u32`, so this decodes one — and refuses rather than guessing if the
    // bytes are not that shape.
    let value = u32::decode(&mut &entry.value[..])
        .with_context(|| format!("{pallet}::{name} is not a u32"))?;
    Ok(Some(value))
}

/// How many seats an asset may carry.
pub fn max_seats() -> Result<Option<u32>> {
    pallet_constant_u32("ConfidentialAssets", "MaxAssetEncryptionKeys")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_seat_limit_from_the_vendored_metadata() {
        // OFFLINE, and against the artifact that shipped. If this ever returns
        // None, the runtime stopped declaring the constant and the panel's
        // "N of M free" has lost its M — which the caller renders as unknown
        // rather than as a guess.
        let seats = max_seats().expect("the vendored metadata decodes");
        assert_eq!(
            seats,
            Some(2),
            "the chain declares a seat limit; if this changed, refresh the \
             artifact deliberately rather than editing this number"
        );
    }

    #[test]
    fn reads_the_role_limits_too_so_the_reader_is_not_a_one_off() {
        // The neighbouring constants, proving the reader is general rather than
        // a lookup that happens to work for one name.
        assert_eq!(
            pallet_constant_u32("ConfidentialAssets", "MaxAssetMediators").unwrap(),
            Some(2)
        );
        assert_eq!(
            pallet_constant_u32("ConfidentialAssets", "MaxAssetAuditors").unwrap(),
            Some(2)
        );
    }

    #[test]
    fn returns_none_for_a_constant_that_is_not_there() {
        // Absent is a fact, not an error. The panel says "unknown" and does not
        // invent a limit.
        assert_eq!(
            pallet_constant_u32("ConfidentialAssets", "MaxImaginaryThing").unwrap(),
            None
        );
        assert_eq!(
            pallet_constant_u32("NoSuchPallet", "Whatever").unwrap(),
            None
        );
    }
}
