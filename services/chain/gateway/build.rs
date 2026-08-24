//! Reads the DART revision ACTUALLY BUILT out of `Cargo.lock` — SPEC-0004 C59.
//!
//! C59 says the pinned revision is rendered (and C60 that the version pair is).
//! The obvious way to do that is a `const DART_REV: &str = "bbfb31e3…"` beside
//! the dependency — and that is a hand-maintained copy of a fact the build
//! already knows, which iron rule 15 forbids for exactly the reason it matters
//! here: the copy would keep printing the old SHA after somebody bumped the
//! dependency, and the version pair a mismatch is diagnosed from would be a lie.
//!
//! So the revision is READ FROM THE LOCKFILE at build time. It cannot disagree
//! with what was compiled, because it *is* what was compiled.
//!
//! Cargo re-runs this when the lockfile changes, and only then.

use std::path::PathBuf;

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    // The lockfile lives at the workspace root, one level up from this member.
    let lock = manifest
        .parent()
        .expect("member has a workspace parent")
        .join("Cargo.lock");

    println!("cargo:rerun-if-changed={}", lock.display());

    let rev = std::fs::read_to_string(&lock)
        .ok()
        .and_then(|text| dart_rev(&text))
        // A build before the first resolve has no lockfile. Marked as unknown
        // rather than defaulted to the expected SHA: a default would be the
        // hand-maintained copy this file exists to avoid, and it would print
        // confidently while knowing nothing.
        .unwrap_or_else(|| "unknown".to_string());

    println!("cargo:rustc-env=FIAMORA_DART_REV={rev}");
}

/// Extracts the `polymesh-dart` git revision from a `Cargo.lock`.
///
/// Cargo writes the source as
/// `source = "git+https://github.com/…/polymesh-dart?rev=<sha>#<sha>"`, so the
/// fragment after `#` is the resolved commit. Parsed rather than regexed
/// because the fragment is the authoritative field: a `rev=` query can name a
/// tag or a short SHA, while the fragment is always the full resolved commit.
fn dart_rev(lockfile: &str) -> Option<String> {
    let mut in_package = false;
    for line in lockfile.lines() {
        let line = line.trim();
        if line == "[[package]]" {
            in_package = false;
            continue;
        }
        if line == r#"name = "polymesh-dart""# {
            in_package = true;
            continue;
        }
        if in_package {
            if let Some(source) = line.strip_prefix("source = ") {
                return source
                    .trim_matches('"')
                    .rsplit_once('#')
                    .map(|(_, sha)| sha.to_string());
            }
        }
    }
    None
}
