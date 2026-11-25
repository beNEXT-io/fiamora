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

/// PRIOR SPECS PROVEN COMPATIBLE WITH THE VENDORED ONE (PR 9b, the architect's
/// §2 — the register's "cold-start backfill across a runtime boundary", live).
///
/// The bindings are generated from ONE metadata, so a block produced under an
/// earlier runtime is decoded with the bindings of after. That is safe exactly
/// when the ten roster events are laid out identically in both specs — the
/// same pallet index, the same variant indices, the same fields, the same
/// types beneath them — and a wrong guess otherwise. So the list is PROVEN,
/// not declared: one entry per prior spec, each backed by that spec's deployed
/// metadata under `metadata/prior/polymesh-<spec>.meta` and by the equality
/// test that loads it (`tests/event_roster.rs`), which is red for a listed
/// spec without its file or without equality. The watcher consults the list
/// when a cycle's two runtime reads differ; a spec that is neither vendored
/// nor listed HALTS the scan before the block is read.
///
/// 8001000 — the deployed pre-upgrade testnet metadata (`state_getMetadata` at
/// block 25816586: 490,827 bytes, sha256 `58b87713…`), byte-identical to the
/// file this tree carried until PR 9b vendored 8001010.
///
/// 8001010 — testnet v8.1.1's metadata as PR 9b vendored it on 14 September
/// 2026 (498,806 bytes), the file this tree carried until PR 11 vendored
/// 8001020 (testnet v8.1.2, upgraded 21 September 2026), moved under `prior/`
/// byte-identical.
///
/// 8001020 — testnet v8.1.2's metadata as PR 11 vendored it on 21 September
/// 2026 (498,888 bytes, transaction version 8), the file this tree carried
/// until chain chore 2 vendored 8001030 on 30 October 2026, moved under
/// `prior/` byte-identical.
///
/// 8001030 — testnet v8.1.3's metadata as chain chore 2 vendored it on 30
/// October 2026 (500,613 bytes, transaction version 8), the file this tree
/// carried until chain chore 7 vendored 8002000 (v8.2.0, DART v1.0.0) from
/// Polymesh's own tree, moved under `prior/` byte-identical. The roster's ten
/// are laid out identically in both but for one bound: 8002000's `LegEncryption`
/// wraps a `BoundedVec<u8>` where 8001030's wrapped a `Vec<u8>` — the same
/// bytes on the wire, which is why `render_type` renders a bound as the
/// sequence it wraps.
///
/// 8002000 — Testnet v8.2.0's metadata as chain chore 7 vendored it from
/// Testnet itself on 13 November 2026 (517,778 bytes, transaction version 8,
/// sha256 `c0d62303…1ef4`), the file this tree carried until chain chore 9
/// vendored 8002010 (v8.2.1, DART v1.0.1), moved under `prior/` byte-identical.
/// It replaces the file of that name `prior/` held before, the tree's own
/// (Polymesh `develop` `5a69307`, 514,764 bytes), which nothing read. The
/// roster's ten are laid out identically in both: 8002010 only appends two
/// events, `AccountStateUpdated` (31) and `FeeAccountStateUpdated` (32), which
/// are not ours.
pub const COMPATIBLE_PRIOR_SPECS: &[u32] = &[8_001_000, 8_001_010, 8_001_020, 8_001_030, 8_002_000];

/// A prior spec's metadata, read from `metadata/prior/polymesh-<spec>.meta` at
/// call time — from disk, not baked in, so nothing at boot or codegen reads
/// `prior/`, and a listed spec without its file fails NAMING the path.
pub fn prior_v14(spec: u32) -> Result<frame_metadata::v14::RuntimeMetadataV14> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("metadata/prior")
        .join(format!("polymesh-{spec}.meta"));
    prior_v14_at(spec, &path)
}

