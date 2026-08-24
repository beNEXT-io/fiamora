//! THE VERSION PAIR — SPEC-0004 C59, and C60's rendering half.
//!
//! "Runtime specVersion and pinned DART rev shown in the panel."
//!
//! Both halves of the pair exist because either alone misdiagnoses. A DART
//! revision that does not match the deployed verifier produces `InvalidProof`;
//! a runtime whose metadata does not match what we codegen'd against produces
//! `BadProof` — "Invalid proof provided", which reads like a zero-knowledge
//! failure and is a **signature** error. SPIKE-0001 spent a day on the second
//! one. Rendering the pair is what makes the next occurrence a glance.

/// The `polymesh-dart` commit this binary was compiled against.
///
/// READ FROM `Cargo.lock` BY `build.rs`, never typed here. A constant beside
/// the dependency would be a second copy of the fact, and the copy is what keeps
/// printing after a bump — reporting a revision the binary is not running.
pub const DART_REV: &str = env!("FIAMORA_DART_REV");

/// Whether the metadata was codegen'd from a live node or taken from the bundle.
///
/// C60 wants the live node. The bundled metadata is spec 8000010 while testnet
/// runs 8001000, and signing against the stale one fails with `BadProof`.
///
/// **THIS BINARY REPORTS WHICH IT HAS**, rather than assuming, because the
/// deterministic build deliberately uses the bundle: `download_metadata` dials a
/// node inside a proc macro at COMPILE time, so a CI build with it would depend
/// on testnet liveness and would bake the result into an artefact cargo never
/// invalidates. PR 3 signs nothing, so bundled metadata is structurally
/// harmless here — and the moment anything signs, this field is what says
/// whether it was safe.
pub const METADATA_SOURCE: &str = if cfg!(feature = "live-metadata") {
    "live-node-codegen"
} else {
    "bundled"
};

#[cfg(test)]
mod tests {
    use super::*;

    /// The rev is read from the lockfile, so it must look like one.
    #[test]
    fn reports_a_resolved_git_revision() {
        assert_eq!(
            DART_REV.len(),
            40,
            "expected a full git SHA, got {DART_REV:?}"
        );
        assert!(
            DART_REV.chars().all(|c| c.is_ascii_hexdigit()),
            "expected hex, got {DART_REV:?}"
        );
    }

    /// C59's pin, asserted against the lockfile rather than against a comment.
    ///
    /// THIS IS THE ONE PLACE THE EXPECTED SHA IS WRITTEN, and it is written in a
    /// test rather than in the code that prints it — so the binary reports what
    /// it built, and the test says whether that is what we meant. A bump that
    /// was deliberate edits one line here; a bump that was not, fails.
    #[test]
    fn is_pinned_to_the_verifier_the_testnet_runs() {
        assert_eq!(
            DART_REV, "bbfb31e3b1edacb860ba87d5862437b67aac391a",
            "the deployed testnet verifier matches polymesh-dart branch dart-v0.1.0 \
             (confirmed with the Confidential Assets team, 23 Aug 2026). Building against \
             any other revision produces InvalidProof against that verifier — SPEC-0004 C59."
        );
    }
}
