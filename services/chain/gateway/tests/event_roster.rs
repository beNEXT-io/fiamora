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

/// PR 9b (the architect's §2, condition 4) — the claim "the ten events did not
/// change between 8001000 and 8001010" becomes a FACT in the tree: for every
/// prior spec the watcher may decode with today's bindings, the roster's
/// layouts are identical — the pallet index, each variant's index, each
/// field's name and its type rendered all the way down. The list is bound to
/// the proof: a spec listed without its fixture, or without equality, is red
/// here, and the failure names the event.
#[test]
fn the_roster_is_laid_out_identically_across_every_listed_prior_spec() {
    use fiamora_chain_gateway::metadata::{
        prior_v14, roster_layout, vendored_v14, COMPATIBLE_PRIOR_SPECS,
    };
    let vendored = vendored_v14().expect("the vendored metadata");
    let now =
        roster_layout(&vendored, &SETTLEMENT_KINDS).expect("the roster in the vendored metadata");
    assert!(
        !COMPATIBLE_PRIOR_SPECS.is_empty(),
        "the list carries the boundary this branch crossed"
    );
    for &spec in COMPATIBLE_PRIOR_SPECS {
        let prior = prior_v14(spec).unwrap_or_else(|e| panic!("{e:#}"));
        let then = roster_layout(&prior, &SETTLEMENT_KINDS)
            .unwrap_or_else(|e| panic!("spec {spec}: {e:#}"));
        assert_eq!(then.len(), now.len());
        for ((kind, a), (_, b)) in then.iter().zip(&now) {
            assert_eq!(
                a, b,
                "{kind}: laid out differently in {spec} and the vendored spec — {spec} cannot \
                 stay in COMPATIBLE_PRIOR_SPECS"
            );
        }
    }
}

/// A PRIOR FIXTURE IS BOUND TO ITS SPEC BY ITS RECORD, NOT ITS FILENAME (the
/// G2 review's finding): `prior_v14` reads the sidecar beside the blob and
/// refuses a spec or a byte count that disagrees — so a file copied over
/// another's name cannot make the equality test compare a spec to itself.
/// Proven with the real 8001010 fixture read under the wrong number and a
/// sidecar that names a different length.
#[test]
fn a_prior_fixture_is_bound_to_its_record() {
    use fiamora_chain_gateway::metadata::{prior_v14, prior_v14_at};
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("metadata/prior");
    // The real pair, under its own number: reads.
    prior_v14(8_001_010).expect("8001010's blob and record agree");
    // The 8001010 blob under 8001000's number: the record names the other spec.
    let err = prior_v14_at(8_001_000, &dir.join("polymesh-8001010.meta"))
        .expect_err("a blob read under another spec's number is refused");
    let text = format!("{err:#}");
    assert!(text.contains("names spec 8001010, not 8001000"), "{text}");
    // A record that claims the wrong length for its blob.
    let tmp = std::env::temp_dir().join(format!("fiamora-prior-{}", std::process::id()));
    std::fs::create_dir_all(&tmp).unwrap();
    std::fs::copy(
        dir.join("polymesh-8001010.meta"),
        tmp.join("polymesh-8001010.meta"),
    )
    .unwrap();
    std::fs::write(
        tmp.join("polymesh-8001010.meta.json"),
        "{\n  \"specVersion\": 8001010,\n  \"specName\": \"polymesh_testnet\",\n  \"transactionVersion\": 8,\n  \"bytes\": 490827\n}\n",
    )
    .unwrap();
    let err = prior_v14_at(8_001_010, &tmp.join("polymesh-8001010.meta"))
        .expect_err("a record that misdescribes its blob is refused");
    let text = format!("{err:#}");
    assert!(
        text.contains("claims 490827 bytes; the blob has 498806"),
        "{text}"
    );
    std::fs::remove_dir_all(&tmp).ok();
}