/// `prior_v14` at an explicit path — BOUND TO ITS RECORD, NOT ITS FILENAME
/// (PR 11, the G2 review). A V14 blob carries no spec version of its own, so
/// the sidecar `vendor-metadata` wrote beside it (`<blob>.json`: spec, chain,
/// transaction version, byte count) is read too, and a record that names
/// another spec or another length refuses — a blob copied over another
/// spec's name would otherwise let the equality test compare a spec to itself
/// and call the list proven.
pub fn prior_v14_at(
    spec: u32,
    path: &std::path::Path,
) -> Result<frame_metadata::v14::RuntimeMetadataV14> {
    let bytes = std::fs::read(path).with_context(|| {
        format!(
            "spec {spec} is listed in COMPATIBLE_PRIOR_SPECS and has no fixture at {}",
            path.display()
        )
    })?;
    let record_path = path.with_extension("meta.json");
    let record: VendoredMetadata =
        serde_json::from_str(&std::fs::read_to_string(&record_path).with_context(|| {
            format!("no record beside the fixture at {}", record_path.display())
        })?)
        .with_context(|| format!("{} is not a metadata record", record_path.display()))?;
    anyhow::ensure!(
        record.spec_version == spec,
        "{} names spec {}, not {spec} — the fixture under that number is another spec's",
        record_path.display(),
        record.spec_version
    );
    anyhow::ensure!(
        record.bytes == bytes.len(),
        "{} claims {} bytes; the blob has {} — the pair was not written together",
        record_path.display(),
        record.bytes,
        bytes.len()
    );
    let prefixed = RuntimeMetadataPrefixed::decode(&mut &bytes[..]).with_context(|| {
        format!(
            "{} did not decode as RuntimeMetadataPrefixed",
            path.display()
        )
    })?;
    match prefixed.1 {
        RuntimeMetadata::V14(v14) => Ok(v14),
        _ => anyhow::bail!("{} is not V14", path.display()),
    }
}

/// One roster event's layout, rendered structurally: the pallet's index (the
/// first byte on the wire), the variant's index (the second), and each field's
/// name with its type rendered all the way down — so a type registry that
/// renumbers between two specs can neither hide a change nor invent one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EventLayout {
    /// The pallet's index in the runtime's event enum.
    pub pallet_index: u8,
    /// The variant's index in the pallet's event enum.
    pub variant_index: u8,
    /// `(field name, rendered type)`, in declaration order.
    pub fields: Vec<(Option<String>, String)>,
}

/// The layouts of the roster's events in one metadata, keyed `Pallet.Event`,
/// in the roster's order.
pub fn roster_layout(
    v14: &frame_metadata::v14::RuntimeMetadataV14,
    kinds: &[&str],
) -> Result<Vec<(String, EventLayout)>> {
    let mut out = Vec::with_capacity(kinds.len());
    for kind in kinds {
        let (pallet, event) = kind
            .split_once('.')
            .with_context(|| format!("{kind}: a roster kind is Pallet.Event"))?;
        let p = v14
            .pallets
            .iter()
            .find(|p| p.name == pallet)
            .with_context(|| format!("{kind}: pallet {pallet} is not in the metadata"))?;
        let ty_id = p
            .event
            .as_ref()
            .with_context(|| format!("{kind}: {pallet} declares no events"))?
            .ty
            .id;
        let ty = v14
            .types
            .resolve(ty_id)
            .with_context(|| format!("{kind}: event type {ty_id} is not in the registry"))?;
        let TypeDef::Variant(def) = &ty.type_def else {
            anyhow::bail!("{kind}: {pallet}'s event type is not an enum");
        };
        let v = def
            .variants
            .iter()
            .find(|v| v.name == event)
            .with_context(|| format!("{kind}: {event} is not a variant of {pallet}'s events"))?;
        let fields = v
            .fields
            .iter()
            .map(|f| {
                (
                    f.name.clone(),
                    render_type(&v14.types, f.ty.id, &mut Vec::new()),
                )
            })
            .collect();
        out.push((
            kind.to_string(),
            EventLayout {
                pallet_index: p.index,
                variant_index: v.index,
                fields,
            },
        ));
    }
    Ok(out)
}

/// The bounded sequences whose bound is a decode-time refusal and nothing on
/// the wire — rendered as the `Vec` they wrap (see `render_type`).
const BOUNDED_SEQUENCES: [&str; 2] = [
    "bounded_collections::bounded_vec::BoundedVec",
    "bounded_collections::weak_bounded_vec::WeakBoundedVec",
];

