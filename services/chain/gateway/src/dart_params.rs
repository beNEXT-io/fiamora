//! THE CHAIN'S OWN DART PARAMETERS, LOADED — one door for the three readers:
//! the burst's context (`burst.rs`), `chain-info` and `serve`'s status read
//! (`chain.rs`). The module's ruling stands: the chain's own parameters, never
//! locally generated (chain chore 7, addendum 4, A (b)).
//!
//! # Why the refusal names whose it is (addendum 4, A (c); F4)
//!
//! The chain caches its parameters in `ConfidentialAssets::CachedDartParameters`
//! once, at a runtime upgrade, and Polymesh 8002000 does not refresh a cache that
//! exists (`on_runtime_upgrade` regenerates only where the asset tree's height is
//! 0; `migrate_to_v1` does not touch it — Polymesh `5a69307`). So after the
//! upgrade Testnet will hold v0.1.0's 2,170,731 bytes until Polymesh refreshes
//! them, and this pin refuses them. The refusal used to read *chain DART
//! parameters rejected by the pinned revision* — the version-skew signature, which
//! on the upgrade day sends the reader to our pin. Each reader runs the spec
//! preflight first (or the prologue did), so a chain that gets this far runs the
//! spec this build was made for: what is stale is the chain's cache, and it is
//! Polymesh's to refresh. The words say so, and say that nothing was proved.

/// The precondition, in the words every reader prints (addendum 4, A (c)).
pub const NOT_THIS_BUILDS: &str =
    "the chain's cached parameters are not this build's; Polymesh has not \
     refreshed `CachedDartParameters` since the upgrade; nothing was proved";

/// A chain with no cache at all: one built from genesis, which never caches them
/// (stop 4 measured it on testnet-dev at 8002000).
pub const NO_CACHE: &str = "the chain holds no cached DART parameters — `CachedDartParameters` is \
     empty; a chain built from genesis never caches them, and Polymesh writes them only at a \
     runtime upgrade; nothing was proved";

/// Loads the chain's cached parameters into this process, or refuses naming the
/// precondition and whose it is. `Ok(n)` is the byte count the readers print.
/// The READ of the storage item is each caller's, with its own context; this
/// takes what the read returned.
pub fn load_from_chain(cached: Option<Vec<u8>>) -> anyhow::Result<usize> {
    let Some(cached) = cached else {
        anyhow::bail!("REFUSING: {NO_CACHE}");
    };
    polymesh_dart::init::load_params(&cached[..]).map_err(|e| {
        anyhow::anyhow!(
            "REFUSING: {NOT_THIS_BUILDS}. It is Polymesh's to refresh: the chain holds {} bytes, \
             and polymesh-dart {} refuses them ({e:?})",
            cached.len(),
            crate::version::DART_REV
        )
    })?;
    Ok(cached.len())
}
