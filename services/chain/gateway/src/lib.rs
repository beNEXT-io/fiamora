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

pub mod chain;
pub mod config;
pub mod keys;
pub mod replica;
pub mod version;
