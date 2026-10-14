//! THE BOOT PROLOGUE — what every command does before it does anything.
//!
//! # One place, not twenty
//!
//! `main.rs` dispatches twenty commands, each a `#[tokio::main]` body of its
//! own. Anything that must happen for EVERY command — the roster check (P27),
//! the runtime line (P29) — lives here and runs once, before the match, for the
//! same reason `warm_dart_parameters` does: a fix applied in twenty places is
//! rule 9's twenty-first copy waiting to be missed.
//!
//! # Why the command has a class
//!
//! Two commands' stdout is a PAYLOAD somebody's `JSON.parse` consumes —
//! `emit-signer-json` (the walkthrough's nonce witness) and `emit-health-json`
//! (the C55 capture). A prologue line on their stdout would be a parse error in
//! a script that was working yesterday. So the prologue goes to STDERR for
//! those, still first, and to stdout for everyone else. The class is declared
//! per command in `COMMANDS`, and `tests/boot_prologue.rs` holds that table and
//! `main.rs`'s match arms to the same list, in both directions — two live
//! sources, never a hand-maintained mirror (rule 15).
//!
//! # The runtime line — P29
//!
//! Every command's FIRST line is `runtime      : 8001000`: the spec version the
//! node reports, checked against the vendored artifact. A mismatch is
//! `REFUSING: node runtime …, vendored metadata … — regenerate with
//! vendor-metadata`, before the command runs; submitting against stale metadata
//! fails with `BadProof`, which reads as a zero-knowledge failure and is a
//! signature error (see `metadata`). Commands that dial no node cannot read a
//! runtime and say so: `runtime      : vendored 8001000 (no node dialled)`.
//!
//! An UNREADABLE runtime is not a mismatch. The runbook's node-outage drill
//! points `drain-once` at a dead socket and expects the JOB to record "could
//! not ask" (ruling 45); a prologue that refused on an unreachable node would
//! stop that drill before the job was ever claimed, and would turn every outage
//! into a boot refusal. So the line says `unreadable` and the command decides
//! what an unreachable node means for its own work.
//!
//! # The one exemption
//!
//! `vendor-metadata` is the FIX for a drifted roster and a stale artifact: it
//! refreshes what both checks compare against. Refusing it would leave no
//! command able to repair either. It prints that it skipped, and why.

use anyhow::{Context, Result};
use std::time::Duration;

use crate::ChainApi as _;

/// Where a command's prologue lines go.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stdout {
    /// stdout is for a person; the prologue prints there.
    Human,
    /// stdout is a payload a script parses; the prologue prints to stderr.
    Payload,
}

/// Whether the roster is checked before the command runs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RosterGate {
    /// Asserted against the vendored metadata before the body runs (P27) —
    /// every command but the one that fixes a drifted roster.
    Checked,
    /// Skipped, with the reason printed — see the module doc.
    Exempt(&'static str),
}

/// Whether the command reaches a node — and so whether a runtime can be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NodeGate {
    /// The command dials `CHAIN_NODE_WS`; the prologue reads and checks the runtime.
    Dials,
    /// The command touches no node; the line names the vendored spec instead.
    Offline,
    /// Skipped, with the reason printed — see the module doc.
    Exempt(&'static str),
}

/// Whether the command's body can reach a decryption (PR 10, item 11): a leg
/// opened under our seat or a balance solved. Such a command has the
/// baby-steps table built at boot, on its own printed line, rather than by its
/// first act.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Decrypts {
    /// The body reaches a decryption; the table is built at boot.
    Yes,
    /// Nothing in the body decrypts; the table is never built.
    No,
}

/// One command's classification.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Class {
    /// Which stream the prologue announces on: stderr for a command whose
    /// stdout is a payload, stdout for a human reader — see the module doc.
    pub stdout: Stdout,
    /// Whether the roster is checked before the body runs.
    pub roster: RosterGate,
    /// Whether the prologue dials the node for the runtime line, reads the
    /// vendored spec instead, or is exempt with a reason.
    pub node: NodeGate,
    /// Whether the body can decrypt — the baby-steps warm-up's gate.
    pub decrypts: Decrypts,
}

