//! The vault tells its store when to open and close the database, and with which key (ADR 0026).

use std::sync::{Arc, Mutex};

use super::*;

const PASSWORD: &str = "fictional-pass-1234";
const CHEAP: KdfParams = KdfParams {
    memory_kib: 64,
    iterations: 1,
    lanes: 1,
};

type Log = Arc<Mutex<Vec<String>>>;

/// A memory store that writes down every call and can refuse to open.
struct SpyStore {
    inner: MemoryStore,
    log: Log,
    refuse_open: Arc<Mutex<bool>>,
}

impl SpyStore {
    fn note(&self, entry: &str) {
        self.log.lock().expect("log").push(entry.to_owned());
    }
}

impl SecretStore for SpyStore {
    fn open(&mut self, key: &DbKey, mode: OpenMode) -> Result<(), VaultError> {
        self.note(&format!("open:{mode:?}:{}", &**key.pragma_value()));
        if *self.refuse_open.lock().expect("flag") {
            return Err(VaultError::Storage);
        }
        Ok(())
    }

    fn close(&mut self) {
        self.note("close");
    }

    fn load_envelope(&self) -> Result<Option<KeyEnvelope>, VaultError> {
        self.inner.load_envelope()
    }

    fn save_envelope(&mut self, envelope: KeyEnvelope) -> Result<(), VaultError> {
        self.note("save_envelope");
        self.inner.save_envelope(envelope)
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

fn spy() -> (
    Vault<SpyStore, ManualClock>,
    ManualClock,
    Log,
    Arc<Mutex<bool>>,
) {
    let log = Log::default();
    let refuse = Arc::new(Mutex::new(false));
    let store = SpyStore {
        inner: MemoryStore::new(),
        log: log.clone(),
        refuse_open: refuse.clone(),
    };
    let clock = ManualClock::new(1_000_000);
    let vault = Vault::new(store, clock.clone(), KdfPolicy::new(CHEAP, CHEAP));
    (vault, clock, log, refuse)
}

fn password() -> PasswordInput {
    PasswordInput::new(PASSWORD.to_owned())
}

fn entries(log: &Log) -> Vec<String> {
    log.lock().expect("log").clone()
}

fn kind_of(entry: &str) -> &str {
    entry.split(":x'").next().unwrap_or(entry)
}

#[test]
fn create_opens_the_database_before_the_envelope_is_saved() {
    let (mut vault, _, log, _) = spy();
    vault.create(&password()).expect("creates");
    let seen = entries(&log);
    assert_eq!(seen.len(), 2);
    assert_eq!(kind_of(&seen[0]), "open:Create");
    assert_eq!(seen[1], "save_envelope");
}

#[test]
fn unlock_opens_the_existing_database_with_the_same_key_and_lock_closes_it() {
    let (mut vault, _, log, _) = spy();
    vault.create(&password()).expect("creates");
    vault.lock();
    vault.unlock(&password()).expect("unlocks");
    let seen = entries(&log);
    assert_eq!(seen.len(), 4);
    assert_eq!(seen[2], "close");
    assert_eq!(kind_of(&seen[3]), "open:Existing");
    let created_key = seen[0]
        .split_once(':')
        .and_then(|(_, rest)| rest.split_once(':'));
    let reopened_key = seen[3]
        .split_once(':')
        .and_then(|(_, rest)| rest.split_once(':'));
    assert_eq!(created_key.map(|k| k.1), reopened_key.map(|k| k.1));
    assert!(created_key.is_some_and(|k| k.1.starts_with("x'") && k.1.len() == 67));
}

#[test]
fn a_wrong_password_never_opens_the_database() {
    let (mut vault, _, log, _) = spy();
    vault.create(&password()).expect("creates");
    vault.lock();
    let wrong = PasswordInput::new("fictional-pass-9999".to_owned());
    assert_eq!(vault.unlock(&wrong), Err(VaultError::WrongPassword));
    assert!(
        entries(&log)
            .iter()
            .all(|e| !e.starts_with("open:Existing"))
    );
}

#[test]
fn a_database_that_will_not_open_leaves_the_vault_locked() {
    let (mut vault, _, _, refuse) = spy();
    vault.create(&password()).expect("creates");
    vault.lock();
    *refuse.lock().expect("flag") = true;
    assert_eq!(vault.unlock(&password()), Err(VaultError::Storage));
    assert_eq!(vault.status(), Ok(VaultState::Locked));
}

#[test]
fn a_database_that_will_not_be_created_leaves_no_vault_behind() {
    let (mut vault, _, log, refuse) = spy();
    *refuse.lock().expect("flag") = true;
    assert_eq!(vault.create(&password()), Err(VaultError::Storage));
    assert_eq!(vault.status(), Ok(VaultState::Uninitialized));
    assert!(!entries(&log).contains(&"save_envelope".to_owned()));
}

#[test]
fn the_idle_lock_closes_the_database_too() {
    let (mut vault, clock, log, _) = spy();
    vault.create(&password()).expect("creates");
    clock.advance_ms(16 * 60_000);
    assert_eq!(vault.status(), Ok(VaultState::Locked));
    assert_eq!(entries(&log).last().map(String::as_str), Some("close"));
}