/// A type rendered by structure, recursively, with a cycle guard. Docs are
/// left out — they are not layout — and type ids never appear in the
/// rendering, which is the whole point: two registries that number the same
/// shape differently render the same string.
fn render_type(registry: &scale_info::PortableRegistry, id: u32, stack: &mut Vec<u32>) -> String {
    if stack.contains(&id) {
        return "<recursion>".to_string();
    }
    let Some(ty) = registry.resolve(id) else {
        return format!("<unresolved {id}>");
    };
    // A BOUND IS NOT A LAYOUT (chain chore 7, the order's stop 2 (a)).
    // `BoundedVec<T, S>` encodes exactly as its one field, `Vec<T>`: the bound
    // `S` never reaches the wire, and on decode it can only REFUSE an
    // over-long sequence, never misread one. So the wrapper renders as the
    // sequence it wraps. Spec 8002000 bounds the legs' bytes that every
    // earlier spec left unbounded (`LegEncryption(Vec<u8>)` →
    // `LegEncryption(BoundedVec<u8>)`), the same bytes on the wire. NARROW BY
    // PATH, and tested so: any other one-field composite keeps its own name.
    if BOUNDED_SEQUENCES.contains(&ty.path.segments.join("::").as_str()) {
        if let TypeDef::Composite(c) = &ty.type_def {
            if let [only] = c.fields.as_slice() {
                stack.push(id);
                let inner = render_type(registry, only.ty.id, stack);
                stack.pop();
                return inner;
            }
        }
    }
    stack.push(id);
    let field = |f: &scale_info::Field<scale_info::form::PortableForm>, stack: &mut Vec<u32>| {
        format!(
            "{}: {}",
            f.name.clone().unwrap_or_default(),
            render_type(registry, f.ty.id, stack)
        )
    };
    let path = ty.path.segments.join("::");
    let params: Vec<String> = ty
        .type_params
        .iter()
        .map(|p| match &p.ty {
            Some(t) => format!("{}={}", p.name, render_type(registry, t.id, stack)),
            None => p.name.to_string(),
        })
        .collect();
    let def = match &ty.type_def {
        TypeDef::Composite(c) => {
            let fields: Vec<String> = c.fields.iter().map(|f| field(f, stack)).collect();
            format!("{{{}}}", fields.join(", "))
        }
        TypeDef::Variant(v) => {
            let variants: Vec<String> = v
                .variants
                .iter()
                .map(|v| {
                    let fields: Vec<String> = v.fields.iter().map(|f| field(f, stack)).collect();
                    format!("{}={}({})", v.name, v.index, fields.join(", "))
                })
                .collect();
            format!("enum{{{}}}", variants.join(" | "))
        }
        TypeDef::Sequence(s) => format!("Vec<{}>", render_type(registry, s.type_param.id, stack)),
        TypeDef::Array(a) => format!(
            "[{}; {}]",
            render_type(registry, a.type_param.id, stack),
            a.len
        ),
        TypeDef::Tuple(t) => {
            let fields: Vec<String> = t
                .fields
                .iter()
                .map(|f| render_type(registry, f.id, stack))
                .collect();
            format!("({})", fields.join(", "))
        }
        TypeDef::Primitive(p) => format!("{p:?}"),
        TypeDef::Compact(c) => {
            format!("Compact<{}>", render_type(registry, c.type_param.id, stack))
        }
        TypeDef::BitSequence(b) => format!(
            "BitSeq<{}, {}>",
            render_type(registry, b.bit_store_type.id, stack),
            render_type(registry, b.bit_order_type.id, stack)
        ),
    };
    stack.pop();
    format!("{path}<{}>{def}", params.join(","))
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

    /// The list is bound to the proof: a listed prior spec must have its file,
    /// and the failure names the path it looked at (PR 9b, §2 condition 4).
    #[test]
    fn a_listed_prior_spec_without_its_fixture_is_red() {
        let err = prior_v14(8_000_010).expect_err("there is no fixture for 8000010");
        let text = format!("{err:#}");
        assert!(
            text.contains("spec 8000010 is listed in COMPATIBLE_PRIOR_SPECS"),
            "{text}"
        );
        assert!(
            text.contains("polymesh-8000010.meta"),
            "and names the path: {text}"
        );
    }

    /// The comparator sees a changed field and names the event it is in —
    /// the mutation, kept as a test: one field of one roster event repointed
    /// at a primitive, and exactly that event reads as different.
    #[test]
    fn a_changed_field_type_is_named() {
        let kinds = crate::watcher::SETTLEMENT_KINDS;
        let mut v14 = vendored_v14().expect("the vendored metadata");
        let before = roster_layout(&v14, &kinds).expect("the roster's layouts");
        let event_ty = v14
            .pallets
            .iter()
            .find(|p| p.name == "ConfidentialAssets")
            .and_then(|p| p.event.as_ref())
            .map(|e| e.ty.id)
            .expect("ConfidentialAssets declares events");
        let ty = v14
            .types
            .types
            .iter_mut()
            .find(|t| t.id == event_ty)
            .expect("the enum");
        let TypeDef::Variant(def) = &mut ty.ty.type_def else {
            panic!("the event type is an enum");
        };
        let status = def
            .variants
            .iter_mut()
            .find(|v| v.name == "SettlementStatusUpdated")
            .and_then(|v| {
                v.fields
                    .iter_mut()
                    .find(|f| f.name.as_deref() == Some("status"))
            })
            .expect("SettlementStatusUpdated { status }");
        status.ty.id = 2; // a primitive in every registry; never the SettlementStatus enum
        let after = roster_layout(&v14, &kinds).expect("still renders");
        let changed: Vec<&str> = before
            .iter()
            .zip(&after)
            .filter(|(a, b)| a.1 != b.1)
            .map(|(a, _)| a.0.as_str())
            .collect();
        assert_eq!(changed, ["ConfidentialAssets.SettlementStatusUpdated"]);
    }

    /// A BOUND IS NOT A LAYOUT, AND NOTHING ELSE IS UNWRAPPED (chain chore 7).
    /// Across the vendored registry: every bounded sequence renders exactly as
    /// the sequence it wraps, and every other one-field composite with a name
    /// keeps that name — so the rule that lets 8001030 stand beside 8002000
    /// cannot quietly let a renamed newtype through.
    #[test]
    fn a_bound_renders_as_its_sequence_and_no_other_wrapper_does() {
        let v14 = vendored_v14().expect("the vendored metadata");
        let (mut bounded, mut named) = (0, 0);
        for ty in &v14.types.types {
            let path = ty.ty.path.segments.join("::");
            let TypeDef::Composite(c) = &ty.ty.type_def else {
                continue;
            };
            let [only] = c.fields.as_slice() else {
                continue;
            };
            let rendered = render_type(&v14.types, ty.id, &mut Vec::new());
            if BOUNDED_SEQUENCES.contains(&path.as_str()) {
                bounded += 1;
                assert_eq!(
                    rendered,
                    render_type(&v14.types, only.ty.id, &mut Vec::new()),
                    "{path}: a bound renders as the sequence it wraps"
                );
            } else if !path.is_empty() {
                named += 1;
                assert!(
                    rendered.starts_with(&path),
                    "{path}: a one-field composite keeps its own name, got {rendered}"
                );
            }
        }
        assert!(
            bounded > 0 && named > 0,
            "both kinds are in the registry: {bounded} bounded, {named} named"
        );
    }

    /// A renumbered registry renders the same layout — the reason the
    /// comparator renders structure rather than comparing type ids: 8001010
    /// gained types elsewhere, and the roster's ten did not move.
    #[test]
    fn a_renumbered_registry_renders_the_same_layout() {
        let kinds = crate::watcher::SETTLEMENT_KINDS;
        let v14 = vendored_v14().expect("the vendored metadata");
        let before = roster_layout(&v14, &kinds).expect("the roster's layouts");
        let prior = prior_v14(8_001_000).expect("the prior spec's fixture");
        let then = roster_layout(&prior, &kinds).expect("the roster in the prior spec");
        assert_eq!(then, before);
    }
}
