//! THE BOOT PROLOGUE — the command table and the refusal (Checkpoint C commit 16).
use fiamora_chain_gateway::boot::{
    class_of, profile_line, prologue_with, Class, Decrypts, NodeGate, RosterGate, Stdout, COMMANDS,
};
use fiamora_chain_gateway::watcher::roster_check;

/// A runtime read that agrees with the vendored artifact.
fn matching_runtime(_: &str) -> anyhow::Result<(u32, String)> {
    let v = fiamora_chain_gateway::metadata::VendoredMetadata::load().expect("the record");
    Ok((v.spec_version, v.spec_name))
}

/// A recorder that writes nothing — for the tests that are not about the pair.
fn no_record(
    _: &fiamora_chain_gateway::config::Config,
    _: u32,
    _: u32,
    _: &str,
) -> anyhow::Result<()> {
    Ok(())
}

/// An announce sink that drops every line — for the tests that are not about the lines.
fn discard(_: Stdout, _: &str) {}

/// The environment every `Dials` command needs before it can name its node.
fn with_config_env<T>(f: impl FnOnce() -> T) -> T {
    // Tests in this file run in one process; the variables are the same values
    // every time, so concurrent setters cannot disagree.
    std::env::set_var("CHAIN_NETWORK", "polymesh-local");
    std::env::set_var("CHAIN_NODE_WS", "ws://127.0.0.1:1");
    std::env::set_var("CHAIN_ALLOW_SINGLE_MASTER_SEED", "true");
    std::env::set_var("CHAIN_DATABASE_URL", "postgres://unused-by-this-test");
    f()
}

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
    let table: Vec<&str> = COMMANDS.iter().map(|(n, _)| *n).collect();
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
        .filter(|(_, c)| c.stdout == Stdout::Payload)
        .map(|(n, _)| *n)
        .collect();
    assert_eq!(payload, vec!["emit-health-json", "emit-signer-json"]);
}

/// The commands that dial nothing are exactly the seven whose bodies never
/// construct an `Api` — read from the tree when this was written; an eighth
/// offline command is added here deliberately or not at all. The sixth,
/// `bench-decrypt`, was (PR 10: a leg encrypted and decrypted in-process);
/// the seventh, `holdings-read`, is PR 11's (item 1(b): a sum over the
/// projection, no node); the eighth, `key-of`, PR 11's too (item 6: a
/// label's two public keys, no node, no secret).
#[test]
fn the_offline_commands_are_the_eight_that_dial_nothing() {
    let offline: Vec<&str> = COMMANDS
        .iter()
        .filter(|(_, c)| c.node == NodeGate::Offline)
        .map(|(n, _)| *n)
        .collect();
    assert_eq!(
        offline,
        vec![
            "config-check",
            "interpret-once",
            "bench-decrypt",
            "requeue-due",
            "holdings-read",
            "stranger-keys",
            "key-of",
            "export-observer",
        ]
    );
}

/// PR 10, item 11 — THE COMMANDS THAT CAN DECRYPT are exactly the eight whose
/// bodies reach a leg or balance decryption: the drain and the watcher (the
/// runners' proof state opens legs through `try_open_leg`; the classifier's
/// tier 2 trial-decrypts), the interpreter (`ingest_external` opens the
/// created settlement's legs), the two harness commands that build a sender's
/// proof or read a sender's state, the bench, and `vantage-read` (item 1: a
/// leg opened from three keys we hold — the eighth, added deliberately, named
/// in the G0 ruling). `mint-audit` confirms a candidate against the
/// chain's leaf and decrypts nothing; `mediator-reject` builds its
/// affirmation without opening the leg. Read from the tree when this was
/// written; a ninth is added here deliberately or not at all.
#[test]
fn the_decrypting_commands_are_the_ten_that_reach_a_decrypt() {
    let decrypting: Vec<&str> = COMMANDS
        .iter()
        .filter(|(_, c)| c.decrypts == Decrypts::Yes)
        .map(|(n, _)| *n)
        .collect();
    assert_eq!(
        decrypting,
        vec![
            "serve",
            "watch-once",
            "harvest-range",
            "interpret-once",
            "bench-decrypt",
            "drain-once",
            "sender-affirm",
            "sender-withdraw",
            "sender-state",
            "vantage-read",
        ]
    );
}

