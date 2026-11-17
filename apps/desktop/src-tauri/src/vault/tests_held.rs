//! The just-issued recovery key held for the "Save to file" step of the first run (ADR 0030): it stays in the session
//! until the step ends or the vault locks, and nothing else can read it.

use super::*;

const PASSWORD: &str = "fictional-pass-1234";

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn created() -> (Vault<MemoryStore, ManualClock>, ManualClock, String) {
    let clock = ManualClock::new(1_000_000);
    let mut vault = Vault::new(
        MemoryStore::new(),
        clock.clone(),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    let key = vault
        .create_with_recovery_key(&PasswordInput::new(PASSWORD.to_owned()))
        .expect("creates");
    let text = key.to_text().to_string();
    vault.hold_recovery_key(key).expect("holds");
    (vault, clock, text)
}

fn held(vault: &mut Vault<MemoryStore, ManualClock>) -> Result<String, VaultError> {
    vault.held_recovery_key_text().map(|text| text.to_string())
}

#[test]
fn the_held_key_is_the_issued_one_and_can_be_read_more_than_once() {
    let (mut vault, _, text) = created();
    assert_eq!(held(&mut vault), Ok(text.clone()));
    assert_eq!(held(&mut vault), Ok(text));
}

#[test]
fn forgetting_the_key_ends_the_step() {
    let (mut vault, _, _) = created();
    vault.forget_recovery_key();
    assert_eq!(held(&mut vault), Err(VaultError::NoRecoveryKey));
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
}

#[test]
fn locking_drops_the_held_key_and_unlocking_does_not_bring_it_back() {
    let (mut vault, _, _) = created();
    vault.lock();
    assert_eq!(held(&mut vault), Err(VaultError::Locked));
    vault
        .unlock(&PasswordInput::new(PASSWORD.to_owned()))
        .expect("unlocks");
    assert_eq!(held(&mut vault), Err(VaultError::NoRecoveryKey));
}

#[test]
fn the_auto_lock_drops_the_held_key() {
    let (mut vault, clock, _) = created();
    clock.advance_ms(vault.auto_lock().millis());
    assert_eq!(held(&mut vault), Err(VaultError::Locked));
}

#[test]
fn a_locked_vault_holds_nothing() {
    let (mut vault, _, _) = created();
    vault.lock();
    let mut other = Vault::new(
        MemoryStore::new(),
        ManualClock::new(0),
        KdfPolicy::new(CHEAP, CHEAP),
    );
    let key = other
        .create_with_recovery_key(&PasswordInput::new(PASSWORD.to_owned()))
        .expect("creates");
    assert_eq!(vault.hold_recovery_key(key), Err(VaultError::Locked));
}

#[test]
fn reading_the_held_key_does_not_count_as_activity() {
    let (mut vault, clock, _) = created();
    clock.advance_ms(vault.auto_lock().millis() - 1);
    held(&mut vault).expect("still held");
    clock.advance_ms(1);
    assert_eq!(vault.status(), Ok(VaultState::Locked));
}
