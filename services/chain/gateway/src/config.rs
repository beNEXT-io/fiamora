//! CONFIGURATION, AND THE ONE REFUSAL IT OWNS — SPEC-0004 C4.
//!
//! "For the tracer's testnet identities a single master is permitted and
//! **marked testnet-only** in the service's own configuration."
//!
//! This is that marking, and it is **live behaviour rather than a comment**: the
//! service refuses to start when the single-master flag is set and the network
//! is not a testnet. A marking nothing enforces is a note, and notes do not
//! survive the afternoon somebody points a config at mainnet to "just check
//! something".
//!
//! ## Why this particular refusal, and why at startup
//!
//! Mediator and auditor seats are fixed at `create_asset` with **no rotation and
//! no recovery** (ADR-0019). So compromise response is *migration of everything
//! that key ever mediated*, and a production Tier-0 key sharing a root with user
//! account keys makes one breach a migration of everything. There is no undo,
//! which means there is no "separate the roots later" — the separation has to be
//! true before the first non-throwaway asset exists.
//!
//! Refusing at startup rather than at first use is the difference between a
//! service that never runs and a service that runs for a week and then declines
//! one operation. By the time it declined, the assets would exist.
//!
//! ## The network is an enum, and unknown values REFUSE
//!
//! Not a regex, and this is deliberate. The TypeScript custody guard matches
//! `/testnet|dev|local/` against the same variable; copying that regex here
//! would be two hand-maintained lists agreeing with each other forever, which is
//! the mirror shape iron rule 15 forbids.
//!
//! Instead the value is parsed into a closed set, and **anything unrecognised is
//! refused**. That makes this side strictly stricter than the regex by
//! construction rather than by coordination — a new network name is a compile
//! error here, not a silent pass. A typo like `testnett` fails; under a regex it
//! would have matched.

use std::fmt;

use anyhow::{anyhow, bail, Context, Result};

/// Every network this service will speak to, and nothing else.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Network {
    /// Polymesh testnet. Throwaway keys, faucet-funded, treated as burned.
    PolymeshTestnet,
    /// A locally-run development chain.
    PolymeshLocal,
    /// Polymesh mainnet. Real value. A single master seed is refused here.
    PolymeshMainnet,
}

impl Network {
    /// True when losing a key here costs nothing that matters.
    ///
    /// The predicate the C4 refusal turns on. A `match` rather than a set
    /// lookup, so adding a variant without deciding this is a compile error —
    /// which is the point: the dangerous default for a new network is "not a
    /// testnet", and the compiler is what makes somebody say so.
    pub fn is_testnet(self) -> bool {
        match self {
            Network::PolymeshTestnet | Network::PolymeshLocal => true,
            Network::PolymeshMainnet => false,
        }
    }

    /// The canonical spelling, for round-tripping and for error messages.
    pub fn as_str(self) -> &'static str {
        match self {
            Network::PolymeshTestnet => "polymesh-testnet",
            Network::PolymeshLocal => "polymesh-local",
            Network::PolymeshMainnet => "polymesh-mainnet",
        }
    }
}

impl std::str::FromStr for Network {
    type Err = anyhow::Error;

    fn from_str(raw: &str) -> Result<Self> {
        match raw.trim() {
            "polymesh-testnet" => Ok(Network::PolymeshTestnet),
            "polymesh-local" => Ok(Network::PolymeshLocal),
            "polymesh-mainnet" => Ok(Network::PolymeshMainnet),
            // UNKNOWN REFUSES. Not "assume the safest", not "warn and continue":
            // a network nobody has classified has no `is_testnet` answer, and
            // guessing one is how a mainnet-shaped value gets treated as a
            // testnet.
            other => Err(anyhow!(
                "unknown CHAIN_NETWORK {other:?} — expected one of \
                 polymesh-testnet, polymesh-local, polymesh-mainnet"
            )),
        }
    }
}

