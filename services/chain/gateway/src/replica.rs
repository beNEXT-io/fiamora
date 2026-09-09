//! THE CURVE-TREE REPLICA, AND THE CHECK THAT MAKES IT ONE — SPEC-0004 C44.
//!
//! "It recomputes its root from its own leaves and compares it to the root the
//! chain published; on disagreement it refuses to prove and marks itself
//! unhealthy. Staleness fails loud."
//!
//! # Why a replica exists at all
//!
//! The prover cannot build a membership proof without the account curve tree,
//! and the tree lives on chain as leaves plus inner nodes. So the gateway keeps
//! its own copy. That copy is worth exactly as much as the evidence that it
//! matches — a replica nobody checks is a cache with opinions.
//!
//! C44 names the distinction the house rules otherwise forbid: this is the
//! **protocol-required, mechanically-synchronised** replica, *not* the
//! hand-maintained mirror iron rule 15 rejects. Nothing in it is maintained by a
//! human and drift is detected by the system — which is precisely what the
//! comparison below is for. Remove the comparison and it becomes the forbidden
//! thing.
//!
//! # Comparing roots honestly, and a correction to how the spike did it
//!
//! The chain does not publish a bare root. It publishes
//! `TimestampedTreeRoot { root, timestamp }`, so byte-equality of the WHOLE
//! encoding was never the question — a perfectly faithful replica would fail it,
//! because the replica has no timestamp to contribute.
//!
//! SPIKE-0001 answered that with `chain_encoding.windows(n).any(|w| w == local)`
//! — a substring search for the local root anywhere inside the published
//! encoding. **That is weaker than it looks, and this module does not do it.** A
//! substring search over a kilobyte can match at an offset that means nothing,
//! so it can report agreement by coincidence; and a check that can succeed by
//! accident is a check nobody has really watched fail.
//!
//! The fix is not a better search. It is to **stop searching**: the caller
//! decodes the published wrapper and hands over its `root` FIELD, and this
//! compares for exact equality. The metadata says the shape
//! (`pallet_confidential_assets::curve_tree::TimestampedTreeRoot`), so there is
//! nothing to hunt for — field access is both exact and immune to the wrapper
//! changing shape underneath, which a hardcoded offset would not be.

use std::time::Duration;

use thiserror::Error;

/// Why the replica cannot be trusted right now.
///
/// A typed refusal rather than a bool, because "unhealthy" without a reason
/// sends an operator to read logs. Each variant names a different thing to do.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum ReplicaFault {
    /// The recomputed root is not the published one. The replica is wrong.
    #[error(
        "replica root disagrees with the chain: recomputed {local}, chain published {chain} \
         — refusing to prove (SPEC-0004 C44)"
    )]
    #[allow(missing_docs)]
    // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    RootMismatch { local: String, chain: String },

    /// One side did not encode. Never reported as agreement.
    #[error(
        "a root did not encode: local {local_len} bytes, published {published_len} bytes \
         — refusing rather than treating an empty comparison as a match"
    )]
    RootUnreadable {
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        local_len: usize,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        published_len: usize,
    },

    /// The root is older than its perishability window (C31).
    #[error(
        "the {tree} root is {age_seconds}s old, past its {window_seconds}s window \
         — a proof built against it would be refused on submission (SPEC-0004 C31)"
    )]
    RootExpired {
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        tree: &'static str,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        age_seconds: u64,
        #[allow(missing_docs)]
        // P49 debt, allow-listed 2026-09-09 — document, then delete this line
        window_seconds: u64,
    },
}

/// Which tree, and how long its root stays usable — C31.
///
/// "The service tracks the age of the account and asset roots against their
/// windows (24 h asset, 48 h account, updates at least 10 minutes apart)."
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tree {
    /// Account curve tree. 48-hour window.
    Account,
    /// Asset curve tree. 24-hour window.
    Asset,
}

impl Tree {
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub fn name(self) -> &'static str {
        match self {
            Tree::Account => "account",
            Tree::Asset => "asset",
        }
    }

    /// The perishability window from C31, stated once.
    pub fn window(self) -> Duration {
        match self {
            Tree::Account => Duration::from_secs(48 * 60 * 60),
            Tree::Asset => Duration::from_secs(24 * 60 * 60),
        }
    }
}

/// The outcome of comparing a recomputed root against a published one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RootCheck {
    /// True only on exact equality of the two encoded roots.
    pub matches: bool,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub local_hex: String,
    #[allow(missing_docs)] // P49 debt, allow-listed 2026-09-09 — document, then delete this line
    pub chain_hex: String,
}

