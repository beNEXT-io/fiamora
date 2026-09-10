//! P49 — `missing_docs` IS DENIED, AND THE DEBT CAN ONLY SHRINK (Checkpoint D · 26).
//!
//! `#![deny(missing_docs)]` sits at the crate root: a public item with no doc
//! does not compile — the lint that would have caught cfcdc52. The 158 sites
//! (173 items) that had no doc on the day the lint landed are allow-listed one
//! by one, each attribute carrying the same dated marker, and this test holds
//! that list to a table that can only go DOWN: documenting an item means
//! deleting its marker, and the table's number for that file is then lowered.
//! A new undocumented item cannot hide behind an old marker, because the
//! count per file would rise; a bare allow with no marker is refused outright.
//!
//! Read from the live source (rule 15), never from a copy of it.
use std::collections::BTreeMap;
use std::path::Path;

const ALLOW: &str = "#[allow(missing_docs)]";
const MARKER: &str = "// P49 debt, allow-listed 2026-09-09";

/// THE DATED ALLOW-LIST, as counted on 2026-09-09. Lower a number when you
/// document an item; never raise one.
const DEBT_ON_2026_09_09: &[(&str, usize)] = &[
    ("boot.rs", 4),
    ("burst.rs", 32),
    ("chain.rs", 22),
    ("config.rs", 1),
    ("db.rs", 1),
    ("identity.rs", 1),
    ("interpret.rs", 13),
    ("jobs.rs", 5),
    ("keys.rs", 1),
    ("metadata.rs", 10),
    ("prover_state.rs", 18),
    ("reconcile.rs", 19),
    ("replica.rs", 9),
    ("watcher.rs", 22),
];

/// The allows in one file, classified. `Marked` carries the dated comment on
/// its own line or the next (rustfmt moves a trailing comment down when the
/// attribute follows another attribute); `Wrapper` is lib.rs's one allow on the
/// module that contains the generated code; `Bare` is anything else.
#[derive(Debug, PartialEq, Eq)]
enum Allow {
    Marked,
    Wrapper,
    Bare,
}

fn allows(file: &str, text: &str) -> Vec<(usize, Allow)> {
    let lines: Vec<&str> = text.lines().collect();
    let mut out = Vec::new();
    for (n, line) in lines.iter().enumerate() {
        let t = line.trim();
        if !t.starts_with(ALLOW) {
            continue;
        }
        let next = lines.get(n + 1).map(|l| l.trim()).unwrap_or("");
        let kind = if t.contains(MARKER) || next.starts_with(MARKER) {
            Allow::Marked
        } else if file == "lib.rs" && next.starts_with("mod generated") {
            Allow::Wrapper
        } else {
            Allow::Bare
        };
        out.push((n + 1, kind));
    }
    out
}

fn sources() -> BTreeMap<String, String> {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut out = BTreeMap::new();
    for entry in std::fs::read_dir(&dir).expect("read src") {
        let path = entry.expect("entry").path();
        if path.extension().and_then(|s| s.to_str()) == Some("rs") {
            let name = path.file_name().unwrap().to_string_lossy().to_string();
            out.insert(name, std::fs::read_to_string(&path).expect("read"));
        }
    }
    assert!(out.len() > 10, "the source scan found almost nothing");
    out
}

#[test]
fn the_lint_is_denied_at_the_crate_root() {
    let lib = &sources()["lib.rs"];
    assert!(
        lib.lines().any(|l| l.trim() == "#![deny(missing_docs)]"),
        "lib.rs must carry `#![deny(missing_docs)]` — P49"
    );
}

/// Every `allow(missing_docs)` in the crate is either the dated debt marker or
/// the one wrapper around the generated module. A bare allow is a new way to
/// skip the lint, and the ratchet would not see it.
#[test]
fn every_allow_is_the_dated_marker_or_the_generated_wrapper() {
    let mut wrappers = 0usize;
    for (file, text) in sources() {
        for (line, kind) in allows(&file, &text) {
            assert!(
                kind != Allow::Bare,
                "{file}:{line} — an allow(missing_docs) that is neither the dated debt marker \
                 nor the generated module's wrapper"
            );
            if kind == Allow::Wrapper {
                wrappers += 1;
            }
        }
    }
    assert_eq!(wrappers, 1, "exactly one generated-module wrapper");
}

/// THE RATCHET: per file, the markers present are at most the table's number.
#[test]
fn the_allow_list_can_only_shrink() {
    let table: BTreeMap<&str, usize> = DEBT_ON_2026_09_09.iter().copied().collect();
    let mut total = 0usize;
    for (file, text) in sources() {
        let present = allows(&file, &text)
            .iter()
            .filter(|(_, kind)| *kind == Allow::Marked)
            .count();
        total += present;
        let allowed = table.get(file.as_str()).copied().unwrap_or(0);
        assert!(
            present <= allowed,
            "{file} carries {present} P49 debt markers and the dated table allows {allowed} — \
             the list only shrinks; document the item, or it is a new debt and the build must fail"
        );
    }
    let ceiling: usize = table.values().sum();
    assert!(
        total <= ceiling,
        "{total} markers against a ceiling of {ceiling}"
    );
    assert!(
        total > 0 || ceiling == 0,
        "the scan found no markers at all — is it reading src?"
    );
}
