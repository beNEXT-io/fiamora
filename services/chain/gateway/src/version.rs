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
            DART_REV, "022cee37319a338b3a06e5f0eb3b2b997c83e231",
            "the pin is the verifier's own revision — polymesh-dart tag dart-v1.0.1 at \
             022cee3, which Polymesh v8.2.1 (spec 8002010) pins in its Cargo.lock at the \
             release tag v8.2.1, f304ddc (chain chore 9). Building against any other revision \
             produces InvalidProof against that verifier — SPEC-0004 C59."
        );
    }

    /// THE CONSTELLATION, NOT THE CRATE (C59; chain chore 7, the order's stop 0).
    ///
    /// The patch block names its forks by TAG since chain chore 9 (by branch
    /// before), as the node's own does, and a tag can move as a branch can, so
    /// a `cargo update` can move any of them. This reads the live resolution —
    /// the workspace's `Cargo.lock`, not a list typed beside it — and asserts
    /// that each of the four repositories resolved to exactly one revision, the
    /// one Polymesh v8.2.1's `Cargo.lock` holds at the release tag v8.2.1
    /// (f304ddc). A fork that moved is red here rather than `InvalidProof` on a
    /// walk; a repository that vanished from the lock (a patch entry dropped)
    /// is red too. polymesh-dart's `-bp` and `-common` resolve from its
    /// repository, so they are held to its one revision with it.
    ///
    /// AND THE CLIENT WITH ITS CODEGEN (chain chore 8). Each must resolve to
    /// exactly the version written below, by the rule above: a deliberate bump
    /// edits one line here, and one that was not fails. Each message says what
    /// returns below it.
    #[test]
    fn the_lockfile_resolves_the_constellation_the_verifier_was_built_with() {
        use std::collections::{BTreeMap, BTreeSet};
        const CONSTELLATION: [(&str, &str); 4] = [
            (
                "github.com/PolymeshAssociation/polymesh-dart",
                "022cee37319a338b3a06e5f0eb3b2b997c83e231",
            ),
            (
                "github.com/PolymeshAssociation/curve-trees",
                "778bb7b227b82fde871bdd3a23025489273fdf75",
            ),
            (
                "github.com/PolymeshAssociation/crypto",
                "3b095f40e5275359346a2af70860be5dce4a0d83",
            ),
            (
                "github.com/PolymeshAssociation/arkworks-algebra",
                "238087721780fc533bd04eb66d6df3ec60ac9f49",
            ),
        ];
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../Cargo.lock");
        let lock = std::fs::read_to_string(path).expect("the workspace's Cargo.lock");
        let mut resolved: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
        for line in lock.lines() {
            let Some(source) = line
                .strip_prefix("source = \"git+https://")
                .and_then(|s| s.strip_suffix('"'))
            else {
                continue;
            };
            let repository = source
                .split(['?', '#'])
                .next()
                .unwrap_or_default()
                .trim_end_matches(".git")
                .to_string();
            let revision = source.rsplit('#').next().unwrap_or_default().to_string();
            resolved.entry(repository).or_default().insert(revision);
        }
        for (repository, revision) in CONSTELLATION {
            assert_eq!(
                resolved.get(repository),
                Some(&BTreeSet::from([revision.to_string()])),
                "{repository} must resolve to {revision} alone in {path} — the revision Polymesh \
                 v8.2.1's own Cargo.lock holds at the tag v8.2.1 (f304ddc); a moved tag or branch \
                 builds a prover the verifier rejects with InvalidProof (C59)"
            );
        }

        const CLIENT: [(&str, &str, &str); 2] = [
            (
                "polymesh-api-client",
                "3.15.1",
                "below 3.15.1 the client signs every extrinsic as mortal against the BEST block, \
                 so an extrinsic dies when the chain replaces its tip — three of the walk's first \
                 ten on 14 November 2026 were accepted by the pool and never included",
            ),
            (
                "polymesh-api-codegen",
                "3.9.1",
                "below 3.9.1 the codegen drops the Compact wrapper on storage values, so \
                 SettlementLegCount, which the chain stores as Compact<u32>, is generated as a \
                 bare u32 and every live read of it fails with \"Not enough data to fill buffer\"",
            ),
        ];
        let mut versions: BTreeMap<&str, BTreeSet<&str>> = BTreeMap::new();
        let mut name = None;
        for line in lock.lines() {
            if let Some(n) = line
                .strip_prefix("name = \"")
                .and_then(|s| s.strip_suffix('"'))
            {
                name = Some(n);
            } else if let Some(v) = line
                .strip_prefix("version = \"")
                .and_then(|s| s.strip_suffix('"'))
            {
                if let Some(n) = name.take() {
                    versions.entry(n).or_default().insert(v);
                }
            }
        }
        for (package, version, below) in CLIENT {
            assert_eq!(
                versions.get(package),
                Some(&BTreeSet::from([version])),
                "{package} must resolve to {version} alone in {path}: {below} (chain chore 8)"
            );
        }
    }
}
