//! THE VENDORED METADATA, AND THE PREFLIGHT THAT KEEPS IT HONEST — issue #95,
//! SPEC-0004 C60 as amended: **never *unknowingly* stale**.
//!
//! # Why the artifact is vendored
//!
//! `polymesh-api` can codegen its bindings two ways, and both were wrong for
//! this service.
//!
//! Its **bundled** spec is 8000010 while testnet runs 8001000. Signing against
//! metadata that does not match the runtime fails with `BadProof` — *"Invalid
//! proof provided"* — which reads as a zero-knowledge failure and is a
//! **signature** error. SPIKE-0001 spent a day on that sentence.
//!
//! Its **`download_metadata`** feature dials `POLYMESH_NODE_URL` inside a proc
//! macro at COMPILE time and bakes the result into an rlib **with no file
//! input**. Every build then needs a reachable node, and cargo has nothing to
//! invalidate on — so the baked metadata survives a runtime upgrade. Stale, and
//! reporting itself fresh, which is worse than bundled: bundled at least
//! announces what it is.
//!
//! So the metadata is a **committed artifact**, refreshed deliberately by
//! `chain-gateway vendor-metadata` in a diff somebody reviews, and pinned beside
//! the DART revision as another member of the constellation (C59).
//!
//! # Why a preflight is still required
//!
//! Vendoring makes the build deterministic. It does **not** make the metadata
//! correct — the chain can upgrade the day after the file is committed, and
//! nothing about a static file notices. That is the "unknowingly" the doctrine
//! forbids.
//!
//! So before the first submission of any run, the service asks the live node
//! what it is running and compares. On disagreement it **refuses with
//! `VersionMismatch`** — the fault the taxonomy already defines (SPEC-0004 C27)
//! — rather than submitting and reading `BadProof` out of a dispatch error.
//!
//! Staleness is caught where it can be answered: against a running chain, at the
//! moment it matters, by a service that stops.
//!
//! # The third witness, registered and not built
//!
//! When Polymesh PR #1964 lands, the chain publishes its own DART version and
//! the preflight gains a third thing to compare — runtime, vendored artifact,
//! and the chain's own statement about the prover it expects. Registered
//! (ADR-0009 item 10); this module compares two.

use anyhow::{Context, Result};
use codec::Decode;
use frame_metadata::{RuntimeMetadata, RuntimeMetadataPrefixed};
use scale_info::TypeDef;
use serde::Deserialize;

/// What the vendored artifact was taken at.
///
/// READ FROM THE COMMITTED SIDECAR RECORD, not typed here. The blob and this
/// record are written together by one command, so they cannot disagree — and a
/// constant in this file would be a third copy, which is the mirror shape iron
/// rule 15 forbids.
#[derive(Debug, Clone, Deserialize)]
pub struct VendoredMetadata {
    #[serde(rename = "specVersion")]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub spec_version: u32,
    #[serde(rename = "specName")]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub spec_name: String,
    #[serde(rename = "transactionVersion")]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub transaction_version: u32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub bytes: usize,
}

/// The record, compiled in. `include_str!` rather than a runtime read, so a
/// deployed binary carries its own provenance and cannot be pointed at someone
/// else's record.
const RECORD: &str = include_str!("../metadata/polymesh.meta.json");

/// THE BLOB, COMPILED IN — and the tripwire, which is load-bearing.
///
/// `codegen_api(metadata_file = …)` opens the blob during macro expansion, and
/// cargo has **no idea it did**. There is no `rerun-if-changed` for a proc
/// macro's file reads, so a refreshed artifact would be compiled against the
/// OLD bindings and report the NEW version — the exact "unknowingly stale" this
/// whole doctrine exists to prevent, reintroduced by the fix for it.
///
/// `include_bytes!` is a real dependency edge that cargo does track. It began
/// as a tripwire whose value was never read; since PR 9 it is ALSO what the
/// runtime readers decode — the seat limits (`seats.rs`) and the event roster
/// (`watcher::roster_check`) — so there is one copy of the bytes in the binary
/// and everything that asks the metadata a question asks the same bytes codegen
/// read.
///
/// MEASURED, not assumed: flipping one byte of the blob without this leaves
/// cargo reporting `Finished` and rebuilding nothing.
const METADATA_BYTES: &[u8] = include_bytes!("../metadata/polymesh.meta");

