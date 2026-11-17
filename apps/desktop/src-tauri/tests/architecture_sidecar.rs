//! Architecture rules of T00f (ADR 0028), checked on the source files: the HMAC with an exchange secret is computed
//! in the vault only, only the sidecar module starts processes, the sidecar module knows nothing of secrets, the
//! passphrase goes from the vault to the signer and nowhere else, and nothing on the way prints.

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
    found.sort();
    found
}

fn code(file: &Path) -> String {
    fs::read_to_string(file)
        .expect("source file is readable")
        .lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The names of `banned` that `text` uses.
fn uses(text: &str, banned: &[&'static str]) -> Vec<&'static str> {
    banned
        .iter()
        .copied()
        .filter(|name| text.contains(name))
        .collect()
}

/// Every file under `src` outside `module` that uses one of `banned`.
fn violations_outside(module: &str, banned: &[&'static str]) -> Vec<String> {
    rust_files(&src())
        .into_iter()
        .filter(|file| !file.starts_with(src().join(module)))
        .filter_map(|file| {
            let found = uses(&code(&file), banned);
            (!found.is_empty()).then(|| format!("{} uses {found:?}", file.display()))
        })
        .collect()
}

const HMAC_ONLY_IN_VAULT: [&str; 4] = ["hmac::", "sha2::", "Hmac<", "hmac_sha256"];
const PROCESSES_ONLY_IN_SIDECAR: [&str; 4] =
    ["process::Command", "Command::new", ".spawn()", "Stdio::"];

#[test]
fn the_checks_catch_a_violation() {
    assert_eq!(uses("use hmac::Mac;", &HMAC_ONLY_IN_VAULT), vec!["hmac::"]);
    assert_eq!(
        uses(
            "let c = Command::new(\"node\").spawn();",
            &PROCESSES_ONLY_IN_SIDECAR
        ),
        vec!["Command::new", ".spawn()"]
    );
    assert!(uses("use crate::vault::Vault;", &HMAC_ONLY_IN_VAULT).is_empty());
}

#[test]
fn the_hmac_with_an_exchange_secret_is_computed_in_the_vault_only() {
    let found = violations_outside("vault", &HMAC_ONLY_IN_VAULT);
    assert!(found.is_empty(), "{found:#?}");
    let mac = code(&src().join("vault/mac.rs"));
    assert!(mac.contains("pub(in crate::vault) fn hmac_sha256("));
    assert!(mac.contains("pub(in crate::vault) fn unpack_credentials("));
    let facade = code(&src().join("vault/mod.rs"));
    assert!(!facade.contains("pub mod mac") && !facade.contains("pub use mac"));
}

#[test]
fn only_the_sidecar_module_starts_processes() {
    let found = violations_outside("sidecar", &PROCESSES_ONLY_IN_SIDECAR);
    assert!(found.is_empty(), "{found:#?}");
}

#[test]
fn the_sidecar_module_knows_nothing_of_the_vault_the_signer_or_secrets() {
    let banned = [
        "crate::vault",
        "crate::signer",
        "SecretBytes",
        "SecretId",
        "PasswordInput",
        "exchange_mac",
        "exchange_passphrase",
    ];
    for file in rust_files(&src().join("sidecar")) {
        let found = uses(&code(&file), &banned);
        assert!(found.is_empty(), "{} uses {found:?}", file.display());
    }
}

#[test]
fn the_passphrase_goes_from_the_vault_to_the_signer_and_nowhere_else() {
    let allowed = [src().join("vault"), src().join("signer")];
    for file in rust_files(&src()) {
        if allowed.iter().any(|dir| file.starts_with(dir)) {
            continue;
        }
        let found = uses(&code(&file), &["exchange_passphrase", "exchange_mac"]);
        assert!(found.is_empty(), "{} uses {found:?}", file.display());
    }
}

#[test]
fn what_the_signer_sends_carries_no_secret_type() {
    // The types that travel over the wire hold strings only; a secret type in them would serialize it.
    let signer = code(&src().join("signer/exchange/mod.rs"));
    for name in ["pub struct WireRequest", "pub struct SignedRequest"] {
        let start = signer.find(name).unwrap_or_else(|| panic!("no {name}"));
        let body = &signer[start..start + signer[start..].find('}').expect("struct end")];
        for secret in ["SecretBytes", "SecretId", "Zeroizing", "PasswordInput"] {
            assert!(!body.contains(secret), "{name} holds {secret}");
        }
    }
}

#[test]
fn the_signer_and_the_sidecar_module_never_print_or_log() {
    let banned = [
        "println!",
        "eprintln!",
        "print!",
        "eprint!",
        "dbg!",
        "log::",
        "tracing::",
    ];
    for module in ["signer", "sidecar"] {
        for file in rust_files(&src().join(module)) {
            let found = uses(&code(&file), &banned);
            assert!(found.is_empty(), "{} uses {found:?}", file.display());
        }
    }
}