const fn checked(stdout: Stdout, node: NodeGate, decrypts: Decrypts) -> Class {
    Class {
        stdout,
        roster: RosterGate::Checked,
        node,
        decrypts,
    }
}

/// Every command `main.rs` dispatches, classified. The test that keeps this
/// list and the match arms equal is `every_main_arm_is_classified_and_vice_versa`.
pub const COMMANDS: &[(&str, Class)] = &[
    (
        "chain-info",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "config-check",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "emit-health-json",
        checked(Stdout::Payload, NodeGate::Dials, Decrypts::No),
    ),
    (
        "vendor-metadata",
        Class {
            stdout: Stdout::Human,
            roster: RosterGate::Exempt("vendor-metadata is the fix for a drifted roster"),
            node: NodeGate::Exempt("vendor-metadata is the fix for a stale artifact"),
            decrypts: Decrypts::No,
        },
    ),
    (
        "serve",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "identity",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "onboard",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "emit-signer-json",
        checked(Stdout::Payload, NodeGate::Dials, Decrypts::No),
    ),
    (
        "watch-once",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "harvest-range",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "interpret-once",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::Yes),
    ),
    (
        "bench-decrypt",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::Yes),
    ),
    (
        "requeue-due",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "holdings-read",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "drain-once",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "evidence-sweep",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "evidence-correct",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "mint-audit",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "stranger-raise",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "stranger-onboard",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "stranger-status",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "stranger-keys",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "key-of",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "stranger-register",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "mediator-reject",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
    (
        "sender-affirm",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "sender-withdraw",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "sender-state",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "vantage-read",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::Yes),
    ),
    (
        "export-observer",
        checked(Stdout::Human, NodeGate::Offline, Decrypts::No),
    ),
    (
        "tokenize",
        checked(Stdout::Human, NodeGate::Dials, Decrypts::No),
    ),
];

/// The class of a command, or `None` for a name `main.rs` does not dispatch —
/// the usage path, which prints its own text and owes no prologue.
pub fn class_of(command: &str) -> Option<Class> {
    COMMANDS
        .iter()
        .find(|(name, _)| *name == command)
        .map(|(_, class)| *class)
}

/// What the node said it runs: `(spec_version, spec_name)`.
pub type LiveRuntime = (u32, String);

/// THE BUILD PROFILE, ON THE RUNTIME LINE (PR 10, item 11): a figure pasted
/// without its profile is half a figure. The word names the GATEWAY CRATE's
/// profile — `cfg!(debug_assertions)` at the call site — and every runtime
/// line ends with it: `runtime      : 8001010 · profile : release`. Since gate
/// chore 1 the dependencies are built optimised in every profile
/// (`[profile.dev.package."*"]` in the workspace manifest), so the decrypt
/// curve and the baby-steps table run optimised under debug too, and the
/// debug line says so: `profile : debug · dependencies optimised`. G0's
/// tenfold figures (the table's 1.2 s against 26 s) are historical: they
/// measured a debug build whose dependencies were not optimised.
pub fn profile_line(debug: bool) -> String {
    format!(
        "profile : {}",
        if debug {
            "debug · dependencies optimised"
        } else {
            "release"
        }
    )
}

/// A runtime line with the build profile on it.
fn with_profile(line: &str) -> String {
    format!("{line} · {}", profile_line(cfg!(debug_assertions)))
}

/// The runtime line, or the refusal — pure, so the mismatch has a test that
/// needs no node (`preflight_refuses_a_spec_mismatch`).
///
/// `live` is the READ: `Ok` is what the node said, `Err` is that it could not
/// be asked. Only a read that DISAGREES refuses; an unreadable node is a line,
/// not a verdict (module doc).
pub fn runtime_line(
    vendored: &crate::metadata::VendoredMetadata,
    live: Result<LiveRuntime>,
) -> Result<String> {
    match live {
        Ok((spec, name)) => match crate::metadata::check(vendored, spec, &name) {
            Ok(()) => Ok(format!("runtime      : {spec}")),
            Err(skew) => anyhow::bail!(
                "REFUSING: node runtime {spec} ({name}), vendored metadata {} ({}) — regenerate \
                 with vendor-metadata\n\n{skew}",
                vendored.spec_version,
                vendored.spec_name
            ),
        },
        Err(e) => Ok(format!(
            "runtime      : unreadable — {e:#}; the command decides what an unreachable node \
             means"
        )),
    }
}

