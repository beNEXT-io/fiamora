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
#![deny(missing_docs)]
// P49 — `missing_docs` is DENIED: a public item with no doc does not compile
// (the lint that would have caught cfcdc52). The debt that existed on the day
// the lint landed is allow-listed ITEM BY ITEM, each carrying a dated marker,
// and `tests/missing_docs_ratchet.rs` lets that list only shrink.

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
// GENERATED (P49): the codegen's own items carry the metadata's docs and none
// of ours. The crate-wide `deny(missing_docs)` stops at THIS module's edge —
// the allow has to sit on a module that CONTAINS the macro's output, because
// an attribute placed before the macro is consumed by it and lost.
#[allow(missing_docs)]
mod generated {
    #[polymesh_api_codegen_macro::codegen_api(metadata_file = "metadata/polymesh.meta")]
    pub mod polymesh {}
}
pub use generated::polymesh;

pub use polymesh::*;
pub use polymesh_api_client::{ChainApi, Client};

pub mod bench;
pub mod boot;
pub mod vantage;

pub mod burst;
pub mod chain;
pub mod code;
pub mod config;
pub mod dart_params;
pub mod db;
pub mod evidence;
pub mod finality;
/// R51 — the gate's answer to a missing database, ONE TEXT shared with every
/// integration binary (`tests/common/gate.rs`) and compiled into this crate's
/// unit tests only. Zero bytes of it are in the production build.
#[cfg(test)]
#[path = "../tests/common/gate.rs"]
mod gate;
pub mod holdings;
pub mod identity;
pub mod interpret;
pub mod jobs;
pub mod keys;
pub mod metadata;
pub mod prover_state;
pub mod reads;
pub mod reconcile;
pub mod replica;
pub mod roles;
pub mod seats;
pub mod version;
pub mod watcher;
pub mod widths;

/// THE BABY-STEPS TABLE, BUILT ONCE PER PROCESS (F-10-G0-1; PR 10, item 11).
///
/// `init_params()` does not build it: `BabyStepsTable::new` runs lazily on
/// the first decryption, per process, and cost 23–43 s at G0 — paid by
/// whichever act came first, which at Sitting Five was the external cycle
/// (paste 94's 48–51 s). The boot prologue calls this for every command that
/// can decrypt and prints the figure on its own line, so the cost is named
/// once at boot rather than worn by the first act. `Some(ms)` the first time;
/// `None` when the process is already warm. A failed warm-up is reported and
/// does not refuse: the first real decryption will fail with its own context.
pub fn warm_baby_steps() -> Option<u64> {
    // ONE BUILD, EVERY OTHER CALLER WAITS FOR IT — `Once`, as `warm_dart_parameters`
    // is: two callers racing would build the table twice, and a test binary
    // whose tests each warm first races by construction.
    static ONCE: std::sync::Once = std::sync::Once::new();
    let mut built_now: Option<u64> = None;
    ONCE.call_once(|| {
        warm_dart_parameters();
        let started = std::time::Instant::now();
        if let Err(e) = bench::warm_up() {
            eprintln!("WARNING: the baby-steps warm-up failed: {e:#}");
        }
        built_now = Some(u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX));
    });
    built_now
}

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

#[cfg(test)]
mod dart_gate {
    //! THE CENSUS THAT PLACED THE GATES, KEPT AS A GUARD.
    //!
    //! `warm_dart_parameters` was placed at six proving doors by grepping for the
    //! proof constructors and checking each site back by hand. That census is
    //! only as good as the day it ran: the next proving door arrives ungated
    //! unless something keeps looking. So the same search runs here, against the
    //! source on disk, and fails when a construction site sits in a function that
    //! does not pass the gate.
    //!
    //! # It reads the code, not a list of the code
    //!
    //! The sites are DERIVED from the source every run — nothing here enumerates
    //! them. The one hand-held part is the search term, so it is deliberately
    //! BROADER than the six it must catch: any `…Proof::` construction at all,
    //! any `…Builder::new`, and the two state constructors. A future
    //! `WhateverProof::new` matches without anyone editing this file, which is
    //! the property rule 15 asks for — the check has to be wider than the fix or
    //! it can only ever catch a failure to repeat the fix.
    //!
    //! # Its failure mode errs toward the gate
    //!
    //! The enclosing function is found by walking back to the nearest signature.
    //! A site nested inside a closure whose OUTER function gates would be
    //! reported — wrongly, but in the safe direction: the fix is to add a call
    //! that costs a load and a branch, never to remove a guard.
    use std::path::Path;

    /// Anything that builds a DART proof or an account state. Broad on purpose.
    const CONSTRUCTORS: [&str; 4] = ["Proof::", "Builder::new", "init_asset_state", "Builder::<"];

    const GATE: &str = "warm_dart_parameters()";

    fn is_comment(line: &str) -> bool {
        let t = line.trim_start();
        t.starts_with("//") || t.starts_with("*") || t.starts_with("/*")
    }