/// Compares a recomputed root against the root the chain published.
///
/// PURE, AND THAT IS WHAT MAKES C44 TESTABLE OFFLINE (C54). It takes bytes and
/// returns a verdict; it opens no socket and knows nothing about a node. The
/// gate replays SCALE blobs captured from the chain by hand and committed as
/// fixtures, so the property under test — *does a wrong replica get caught* — is
/// exercised without the network.
///
/// The alternative, and the reason it is refused: a mocked chain client that
/// returns whatever the replica just computed. That passes while C44 is FALSE,
/// which is the mirror iron rule 15 exists to prevent.
pub fn compare_roots(local_root: &[u8], published_root: &[u8]) -> Result<RootCheck, ReplicaFault> {
    if local_root.is_empty() || published_root.is_empty() {
        // An empty side is not "equal to an empty side" — it means one of them
        // failed to encode, and reporting that as agreement would be the worst
        // possible answer.
        return Err(ReplicaFault::RootUnreadable {
            local_len: local_root.len(),
            published_len: published_root.len(),
        });
    }

    let matches = local_root == published_root;
    let check = RootCheck {
        matches,
        local_hex: hex::encode(local_root),
        chain_hex: hex::encode(published_root),
    };

    if !matches {
        return Err(ReplicaFault::RootMismatch {
            local: check.local_hex.clone(),
            chain: check.chain_hex.clone(),
        });
    }

    Ok(check)
}

/// Whether a root is still inside its window — C31.
pub fn check_age(tree: Tree, age: Duration) -> Result<(), ReplicaFault> {
    if age > tree.window() {
        return Err(ReplicaFault::RootExpired {
            tree: tree.name(),
            age_seconds: age.as_secs(),
            window_seconds: tree.window().as_secs(),
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_a_faithful_replica() {
        let root = [0xABu8; 32];
        let check = compare_roots(&root, &root).expect("identical roots must match");
        assert!(check.matches);
    }

    #[test]
    fn refuses_one_flipped_byte() {
        // THE MUTATION C44 IS FOR. A replica that has drifted by a single leaf
        // produces a different root, and the whole point is that this is caught
        // rather than proved against.
        let local = [0xABu8; 32];
        let mut published = local;
        published[17] ^= 0x01;

        let err = compare_roots(&local, &published).expect_err("one flipped byte must refuse");
        assert!(matches!(err, ReplicaFault::RootMismatch { .. }), "{err}");
        assert!(format!("{err}").contains("refusing to prove"));
    }

    #[test]
    fn refuses_a_root_that_is_merely_a_prefix_of_the_other() {
        // THE CASE A SUBSTRING SEARCH GETS WRONG, kept as a test because it is
        // the specific weakness this module was written to remove. Under
        // `windows().any()` a local root contained anywhere inside the published
        // bytes reports agreement; under equality it does not.
        let local = [0xABu8; 32];
        let mut longer = local.to_vec();
        longer.extend_from_slice(&[0x00; 8]);

        let err = compare_roots(&local, &longer)
            .expect_err("a root that merely CONTAINS the local root is not equal to it");
        assert!(matches!(err, ReplicaFault::RootMismatch { .. }), "{err}");
    }

    #[test]
    fn refuses_rather_than_matching_two_empties() {
        // Both sides empty is the shape a failed encode takes, and `[] == []` is
        // true — so without this, a total failure to read anything would report
        // a perfect match.
        let err = compare_roots(&[], &[]).expect_err("two empty roots are not agreement");
        assert!(matches!(err, ReplicaFault::RootUnreadable { .. }), "{err}");
    }

    #[test]
    fn holds_the_c31_windows_the_spec_names() {
        assert_eq!(Tree::Account.window().as_secs(), 48 * 3600);
        assert_eq!(Tree::Asset.window().as_secs(), 24 * 3600);
    }

    #[test]
    fn refuses_a_root_past_its_window_and_admits_one_inside_it() {
        // Both directions. A window check that refused everything would pass a
        // refusal-only test and stop the service dead.
        assert!(check_age(Tree::Asset, Duration::from_secs(23 * 3600)).is_ok());
        assert!(check_age(Tree::Account, Duration::from_secs(47 * 3600)).is_ok());

        let err = check_age(Tree::Asset, Duration::from_secs(25 * 3600)).expect_err("expired");
        assert!(
            matches!(err, ReplicaFault::RootExpired { tree: "asset", .. }),
            "{err}"
        );
        assert!(check_age(Tree::Account, Duration::from_secs(49 * 3600)).is_err());
    }

    #[test]
    fn treats_the_window_boundary_as_inclusive() {
        // The off-by-one a pair of refusal tests cannot catch: a root exactly at
        // its window is still usable, and refusing it would discard a valid
        // proof every time the clock landed badly.
        assert!(check_age(Tree::Asset, Tree::Asset.window()).is_ok());
        assert!(check_age(Tree::Account, Tree::Account.window()).is_ok());
    }
}
