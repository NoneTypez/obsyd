//! Changing the master password (S04, ADR 0100): the password envelope is wrapped again over the same data key, so
//! the records stay readable, the old password stops opening the vault and the recovery key keeps working.

use super::super::*;

const PASSWORD: &str = "fictional-pass-1234";
const NEW_PASSWORD: &str = "fictional-other-5678";
const MARKER: &[u8] = b"fictional-secret-0002";

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

type TestVault = Vault<MemoryStore, ManualClock>;

fn open_vault() -> (TestVault, RecoveryKey, SecretId) {
    let mut vault = Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000_000),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    let key = vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(MARKER.to_vec()))
        .expect("stores");
    (vault, key, id)
}

#[test]
fn a_changed_password_opens_the_vault_and_the_old_one_does_not() {
    let (mut vault, key, id) = open_vault();
    let before = vault.store_mut().load_keys().expect("loads").expect("keys");
    vault
        .change_password(&password(PASSWORD), &password(NEW_PASSWORD))
        .expect("changes");
    assert_eq!(vault.status(), Ok(VaultState::Unlocked), "stays open");
    let after = vault.store_mut().load_keys().expect("loads").expect("keys");
    assert_ne!(after.password, before.password, "a new password envelope");
    assert_eq!(
        after.recovery, before.recovery,
        "the recovery envelope stays"
    );
    vault.lock();

    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::WrongPassword)
    );
    vault.unlock(&password(NEW_PASSWORD)).expect("new password");
    let shown = vault.reveal(id, &password(NEW_PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), MARKER);
    vault.lock();
    vault
        .recover(
            &RecoveryKeyInput::new(key.to_text().to_string()),
            &password(PASSWORD),
        )
        .expect("the recovery key still works");
}

#[test]
fn a_wrong_current_password_or_a_weak_new_one_changes_nothing() {
    let (mut vault, _, _) = open_vault();
    let before = vault.store_mut().load_keys().expect("loads").expect("keys");
    assert_eq!(
        vault.change_password(&password("fictional-pass-9999"), &password(NEW_PASSWORD)),
        Err(VaultError::WrongPassword)
    );
    assert_eq!(
        vault.change_password(&password(PASSWORD), &password("short1")),
        Err(VaultError::PasswordTooShort)
    );
    let after = vault.store_mut().load_keys().expect("loads").expect("keys");
    assert_eq!(after.password, before.password);
    vault.lock();
    assert_eq!(
        vault.change_password(&password(PASSWORD), &password(NEW_PASSWORD)),
        Err(VaultError::Locked)
    );
    vault
        .unlock(&password(PASSWORD))
        .expect("the old password stays");
}
