//! The first-run commands (ADR 0030): the issued key goes out once, the core keeps it only for the file, and
//! neither the password nor the key reaches an event, an error or a debug print.

use super::recovery::{IssuedRecoveryKey, create_with_key, write_key_file};
use super::test_fixture::{PASSWORD, handle};
use super::{VaultStateChanged, VaultStatus};
use crate::db::test_support::TempDir;
use crate::vault::{VaultError, VaultEvent, VaultState};

fn event_json(event: &VaultEvent) -> String {
    match *event {
        VaultEvent::StateChanged(state) => {
            serde_json::to_string(&VaultStateChanged { state }).expect("serializes")
        }
        VaultEvent::RevealExpired(id) => format!("{{\"id\":{}}}", id.0),
    }
}

#[test]
fn creating_returns_the_key_once_and_holds_the_same_key_for_the_file() {
    let handle = handle();
    let (issued, events) = handle.call(|v| create_with_key(v, PASSWORD.to_owned()));
    let issued = issued.expect("creates");
    let json = serde_json::to_value(&issued).expect("serializes");
    let value = json["value"].as_str().expect("a string").to_owned();
    assert!(
        value.starts_with("OBSYD-") && value.len() == 40,
        "{}",
        value.len()
    );
    let held = handle.call(|v| v.held_recovery_key_text()).0.expect("held");
    assert_eq!(held.as_str(), value);
    assert_eq!(events, vec![VaultEvent::StateChanged(VaultState::Unlocked)]);
    for event in &events {
        let text = event_json(event);
        assert!(
            !text.contains(PASSWORD) && !text.contains(&value[6..]),
            "{text}"
        );
    }
}

#[test]
fn a_refused_create_returns_a_bare_error_and_no_event() {
    let handle = handle();
    let (result, events) = handle.call(|v| create_with_key(v, "short1".to_owned()));
    assert_eq!(result.map(|_| ()), Err(VaultError::PasswordTooShort));
    assert!(events.is_empty());
    let status = handle.call(|v| v.status()).0;
    assert_eq!(status, Ok(VaultState::Uninitialized));
    let _ = VaultStatus {
        state: VaultState::Uninitialized,
        auto_lock_minutes: 15,
    };
}

#[test]
fn the_issued_key_does_not_print_its_value() {
    let handle = handle();
    let issued = handle
        .call(|v| create_with_key(v, PASSWORD.to_owned()))
        .0
        .expect("creates");
    let printed = format!("{issued:?}{issued:#?}");
    assert!(!printed.contains("OBSYD-"), "{printed}");
    assert!(printed.contains("<redacted>"));
}

#[test]
fn forgetting_ends_the_step() {
    let handle = handle();
    handle
        .call(|v| create_with_key(v, PASSWORD.to_owned()))
        .0
        .expect("creates");
    let (forgotten, _) = handle.call(|v| {
        v.forget_recovery_key();
        Ok(())
    });
    assert_eq!(forgotten, Ok(()));
    let held = handle.call(|v| v.held_recovery_key_text()).0;
    assert_eq!(held.map(|_| ()), Err(VaultError::NoRecoveryKey));
}

#[test]
fn the_key_file_holds_the_key_and_a_new_line_and_replaces_an_old_file() {
    let dir = TempDir::new();
    let path = dir.path().join("obsyd-recovery-key.txt");
    std::fs::write(&path, "an older and longer file content").expect("writes");
    write_key_file(&path, "OBSYD-2222-3333-4444-5555-6666-7777-8888").expect("writes");
    let text = std::fs::read_to_string(&path).expect("reads");
    assert_eq!(text, "OBSYD-2222-3333-4444-5555-6666-7777-8888\n");
}

#[cfg(unix)]
#[test]
fn the_key_file_is_readable_by_its_owner_only() {
    use std::os::unix::fs::PermissionsExt;
    let dir = TempDir::new();
    let path = dir.path().join("key.txt");
    std::fs::write(&path, "x").expect("writes");
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o644)).expect("chmod");
    write_key_file(&path, "OBSYD-2222").expect("writes");
    let mode = std::fs::metadata(&path).expect("stat").permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
}

#[test]
fn an_issued_key_serializes_to_one_value_field() {
    let issued = IssuedRecoveryKey::new(zeroize::Zeroizing::new("OBSYD-2222".to_owned()));
    let json = serde_json::to_string(&issued).expect("serializes");
    assert_eq!(json, "{\"value\":\"OBSYD-2222\"}");
}
