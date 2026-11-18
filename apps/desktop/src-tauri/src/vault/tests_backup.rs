//! Export and restore at the level of the vault (ADR 0027), on a store double that keeps the backup files in memory
//! and writes down what it was asked to install. Cheap key derivation, a manual clock.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
pub(super) const BACKUP_PASSWORD: &str = "fictional-backup-5678";
pub(super) const NEW_PASSWORD: &str = "fictional-fresh-9012";
const DATABASE: &[u8] = b"fictional snapshot of an encrypted database";

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

pub(super) fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

pub(super) fn file_path() -> PathBuf {
    PathBuf::from("fictional/backup.obsyd")
}

type Files = Arc<Mutex<HashMap<PathBuf, BackupFile>>>;
type Installed = Arc<Mutex<Vec<(Vec<u8>, String, RestoreMode)>>>;
type Opened = Arc<Mutex<Vec<String>>>;

/// The shared view of what the store double did, so a test can look at it after the vault took the store.
#[derive(Clone, Default)]
pub(super) struct Shared {
    files: Files,
    installed: Installed,
    opened: Opened,
    install_error: Arc<Mutex<Option<VaultError>>>,
}

pub(super) struct BackupStore {
    inner: MemoryStore,
    shared: Shared,
}

impl SecretStore for BackupStore {
    fn open(&mut self, key: &DbKey, _mode: OpenMode) -> Result<(), VaultError> {
        let text = key.pragma_value().to_string();
        self.shared.opened.lock().expect("log").push(text);
        Ok(())
    }

    fn load_keys(&self) -> Result<Option<KeySet>, VaultError> {
        self.inner.load_keys()
    }

    fn save_keys(&mut self, keys: KeySet) -> Result<(), VaultError> {
        self.inner.save_keys(keys)
    }

    fn allocate_id(&mut self) -> Result<SecretId, VaultError> {
        self.inner.allocate_id()
    }

    fn put(&mut self, record: EncryptedRecord) -> Result<(), VaultError> {
        self.inner.put(record)
    }

    fn get(&self, id: SecretId) -> Result<Option<EncryptedRecord>, VaultError> {
        self.inner.get(id)
    }

    fn snapshot(&self) -> Result<Vec<u8>, VaultError> {
        Ok(DATABASE.to_vec())
    }

    fn write_backup(&self, path: &Path, file: &BackupFile) -> Result<(), VaultError> {
        self.shared
            .files
            .lock()
            .expect("files")
            .insert(path.to_path_buf(), file.clone());
        Ok(())
    }

    fn read_backup(&self, path: &Path) -> Result<BackupFile, VaultError> {
        let files = self.shared.files.lock().expect("files");
        files.get(path).cloned().ok_or(VaultError::NotABackup)
    }

    fn install_database(
        &mut self,
        database: &[u8],
        key: &DbKey,
        mode: RestoreMode,
    ) -> Result<RestoreReport, VaultError> {
        if let Some(error) = self.shared.install_error.lock().expect("flag").clone() {
            return Err(error);
        }
        self.shared.installed.lock().expect("log").push((
            database.to_vec(),
            key.pragma_value().to_string(),
            mode,
        ));
        Ok(RestoreReport {
            profiles: 3,
            wallets: 5,
            exchange_accounts: 2,
        })
    }
}

pub(super) type TestVault = Vault<BackupStore, ManualClock>;

pub(super) fn vault_on(shared: &Shared) -> TestVault {
    let store = BackupStore {
        inner: MemoryStore::new(),
        shared: shared.clone(),
    };
    Vault::new(
        store,
        ManualClock::new(1_000_000),
        KdfPolicy::new(CHEAP, CHEAP),
    )
}

/// A vault that has been created, with a backup made at `file_path()`.
pub(super) fn exported() -> (Shared, TestVault) {
    let shared = Shared::default();
    let mut vault = vault_on(&shared);
    vault.create(&password(PASSWORD)).expect("creates");
    vault
        .export_backup(
            &password(PASSWORD),
            &password(BACKUP_PASSWORD),
            &file_path(),
        )
        .expect("exports");
    (shared, vault)
}