    fn is_signature(line: &str) -> bool {
        let t = line.trim_start();
        t.starts_with("fn ")
            || t.starts_with("pub fn ")
            || t.starts_with("async fn ")
            || t.starts_with("pub async fn ")
            || t.starts_with("pub(crate) fn ")
            || t.starts_with("pub(crate) async fn ")
    }

    #[test]
    fn every_proving_site_sits_behind_the_gate() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut checked = 0usize;
        let mut ungated: Vec<String> = Vec::new();

        let mut files: Vec<_> = std::fs::read_dir(&dir)
            .expect("read the source directory")
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("rs"))
            .collect();
        files.sort();
        assert!(
            files.len() > 5,
            "the census found almost no source files — it is looking in the wrong place ({})",
            dir.display()
        );

        for path in files {
            // This file holds the gate and describes the search; its own mentions
            // are not call sites.
            if path.file_name().and_then(|s| s.to_str()) == Some("lib.rs") {
                continue;
            }
            let text = std::fs::read_to_string(&path).expect("read a source file");
            let lines: Vec<&str> = text.lines().collect();

            for (n, line) in lines.iter().enumerate() {
                if is_comment(line) || !CONSTRUCTORS.iter().any(|c| line.contains(c)) {
                    continue;
                }
                checked += 1;

                // Walk back to the nearest signature, then forward to the next
                // one: that span is the enclosing function's body.
                let start = (0..=n).rev().find(|i| is_signature(lines[*i]));
                let Some(start) = start else {
                    ungated.push(format!(
                        "{}:{} — no enclosing function found",
                        path.display(),
                        n + 1
                    ));
                    continue;
                };
                let end = ((start + 1)..lines.len())
                    .find(|i| is_signature(lines[*i]))
                    .unwrap_or(lines.len());

                if !lines[start..end].iter().any(|l| l.contains(GATE)) {
                    ungated.push(format!(
                        "{}:{} — `{}` is not gated by {GATE}",
                        path.display(),
                        n + 1,
                        line.trim()
                    ));
                }
            }
        }

        assert!(
            checked >= 6,
            "the census matched only {checked} construction sites — the search term has \
             stopped finding the code it was written for, which is the mirror failure \
             this guard exists to avoid"
        );
        assert!(
            ungated.is_empty(),
            "these can reach DART proving without passing {GATE}, and two of them \
             running concurrently deadlock rayon (see `warm_dart_parameters`):\n  {}",
            ungated.join("\n  ")
        );
    }
}

#[cfg(test)]
mod gate_tests {
    //! R51 — the decision, pure, so the refusal is proven without unsetting
    //! anything: `gate_verdict` is what `database_urls` acts on.
    use crate::gate::{gate_verdict, Urls, Verdict};

    #[test]
    fn both_urls_run_on_and_off_the_gate() {
        use crate::gate::Source;
        // Off the gate an unnamed database keeps the print; on the gate the
        // shell has to name it (5(g)) — with the name, both run.
        let urls = || {
            (
                Some("postgres://c:x@localhost/db".to_string()),
                Some("postgres://o:x@localhost/db".to_string()),
            )
        };
        let run = Verdict::Run(Urls {
            chain: "postgres://c:x@localhost/db".into(),
            owner: "postgres://o:x@localhost/db".into(),
        });
        let (c, o) = urls();
        assert_eq!(gate_verdict(false, None, c, o, Source::Shell), run);
        let (c, o) = urls();
        assert_eq!(
            gate_verdict(true, Some("db".into()), c, o, Source::Shell),
            run
        );
    }

    #[test]
    fn off_the_gate_a_missing_url_skips() {
        use crate::gate::Source;
        assert_eq!(
            gate_verdict(false, None, None, Some("owner".into()), Source::Shell),
            Verdict::Skip
        );
        assert_eq!(
            gate_verdict(false, None, Some("chain".into()), None, Source::Shell),
            Verdict::Skip
        );
        assert_eq!(
            gate_verdict(false, None, None, None, Source::Shell),
            Verdict::Skip
        );
    }

    /// UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST — and the refusal names
    /// the rule and the variable that was missing.
    #[test]
    fn under_the_gate_a_missing_url_refuses_naming_the_rule() {
        use crate::gate::Source;
        let Verdict::Refuse(why) =
            gate_verdict(true, None, None, Some("owner".into()), Source::Shell)
        else {
            panic!("a missing chain URL under the gate must refuse");
        };
        assert!(
            why.starts_with("R51 — UNDER THE GATE, A SKIPPED TEST IS A FAILED TEST"),
            "{why}"
        );
        assert!(why.contains("CHAIN_DATABASE_URL is not"), "{why}");
        assert!(
            !why.contains("CHAIN_TEST_OWNER_DATABASE_URL is not"),
            "{why}"
        );

        let Verdict::Refuse(why) = gate_verdict(true, None, None, None, Source::Shell) else {
            panic!("both missing must refuse");
        };
        assert!(
            why.contains("CHAIN_DATABASE_URL and CHAIN_TEST_OWNER_DATABASE_URL is not"),
            "{why}"
        );
        assert!(
            why.contains("scratch-database recipe"),
            "and says where the fix is: {why}"
        );
    }

