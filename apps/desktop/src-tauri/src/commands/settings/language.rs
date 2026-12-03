//! The general settings of the window (S01, ADR 0096): the language of the interface. It is read before the vault
//! opens — the access screens need it — so it lives in the preferences file of `db::prefs`, never in the database.
//! Choosing it also sets the language of the system notices (RN05) and of the journal's files (L02).

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::State;

use crate::commands::NoticeLang;
use crate::db::{Language, PREFS_FILE, read_language, write_language};
use crate::notify::Lang;

/// Where the preferences file is (managed state): `<app data>/prefs.json`.
pub struct PrefsPath(pub PathBuf);

impl PrefsPath {
    pub fn in_dir(dir: &std::path::Path) -> Self {
        Self(dir.join(PREFS_FILE))
    }
}

/// The language of the interface.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum InterfaceLanguage {
    En,
    Ru,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum SettingsError {
    /// The preferences file could not be written; the window keeps the language for this run.
    Storage,
}

impl From<Language> for InterfaceLanguage {
    fn from(language: Language) -> Self {
        match language {
            Language::En => Self::En,
            Language::Ru => Self::Ru,
        }
    }
}

impl From<InterfaceLanguage> for Language {
    fn from(language: InterfaceLanguage) -> Self {
        match language {
            InterfaceLanguage::En => Self::En,
            InterfaceLanguage::Ru => Self::Ru,
        }
    }
}

impl From<InterfaceLanguage> for Lang {
    fn from(language: InterfaceLanguage) -> Self {
        match language {
            InterfaceLanguage::En => Self::En,
            InterfaceLanguage::Ru => Self::Ru,
        }
    }
}

/// The stored language, English until one is chosen.
pub fn language_of(prefs: &PrefsPath) -> InterfaceLanguage {
    read_language(&prefs.0).into()
}

/// Keeps the chosen language: the notices take it at once, then the file is written.
pub fn choose_language(
    prefs: &PrefsPath,
    notices: &NoticeLang,
    language: InterfaceLanguage,
) -> Result<(), SettingsError> {
    notices.set(language.into());
    write_language(&prefs.0, language.into()).map_err(|_| SettingsError::Storage)
}

/// The notices' language at the start of the application: the stored one.
pub fn starting_notices(prefs: &PrefsPath) -> NoticeLang {
    let notices = NoticeLang::default();
    notices.set(language_of(prefs).into());
    notices
}

/// The language of the interface; works while the vault is locked.
#[tauri::command]
#[specta::specta]
pub fn get_language(prefs: State<'_, PrefsPath>) -> InterfaceLanguage {
    language_of(&prefs)
}

/// Keeps the language chosen on the settings screen.
#[tauri::command]
#[specta::specta]
pub fn set_language(
    prefs: State<'_, PrefsPath>,
    notices: State<'_, NoticeLang>,
    language: InterfaceLanguage,
) -> Result<(), SettingsError> {
    choose_language(&prefs, &notices, language)
}

#[cfg(test)]
#[path = "language_tests.rs"]
mod tests;
