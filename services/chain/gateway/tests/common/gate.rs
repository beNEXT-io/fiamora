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
/// `expected` is `CHAIN_GATE_DATABASE` as the SHELL set it (5(g), PR 10 item
/// 8): under the gate it is required and both URLs must resolve to it; off the
/// gate a mismatch refuses too, and an absence keeps the print. The refusal
/// names the rule, the expected name, the resolved name and its source —
/// never a URL, which carries a password.
pub fn gate_verdict(
    gate: bool,
    expected: Option<String>,
    chain: Option<String>,
    owner: Option<String>,
    source: Source,
) -> Verdict {
    match (chain, owner) {
        (Some(chain), Some(owner)) => {
            let expected = expected
                .map(|e| e.trim().to_string())
                .filter(|e| !e.is_empty());
            match expected {
                None if gate => Verdict::Refuse(
                    "R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME. CHAIN_GATE=1 (or \
                     CI) is set and CHAIN_GATE_DATABASE is not: name the database the gate may \
                     touch (CHAIN_GATE_DATABASE=fiamora_scratch, see services/chain/README.md, \
                     the scratch-database recipe), or run off the gate."
                        .into(),
                ),
                None => Verdict::Run(Urls { chain, owner }),
                Some(expected) => {
                    let (c, o) = (database_name(&chain), database_name(&owner));
                    if c == expected && o == expected {
                        Verdict::Run(Urls { chain, owner })
                    } else {
                        let resolved = if c == o {
                            format!("{c} ({})", source.as_str())
                        } else {
                            format!("chain {c}, owner {o} ({})", source.as_str())
                        };
                        Verdict::Refuse(format!(
                            "R51 — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME. The shell \
                             named CHAIN_GATE_DATABASE={expected}, but the URLs resolve to \
                             {resolved}. Nothing was touched. Set the four URLs to {expected} \
                             (services/chain/README.md, the scratch-database recipe) or name \
                             the database you mean."
                        ))
                    }
                }
            }
        }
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

/// Where the two URLs came from — the shell, or one of the two `.env` files.
///
/// THE GATE SAYS WHICH DATABASE IT IS ABOUT TO TOUCH (Sitting Five's register
/// item 5(g), PR 9b). With both URLs present in `services/chain/.env`, a
/// scratch run that forgot to override them fell through to the shared —
/// sealed — database silently, and nothing said which database the tests had
/// chosen. `from_path` sets only absent keys, so a value present BEFORE the
/// load came from the shell: "from the shell" is the scratch recipe working,
/// "from ../.env" is the fall-through. Refusing it is PR 10's; saying it is
/// this file's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// Both variables were set before any `.env` was read.
    Shell,
    /// At least one came from `services/chain/.env`, the crate's parent.
    ParentEnv,
    /// At least one came from a `.env` in the cwd.
    LocalEnv,
}

impl Source {
    pub fn as_str(self) -> &'static str {
        match self {
            Source::Shell => "from the shell",
            Source::ParentEnv => "from ../.env",
            Source::LocalEnv => "from .env",
        }
    }
}

/// The database a URL points at — its path segment, and nothing else. Never
/// the URL: it carries a password, and the line this feeds lands in every
/// gate log and every pasted report.
pub fn database_name(url: &str) -> String {
    let rest = url.split_once("://").map(|(_, r)| r).unwrap_or(url);
    let name = rest.split_once('/').map(|(_, p)| p).unwrap_or("");
    let name = name.split('?').next().unwrap_or("");
    if name.is_empty() {
        "(default database)".to_string()
    } else {
        name.to_string()
    }
}

/// `gate database : <name> (<source>)` — and when the two URLs name two
/// databases, both, because that is exactly the mistake worth seeing.
pub fn target_line(chain: &str, owner: &str, source: Source) -> String {
    let (c, o) = (database_name(chain), database_name(owner));
    if c == o {
        format!("gate database : {c} ({})", source.as_str())
    } else {
        format!("gate database : chain {c}, owner {o} ({})", source.as_str())
    }
}

/// The URLs, or `None` with the skip line printed — or a panic naming the rule
/// when the gate promised a database it did not deliver.
///
/// `.env` is loaded from `services/chain/` (the crate's parent, where the
/// tests' cwd is `gateway/`) or from the cwd; `from_path` sets only ABSENT
/// keys, so a variable set in the shell — including one set to the empty
/// string — is what this reads. The first call in a process prints the target
/// line (5(g)); later calls are silent.
pub fn database_urls() -> Option<Urls> {
    let both =
        || read("CHAIN_DATABASE_URL").is_some() && read("CHAIN_TEST_OWNER_DATABASE_URL").is_some();
    // THE SHELL'S NAME, read BEFORE either .env is loaded: only the shell can
    // name the database the gate may touch (5(g)); a name in a .env file is
    // the fall-through the rule exists to refuse.
    let expected = read("CHAIN_GATE_DATABASE");
    let from_shell = both();
    dotenvy::from_path("../.env").ok();
    let from_parent = !from_shell && both();
    dotenvy::from_path(".env").ok();
    let source = if from_shell {
        Source::Shell
    } else if from_parent {
        Source::ParentEnv
    } else {
        Source::LocalEnv
    };
    match gate_verdict(
        under_gate(),
        expected,
        read("CHAIN_DATABASE_URL"),
        read("CHAIN_TEST_OWNER_DATABASE_URL"),
        source,
    ) {
        Verdict::Run(urls) => {
            static ONCE: std::sync::Once = std::sync::Once::new();
            ONCE.call_once(|| {
                // THE RAW HANDLE, NOT THE MACRO (F-E1-4): libtest captures the
                // print macros' output in a green run and this line never
                // reached the gate log; the raw stderr handle is not captured.
                use std::io::Write as _;
                let _ = writeln!(
                    std::io::stderr(),
                    "{}",
                    target_line(&urls.chain, &urls.owner, source)
                );
            });
            Some(urls)
        }
        Verdict::Skip => {
            eprintln!("{SKIP_LINE}");
            None
        }
        Verdict::Refuse(why) => panic!("{why}"),
    }
}
