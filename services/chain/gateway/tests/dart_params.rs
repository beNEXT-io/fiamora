//! CHAIN CHORE 7, ADDENDUM 4, A (c), AS ADDENDUM 6, A CORRECTS IT — A CACHE
//! THIS PIN REFUSES IS STATED AS A FACT, WITH BOTH CAUSES, OURS FIRST (F4).
//!
//! Pinned on TESTNET'S OWN BYTES (`tests/fixtures/dart_params/`, 2,170,731 B,
//! read at #26680725 under 8001030), not on a truncation: the real bytes a
//! v1.0.0 pin refuses. At Polymesh `5a69307` an upgrade left an existing cache
//! in place, so these were what Testnet would have held after it; since
//! `df73b93` (#2031) an upgrade regenerates a cache that the current protocol
//! version did not write. So on the day a refusal has two possible causes, and
//! the words give both. The gate sets no size limit, and gitleaks reads
//! patches, not binaries, so the fixture costs the repository two megabytes and
//! nothing else.
//!
//! A binary of its own: `load_params` sets the process's parameters one at a
//! time, and the first test attempts a load that is refused on purpose — so no
//! test of another binary may share its process, and its own steps are one
//! test, not racing each other. The second test reads source files only.
use sha2::{Digest as _, Sha256};

use fiamora_chain_gateway::dart_params::{
    load_from_chain, CAUSE_OURS, CAUSE_POLYMESH, DOES_NOT_LOAD, NO_CACHE,
};

fn testnets_cache() -> Vec<u8> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tests/fixtures/dart_params/testnet-8001030.bin");
    let bytes = std::fs::read(&path).unwrap_or_else(|e| {
        panic!(
            "the fixture {}: {e} — a missing fixture fails, never skips (rule 28)",
            path.display()
        )
    });
    assert_eq!(bytes.len(), 2_170_731, "the fixture is the cache as read");
    assert_eq!(
        hex::encode(Sha256::digest(&bytes)),
        "6a40922db20812fcc22e2a43c99cdc2a418169e12ca0de1d43a3ada7ef5c2772",
        "the fixture is the cache as read"
    );
    bytes
}

fn this_pins_own() -> Vec<u8> {
    let mut own = Vec::new();
    polymesh_dart::init::save_params(&mut own).expect("save_params");
    own
}

/// Testnet's v0.1.0 cache is refused stating the fact and BOTH causes, ours
/// first, neither given as the only one — never as version skew alone, never as
/// Polymesh's alone. The refused load leaves the process with this pin's own
/// parameters, so a reader that refused can load a refreshed cache later. This
/// pin's own bytes load, and an empty cache is named as one.
#[test]
fn testnets_v0_cache_is_refused_with_both_causes_and_this_pins_own_loads() {
    fiamora_chain_gateway::warm_dart_parameters();
    let own = this_pins_own();
    assert_eq!(
        own.len(),
        2_167_217,
        "this pin's own parameters: 2,167,217 bytes at v1.0.1 (chain chore 9), where v1.0.0's \
         were 2,171,190 (chain chore 7's stop 4)"
    );

    let refused = load_from_chain(Some(testnets_cache()))
        .expect_err("this pin refuses v0.1.0's cached parameters (F4)");
    let words = format!("{refused:#}");
    println!("{words}");
    for needle in [
        "REFUSING: ",
        DOES_NOT_LOAD,
        "The chain holds 2170731 bytes",
        fiamora_chain_gateway::version::DART_REV,
        "InvalidData",
    ] {
        assert!(words.contains(needle), "{needle:?} not in: {words}");
    }
    // BOTH CAUSES, OURS FIRST, NEITHER THE ONLY ONE: each is there, joined as
    // alternatives, ours before Polymesh's.
    let either = format!("Either {CAUSE_OURS} — or {CAUSE_POLYMESH}");
    assert!(
        words.contains(&either),
        "the two causes, ours first, as alternatives — {either:?} not in: {words}"
    );
    for single in [
        "version-skew",
        "rejected by the pinned revision",
        "Polymesh has not refreshed",
        "It is Polymesh's to refresh",
    ] {
        assert!(
            !words.contains(single),
            "{single:?} gives one cause as the only one: {words}"
        );
    }

    assert!(
        this_pins_own() == own,
        "the refused load left the process with parameters that are not this pin's own"
    );

    assert_eq!(
        load_from_chain(Some(own.clone())).expect("this pin's own bytes load"),
        own.len()
    );

    let empty = format!(
        "{:#}",
        load_from_chain(None).expect_err("no cache is refused")
    );
    assert!(empty.contains(NO_CACHE), "{empty}");
}

/// ONE DOOR (rule 9): the three readers once each loaded the chain's
/// parameters with words of their own, and two of them said "version skew".
/// Read from the crate's source as it stands (rule 15), no file but
/// `dart_params.rs` calls `load_params`, so a fourth reader cannot bring its own
/// words back.
#[test]
fn only_the_door_loads_the_chains_parameters() {
    let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut callers = Vec::new();
    for entry in std::fs::read_dir(&src).expect("the crate's src") {
        let path = entry.expect("an entry").path();
        if path.extension().and_then(|e| e.to_str()) != Some("rs") {
            continue;
        }
        let text = std::fs::read_to_string(&path).expect("a source file");
        if text.contains("init::load_params(") {
            callers.push(
                path.file_name()
                    .expect("a name")
                    .to_string_lossy()
                    .into_owned(),
            );
        }
    }
    callers.sort();
    assert_eq!(
        callers,
        ["dart_params.rs"],
        "the chain's parameters are loaded through `dart_params` alone"
    );
}