/// THE BABY-STEPS TABLE IS BUILT ONCE PER PROCESS, ON ITS OWN LINE, after the
/// roster and only for a command that can decrypt (F-10-G0-1: the first
/// decryption of a process paid 23–43 s for `BabyStepsTable::new`, and the
/// external cycle wore it as its own cost). A command that cannot decrypt
/// never builds it: the warm-up closure is not called at all.
#[test]
fn a_decrypting_command_announces_the_baby_steps_table_after_the_roster() {
    let mut lines: Vec<String> = Vec::new();
    prologue_with(
        "interpret-once",
        roster_check,
        matching_runtime,
        no_record,
        &mut |_, line: &str| lines.push(line.to_string()),
        || Some(1234),
    )
    .expect("the prologue passes");
    let roster = lines
        .iter()
        .position(|l| l.starts_with("roster       :"))
        .expect("the roster line");
    let warm = lines
        .iter()
        .position(|l| l == "baby-steps table: 1234 ms")
        .expect("the warm-up line, with its own figure");
    assert!(warm > roster, "after the roster: {lines:?}");

    let mut lines: Vec<String> = Vec::new();
    prologue_with(
        "config-check",
        roster_check,
        matching_runtime,
        no_record,
        &mut |_, line: &str| lines.push(line.to_string()),
        || panic!("a command that cannot decrypt must not build the table"),
    )
    .expect("the prologue passes");
    assert!(
        !lines.iter().any(|l| l.starts_with("baby-steps table")),
        "{lines:?}"
    );
}

/// PR 10, item 11 — THE BUILD PROFILE ON THE RUNTIME LINE. G0 measured the
/// decrypt curve ~10× slower under debug (7 ms flat, the self-stop at 10^12)
/// than under release (0.7 ms, 2^45), and the baby-steps table's build with
/// it (1.2 s against 26 s); a figure pasted without its profile is half a
/// figure. Those figures are historical since gate chore 1: the dependencies
/// are built optimised in every profile, so the debug word gains its two —
/// `debug · dependencies optimised`. The word is the gateway crate's own
/// (`cfg!(debug_assertions)`), and every runtime line ends with it —
/// dialling, offline and exempt alike — so no other line moves.
#[test]
fn the_runtime_line_ends_with_the_build_profile() {
    assert_eq!(
        profile_line(true),
        "profile : debug · dependencies optimised"
    );
    assert_eq!(profile_line(false), "profile : release");
    let here = profile_line(cfg!(debug_assertions));
    for command in ["chain-info", "config-check", "vendor-metadata"] {
        let mut lines: Vec<String> = Vec::new();
        prologue_with(
            command,
            roster_check,
            matching_runtime,
            no_record,
            &mut |_, line: &str| lines.push(line.to_string()),
            || None,
        )
        .expect("the prologue passes");
        assert!(
            lines[0].starts_with("runtime      :"),
            "{command}: {lines:?}"
        );
        assert!(
            lines[0].ends_with(&format!(" · {here}")),
            "{command}: the runtime line carries the profile: {}",
            lines[0]
        );
        assert!(
            !lines.iter().skip(1).any(|l| l.contains("profile :")),
            "{command}: nowhere else: {lines:?}"
        );
    }
}

/// PR 11, item 10 — THE NAME SAYS WHAT IT MEASURES. `decrypt-balance` never
/// decrypted anything: it rebuilds the post-mint account state from the keys
/// and finds that leaf in the chain's tree — a mint audit. Renamed; the old
/// arm is gone, not aliased. Its class is unchanged: it dials, and decrypts
/// nothing, so it sits in neither by-name census above — this is its line.
#[test]
fn mint_audit_is_a_command_and_decrypt_balance_is_not() {
    assert_eq!(
        class_of("mint-audit"),
        Some(Class {
            stdout: Stdout::Human,
            roster: RosterGate::Checked,
            node: NodeGate::Dials,
            decrypts: Decrypts::No,
        })
    );
    assert_eq!(
        class_of("decrypt-balance"),
        None,
        "the old name is gone, not aliased"
    );
}

/// An unknown command is the usage path: not announced, not refused here.
#[test]
fn an_unknown_command_owes_no_prologue() {
    assert_eq!(class_of("bogus"), None);
    assert_eq!(class_of("help"), None);
    prologue_with(
        "bogus",
        || anyhow::bail!("REFUSING: this must not be called"),
        |_| anyhow::bail!("REFUSING: nor this"),
        no_record,
        &mut discard,
        || None,
    )
    .expect("the usage path is gated by nothing");
}