impl fmt::Display for Network {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// The service's settings, validated at construction.
///
/// There is no way to hold an invalid `Config`: `from_env` and `validate` are
/// the only constructors, and both apply C4. A struct that can be built
/// invalid is a struct whose invariants live in whoever remembered to check.
#[derive(Debug, Clone)]
pub struct Config {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub network: Network,
    /// The node endpoint. Explicit, not derived from `network`.
    ///
    /// EXPLICIT ON PURPOSE, because the PR 3 founder checkpoint requires
    /// pointing the service at a dead node and re-running. A URL derived from
    /// the network name could not be pointed anywhere, and the checkpoint would
    /// be unperformable — testnet cannot be stopped.
    pub node_ws: String,
    /// Whether one master seed may serve every purpose. Testnet only.
    pub allow_single_master_seed: bool,
    /// A HAND-DRIVE AID (PR 11, item 11; P1a): `CHAIN_FAIL_LOOKUP=<lookup>`
    /// makes the named chain lookup answer `Unreadable` AFTER the connect
    /// succeeds — the arm `a_node_outage_never_spends_the_bound` proves and no
    /// hand could produce (a dead socket fails the connect, not the lookup;
    /// runbook v5.0.1, 5.5). Named in the prologue when set; refused off
    /// testnet; only a lookup in `FAILABLE_LOOKUPS`. Never set in a deployed
    /// environment — the refusal off testnet is what makes that structural.
    pub fail_lookup: Option<String>,
    /// THE SERVICE'S DATABASE, read here so it is read at all — ruling 35.
    ///
    /// `interpret-once` used to take this straight from the process environment
    /// without calling `Config::from_env()` first. Every sibling subcommand
    /// calls it, and this is the ONLY `.env` loader, so `interpret-once` alone
    /// worked only in a shell that had already sourced `.env` by hand — and
    /// failed in a clean one for a reason that named the variable rather than
    /// the omission.
    ///
    /// Putting the URL in the config makes the loader unskippable: a subcommand
    /// cannot reach a database without a `Config`, and it cannot build a
    /// `Config` without loading the environment.
    pub database_url: String,
}

impl Config {
    /// Reads `.env` beside the service, then the process environment.
    pub fn from_env() -> Result<Self> {
        // Best-effort: a deployed service has real environment variables and no
        // `.env` file at all, and that is not an error.
        dotenvy::from_path("services/chain/.env")
            .or_else(|_| dotenvy::from_path(".env"))
            .ok();

        let network = std::env::var("CHAIN_NETWORK")
            .context("CHAIN_NETWORK is not set — see services/chain/.env.example")?
            .parse::<Network>()?;

        let node_ws = std::env::var("CHAIN_NODE_WS")
            .context("CHAIN_NODE_WS is not set — see services/chain/.env.example")?;

        let allow_single_master_seed = match std::env::var("CHAIN_ALLOW_SINGLE_MASTER_SEED")
            .context("CHAIN_ALLOW_SINGLE_MASTER_SEED is not set — C4 requires it to be declared")?
            .trim()
        {
            "true" => true,
            "false" => false,
            // A required flag whose value is unreadable is not "false". Absent
            // must not read as permitted, and neither must gibberish.
            other => bail!(
                "CHAIN_ALLOW_SINGLE_MASTER_SEED must be exactly \"true\" or \"false\", got {other:?}"
            ),
        };

        // READ HERE, so that reaching a database requires having loaded the
        // environment — ruling 35. The message names the file a person would
        // fix, because the failure this replaces named only the variable.
        let database_url = std::env::var("CHAIN_DATABASE_URL")
            .context("CHAIN_DATABASE_URL is not set — see services/chain/.env.example")?;

        // Absent or empty is "no override" — the ordinary state of every run.
        let fail_lookup = std::env::var("CHAIN_FAIL_LOOKUP")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());

        Self::validate(
            network,
            node_ws,
            allow_single_master_seed,
            database_url,
            fail_lookup,
        )
    }

