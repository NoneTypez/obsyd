//! The manual scenario "restore from a backup" (A03, ADR 0032) on real files and the production key derivation: a
//! backup made by one installation, a clean folder for another, files on disk after every step. Every value is
//! fictional.

use std::fs;
use std::path::Path;

use obsyd_core::db::{Paths, SqliteStore};
use obsyd_core::vault::{
    KdfPolicy, ManualClock, PasswordInput, RecoveryKeyInput, RestoreMode, RestoreReport, Vault,
    VaultError, VaultState,
};

mod common;
use common::Scratch;
use common::machine::{
    API_SECRET, BACKUP_PASSWORD, KEY_SECRET, export, filled_with, folder_names, machine_with,
    password,
};

/// 10 bytes of header and one envelope of 1 + 89 bytes (`db/keyfile.rs`): a restored vault has no recovery key.
const KEY_FILE_LEN: usize = 100;

#[test]
fn restore_onto_a_clean_install_brings_the_data_back_and_nothing_else() {
    let scratch = Scratch::new();
    let (mut old, key_id, api_id) = filled_with(&scratch, KdfPolicy::production());
    let file = export(&mut old, &scratch);
    let bytes = fs::read(&file).expect("reads the backup");
    assert!(bytes.starts_with(b"OBSYDBAK"));
    assert!(
        !common::contains(&bytes, KEY_SECRET),
        "the backup is ciphertext"
    );
    old.vault.lock();

    // Step 1: a clean folder is a first run; a wrong password changes nothing on disk.
    let mut fresh = machine_with("new", &scratch, KdfPolicy::production());
    assert_eq!(fresh.vault.status(), Ok(VaultState::Uninitialized));
    assert_eq!(folder_names(&fresh), Vec::<String>::new());
    let wrong = fresh.vault.restore_backup(
        &file,
        &password("fictional-other-0000"),
        &password("fictional-other-0000"),
        RestoreMode::CleanInstall,
    );
    assert_eq!(wrong, Err(VaultError::WrongBackupPassword));
    assert_eq!(
        folder_names(&fresh),
        Vec::<String>::new(),
        "nothing was written"
    );
    assert_eq!(fresh.vault.status(), Ok(VaultState::Uninitialized));

    // Step 2: the right password restores; the vault is open and the folder has exactly the two files.
    let report = fresh.vault.restore_backup(
        &file,
        &password(BACKUP_PASSWORD),
        &password(BACKUP_PASSWORD),
        RestoreMode::CleanInstall,
    );
    assert_eq!(
        report,
        Ok(RestoreReport {
            profiles: 1,
            wallets: 1,
            exchange_accounts: 1
        })
    );
    assert_eq!(fresh.vault.status(), Ok(VaultState::Unlocked));
    assert_eq!(folder_names(&fresh), ["obsyd.db", "vault.keys"]);
    let keys = fs::read(&fresh.paths.keys).expect("reads the key file");
    assert_eq!(keys.len(), KEY_FILE_LEN);
    let shown = |m: &mut common::machine::Machine, id| {
        m.vault
            .reveal(id, &password(BACKUP_PASSWORD))
            .expect("reveals")
            .value
            .expose()
            .to_vec()
    };
    assert_eq!(shown(&mut fresh, key_id), KEY_SECRET);
    assert_eq!(shown(&mut fresh, api_id), API_SECRET);

    // Step 3: the backup password (the master password of the export, ADR 0101) is the master password now; a
    // password the backup was not sealed with is not; no recovery key.
    fresh.vault.lock();
    assert_eq!(
        fresh.vault.unlock(&password("fictional-other-0000")),
        Err(VaultError::WrongPassword)
    );
    fresh
        .vault
        .unlock(&password(BACKUP_PASSWORD))
        .expect("unlocks");
    fresh.vault.lock();
    let typed = RecoveryKeyInput::new("OBSYD-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA".to_owned());
    assert_eq!(
        fresh
            .vault
            .recover(&typed, &password("fictional-fresh-9012"))
            .map(|_| ()),
        Err(VaultError::NoRecoveryKey)
    );

    // Step 4: a vault that exists is never replaced, and its files stay as they were.
    let before = fs::read(&fresh.paths.keys).expect("reads");
    let again = fresh.vault.restore_backup(
        &file,
        &password(BACKUP_PASSWORD),
        &password(BACKUP_PASSWORD),
        RestoreMode::CleanInstall,
    );
    assert_eq!(again, Err(VaultError::AlreadyInitialized));
    assert_eq!(fs::read(&fresh.paths.keys).expect("reads"), before);
    assert_eq!(folder_names(&fresh), ["obsyd.db", "vault.keys"]);
}

#[test]
fn files_that_are_not_backups_leave_the_folder_empty() {
    let scratch = Scratch::new();
    let (mut old, ..) = filled_with(&scratch, KdfPolicy::production());
    let file = export(&mut old, &scratch);
    let bytes = fs::read(&file).expect("reads");
    let alien = scratch.file("alien.obsyd");
    fs::write(&alien, b"fictional text that is not a backup").expect("writes");
    let cut = scratch.file("cut.obsyd");
    fs::write(&cut, &bytes[..bytes.len() / 2]).expect("writes");

    let fresh_dir = scratch.file("clean");
    fs::create_dir_all(&fresh_dir).expect("creates");
    let mut vault = Vault::new(
        SqliteStore::new(Paths::in_dir(&fresh_dir)),
        ManualClock::new(1_000_000),
        KdfPolicy::production(),
    );
    let try_restore = |vault: &mut Vault<SqliteStore, ManualClock>, path: &Path| {
        vault.restore_backup(
            path,
            &PasswordInput::new(BACKUP_PASSWORD.to_owned()),
            &PasswordInput::new(BACKUP_PASSWORD.to_owned()),
            RestoreMode::CleanInstall,
        )
    };
    assert_eq!(try_restore(&mut vault, &alien), Err(VaultError::NotABackup));
    assert!(try_restore(&mut vault, &cut).is_err());
    assert_eq!(fs::read_dir(&fresh_dir).expect("lists").count(), 0);
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
}

/// Writes the backup that the manual run restores: `OBSYD_SAMPLE_BACKUP=/path/sample.obsyd cargo test -p obsyd-core
/// --test restore_flow -- --ignored`. Its password is `fictional-pass-1234` (the master password of its export, ADR 0101); everything inside is fictional.
#[test]
#[ignore = "writes a sample backup for the manual run"]
fn write_the_sample_backup_for_the_manual_run() {
    let target =
        std::env::var_os("OBSYD_SAMPLE_BACKUP").expect("set OBSYD_SAMPLE_BACKUP to a file path");
    let scratch = Scratch::new();
    let (mut old, ..) = filled_with(&scratch, KdfPolicy::production());
    let file = export(&mut old, &scratch);
    fs::copy(&file, &target).expect("copies the backup");
}