fn restore(
    vault: &mut TestVault,
    backup_password: &str,
    mode: RestoreMode,
) -> Result<RestoreReport, VaultError> {
    vault.restore_backup(
        &file_path(),
        &password(backup_password),
        &password(NEW_PASSWORD),
        mode,
    )
}

#[test]
fn an_export_needs_an_open_vault_the_master_password_and_a_good_separate_backup_password() {
    let shared = Shared::default();
    let mut vault = vault_on(&shared);
    vault.create(&password(PASSWORD)).expect("creates");
    let attempts = [
        (PASSWORD, "short1", VaultError::PasswordTooShort),
        (
            PASSWORD,
            "fictional-letters-only",
            VaultError::PasswordNeedsLettersAndDigits,
        ),
        (
            "fictional-pass-9999",
            BACKUP_PASSWORD,
            VaultError::WrongPassword,
        ),
        (PASSWORD, PASSWORD, VaultError::BackupPasswordSameAsMaster),
    ];
    for (master, backup, expected) in attempts {
        let result = vault.export_backup(&password(master), &password(backup), &file_path());
        assert_eq!(result, Err(expected), "{backup}");
    }
    vault.lock();
    assert_eq!(
        vault.export_backup(
            &password(PASSWORD),
            &password(BACKUP_PASSWORD),
            &file_path()
        ),
        Err(VaultError::Locked)
    );
    assert!(shared.files.lock().expect("files").is_empty());
}

#[test]
fn an_export_writes_the_snapshot_under_an_envelope_that_only_the_backup_password_opens() {
    let (shared, _) = exported();
    let files = shared.files.lock().expect("files");
    let file = files.get(&file_path()).expect("written");
    assert_eq!(file.database, DATABASE);
    // the envelope has the shape of every envelope and does not hold the passwords
    assert_eq!(file.envelope.wrapped.ciphertext.len(), 48);
    let shown = format!("{file:?}");
    assert!(!shown.contains(PASSWORD) && !shown.contains(BACKUP_PASSWORD));
}

#[test]
fn a_backup_restores_into_a_clean_install_with_the_same_data_key_and_a_new_password() {
    let (shared, _) = exported();
    let on_new_machine = Shared {
        files: shared.files.clone(),
        ..Shared::default()
    };
    let mut fresh = vault_on(&on_new_machine);
    let report = restore(&mut fresh, BACKUP_PASSWORD, RestoreMode::CleanInstall).expect("restores");
    assert_eq!(
        report,
        RestoreReport {
            profiles: 3,
            wallets: 5,
            exchange_accounts: 2
        }
    );
    assert_eq!(fresh.status(), Ok(VaultState::Unlocked));

    // the same data key means the same database key on both machines
    let first_machine_key = shared.opened.lock().expect("log")[0].clone();
    let installed = on_new_machine.installed.lock().expect("log");
    assert_eq!(installed.len(), 1);
    assert_eq!(installed[0].0, DATABASE);
    assert_eq!(installed[0].1, first_machine_key);
    assert_eq!(installed[0].2, RestoreMode::CleanInstall);
    assert_eq!(
        on_new_machine.opened.lock().expect("log")[0],
        first_machine_key
    );
    drop(installed);

    let keys = fresh.store_mut().load_keys().expect("loads").expect("keys");
    assert!(keys.recovery.is_none(), "no recovery key is carried over");
    fresh.lock();
    fresh
        .unlock(&password(NEW_PASSWORD))
        .expect("the new password");
    fresh.lock();
    assert_eq!(
        fresh.unlock(&password(BACKUP_PASSWORD)),
        Err(VaultError::WrongPassword),
        "the backup password is not the master password"
    );
}