    /// The C4 refusal, in one place, reachable from a test without an environment.
    ///
    /// Separated from `from_env` precisely so it IS testable: a validation that
    /// can only be reached by mutating process-global environment variables is a
    /// validation whose tests race each other.
    /// `database_url` rides along so a `Config` is never half-built. It has
    /// nothing to do with C4 — the tests below pass a placeholder — but a type
    /// that can exist without its database is a type someone will build that
    /// way, and the trap would surface as a connection error far from here.
    pub fn validate(
        network: Network,
        node_ws: String,
        allow_single_master_seed: bool,
        database_url: String,
        fail_lookup: Option<String>,
    ) -> Result<Self> {
        if allow_single_master_seed && !network.is_testnet() {
            bail!(
                "REFUSING TO START: CHAIN_ALLOW_SINGLE_MASTER_SEED is true on {network}, \
                 which is not a testnet (SPEC-0004 C4).\n\
                 \n\
                 A single master seed derives the Tier-0 mediator/auditor key from the same \
                 root as user account keys. Mediator and auditor seats are fixed at \
                 create_asset with no rotation and no recovery, so a compromise is answered by \
                 MIGRATING every asset that key ever mediated. Separate roots bound what one \
                 breach forces you to migrate.\n\
                 \n\
                 On a real network the Tier-0 key is provisioned by ceremony from its own root. \
                 That is not implemented here and is deliberately out of scope."
            );
        }

        if node_ws.trim().is_empty() {
            bail!("CHAIN_NODE_WS is empty — the service has no node to talk to");
        }

        if let Some(name) = &fail_lookup {
            if !network.is_testnet() {
                bail!(
                    "REFUSING TO START: CHAIN_FAIL_LOOKUP={name} on {network}, which is not a \
                     testnet. The override is a hand-drive aid that makes a chain lookup fail on \
                     purpose (P1a); unset it."
                );
            }
            if !FAILABLE_LOOKUPS.contains(&name.as_str()) {
                bail!(
                    "CHAIN_FAIL_LOOKUP={name:?} names no lookup this service makes; the lookups \
                     that can be made to fail are {FAILABLE_LOOKUPS:?}"
                );
            }
        }

        Ok(Config {
            network,
            node_ws,
            allow_single_master_seed,
            database_url,
            fail_lookup,
        })
    }
}

/// The lookups `CHAIN_FAIL_LOOKUP` may name — each a read a command makes
/// AFTER its connect, so the override produces "could not ask" and never
/// "could not connect": `encryption_key_account` is the ingest's party lookup
/// (P1a's arm, `ChainPartyIndex::account_for`); `settlement_state` is the
/// pre-act probe a hand command makes (`sender-withdraw`, item 6).
pub const FAILABLE_LOOKUPS: &[&str] = &["encryption_key_account", "settlement_state"];

