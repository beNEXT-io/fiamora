//! TWO KEY CLASSES, NEVER CONFLATED — SPEC-0004 C3 — and the master they come
//! from, behind a KMS-shaped door — C8.
//!
//! ## Why two types rather than two variables
//!
//! Polymesh confidential assets need two unrelated kinds of key, and they are
//! unrelated in every way that matters:
//!
//!   **sr25519 signing keys** submit extrinsics and pay fees. They are the
//!   chain's ordinary account keys. Losing one costs you an account.
//!
//!   **ElGamal confidential-account keys** hold assets and decrypt legs. They
//!   are the confidentiality itself. Losing one costs you the ability to ever
//!   see or move what it holds, and there is **no rotation and no recovery** —
//!   the mediator and auditor seats are fixed at `create_asset`, so compromise
//!   response is migration of everything that key ever mediated (C4).
//!
//! A codebase that carries both as `[u8; 32]` will eventually pass one where the
//! other belongs, and the failure is silent: the bytes are the right length, the
//! call compiles, and the proof simply does not verify — against a verifier that
//! will not tell you why. So they are separate types here, they are never
//! interchangeable in any signature, and the compiler is what enforces it.
//!
//! C3 asks for a test that the two "cannot be passed to each other's
//! constructors". In Rust that is a COMPILE-TIME property, so it is asserted
//! with `compile_fail` doctests, which `cargo test` runs. A runtime test could
//! not express it — there is nothing to run, because the program does not build.
//!
//! ## The master, and the door in front of it
//!
//! C8: "Key material never leaves the sidecar. The sidecar's interface to key
//! material is KMS-shaped from day one so the custody-slice swap is an adapter,
//! not a rewrite."
//!
//! So `MasterKeySource` has **no method that returns key bytes**. It derives,
//! and hands back opaque types. `EnvMasterSeed` is today's implementation and
//! reads a testnet master from the environment; a KMS implementation replaces it
//! without a single caller changing, because no caller ever had the bytes.

use anyhow::{anyhow, Result};
use hkdf::Hkdf;
use polymesh_dart::AccountKeys;
use sha2::Sha256;

/// The HKDF salt. Domain separation, fixed for this application.
///
/// Changing it changes every derived key, which is why it is a constant rather
/// than configuration: a salt somebody can set is a salt somebody can set
/// *differently*, and the second derivation would silently produce a different
/// account for the same label.
const HKDF_SALT: &[u8] = b"fiamora-chain-gateway-v1";

/// A structured derivation label.
///
/// STRUCTURED, per the SPEC-0004 Q4 ruling ("keep structured labels"), rather
/// than an opaque counter. `chain_investor_accounts.derivation_label` stores the
/// same string, so an operator recovering an account can see what it was for
/// without a lookup table — and a lookup table is the thing that gets lost.
///
/// The label is an INPUT TO A KDF, so it is load-bearing: two different labels
/// give two different accounts, and the same label always gives the same one.
/// That is what makes derivation reproducible from the master alone, which is
/// the entire recovery story.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DerivationLabel(String);

impl DerivationLabel {
    /// The issuer's account for one legal entity.
    pub fn issuer(legal_entity_id: &str) -> Self {
        Self(format!("issuer/{legal_entity_id}"))
    }

    /// An investor's account for one participation (C7: per-participation).
    pub fn investor(participation_id: &str) -> Self {
        Self(format!("investor/{participation_id}"))
    }

