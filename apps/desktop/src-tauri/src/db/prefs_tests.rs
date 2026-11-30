//! The language file (S01): read before the vault opens, English when missing or not understood, written whole.

use std::fs;

use super::*;
use crate::db::test_support::TempDir;

#[test]
fn a_missing_file_reads_english() {
    let scratch = TempDir::new();
    assert_eq!(
        read_language(&scratch.path().join(PREFS_FILE)),
        Language::En
    );
}

#[test]
fn a_written_language_reads_back() {
    let scratch = TempDir::new();
    let path = scratch.path().join(PREFS_FILE);
    write_language(&path, Language::Ru).expect("writes");
    assert_eq!(read_language(&path), Language::Ru);
    write_language(&path, Language::En).expect("writes again");
    assert_eq!(read_language(&path), Language::En);
}

#[test]
fn the_file_holds_the_language_only() {
    let scratch = TempDir::new();
    let path = scratch.path().join(PREFS_FILE);
    write_language(&path, Language::Ru).expect("writes");
    assert_eq!(
        fs::read_to_string(&path).expect("reads"),
        "{\"language\":\"ru\"}\n"
    );
    let names: Vec<_> = fs::read_dir(scratch.path())
        .expect("lists")
        .map(|entry| entry.expect("entry").file_name())
        .collect();
    assert_eq!(names, [PREFS_FILE], "no temporary file is left behind");
}

#[test]
fn a_file_not_understood_reads_english() {
    let scratch = TempDir::new();
    let path = scratch.path().join(PREFS_FILE);
    for text in [
        "",
        "ru",
        "{\"language\":\"de\"}",
        "{\"language\":1}",
        "[1,2]",
        "\u{0}\u{1}",
    ] {
        fs::write(&path, text).expect("writes");
        assert_eq!(read_language(&path), Language::En, "{text:?}");
    }
}

#[test]
fn other_fields_are_ignored() {
    let scratch = TempDir::new();
    let path = scratch.path().join(PREFS_FILE);
    fs::write(&path, "{\"language\":\"ru\",\"later\":true}").expect("writes");
    assert_eq!(read_language(&path), Language::Ru);
}

#[test]
fn a_folder_that_is_missing_is_an_io_error() {
    let scratch = TempDir::new();
    let path = scratch.path().join("absent").join(PREFS_FILE);
    assert_eq!(write_language(&path, Language::Ru), Err(DbError::Io));
}
