//! Signing in with the recovery key and resetting the vault (ADR 0031) on a real database: the new key goes out
//! once, a wrong key is refused in one way, and a reset leaves no file behind.

use super::recovery::{create_with_key, recover_with_key};
use super::test_fixture::{PASSWORD, handle};
use super::vault::wipe_stored;
use super::{VaultHandle, VaultStateChanged};
use crate::vault::{PasswordInput, VaultError, VaultEvent, VaultState};

const NEW_PASSWORD: &str = "fictional-other-5678";

fn key_text(issued: &super::IssuedRecoveryKey) -> String {
    let json = serde_json::to_value(issued).expect("serializes");
    json["value"].as_str().expect("a string").to_owned()
}

/// A vault with a recovery key, locked; the typed key and the sizes of its files come back.
fn locked(handle: &VaultHandle) -> String {
    let issued = handle
        .call(|v| create_with_key(v, PASSWORD.to_owned()))
        .0
        .expect("creates");
    let (locked, _) = handle.call(|v| {
        v.forget_recovery_key();
        v.lock();
        Ok(())
    });
    assert_eq!(locked, Ok(()));
    key_text(&issued)
}

#[test]
fn the_recovery_key_opens_the_vault_and_a_new_key_comes_out_once() {
    let fixture = handle();
    let old_key = locked(&fixture);
    let (issued, events) =
        fixture.call(|v| recover_with_key(v, old_key.clone(), NEW_PASSWORD.to_owned()));
    let new_key = key_text(&issued.expect("recovers"));
    assert_ne!(new_key, old_key);
    assert_eq!(events, vec![VaultEvent::StateChanged(VaultState::Unlocked)]);
    let held = fixture
        .call(|v| v.held_recovery_key_text())
        .0
        .expect("held");
    assert_eq!(held.as_str(), new_key);
    let (locked, _) = fixture.call(|v| {
        v.lock();
        Ok(())
    });
    assert_eq!(locked, Ok(()));
    let old = fixture.call(|v| v.unlock(&PasswordInput::new(PASSWORD.to_owned())));
    assert_eq!(old.0, Err(VaultError::WrongPassword));
    let new = fixture.call(|v| v.unlock(&PasswordInput::new(NEW_PASSWORD.to_owned())));
    assert_eq!(new.0, Ok(()));
}

#[test]
fn every_wrong_key_gets_one_refusal_and_changes_nothing() {
    let fixture = handle();
    let key = locked(&fixture);
    let keys_file = fixture.dir().join("vault.keys");
    let before = std::fs::read(&keys_file).expect("reads");
    let mut other = key.clone();
    other.replace_range(6..7, if &key[6..7] == "2" { "3" } else { "2" });
    for typed in [
        other,
        "OBSYD-2222".to_owned(),
        String::new(),
        "x".repeat(300),
    ] {
        let (result, events) =
            fixture.call(|v| recover_with_key(v, typed, NEW_PASSWORD.to_owned()));
        assert_eq!(result.map(|_| ()), Err(VaultError::WrongRecoveryKey));
        assert!(events.is_empty());
    }
    assert_eq!(std::fs::read(&keys_file).expect("reads"), before);
    assert_eq!(fixture.call(|v| v.status()).0, Ok(VaultState::Locked));
}

#[test]
fn recovering_rewrites_both_envelopes_in_one_file_of_the_same_size() {
    let fixture = handle();
    let key = locked(&fixture);
    let keys_file = fixture.dir().join("vault.keys");
    let before = std::fs::read(&keys_file).expect("reads");
    fixture
        .call(|v| recover_with_key(v, key, NEW_PASSWORD.to_owned()))
        .0
        .expect("recovers");
    let after = std::fs::read(&keys_file).expect("reads");
    assert_eq!(after.len(), before.len());
    assert_ne!(after, before);
}

#[test]
fn neither_the_keys_nor_the_passwords_reach_an_event_or_an_error() {
    let fixture = handle();
    let key = locked(&fixture);
    let (issued, events) =
        fixture.call(|v| recover_with_key(v, key.clone(), NEW_PASSWORD.to_owned()));
    let new_key = key_text(&issued.expect("recovers"));
    let (wrong, _) = fixture.call(|v| recover_with_key(v, key.clone(), NEW_PASSWORD.to_owned()));
    let mut seen = format!("{:?}{:?}", events, wrong.map(|_| ()));
    for event in &events {
        if let VaultEvent::StateChanged(state) = *event {
            seen += &serde_json::to_string(&VaultStateChanged { state }).expect("serializes");
        }
    }
    for secret in [&key[6..], &new_key[6..], PASSWORD, NEW_PASSWORD] {
        assert!(!seen.contains(secret), "{seen}");
    }
}

#[test]
fn a_reset_leaves_neither_file_and_the_first_run_works_again() {
    let fixture = handle();
    locked(&fixture);
    let dir = fixture.dir().to_owned();
    assert!(dir.join("obsyd.db").exists() && dir.join("vault.keys").exists());
    let (result, events) = fixture.call(wipe_stored);
    assert_eq!(result, Ok(()));
    assert_eq!(
        events,
        vec![VaultEvent::StateChanged(VaultState::Uninitialized)]
    );
    assert!(!dir.join("obsyd.db").exists() && !dir.join("vault.keys").exists());
    assert_eq!(
        fixture.call(|v| v.status()).0,
        Ok(VaultState::Uninitialized)
    );
    let again = fixture
        .call(|v| create_with_key(v, NEW_PASSWORD.to_owned()))
        .0;
    assert!(again.is_ok());
}

#[test]
fn a_reset_removes_a_leftover_temporary_key_file_and_an_open_vault_is_refused() {
    let fixture = handle();
    locked(&fixture);
    std::fs::write(fixture.dir().join("vault.keys.tmp"), b"half a write").expect("writes");
    fixture.call(wipe_stored).0.expect("wipes");
    assert!(!fixture.dir().join("vault.keys.tmp").exists());

    let open = handle();
    open.call(|v| create_with_key(v, PASSWORD.to_owned()))
        .0
        .expect("creates");
    assert_eq!(open.call(wipe_stored).0, Err(VaultError::AlreadyUnlocked));
    assert!(open.dir().join("vault.keys").exists());
}
