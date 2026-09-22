//! `chain-gateway` — the Custody & Chain Gateway's command line.
//!
//! PR 3 ships one command, `chain-info`, and it is the founder checkpoint: it
//! reports the version pair (C59/C60), builds the replica, and states whether
//! its root matches the one the chain published (C44) with both root ages
//! against their windows (C31).
//!
//! IT SIGNS NOTHING. There is no submitter in this binary and no code path that
//! could produce one — submission is PR 4.
use anyhow::Result;

fn main() -> Result<()> {
    // ONE GATE, AT THE PROCESS ENTRY — before any command, before tokio, before
    // anything can run two DART operations at once. See `warm_dart_parameters`
    // for the rayon deadlock this prevents and how it was measured. Here rather
    // than in each of the eight `#[tokio::main]` command bodies, because a fix
    // applied in eight places is rule 9's fourth copy waiting to be missed.
    fiamora_chain_gateway::warm_dart_parameters();

    let command = std::env::args().nth(1).unwrap_or_else(|| "help".into());

    // THE PROLOGUE — the roster asserted against the vendored metadata (P27),
    // before any command runs. A refusal here is anyhow's `Error: REFUSING: …`
    // and exit 1; the usage path (an unknown command) is not announced and
    // prints its own text below. See `boot` for why the channel varies.
    fiamora_chain_gateway::boot::prologue(&command)?;

    match command.as_str() {
        "chain-info" => chain_info(),
        // THE Q6 RE-MEASURE (PR 10, item 2). Offline: a leg encrypted and
        // decrypted in-process, three vantages, the curve printed whole.
        "bench-decrypt" => fiamora_chain_gateway::bench::run(),
        "config-check" => config_check(),
        "emit-health-json" => fiamora_chain_gateway::chain::emit_health_json(),
        "vendor-metadata" => fiamora_chain_gateway::chain::vendor_metadata(),
        "serve" => fiamora_chain_gateway::chain::serve(),
        "identity" => fiamora_chain_gateway::chain::identity_info(),
        "onboard" => fiamora_chain_gateway::chain::onboard_identity(),
        // THE WALKTHROUGH'S THREE (PR 6). All three dial a node or a database and
        // none of them belongs in the gate — `pnpm chain` stays network-free (C54).
        "emit-signer-json" => fiamora_chain_gateway::chain::emit_signer_json(),
        // THE WATCHER, ONE CYCLE — ruling 24. The founder's checkpoint for this
        // PR: run it, and it reports the block range it consumed and what it
        // recognised. Dials a node, so it keeps the walkthrough's company and
        // stays out of the gate (C54).
        "watch-once" => fiamora_chain_gateway::chain::watch_once(),
        // 22g.4 — what `serve` does every tick, by hand: a failed job whose
        // backoff has elapsed goes back to the queue.
        "requeue-due" => fiamora_chain_gateway::chain::requeue_due_once(),
        "holdings-read" => fiamora_chain_gateway::chain::holdings_read(),
        "interpret-once" => {
            // EXIT 3 WHEN CAUGHT UP (P32, F-C2): the hand loop stops by itself.
            // `--until-caught-up` loops the passes in this one process (PR 11,
            // item 1(c)) and exits 3 at the end the same way.
            let outcome = match std::env::args().nth(2).as_deref() {
                Some("--until-caught-up") => {
                    fiamora_chain_gateway::chain::interpret_until_caught_up()?
                }
                Some(other) => anyhow::bail!(
                    "interpret-once takes no argument but --until-caught-up (got {other})"
                ),
                None => fiamora_chain_gateway::chain::interpret_once()?,
            };
            exit_unless_zero(fiamora_chain_gateway::chain::exit_code_for_pass(outcome))
        }
        // F-S6-1 (PR 10, 3(b)). The sweep reads every evidence row against the
        // finalized chain and writes nothing; the correction writes ONE new row
        // by id, on the architect's ruling — never a rewrite.
        "evidence-sweep" => fiamora_chain_gateway::evidence::evidence_sweep(),
        "evidence-correct" => {
            let id = std::env::args().nth(2).unwrap_or_default();
            if id.is_empty() {
                eprintln!("usage: chain-gateway evidence-correct <chain_evidence row uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::evidence::evidence_correct(&id)
        }
        "drain-once" => {
            // An OPTIONAL job id (#121). Absent, the drain takes the next job as a
            // worker does; present, it drains exactly that one — which is what a
            // script that just enqueued its own work needs.
            let only = match std::env::args().nth(2) {
                Some(a) => match a.parse() {
                    Ok(id) => Some(id),
                    Err(_) => {
                        eprintln!("usage: chain-gateway drain-once [job-uuid]");
                        std::process::exit(2);
                    }
                },
                None => None,
            };
            let outcome = fiamora_chain_gateway::chain::drain_once(only)?;
            exit_unless_zero(fiamora_chain_gateway::chain::exit_code_for_drain(outcome))
        }
        "mint-audit" => {
            let asset = std::env::args().nth(2).unwrap_or_default();
            if asset.is_empty() {
                eprintln!("usage: chain-gateway mint-audit <domain-asset-uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::mint_audit(&asset)
        }
        // H1 STEP 1 — BEHIND THE `harness` FEATURE (ruling 32a decision 2).
        // Built without it, this arm does not exist and neither does the
        // unrecorded-submission path it leads to.
        #[cfg(feature = "harness")]
        "stranger-raise" => {
            let tag = std::env::args().nth(2).unwrap_or_default();
            let asset = std::env::args().nth(3).unwrap_or_default();
            let tokens = std::env::args().nth(4).unwrap_or_default();
            if tag.is_empty() || asset.is_empty() || tokens.is_empty() {
                eprintln!("usage: chain-gateway stranger-raise <tag> <on-chain-asset-id> <tokens>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::stranger_raise(&tag, &asset, &tokens)
        }
        #[cfg(feature = "harness")]
        "stranger-onboard" => {
            let tag = std::env::args().nth(2).unwrap_or_default();
            if tag.is_empty() {
                eprintln!("usage: chain-gateway stranger-onboard <tag>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::stranger_onboard(&tag)
        }
        #[cfg(feature = "harness")]
        "stranger-status" => {
            let tag = std::env::args().nth(2).unwrap_or_default();
            if tag.is_empty() {
                eprintln!("usage: chain-gateway stranger-status <tag>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::stranger_status(&tag)
        }
        #[cfg(feature = "harness")]
        "stranger-register" => {
            let tag = std::env::args().nth(2).unwrap_or_default();
            let asset = std::env::args().nth(3).unwrap_or_default();
            if tag.is_empty() || asset.is_empty() {
                eprintln!("usage: chain-gateway stranger-register <tag> <on-chain-asset-id>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::stranger_register(&tag, &asset)
        }
        // P26 — measures the PALLET's refusal of a reject after execution. Our
        // own guard refuses first unless `--force` says the operator knows.
        #[cfg(feature = "harness")]
        "mediator-reject" => {
            let settlement = std::env::args().nth(2).unwrap_or_default();
            let force = std::env::args().nth(3).as_deref() == Some("--force");
            if settlement.is_empty() {
                eprintln!("usage: chain-gateway mediator-reject <settlement-uuid> [--force]");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::mediator_reject(&settlement, force)
        }
        #[cfg(feature = "harness")]
        "stranger-keys" => {
            let tag = std::env::args().nth(2).unwrap_or_default();
            if tag.is_empty() {
                eprintln!("usage: chain-gateway stranger-keys <tag>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::stranger_keys(&tag)
        }
        "harvest-range" => {
            let from = std::env::args().nth(2).unwrap_or_default();
            let to = std::env::args().nth(3).unwrap_or_default();
            if from.is_empty() || to.is_empty() {
                eprintln!("usage: chain-gateway harvest-range <from> <to>   (finalized blocks, below the cursor)");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::harvest_range(&from, &to)
        }
        "sender-withdraw" => {
            let settlement = std::env::args().nth(2).unwrap_or_default();
            if settlement.is_empty() {
                eprintln!("usage: chain-gateway sender-withdraw <settlement-uuid>   (a Pending settlement whose sender is ours and affirmed)");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::sender_withdraw(&settlement)
        }
        "key-of" => {
            let label = std::env::args().nth(2).unwrap_or_default();
            if label.is_empty() {
                eprintln!("usage: chain-gateway key-of <label>   (issuer/<uuid> · investor/<uuid> · platform/tier0-mediator-auditor)");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::key_of(&label)
        }
        // H2 — A TEST-HARNESS ACT (ruling 32). Builds and SUBMITS our leg's
        // sender affirmation BY HAND, for the runbook step that runs with
        // `serve` OFF. The drain affirms senders too since PR 9
        // (`run_affirm_job`, `AffirmSide::Sender`); this is its hand twin and
        // builds the same proof.
        "sender-affirm" => {
            let settlement = std::env::args().nth(2).unwrap_or_default();
            if settlement.is_empty() {
                eprintln!("usage: chain-gateway sender-affirm <domain-settlement-uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::sender_affirm(&settlement)
        }
        // C41'S READER — read-only, and the one instrument the refusal arc's
        // three measurements need. Dials a node to check freshness, so it keeps
        // the walkthrough's company and stays out of the gate (C54).
        "sender-state" => {
            let settlement = std::env::args().nth(2).unwrap_or_default();
            if settlement.is_empty() {
                eprintln!("usage: chain-gateway sender-state <settlement-uuid | job-uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::sender_state(&settlement)
        }
        // C53'S READER — read-only, the vantage table's instrument (PR 10, item 1).
        // Dials a node for the finalized head and the storage, so it keeps the
        // walkthrough's company and stays out of the gate (C54).
        "vantage-read" => {
            let settlement = std::env::args().nth(2).unwrap_or_default();
            if settlement.is_empty() {
                eprintln!("usage: chain-gateway vantage-read <settlement-uuid | job-uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::vantage_read(&settlement)
        }
        "export-observer" => {
            let asset = std::env::args().nth(2).unwrap_or_default();
            if asset.is_empty() {
                eprintln!("usage: chain-gateway export-observer <domain-asset-uuid>");
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::export_observer(&asset)
        }
        "tokenize" => {
            let stable_id = std::env::args().nth(2).unwrap_or_default();
            let supply: u64 = std::env::args()
                .nth(3)
                .unwrap_or_default()
                .parse()
                .unwrap_or(0);
            // REQUIRED, NOT DEFAULTED (#111). The issuer account is anchored to
            // the legal entity, so a driver that let the argument be omitted
            // would have to invent an anchor — which is the constant label the
            // tombstone in `burst::BurstContext::open` records.
            let legal_entity_id = std::env::args().nth(4).unwrap_or_default();
            if stable_id.is_empty() || supply == 0 || legal_entity_id.is_empty() {
                eprintln!(
                    "usage: chain-gateway tokenize <stable-uuid> <supply> <legal-entity-uuid>"
                );
                std::process::exit(2);
            }
            fiamora_chain_gateway::chain::tokenize_now(&stable_id, supply, &legal_entity_id)
        }
        other => {
            eprintln!("unknown command {other:?}\n");
            eprintln!(
                "  chain-info     version pair, replica root match, root ages (needs a node)"
            );
            eprintln!("  config-check   validate configuration and exit (offline)");
            eprintln!("  emit-health-json  the seam's SidecarHealth shape, for C55 capture");
            eprintln!("  vendor-metadata   refresh the committed metadata artifact (#95)");
            eprintln!("  serve             drain chain_jobs and run bursts (the worker)");
            eprintln!("  identity          the service's address, balance and DID");
            eprintln!("  emit-signer-json  the signer's address and NONCE, as json (C1 witness)");
            eprintln!("  drain-once [job]  claim and run ONE job (any kind, or the one named)");
            eprintln!("  requeue-due       return failed jobs whose backoff elapsed to the queue");
            eprintln!(
                "  holdings-read     the projection's derived sum per (asset, account) — offline"
            );
            eprintln!("  export-observer <asset>  import-ready keys -> .local (never stdout)");
            eprintln!(
                "  mint-audit <asset>       the issuer's post-mint leaf, found in the chain's tree
  key-of <label>           a label's two public keys, no secret — offline
  harvest-range <from> <to> a bounded harvest of finalized blocks below the cursor, the cursor untouched
  sender-withdraw <settlement> the sender's revert of a Pending settlement, by hand — one nonce"
            );
            eprintln!(
                "  sender-state <settlement|job>  a settlement's sender: balance, counter, leg amount"
            );
            eprintln!(
                "  vantage-read <settlement|job>  a leg from three keys we hold, and a control, at the finalized head"
            );
            eprintln!(
                "  sender-affirm <settlement>  HARNESS: build and submit our leg's affirmation"
            );
            #[cfg(feature = "harness")]
            eprintln!("  stranger-keys <tag>  HARNESS: mint a stranger, print its address only");
            #[cfg(feature = "harness")]
            eprintln!(
                "  stranger-register <tag> <asset>  HARNESS: the stranger registers for the asset"
            );
            #[cfg(feature = "harness")]
            eprintln!(
                "  mediator-reject <settlement> [--force]  HARNESS: measure the pallet's refusal (P26)"
            );
            eprintln!("  onboard           ask testnet onboarding for an identity");
            eprintln!("  tokenize <id> <n> <entity>  run one burst by hand (development driver)");
            std::process::exit(2);
        }
    }
}

/// A non-zero verdict leaves through `process::exit`; zero returns to `main`'s
/// ordinary `Ok(())`.
fn exit_unless_zero(code: i32) -> Result<()> {
    if code != 0 {
        std::process::exit(code);
    }
    Ok(())
}

/// Validates configuration and exits. OFFLINE — no node, no keys derived.
///
/// The cheapest way to see the C4 refusal: point `CHAIN_NETWORK` at mainnet with
/// the single-master flag on and run this. It refuses without touching anything.
fn config_check() -> Result<()> {
    let config = fiamora_chain_gateway::config::Config::from_env()?;
    println!("network      : {}", config.network);
    println!("node         : {}", config.node_ws);
    println!("single master: {}", config.allow_single_master_seed);
    println!(
        "dart rev     : {}",
        fiamora_chain_gateway::version::DART_REV
    );
    println!(
        "metadata     : {}",
        fiamora_chain_gateway::version::METADATA_SOURCE
    );
    println!("\n✓ configuration accepted");
    Ok(())
}

fn chain_info() -> Result<()> {
    fiamora_chain_gateway::chain::chain_info()
}
