//! THE CHAIN'S OWN DART PARAMETERS, LOADED — one door for the three readers:
//! the burst's context (`burst.rs`), `chain-info` and `serve`'s status read
//! (`chain.rs`). The module's ruling stands: the chain's own parameters, never
//! locally generated (chain chore 7, addendum 4, A (b)).
//!
//! # Why the refusal states the fact and both causes (addendum 6, A; F4)
//!
//! The chain caches its parameters in `ConfidentialAssets::CachedDartParameters`
//! at a runtime upgrade. At Polymesh `5a69307` an upgrade left an existing cache
//! in place (`on_runtime_upgrade` regenerated only where the asset tree's height
//! was 0, and `migrate_to_v1` does not touch it). Since `df73b93` (#2031) an
//! upgrade regenerates a cache that the current protocol version did not write.
//! So a cache this pin refuses has two possible causes, and a failed load alone
//! cannot say which:
//!
//! - OURS: this build's pin is not the DART revision the chain runs — after
//!   #2031 the likelier one on an upgrade day, if the release pinned another;
//! - POLYMESH'S: the chain's cache was not refreshed at its upgrade.
//!
//! The refusal used to read *chain DART parameters rejected by the pinned
//! revision* — the version-skew signature, one cause given as the only one —
//! and for a day *Polymesh has not refreshed …*, the other cause given as the
//! only one. It now states the fact, then both causes, ours first, and keeps the
//! bytes held, the pin and the crate's error. At the tag's re-vendor
//! `CachedDartParametersVersion` will be in the bindings and can decide between
//! them; not before (addendum 6, A).

/// The fact, as every reader prints it.
pub const DOES_NOT_LOAD: &str =
    "the chain's cached DART parameters do not load in this build; nothing was proved";

/// The first cause: ours.
pub const CAUSE_OURS: &str = "this build's pin is not the DART revision the chain runs — ours: \
     compare the release's `Cargo.lock` with the four in `version.rs`";

/// The second cause: Polymesh's.
pub const CAUSE_POLYMESH: &str =
    "the chain's cache was not refreshed at its upgrade — Polymesh's: \
     since #2031 an upgrade regenerates it";

/// A chain with no cache at all: one built from genesis, which never caches them
/// (stop 4 measured it on testnet-dev at 8002000, at `5a69307` and at `df73b93`).
pub const NO_CACHE: &str = "the chain holds no cached DART parameters — `CachedDartParameters` is \
     empty; a chain built from genesis never caches them, and Polymesh writes them only at a \
     runtime upgrade; nothing was proved";

/// Loads the chain's cached parameters into this process, or refuses stating
/// the fact and both causes. `Ok(n)` is the byte count the readers print. The
/// READ of the storage item is each caller's, with its own context; this takes
/// what the read returned.
pub fn load_from_chain(cached: Option<Vec<u8>>) -> anyhow::Result<usize> {
    let Some(cached) = cached else {
        anyhow::bail!("REFUSING: {NO_CACHE}");
    };
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| {
        anyhow::anyhow!(
            "REFUSING: {DOES_NOT_LOAD}. Either {CAUSE_OURS} — or {CAUSE_POLYMESH}. The chain holds \
             {} bytes, and polymesh-dart {} refuses them ({e:?})",
            cached.len(),
            crate::version::DART_REV
        )
    })?;
    Ok(cached.len())
}

/// WHICH PROTOCOL VERSION WROTE THE CHAIN'S CACHE — R-77 (chain chore 9). Since
/// #2031 the chain records it in `CachedDartParametersVersion`, written by
/// `generate_and_save_dart_params` at an upgrade, so on the day this is how a
/// person sees that the upgrade regenerated the parameters. A read only, said
/// beside the parameters line; the refusal's words do not change. `None` is a
/// chain that recorded no version: a cache from genesis, or one written before
/// #2031.
pub fn cache_version_words(version: Option<(u32, u32, u32)>) -> String {
    match version {
        Some((major, minor, patch)) => {
            format!("the chain's cache written under protocol {major}.{minor}.{patch}")
        }
        None => "the chain records no protocol version for its cache (a cache from genesis, or \
                 one written before #2031)"
            .to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// R-77's words, pinned: the version as the chain records it, and its
    /// absence named rather than left blank.
    #[test]
    fn the_cache_version_is_said_in_words() {
        assert_eq!(
            cache_version_words(Some((1, 0, 1))),
            "the chain's cache written under protocol 1.0.1"
        );
        assert_eq!(
            cache_version_words(None),
            "the chain records no protocol version for its cache (a cache from genesis, or one \
             written before #2031)"
        );
    }
}