/// THE WALL-CLOCK STAMP (PR 11, item 7; R7): `at           : 2026-09-22T09:31:07Z`
/// — RFC 3339, UTC, to the second, the label padded to the prologue's
/// 13-column key like `runtime      :` and `roster       :` — the SECOND
/// line of every prologue, on the runtime line's heels and before the pair
/// warning, the override and the roster. One instrument, one shape, one
/// census test; the cycle and pass lines do not change — the stamp is a
/// prologue line, as the founder's timing rule says, and a runbook reads
/// every prologue's second line as the clock of the act.
pub fn stamp_line(now: chrono::DateTime<chrono::Utc>) -> String {
    format!("at           : {}", now.format("%Y-%m-%dT%H:%M:%SZ"))
}

/// The line for a command that dials nothing.
pub fn offline_runtime_line(vendored: &crate::metadata::VendoredMetadata) -> String {
    format!(
        "runtime      : vendored {} (no node dialled)",
        vendored.spec_version
    )
}

/// The read itself: connect with the house 20-second deadline, ask, hang up.
pub async fn read_runtime(node_ws: &str) -> Result<LiveRuntime> {
    let api = tokio::time::timeout(Duration::from_secs(20), crate::Api::new(node_ws))
        .await
        .map_err(|_| anyhow::anyhow!("no response from {node_ws} within 20s"))?
        .with_context(|| format!("could not connect to {node_ws}"))?;
    let runtime = api
        .client()
        .get_block_runtime_version(None)
        .await
        .context("could not read the runtime version")?
        .context("the node returned no runtime version")?;
    Ok((runtime.spec_version, runtime.spec_name.to_string()))
}

/// The read, from a synchronous `main`: a runtime of its own for one round
/// trip, dropped before the command builds the runtime it will actually use.
///
/// `Runtime::new` rather than the builder: the dart-gate census matches the
/// text `Builder::new` as a proving-door term, and a tokio builder here would
/// read as an ungated proof site. Nothing here proves anything.
fn read_runtime_blocking(node_ws: &str) -> Result<LiveRuntime> {
    tokio::runtime::Runtime::new()
        .context("could not build a runtime for the preflight read")?
        .block_on(read_runtime(node_ws))
}

/// One prologue line, on the channel the command's class names.
pub fn announce(out: Stdout, line: &str) {
    match out {
        Stdout::Human => println!("{line}"),
        Stdout::Payload => eprintln!("{line}"),
    }
}

/// The prologue, as `main` runs it — and it measures itself, because its
/// runtime read is a whole handshake the cycle's cost line could not see
/// (PR 9b, 5(f)).
pub fn prologue(command: &str) -> Result<()> {
    let started = std::time::Instant::now();
    let result = prologue_with(
        command,
        crate::watcher::roster_check,
        read_runtime_blocking,
        record_version_pair_blocking,
        &mut announce,
        crate::warm_baby_steps,
    );
    let _ = PROLOGUE_MS.set(u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX));
    result
}

static PROLOGUE_MS: std::sync::OnceLock<u64> = std::sync::OnceLock::new();

/// How long the prologue took, once it has run: the figure the cost line
/// carries as `prologue`. `None` before the prologue has run in this process.
pub fn prologue_elapsed_ms() -> Option<u64> {
    PROLOGUE_MS.get().copied()
}

/// The pair's write, from a synchronous `main`: a runtime of its own for one
/// round trip to our own database, like the runtime read above it (PR 9b, §3).
fn record_version_pair_blocking(
    config: &crate::config::Config,
    node_spec: u32,
    vendored_spec: u32,
    by: &str,
) -> Result<()> {
    tokio::runtime::Runtime::new()
        .context("could not build a runtime for the version pair's write")?
        .block_on(async {
            let db = crate::db::ChainDb::from_config(config).await?;
            crate::reconcile::record_version_pair(
                &db,
                i64::from(node_spec),
                i64::from(vendored_spec),
                crate::version::DART_REV,
                by,
            )
            .await
        })
}

