//! Criterion 3 of O01 and the stage 3 criterion: a gated column is exported only after the master password and the
//! word, checked in the core; the secret value appears in the file and nowhere else (audit log, events, report,
//! errors, debug prints).

use super::run::WORDS;
use super::test_seed::{KEY, audit, export, place, seeded, with_key};
use super::types::ExportError;
use crate::commands::test_fixture::PASSWORD;

#[test]
fn a_gated_column_without_the_password_and_the_word_is_refused_and_nothing_is_written() {
    let fixture = seeded();
    let file = fixture.dir().join("out.csv");
    let picked = place(&file, false);
    for (password, word) in [(None, None), (Some(PASSWORD), None), (None, Some("EXPORT"))] {
        let (result, _) = export(&fixture, &picked, &with_key(), password, word);
        assert_eq!(result, Err(ExportError::ConfirmationRequired));
    }
    assert!(!file.exists());
    assert!(audit(&fixture).is_empty());
}

#[test]
fn a_wrong_word_is_refused_in_the_core_and_the_audit_says_so_without_the_value() {
    let fixture = seeded();
    let file = fixture.dir().join("out.csv");
    let picked = place(&file, false);
    for word in ["export", "EXPORTS", "ЭКСПОРТЫ", ""] {
        let (result, _) = export(&fixture, &picked, &with_key(), Some(PASSWORD), Some(word));
        assert_eq!(result, Err(ExportError::WrongWord), "{word}");
    }
    assert!(!file.exists());
    let log = audit(&fixture);
    assert_eq!(log.len(), 4);
    assert_eq!(
        (log[0].category.as_str(), log[0].action.as_str()),
        ("export", "denied")
    );
    assert_eq!(
        log[0].details,
        "set=wallets; secret_columns=private_key; reason=word"
    );
}

#[test]
fn a_wrong_password_is_refused_and_audited() {
    let fixture = seeded();
    let file = fixture.dir().join("out.csv");
    let picked = place(&file, false);
    let (result, _) = export(
        &fixture,
        &picked,
        &with_key(),
        Some("not-the-pass-99"),
        Some("EXPORT"),
    );
    assert_eq!(result, Err(ExportError::WrongPassword));
    assert!(!file.exists());
    let log = audit(&fixture);
    assert_eq!(log.len(), 1);
    assert_eq!(
        log[0].details,
        "set=wallets; secret_columns=private_key; reason=password"
    );
}

#[test]
fn with_the_password_and_the_word_the_file_holds_the_key_and_nothing_else_does() {
    let fixture = seeded();
    let file = fixture.dir().join("out.csv");
    let picked = place(&file, false);
    let (result, events) = export(
        &fixture,
        &picked,
        &with_key(),
        Some(PASSWORD),
        Some("ЭКСПОРТ"),
    );
    let report = result.expect("exports");
    let text = std::fs::read_to_string(&file).expect("the file is written");
    assert_eq!(
        text,
        format!("\u{feff}address,private_key\r\n0xfeed,{KEY}\r\n")
    );
    assert_eq!(
        (
            report.name.as_str(),
            report.files,
            report.rows,
            report.columns,
            report.gated_columns
        ),
        ("out.csv", 1, 1, 2, 1)
    );
    let log = audit(&fixture);
    assert_eq!(log.len(), 1);
    assert_eq!(
        (log[0].category.as_str(), log[0].action.as_str()),
        ("export", "ok")
    );
    assert_eq!(
        log[0].details,
        "set=wallets; rows=1; columns=2; secret_columns=private_key"
    );
    let outside = [
        serde_json::to_string(&report).expect("serializes"),
        format!("{report:?}"),
        format!("{events:?}"),
        format!("{log:?}"),
    ];
    for text in outside {
        assert!(!text.contains(KEY), "{text}");
    }
    assert!(picked.get().is_none(), "a success forgets the place");
}

#[test]
fn the_english_word_works_too_and_open_columns_need_no_confirmation() {
    let fixture = seeded();
    let first = fixture.dir().join("a.csv");
    let (result, _) = export(
        &fixture,
        &place(&first, false),
        &with_key(),
        Some(PASSWORD),
        Some(" EXPORT "),
    );
    assert!(result.is_ok(), "{result:?}");
    let second = fixture.dir().join("b.csv");
    let open = super::types::ExportRequest {
        sets: vec![super::test_seed::choice(
            crate::db::ExportSet::Wallets,
            Some(&["address", "label"]),
        )],
    };
    let (result, _) = export(&fixture, &place(&second, false), &open, None, None);
    assert!(result.is_ok(), "{result:?}");
    assert_eq!(
        audit(&fixture)[0].details,
        "set=wallets; rows=1; columns=2; secret_columns="
    );
}

#[test]
fn the_words_are_those_of_the_string_catalog() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/core/i18n/strings.json");
    let catalog: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).expect("readable")).expect("JSON");
    assert_eq!(
        WORDS,
        [
            catalog["en"]["wl.exp.keys.word"]
                .as_str()
                .unwrap_or_default(),
            catalog["ru"]["wl.exp.keys.word"]
                .as_str()
                .unwrap_or_default()
        ]
    );
}

#[cfg(unix)]
#[test]
fn the_file_is_readable_by_its_owner_only() {
    use std::os::unix::fs::PermissionsExt;
    let fixture = seeded();
    let file = fixture.dir().join("out.csv");
    let (result, _) = export(
        &fixture,
        &place(&file, false),
        &with_key(),
        Some(PASSWORD),
        Some("EXPORT"),
    );
    assert!(result.is_ok());
    let mode = std::fs::metadata(&file)
        .expect("exists")
        .permissions()
        .mode();
    assert_eq!(mode & 0o777, 0o600);
}
