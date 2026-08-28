//! FIAMORA'S CUSTODY & CHAIN GATEWAY — SPEC-0004, ADR-0017.
//!
//! The one process in this system that holds key bytes (C8) and the only one
//! that talks to Polymesh. It is a separate process because `polymesh-dart` is
//! **GPL-3.0**: the boundary is a process boundary, the seam is what crosses it,
//! and nothing in `apps/web` links this code.
//!
//! # What PR 3 is, and what it deliberately is not
//!
//! **It reads.** It builds, derives keys, syncs the curve-tree replica, and
//! refuses when its replica's root disagrees with the root the chain published.
//!
//! **IT SIGNS NOTHING.** There is no submitter, no extrinsic, no signature
//! anywhere in this crate — that is PR 4. `SigningKeyRef` exists as a type
//! precisely so the separation C3 requires is structural before the first thing
//! that could sign arrives, and it holds no key material at all.
//!
//! # The build recipe is the doctrine
//!
//! C59: *"The prover pins to the verifier by SHA, with that rev's patch block.
//! The pin is the constellation, not the crate."* Both halves are in the
//! manifests, and both are load-bearing — the workspace root's
//! `[patch.crates-io]` is not decoration, it is what makes the dependency graph
//! resolve at all. See `../Cargo.toml`.
//!
//! # Nothing here reaches the network in a test
//!
//! C54: the deterministic gate is network-free. Every test in this crate is a
//! unit test or replays committed fixtures. The replica's live behaviour is
//! proven by the `chain-info` command, run by hand, and later by the
//! walkthrough — never by a gate test opening a socket.

// The generated module is `no_std`-shaped and names `alloc` directly, exactly as
// it does inside `polymesh-api`. Declared here for the same reason it is
// declared there.
extern crate alloc;

/// The chain's API, generated from the metadata artifact committed beside this
/// crate — issue #95, SPEC-0004 C60 as amended.
///
/// NOT `polymesh-api`, and the difference is the whole point. That crate calls
/// this same macro against a bundled spec two versions behind testnet, or dials
/// a node while compiling. This points it at `metadata/polymesh.meta`, which a
/// person refreshed with `chain-gateway vendor-metadata` and committed — so the
/// build is deterministic and offline, and the artifact's staleness is a
/// question the runtime preflight answers rather than one nobody asks.
#[polymesh_api_codegen_macro::codegen_api(metadata_file = "metadata/polymesh.meta")]
pub mod polymesh {}

pub use polymesh::*;
pub use polymesh_api_client::{ChainApi, Client};

pub mod burst;
pub mod chain;
pub mod code;
pub mod config;
pub mod db;
pub mod identity;
pub mod jobs;
pub mod keys;
pub mod metadata;
pub mod prover_state;
pub mod reconcile;
pub mod replica;
pub mod seats;
pub mod version;
pub mod watcher;
pub mod widths;

/// GENERATES THE DART PARAMETERS ONCE, SERIALLY, BEFORE ANYTHING RUNS IN PARALLEL.
///
/// # A deadlock, measured
///
/// The curve-tree and Bulletproofs parameters live behind `lazy_static`, and
/// generating them uses **rayon** internally. That combination deadlocks as soon
/// as two threads do DART work concurrently for the first time:
///
///   * thread A enters the `Once` for `CURVE_TREE_PARAMETERS_PALLAS` and submits
///     its generation work to rayon, then waits on the latch;
///   * thread B is already inside rayon-parallel proof work, occupying workers;
///   * a rayon worker running B's work touches the same `lazy_static`, blocks on
///     A's `Once` — and now no worker is left to finish A's job.
///
/// Every thread waits and nothing progresses. Observed exactly: `cargo test
/// --lib` hung past ten minutes with `sample` showing two tests parked on
/// `once::queue::wait`, the rest on rayon latches, and every rayon worker idle in
/// `no_work_found`. The same suite passes in **3.68s** when only one test does
/// DART work.
///
/// # Why one gate fixes it
///
/// The hazard is that different callers race on DIFFERENT lazy parameters with
/// rayon already busy. Funnelling every entry through ONE gate means the first
/// caller generates all of them while every other caller waits OUTSIDE rayon —
/// so the workers are free, the generation completes, and the rest proceed to a
/// warm cache. `init_params()` touches all five, which is why it is the body.
///
/// # Not only a test concern
///
/// Nothing called this before, in tests or in production: the parameters were
/// always initialised lazily by whoever needed them first. That was safe only
/// because the sidecar did one thing at a time. A watcher running beside the
/// drain loop is the second concurrent DART user, so the gate goes in now, at
/// startup, rather than after the first hang in a live process.
pub fn warm_dart_parameters() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        // A failure here is fatal to anything that would use them, but it is not
        // this function's job to decide that — the caller's first proof will fail
        // with its own context. Reported, not swallowed.
        if let Err(e) = polymesh_dart::init::init_params() {
            eprintln!("WARNING: the DART parameters did not initialise: {e:?}");
        }
    });
}
