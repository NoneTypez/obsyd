//! Architecture rules of the core, checked on the source files (docs/architecture: "Rules of dependencies").

use std::fs;
use std::path::{Path, PathBuf};

const MODULES: [&str; 8] = [
    "commands", "db", "limits", "notify", "runs", "sidecar", "signer", "vault",
];
const MAX_RUST_FILE_LINES: usize = 400;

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

#[test]
fn the_core_has_exactly_the_eight_modules_of_the_architecture() {
    let mut found: Vec<String> = fs::read_dir(src())
        .expect("source directory is readable")
        .filter_map(Result::ok)
        .filter(|entry| entry.path().is_dir())
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    found.sort();
    assert_eq!(found, MODULES);
    for module in MODULES {
        assert!(
            src().join(module).join("mod.rs").is_file(),
            "{module} has no mod.rs"
        );
    }
}

#[test]
fn both_crate_roots_forbid_unsafe_code() {
    for root in ["lib.rs", "main.rs"] {
        let text = fs::read_to_string(src().join(root)).expect("crate root is readable");
        assert!(
            text.contains("#![forbid(unsafe_code)]"),
            "{root} does not forbid unsafe code"
        );
    }
}

#[test]
fn no_source_file_uses_the_unsafe_keyword() {
    for file in rust_files(&src()) {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = text
            .lines()
            .filter(|line| {
                !line.trim_start().starts_with("//") && !line.contains("forbid(unsafe_code)")
            })
            .collect::<Vec<_>>()
            .join("\n");
        assert!(
            !code
                .split(|c: char| !c.is_alphanumeric() && c != '_')
                .any(|word| word == "unsafe"),
            "{} contains `unsafe`",
            file.display()
        );
    }
}

#[test]
fn no_rust_file_is_longer_than_the_limit() {
    let mut files = rust_files(&src());
    files.extend(rust_files(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("tests"),
    ));
    for file in files {
        let lines = fs::read_to_string(&file)
            .expect("source file is readable")
            .lines()
            .count();
        assert!(
            lines <= MAX_RUST_FILE_LINES,
            "{} has {lines} lines (limit {MAX_RUST_FILE_LINES})",
            file.display()
        );
    }
}

// ---- K01: the vault is the only module that decrypts and the only one that touches the crypto crates ----

/// What no module outside `vault` may mention: the crypto crates and the decrypting functions.
const VAULT_ONLY: [&str; 7] = [
    "argon2",
    "blake2",
    "chacha20poly1305",
    "vault::cipher",
    "vault::decrypt",
    "cipher::decrypt",
    "KeyEnvelope::unwrap",
];

fn code_lines(text: &str) -> Vec<&str> {
    text.lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect()
}

/// The names from `VAULT_ONLY` that the text uses.
fn vault_only_uses(text: &str) -> Vec<&'static str> {
    let code = code_lines(text).join("\n");
    VAULT_ONLY
        .into_iter()
        .filter(|name| code.contains(name))
        .collect()
}

fn files_outside_the_vault() -> Vec<PathBuf> {
    rust_files(&src())
        .into_iter()
        .filter(|file| !file.starts_with(src().join("vault")))
        .collect()
}

#[test]
fn the_check_for_decryption_outside_the_vault_catches_a_violation() {
    assert_eq!(
        vault_only_uses("use crate::vault::decrypt;"),
        vec!["vault::decrypt"]
    );
    assert_eq!(
        vault_only_uses("use argon2::Argon2;\nlet x = cipher::decrypt(k, a, s);"),
        vec!["argon2", "cipher::decrypt"]
    );
    assert!(vault_only_uses("use crate::vault::{Vault, SecretKind};").is_empty());
    assert!(vault_only_uses("// vault::decrypt is private").is_empty());
}

#[test]
fn no_module_outside_the_vault_decrypts_or_uses_the_crypto_crates() {
    for file in files_outside_the_vault() {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let found = vault_only_uses(&text);
        assert!(found.is_empty(), "{} uses {found:?}", file.display());
    }
}

