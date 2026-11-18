//! The steps a restore reports while it runs (ADR 0032): the interface turns them into the progress bar, so their
//! order and their stop on a refusal matter.

use super::tests_backup::{BACKUP_PASSWORD, NEW_PASSWORD, exported, file_path, password, vault_on};
use super::*;

fn restore_steps(backup_password: &str) -> (Vec<RestoreStep>, Result<RestoreReport, VaultError>) {
    let (shared, _) = exported();
    let mut fresh = vault_on(&shared);
    let mut steps = Vec::new();
    let result = fresh.restore_backup_with_progress(
        &file_path(),
        &password(backup_password),
        &password(NEW_PASSWORD),
        RestoreMode::CleanInstall,
        &mut |step| steps.push(step),
    );
    (steps, result)
}

#[test]
fn a_restore_reports_its_four_steps_in_order() {
    let (steps, result) = restore_steps(BACKUP_PASSWORD);
    assert!(result.is_ok());
    assert_eq!(
        steps,
        [
            RestoreStep::FileRead,
            RestoreStep::KeyOpened,
            RestoreStep::DatabaseInstalled,
            RestoreStep::Opened
        ]
    );
}

#[test]
fn a_wrong_password_stops_after_the_file_was_read() {
    let (steps, result) = restore_steps("fictional-other-0000");
    assert_eq!(result, Err(VaultError::WrongBackupPassword));
    assert_eq!(steps, [RestoreStep::FileRead]);
}