/// The vendored blob's size, from the blob itself.
///
/// This is what makes the committed record checkable rather than merely
/// present: the record CLAIMS a byte count, the blob HAS one, and a test
/// compares them. A hand-edited record — or a blob swapped without refreshing
/// its record — fails rather than being believed.
pub const VENDORED_BYTES: usize = METADATA_BYTES.len();

/// The vendored metadata, DECODED — the one door every runtime reader uses.
///
/// V14 is what the codegen consumed; a different version is stated rather than
/// silently returning nothing, because a metadata version change is a real
/// event and "unknown" would be a misleading way to report it.
pub fn vendored_v14() -> Result<frame_metadata::v14::RuntimeMetadataV14> {
    let prefixed = RuntimeMetadataPrefixed::decode(&mut &METADATA_BYTES[..])
        .context("the vendored metadata did not decode — is metadata/polymesh.meta intact?")?;
    match prefixed.1 {
        RuntimeMetadata::V14(v14) => Ok(v14),
        _ => anyhow::bail!("vendored metadata is not V14 — the metadata readers need updating"),
    }
}

/// One pallet's event enum, as the metadata declares it: the pallet's own index
/// (the first byte of every event it emits) and its variants' names and indices
/// (the second byte).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PalletEvents {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub pallet_index: u8,
    /// `(variant name, variant index)`, in the metadata's own order.
    pub variants: Vec<(String, u8)>,
}

/// The event list of one pallet, read from the vendored metadata — `None` when
/// the pallet is not there at all, which is a fact to report, not a crash.
///
/// The generated `EnumInfo` can NAME a decoded value but cannot enumerate the
/// variants, so a roster that wants the whole list has to read the metadata's
/// type registry: the pallet's `event` is a type id, the type is an enum, and
/// the enum's variants carry both halves anything could want to pin — the name
/// production keys on and the index the test fixtures build bytes with.
pub fn vendored_events(pallet: &str) -> Result<Option<PalletEvents>> {
    let v14 = vendored_v14()?;
    let Some(p) = v14.pallets.iter().find(|p| p.name == pallet) else {
        return Ok(None);
    };
    let Some(event) = &p.event else {
        return Ok(Some(PalletEvents {
            pallet_index: p.index,
            variants: Vec::new(),
        }));
    };
    let ty = v14
        .types
        .resolve(event.ty.id)
        .with_context(|| format!("{pallet}'s event type is not in the metadata's registry"))?;
    let TypeDef::Variant(def) = &ty.type_def else {
        anyhow::bail!("{pallet}'s event type is not an enum — the roster reader needs updating");
    };
    Ok(Some(PalletEvents {
        pallet_index: p.index,
        variants: def
            .variants
            .iter()
            .map(|v| (v.name.clone(), v.index))
            .collect(),
    }))
}

impl VendoredMetadata {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub fn load() -> Result<Self> {
        let record: Self =
            serde_json::from_str(RECORD).context("metadata/polymesh.meta.json is not readable")?;

        // THE RECORD MUST DESCRIBE THE BLOB BESIDE IT, checked here rather than
        // only in a test — because this runs in the deployed binary and a test
        // does not. The two files are written together by `vendor-metadata`, so
        // a disagreement means one was edited by hand or swapped alone, and the
        // preflight would then be comparing the live chain against a version the
        // bindings were never generated from.
        anyhow::ensure!(
            record.bytes == VENDORED_BYTES,
            "metadata/polymesh.meta.json claims {} bytes; the blob has {}. \
             Re-run `chain-gateway vendor-metadata` and commit BOTH files.",
            record.bytes,
            VENDORED_BYTES
        );
        Ok(record)
    }
}

/// Why a preflight refused.
#[derive(Debug, PartialEq, Eq)]
pub struct VersionSkew {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub vendored_spec: u32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub live_spec: u32,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub vendored_name: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub live_name: String,
}

