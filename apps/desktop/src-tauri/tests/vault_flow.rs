//! The vault as the application uses it: the production key derivation, a manual clock, no real waiting.

use obsyd_core::vault::{
    KdfPolicy, ManualClock, MemoryStore, PasswordInput, SecretBytes, SecretKind, Vault, VaultError,
    VaultEvent, VaultState,
};

mod common;
use common::Scratch;

const PASSWORD: &str = "fictional-pass-1234";
const SECRET: &[u8] = b"fictional-secret-0001";

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

#[test]
fn the_whole_life_of_a_vault_under_the_production_key_derivation() {
    let clock = ManualClock::new(1_000_000);
    let mut vault = Vault::new(MemoryStore::new(), clock.clone(), KdfPolicy::production());
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));

    vault.create(&password(PASSWORD)).expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(SECRET.to_vec()))
        .expect("stores");

    clock.advance_ms(15 * 60_000);
    assert!(
        vault
            .tick()
            .contains(&VaultEvent::StateChanged(VaultState::Locked))
    );
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::Locked)
    );

    assert_eq!(
        vault.unlock(&password("fictional-pass-9999")),
        Err(VaultError::WrongPassword)
    );
    vault.unlock(&password(PASSWORD)).expect("unlocks");

    let shown = vault.reveal(id, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), SECRET);
    assert_eq!(shown.hide_after_ms, 20_000);
    clock.advance_ms(20_000);
    assert!(vault.tick().contains(&VaultEvent::RevealExpired(id)));
}

/// K03 under the production key derivation (256 MiB Argon2id): the envelopes of the recovery key and of the backup
/// are made with the production cost and are accepted back by the floor that guards reading.
#[test]
fn the_recovery_key_and_the_backup_work_under_the_production_key_derivation() {
    use obsyd_core::db::{Paths, SqliteStore};
    use obsyd_core::vault::{RecoveryKeyInput, RestoreMode};

    let scratch = Scratch::new();
    let machine = |folder: &str| {
        let dir = scratch.file(folder);
        std::fs::create_dir_all(&dir).expect("creates");
        Vault::new(
            SqliteStore::new(Paths::in_dir(&dir)),
            ManualClock::new(1_000_000),
            KdfPolicy::production(),
        )
    };
    let backup_file = scratch.file("production.obsyd");
    let mut old = machine("old");
    let key = old
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    let id = old
        .put(SecretKind::PrivateKey, SecretBytes::new(SECRET.to_vec()))
        .expect("stores");
    old.export_backup(
        &password(PASSWORD),
        &password("fictional-backup-5678"),
        &backup_file,
    )
    .expect("exports");
    old.lock();
    let typed = RecoveryKeyInput::new(key.to_text().to_string());
    let next = old
        .recover(&typed, &password("fictional-fresh-9012"))
        .expect("recovers");
    assert_ne!(*next.to_text(), *key.to_text());
    old.lock();

    let mut fresh = machine("new");
    fresh
        .restore_backup(
            &backup_file,
            &password("fictional-backup-5678"),
            &password("fictional-third-3456"),
            RestoreMode::CleanInstall,
        )
        .expect("restores");
    let shown = fresh
        .reveal(id, &password("fictional-third-3456"))
        .expect("reveals");
    assert_eq!(shown.value.expose(), SECRET);
}
