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

/// Where this binary's chain bindings came from — issue #95.
///
/// ONE VALUE NOW, and that is the point. PR 3 could report `bundled` or
/// `live-node-codegen` because the build had two paths. PR 4 signs, so the
/// doctrine bit: the metadata is a **committed artifact**, codegen always reads
/// it, and staleness is answered by the runtime preflight against the live node
/// rather than by which flag somebody built with.
///
/// Kept as a rendered field because the panel shows the version pair (C59) and
/// "where did these bindings come from" is half of what that pair means.
pub const METADATA_SOURCE: &str = "vendored-artifact";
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
            DART_REV, "76f766f732fbf290525fce663487d3c7fcc910c8",
            "the pin is on the deployed verifier's line — polymesh-dart branch dart-v0.1.0: the \
             testnet runtime pins 9df3109 (v8.1.2), and 76f766f is that commit plus two \
             wrapper-API commits (is_party, asset_id, max_amount) with nothing under dart-bp/ \
             (PR 11, R1, 22 Sep 2026; the verifier confirmed 23 Aug 2026). Building against \
             any other line produces InvalidProof against that verifier — SPEC-0004 C59."
        );
    }
}
