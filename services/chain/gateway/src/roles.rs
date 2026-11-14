//! WHETHER EACH ROLE IS OPEN — what `chain-info` says after the parameters'
//! line (chain chore 7, addendum 6, C 3). Reads only.
//!
//! Spec 8002000 gates three roles on a claim: creating a confidential asset,
//! auditing and mediating (`ConfidentialAssets::RequiredClaims`, keyed by
//! `RoleKind`). The upgrade's migration installs a spec with NO trusted issuer
//! for each role — every role blocked — and Polymesh then opens them on Staging
//! and Testnet, and on Mainnet requires a claim through its KYB. This is how the
//! founder sees, on the day, which it is, before a `create_asset` is refused to
//! find out. A chain built from genesis holds the genesis config's spec
//! instead: one trusted issuer for each role where it names one (`testnet-dev`
//! names identity 1), every role blocked where it names none.
//!
//! The effective spec is resolved as the pallet resolves it
//! (`required_claim_for`, `pallets/confidential-assets/src/lib.rs` 2793–2798 at
//! Polymesh `df73b93`, 2764–2770 at `5a69307`): a role's own spec; and for the
//! MEDIATOR alone, the auditor's when the mediator has none of its own. No spec
//! at all is open (`ensure_role_claim` is a no-op); a spec with no trusted
//! issuer can be met by nobody.
//!
//! Each spec is read for a `Role` and kept beside it, and the mediator's
//! fallback finds the auditor's by its role — never by position — so the line
//! a role gets is the spec read under that role's own key.

use crate::polymesh::types::pallet_confidential_assets::RoleKind;

/// The three gated roles, in `chain-info`'s order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    /// Creating a confidential asset (`RoleKind::AssetCreator`).
    Creator,
    /// Mediating a leg; falls back to the auditor's spec when it has none.
    Mediator,
    /// Auditing an asset.
    Auditor,
}

impl Role {
    /// Every gated role, in the order `chain-info` reads and prints them.
    pub const ALL: [Role; 3] = [Role::Creator, Role::Mediator, Role::Auditor];

    /// The key the pallet keeps this role's spec under.
    pub fn kind(self) -> RoleKind {
        match self {
            Role::Creator => RoleKind::AssetCreator,
            Role::Mediator => RoleKind::Mediator,
            Role::Auditor => RoleKind::Auditor,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Role::Creator => "creator role",
            Role::Mediator => "mediator role",
            Role::Auditor => "auditor role",
        }
    }
}

/// What a role's effective spec says: `None` is no spec; `Some(n)` a spec with
/// `n` trusted issuers.
pub fn words(spec: Option<usize>) -> String {
    match spec {
        None => "open".to_string(),
        Some(0) => "blocked, no trusted issuer".to_string(),
        Some(1) => "a claim is required (1 trusted issuer)".to_string(),
        Some(n) => format!("a claim is required ({n} trusted issuers)"),
    }
}

/// The pallet's resolution: the role's own spec, or — for the mediator alone —
/// the auditor's when it has none. The `bool` says whether the auditor's was
/// used.
pub fn resolve(
    own: Option<usize>,
    auditor: Option<usize>,
    is_mediator: bool,
) -> (Option<usize>, bool) {
    match own {
        Some(n) => (Some(n), false),
        None if is_mediator => (auditor, auditor.is_some()),
        None => (None, false),
    }
}

/// One role's line, in `chain-info`'s column: the resolved words, and where the
/// mediator borrows the auditor's spec, that it does.
pub fn line(label: &str, own: Option<usize>, auditor: Option<usize>, is_mediator: bool) -> String {
    let (spec, borrowed) = resolve(own, auditor, is_mediator);
    let tail = if borrowed {
        " — the auditor's spec; the mediator has none of its own"
    } else {
        ""
    };
    format!("{label:<15}: {}{tail}", words(spec))
}

/// Every role's line, from the specs as read — each `(role, trusted issuers)`
/// pair formed where it was read, in the order read.
pub fn lines(read: &[(Role, Option<usize>)]) -> Vec<String> {
    let auditor = read
        .iter()
        .find(|(role, _)| *role == Role::Auditor)
        .and_then(|(_, spec)| *spec);
    read.iter()
        .map(|&(role, own)| line(role.label(), own, auditor, role == Role::Mediator))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// THE THREE STATES, in the words the order gave (addendum 6, C 3).
    #[test]
    fn each_state_has_its_words() {
        assert_eq!(words(None), "open");
        assert_eq!(words(Some(0)), "blocked, no trusted issuer");
        assert_eq!(words(Some(1)), "a claim is required (1 trusted issuer)");
        assert_eq!(words(Some(3)), "a claim is required (3 trusted issuers)");
    }

    /// THE PALLET'S RESOLUTION. The pair that diverges most (rule 20): a
    /// mediator with no spec of its own beside a BLOCKED auditor is blocked —
    /// the case of Polymesh removing the mediator's spec and not the auditor's —
    /// and a mediator's own spec wins over the auditor's. The auditor and the
    /// creator borrow nothing.
    #[test]
    fn the_mediator_alone_falls_back_to_the_auditors_spec() {
        assert_eq!(resolve(None, Some(0), true), (Some(0), true));
        assert_eq!(resolve(None, None, true), (None, false));
        assert_eq!(resolve(Some(1), Some(0), true), (Some(1), false));
        assert_eq!(resolve(None, Some(0), false), (None, false));
        assert_eq!(
            line("mediator role", None, Some(0), true),
            "mediator role  : blocked, no trusted issuer — the auditor's spec; the mediator has none of its own"
        );
        assert_eq!(
            line("creator role", None, Some(0), false),
            "creator role   : open"
        );
    }

    /// THE WIRING. Each role's line is the spec read under that role's own key:
    /// read out of order, every role a different state, so a line given another
    /// role's spec reads wrong (rule 20). The auditor is read neither first nor
    /// last, so a fallback found by position — either end — reads wrong too
    /// (rule 16: the decoy wins).
    #[test]
    fn each_line_is_the_spec_read_for_its_own_role() {
        let read = [
            (Role::Creator, None),
            (Role::Auditor, Some(0)),
            (Role::Mediator, None),
        ];
        assert_eq!(
            lines(&read),
            [
                "creator role   : open",
                "auditor role   : blocked, no trusted issuer",
                "mediator role  : blocked, no trusted issuer — the auditor's spec; the mediator has none of its own",
            ]
        );
        let read = [
            (Role::Mediator, Some(1)),
            (Role::Auditor, None),
            (Role::Creator, Some(2)),
        ];
        assert_eq!(
            lines(&read),
            [
                "mediator role  : a claim is required (1 trusted issuer)",
                "auditor role   : open",
                "creator role   : a claim is required (2 trusted issuers)",
            ]
        );
    }

    /// Each role is read under the pallet's key for it — the creator's is
    /// `AssetCreator`, the one whose name differs.
    #[test]
    fn each_role_reads_its_own_key() {
        assert!(matches!(Role::Creator.kind(), RoleKind::AssetCreator));
        assert!(matches!(Role::Mediator.kind(), RoleKind::Mediator));
        assert!(matches!(Role::Auditor.kind(), RoleKind::Auditor));
        assert_eq!(Role::ALL, [Role::Creator, Role::Mediator, Role::Auditor]);
    }
}
