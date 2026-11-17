//! Resetting the vault (ADR 0031): only a locked vault is wiped, the state goes back to the first run, and the
//! same place takes a new vault afterwards. Cheap key derivation, an in-memory store and a manual clock.

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

type TestVault = Vault<MemoryStore, ManualClock>;

fn new_vault() -> TestVault {
    Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000_000),
        KdfPolicy::new(CHEAP, CHEAP),
    )
}

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn locked_vault() -> TestVault {
    let mut vault = new_vault();
    vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    vault
        .put(
            SecretKind::PrivateKey,
            SecretBytes::new(b"fictional".to_vec()),
        )
        .expect("stores");
    vault.lock();
    vault.take_events();
    vault
}

#[test]
fn wiping_a_locked_vault_returns_to_the_first_run_and_says_so() {
    let mut vault = locked_vault();
    assert_eq!(vault.wipe(), Ok(()));
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    assert_eq!(
        vault.take_events(),
        vec![VaultEvent::StateChanged(VaultState::Uninitialized)]
    );
    assert_eq!(vault.store_mut().load_keys(), Ok(None));
}

#[test]
fn nothing_of_the_old_vault_opens_after_the_wipe_and_a_new_one_can_be_made() {
    let mut vault = locked_vault();
    vault.wipe().expect("wipes");
    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::NotInitialized)
    );
    assert_eq!(
        vault.reveal(SecretId(1), &password(PASSWORD)).map(|_| ()),
        Err(VaultError::Locked)
    );
    vault
        .create_with_recovery_key(&password("fictional-other-5678"))
        .expect("a new vault takes the place");
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
}

#[test]
fn an_open_vault_is_not_wiped_by_this_path() {
    let mut vault = new_vault();
    vault.create(&password(PASSWORD)).expect("creates");
    assert_eq!(vault.wipe(), Err(VaultError::AlreadyUnlocked));
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    assert!(vault.store_mut().load_keys().expect("loads").is_some());
}

#[test]
fn wiping_twice_or_before_any_vault_is_not_an_error_and_sends_no_event() {
    let mut vault = new_vault();
    assert_eq!(vault.wipe(), Ok(()));
    assert!(vault.take_events().is_empty());
    let mut vault = locked_vault();
    vault.wipe().expect("wipes");
    vault.take_events();
    assert_eq!(vault.wipe(), Ok(()));
    assert!(vault.take_events().is_empty());
}
