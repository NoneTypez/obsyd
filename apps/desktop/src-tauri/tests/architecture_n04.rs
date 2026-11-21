//! N04 (ADR 0055): Ed25519 lives in the vault only (the public key of a Solana key); the signer writes addresses
//! from public keys and never touches the curve.

use std::fs;
use std::path::{Path, PathBuf};

fn src() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for entry in fs::read_dir(dir).expect("source directory is readable") {
        let path = entry.expect("directory entry is readable").path();
        if path.is_dir() {
            found.extend(rust_files(&path));
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            found.push(path);
        }
    }
    found
}

/// Whether the code (comments left out) names the crate as a path root: `name::` not glued to a longer word.
fn uses_crate(text: &str, name: &str) -> bool {
    let needle = format!("{name}::");
    text.lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .any(|line| {
            line.match_indices(&needle).any(|(at, _)| {
                !line[..at]
                    .chars()
                    .next_back()
                    .is_some_and(|c| c.is_alphanumeric() || c == '_')
            })
        })
}

fn files_using(name: &str) -> Vec<PathBuf> {
    rust_files(&src())
        .into_iter()
        .filter(|file| uses_crate(&fs::read_to_string(file).expect("readable"), name))
        .collect()
}

#[test]
fn the_check_sees_a_crate_path() {
    assert!(uses_crate(
        "use ed25519_dalek::SigningKey;",
        "ed25519_dalek"
    ));
    assert!(!uses_crate(
        "// ed25519_dalek::SigningKey derives it",
        "ed25519_dalek"
    ));
    assert!(!uses_crate("let my_ed25519_dalek::x = 1;", "ed25519_dalek"));
}

#[test]
fn only_the_vault_holds_the_ed25519_curve() {
    for name in ["ed25519_dalek", "curve25519_dalek", "ed25519"] {
        for file in files_using(name) {
            assert!(
                file.starts_with(src().join("vault")),
                "{name}: {}",
                file.display()
            );
        }
    }
    assert!(
        !files_using("ed25519_dalek").is_empty(),
        "the vault uses ed25519_dalek"
    );
}
