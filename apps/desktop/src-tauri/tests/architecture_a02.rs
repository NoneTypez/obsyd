//! A02 (ADR 0031, ADR 0029): a lock and a reset concern the vault only. Neither the vault nor the vault commands
//! know the sidecar, so locking or wiping cannot stop it.

use std::fs;
use std::path::{Path, PathBuf};

fn manifest() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

fn rust_files(dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for entry in fs::read_dir(dir).expect("source folder is readable") {
        let path = entry.expect("entry is readable").path();
        if path.is_dir() {
            files.extend(rust_files(&path));
        } else if path.extension().is_some_and(|ext| ext == "rs") {
            files.push(path);
        }
    }
    files
}

#[test]
fn the_vault_and_its_commands_do_not_name_the_sidecar() {
    let mut files = rust_files(&manifest().join("src/vault"));
    files.push(manifest().join("src/commands/vault.rs"));
    files.push(manifest().join("src/commands/recovery.rs"));
    for file in files {
        let text = fs::read_to_string(&file).expect("source file is readable");
        for line in text.lines().filter(|l| !l.trim_start().starts_with("//")) {
            assert!(
                !line.contains("sidecar") && !line.contains("Sidecar"),
                "{} names the sidecar: {line}",
                file.display()
            );
        }
    }
}

/// The one deletion outside `db` that is not a vault file: the key file the person chose for an import, deleted
/// on «Delete file» by the path the core remembered (W04, ADR 0045).
const KEY_FILE: &str = "commands/wallets/import/file.rs";

#[test]
fn only_the_db_module_deletes_the_vault_files() {
    for file in rust_files(&manifest().join("src")) {
        if file.starts_with(manifest().join("src/db"))
            || file.ends_with("commands/recovery.rs")
            || file.ends_with(KEY_FILE)
        {
            continue;
        }
        let text = fs::read_to_string(&file).expect("source file is readable");
        let code: String = text
            .split("#[cfg(test)]")
            .next()
            .unwrap_or("")
            .lines()
            .filter(|l| !l.trim_start().starts_with("//"))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(
            !code.contains("remove_file") && !code.contains("remove_dir"),
            "{} deletes files",
            file.display()
        );
    }
}
