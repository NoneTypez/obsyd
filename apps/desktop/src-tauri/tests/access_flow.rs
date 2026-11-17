//! The manual scenario of A02 (ADR 0031) on real files and the production key derivation: create, lock, unlock,
//! sign in with the recovery key, reset. Everything the person sees in the window rests on these steps.

use obsyd_core::db::{Paths, SqliteStore};
use obsyd_core::vault::{
    KdfPolicy, ManualClock, PasswordInput, RecoveryKeyInput, SecretBytes, SecretKind, Vault,
    VaultError, VaultEvent, VaultState,
};

mod common;
use common::Scratch;

const PASSWORD: &str = "fictional-pass-1234";
const NEW_PASSWORD: &str = "fictional-other-5678";
const SECRET: &[u8] = b"fictional-secret-0001";
/// 10 bytes of header and two envelopes of 1 + 89 bytes (`db/keyfile.rs`).
const KEY_FILE_LEN: usize = 190;

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn files_in(dir: &std::path::Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .expect("reads the folder")
        .map(|entry| {
            entry
                .expect("entry")
                .file_name()
                .to_string_lossy()
                .into_owned()
        })
        .collect();
    names.sort();
    names
}

#[test]
fn create_unlock_recover_and_reset_on_real_files() {
    let scratch = Scratch::new();
    let dir = scratch.file("data");
    std::fs::create_dir_all(&dir).expect("creates the data folder");
    let paths = Paths::in_dir(&dir);
    let keys_file = paths.keys.clone();
    let mut vault = Vault::new(
        SqliteStore::new(paths),
        ManualClock::new(1_000_000),
        KdfPolicy::production(),
    );

    // Step 1: create with a recovery key, then lock and unlock with the password.
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    let first_key = vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(SECRET.to_vec()))
        .expect("stores");
    assert_eq!(files_in(&dir), ["obsyd.db", "vault.keys"]);
    let created = std::fs::read(&keys_file).expect("reads the key file");
    assert_eq!(created.len(), KEY_FILE_LEN);
    vault.lock();
    assert_eq!(
        vault.unlock(&password("fictional-pass-9999")),
        Err(VaultError::WrongPassword)
    );
    vault.unlock(&password(PASSWORD)).expect("unlocks");
    vault.lock();

    // Step 2: sign in with the key as typed (lower case, spaces), set a new password, get a new key.
    let typed = first_key.to_text().to_lowercase().replace('-', " ");
    let second_key = vault
        .recover(&RecoveryKeyInput::new(typed), &password(NEW_PASSWORD))
        .expect("recovers");
    assert_ne!(*second_key.to_text(), *first_key.to_text());
    let recovered = std::fs::read(&keys_file).expect("reads the key file");
    assert_eq!(recovered.len(), KEY_FILE_LEN);
    assert_ne!(recovered, created, "both envelopes were rewritten");
    let shown = vault.reveal(id, &password(NEW_PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), SECRET, "the data survived");
    vault.lock();
    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::WrongPassword),
        "the old password is gone"
    );
    let old_key = RecoveryKeyInput::new(first_key.to_text().to_string());
    assert_eq!(
        vault.recover(&old_key, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::WrongRecoveryKey),
        "the used key is gone"
    );
    vault
        .unlock(&password(NEW_PASSWORD))
        .expect("the new password opens it");
    vault.lock();

    // Step 3: reset. An open vault is refused; a locked one leaves an empty folder and a first run.
    vault.unlock(&password(NEW_PASSWORD)).expect("unlocks");
    assert_eq!(vault.wipe(), Err(VaultError::AlreadyUnlocked));
    assert_eq!(files_in(&dir), ["obsyd.db", "vault.keys"]);
    vault.lock();
    vault.take_events();
    vault.wipe().expect("wipes");
    assert_eq!(files_in(&dir), Vec::<String>::new());
    assert_eq!(
        vault.take_events(),
        vec![VaultEvent::StateChanged(VaultState::Uninitialized)]
    );
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));

    // A new vault takes the place and knows nothing of the old one.
    vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates again");
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::UnknownSecret)
    );
}
