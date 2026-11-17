//! The recovery key at the level of the vault (ADR 0027): what it opens, what it replaces, and that every kind of
//! wrong key is refused the same way. Cheap key derivation, an in-memory store and a manual clock.

use std::sync::{Arc, Mutex};

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const NEW_PASSWORD: &str = "fictional-other-5678";
const MARKER: &[u8] = b"fictional-secret-0001";

const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

fn password(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn typed(key: &RecoveryKey) -> RecoveryKeyInput {
    RecoveryKeyInput::new(key.to_text().to_string())
}

fn typed_text(text: &str) -> RecoveryKeyInput {
    RecoveryKeyInput::new(text.to_owned())
}

type TestVault = Vault<MemoryStore, ManualClock>;

fn new_vault() -> TestVault {
    Vault::new(
        MemoryStore::new(),
        ManualClock::new(1_000_000),
        KdfPolicy::new(CHEAP, CHEAP),
    )
}

/// A vault with a recovery key from the start and one secret in it; locked afterwards.
fn locked_vault() -> (TestVault, RecoveryKey, SecretId) {
    let mut vault = new_vault();
    let key = vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    let id = vault
        .put(SecretKind::PrivateKey, SecretBytes::new(MARKER.to_vec()))
        .expect("stores");
    vault.lock();
    (vault, key, id)
}

fn shown(vault: &mut TestVault, id: SecretId, with: &str) -> Vec<u8> {
    vault
        .reveal(id, &password(with))
        .expect("reveals")
        .value
        .expose()
        .to_vec()
}

#[test]
fn a_vault_created_with_a_recovery_key_is_open_and_keeps_both_envelopes() {
    let mut vault = new_vault();
    let key = vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    let keys = vault.store_mut().load_keys().expect("loads").expect("keys");
    assert!(keys.recovery.is_some());
    let text = key.to_text();
    assert!(text.starts_with("OBSYD-"), "{}", text.len());
}

#[test]
fn the_password_policy_and_a_second_create_are_refused_without_a_trace() {
    let mut vault = new_vault();
    assert_eq!(
        vault
            .create_with_recovery_key(&password("short1"))
            .map(|_| ()),
        Err(VaultError::PasswordTooShort)
    );
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    assert_eq!(
        vault
            .create_with_recovery_key(&password(PASSWORD))
            .map(|_| ()),
        Err(VaultError::AlreadyInitialized)
    );
}

#[test]
fn the_recovery_key_opens_a_locked_vault_with_a_new_password_and_the_data_is_still_there() {
    let (mut vault, key, id) = locked_vault();
    let next = vault
        .recover(&typed(&key), &password(NEW_PASSWORD))
        .expect("recovers");
    assert_eq!(vault.status(), Ok(VaultState::Unlocked));
    assert!(
        vault
            .take_events()
            .contains(&VaultEvent::StateChanged(VaultState::Unlocked))
    );
    assert_eq!(shown(&mut vault, id, NEW_PASSWORD), MARKER);
    assert_ne!(*next.to_text(), *key.to_text(), "a new key is issued");
}

#[test]
fn after_use_the_old_key_and_the_old_password_no_longer_open_the_vault() {
    let (mut vault, key, _) = locked_vault();
    let next = vault
        .recover(&typed(&key), &password(NEW_PASSWORD))
        .expect("recovers");
    vault.lock();

    assert_eq!(
        vault
            .recover(&typed(&key), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::WrongRecoveryKey),
        "the used key must be dead"
    );
    assert_eq!(
        vault.unlock(&password(PASSWORD)),
        Err(VaultError::WrongPassword),
        "the old password must be dead"
    );
    vault.unlock(&password(NEW_PASSWORD)).expect("new password");
    vault.lock();
    vault
        .recover(&typed(&next), &password(PASSWORD))
        .expect("the new key works");
}

#[test]
fn every_kind_of_wrong_key_gets_the_same_refusal() {
    let (mut vault, key, _) = locked_vault();
    let good = key.to_text().to_string();
    let mut one_symbol_off = good.clone();
    let last = one_symbol_off.pop().expect("non-empty");
    one_symbol_off.push(if last == '2' { '3' } else { '2' });
    let cases = [
        RecoveryKey::generate().to_text().to_string(),
        one_symbol_off,
        good[..good.len() - 1].to_owned(),
        format!("{good}2"),
        String::new(),
        "not a key at all".to_owned(),
    ];
    for text in cases {
        assert_eq!(
            vault
                .recover(&typed_text(&text), &password(NEW_PASSWORD))
                .map(|_| ()),
            Err(VaultError::WrongRecoveryKey),
            "{text:?}"
        );
        assert_eq!(vault.status(), Ok(VaultState::Locked));
    }
    // and the right key, typed in lower case with spaces, is still accepted afterwards
    let sloppy = good.to_lowercase().replace('-', " ");
    vault
        .recover(&typed_text(&sloppy), &password(NEW_PASSWORD))
        .expect("the right key opens");
}

#[test]
fn a_changed_envelope_is_refused_like_a_wrong_key_and_a_weakened_one_before_any_work() {
    let (mut vault, key, _) = locked_vault();
    let keys = vault.store_mut().keys_mut();
    let original = keys.clone().expect("keys");
    let mut tampered = original.clone();
    tampered
        .recovery
        .as_mut()
        .expect("recovery")
        .wrapped
        .ciphertext[0] ^= 1;
    *keys = Some(tampered);
    assert_eq!(
        vault
            .recover(&typed(&key), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::WrongRecoveryKey)
    );

    *vault.store_mut().keys_mut() = Some(original);
    let store = vault.into_store();
    let strict = KdfParams {
        memory_kib: 128,
        ..CHEAP
    };
    let mut strict_vault = Vault::new(store, ManualClock::new(1), KdfPolicy::new(CHEAP, strict));
    assert_eq!(
        strict_vault
            .recover(&typed(&key), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::WeakKeyDerivation)
    );
}

#[test]
fn a_vault_without_a_recovery_key_or_without_existing_says_so_and_an_open_one_refuses() {
    let mut vault = new_vault();
    let any = RecoveryKey::generate();
    assert_eq!(
        vault
            .recover(&typed(&any), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::NotInitialized)
    );
    vault.create(&password(PASSWORD)).expect("creates");
    vault.lock();
    assert_eq!(
        vault
            .recover(&typed(&any), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::NoRecoveryKey)
    );
    vault.unlock(&password(PASSWORD)).expect("unlocks");
    assert_eq!(
        vault
            .recover(&typed(&any), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::AlreadyUnlocked)
    );
}

#[test]
fn a_new_password_that_breaks_the_policy_changes_nothing() {
    let (mut vault, key, _) = locked_vault();
    assert_eq!(
        vault.recover(&typed(&key), &password("short1")).map(|_| ()),
        Err(VaultError::PasswordTooShort)
    );
    vault.unlock(&password(PASSWORD)).expect("old password");
    vault.lock();
    vault
        .recover(&typed(&key), &password(NEW_PASSWORD))
        .expect("the key was not used up");
}

#[test]
fn issuing_a_key_needs_an_open_vault_and_the_password_and_kills_the_old_key() {
    let (mut vault, old_key, _) = locked_vault();
    assert_eq!(
        vault.recovery_key_issue(&password(PASSWORD)).map(|_| ()),
        Err(VaultError::Locked)
    );
    vault.unlock(&password(PASSWORD)).expect("unlocks");
    assert_eq!(
        vault
            .recovery_key_issue(&password("fictional-pass-9999"))
            .map(|_| ()),
        Err(VaultError::WrongPassword)
    );
    let fresh = vault
        .recovery_key_issue(&password(PASSWORD))
        .expect("issues");
    vault.lock();

    assert_eq!(
        vault
            .recover(&typed(&old_key), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::WrongRecoveryKey)
    );
    vault.unlock(&password(PASSWORD)).expect("password stays");
    vault.lock();
    vault
        .recover(&typed(&fresh), &password(NEW_PASSWORD))
        .expect("the fresh key works");
}

#[test]
fn a_vault_made_without_a_key_can_get_one_later() {
    let mut vault = new_vault();
    vault.create(&password(PASSWORD)).expect("creates");
    let key = vault
        .recovery_key_issue(&password(PASSWORD))
        .expect("issues");
    vault.lock();
    vault
        .recover(&typed(&key), &password(NEW_PASSWORD))
        .expect("recovers");
}

/// A store that can refuse to save the envelopes and counts how often it was closed.
struct FlakyStore {
    inner: MemoryStore,
    refuse_save: Arc<Mutex<bool>>,
    closed: Arc<Mutex<u32>>,
}

impl SecretStore for FlakyStore {
    fn close(&mut self) {
        *self.closed.lock().expect("count") += 1;
    }

    fn load_keys(&self) -> Result<Option<KeySet>, VaultError> {
        self.inner.load_keys()
    }

    fn save_keys(&mut self, keys: KeySet) -> Result<(), VaultError> {
        if *self.refuse_save.lock().expect("flag") {
            return Err(VaultError::Storage);
        }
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
}

#[test]
fn when_the_envelopes_cannot_be_saved_nothing_changes_and_the_vault_stays_locked() {
    let refuse = Arc::new(Mutex::new(false));
    let closed = Arc::new(Mutex::new(0));
    let store = FlakyStore {
        inner: MemoryStore::new(),
        refuse_save: refuse.clone(),
        closed: closed.clone(),
    };
    let mut vault = Vault::new(store, ManualClock::new(1), KdfPolicy::new(CHEAP, CHEAP));
    let key = vault
        .create_with_recovery_key(&password(PASSWORD))
        .expect("creates");
    vault.lock();
    let closes_before = *closed.lock().expect("count");

    *refuse.lock().expect("flag") = true;
    assert_eq!(
        vault
            .recover(&typed(&key), &password(NEW_PASSWORD))
            .map(|_| ()),
        Err(VaultError::Storage)
    );
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(*closed.lock().expect("count"), closes_before + 1);

    *refuse.lock().expect("flag") = false;
    vault.unlock(&password(PASSWORD)).expect("old password");
    vault.lock();
    vault
        .recover(&typed(&key), &password(NEW_PASSWORD))
        .expect("the old key still works");
}