    /// The platform's Tier-0 mediator/auditor seat.
    ///
    /// ON TESTNET THIS SHARES THE MASTER, and that is permitted only because
    /// `Config` refuses to start with a single master on any non-testnet network
    /// (C4). In production this key comes from its OWN root, by ceremony,
    /// because seats cannot be rotated and separate roots bound what one breach
    /// forces you to migrate.
    pub fn platform_tier0() -> Self {
        Self("platform/tier0-mediator-auditor".into())
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// ElGamal confidential-account keys. Holds assets, decrypts legs.
///
/// A newtype over the crate's `AccountKeys` rather than a re-export, so that
/// this module owns the type that crosses the gateway's own boundaries — and so
/// that C3's separation is expressible at all. There is deliberately **no**
/// `From<SigningKey>`, no `as_bytes`, and no `Deref`: the inner value is
/// reachable only through `inner()`, inside this crate.
pub struct ConfidentialKeys(AccountKeys);

impl ConfidentialKeys {
    /// The account's public key, hex-encoded. PUBLIC — safe to log and store.
    ///
    /// The one thing that leaves. `chain_investor_accounts.account_public_key`
    /// holds these bytes, and they are public by construction.
    pub fn public_key_hex(&self) -> String {
        // `to_string()` is the crate's own hex rendering of the compressed
        // point; the tuple field behind it is private, which is the crate
        // agreeing with C8 about what may leave.
        self.0.public_keys().enc.to_string()
    }

    /// In-crate access for the prover. Never `pub` beyond the crate (C8).
    ///
    /// UNUSED IN PR 3 AND DELIBERATELY PRESENT. This service reads; the prover
    /// that needs the secret half arrives with PR 4. The accessor exists now so
    /// that when it does, the reach is already `pub(crate)` rather than someone
    /// widening `ConfidentialKeys` under deadline.
    #[allow(dead_code)]
    pub(crate) fn inner(&self) -> &AccountKeys {
        &self.0
    }
}

impl std::fmt::Debug for ConfidentialKeys {
    /// Prints the PUBLIC key and nothing else.
    ///
    /// Hand-written rather than derived, because `#[derive(Debug)]` on a type
    /// wrapping secret material prints the secret the first time anybody writes
    /// `dbg!` or `{:?}` in an error path — which is exactly where people reach
    /// for it. C8 says key material never leaves the sidecar; a log line is
    /// leaving.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConfidentialKeys")
            .field("public_key", &self.public_key_hex())
            .field("secret", &"<redacted>")
            .finish()
    }
}

/// A handle to an sr25519 signing key. Submits extrinsics, pays fees.
///
/// AN OPAQUE HANDLE RATHER THAN A KEY, and in PR 3 that is all it can be: this
/// service signs nothing. It exists now because C3 asks for the separation to be
/// structural from the start, and a type introduced alongside its first use is a
/// type introduced after the first place it should have been used.
///
/// PR 4 gives it a real signer. What it will NOT gain is a way to hand its bytes
/// out — the same C8 rule that governs `ConfidentialKeys`.
pub struct SigningKeyRef {
    label: DerivationLabel,
}

impl SigningKeyRef {
    /// Which key this refers to. Not the key.
    pub fn label(&self) -> &DerivationLabel {
        &self.label
    }
}

impl std::fmt::Debug for SigningKeyRef {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SigningKeyRef")
            .field("label", &self.label.as_str())
            .finish()
    }
}

/// The door in front of the master — C8.
///
/// KMS-SHAPED FROM DAY ONE. Note what is absent: there is no `fn master(&self)
/// -> &[u8]`, no `fn export(&self)`, nothing that yields key material to a
/// caller. Every method derives and returns an opaque type. That is the whole
/// design, and it is what makes the custody-slice swap an adapter rather than a
/// rewrite — a KMS implementation can satisfy this trait because nothing in it
/// requires the secret to be in this process's memory at all.
pub trait MasterKeySource {
    /// Derives the ElGamal confidential-account keys for a label.
    fn confidential(&self, label: &DerivationLabel) -> Result<ConfidentialKeys>;

    /// Derives a handle to the sr25519 signing key for a label.
    fn signing(&self, label: &DerivationLabel) -> Result<SigningKeyRef>;
}