/// A drifted roster refuses every checked command before it runs …
#[test]
fn a_drifted_roster_refuses_a_checked_command() {
    let err = with_config_env(|| {
        prologue_with(
            "chain-info",
            || anyhow::bail!("REFUSING: ConfidentialAssets.X is not in the vendored metadata"),
            matching_runtime,
            no_record,
            &mut discard,
            || None,
        )
    })
    .expect_err("drift must refuse");
    assert!(format!("{err}").starts_with("REFUSING:"));
}

/// P29 — a runtime the artifact was not taken from refuses, before the roster
/// is even consulted (the first line is the runtime's).
#[test]
fn a_spec_mismatch_refuses_a_dialling_command_first() {
    let err = with_config_env(|| {
        prologue_with(
            "drain-once",
            || panic!("the roster must not be consulted after the runtime refused"),
            |_| Ok((1, "polymesh_testnet".to_string())),
            no_record,
            &mut discard,
            || None,
        )
    })
    .expect_err("a mismatch must refuse");
    let text = format!("{err}");
    assert!(
        text.starts_with("REFUSING: node runtime 1 (polymesh_testnet), vendored metadata "),
        "{text}"
    );
    assert!(text.contains("— regenerate with vendor-metadata"), "{text}");
}

/// P29's boundary — an UNREADABLE runtime is a line, not a refusal (ruling 45):
/// the node-outage drill drains against a dead socket and expects the JOB to
/// say "could not ask", which it cannot if the prologue stops the drain.
#[test]
fn an_unreadable_runtime_does_not_refuse() {
    with_config_env(|| {
        prologue_with(
            "drain-once",
            roster_check,
            |node| anyhow::bail!("could not connect to {node}"),
            no_record,
            &mut discard,
            || None,
        )
    })
    .expect("an unreadable node is the command's to judge");
}

/// The vendored spec is what an offline command reports; it never dials.
#[test]
fn an_offline_command_reports_the_vendored_spec() {
    prologue_with(
        "interpret-once",
        roster_check,
        |_| panic!("an offline command must not dial"),
        no_record,
        &mut discard,
        || None,
    )
    .expect("offline needs no node");
}

/// PR 11, item 7 — THE WALL-CLOCK STAMP: `at           : <RFC 3339, UTC,
/// seconds>` is the SECOND line of every prologue — a dialling command's, an
/// offline one's, an exempt one's — one instrument, one shape (R7), on the
/// runtime line's heels and before anything else the prologue says. Its
/// value is UTC (`Z`) and within a second of now. Runbook v6 reads every
/// prologue's second line as the clock of the act.
#[test]
fn every_prologue_stamps_the_wall_clock_second() {
    // The shape, by hand (no regex crate in the gate): the 13-column label,
    // then exactly `YYYY-MM-DDTHH:MM:SSZ` — 20 characters, seconds, UTC.
    let shaped = |line: &str| -> bool {
        let Some(value) = line.strip_prefix("at           : ") else {
            return false;
        };
        value.len() == 20
            && value.ends_with('Z')
            && value.as_bytes()[10] == b'T'
            && value.chars().filter(|c| c.is_ascii_digit()).count() == 14
    };
    type Runtime = fn(&str) -> anyhow::Result<(u32, String)>;
    let cases: [(&str, Runtime); 3] = [
        ("chain-info", matching_runtime),
        ("interpret-once", |_| panic!("offline must not dial")),
        ("vendor-metadata", |_| panic!("exempt must not dial")),
    ];
    for (command, runtime) in cases {
        let mut lines = Vec::new();
        let before = chrono::Utc::now();
        with_config_env(|| {
            prologue_with(
                command,
                roster_check,
                runtime,
                no_record,
                &mut |_, line: &str| lines.push(line.to_string()),
                || None,
            )
        })
        .unwrap_or_else(|e| panic!("{command}: {e:#}"));
        let after = chrono::Utc::now();
        assert!(
            lines[0].starts_with("runtime      : "),
            "{command}: the runtime line first: {lines:?}"
        );
        assert!(
            shaped(&lines[1]),
            "{command}: the stamp is the second line, in the one shape: {lines:?}"
        );
        let stamped =
            chrono::DateTime::parse_from_rfc3339(lines[1].trim_start_matches("at           : "))
                .expect("the stamp parses as RFC 3339")
                .with_timezone(&chrono::Utc);
        assert!(
            stamped >= before - chrono::Duration::seconds(1)
                && stamped <= after + chrono::Duration::seconds(1),
            "{command}: the stamp is now, to the second: {stamped} not in {before}..{after}"
        );
    }
}

