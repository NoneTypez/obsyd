//! K03 end to end (ADR 0027): export, a clean install, import. The real encrypted database in scratch folders.
//! Acceptance 1: the restore brings back the same profiles, wallets and keys. Acceptance 3: a backup cannot be read
//! without the backup password, also with the stock SQLite. Every value is fictional.

use std::fs;

use obsyd_core::db::NewProfile;
use obsyd_core::vault::{RecoveryKeyInput, RestoreMode, RestoreReport, VaultError, VaultState};

mod common;
use common::machine::{
    ADDRESS, API_SECRET, BACKUP_PASSWORD, KEY_SECRET, LABEL, Machine, NEW_PASSWORD, PASSWORD,
    export, filled, folder_names, machine, password, restore,
};
use common::{PLAIN_HEADER, Scratch, StockReader, contains};

#[test]
fn export_clean_install_import_brings_back_the_same_profiles_wallets_and_keys() {
    let scratch = Scratch::new();
    let (mut old, key_id, api_id) = filled(&scratch);
    let file = export(&mut old, &scratch);
    let old_profiles = old.profiles.list().expect("lists");
    let old_wallets = old.wallets.list().expect("lists");
    old.vault.lock();

    let mut fresh = machine("new", &scratch);
    assert_eq!(fresh.vault.status(), Ok(VaultState::Uninitialized));
    let report = restore(&mut fresh, &file).expect("restores");
    assert_eq!(
        report,
        RestoreReport {
            profiles: 1,
            wallets: 1,
            exchange_accounts: 1
        }
    );
    assert_eq!(fresh.vault.status(), Ok(VaultState::Unlocked));
    assert_eq!(fresh.profiles.list().expect("lists"), old_profiles);
    assert_eq!(fresh.wallets.list().expect("lists"), old_wallets);
    let wallet = &old_wallets[0];
    assert_eq!(
        fresh
            .exchanges
            .deposit_addresses(&wallet.id)
            .map(|d| d.len()),
        Ok(1)
    );

    // the keys decrypt: the secrets are the same, under the new master password
    let shown = |m: &mut Machine, id| {
        m.vault
            .reveal(id, &password(NEW_PASSWORD))
            .expect("reveals")
            .value
            .expose()
            .to_vec()
    };
    assert_eq!(shown(&mut fresh, key_id), KEY_SECRET);
    assert_eq!(shown(&mut fresh, api_id), API_SECRET);

    // and the restored vault is an ordinary vault: it locks, unlocks, survives a restart
    fresh.vault.lock();
    drop(fresh);
    let mut again = machine("new", &scratch);
    assert_eq!(again.vault.status(), Ok(VaultState::Locked));
    again
        .vault
        .unlock(&password(NEW_PASSWORD))
        .expect("unlocks");
    assert_eq!(again.profiles.list().expect("lists"), old_profiles);
}

#[test]
fn the_old_installation_is_untouched_by_an_export() {
    let scratch = Scratch::new();
    let (mut old, key_id, _) = filled(&scratch);
    export(&mut old, &scratch);
    assert_eq!(old.vault.status(), Ok(VaultState::Unlocked));
    let shown = old
        .vault
        .reveal(key_id, &password(PASSWORD))
        .expect("reveals");
    assert_eq!(shown.value.expose(), KEY_SECRET);
    assert_eq!(old.profiles.list().map(|p| p.len()), Ok(1));
}

