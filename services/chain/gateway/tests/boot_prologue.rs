//! THE BOOT PROLOGUE — the command table and the refusal (Checkpoint C commit 16).
use fiamora_chain_gateway::boot::{class_of, prologue_with, RosterGate, Stdout, COMMANDS};
use fiamora_chain_gateway::watcher::roster_check;

/// The match arms of `main.rs`, read from the live file: every line shaped
/// `"name" => …`. The one thing this does NOT do is keep a second list.
fn main_arms() -> Vec<String> {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/main.rs");
    let source = std::fs::read_to_string(&path).expect("src/main.rs is readable");
    let mut arms = Vec::new();
    for line in source.lines() {
        let t = line.trim_start();
        if let Some(rest) = t.strip_prefix('"') {
            if let Some(end) = rest.find("\" =>") {
                arms.push(rest[..end].to_string());
            }
        }
    }
    assert!(
        arms.len() >= 10,
        "the arm scan found too few arms to be reading main.rs: {arms:?}"
    );
    arms
}

/// RULE 15 — two live sources: the table in `boot` and the arms in `main.rs`.
/// A command added to one and not the other fails here, in either direction.
#[test]
fn every_main_arm_is_classified_and_vice_versa() {
    let arms = main_arms();
    let table: Vec<&str> = COMMANDS.iter().map(|(n, _, _)| *n).collect();
    for arm in &arms {
        assert!(
            table.contains(&arm.as_str()),
            "main.rs dispatches {arm:?} and boot::COMMANDS does not classify it"
        );
    }
    for name in &table {
        assert!(
            arms.iter().any(|a| a == name),
            "boot::COMMANDS classifies {name:?} and main.rs has no arm for it"
        );
    }
}

/// The two payload commands announce on stderr; everyone else on stdout.
#[test]
fn only_the_json_emitters_are_payload_commands() {
    let payload: Vec<&str> = COMMANDS
        .iter()
        .filter(|(_, out, _)| *out == Stdout::Payload)
        .map(|(n, _, _)| *n)
        .collect();
    assert_eq!(payload, vec!["emit-health-json", "emit-signer-json"]);
}

/// An unknown command is the usage path: not announced, not refused here.
#[test]
fn an_unknown_command_owes_no_prologue() {
    assert_eq!(class_of("bogus"), None);
    assert_eq!(class_of("help"), None);
    prologue_with("bogus", || {
        anyhow::bail!("REFUSING: this must not be called")
    })
    .expect("the usage path is not gated by the roster");
}

/// A drifted roster refuses every checked command before it runs …
#[test]
fn a_drifted_roster_refuses_a_checked_command() {
    let err = prologue_with("chain-info", || {
        anyhow::bail!("REFUSING: ConfidentialAssets.X is not in the vendored metadata")
    })
    .expect_err("drift must refuse");
    assert!(format!("{err}").starts_with("REFUSING:"));
}

/// … and NOT the one command that repairs the drift.
#[test]
fn vendor_metadata_is_exempt_from_the_roster_refusal() {
    assert!(matches!(
        class_of("vendor-metadata"),
        Some((Stdout::Human, RosterGate::Exempt(_)))
    ));
    prologue_with("vendor-metadata", || {
        anyhow::bail!("REFUSING: ConfidentialAssets.X is not in the vendored metadata")
    })
    .expect("the fix for a drifted roster must be able to run");
    let exempt: Vec<&str> = COMMANDS
        .iter()
        .filter(|(_, _, g)| matches!(g, RosterGate::Exempt(_)))
        .map(|(n, _, _)| *n)
        .collect();
    assert_eq!(exempt, vec!["vendor-metadata"], "exactly one exemption");
}

/// The real check, through the real prologue, for a real command.
#[test]
fn the_prologue_passes_on_the_committed_artifact() {
    prologue_with("interpret-once", roster_check).expect("the committed roster is in the metadata");
}

// ───────────── THE BINARY ITSELF, OFFLINE ─────────────
//
// Cargo builds the bin for integration tests and names it in
// `CARGO_BIN_EXE_chain-gateway`, so the prologue is proven where it lives: in
// the process, before dispatch, on the channel the class names. Nothing here
// dials anything that answers — the node is `ws://127.0.0.1:1`, the database
// URL is a placeholder no command below connects to, and the cwd is the temp
// dir so no `.env` on this machine is read (rule: the test supplies nothing the
// binary would otherwise find).

fn gateway(args: &[&str]) -> std::process::Output {
    std::process::Command::new(env!("CARGO_BIN_EXE_chain-gateway"))
        .args(args)
        .current_dir(std::env::temp_dir())
        .env_clear()
        .env("CHAIN_NETWORK", "polymesh-local")
        .env("CHAIN_NODE_WS", "ws://127.0.0.1:1")
        .env("CHAIN_ALLOW_SINGLE_MASTER_SEED", "true")
        .env("CHAIN_DATABASE_URL", "postgres://unused-by-this-test")
        .env("CHAIN_MASTER_SEED", "11".repeat(32))
        .output()
        .expect("the gateway binary runs")
}

fn first_line(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes)
        .lines()
        .next()
        .unwrap_or_default()
        .to_string()
}

/// A HUMAN command: the roster line is stdout's FIRST line, and the command
/// then runs (config-check is the one command that needs nothing but env).
#[test]
fn the_binary_announces_the_roster_first_on_stdout_for_a_human_command() {
    let out = gateway(&["config-check"]);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "config-check must accept the test env: stdout={stdout} stderr={}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(
        first_line(&out.stdout).starts_with("roster       : "),
        "the roster is the first line, before the command's own: {stdout}"
    );
    assert!(
        stdout.contains("configuration accepted"),
        "and the command still ran: {stdout}"
    );
    assert!(
        !String::from_utf8_lossy(&out.stderr).contains("roster"),
        "a human command's prologue is not on stderr"
    );
}

/// A PAYLOAD command: stdout stays EMPTY for the consumer's `JSON.parse`, and
/// the roster line is stderr's first line. The dial then fails (dead node), so
/// this also proves the prologue runs BEFORE the command touches anything.
#[test]
fn the_binary_announces_on_stderr_for_a_payload_command() {
    let out = gateway(&["emit-signer-json"]);
    assert!(!out.status.success(), "the dead node must fail the command");
    assert!(
        out.stdout.is_empty(),
        "nothing on the payload channel: {}",
        String::from_utf8_lossy(&out.stdout)
    );
    assert!(
        first_line(&out.stderr).starts_with("roster       : "),
        "the roster is stderr's first line: {}",
        String::from_utf8_lossy(&out.stderr)
    );
}

/// The usage path: no roster line anywhere, exit 2, the usage text.
#[test]
fn the_binary_prints_usage_and_no_roster_for_an_unknown_command() {
    let out = gateway(&["bogus"]);
    assert_eq!(out.status.code(), Some(2));
    assert!(out.stdout.is_empty());
    let err = String::from_utf8_lossy(&out.stderr);
    assert!(err.contains("unknown command"), "{err}");
    assert!(!err.contains("roster"), "{err}");
}
