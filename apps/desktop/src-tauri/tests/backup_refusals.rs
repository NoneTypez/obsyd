//! K03 refusals (ADR 0027): a backup that is cut, changed, of another kind or from a newer program installs
//! nothing and leaves the folder empty. Every value is fictional.

use std::fs;

use obsyd_core::db::DbError;
use obsyd_core::vault::{VaultError, VaultState};
use rusqlite::Connection;

mod common;
use common::Scratch;
use common::machine::{export, filled, folder_names, machine, restore};

#[test]
fn a_file_that_is_cut_changed_or_not_a_backup_installs_nothing() {
    let scratch = Scratch::new();
    let (mut old, _, _) = filled(&scratch);
    let file = export(&mut old, &scratch);
    let good = fs::read(&file).expect("reads");
    let database_at = 8 + 1 + 90 + 32 + 8;

    let plain = scratch.file("plain.db");
    let conn = Connection::open(&plain).expect("opens");
    conn.execute_batch("CREATE TABLE t (x TEXT)")
        .expect("fills");
    conn.close().expect("closes");

    let mut flipped_database = good.clone();
    flipped_database[database_at + 5000] ^= 1;
    let mut flipped_mac = good.clone();
    flipped_mac[8 + 1 + 90] ^= 1;
    let mut flipped_envelope = good.clone();
    flipped_envelope[8 + 1 + 40] ^= 1;
    let cases: Vec<(&str, Vec<u8>, VaultError)> = vec![
        (
            "cut",
            good[..good.len() / 2].to_vec(),
            VaultError::BackupDamaged,
        ),
        (
            "one byte short",
            good[..good.len() - 1].to_vec(),
            VaultError::BackupDamaged,
        ),
        (
            "changed database",
            flipped_database,
            VaultError::BackupDamaged,
        ),
        ("changed mac", flipped_mac, VaultError::BackupDamaged),
        (
            "changed envelope",
            flipped_envelope,
            VaultError::WrongBackupPassword,
        ),
        (
            "a plain database",
            fs::read(&plain).expect("reads"),
            VaultError::NotABackup,
        ),
        ("an empty file", Vec::new(), VaultError::NotABackup),
    ];
    for (name, bytes, expected) in cases {
        let damaged = scratch.file("damaged.obsyd");
        fs::write(&damaged, bytes).expect("writes");
        let mut fresh = machine("new", &scratch);
        assert_eq!(restore(&mut fresh, &damaged), Err(expected), "{name}");
        assert!(
            folder_names(&fresh).is_empty(),
            "{name}: nothing was written"
        );
        assert_eq!(
            fresh.vault.status(),
            Ok(VaultState::Uninitialized),
            "{name}"
        );
    }
    let mut fresh = machine("new", &scratch);
    let missing = scratch.file("missing.obsyd");
    assert_eq!(restore(&mut fresh, &missing), Err(VaultError::Storage));
}

#[test]
fn a_backup_of_a_newer_database_is_told_so_and_installs_nothing() {
    let scratch = Scratch::new();
    let (mut old, _, _) = filled(&scratch);
    old.profiles
        .create_group("fictional-group")
        .expect("touches the database");
    // pretend a later version of OBSYD made the backup: its schema version is one higher
    let latest = obsyd_core::db::latest_version(obsyd_core::db::MIGRATIONS);
    old.database
        .with(|conn| {
            conn.pragma_update(None, "user_version", i64::from(latest) + 1)
                .map_err(DbError::from)
        })
        .expect("raises the version");
    let file = export(&mut old, &scratch);

    let mut fresh = machine("new", &scratch);
    assert_eq!(
        restore(&mut fresh, &file),
        Err(VaultError::BackupFromNewerVersion)
    );
    assert!(folder_names(&fresh).is_empty());
}