impl std::fmt::Display for VersionSkew {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "VersionMismatch — REFUSING TO SUBMIT.\n\
             \n\
             The vendored metadata was taken from {} at spec {}; the node is running \
             {} at spec {}.\n\
             \n\
             Submitting against metadata that does not match the runtime fails with \
             BadProof — \"Invalid proof provided\" — which reads as a zero-knowledge \
             failure and is a SIGNATURE error. Refusing here is the difference between \
             a clear message and a day spent on the wrong hypothesis.\n\
             \n\
             Fix: `cargo run --bin chain-gateway -- vendor-metadata`, then COMMIT both \
             files in gateway/metadata/ and re-run.",
            self.vendored_name, self.vendored_spec, self.live_name, self.live_spec
        )
    }
}

/// The comparison — pure, so the gate tests it without a node (C54).
///
/// SPEC VERSION AND SPEC NAME, both. The version alone would let a mainnet
/// runtime at the same number pass as testnet, and the name alone says nothing
/// about upgrades. Together they answer "is this the chain the artifact came
/// from, in the state it was in".
///
/// `transaction_version` is deliberately NOT compared: it changes when call
/// encodings change, which a spec bump already covers, and treating it as a
/// third condition would refuse on upgrades that do not affect us.
pub fn check(
    vendored: &VendoredMetadata,
    live_spec: u32,
    live_name: &str,
) -> Result<(), VersionSkew> {
    if vendored.spec_version == live_spec && vendored.spec_name == live_name {
        return Ok(());
    }
    Err(VersionSkew {
        vendored_spec: vendored.spec_version,
        live_spec,
        vendored_name: vendored.spec_name.clone(),
        live_name: live_name.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vendored() -> VendoredMetadata {
        VendoredMetadata::load().expect("the committed record must parse")
    }

    #[test]
    fn the_committed_record_describes_a_real_testnet_runtime() {
        // Not a hardcoded expectation of the NUMBER — the artifact is refreshed
        // deliberately and the number moves with it. What must hold is that the
        // record describes the chain this service is built for.
        let v = vendored();
        assert_eq!(
            v.spec_name, "polymesh_testnet",
            "vendored from the wrong chain"
        );
        assert!(
            v.spec_version >= 8_000_000,
            "expected a Polymesh 8.x runtime, got {}",
            v.spec_version
        );
        assert!(
            v.bytes > 100_000,
            "a metadata blob under 100kB is not a Polymesh runtime"
        );
    }

    #[test]
    fn the_record_describes_the_blob_beside_it() {
        // `load()` enforces this, so the test is that `load()` succeeds at all —
        // and it runs against the committed pair, which is the pair that ships.
        assert_eq!(vendored().bytes, VENDORED_BYTES);
    }

    #[test]
    fn accepts_a_node_matching_the_artifact() {
        let v = vendored();
        assert!(check(&v, v.spec_version, &v.spec_name).is_ok());
    }

    #[test]
    fn refuses_a_runtime_upgrade() {
        // The case the doctrine exists for: the file is fine, the chain moved.
        let v = vendored();
        let err = check(&v, v.spec_version + 1, &v.spec_name).expect_err("a spec bump must refuse");
        assert_eq!(err.live_spec, v.spec_version + 1);
        assert!(format!("{err}").contains("REFUSING TO SUBMIT"));
        assert!(
            format!("{err}").contains("vendor-metadata"),
            "must say how to fix it"
        );
    }

    #[test]
    fn refuses_a_different_chain_at_the_same_spec_number() {
        // Why the name is compared too. A mainnet runtime that happened to carry
        // the same number would otherwise pass — and the artifact would be
        // describing a different chain entirely.
        let v = vendored();
        let err = check(&v, v.spec_version, "polymesh_mainnet")
            .expect_err("same number, different chain, must refuse");
        assert_eq!(err.live_name, "polymesh_mainnet");
    }

    #[test]
    fn the_error_names_both_sides() {
        // A refusal that said only "mismatch" would send someone to guess which
        // half moved.
        let v = vendored();
        let rendered = format!("{}", check(&v, 9_999_999, &v.spec_name).unwrap_err());
        assert!(rendered.contains(&v.spec_version.to_string()));
        assert!(rendered.contains("9999999"));
        assert!(
            rendered.contains("BadProof"),
            "must name the failure it prevents"
        );
    }
}
