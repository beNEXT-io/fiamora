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
// sp_core comes through the client's re-export rather than a direct dependency:
// a second copy at a different version would be a different `Pair` type, and the
// signer would not typecheck against the one `execute` wants.
use codec::Encode as _;
use polymesh_api_client::sp_core::{self, Pair as _};
use polymesh_api_client::PairSigner;
use polymesh_dart::AccountKeys;
use sha2::Sha256;
use zeroize::Zeroizing;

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

    /// The key that SEALS the prover's cached state — ruling 23's amendment.
    ///
    /// A DOMAIN OF ITS OWN, distinct from every account and encryption key. The
    /// label namespace is what separates them: `state/` can never collide with
    /// `issuer/`, `investor/` or `platform/`, so the sealing key is not any
    /// account's key wearing another hat, and compromising one does not hand over
    /// the other.
    ///
    /// Derived on use and never stored, like everything else here.
    pub fn state_seal() -> Self {
        Self("state/prover-cache-v1".into())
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

    /// The label as written — `issuer/<uuid>`, `investor/<uuid>`, `platform/tier0-mediator-auditor`.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// A label READ BACK from its text (PR 11, item 6, `key-of`): only the
    /// three account namespaces this service derives, spelled as the tables
    /// hold them (`chain_issuer_accounts.derivation_label` is `issuer/<uuid>`),
    /// so a hand command can derive what a row claims and compare. The
    /// sealing key's namespace is refused: it is no account, and printing its
    /// public half would name a key nothing on chain should ever see.
    pub fn parse(text: &str) -> anyhow::Result<Self> {
        let text = text.trim();
        if let Some(id) = text.strip_prefix("issuer/") {
            let id: uuid::Uuid = id.parse().map_err(|e| {
                anyhow::anyhow!("issuer/<legal entity uuid>: {id:?} is not a uuid ({e})")
            })?;
            return Ok(Self::issuer(&id.to_string()));
        }
        if let Some(id) = text.strip_prefix("investor/") {
            let id: uuid::Uuid = id.parse().map_err(|e| {
                anyhow::anyhow!("investor/<participation uuid>: {id:?} is not a uuid ({e})")
            })?;
            return Ok(Self::investor(&id.to_string()));
        }
        if text == Self::platform_tier0().as_str() {
            return Ok(Self::platform_tier0());
        }
        anyhow::bail!(
            "{text:?} is not an account label — one of issuer/<uuid>, investor/<uuid>, \
             platform/tier0-mediator-auditor"
        )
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

    /// The two PUBLIC keys as bytes, for `chain_issuer_accounts` (#111).
    ///
    /// PUBLIC HALVES ONLY, and the type makes that checkable: `public_keys()` is
    /// the crate's own accessor for what is safe to publish, so nothing secret is
    /// in reach of this function to leak. C8 is unaffected — these bytes are
    /// already on chain.
    ///
    /// The width is asserted here rather than left to the table's
    /// `octet_length = 32` CHECK. Both fire, but this one names what went wrong:
    /// a `SCALE` encoding that grew a length prefix would otherwise surface as a
    /// constraint violation on an insert, several layers from the cause.
    pub fn public_key_bytes(&self) -> Result<(Vec<u8>, Vec<u8>)> {
        let keys = self.0.public_keys();
        let acct = keys.acct.encode();
        let enc = keys.enc.encode();
        for (what, bytes) in [("account", &acct), ("encryption", &enc)] {
            anyhow::ensure!(
                bytes.len() == 32,
                "{what} public key encoded to {} bytes, not 32 — `chain_issuer_accounts` \
                 stores raw 32-byte keys and the encoding has changed shape",
                bytes.len()
            );
        }
        Ok((acct, enc))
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

/// An sr25519 signing key. Submits extrinsics, pays fees.
///
/// PR 3 made this an opaque handle because nothing signed. PR 4b gives it the
/// keypair — and note what it still does NOT gain: a way to hand its bytes out.
/// The only things that leave are the SS58 address (public, and the founder must
/// see it to fund it) and a `PairSigner` the submitter passes straight to
/// `execute`. C8 is unchanged; what changed is that the key now exists.
///
/// STILL NOT INTERCHANGEABLE WITH `ConfidentialKeys` (C3). Different type,
/// different constructor, no conversion in either direction — asserted by the
/// `compile_fail` doctests below, which are the only kind of test that claim
/// has in Rust.
pub struct SigningKeyRef {
    label: DerivationLabel,
    pair: sp_core::sr25519::Pair,
}

impl SigningKeyRef {
    /// Which key this refers to. Not the key.
    pub fn label(&self) -> &DerivationLabel {
        &self.label
    }

    /// The SS58 address. PUBLIC — and it has to be, because the founder funds it.
    ///
    /// Polymesh testnet uses SS58 prefix 42.
    pub fn address(&self) -> String {
        use sp_core::crypto::Ss58Codec;
        self.pair
            .public()
            .to_ss58check_with_version(sp_core::crypto::Ss58AddressFormat::custom(42))
    }

    /// The account id, for chain queries about this signer.
    pub fn account_id(&self) -> [u8; 32] {
        self.pair.public().0
    }

    /// A signer for one submission.
    ///
    /// Hands out a `PairSigner`, not the pair — the submitter needs something
    /// that can sign and nothing that can be exported. A fresh one per call
    /// because `execute` takes `&mut` and tracks a nonce.
    pub fn signer(&self) -> PairSigner<sp_core::sr25519::Pair> {
        PairSigner::new(self.pair.clone())
    }
}

impl std::fmt::Debug for SigningKeyRef {
    /// Label and PUBLIC address. Never the seed — same reason as
    /// `ConfidentialKeys`: a derived `Debug` prints the secret the first time
    /// anybody reaches for `{:?}`, which is always in the place things are
    /// going wrong.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("SigningKeyRef")
            .field("label", &self.label.as_str())
            .field("address", &self.address())
            .field("secret", &"<redacted>")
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

impl EnvMasterSeed {
    /// The import seed for one label, hex — **the one thing that may leave, and
    /// only into a file**.
    ///
    /// # This is a deliberate exception to C8, not a hole in it
    ///
    /// C8 says key material never leaves the sidecar, and everything else in this
    /// module is built to make that structural: `ConfidentialKeys` has no
    /// `as_bytes`, no `Deref`, and a hand-written `Debug` that prints the public
    /// half. That posture is right for every path the service takes on its own.
    ///
    /// The M1 acceptance narrative needs one thing it cannot get any other way.
    /// The founder must watch the minted balance DECRYPT at the hosted
    /// confidential-assets UI, and decryption requires the account's secret. A
    /// walkthrough that skipped it would assert the mint landed and never that
    /// the confidentiality works, which is the entire point of the milestone.
    ///
    /// So the exception is bounded rather than argued away:
    ///
    ///   - It returns a `Zeroizing<String>`, so the copy in this process's memory
    ///     is wiped when the caller drops it rather than lingering in a freed page.
    ///   - Its only caller writes to a gitignored file at mode 0600 and prints
    ///     nothing. Key material has never been on this repo's stdout.
    ///   - It is testnet material by construction: `Config` refuses a single
    ///     master seed on any non-testnet network (C4), so a mainnet key cannot
    ///     reach this function at all.
    ///   - The keys are treated as burned after the walkthrough, exactly as
    ///     SPIKE-0001's were.
    ///
    /// If any of those stops being true, this function is the thing to delete.
    pub fn export_seed_hex(&self, label: &DerivationLabel) -> Result<Zeroizing<String>> {
        Ok(Zeroizing::new(hex::encode(self.derive_seed(label)?)))
    }
}

impl EnvMasterSeed {
    /// Seals a prover state blob — ruling 23's amendment.
    ///
    /// # Why sealed at all
    ///
    /// `chain_account_states` holds the opening material an affirmation proves
    /// membership with: balance, counter, `rho`, `randomness`. It sits inside the
    /// custodial boundary this service already has — it derives every key — but
    /// at rest it is plaintext-equivalent balance state, and there is no reason
    /// for it to be readable in a dump.
    ///
    /// What the seal buys is narrow, and overstating it would be worse than not
    /// having it: the amounts were always in `orders`, `chain_settlement_legs`
    /// and the ledger. What becomes opaque is the OPENING MATERIAL.
    ///
    /// # AEAD, and a random nonce per seal
    ///
    /// The tag is load-bearing rather than decorative. A blob that fails to
    /// authenticate must be indistinguishable from one that fails to decrypt,
    /// because both are treated as ABSENT and healed by replay — a cipher without
    /// a tag would return plausible garbage and the replay would never fire.
    ///
    /// The nonce is fresh per seal and stored in front of the ciphertext. The
    /// same state sealed twice therefore differs, which is correct: a reader must
    /// not be able to tell that two rows hold the same balance.
    pub fn seal_state(&self, plaintext: &[u8]) -> Result<Vec<u8>> {
        use chacha20poly1305::aead::{Aead, KeyInit};
        use rand::RngCore as _;

        let key = self.derive_seed(&DerivationLabel::state_seal())?;
        let cipher = chacha20poly1305::ChaCha20Poly1305::new((&key).into());
        let mut nonce = [0u8; 12];
        rand::rngs::OsRng.fill_bytes(&mut nonce);
        let sealed = cipher
            .encrypt((&nonce).into(), plaintext)
            .map_err(|_| anyhow!("sealing the prover state failed"))?;

        let mut out = Vec::with_capacity(nonce.len() + sealed.len());
        out.extend_from_slice(&nonce);
        out.extend_from_slice(&sealed);
        Ok(out)
    }

    /// Opens a sealed blob, or reports that it cannot be opened.
    ///
    /// RETURNS `None` RATHER THAN AN ERROR for a blob that will not open — a
    /// truncated one, a corrupted one, one sealed under a different master. The
    /// caller treats it exactly as an absent row: replay, refresh, log. Ruling 23
    /// is explicit that this path is a HEAL and not an error to paper over, and
    /// an `Err` here would invite a caller to fail the job instead of healing it.
    ///
    /// A genuine fault — a missing master seed — still errors, because that is
    /// not a blob problem.
    pub fn open_state(&self, sealed: &[u8]) -> Result<Option<Vec<u8>>> {
        use chacha20poly1305::aead::{Aead, KeyInit};

        let key = self.derive_seed(&DerivationLabel::state_seal())?;
        if sealed.len() < 12 {
            return Ok(None);
        }
        let (nonce, body) = sealed.split_at(12);
        let cipher = chacha20poly1305::ChaCha20Poly1305::new((&key).into());
        Ok(cipher.decrypt(nonce.into(), body).ok())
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
        // THE SAME HKDF, A DIFFERENT LABEL NAMESPACE. Both key classes come from
        // one master (C4, testnet only), and they must never be the same 32
        // bytes — an sr25519 seed and an ElGamal seed derived identically would
        // make one key's compromise the other's.
        //
        // `sign/` prefixes the label rather than a second salt, because HKDF's
        // info parameter is exactly the domain separator for this: same salt,
        // same master, different info, provably unrelated outputs.
        let namespaced = DerivationLabel(format!("sign/{}", label.as_str()));
        let seed = self.derive_seed(&namespaced)?;
        let pair = sp_core::sr25519::Pair::from_seed(&seed);
        Ok(SigningKeyRef {
            label: label.clone(),
            pair,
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

    /// The bytes `chain_issuer_accounts` stores, pinned to the hex already stored
    /// elsewhere (#111).
    ///
    /// TWO CLAIMS, and the second is the one worth having. The width check is
    /// what the table's `octet_length = 32` CHECK would eventually catch, several
    /// layers from the cause. Tying the byte form to `public_key_hex` — the
    /// rendering `chain_investor_accounts` has stored since PR 1 — is what makes
    /// a SCALE encoding that grew a length prefix, or swapped its two keys, fail
    /// HERE with a name attached.
    #[test]
    fn the_public_key_bytes_are_the_hex_the_other_tables_already_hold() {
        let keys = EnvMasterSeed::new(MASTER.into())
            .confidential(&DerivationLabel::issuer("e-1"))
            .unwrap();
        let (acct, enc) = keys.public_key_bytes().unwrap();

        assert_eq!(acct.len(), 32, "account key must be raw 32 bytes");
        assert_eq!(enc.len(), 32, "encryption key must be raw 32 bytes");
        assert_eq!(
            hex::encode(&enc),
            keys.public_key_hex().trim_start_matches("0x"),
            "the encryption key's bytes must be the same key `public_key_hex` renders — \
             if these diverge, the two tables hold two different keys under one name"
        );
        assert_ne!(acct, enc, "the two public keys are distinct (C3)");
    }

    #[test]
    fn two_entities_get_two_stored_keys() {
        // The #111 property at the byte level: what reaches the table differs,
        // not merely the label that produced it.
        let source = EnvMasterSeed::new(MASTER.into());
        let a = source
            .confidential(&DerivationLabel::issuer("e-1"))
            .unwrap();
        let b = source
            .confidential(&DerivationLabel::issuer("e-2"))
            .unwrap();
        assert_ne!(a.public_key_bytes().unwrap(), b.public_key_bytes().unwrap());
    }

    /// RULING 23's SEAL — the round trip.
    #[test]
    fn a_sealed_state_opens_to_what_went_in() {
        let source = EnvMasterSeed::new(MASTER.into());
        let plaintext = b"an AccountAssetState blob".to_vec();
        let sealed = source.seal_state(&plaintext).unwrap();

        assert_ne!(sealed, plaintext, "the row must hold ciphertext");
        assert_eq!(source.open_state(&sealed).unwrap(), Some(plaintext));
    }

    #[test]
    fn sealing_the_same_state_twice_gives_different_bytes() {
        // A fresh nonce per seal. Otherwise a reader could tell that two rows
        // hold the same balance without opening either — which is most of what
        // the seal exists to prevent.
        let source = EnvMasterSeed::new(MASTER.into());
        let once = source.seal_state(b"same").unwrap();
        let twice = source.seal_state(b"same").unwrap();
        assert_ne!(once, twice);
        assert_eq!(
            source.open_state(&once).unwrap(),
            source.open_state(&twice).unwrap()
        );
    }

    /// A BLOB THAT WILL NOT OPEN IS ABSENT, NOT AN ERROR — ruling 23's heal path.
    ///
    /// Every one of these is `None` rather than `Err`, because the caller must
    /// replay and refresh rather than fail the job. An `Err` here would invite a
    /// caller to treat a healable state as a fault.
    #[test]
    fn a_blob_that_will_not_open_reads_as_absent() {
        let source = EnvMasterSeed::new(MASTER.into());
        let good = source.seal_state(b"state").unwrap();

        assert_eq!(source.open_state(b"").unwrap(), None, "empty");
        assert_eq!(
            source.open_state(&[0u8; 8]).unwrap(),
            None,
            "shorter than a nonce"
        );
        assert_eq!(source.open_state(&[0u8; 64]).unwrap(), None, "garbage");

        // A FLIPPED BIT IN THE BODY. This is what the AEAD tag is for: a cipher
        // without one would hand back plausible garbage and the replay would
        // never fire.
        let mut tampered = good.clone();
        let last = tampered.len() - 1;
        tampered[last] ^= 0x01;
        assert_eq!(source.open_state(&tampered).unwrap(), None, "tampered body");

        // AND A DIFFERENT MASTER. A blob sealed elsewhere is not ours to trust.
        let stranger = EnvMasterSeed::new(format!("{MASTER}ff"));
        assert_eq!(
            stranger.open_state(&good).unwrap(),
            None,
            "sealed under another master"
        );
    }

    #[test]
    fn the_seal_key_is_its_own_domain() {
        // The label namespace is what keeps the sealing key from being an
        // account's key wearing another hat.
        let label = DerivationLabel::state_seal();
        assert!(label.as_str().starts_with("state/"));
        for other in [
            DerivationLabel::issuer("state/prover-cache-v1"),
            DerivationLabel::investor("state/prover-cache-v1"),
            DerivationLabel::platform_tier0(),
        ] {
            assert_ne!(label, other);
        }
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
    fn a_signing_key_shows_its_address_and_never_its_secret() {
        // C8. The address is public and MUST be visible — the founder funds it
        // from a faucet. The seed must not be, and `Debug` is where it would
        // escape first.
        let source = EnvMasterSeed::new(MASTER.into());
        let key = source.signing(&DerivationLabel::platform_tier0()).unwrap();
        let rendered = format!("{key:?}");
        assert!(rendered.contains("platform/"), "{rendered}");
        assert!(rendered.contains(&key.address()), "the address must show");
        assert!(rendered.contains("<redacted>"), "{rendered}");
        assert!(!rendered.contains(MASTER), "{rendered}");
    }

    #[test]
    fn the_signing_address_is_deterministic_so_funding_it_once_is_enough() {
        // The founder faucet-funds one address. If derivation drifted, the next
        // run would sign as a different, unfunded account — and the failure
        // would be an out-of-funds dispatch error, which names nothing about
        // derivation.
        let source = EnvMasterSeed::new(MASTER.into());
        let a = source.signing(&DerivationLabel::platform_tier0()).unwrap();
        let b = source.signing(&DerivationLabel::platform_tier0()).unwrap();
        assert_eq!(a.address(), b.address());
        assert!(
            a.address().len() > 40,
            "an SS58 address, got {}",
            a.address()
        );
    }

    #[test]
    fn the_two_key_classes_never_share_derived_bytes() {
        // C3's substance rather than its type signature. Both classes come from
        // one master on testnet (C4), and the label namespace is what keeps them
        // apart: if `sign/x` and `x` produced the same 32 bytes, one key's
        // compromise would be the other's, and the type separation would be
        // decoration over a shared secret.
        let source = EnvMasterSeed::new(MASTER.into());
        let label = DerivationLabel::issuer("e-1");
        let signing_seed = source
            .derive_seed(&DerivationLabel(format!("sign/{}", label.as_str())))
            .unwrap();
        let confidential_seed = source.derive_seed(&label).unwrap();
        assert_ne!(signing_seed, confidential_seed);
    }

    #[test]
    fn different_labels_give_different_signing_addresses() {
        let source = EnvMasterSeed::new(MASTER.into());
        assert_ne!(
            source
                .signing(&DerivationLabel::issuer("e-1"))
                .unwrap()
                .address(),
            source
                .signing(&DerivationLabel::issuer("e-2"))
                .unwrap()
                .address()
        );
    }
}
