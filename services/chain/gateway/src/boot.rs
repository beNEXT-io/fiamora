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
//! # The one exemption
//!
//! `vendor-metadata` is the FIX for a drifted roster: it refreshes the artifact
//! the roster is checked against. Refusing it on drift would leave no command
//! able to repair the drift. It prints that it skipped, and why.

use anyhow::Result;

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
    Checked,
    /// Skipped, with the reason printed — see the module doc.
    Exempt(&'static str),
}

/// Every command `main.rs` dispatches, classified. The test that keeps this
/// list and the match arms equal is `every_main_arm_is_classified_and_vice_versa`.
pub const COMMANDS: &[(&str, Stdout, RosterGate)] = &[
    ("chain-info", Stdout::Human, RosterGate::Checked),
    ("config-check", Stdout::Human, RosterGate::Checked),
    ("emit-health-json", Stdout::Payload, RosterGate::Checked),
    (
        "vendor-metadata",
        Stdout::Human,
        RosterGate::Exempt("vendor-metadata is the fix for a drifted roster"),
    ),
    ("serve", Stdout::Human, RosterGate::Checked),
    ("identity", Stdout::Human, RosterGate::Checked),
    ("onboard", Stdout::Human, RosterGate::Checked),
    ("emit-signer-json", Stdout::Payload, RosterGate::Checked),
    ("watch-once", Stdout::Human, RosterGate::Checked),
    ("interpret-once", Stdout::Human, RosterGate::Checked),
    ("drain-once", Stdout::Human, RosterGate::Checked),
    ("decrypt-balance", Stdout::Human, RosterGate::Checked),
    ("stranger-raise", Stdout::Human, RosterGate::Checked),
    ("stranger-onboard", Stdout::Human, RosterGate::Checked),
    ("stranger-status", Stdout::Human, RosterGate::Checked),
    ("stranger-keys", Stdout::Human, RosterGate::Checked),
    ("sender-affirm", Stdout::Human, RosterGate::Checked),
    ("sender-state", Stdout::Human, RosterGate::Checked),
    ("export-observer", Stdout::Human, RosterGate::Checked),
    ("tokenize", Stdout::Human, RosterGate::Checked),
];

/// The class of a command, or `None` for a name `main.rs` does not dispatch —
/// the usage path, which prints its own text and owes no prologue.
pub fn class_of(command: &str) -> Option<(Stdout, RosterGate)> {
    COMMANDS
        .iter()
        .find(|(name, _, _)| *name == command)
        .map(|(_, out, gate)| (*out, *gate))
}

/// One prologue line, on the channel the command's class names.
pub fn announce(out: Stdout, line: &str) {
    match out {
        Stdout::Human => println!("{line}"),
        Stdout::Payload => eprintln!("{line}"),
    }
}

/// The prologue, as `main` runs it.
pub fn prologue(command: &str) -> Result<()> {
    prologue_with(command, crate::watcher::roster_check)
}

/// The prologue with the roster check named by the caller, so the refusal and
/// the exemption have tests that do not need the metadata to be wrong.
pub fn prologue_with(
    command: &str,
    roster: impl FnOnce() -> Result<crate::watcher::Roster>,
) -> Result<()> {
    let Some((out, gate)) = class_of(command) else {
        return Ok(());
    };
    match gate {
        RosterGate::Checked => announce(out, &roster()?.line()),
        RosterGate::Exempt(why) => announce(out, &format!("roster       : not checked — {why}")),
    }
    Ok(())
}