    /// THE GATE SAYS WHICH DATABASE IT IS ABOUT TO TOUCH — the name and the
    /// source, never the URL. Sitting Five's register item 5(g): with both
    /// URLs in `.env`, a scratch run that forgot to override them fell through
    /// to the sealed database silently. The line is what makes that visible;
    /// refusing it is PR 10's.
    /// 5(g) — NO GATE TARGETS A DATABASE THE SHELL DID NOT NAME (PR 10, item 8).
    /// `CHAIN_GATE_DATABASE=<name>` on the shell is compared with what both
    /// URLs resolve to. Under the gate it is REQUIRED and must match; off the
    /// gate a mismatch refuses too, and an absence keeps today's print. The
    /// refusal names the rule, the expected name, the resolved name and where
    /// the URL came from — never the URL.
    #[test]
    fn the_gate_targets_only_the_database_the_shell_named() {
        use crate::gate::Source;
        let scratch = |role: &str| {
            Some(format!(
                "postgres://{role}:hunter2@localhost:5432/fiamora_scratch"
            ))
        };
        let sealed = |role: &str| Some(format!("postgres://{role}:hunter2@localhost:5432/fiamora"));
        let named = Some("fiamora_scratch".to_string());

        // The shell named it and the URLs agree: run.
        assert!(matches!(
            gate_verdict(
                true,
                named.clone(),
                scratch("fiamora_chain"),
                scratch("fiamora"),
                Source::Shell
            ),
            Verdict::Run(_)
        ));
        // Under the gate, the name is required.
        let Verdict::Refuse(why) = gate_verdict(
            true,
            None,
            scratch("fiamora_chain"),
            scratch("fiamora"),
            Source::Shell,
        ) else {
            panic!("under the gate an unnamed database must refuse");
        };
        assert!(why.starts_with("R51"), "{why}");
        assert!(why.contains("CHAIN_GATE_DATABASE"), "{why}");
        // A mismatch refuses, naming both sides and the source, never the URL.
        let Verdict::Refuse(why) = gate_verdict(
            true,
            named.clone(),
            sealed("fiamora_chain"),
            sealed("fiamora"),
            Source::ParentEnv,
        ) else {
            panic!("a URL resolving to a database the shell did not name must refuse");
        };
        assert!(why.contains("fiamora_scratch"), "{why}");
        assert!(why.contains("fiamora (from ../.env)"), "{why}");
        assert!(
            !why.contains("hunter2") && !why.contains("postgres://"),
            "{why}"
        );
        // Off the gate: a mismatch still refuses; an absence keeps today's print.
        assert!(matches!(
            gate_verdict(
                false,
                named,
                sealed("fiamora_chain"),
                sealed("fiamora"),
                Source::LocalEnv
            ),
            Verdict::Refuse(_)
        ));
        assert!(matches!(
            gate_verdict(
                false,
                None,
                sealed("fiamora_chain"),
                sealed("fiamora"),
                Source::LocalEnv
            ),
            Verdict::Run(_)
        ));
        // One URL on the wrong database is enough.
        assert!(matches!(
            gate_verdict(
                true,
                Some("fiamora_scratch".into()),
                scratch("fiamora_chain"),
                sealed("fiamora"),
                Source::Shell
            ),
            Verdict::Refuse(_)
        ));
    }

    #[test]
    fn the_target_line_names_the_database_and_its_source_never_the_url() {
        use crate::gate::{database_name, target_line, Source};
        let chain =
            "postgres://fiamora_chain:hunter2@localhost:5432/fiamora_scratch?sslmode=disable";
        let owner = "postgres://fiamora:hunter2@localhost:5432/fiamora_scratch";
        let line = target_line(chain, owner, Source::Shell);
        assert_eq!(line, "gate database : fiamora_scratch (from the shell)");
        // THE NEGATIVE HALF IS THE POINT: the URL carries a password and this
        // line lands in every gate log and every pasted report.
        assert!(
            !line.contains("hunter2")
                && !line.contains("localhost")
                && !line.contains("postgres://"),
            "{line}"
        );
        // Two URLs naming two databases is exactly the mistake worth seeing.
        assert_eq!(
            target_line(
                chain,
                "postgres://fiamora:x@localhost/fiamora",
                Source::ParentEnv
            ),
            "gate database : chain fiamora_scratch, owner fiamora (from ../.env)"
        );
        assert_eq!(
            target_line(chain, owner, Source::LocalEnv),
            "gate database : fiamora_scratch (from .env)"
        );
        assert_eq!(database_name("postgres://u:p@h:1"), "(default database)");
        assert_eq!(database_name("postgres://u:p@h:1/fiamora?x=1"), "fiamora");
    }
}
