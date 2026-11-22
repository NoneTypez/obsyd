//! N03 (ADR 0054): RIPEMD-160 lives in the vault next to SHA-256 (the key hash of a Bitcoin key), bech32 only in
//! the Bitcoin part of the signer (addresses from key hashes). N06 (ADR 0057): the Cosmos part of the signer writes
//! bech32 too (account addresses from the same key hashes).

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
    assert!(uses_crate("use ripemd::Ripemd160;", "ripemd"));
    assert!(uses_crate("let x = bech32::segwit::decode(s);", "bech32"));
    assert!(!uses_crate("const BECH32: &str = \"\";", "bech32"));
    assert!(!uses_crate("// bech32::segwit is the codec", "bech32"));
}

#[test]
fn only_the_vault_hashes_a_bitcoin_key() {
    let used = files_using("ripemd");
    assert!(!used.is_empty(), "the vault uses ripemd");
    for file in used {
        assert!(file.starts_with(src().join("vault")), "{}", file.display());
    }
}

#[test]
fn only_the_bitcoin_and_cosmos_signers_write_bech32() {
    let used = files_using("bech32");
    let signer = src().join("signer");
    for network in ["bitcoin", "cosmos"] {
        let dir = signer.join(network);
        assert!(
            used.iter().any(|f| f.starts_with(&dir)),
            "{network} uses bech32"
        );
    }
    for file in used {
        let allowed = ["bitcoin", "cosmos"]
            .iter()
            .any(|network| file.starts_with(signer.join(network)));
        assert!(allowed, "{}", file.display());
    }
}
