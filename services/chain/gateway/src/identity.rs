//! THE CHAIN IDENTITY, AND WHERE IT COMES FROM — SPEC-0004 C6.
//!
//! # Provisioning at first domain need
//!
//! "The issuer's DID (first time only), confidential account registration, and
//! the asset's registration happen as part of the tokenize act — **not at
//! sign-in, not at entity creation**."
//!
//! That is C1's other half stated positively: sign-in, tenancy, venue, entity,
//! invitation and verification emit **zero** extrinsics, and the chain first
//! hears about us when an operator tokenizes something. So this module is
//! reached from the burst and from nowhere else.
//!
//! # Two things that are not the same
//!
//! **The signing account** is derived from the master and exists the moment the
//! service starts — it is arithmetic, not a chain fact. It needs POLYX to pay
//! fees, which on testnet comes from onboarding.
//!
//! **The DID** is a chain fact about that account, created by a permissioned
//! registrar. On testnet that is a hosted onboarding service, reached over
//! HTTP — not an extrinsic we can sign, because issuing an identity is exactly
//! the authority we do not have.
//!
//! SPIKE-0001 measured what onboarding actually gives: an identity, 100,000
//! POLYX, and **zero CDD claims**. Worth knowing before anyone builds a gate on
//! `CustomerDueDiligence` — `Identity.ClaimAdded` has not fired on this chain
//! since the v8 cutover.

use anyhow::{Context, Result};

use crate::keys::SigningKeyRef;

/// Polymesh testnet's hosted onboarding endpoint.
///
/// TESTNET ONLY, and it is a scope boundary rather than a URL. On a real network
/// there is no such service — an identity comes from a CDD provider under an
/// agreement, which is a business relationship before it is an HTTP call. C4's
/// single-master rule already refuses to start off-testnet, so this constant
/// cannot be reached from mainnet; it is stated here so the difference is
/// legible rather than implied.
const TESTNET_ONBOARDING: &str = "https://pnlytqkx.testnet-onboarding.polymesh.live";

/// A DID, as the chain stores it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Did(pub [u8; 32]);

impl Did {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub fn hex(&self) -> String {
        format!("0x{}", hex::encode(self.0))
    }
}

/// What onboarding replied.
#[derive(Debug, serde::Deserialize)]
struct OnboardingReply {
    success: bool,
    did: Option<String>,
    #[serde(default)]
    message: Option<String>,
}

/// Asks the hosted service to create an identity for `key`'s address.
///
/// RATE LIMITED, and the spike measured it: roughly one request per minute per
/// origin, answered with HTTP 429. The caller is expected to onboard once and
/// then find the DID on chain, not to poll.
///
/// The reply is **not trusted**. It reports a DID; the chain is what decides,
/// and `did_for` is what asks. A service that returned success while the
/// registrar failed would otherwise send the burst on with an identity that
/// does not exist.
pub async fn onboard(key: &SigningKeyRef) -> Result<()> {
    let address = key.address();
    let body = format!("{{\"targetAccount\":\"{address}\"}}");

    let reply = reqwest::Client::new()
        .post(TESTNET_ONBOARDING)
        .header("content-type", "application/json")
        .body(body)
        .send()
        .await
        .context("onboarding request failed — is the testnet onboarding service up?")?;

    let status = reply.status();
    let text = reply.text().await.unwrap_or_default();

    if status.as_u16() == 429 {
        anyhow::bail!(
            "onboarding refused with 429 (rate limited). It permits roughly one \
             request a minute per origin — wait and re-run."
        );
    }
    anyhow::ensure!(status.is_success(), "onboarding returned {status}: {text}");

    let parsed: OnboardingReply = serde_json::from_str(&text)
        .with_context(|| format!("unreadable onboarding reply: {text}"))?;
    anyhow::ensure!(
        parsed.success,
        "onboarding declined: {}",
        parsed.message.unwrap_or_else(|| text.clone())
    );

    println!(
        "  onboarding accepted {address} — it reports {}",
        parsed.did.as_deref().unwrap_or("no did")
    );
    println!("  (the chain is what decides; reading it back next)");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_did_renders_as_prefixed_hex() {
        assert_eq!(Did([0xab; 32]).hex(), format!("0x{}", "ab".repeat(32)));
    }

    #[test]
    fn the_onboarding_endpoint_is_a_testnet_host() {
        // A guard against the one edit nobody would mean to make. C4 already
        // refuses to start a single-master service off-testnet, so this cannot
        // be reached from mainnet — but a mainnet URL sitting in the source
        // would be read by the next person as a thing that works.
        assert!(
            TESTNET_ONBOARDING.contains("testnet"),
            "{TESTNET_ONBOARDING}"
        );
        assert!(
            !TESTNET_ONBOARDING.contains("mainnet"),
            "{TESTNET_ONBOARDING}"
        );
    }
}