#[test]
fn the_decrypting_functions_are_visible_inside_the_vault_only() {
    let cipher = fs::read_to_string(src().join("vault/cipher.rs")).expect("cipher.rs is readable");
    assert!(cipher.contains("pub(in crate::vault) fn decrypt("));
    assert!(!cipher.contains("pub fn decrypt"));
    let envelope =
        fs::read_to_string(src().join("vault/envelope.rs")).expect("envelope.rs is readable");
    assert!(envelope.contains("pub(super) fn unwrap("));
    let facade = fs::read_to_string(src().join("vault/mod.rs")).expect("mod.rs is readable");
    for leak in [
        "pub mod cipher",
        "pub use cipher::decrypt",
        "pub use cipher::*",
        "pub use cipher::{",
        "pub mod envelope",
    ] {
        assert!(!facade.contains(leak), "the vault facade exposes `{leak}`");
    }
    // `Sealed` is plain data (nonce and ciphertext): the database stores it. Nothing else of `cipher` leaves.
    let reexports: Vec<&str> = facade
        .lines()
        .filter(|line| line.starts_with("pub use cipher"))
        .collect();
    assert_eq!(reexports, ["pub use cipher::Sealed;"]);
    // The envelope types are plain data too (public parameters, salt, nonce, ciphertext); `unwrap` and the slot stay private.
    let envelopes: Vec<&str> = facade
        .lines()
        .filter(|line| line.starts_with("pub use envelope"))
        .collect();
    assert_eq!(envelopes, ["pub use envelope::{KeyEnvelope, KeySet};"]);
}

#[test]
fn the_vault_the_database_and_the_commands_never_print_or_log() {
    let banned = [
        "println!",
        "eprintln!",
        "print!",
        "eprint!",
        "dbg!",
        "log::",
        "tracing::",
    ];
    let mut files = rust_files(&src().join("vault"));
    files.extend(rust_files(&src().join("commands")));
    files.extend(rust_files(&src().join("db")));
    for file in files {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = code_lines(&text).join("\n");
        for name in banned {
            assert!(!code.contains(name), "{} uses {name}", file.display());
        }
    }
}

#[test]
fn secret_types_cannot_be_cloned_compared_serialized_or_displayed() {
    for (file, names) in [
        (
            "vault/secret.rs",
            &["SecretBytes", "PasswordInput", "KeyBytes"][..],
        ),
        ("vault/dbkey.rs", &["DbKey"][..]),
        (
            "vault/recovery_key.rs",
            &["RecoveryKey", "RecoveryKeyInput"][..],
        ),
    ] {
        let text = fs::read_to_string(src().join(file)).expect("source file is readable");
        no_secret_derives(&text, names);
    }
}

/// `pub struct Name` followed by something that is not part of an identifier (so `RecoveryKey` is not `RecoveryKeyInput`).
fn is_struct_line(line: &str, name: &str) -> bool {
    line.strip_prefix(&format!("pub struct {name}"))
        .is_some_and(|rest| !rest.starts_with(|c: char| c.is_alphanumeric() || c == '_'))
}

fn no_secret_derives(text: &str, names: &[&str]) {
    let lines: Vec<&str> = text.lines().collect();
    for name in names {
        let at = lines
            .iter()
            .position(|line| is_struct_line(line, name))
            .unwrap_or_else(|| panic!("no struct {name}"));
        let above = lines[..at]
            .iter()
            .rev()
            .take_while(|l| l.starts_with("#[") || l.starts_with("///"));
        for attribute in above.filter(|line| line.starts_with("#[")) {
            for derived in [
                "Clone",
                "Copy",
                "PartialEq",
                "Eq",
                "Serialize",
                "Deserialize",
                "Display",
                "Type",
            ] {
                assert!(!attribute.contains(derived), "{name} derives {derived}");
            }
        }
        for forbidden in ["Clone", "PartialEq", "Serialize", "Display"] {
            assert!(
                !text.contains(&format!("impl {forbidden} for {name}")),
                "{name} implements {forbidden}"
            );
        }
    }
}

