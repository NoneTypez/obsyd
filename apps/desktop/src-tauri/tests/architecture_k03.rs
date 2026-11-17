//! K03 architecture rules (ADR 0027): the recovery key and the backup password stay in the vault, and the vault
//! never touches files. Split out of `architecture.rs` to keep it under the file limit.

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

fn code_lines(text: &str) -> Vec<&str> {
    text.lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect()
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