/// The testnet implementation: one master seed, read from the environment.
///
/// PERMITTED ONLY ON A TESTNET, and `Config` is what enforces that rather than
/// this comment (C4). Production takes the Tier-0 seat's key from its own root
/// by ceremony.
pub struct EnvMasterSeed {
    master: String,
}

impl EnvMasterSeed {
    /// Wraps a master secret. Takes it by value and never gives it back.
    pub fn new(master: String) -> Self {
        Self { master }
    }

    /// `HKDF(master, label) -> 32 bytes`. The one derivation, in one place.
    ///
    /// C5: **`HKDF(master, label) → AccountKeys::from_seed`**, and the criterion
    /// is unusually emphatic about what this is NOT.
    ///
    /// `MasterSeed::derive_account_keys("m/i")` — the crate's own hierarchy — is
    /// **not adopted**. On the deployed revision it returns its key pairs in
    /// REVERSE ORDER, so the registration proof it produces does not verify.
    /// SPIKE-0001 found that, confirmed it upstream on 23 Aug, and the ruling
    /// was explicit: the reversed order is **never adapted to**, because an
    /// adapter that compensates for a bug breaks silently the moment upstream
    /// fixes the bug. Adoption of a fixed upstream path is a register item
    /// (ADR-0009 item 9), which means somebody decides it deliberately rather
    /// than a version bump deciding it for them.
    ///
    /// So the hierarchy is rebuilt one level up: HKDF gives the single-master
    /// property, and `from_seed` gives keys that actually verify.
    fn derive_seed(&self, label: &DerivationLabel) -> Result<[u8; 32]> {
        let hk = Hkdf::<Sha256>::new(Some(HKDF_SALT), self.master.as_bytes());
        let mut okm = [0u8; 32];
        hk.expand(label.as_str().as_bytes(), &mut okm)
            .map_err(|e| anyhow!("hkdf expand for {}: {e}", label.as_str()))?;
        Ok(okm)
    }
}

impl MasterKeySource for EnvMasterSeed {
    fn confidential(&self, label: &DerivationLabel) -> Result<ConfidentialKeys> {
        let okm = self.derive_seed(label)?;
        // `from_seed` takes a `&str` and hashes it; hex keeps the material
        // printable and the mapping stable across any string handling.
        AccountKeys::from_seed(&hex::encode(okm))
            .map(ConfidentialKeys)
            .map_err(|e| anyhow!("AccountKeys::from_seed for {}: {e:?}", label.as_str()))
    }

    fn signing(&self, label: &DerivationLabel) -> Result<SigningKeyRef> {
        // PR 3 signs nothing, so this yields the handle and derives no key
        // material. The derivation is still exercised, so a master that cannot
        // derive fails here rather than in PR 4's first submission.
        let _ = self.derive_seed(label)?;
        Ok(SigningKeyRef {
            label: label.clone(),
        })
    }
}

/// C3, asserted by the compiler — the two key classes are not interchangeable.
///
/// A confidential key where a signing handle belongs does not compile:
///
/// ```compile_fail
/// use fiamora_chain_gateway::keys::{ConfidentialKeys, SigningKeyRef};
/// fn wants_signing(_: SigningKeyRef) {}
/// fn given(k: ConfidentialKeys) { wants_signing(k); }
/// ```
///
/// And neither does the reverse:
///
/// ```compile_fail
/// use fiamora_chain_gateway::keys::{ConfidentialKeys, SigningKeyRef};
/// fn wants_confidential(_: ConfidentialKeys) {}
/// fn given(k: SigningKeyRef) { wants_confidential(k); }
/// ```
///
/// Nor can either be built from the other's material, because neither has a
/// public constructor taking bytes at all — which is C8 and C3 holding each
/// other up:
///
/// ```compile_fail
/// use fiamora_chain_gateway::keys::ConfidentialKeys;
/// let k = ConfidentialKeys([0u8; 32]);
/// ```
pub struct KeyClassSeparation;

