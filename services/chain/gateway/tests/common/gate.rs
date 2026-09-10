//! R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST.
//!
//! # One text, zero bytes in the production crate
//!
//! This file is compiled into the crate's unit tests (`lib.rs` includes it by
//! `#[path]` under `#[cfg(test)]`) and into every integration test binary
//! (`#[path = "common/gate.rs"] mod gate;`). It is not a `pub mod` of the crate
//! and it sits behind no feature flag, so there is no build in which it could
//! ship and no second copy of its text.
//!
//! # What it decides
//!
//! Every database-backed test used to carry its own `urls()`: read the two
//! variables, and if either was missing, print `SKIPPED: database URLs not set`
//! and return — unless `CI` was set, in which case some copies panicked and some
//! did not. Off the gate that is right: `cargo test` should stay green on a
//! laptop with no Postgres, and say so. Under the gate it is the failure shape
//! this whole codebase exists to prevent: an empty answer wearing success. The
//! house chain ran a full checkpoint with every one of these guards able to
//! vanish silently the moment a `.env` went missing.
//!
//! So the decision is made ONCE, here, and it is pure: `gate_verdict` takes the
//! gate flag and the two readings and answers Run, Skip or Refuse. `chain:rust`
//! and CI set `CHAIN_GATE=1`; `CI` alone still counts, because a workflow that
//! dropped the variable would otherwise regain the silent skip.
#![allow(dead_code)]

/// The one line a test prints when it skips off the gate.
pub const SKIP_LINE: &str = "SKIPPED: database URLs not set";

/// The two connections a database-backed test needs: the sidecar's own role,
/// and the owner role that seeds around what the sidecar may not touch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Urls {
    pub chain: String,
    pub owner: String,
}

/// What the gate says about a test that needs a database.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Verdict {
    /// Both URLs present: run.
    Run(Urls),
    /// Off the gate with a URL missing: skip, and say so.
    Skip,
    /// Under the gate with a URL missing: refuse, naming the rule.
    Refuse(String),
}

/// THE DECISION, PURE. `gate` is whether the run promised a database
/// (`CHAIN_GATE=1` or `CI`); the readings are the variables after `.env`.
pub fn gate_verdict(gate: bool, chain: Option<String>, owner: Option<String>) -> Verdict {
    match (chain, owner) {
        (Some(chain), Some(owner)) => Verdict::Run(Urls { chain, owner }),
        (chain, owner) if gate => {
            let missing: Vec<&str> = [
                (chain.is_none(), "CHAIN_DATABASE_URL"),
                (owner.is_none(), "CHAIN_TEST_OWNER_DATABASE_URL"),
            ]
            .into_iter()
            .filter(|(absent, _)| *absent)
            .map(|(_, name)| name)
            .collect();
            Verdict::Refuse(format!(
                "R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST. CHAIN_GATE=1 (or CI) is \
                 set and {} is not: the gate promised a database, and skipping would leave the \
                 run green with this guard never executed. Set both variables (see \
                 services/chain/README.md, the scratch-database recipe), or run off the gate.",
                missing.join(" and ")
            ))
        }
        _ => Verdict::Skip,
    }
}

/// Whether this run is under the gate: `CHAIN_GATE=1`, or `CI` at all.
pub fn under_gate() -> bool {
    std::env::var("CHAIN_GATE")
        .map(|v| v.trim() == "1")
        .unwrap_or(false)
        || std::env::var("CI").is_ok()
}

fn read(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|u| !u.trim().is_empty())
}

/// The URLs, or `None` with the skip line printed — or a panic naming the rule
/// when the gate promised a database it did not deliver.
///
/// `.env` is loaded from `services/chain/` (the crate's parent, where the
/// tests' cwd is `gateway/`) or from the cwd; `from_path` sets only ABSENT
/// keys, so a variable set in the shell — including one set to the empty
/// string — is what this reads.
pub fn database_urls() -> Option<Urls> {
    dotenvy::from_path("../.env").ok();
    dotenvy::from_path(".env").ok();
    match gate_verdict(
        under_gate(),
        read("CHAIN_DATABASE_URL"),
        read("CHAIN_TEST_OWNER_DATABASE_URL"),
    ) {
        Verdict::Run(urls) => Some(urls),
        Verdict::Skip => {
            eprintln!("{SKIP_LINE}");
            None
        }
        Verdict::Refuse(why) => panic!("{why}"),
    }
}
