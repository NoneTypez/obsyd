//! Criterion 1 of S05 (ADR 0101): a backup exported from the settings and restored over the same installation brings
//! back exactly the state of the export — profiles, wallets, exchange accounts and their secrets — through the real
//! command functions, on real files. Every value is fictional.

use std::fs;

use obsyd_core::commands::{BackupError, PickedBackup, replace_with, write_backup_with};
use obsyd_core::db::{NewProfile, NewWallet, WalletOrigin};
use obsyd_core::vault::{SecretBytes, SecretKind, VaultError, VaultState};

mod common;
use common::Scratch;
use common::machine::{API_SECRET, KEY_SECRET, LABEL, Machine, PASSWORD, filled, password};

const LATER_SECRET: &[u8] = b"fictional-private-key-0002";

fn labels(m: &Machine) -> Vec<String> {
    m.profiles
        .list()
        .expect("lists")
        .into_iter()
        .map(|p| p.label)
        .collect()
}

fn shown(m: &mut Machine, id: obsyd_core::vault::SecretId) -> Result<Vec<u8>, VaultError> {
    m.vault
        .reveal(id, &password(PASSWORD))
        .map(|r| r.value.expose().to_vec())
}

/// What happens after the export and must be gone after the restore: a profile, a wallet with a new key, a browser.
fn change_after_export(m: &mut Machine) -> obsyd_core::vault::SecretId {
    let profile = m
        .profiles
        .create(NewProfile {
            label: "fictional-profile-label-0002".to_owned(),
            group_id: None,
            proxy_id: None,
            notes: String::new(),
        })
        .expect("creates");
    let later = m
        .vault
        .put(
            SecretKind::PrivateKey,
            SecretBytes::new(LATER_SECRET.to_vec()),
        )
        .expect("stores");
    m.wallets
        .insert(NewWallet {
            profile_id: Some(profile.clone()),
            chain_key: "alpha".to_owned(),
            address: "fictional-address-0002".to_owned(),
            secret_id: later,
            origin: WalletOrigin::Generated,
            label: String::new(),
        })
        .expect("creates a wallet");
    fs::create_dir_all(m.paths.browsers.join(&profile).join("Default")).expect("a browser");
    later
}

#[test]
fn export_then_restore_from_the_settings_brings_back_the_same_data() {
    let scratch = Scratch::new();
    let (mut m, key_id, api_id) = filled(&scratch);
    let file = scratch.file("fictional-backup.obsyd");
    let saved = write_backup_with(&mut m.vault, &password(PASSWORD), &file).expect("exports");
    assert_eq!(saved.name, "fictional-backup");
    let wallets_at_export = m.wallets.list().expect("lists").len();
    let later = change_after_export(&mut m);
    assert_eq!(labels(&m).len(), 2);

    let picked = PickedBackup::default();
    picked.hold(file.clone());
    // A wrong backup password changes nothing and keeps the vault open.
    assert_eq!(
        replace_with(
            &mut m.vault,
            &picked,
            "fictional-other-0000".to_owned(),
            "REPLACE",
            0
        ),
        Err(BackupError::WrongBackup)
    );
    assert_eq!(labels(&m).len(), 2);
    assert_eq!(m.vault.status(), Ok(VaultState::Unlocked));

    let report =
        replace_with(&mut m.vault, &picked, PASSWORD.to_owned(), "ЗАМЕНИТЬ", 0).expect("replaces");
    assert_eq!(
        (report.profiles, report.wallets, report.exchange_accounts),
        (1, 1, 1)
    );
    assert_eq!(m.vault.status(), Ok(VaultState::Unlocked));
    assert_eq!(labels(&m), [LABEL]);
    assert_eq!(m.wallets.list().expect("lists").len(), wallets_at_export);
    assert_eq!(shown(&mut m, key_id).expect("the key is back"), KEY_SECRET);
    assert_eq!(
        shown(&mut m, api_id).expect("the API secret is back"),
        API_SECRET
    );
    assert!(
        shown(&mut m, later).is_err(),
        "a key made after the export is gone"
    );
    assert!(
        !m.paths.browsers.exists(),
        "the old profiles' browsers are gone"
    );

    // The backup's password is the master password of the restored vault.
    m.vault.lock();
    m.vault.unlock(&password(PASSWORD)).expect("unlocks");
}
