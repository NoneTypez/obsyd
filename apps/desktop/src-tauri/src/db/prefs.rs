//! The preferences of the device that the window needs before the vault opens (S01, ADR 0096): only the language
//! of the interface, in `<app data>/prefs.json`, not encrypted. It holds no secret, address or amount — the access
//! screens are drawn before the database key exists, so the language cannot live in `app_settings`. It is not in
//! a backup and a wipe keeps it: it belongs to the computer, not to the vault.

use std::path::Path;

use super::DbError;

/// The name of the preferences file in the application's data folder.
pub const PREFS_FILE: &str = "prefs.json";

/// The language of the interface.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Language {
    #[default]
    En,
    Ru,
}

impl Language {
    fn code(self) -> &'static str {
        match self {
            Self::En => "en",
            Self::Ru => "ru",
        }
    }
}

/// The stored language; English when the file is missing, unreadable or not understood.
pub fn read_language(path: &Path) -> Language {
    let Ok(text) = std::fs::read_to_string(path) else {
        return Language::En;
    };
    let value: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
    match value.get("language").and_then(serde_json::Value::as_str) {
        Some("ru") => Language::Ru,
        _ => Language::En,
    }
}

/// Writes the language whole: a temporary file beside it, then a rename, so a reader never sees half a file.
pub fn write_language(path: &Path, language: Language) -> Result<(), DbError> {
    let text = format!("{{\"language\":\"{}\"}}\n", language.code());
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, text).map_err(|_| DbError::Io)?;
    std::fs::rename(&temporary, path).map_err(|_| {
        let _ = std::fs::remove_file(&temporary);
        DbError::Io
    })
}

#[cfg(test)]
#[path = "prefs_tests.rs"]
mod tests;