#[test]
fn the_secret_comparison_goes_through_the_constant_time_helper() {
    let facade = fs::read_to_string(src().join("vault/mod.rs")).expect("mod.rs is readable");
    assert!(facade.contains("ct_eq(&candidate.0, &self.data_key()?.0)"));
    // K03: the authentication of a backup and the "backup password differs from the master password" test too.
    let backup = fs::read_to_string(src().join("vault/backup.rs")).expect("backup.rs is readable");
    assert!(backup.contains("ct_eq(&expected, &file.mac)"));
    assert!(backup.contains("master_password.expose().as_bytes(),"));
    let secret = fs::read_to_string(src().join("vault/secret.rs")).expect("secret.rs is readable");
    assert!(secret.contains("ConstantTimeEq"));
}

// ---- K02: SQL and rusqlite live in `db` only; the database holds no floats ----

/// What no module outside `db` may contain: the driver and the words of SQL statements.
const DB_ONLY: [&str; 8] = [
    "rusqlite",
    "SELECT ",
    "INSERT INTO",
    "CREATE TABLE",
    "PRAGMA ",
    "DELETE FROM",
    "UPDATE ",
    "VACUUM",
];

fn db_only_uses(text: &str) -> Vec<&'static str> {
    let code = code_lines(text).join("\n");
    DB_ONLY
        .into_iter()
        .filter(|name| code.contains(name))
        .collect()
}

#[test]
fn the_check_for_sql_outside_the_database_module_catches_a_violation() {
    assert_eq!(db_only_uses("use rusqlite::Connection;"), vec!["rusqlite"]);
    assert_eq!(
        db_only_uses("conn.execute(\"DELETE FROM wallets\", [])"),
        vec!["DELETE FROM"]
    );
    assert!(db_only_uses("// rusqlite is used in db only").is_empty());
    assert!(db_only_uses("use crate::db::Wallets;").is_empty());
}

#[test]
fn rusqlite_and_sql_are_used_in_the_database_module_only() {
    for file in rust_files(&src()) {
        if file.starts_with(src().join("db")) {
            continue;
        }
        let text = fs::read_to_string(&file).expect("source file is readable");
        let found = db_only_uses(&text);
        assert!(found.is_empty(), "{} uses {found:?}", file.display());
    }
}

#[test]
fn the_database_module_has_no_float_types() {
    for file in rust_files(&src().join("db")) {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = code_lines(&text).join("\n");
        let floats = code
            .split(|c: char| !c.is_alphanumeric() && c != '_')
            .any(|word| word == "f32" || word == "f64");
        assert!(!floats, "{} uses a float", file.display());
    }
}

#[test]
fn every_migration_is_a_numbered_file_listed_in_the_runner() {
    let dir = src().join("db/migrations");
    let mut names: Vec<String> = fs::read_dir(&dir)
        .expect("migrations folder is readable")
        .map(|entry| {
            entry
                .expect("entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    names.sort();
    let runner = fs::read_to_string(src().join("db/migrate.rs")).expect("migrate.rs is readable");
    for (index, name) in names.iter().enumerate() {
        assert!(
            name.starts_with(&format!("{:04}_", index + 1)),
            "{name} is out of order"
        );
        assert!(name.ends_with(".sql"));
        assert!(
            runner.contains(&format!("migrations/{name}")),
            "{name} is not in MIGRATIONS"
        );
    }
}

// ---- K03: the recovery key and the backup password stay in the vault; the vault never touches files ----

#[test]
fn the_database_module_never_sees_a_password_a_recovery_key_or_the_data_key() {
    for file in rust_files(&src().join("db")) {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = code_lines(&text).join("\n");
        for name in ["RecoveryKey", "PasswordInput", "SecretBytes", "data_key"] {
            assert!(!code.contains(name), "{} uses {name}", file.display());
        }
    }
}

#[test]
fn the_vault_module_never_touches_the_file_system() {
    // Files are the store's business (`db`); the vault hands them bytes and paths only.
    for file in rust_files(&src().join("vault")) {
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code = code_lines(&text).join("\n");
        for name in ["std::fs", "File::", "fs::read", "fs::write"] {
            assert!(!code.contains(name), "{} uses {name}", file.display());
        }
    }
}
