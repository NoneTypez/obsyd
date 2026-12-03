//! The security commands on a real database (S04, ADR 0100): a changed password opens the vault and the old one
//! does not, a new recovery key kills the old one, the idle time outlives a lock, and the log has neither.

use super::{
    apply_stored_auto_lock, change_password_with, issue_recovery_key_with, set_auto_lock_with,
};
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::ActivityLog;
use crate::vault::{PasswordInput, RecoveryKeyInput, VaultError};

// check:secrets-allow: fictional passwords of the tests
const NEW_PASSWORD: &str = "fictional-other-5678";

fn input(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
}

fn relock(fixture: &Fixture, password: &str) -> Result<(), VaultError> {
    fixture
        .call(|v| {
            v.lock();
            Ok(v.unlock(&input(password)))
        })
        .0
        .expect("runs")
}

fn log(fixture: &Fixture) -> Vec<String> {
    let (entries, _) = fixture.call(|v| {
        Ok(ActivityLog::new(v.store_mut().database())
            .recent(50)
            .expect("reads"))
    });
    entries
        .expect("runs")
        .into_iter()
        .map(|e| format!("{}/{} {}", e.category, e.action, e.details))
        .collect()
}

#[test]
fn a_changed_password_opens_the_vault_and_the_old_one_does_not() {
    let fixture = opened();
    let keys = fixture.dir().join("vault.keys");
    let before = std::fs::read(&keys).expect("reads the key file");
    let (changed, _) = fixture.call(|v| {
        Ok(change_password_with(
            v,
            PASSWORD.to_owned(),
            NEW_PASSWORD.to_owned(),
        ))
    });
    changed.expect("runs").expect("changes");
    assert_ne!(
        std::fs::read(&keys).expect("reads"),
        before,
        "the file is written anew"
    );
    assert_eq!(relock(&fixture, PASSWORD), Err(VaultError::WrongPassword));
    relock(&fixture, NEW_PASSWORD).expect("the new password opens");
    let log = log(&fixture);
    assert!(log.contains(&"vault/password envelope=password".to_owned()));
    assert!(!log.join(" ").contains(NEW_PASSWORD) && !log.join(" ").contains(PASSWORD));
}

#[test]
fn a_wrong_current_password_changes_nothing_and_is_not_logged_as_done() {
    let fixture = opened();
    let (refused, _) = fixture.call(|v| {
        Ok(change_password_with(
            v,
            "fictional-pass-9999".to_owned(),
            NEW_PASSWORD.to_owned(),
        ))
    });
    assert_eq!(refused.expect("runs"), Err(VaultError::WrongPassword));
    relock(&fixture, PASSWORD).expect("the old password stays");
    assert!(
        log(&fixture)
            .iter()
            .all(|l| !l.starts_with("vault/password"))
    );
}

#[test]
fn a_new_recovery_key_works_and_the_old_one_does_not() {
    let fixture = opened();
    let issue = |password: &str| {
        let password = password.to_owned();
        fixture
            .call(|v| Ok(issue_recovery_key_with(v, password)))
            .0
            .expect("runs")
    };
    assert_eq!(
        issue("fictional-pass-9999").map(|_| ()),
        Err(VaultError::WrongPassword)
    );
    let first = serde_json::to_value(issue(PASSWORD).expect("issues")).expect("serializes");
    let second = serde_json::to_value(issue(PASSWORD).expect("issues")).expect("serializes");
    let text = |v: &serde_json::Value| v["value"].as_str().expect("text").to_owned();
    assert!(text(&second).starts_with("OBSYD-"));
    let recover = |key: String| {
        fixture
            .call(|v| {
                v.lock();
                Ok(v.recover(&RecoveryKeyInput::new(key), &input(NEW_PASSWORD))
                    .map(|_| ()))
            })
            .0
            .expect("runs")
    };
    assert_eq!(recover(text(&first)), Err(VaultError::WrongRecoveryKey));
    recover(text(&second)).expect("the newest key opens");
    let log = log(&fixture).join(" ");
    assert!(log.contains("vault/recovery_key envelope=recovery"));
    assert!(!log.contains(&text(&second)));
}

#[test]
fn the_idle_time_is_kept_for_the_next_unlock_and_a_bad_one_is_refused() {
    let fixture = opened();
    let (set, _) = fixture.call(|v| Ok(set_auto_lock_with(v, 60)));
    set.expect("runs").expect("sets");
    let (bad, _) = fixture.call(|v| Ok(set_auto_lock_with(v, 3)));
    assert_eq!(bad.expect("runs"), Err(VaultError::AutoLockOutOfRange));
    relock(&fixture, PASSWORD).expect("unlocks");
    let (minutes, _) = fixture.call(|v| {
        apply_stored_auto_lock(v);
        Ok(v.auto_lock().minutes())
    });
    assert_eq!(minutes.expect("runs"), 60);
}
