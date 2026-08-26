//! THE WORKER INSTANCE NAMES ARE ONE FACT, READ BY TWO LANGUAGES — #117.
//!
//! `chain-gateway` writes a heartbeat under an instance name; the panel and the
//! walkthrough read it, and both distinguish the continuous worker from a
//! one-shot drain by a name suffix. Written by hand in three places, that
//! convention drifted silently in both directions:
//!
//!   - the walkthrough refused to start on a one-shot that had already finished,
//!     blocking two consecutive runs and costing three experiment runs;
//!   - the panel rendered the one-shot's pulse as the worker's, so a stale row
//!     showed a dead worker and a fresh one masked a `serve` that had stopped.
//!
//! Neither raised an error. Both showed a plausible wrong answer, which is the
//! mirror shape iron rule 15 exists to prevent.
//!
//! TypeScript now imports the contract, so its two readers cannot drift at all.
//! Rust cannot `const`-import JSON, so these literals stay and this binds them —
//! the same arrangement `job-row.json` uses for the outbox contract across the
//! same seam. A rename goes red here instead of going quiet over there.

/// The committed contract, read from the file both languages share.
///
/// A path rather than `include_str!` because it lives in `apps/web`; the test
/// says so plainly if it moves.
fn contract() -> serde_json::Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../../apps/web/src/modules/chain/instances.json");
    let text = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "the committed instance contract is unreadable at {}: {e}. \
             Both languages read this file; if it moved, both must know.",
            path.display()
        )
    });
    serde_json::from_str(&text).expect("instances.json is not valid JSON")
}

#[test]
fn the_continuous_instance_matches_the_contract() {
    let c = contract();
    assert_eq!(
        fiamora_chain_gateway::chain::instance_name(),
        c["continuous"]
            .as_str()
            .expect("continuous must be a string"),
        "the worker's instance name and the contract TypeScript reads have diverged (#117)"
    );
}

#[test]
fn the_one_shot_instance_carries_the_contract_suffix() {
    let c = contract();
    let suffix = c["oneShotSuffix"]
        .as_str()
        .expect("oneShotSuffix must be a string");
    let once = fiamora_chain_gateway::chain::instance_name_once();

    assert!(
        once.ends_with(suffix),
        "the one-shot instance {once:?} must end with the contract's suffix {suffix:?} — \
         the panel and the walkthrough both exclude it by that suffix (#117)"
    );
    // AND IT MUST DIFFER FROM THE CONTINUOUS ONE. A suffix-check alone would pass
    // if both names were "gateway" and the suffix were "" — which is exactly the
    // one-name state that produced the defect.
    assert_ne!(
        once,
        fiamora_chain_gateway::chain::instance_name(),
        "a finished one-shot must be distinguishable from a running worker"
    );
    assert!(!suffix.is_empty(), "an empty suffix distinguishes nothing");
}
