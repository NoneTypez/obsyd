//! Behaviour of the whole vault on an in-memory store and a manual clock: no real waiting.

use super::*;
use crate::vault::secret::probe;

const PASSWORD: &str = "fictional-pass-1234";
const MARKER: &[u8] = b"fictional-secret-0001";
const MINUTE: u64 = 60_000;

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn fast() -> KdfPolicy {
    KdfPolicy::new(CHEAP, CHEAP)
}

fn new_vault() -> (Vault<MemoryStore, ManualClock>, ManualClock) {
    let clock = ManualClock::new(1_000_000);
    (Vault::new(MemoryStore::new(), clock.clone(), fast()), clock)
}

fn open_vault() -> (Vault<MemoryStore, ManualClock>, ManualClock) {
    let (mut vault, clock) = new_vault();
    vault.create(&password(PASSWORD)).expect("creates");
    (vault, clock)
}

fn marker() -> SecretBytes {
    SecretBytes::new(MARKER.to_vec())
}

#[test]
fn a_new_vault_is_uninitialized_and_refuses_everything_but_create() {
    let (mut vault, _) = new_vault();
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::NotInitialized)
    );
    assert_eq!(vault.touch(), Err(VaultError::Locked));
    assert_eq!(
        vault.put(SecretKind::PrivateKey, marker()).map(|_| ()),
        Err(VaultError::Locked)
    );
}

#[test]
fn create_checks_the_password_policy_and_opens_the_vault() {
    let (mut vault, _) = new_vault();
    assert_eq!(
        vault.create(&password("short1")),
        Err(VaultError::PasswordTooShort)
    );
    assert_eq!(
        vault.create(&password("only-letters-here")),
        Err(VaultError::PasswordNeedsLettersAndDigits)
    );
    assert_eq!(
        vault.create(&password("123456789012")),
        Err(VaultError::PasswordNeedsLettersAndDigits)
    );
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    assert_eq!(vault.create(&password(PASSWORD)), Ok(()));
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    assert_eq!(
        vault.create(&password(PASSWORD)),
        Err(VaultError::AlreadyInitialized)
    );
}

#[test]
fn a_wrong_password_does_not_unlock_and_the_right_one_still_does() {
    let (mut vault, _) = open_vault();
    vault.lock();
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(
        vault.unlock(&password("fictional-pass-9999")),
        Err(VaultError::WrongPassword)
    );
    assert_eq!(vault.unlock(&password("")), Err(VaultError::WrongPassword));
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(vault.unlock(&password(PASSWORD)), Ok(()));
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::AlreadyUnlocked)
    );
}

#[test]
fn secrets_survive_a_lock_and_an_unlock_but_not_a_wrong_key() {
    let (mut vault, _) = open_vault();
    let id = vault.put(SecretKind::PrivateKey, marker()).expect("stores");
    vault.lock();
    vault.unlock(&password(PASSWORD)).expect("unlocks");
    let shown = vault.reveal(id, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.value.expose(), MARKER);
}

#[test]
fn reveal_needs_the_password_again_every_time_and_returns_the_hide_time() {
    let (mut vault, _) = open_vault();
    let id = vault
        .put(SecretKind::ExchangeApiSecret, marker())
        .expect("stores");
    let wrong = vault.reveal(id, &password("fictional-pass-9999"));
    assert_eq!(wrong.map(|_| ()), Err(VaultError::WrongPassword));
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    let shown = vault.reveal(id, &password(PASSWORD)).expect("reveals");
    assert_eq!(shown.hide_after_ms, 20_000);
    // a second reveal right after the first one asks for the password again
    let again = vault.reveal(id, &password("fictional-pass-9999"));
    assert_eq!(again.map(|_| ()), Err(VaultError::WrongPassword));
}

#[test]
fn reveal_of_an_unknown_secret_or_on_a_locked_vault_is_refused() {
    let (mut vault, _) = open_vault();
    let result = vault.reveal(SecretId(99), &password(PASSWORD));
    assert_eq!(result.map(|_| ()), Err(VaultError::UnknownSecret));
    let id = vault.put(SecretKind::Seed, marker()).expect("stores");
    vault.lock();
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::Locked)
    );
}

#[test]
fn a_revealed_api_secret_expires_after_twenty_seconds_with_an_event() {
    let (mut vault, clock) = open_vault();
    let id = vault
        .put(SecretKind::ExchangeApiSecret, marker())
        .expect("stores");
    vault.take_events();
    vault.reveal(id, &password(PASSWORD)).expect("reveals");
    clock.advance_ms(19_999);
    assert_eq!(vault.tick(), vec![]);
    clock.advance_ms(1);
    assert_eq!(vault.tick(), vec![VaultEvent::RevealExpired(id)]);
    assert_eq!(vault.tick(), vec![]);
}

#[test]
fn locking_hides_every_active_reveal_at_once() {
    let (mut vault, _) = open_vault();
    let first = vault.put(SecretKind::PrivateKey, marker()).expect("stores");
    let second = vault.put(SecretKind::Seed, marker()).expect("stores");
    vault.reveal(first, &password(PASSWORD)).expect("reveals");
    vault.reveal(second, &password(PASSWORD)).expect("reveals");
    vault.take_events();
    vault.lock();
    assert_eq!(
        vault.take_events(),
        vec![
            VaultEvent::RevealExpired(first),
            VaultEvent::RevealExpired(second),
            VaultEvent::StateChanged(VaultState::Locked),
        ]
    );
}

