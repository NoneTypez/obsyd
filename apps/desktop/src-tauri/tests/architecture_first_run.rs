//! A01 (ADR 0030): only the core opens system file dialogs. The window gets no `dialog:*` permission, and the
//! dialog crate is used by the commands that open a dialog (the key file, the backup file) and the plugin
//! registration only.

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
fn the_dialog_crate_is_used_by_the_dialog_commands_and_the_plugin_registration_only() {
    // The recovery key file (A01, ADR 0030), the backup file (A03, ADR 0032), the export place (O01, ADR 0033),
    // the key file of an import (W04, ADR 0045), the CSV file of deposit addresses (E05, ADR 0063), the plugin folder
    // (PL04, ADR 0083), the settings' backup export (S05, ADR 0101) and the registration.
    let allowed = [
        manifest().join("src/commands/exchanges/address_commands.rs"),
        manifest().join("src/commands/export/mod.rs"),
        manifest().join("src/commands/plugins/window/commands.rs"),
        manifest().join("src/commands/recovery.rs"),
        manifest().join("src/commands/restore.rs"),
        manifest().join("src/commands/settings/backup.rs"),
        manifest().join("src/commands/wallets/import/commands.rs"),
        manifest().join("src/lib.rs"),
    ];
    let mut users: Vec<PathBuf> = rust_files(&manifest().join("src"))
        .into_iter()
        .filter(|file| {
            let text = fs::read_to_string(file).expect("source file is readable");
            text.contains("tauri_plugin_dialog")
        })
        .collect();
    users.sort();
    assert_eq!(users, allowed.to_vec());
}

#[test]
fn the_window_has_no_dialog_or_file_system_permission() {
    for entry in fs::read_dir(manifest().join("capabilities")).expect("capabilities are readable") {
        let path = entry.expect("entry is readable").path();
        let text = fs::read_to_string(&path).expect("capability is readable");
        for banned in ["dialog:", "fs:"] {
            assert!(!text.contains(banned), "{} grants {banned}", path.display());
        }
    }
}

#[test]
fn the_issued_key_can_be_sent_once_but_not_copied_compared_or_printed() {
    let text = fs::read_to_string(manifest().join("src/commands/recovery.rs")).expect("readable");
    let lines: Vec<&str> = text.lines().collect();
    let at = lines
        .iter()
        .position(|line| line.starts_with("pub struct IssuedRecoveryKey "))
        .expect("the struct");
    assert_eq!(lines[at - 1], "#[derive(Type)]");
    for forbidden in ["Clone", "PartialEq", "Display"] {
        assert!(!text.contains(&format!("impl {forbidden} for IssuedRecoveryKey")));
    }
    assert!(text.contains("impl fmt::Debug for IssuedRecoveryKey"));
    assert!(text.contains("value: Zeroizing<String>,"));
}
