//! The backup of the settings on a real database (S05, ADR 0101): an export is sealed with the master password and
//! logged without its place, a restore replaces the open vault only after the word and the backup's password, never
//! while a run goes on, and the window hears no lock in between.

use super::backup::{
    BackupError, RESTORE_WORDS, check_export_password, kept_events, replace_with, write_backup_with,
};
use crate::commands::PickedBackup;
use crate::commands::test_fixture::{Fixture, PASSWORD, opened};
use crate::db::{ActivityLog, NewProfile, Profiles};
use crate::vault::{PasswordInput, VaultError, VaultEvent, VaultState};

fn input(text: &str) -> PasswordInput {
    PasswordInput::new(text.to_owned())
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

fn profile_names(fixture: &Fixture) -> Vec<String> {
    let (names, _) = fixture.call(|v| {
        Ok(Profiles::new(v.store_mut().database())
            .list()
            .expect("lists")
            .into_iter()
            .map(|p| p.label)
            .collect::<Vec<_>>())
    });
    names.expect("runs")
}

fn add_profile(fixture: &Fixture, name: &str) {
    let (added, _) = fixture.call(|v| {
        Ok(Profiles::new(v.store_mut().database())
            .create(NewProfile {
                label: name.to_owned(),
                group_id: None,
                proxy_id: None,
                notes: String::new(),
            })
            .map(|_| ()))
    });
    added.expect("runs").expect("adds");
}

/// Exports the fixture's vault into its folder under a name with characters the log must not take as fields.
fn export(fixture: &Fixture) -> std::path::PathBuf {
    let path = fixture.dir().join("fictional; name=x.obsyd");
    let (saved, _) = fixture.call(|v| Ok(write_backup_with(v, &input(PASSWORD), &path)));
    let saved = saved.expect("runs").expect("writes");
    assert_eq!(saved.name, "fictional; name=x");
    assert!(saved.size_kb > 0);
    path
}

fn picked(path: &std::path::Path) -> PickedBackup {
    let picked = PickedBackup::default();
    picked.hold(path.to_path_buf());
    picked
}

#[test]
fn a_wrong_password_is_refused_before_the_place_is_asked() {
    let fixture = opened();
    let (checked, _) =
        fixture.call(|v| Ok(check_export_password(v, &input("fictional-pass-9999"))));
    assert_eq!(checked.expect("runs"), Err(BackupError::WrongPassword));
    let (checked, _) = fixture.call(|v| Ok(check_export_password(v, &input(PASSWORD))));
    checked.expect("runs").expect("the master password passes");
}

#[test]
fn an_export_is_logged_with_its_name_and_size_never_its_place_or_password() {
    let fixture = opened();
    let path = export(&fixture);
    let log = log(&fixture);
    let line = log
        .iter()
        .find(|l| l.starts_with("vault/backup_export "))
        .expect("logged");
    assert!(
        line.starts_with("vault/backup_export name=fictional_ name_x; kb="),
        "{line}"
    );
    let dir = fixture.dir().to_string_lossy().into_owned();
    assert!(!log.join(" ").contains(&dir) && !log.join(" ").contains(PASSWORD));
    assert!(path.exists());
}

#[test]
fn a_restore_brings_back_the_exported_state_under_the_backup_s_password() {
    let fixture = opened();
    add_profile(&fixture, "Farm 001");
    let path = export(&fixture);
    add_profile(&fixture, "Farm 002");
    let picked = picked(&path);
    let (report, events) =
        fixture.call(|v| Ok(replace_with(v, &picked, PASSWORD.to_owned(), "REPLACE", 0)));
    let report = report.expect("runs").expect("replaces");
    assert_eq!(report.profiles, 1);
    assert_eq!(profile_names(&fixture), ["Farm 001"]);
    assert!(picked.get().is_none(), "a success forgets the file");
    let kept = kept_events(events);
    assert!(!kept.contains(&VaultEvent::StateChanged(VaultState::Locked)));
    assert!(kept.contains(&VaultEvent::StateChanged(VaultState::Unlocked)));
    assert!(
        log(&fixture)
            .contains(&"vault/backup_restore profiles=1; wallets=0; exchanges=0".to_owned())
    );
}

#[test]
fn a_restore_is_refused_before_anything_changes() {
    let fixture = opened();
    add_profile(&fixture, "Farm 001");
    let path = export(&fixture);
    add_profile(&fixture, "Farm 002");
    let picked = picked(&path);
    let cases = [
        (PASSWORD, "REPLAC", 0, BackupError::WrongWord),
        (PASSWORD, "REPLACE", 1, BackupError::InActiveRun),
        (
            "fictional-other-0000",
            "ЗАМЕНИТЬ",
            0,
            BackupError::WrongBackup,
        ),
    ];
    for (password, word, going, expected) in cases {
        let (result, events) =
            fixture.call(|v| Ok(replace_with(v, &picked, password.to_owned(), word, going)));
        assert_eq!(result.expect("runs"), Err(expected), "{word}");
        assert!(kept_events(events).is_empty(), "{word}");
        assert_eq!(profile_names(&fixture), ["Farm 001", "Farm 002"], "{word}");
    }
    assert!(picked.get().is_some(), "a refusal keeps the file");
    let (locked, _) = fixture.call(|v| {
        v.lock();
        Ok(replace_with(v, &picked, PASSWORD.to_owned(), "REPLACE", 0))
    });
    assert_eq!(locked.expect("runs"), Err(BackupError::Locked));
    assert_eq!(
        BackupError::from(VaultError::BackupDamaged),
        BackupError::WrongBackup
    );
}

#[test]
fn the_words_are_those_of_the_string_catalog() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/core/i18n/strings.json");
    let catalog: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("readable")).expect("JSON");
    let word = |lang: &str| {
        catalog[lang]["st.rst.word"]
            .as_str()
            .unwrap_or_default()
            .to_owned()
    };
    assert_eq!(RESTORE_WORDS.map(str::to_owned), [word("en"), word("ru")]);
}
