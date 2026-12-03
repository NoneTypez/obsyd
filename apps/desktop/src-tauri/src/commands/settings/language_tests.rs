//! The language of the interface (S01): read while the vault is locked, written to the file and told to the
//! notices at once.

use super::*;
use crate::db::test_support::TempDir;
use crate::notify::Lang;

#[test]
fn the_language_is_english_until_one_is_chosen() {
    let scratch = TempDir::new();
    let prefs = PrefsPath(scratch.path().join(PREFS_FILE));
    assert_eq!(language_of(&prefs), InterfaceLanguage::En);
}

#[test]
fn a_chosen_language_is_kept_and_written_into_the_notices() {
    let scratch = TempDir::new();
    let prefs = PrefsPath(scratch.path().join(PREFS_FILE));
    let notices = NoticeLang::default();
    choose_language(&prefs, &notices, InterfaceLanguage::Ru).expect("chosen");
    assert_eq!(language_of(&prefs), InterfaceLanguage::Ru);
    assert_eq!(notices.get(), Lang::Ru);
}

#[test]
fn the_notices_start_in_the_stored_language() {
    let scratch = TempDir::new();
    let prefs = PrefsPath(scratch.path().join(PREFS_FILE));
    choose_language(&prefs, &NoticeLang::default(), InterfaceLanguage::Ru).expect("chosen");
    assert_eq!(starting_notices(&prefs).get(), Lang::Ru);
}

#[test]
fn a_language_that_cannot_be_written_still_reaches_the_notices() {
    let scratch = TempDir::new();
    let prefs = PrefsPath(scratch.path().join("absent").join(PREFS_FILE));
    let notices = NoticeLang::default();
    assert_eq!(
        choose_language(&prefs, &notices, InterfaceLanguage::Ru),
        Err(SettingsError::Storage)
    );
    assert_eq!(notices.get(), Lang::Ru);
}