/// The value-level corroboration (§2, condition 4): six blocks the sitting
/// produced under 8001000, their `System.Events` bytes read ONCE from the
/// node's historical state (`tests/fixtures/events/provenance.json` carries
/// each block's hash, the node and the date), decode with the vendored
/// bindings — 8001010's at PR 9b, 8001020's since PR 11's re-vendor — into
/// exactly the roster events the sitting recorded for them. If the node ever
/// stops serving that state the fixtures stay; they were read while it did.
/// The strangers' two blocks below were produced under 8001010 and are the
/// same corroboration for that prior spec.
#[test]
fn blocks_produced_under_8001000_decode_with_the_vendored_bindings() {
    use codec::Decode;
    use fiamora_chain_gateway::watcher::RuntimeEvent;
    use polymesh_api_client::{EnumInfo as _, EventRecord};
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
    let expect: [(u32, &[&str]); 6] = [
        (25803994, &["ConfidentialAssets.SettlementCreated"]),
        (25805716, &["ConfidentialAssets.SenderAffirmed"]),
        (25805983, &["ConfidentialAssets.ReceiverAffirmed"]),
        (
            25806232,
            &[
                "ConfidentialAssets.MediatorAffirmed",
                "ConfidentialAssets.SettlementStatusUpdated",
            ],
        ),
        (25806759, &["ConfidentialAssets.ReceiverClaimed"]),
        (
            25806922,
            &[
                "ConfidentialAssets.SenderCounterUpdated",
                "ConfidentialAssets.SettlementStatusUpdated",
            ],
        ),
    ];
    for (block, kinds) in expect {
        let bytes = std::fs::read(dir.join(format!("events-{block}.scale")))
            .unwrap_or_else(|e| panic!("fixture for block {block}: {e}"));
        let records: Vec<EventRecord<RuntimeEvent>> = Decode::decode(&mut &bytes[..])
            .unwrap_or_else(|e| {
                panic!("block {block} did not decode with the vendored bindings: {e}")
            });
        // The roster's kinds only — an affirmation's block also carries the
        // leaf and root events the watcher does not key on. Sorted: the claim
        // is which events, not the block's order of them.
        let mut ours: Vec<&str> = records
            .iter()
            .map(|r| r.event.as_name())
            .filter(|n| SETTLEMENT_KINDS.contains(n))
            .collect();
        ours.sort_unstable();
        let mut want = kinds.to_vec();
        want.sort_unstable();
        assert_eq!(ours, want, "block {block}");
    }
}

/// PR 10, G2, item 4 — THE STRANGERS' TWO BLOCKS, at their canonical hashes.
/// Stranger B's settlement was created at 25833256 and refused at 25833460;
/// both blocks decode with the vendored bindings, the second carries the
/// status `03` and the `MediatorRejected` the refuse-first path is about, and
/// the two blocks name ONE settlement reference — the tie the fixed-history
/// test in `interpret.rs` stands on.
#[test]
fn the_strangers_two_blocks_decode_and_name_one_settlement() {
    use codec::Decode;
    use fiamora_chain_gateway::watcher::{harvest_block, RuntimeEvent};
    use polymesh_api_client::EventRecord;
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/events");
    let rows = |block: i64| {
        let bytes = std::fs::read(dir.join(format!("events-{block}.scale")))
            .unwrap_or_else(|e| panic!("fixture for block {block}: {e}"));
        let records: Vec<EventRecord<RuntimeEvent>> = Decode::decode(&mut &bytes[..])
            .unwrap_or_else(|e| panic!("block {block} did not decode: {e}"));
        harvest_block(block, &records).expect("the settlement events harvest")
    };
    let created = rows(25833256);
    let refused = rows(25833460);
    assert_eq!(
        created.iter().map(|r| r.kind.as_str()).collect::<Vec<_>>(),
        vec!["ConfidentialAssets.SettlementCreated"]
    );
    assert_eq!(
        refused
            .iter()
            .map(|r| (r.kind.as_str(), r.leg_id))
            .collect::<Vec<_>>(),
        vec![
            ("ConfidentialAssets.SettlementStatusUpdated", None),
            ("ConfidentialAssets.MediatorRejected", Some(0)),
        ],
        "the status first, then the refusal — the measured order"
    );
    assert_eq!(
        refused[0].payload.last().copied(),
        Some(3),
        "the status byte is 03"
    );
    let reference = created[0].settlement_ref;
    assert!(
        refused.iter().all(|r| r.settlement_ref == reference),
        "both blocks name stranger B's one settlement"
    );
}