#[test]
fn the_wrong_backup_password_or_a_changed_envelope_is_one_refusal_and_installs_nothing() {
    let (shared, _) = exported();
    let target = Shared {
        files: shared.files.clone(),
        ..Shared::default()
    };
    let mut fresh = vault_on(&target);
    assert_eq!(
        restore(
            &mut fresh,
            "fictional-wrong-0000",
            RestoreMode::CleanInstall
        ),
        Err(VaultError::WrongBackupPassword)
    );
    shared
        .files
        .lock()
        .expect("files")
        .get_mut(&file_path())
        .expect("file")
        .envelope
        .wrapped
        .ciphertext[0] ^= 1;
    assert_eq!(
        restore(&mut fresh, BACKUP_PASSWORD, RestoreMode::CleanInstall),
        Err(VaultError::WrongBackupPassword)
    );
    assert!(target.installed.lock().expect("log").is_empty());
    assert_eq!(fresh.status(), Ok(VaultState::Uninitialized));
}

#[test]
fn a_changed_or_cut_database_fails_the_mac_even_with_the_right_password() {
    for damage in [
        |file: &mut BackupFile| file.database[4] ^= 1,
        |file: &mut BackupFile| {
            file.database.pop();
        },
        |file: &mut BackupFile| file.mac[0] ^= 1,
    ] {
        let (shared, _) = exported();
        damage(
            shared
                .files
                .lock()
                .expect("files")
                .get_mut(&file_path())
                .expect("file"),
        );
        let target = Shared {
            files: shared.files.clone(),
            ..Shared::default()
        };
        let mut fresh = vault_on(&target);
        assert_eq!(
            restore(&mut fresh, BACKUP_PASSWORD, RestoreMode::CleanInstall),
            Err(VaultError::BackupDamaged)
        );
        assert!(target.installed.lock().expect("log").is_empty());
    }
}

#[test]
fn a_file_that_is_not_a_backup_and_errors_of_the_database_come_through_as_they_are() {
    let (shared, _) = exported();
    let target = Shared {
        files: shared.files.clone(),
        ..Shared::default()
    };
    let mut fresh = vault_on(&target);
    let missing = fresh.restore_backup(
        Path::new("fictional/other.obsyd"),
        &password(BACKUP_PASSWORD),
        &password(NEW_PASSWORD),
        RestoreMode::CleanInstall,
    );
    assert_eq!(missing, Err(VaultError::NotABackup));
    for error in [
        VaultError::BackupFromNewerVersion,
        VaultError::BackupDamaged,
    ] {
        *target.install_error.lock().expect("flag") = Some(error.clone());
        assert_eq!(
            restore(&mut fresh, BACKUP_PASSWORD, RestoreMode::CleanInstall),
            Err(error)
        );
        assert_eq!(
            fresh.status(),
            Ok(VaultState::Uninitialized),
            "no keys saved"
        );
    }
}

#[test]
fn an_existing_vault_is_refused_by_default_and_replaced_only_when_asked() {
    let (shared, mut vault) = exported();
    vault.lock();
    assert_eq!(
        restore(&mut vault, BACKUP_PASSWORD, RestoreMode::CleanInstall),
        Err(VaultError::AlreadyInitialized)
    );
    assert!(shared.installed.lock().expect("log").is_empty());

    restore(&mut vault, BACKUP_PASSWORD, RestoreMode::ReplaceExisting).expect("replaces");
    assert_eq!(
        shared.installed.lock().expect("log")[0].2,
        RestoreMode::ReplaceExisting
    );
    vault.lock();
    vault.unlock(&password(NEW_PASSWORD)).expect("new password");
    assert_eq!(
        restore(&mut vault, BACKUP_PASSWORD, RestoreMode::ReplaceExisting),
        Err(VaultError::AlreadyUnlocked),
        "an open vault is never replaced"
    );
}

#[test]
fn the_new_password_must_follow_the_policy_before_anything_is_done() {
    let (shared, _) = exported();
    let target = Shared {
        files: shared.files.clone(),
        ..Shared::default()
    };
    let mut fresh = vault_on(&target);
    let result = fresh.restore_backup(
        &file_path(),
        &password(BACKUP_PASSWORD),
        &password("short1"),
        RestoreMode::CleanInstall,
    );
    assert_eq!(result, Err(VaultError::PasswordTooShort));
    assert!(target.installed.lock().expect("log").is_empty());
}
