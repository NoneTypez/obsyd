//! The restore commands (ADR 0032): the chosen path stays in the core, the password goes in once and appears in no
//! event, error or debug print, and the progress is a bare number.

use std::path::PathBuf;

use super::VaultStateChanged;
use super::restore::{PickedBackup, RestoreProgress, pick_with, restore_with};
use super::test_fixture::{Fixture, PASSWORD, handle, opened};
use crate::vault::{PasswordInput, RestoreReport, VaultError, VaultEvent, VaultState};

const BACKUP_PASSWORD: &str = "fictional-backup-5678";

/// A vault with a backup file made by it; the folder disappears with the fixture.
fn with_backup() -> (Fixture, PathBuf) {
    let old = opened();
    let path = old.dir().join("fictional-backup.obsyd");
    old.call(|v| {
        v.export_backup(
            &PasswordInput::new(PASSWORD.to_owned()),
            &PasswordInput::new(BACKUP_PASSWORD.to_owned()),
            &path,
        )
    })
    .0
    .expect("exports");
    (old, path)
}

fn restore(
    target: &Fixture,
    picked: &PickedBackup,
    password: &str,
) -> (Result<RestoreReport, VaultError>, Vec<VaultEvent>, Vec<u8>) {
    let mut percents = Vec::new();
    let (result, events) =
        target.call(|v| restore_with(v, picked, password.to_owned(), &mut |p| percents.push(p)));
    (result, events, percents)
}

#[test]
fn picking_holds_the_path_and_tells_the_name_and_the_size_only() {
    let (_old, path) = with_backup();
    let picked = PickedBackup::default();
    let info = pick_with(&picked, Some(path.clone()))
        .expect("picks")
        .expect("a file");
    assert_eq!(info.name, "fictional-backup");
    assert!(info.size_kb >= 1);
    assert_eq!(picked.get(), Some(path.clone()));
    let json = serde_json::to_string(&info).expect("serializes");
    assert_eq!(
        json,
        format!(
            "{{\"name\":\"fictional-backup\",\"sizeKb\":{}}}",
            info.size_kb
        )
    );
    assert!(!json.contains(path.to_str().expect("utf-8")));
}

#[test]
fn closing_the_dialog_keeps_the_earlier_choice() {
    let (_old, path) = with_backup();
    let picked = PickedBackup::default();
    pick_with(&picked, Some(path.clone())).expect("picks");
    assert_eq!(pick_with(&picked, None), Ok(None));
    assert_eq!(picked.get(), Some(path));
}

#[test]
fn a_missing_file_is_refused_and_not_held() {
    let (old, path) = with_backup();
    let picked = PickedBackup::default();
    let missing = old.dir().join("no-such-file.obsyd");
    assert_eq!(
        pick_with(&picked, Some(missing)).map(|_| ()),
        Err(VaultError::Storage)
    );
    assert_eq!(picked.get(), None);
    assert!(path.exists());
}

#[test]
fn restoring_without_a_chosen_file_is_refused() {
    let target = handle();
    let (result, events, percents) = restore(&target, &PickedBackup::default(), BACKUP_PASSWORD);
    assert_eq!(result, Err(VaultError::NotABackup));
    assert!(events.is_empty() && percents.is_empty());
}

#[test]
fn restoring_opens_the_vault_forgets_the_path_and_leaves_no_recovery_key() {
    let (_old, path) = with_backup();
    let target = handle();
    let picked = PickedBackup::default();
    pick_with(&picked, Some(path)).expect("picks");
    let (result, events, percents) = restore(&target, &picked, BACKUP_PASSWORD);
    assert_eq!(
        result,
        Ok(RestoreReport {
            profiles: 0,
            wallets: 0,
            exchange_accounts: 0
        })
    );
    assert_eq!(events, vec![VaultEvent::StateChanged(VaultState::Unlocked)]);
    assert_eq!(percents, [10, 55, 85, 100]);
    assert_eq!(picked.get(), None);
    assert_eq!(target.call(|v| v.status()).0, Ok(VaultState::Unlocked));
    assert_eq!(
        target.call(|v| v.held_recovery_key_text().map(|_| ())).0,
        Err(VaultError::NoRecoveryKey)
    );
    // the backup password is now the master password
    target
        .call(|v| {
            v.lock();
            v.unlock(&PasswordInput::new(BACKUP_PASSWORD.to_owned()))
        })
        .0
        .expect("unlocks with the backup password");
}

#[test]
fn a_wrong_password_keeps_the_path_and_leaves_the_vault_uninitialized() {
    let (_old, path) = with_backup();
    let target = handle();
    let picked = PickedBackup::default();
    pick_with(&picked, Some(path.clone())).expect("picks");
    let (result, events, percents) = restore(&target, &picked, "fictional-other-0000");
    assert_eq!(result, Err(VaultError::WrongBackupPassword));
    assert!(events.is_empty());
    assert_eq!(percents, [10]);
    assert_eq!(picked.get(), Some(path));
    assert_eq!(target.call(|v| v.status()).0, Ok(VaultState::Uninitialized));
}

#[test]
fn an_existing_vault_is_not_replaced() {
    let (_old, path) = with_backup();
    let target = opened();
    target
        .call(|v| {
            v.lock();
            Ok(())
        })
        .0
        .expect("locks");
    let picked = PickedBackup::default();
    pick_with(&picked, Some(path)).expect("picks");
    let (result, events, _) = restore(&target, &picked, BACKUP_PASSWORD);
    assert_eq!(result, Err(VaultError::AlreadyInitialized));
    assert!(events.is_empty());
}

#[test]
fn nothing_the_interface_sees_carries_the_password() {
    let (_old, path) = with_backup();
    let target = handle();
    let picked = PickedBackup::default();
    pick_with(&picked, Some(path)).expect("picks");
    let (refused, _, _) = restore(&target, &picked, "fictional-other-0000");
    let (done, events, _) = restore(&target, &picked, BACKUP_PASSWORD);
    let mut seen = vec![format!("{refused:?}"), format!("{done:?}")];
    seen.push(serde_json::to_string(&RestoreProgress { percent: 55 }).expect("serializes"));
    for event in &events {
        if let VaultEvent::StateChanged(state) = *event {
            seen.push(serde_json::to_string(&VaultStateChanged { state }).expect("serializes"));
        }
    }
    assert_eq!(seen[2], "{\"percent\":55}");
    for text in &seen {
        assert!(
            !text.contains(BACKUP_PASSWORD) && !text.contains("fictional-other-0000"),
            "{text}"
        );
    }
}