/// … and NOT the one command that repairs the drift.
#[test]
fn vendor_metadata_is_exempt_from_the_roster_refusal() {
    let class = class_of("vendor-metadata").expect("dispatched");
    assert_eq!(class.stdout, Stdout::Human);
    assert!(matches!(class.roster, RosterGate::Exempt(_)));
    assert!(matches!(class.node, NodeGate::Exempt(_)));
    prologue_with(
        "vendor-metadata",
        || anyhow::bail!("REFUSING: ConfidentialAssets.X is not in the vendored metadata"),
        |_| Ok((1, "a chain that moved".to_string())),
        no_record,
        &mut discard,
        || None,
    )
    .expect("the fix for a drifted roster and a stale artifact must be able to run");
    let exempt: Vec<&str> = COMMANDS
        .iter()
        .filter(|(_, c)| {
            matches!(c.roster, RosterGate::Exempt(_)) || matches!(c.node, NodeGate::Exempt(_))
        })
        .map(|(n, _)| *n)
        .collect();
    assert_eq!(exempt, vec!["vendor-metadata"], "exactly one exemption");
}

/// The real check, through the real prologue, for a real command.
#[test]
fn the_prologue_passes_on_the_committed_artifact() {
    with_config_env(|| {
        prologue_with(
            "chain-info",
            roster_check,
            matching_runtime,
            no_record,
            &mut discard,
            || None,
        )
    })
    .expect("the committed roster is in the metadata and the runtime agrees");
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
    gateway_with(args, &[])
}