#[cfg(test)]
mod tests {
    use super::*;

    const MASTER: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    /// C5's scheme, and the property that makes recovery possible at all.
    #[test]
    fn derives_the_same_account_from_the_same_label_every_time() {
        let source = EnvMasterSeed::new(MASTER.into());
        let label = DerivationLabel::investor("p-1");
        let a = source.confidential(&label).unwrap();
        let b = source.confidential(&label).unwrap();
        assert_eq!(a.public_key_hex(), b.public_key_hex());
    }

    #[test]
    fn derives_different_accounts_for_different_labels() {
        // The other half. A KDF that ignored its info parameter would pass the
        // determinism test above and give every participation the same account —
        // one investor able to decrypt every other investor's legs.
        let source = EnvMasterSeed::new(MASTER.into());
        let a = source
            .confidential(&DerivationLabel::investor("p-1"))
            .unwrap();
        let b = source
            .confidential(&DerivationLabel::investor("p-2"))
            .unwrap();
        let issuer = source
            .confidential(&DerivationLabel::issuer("e-1"))
            .unwrap();
        let tier0 = source
            .confidential(&DerivationLabel::platform_tier0())
            .unwrap();

        let keys = [
            a.public_key_hex(),
            b.public_key_hex(),
            issuer.public_key_hex(),
            tier0.public_key_hex(),
        ];
        let unique: std::collections::HashSet<_> = keys.iter().collect();
        assert_eq!(
            unique.len(),
            keys.len(),
            "labels must not collide: {keys:?}"
        );
    }

    #[test]
    fn derives_different_accounts_from_different_masters() {
        // A label alone must not determine a key, or every deployment sharing a
        // label scheme would share accounts.
        let one = EnvMasterSeed::new(MASTER.into());
        let two = EnvMasterSeed::new(format!("{MASTER}ff"));
        let label = DerivationLabel::investor("p-1");
        assert_ne!(
            one.confidential(&label).unwrap().public_key_hex(),
            two.confidential(&label).unwrap().public_key_hex()
        );
    }

    #[test]
    fn labels_are_structured_and_carry_their_purpose() {
        // SPEC-0004 Q4: structured labels, not opaque counters. The same string
        // is stored in `chain_investor_accounts.derivation_label`, so an operator
        // recovering an account can see what it was for without a lookup table.
        assert_eq!(DerivationLabel::issuer("e-1").as_str(), "issuer/e-1");
        assert_eq!(DerivationLabel::investor("p-9").as_str(), "investor/p-9");
        assert!(DerivationLabel::platform_tier0()
            .as_str()
            .starts_with("platform/"));
    }

    #[test]
    fn debug_never_prints_secret_material() {
        // C8 at its most mundane and most likely: a `{:?}` in an error path.
        // Derived `Debug` on a key type prints the key the first time anyone
        // reaches for it, which is always in the place things are going wrong.
        let source = EnvMasterSeed::new(MASTER.into());
        let keys = source
            .confidential(&DerivationLabel::investor("p-1"))
            .unwrap();
        let rendered = format!("{keys:?}");
        assert!(rendered.contains("<redacted>"), "{rendered}");
        assert!(
            rendered.contains(&keys.public_key_hex()),
            "the PUBLIC half may show"
        );
        assert!(!rendered.contains(MASTER), "the master must never appear");
    }

    #[test]
    fn a_signing_handle_carries_a_label_and_no_key() {
        // C3: the signing side is a HANDLE in PR 3, because this service signs
        // nothing. What it must never gain is a way to hand bytes out.
        let source = EnvMasterSeed::new(MASTER.into());
        let handle = source.signing(&DerivationLabel::platform_tier0()).unwrap();
        let rendered = format!("{handle:?}");
        assert!(rendered.contains("platform/"), "{rendered}");
        assert!(!rendered.contains(MASTER), "{rendered}");
    }
}
