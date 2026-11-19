//! N01 (ADR 0036): the curve crate lives only in the vault (where private keys are), Keccak only in the EVM
//! part of the signer (addresses from public keys).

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
fn the_crate_check_sees_a_use_and_ignores_comments() {
    assert!(uses_crate("use k256::SecretKey;", "k256"));
    assert!(!uses_crate("// k256::SecretKey is the curve", "k256"));
    assert!(!uses_crate("use crate::vault::EvmKey;", "k256"));
    assert!(!uses_crate("let d = Keccak256::digest(b);", "k256"));
    assert!(uses_crate("let p = k256::elliptic_curve::Error;", "k256"));
}

#[test]
fn only_the_vault_uses_the_curve_crate() {
    let used = files_using("k256");
    assert!(!used.is_empty(), "the vault uses k256");
    for file in used {
        assert!(file.starts_with(src().join("vault")), "{}", file.display());
    }
}

#[test]
fn only_the_evm_signer_uses_keccak() {
    let used = files_using("sha3");
    assert!(!used.is_empty(), "the EVM signer uses sha3");
    for file in used {
        assert!(
            file.starts_with(src().join("signer").join("evm")),
            "{}",
            file.display()
        );
    }
}
