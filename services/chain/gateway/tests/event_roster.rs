//! THE EVENT ROSTER AGAINST THE METADATA — P27, P28 (Checkpoint C commit 16).
//!
//! Offline, against the vendored blob the bindings were generated from (C54).
//! Names for production, numbers for the fixtures — see F2 in the PR 9 plan.
use fiamora_chain_gateway::boot::runtime_line;
use fiamora_chain_gateway::metadata::VendoredMetadata;
use fiamora_chain_gateway::watcher::{roster_check, roster_check_for, SETTLEMENT_KINDS};

/// P27 — every name the watcher keys on is a name the metadata declares.
#[test]
fn every_settlement_kind_is_in_the_vendored_metadata() {
    let roster = roster_check().expect("the roster must be in the metadata");
    assert_eq!(roster.present, SETTLEMENT_KINDS.len());
    assert_eq!(roster.total, SETTLEMENT_KINDS.len());
    let vendored = VendoredMetadata::load().expect("the committed record");
    assert_eq!(
        roster.line(),
        format!(
            "roster       : {} of {} present in metadata {}",
            SETTLEMENT_KINDS.len(),
            SETTLEMENT_KINDS.len(),
            vendored.spec_version
        ),
        "the boot line says how many and against which artifact"
    );
}

/// P27 — a renamed event is a REFUSAL, not a silent miss.
#[test]
fn a_renamed_kind_is_refused_by_name() {
    let err = roster_check_for(&[
        "ConfidentialAssets.SettlementCreated",
        "ConfidentialAssets.SettlementWasCreated",
    ])
    .expect_err("a name the metadata does not carry must refuse");
    let text = format!("{err}");
    assert!(text.starts_with("REFUSING:"), "it is a refusal: {text}");
    assert!(
        text.contains("ConfidentialAssets.SettlementWasCreated is not in the vendored metadata"),
        "and it names the drifted entry: {text}"
    );
    assert!(
        text.contains("the roster and the runtime have drifted"),
        "and says what kind of thing happened: {text}"
    );
    assert!(
        text.contains("SettlementCreated,"),
        "and lists what the metadata does carry, so the fix is a lookup: {text}"
    );
}

/// P28 — THE NUMBERS THE FIXTURES TYPE ARE THE METADATA'S.
///
/// Every test fixture in this crate that builds event bytes by hand types the
/// pallet index 70 and a variant 7..16. Production never uses these numbers
/// (F2), so nothing in production would notice a renumber — and the fixtures
/// would go on passing against the wrong bytes. This pins them to the artifact.
#[test]
fn the_fixture_numbers_are_the_metadatas() {
    let roster = roster_check().expect("the roster is in the metadata");
    assert_eq!(
        roster.pallet_index, 70,
        "ConfidentialAssets' pallet index moved"
    );
    let pinned: Vec<(&str, u8)> = SETTLEMENT_KINDS
        .iter()
        .zip(7u8..)
        .map(|(kind, index)| (*kind, index))
        .collect();
    assert_eq!(
        roster.index_of, pinned,
        "a variant index the fixtures type is not the metadata's"
    );
}

/// P29 — THE PREFLIGHT REFUSES A SPEC MISMATCH, and says how to fix it.
#[test]
fn preflight_refuses_a_spec_mismatch() {
    let vendored = VendoredMetadata::load().expect("the committed record");
    let err = runtime_line(
        &vendored,
        Ok((vendored.spec_version + 1, vendored.spec_name.clone())),
    )
    .expect_err("a spec bump must refuse");
    let text = format!("{err}");
    assert!(
        text.starts_with(&format!(
            "REFUSING: node runtime {} ({}), vendored metadata {} ({}) — regenerate with \
             vendor-metadata",
            vendored.spec_version + 1,
            vendored.spec_name,
            vendored.spec_version,
            vendored.spec_name
        )),
        "{text}"
    );
    assert!(
        text.contains("BadProof"),
        "and names the failure it prevents: {text}"
    );

    // The matching case is the line; the unreadable case is a line too.
    assert_eq!(
        runtime_line(
            &vendored,
            Ok((vendored.spec_version, vendored.spec_name.clone()))
        )
        .expect("a match"),
        format!("runtime      : {}", vendored.spec_version)
    );
    let unreadable = runtime_line(
        &vendored,
        Err(anyhow::anyhow!("could not connect to ws://x")),
    )
    .expect("unreadable is not a refusal");
    assert!(unreadable.starts_with("runtime      : unreadable — could not connect to ws://x"));
    assert!(unreadable.contains("the command decides"));
}