impl Config {
    /// Whether the override names `lookup` — the one question a lookup site asks.
    pub fn lookup_fails(&self, lookup: &str) -> bool {
        self.fail_lookup.as_deref() == Some(lookup)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// These tests are about C4, not about databases. The placeholder says so
    /// rather than looking like a URL somebody might believe.
    const NO_DB: &str = "postgres://unused-by-this-test";

    /// PR 11, item 11 — THE OVERRIDE: honoured on a testnet for a named
    /// lookup, refused off testnet, refused for a lookup nobody makes, inert
    /// when unset. Pure, through `validate`, so no test mutates the process
    /// environment.
    #[test]
    fn the_fail_lookup_override_is_a_testnet_aid_for_a_named_lookup() {
        let on = Config::validate(
            Network::PolymeshTestnet,
            "wss://x".into(),
            true,
            NO_DB.into(),
            Some("encryption_key_account".into()),
        )
        .expect("a named lookup on testnet");
        assert!(on.lookup_fails("encryption_key_account"));
        assert!(!on.lookup_fails("settlement_state"), "only the named one");

        let off = Config::validate(
            Network::PolymeshTestnet,
            "wss://x".into(),
            true,
            NO_DB.into(),
            None,
        )
        .expect("unset is the ordinary state");
        assert!(
            !off.lookup_fails("encryption_key_account"),
            "inert when unset"
        );

        let unknown = Config::validate(
            Network::PolymeshTestnet,
            "wss://x".into(),
            true,
            NO_DB.into(),
            Some("block_hash".into()),
        )
        .expect_err("a lookup nobody makes");
        assert!(format!("{unknown:#}").contains("names no lookup this service makes"));

        let mainnet = Config::validate(
            Network::PolymeshMainnet,
            "wss://x".into(),
            false,
            NO_DB.into(),
            Some("encryption_key_account".into()),
        )
        .expect_err("refused off testnet");
        assert!(
            format!("{mainnet:#}").contains("not a testnet"),
            "{mainnet:#}"
        );
    }

    /// RULING 35 — the database url is part of a validated config, not a thing
    /// a subcommand fetches for itself.
    ///
    /// `interpret-once` read `CHAIN_DATABASE_URL` from the process environment
    /// without calling `from_env`, which is this service's only `.env` loader —
    /// so it worked only where a shell had already sourced `.env`.
    ///
    /// WHAT THIS TEST CAN AND CANNOT SHOW, stated rather than implied. It proves
    /// the field is carried through validation, so `ChainDb::from_config` has
    /// something real to connect with. It does NOT prove `interpret-once` loads
    /// the environment — that property is structural (a subcommand cannot reach
    /// a database without a `Config`, and cannot build one without `from_env`)
    /// and is evidenced by there being exactly ONE production read of the
    /// variable, in `from_env` above. A test that asserted the loading would
    /// have to mutate process-global environment variables, which is the race
    /// `validate` was split out to avoid.
    #[test]
    fn a_validated_config_carries_its_database() {
        let config = Config::validate(
            Network::PolymeshTestnet,
            "wss://x".into(),
            true,
            "postgres://carried-through".into(),
            None,
        )
        .expect("a testnet config with a single master seed is permitted");
        assert_eq!(
            config.database_url, "postgres://carried-through",
            "the url must survive validation — `from_config` connects with exactly this"
        );
    }

    /// C4's refusal, which is the whole reason this module exists.
    #[test]
    fn refuses_a_single_master_seed_on_mainnet() {
        let err = Config::validate(
            Network::PolymeshMainnet,
            "wss://x".into(),
            true,
            NO_DB.into(),
            None,
        )
        .expect_err("a single master seed on mainnet must refuse");
        let message = format!("{err}");
        assert!(message.contains("REFUSING TO START"), "{message}");
        assert!(message.contains("SPEC-0004 C4"), "{message}");
    }

    #[test]
    fn permits_a_single_master_seed_on_a_testnet() {
        // The other half. A refusal that refused everything would pass the test
        // above and make the service unusable.
        for network in [Network::PolymeshTestnet, Network::PolymeshLocal] {
            Config::validate(network, "wss://x".into(), true, NO_DB.into(), None)
                .unwrap_or_else(|e| panic!("{network} must permit a single master: {e}"));
        }
    }

    #[test]
    fn permits_mainnet_when_the_flag_is_off() {
        // C4 forbids the COMBINATION, not the network. A service with separate
        // roots is exactly what mainnet is supposed to run.
        Config::validate(
            Network::PolymeshMainnet,
            "wss://x".into(),
            false,
            NO_DB.into(),
            None,
        )
        .expect("mainnet with separate roots is the production shape");
    }

    #[test]
    fn refuses_an_unknown_network_rather_than_guessing() {
        // The anti-mirror property: this side does not carry a copy of the TS
        // guard's regex, it carries a closed set. `testnett` matches
        // /testnet|dev|local/ and must still refuse here.
        for raw in ["testnett", "mainnet", "", "polymesh-devnet", "TESTNET"] {
            assert!(
                raw.parse::<Network>().is_err(),
                "{raw:?} must not parse to a network"
            );
        }
    }

    #[test]
    fn round_trips_every_known_network() {
        for network in [
            Network::PolymeshTestnet,
            Network::PolymeshLocal,
            Network::PolymeshMainnet,
        ] {
            assert_eq!(network.as_str().parse::<Network>().unwrap(), network);
        }
    }

    #[test]
    fn refuses_an_empty_node_endpoint() {
        assert!(Config::validate(
            Network::PolymeshTestnet,
            "  ".into(),
            true,
            NO_DB.into(),
            None
        )
        .is_err());
    }
}