/// The binary with extra environment — the override's line needs one variable
/// the ordinary spawn does not set.
fn gateway_with(args: &[&str], extra: &[(&str, &str)]) -> std::process::Output {
    std::process::Command::new(env!("CARGO_BIN_EXE_chain-gateway"))
        .args(args)
        .current_dir(std::env::temp_dir())
        .env_clear()
        .envs(extra.iter().copied())
        .env("CHAIN_NETWORK", "polymesh-local")
        .env("CHAIN_NODE_WS", "ws://127.0.0.1:1")
        .env("CHAIN_ALLOW_SINGLE_MASTER_SEED", "true")
        .env("CHAIN_DATABASE_URL", "postgres://unused-by-this-test")
        .env("CHAIN_MASTER_SEED", "11".repeat(32))
        .output()
        .expect("the gateway binary runs")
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
    let lines: Vec<&str> = stdout.lines().collect();
    assert!(
        lines[0].starts_with("runtime      : vendored ") && lines[0].contains("(no node dialled)"),
        "the runtime is the FIRST line, and config-check dials nothing: {stdout}"
    );
    assert!(
        lines[1].starts_with("at           : ") && lines[1].ends_with('Z'),
        "the stamp is the second (item 7): {stdout}"
    );
    assert!(
        lines[2].starts_with("roster       : "),
        "the roster is the third, before the command's own: {stdout}"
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

/// PR 11, item 6 — `key-of` PRINTS TWO PUBLIC HALVES AND NEVER THE SEED (C8):
/// the account and encryption keys derived for the label from the seed the
/// spawn sets, rendered as the tables hold them; neither the master's hex nor
/// THE LABEL'S DERIVED SEED appears on either channel — the G3 review found
/// the first draft swept for the master alone, and the most plausible leak
/// from a command whose whole job is deriving a label's key is the derived
/// seed (`export_seed_hex`'s bytes, which `export-observer` refuses to put on
/// stdout). A label outside the three namespaces is refused in words.
#[test]
fn key_of_prints_the_two_public_keys_and_never_the_seed() {
    use fiamora_chain_gateway::keys::{DerivationLabel, EnvMasterSeed, MasterKeySource as _};
    let label = "issuer/c1f4c190-1db3-43db-9204-b534f9bb2f9a";
    let out = gateway(&["key-of", label]);
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "{stdout}\n{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let master = EnvMasterSeed::new("11".repeat(32));
    let parsed = DerivationLabel::issuer("c1f4c190-1db3-43db-9204-b534f9bb2f9a");
    let expected = master
        .confidential(&parsed)
        .expect("derives")
        .public_key_bytes()
        .expect("the public halves");
    let derived_seed = master.export_seed_hex(&parsed).expect("the label's seed");
    assert_ne!(
        derived_seed.as_str(),
        "11".repeat(32),
        "the derived seed is its own bytes, so the sweep below is a second sweep"
    );
    assert!(
        stdout.contains(&format!("label      : {label}")),
        "{stdout}"
    );
    assert!(
        stdout.contains(&format!("account    : 0x{}", hex::encode(&expected.0))),
        "{stdout}"
    );
    assert!(
        stdout.contains(&format!("encryption : 0x{}", hex::encode(&expected.1))),
        "{stdout}"
    );
    let stderr = String::from_utf8_lossy(&out.stderr);
    for (what, secret) in [
        ("the master seed", "11".repeat(32)),
        ("the label's derived seed", derived_seed.to_string()),
    ] {
        let lower = secret.to_ascii_lowercase();
        let upper = secret.to_ascii_uppercase();
        assert!(
            !stdout.contains(&lower)
                && !stdout.contains(&upper)
                && !stderr.contains(&lower)
                && !stderr.contains(&upper),
            "{what} leaked"
        );
    }
    assert!(
        stdout
            .lines()
            .nth(1)
            .unwrap_or("")
            .starts_with("at           : "),
        "the stamp: {stdout}"
    );

    let refused = gateway(&["key-of", "state/prover-cache-v1"]);
    assert!(!refused.status.success());
    assert!(String::from_utf8_lossy(&refused.stderr).contains("is not an account label"));
}

/// PR 11, item 11 — THE OVERRIDE IS NAMED IN THE PROLOGUE when set: a dialling
/// command with `CHAIN_FAIL_LOOKUP=encryption_key_account` announces it right
/// after the runtime line, before the roster (the dead node makes the runtime
/// line "unreadable", which is not a refusal, so the prologue runs on); unset,
/// no such line. The body then fails at the dead node.
#[test]
fn a_set_fail_lookup_override_is_named_after_the_runtime_line() {
    let out = gateway_with(
        &["chain-info"],
        &[("CHAIN_FAIL_LOOKUP", "encryption_key_account")],
    );
    let stdout = String::from_utf8_lossy(&out.stdout);
    let lines: Vec<&str> = stdout.lines().collect();
    assert!(lines[0].starts_with("runtime      : "), "{stdout}");
    assert!(
        lines[1].starts_with("at           : "),
        "the stamp second: {stdout}"
    );
    assert_eq!(
        lines[2],
        "override     : lookup encryption_key_account fails — CHAIN_FAIL_LOOKUP, a hand-drive aid (P1a)",
        "{stdout}"
    );
    assert!(lines[3].starts_with("roster       : "), "{stdout}");

    let plain = gateway(&["chain-info"]);
    assert!(
        !String::from_utf8_lossy(&plain.stdout).contains("override"),
        "unset, no line"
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
    let err = String::from_utf8_lossy(&out.stderr);
    let lines: Vec<&str> = err.lines().collect();
    assert!(
        lines[0].starts_with("runtime      : unreadable — "),
        "the runtime line is stderr's first, and a dead node is UNREADABLE, not a refusal: {err}"
    );
    assert!(
        lines[1].starts_with("at           : "),
        "the stamp second, on stderr too (item 7): {err}"
    );
    assert!(
        lines[2].starts_with("roster       : "),
        "then the roster: {err}"
    );
    assert!(
        !err.contains("REFUSING: node runtime"),
        "an unreadable node must not be reported as a mismatch: {err}"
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
    assert!(!err.contains("runtime      :"), "{err}");
}

// ── PR 9b, the architect's §3: the pair is recorded at boot ─────────────────

/// THE WRITE PRECEDES THE COMPARISON. A dialling command that meets a
/// mismatched node records the pair it is about to refuse on — the node's
/// spec, the vendored spec, its own name — and then refuses exactly as before.
/// Under a hand drive that write is the only way the boundary reaches the panel.
#[test]
fn a_dialling_command_records_the_pair_before_the_mismatch_refuses() {
    let vendored = fiamora_chain_gateway::metadata::VendoredMetadata::load().expect("the record");
    let recorded = std::cell::RefCell::new(None);
    let err = with_config_env(|| {
        prologue_with(
            "watch-once",
            roster_check,
            |_| Ok((vendored.spec_version + 10, vendored.spec_name.clone())),
            |_, node, ours, by| {
                *recorded.borrow_mut() = Some((node, ours, by.to_string()));
                Ok(())
            },
            &mut discard,
            || None,
        )
    })
    .expect_err("a spec mismatch still refuses");
    assert!(
        format!("{err}").starts_with("REFUSING: node runtime"),
        "{err}"
    );
    assert_eq!(
        recorded.into_inner(),
        Some((
            vendored.spec_version + 10,
            vendored.spec_version,
            "watch-once".to_string()
        )),
        "the pair was written — node spec, vendored spec, the command — before the refusal"
    );
}

/// An unreadable node records nothing: there is no node spec to pair, and the
/// prologue's line says so (the `unreadable` arm is unchanged).
#[test]
fn an_unreadable_node_records_no_pair() {
    let called = std::cell::Cell::new(false);
    with_config_env(|| {
        prologue_with(
            "drain-once",
            roster_check,
            |node| Err(anyhow::anyhow!("no response from {node} within 20s")),
            |_, _, _, _| {
                called.set(true);
                Ok(())
            },
            &mut discard,
            || None,
        )
    })
    .expect("an unreadable node is a line, not a verdict");
    assert!(!called.get(), "nothing to pair, nothing written");
}

/// A failed write is a line, never a refusal: the command still runs, and the
/// runtime line is still the first thing it prints.
#[test]
fn a_failed_pair_write_does_not_refuse() {
    with_config_env(|| {
        prologue_with(
            "chain-info",
            roster_check,
            matching_runtime,
            |_, _, _, _| Err(anyhow::anyhow!("connection refused")),
            &mut discard,
            || None,
        )
    })
    .expect("the pair's write is best-effort");
}

/// F-E1-3 — THE WARNING COMES AFTER THE RUNTIME LINE. A failed pair write is a
/// line, but the command's first line stays P29's — the two-line opening the
/// runbook reads and STOPs on when it is anything else. Captured through the
/// announce sink, in order. The mutation: the warning announced first — red.
#[test]
fn a_failed_pair_write_is_announced_after_the_runtime_line() {
    let mut lines: Vec<String> = Vec::new();
    with_config_env(|| {
        prologue_with(
            "chain-info",
            roster_check,
            matching_runtime,
            |_, _, _, _| Err(anyhow::anyhow!("connection refused")),
            &mut |_, line: &str| lines.push(line.to_string()),
            || None,
        )
    })
    .expect("the pair's write is best-effort");
    assert!(
        lines[0].starts_with("runtime      : "),
        "first line: {:?}",
        lines
    );
    assert!(
        lines[1].starts_with("at           : "),
        "the stamp second: {lines:?}"
    );
    assert_eq!(
        lines[2], "version pair : not recorded — connection refused",
        "the warning is third, after the stamp (item 7): {:?}",
        lines
    );
    assert!(
        lines[3].starts_with("roster       : "),
        "then the roster: {:?}",
        lines
    );
}

/// F-E1-3 — and when the command refuses, the warning is announced before the
/// refusal is returned, so it is not lost with the line that never prints.
#[test]
fn a_failed_pair_write_is_not_lost_when_the_command_refuses() {
    let vendored = fiamora_chain_gateway::metadata::VendoredMetadata::load().expect("the record");
    let mut lines: Vec<String> = Vec::new();
    let err = with_config_env(|| {
        prologue_with(
            "watch-once",
            roster_check,
            |_| Ok((vendored.spec_version + 10, vendored.spec_name.clone())),
            |_, _, _, _| Err(anyhow::anyhow!("connection refused")),
            &mut |_, line: &str| lines.push(line.to_string()),
            || None,
        )
    })
    .expect_err("a spec mismatch still refuses");
    assert!(
        format!("{err}").starts_with("REFUSING: node runtime"),
        "{err}"
    );
    assert_eq!(
        lines,
        vec!["version pair : not recorded — connection refused".to_string()]
    );
}