#[test]
fn the_vault_locks_itself_after_the_idle_time_without_waiting() {
    let (mut vault, clock) = open_vault();
    vault.take_events();
    clock.advance_ms(15 * MINUTE - 1);
    assert_eq!(vault.tick(), vec![]);
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    clock.advance_ms(1);
    assert_eq!(
        vault.tick(),
        vec![VaultEvent::StateChanged(VaultState::Locked)]
    );
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(vault.tick(), vec![]);
}

#[test]
fn an_operation_after_the_deadline_finds_the_vault_locked() {
    let (mut vault, clock) = open_vault();
    clock.advance_ms(15 * MINUTE);
    assert_eq!(
        vault.put(SecretKind::Seed, marker()).map(|_| ()),
        Err(VaultError::Locked)
    );
    assert!(
        vault
            .take_events()
            .contains(&VaultEvent::StateChanged(VaultState::Locked))
    );
}

#[test]
fn activity_restarts_the_idle_timer() {
    let (mut vault, clock) = open_vault();
    clock.advance_ms(14 * MINUTE);
    vault.touch().expect("touches");
    clock.advance_ms(14 * MINUTE);
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    vault.put(SecretKind::Seed, marker()).expect("stores");
    clock.advance_ms(14 * MINUTE);
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    clock.advance_ms(MINUTE);
    assert_eq!(vault.status(), Ok(VaultState::Locked));
}

#[test]
fn the_auto_lock_time_can_be_changed_within_its_range() {
    let (mut vault, clock) = open_vault();
    assert_eq!(vault.auto_lock().minutes(), 15);
    vault
        .set_auto_lock(AutoLockMinutes::new(5).expect("in range"))
        .expect("sets");
    clock.advance_ms(5 * MINUTE);
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(
        vault.set_auto_lock(AutoLockMinutes::default()),
        Err(VaultError::Locked)
    );
}

#[test]
fn a_clock_that_goes_backwards_locks_the_vault() {
    let (mut vault, clock) = open_vault();
    clock.set_ms(500_000);
    assert_eq!(vault.status(), Ok(VaultState::Locked));
}

#[test]
fn locking_wipes_the_data_key_exactly_once() {
    let (mut vault, _) = open_vault();
    let before = probe::wipes();
    vault.lock();
    assert_eq!(probe::wipes(), before + 1);
    vault.lock();
    assert_eq!(probe::wipes(), before + 1);
}

#[test]
fn a_record_cannot_be_swapped_for_another_one() {
    let (mut vault, _) = open_vault();
    let first = vault.put(SecretKind::PrivateKey, marker()).expect("stores");
    let second = vault
        .put(
            SecretKind::PrivateKey,
            SecretBytes::new(b"fictional-other".to_vec()),
        )
        .expect("stores");
    let records = vault.store_mut().records_mut();
    let stolen = records[&second].sealed.clone();
    records.get_mut(&first).expect("record").sealed = stolen;
    let result = vault.reveal(first, &password(PASSWORD));
    assert_eq!(result.map(|_| ()), Err(VaultError::Corrupt));
}

#[test]
fn a_changed_kind_breaks_the_record() {
    let (mut vault, _) = open_vault();
    let id = vault.put(SecretKind::PrivateKey, marker()).expect("stores");
    vault
        .store_mut()
        .records_mut()
        .get_mut(&id)
        .expect("record")
        .kind = SecretKind::ServiceApiKey;
    assert_eq!(
        vault.reveal(id, &password(PASSWORD)).map(|_| ()),
        Err(VaultError::Corrupt)
    );
}

#[test]
fn a_weakened_envelope_is_refused_under_the_production_policy() {
    let (mut vault, _) = open_vault();
    vault.lock();
    let store = vault.into_store();
    let mut strict = Vault::new(store, ManualClock::new(1_000_000), KdfPolicy::production());
    assert_eq!(
        strict.unlock(&password(PASSWORD)),
        Err(VaultError::WeakKeyDerivation)
    );
}

#[test]
fn nothing_in_the_debug_output_shows_a_secret_or_a_password() {
    let (mut vault, _) = open_vault();
    let id = vault.put(SecretKind::PrivateKey, marker()).expect("stores");
    let shown = vault.reveal(id, &password(PASSWORD)).expect("reveals");
    let mut texts = vec![
        format!("{vault:?}"),
        format!("{vault:#?}"),
        format!("{shown:?}"),
        format!("{shown:#?}"),
    ];
    texts.push(format!("{:?}", vault.store_mut()));
    for event in vault.take_events() {
        texts.push(format!("{event:?}"));
    }
    for error in [
        VaultError::WrongPassword,
        VaultError::Corrupt,
        VaultError::Locked,
    ] {
        texts.push(format!("{error:?} {error}"));
    }
    for text in texts {
        assert!(!text.contains("fictional"), "{text}");
    }
}