#[test]
fn a_backup_is_unreadable_without_the_backup_password_also_for_the_stock_sqlite() {
    let scratch = Scratch::new();
    let (mut old, _, _) = filled(&scratch);
    let file = export(&mut old, &scratch);
    let bytes = fs::read(&file).expect("reads the backup");

    assert!(!bytes.starts_with(PLAIN_HEADER));
    for visible in [
        KEY_SECRET,
        API_SECRET,
        LABEL.as_bytes(),
        ADDRESS.as_bytes(),
        PASSWORD.as_bytes(),
        BACKUP_PASSWORD.as_bytes(),
        b"profiles",
        b"CREATE TABLE",
    ] {
        assert!(!contains(&bytes, visible), "the backup shows {visible:?}");
    }

    // the stock SQLite opens neither the whole file nor the database part cut out of it
    let reader = StockReader::find();
    let (ok, printed) = reader.query(&file, "SELECT name FROM sqlite_master");
    assert!(
        !ok && printed.contains("file is not a database"),
        "{printed}"
    );
    let database_part = scratch.file("cut-out.db");
    fs::write(&database_part, &bytes[8 + 1 + 90 + 32 + 8..]).expect("writes");
    let (ok, printed) = reader.query(&database_part, "SELECT name FROM sqlite_master");
    assert!(
        !ok && printed.contains("file is not a database"),
        "{printed}"
    );
    println!(
        "stock reader: {}; answer: {}",
        reader.name(),
        printed.trim()
    );

    // the restore refuses every password but the backup password, the master password included
    for wrong in [PASSWORD, NEW_PASSWORD, "fictional-wrong-0000"] {
        let mut fresh = machine("new", &scratch);
        let result = fresh.vault.restore_backup(
            &file,
            &password(wrong),
            &password(NEW_PASSWORD),
            RestoreMode::CleanInstall,
        );
        assert_eq!(result, Err(VaultError::WrongBackupPassword), "{wrong}");
        assert!(folder_names(&fresh).is_empty(), "nothing was written");
    }
}

#[test]
fn the_used_recovery_key_is_dead_and_a_restored_vault_can_get_a_new_one() {
    let scratch = Scratch::new();
    let (mut old, _, _) = filled(&scratch);
    let first = old
        .vault
        .recovery_key_issue(&password(PASSWORD))
        .expect("issues");
    old.vault.lock();
    let typed = |text: &str| RecoveryKeyInput::new(text.to_owned());
    let second = old
        .vault
        .recover(&typed(&first.to_text()), &password(NEW_PASSWORD))
        .expect("recovers on the real database");
    old.vault.lock();
    assert_eq!(
        old.vault
            .recover(&typed(&first.to_text()), &password(PASSWORD))
            .map(|_| ()),
        Err(VaultError::WrongRecoveryKey)
    );
    old.vault
        .recover(&typed(&second.to_text()), &password(PASSWORD))
        .expect("the new key opens");
    assert_eq!(old.profiles.list().map(|p| p.len()), Ok(1));
}

#[test]
fn an_existing_vault_is_refused_unless_replacing_is_asked_for_and_replacing_restores_the_backup_state()
 {
    let scratch = Scratch::new();
    let (mut old, key_id, _) = filled(&scratch);
    let file = export(&mut old, &scratch);
    old.profiles
        .create(NewProfile {
            label: "fictional-later-profile".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("adds a profile after the backup");
    old.vault.lock();

    assert_eq!(
        restore(&mut old, &file),
        Err(VaultError::AlreadyInitialized)
    );
    old.vault
        .unlock(&password(PASSWORD))
        .expect("still the old vault");
    assert_eq!(old.profiles.list().map(|p| p.len()), Ok(2));
    old.vault.lock();

    let report = old
        .vault
        .restore_backup(
            &file,
            &password(BACKUP_PASSWORD),
            &password(NEW_PASSWORD),
            RestoreMode::ReplaceExisting,
        )
        .expect("replaces");
    assert_eq!(report.profiles, 1);
    assert_eq!(old.profiles.list().map(|p| p.len()), Ok(1));
    let shown = old
        .vault
        .reveal(key_id, &password(NEW_PASSWORD))
        .expect("reveals");
    assert_eq!(shown.value.expose(), KEY_SECRET);
    assert_eq!(folder_names(&old), ["obsyd.db", "vault.keys"]);
}