/// The prologue with its two reads named by the caller, so the refusals and
/// the exemptions have tests that need neither a wrong metadata nor a node.
///
/// ORDER: the runtime line first (P29: "as its first line"), then the roster.
pub fn prologue_with(
    command: &str,
    roster: impl FnOnce() -> Result<crate::watcher::Roster>,
    runtime: impl FnOnce(&str) -> Result<LiveRuntime>,
    record: impl FnOnce(&crate::config::Config, u32, u32, &str) -> Result<()>,
    announce: &mut dyn FnMut(Stdout, &str),
    warm: impl FnOnce() -> Option<u64>,
) -> Result<()> {
    let Some(class) = class_of(command) else {
        return Ok(());
    };
    let out = class.stdout;

    match class.node {
        NodeGate::Dials => {
            let vendored = crate::metadata::VendoredMetadata::load()?;
            // The command reads its own configuration again a moment later;
            // this read exists so that a mis-set node is reported here, first.
            let config = crate::config::Config::from_env()?;
            let live = runtime(&config.node_ws);
            // THE PAIR IS WRITTEN BEFORE THE COMPARISON (PR 9b, §3): a refused
            // command has recorded the mismatch it refuses on, which is the
            // only way a runtime boundary reaches the panel under a hand
            // drive. Best-effort — a failed write is a line, never a refusal —
            // and the line is ANNOUNCED AFTER THE RUNTIME LINE (F-E1-3): the
            // command's first line stays P29's, the two-line opening the
            // runbook reads; when the command refuses, the warning goes out
            // before the refusal is returned, so it is not lost with the line
            // that never prints.
            let warning = match &live {
                Ok((spec, _)) => record(&config, *spec, vendored.spec_version, command)
                    .err()
                    .map(|e| format!("version pair : not recorded — {e:#}")),
                Err(_) => None,
            };
            match runtime_line(&vendored, live) {
                Ok(line) => {
                    announce(out, &with_profile(&line));
                    announce(out, &stamp_line(chrono::Utc::now()));
                    if let Some(w) = &warning {
                        announce(out, w);
                    }
                    // THE OVERRIDE, NAMED WHEN SET (PR 11, item 11): a
                    // hand-drive aid that makes a chain lookup fail on purpose
                    // must announce itself on every dialling command's
                    // prologue, or a sitting's "could not ask" reads as an
                    // outage. Refused off testnet by `Config::validate`.
                    if let Some(name) = &config.fail_lookup {
                        announce(
                            out,
                            &format!(
                                "override     : lookup {name} fails — CHAIN_FAIL_LOOKUP, a \
                                 hand-drive aid (P1a)"
                            ),
                        );
                    }
                }
                Err(refusal) => {
                    // No stamp on a refusal: the runtime line never prints, so
                    // a stamp would be the first line, not the second — the
                    // refusal's own text is the record of the act.
                    if let Some(w) = &warning {
                        announce(out, w);
                    }
                    return Err(refusal);
                }
            }
        }
        NodeGate::Offline => {
            let vendored = crate::metadata::VendoredMetadata::load()?;
            announce(out, &with_profile(&offline_runtime_line(&vendored)));
            announce(out, &stamp_line(chrono::Utc::now()));
        }
        NodeGate::Exempt(why) => {
            announce(
                out,
                &with_profile(&format!("runtime      : not checked — {why}")),
            );
            announce(out, &stamp_line(chrono::Utc::now()));
        }
    }

    match class.roster {
        RosterGate::Checked => announce(out, &roster()?.line()),
        RosterGate::Exempt(why) => announce(out, &format!("roster       : not checked — {why}")),
    }

    // THE BABY-STEPS TABLE, ONCE PER PROCESS, ON ITS OWN LINE (PR 10, item 11;
    // F-10-G0-1) — only for a command that can decrypt, after the roster so a
    // refused command never pays for it.
    if class.decrypts == Decrypts::Yes {
        if let Some(ms) = warm() {
            announce(out, &format!("baby-steps table: {ms} ms"));
        }
    }
    Ok(())
}
