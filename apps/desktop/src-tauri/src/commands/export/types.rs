//! What the export commands take and give (ADR 0033). Nothing here carries a secret value or a path: a gated column
//! is only named, and the place to save is only described by its name.

use std::fmt;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::db::{DbError, ExportSet};
use crate::notify::Lang;
use crate::vault::VaultError;

/// The period of a set with a time (the journal's, L02: `lg.exp.p24|p7|p30`); none is all time.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ExportPeriod {
    Day,
    Week,
    Month,
}

impl ExportPeriod {
    const DAY_MS: u64 = 86_400_000;

    pub fn millis(self) -> u64 {
        Self::DAY_MS
            * match self {
                Self::Day => 1,
                Self::Week => 7,
                Self::Month => 30,
            }
    }
}

/// One data set to export: which rows (`None` = all), which columns (`None` = all, gated ones included) and, for a
/// set with a time, which period (`None` = all time; another set ignores it).
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SetChoice {
    pub set: ExportSet,
    pub rows: Option<Vec<String>>,
    pub columns: Option<Vec<String>>,
    #[serde(default)]
    pub period: Option<ExportPeriod>,
}

/// How the journal's sets are written (L02): the window's language for their words and the core's time for the
/// start of a period.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct FileContext {
    pub lang: Lang,
    pub now_ms: u64,
}

impl FileContext {
    /// The language given and the time of the system clock.
    pub fn now(lang: Lang) -> Self {
        let now_ms = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |since| {
                u64::try_from(since.as_millis()).unwrap_or(u64::MAX)
            });
        Self { lang, now_ms }
    }
}

/// Input only: specta names its type `ExportRequest_Deserialize` (missing `rows` and `columns` mean all).
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportRequest {
    pub sets: Vec<SetChoice>,
}

/// A column as the dialog lists it; `gated` means it needs the master password and the word.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ColumnInfo {
    pub key: String,
    pub gated: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SetInfo {
    pub set: ExportSet,
    pub rows: u32,
    pub columns: Vec<ColumnInfo>,
    /// The rows have a time: the dialog offers a period.
    pub period: bool,
}

/// Where the export will go, as the window may know it: the file name, or the folder the core will create.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportPlace {
    pub name: String,
    pub folder: bool,
}

/// A few rows of a set for the dialog. A gated cell is `null`: the core does not even read it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PreviewSet {
    pub set: ExportSet,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<Option<String>>>,
    pub total: u32,
}

/// What was written: counts and the name of the file or folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ExportReport {
    pub name: String,
    pub files: u32,
    pub rows: u32,
    pub columns: u32,
    pub gated_columns: u32,
}

/// Why an export did not happen. No variant carries a value, a path or a column of data.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum ExportError {
    /// The vault is locked.
    Locked,
    /// A gated column was chosen without the master password and the word.
    ConfirmationRequired,
    WrongPassword,
    /// The typed word is not the word of confirmation.
    WrongWord,
    /// No data set or no column was chosen.
    NothingChosen,
    /// A column the data set does not have, or a data set chosen twice.
    UnknownColumn,
    /// No place was chosen yet.
    NoPlace,
    /// A file was chosen for several data sets, or a folder for one.
    PlaceMismatch,
    /// A stored secret could not be read for the file.
    Damaged,
    /// Reading the data or writing the file failed.
    Storage,
}

impl fmt::Display for ExportError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::Locked => "the vault is locked",
            Self::ConfirmationRequired => "gated columns need the master password and the word",
            Self::WrongPassword => "the password is wrong",
            Self::WrongWord => "the word of confirmation is wrong",
            Self::NothingChosen => "nothing is chosen to export",
            Self::UnknownColumn => "a chosen column or data set is not known",
            Self::NoPlace => "no place to save is chosen",
            Self::PlaceMismatch => "the chosen place does not fit the number of data sets",
            Self::Damaged => "a stored record could not be read",
            Self::Storage => "the data could not be read or the file could not be written",
        };
        f.write_str(text)
    }
}

impl std::error::Error for ExportError {}

impl From<VaultError> for ExportError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked | VaultError::NotInitialized => Self::Locked,
            VaultError::WrongPassword => Self::WrongPassword,
            VaultError::UnknownSecret
            | VaultError::Corrupt
            | VaultError::WrongSecretKind
            | VaultError::NotDisplayable => Self::Damaged,
            _ => Self::Storage,
        }
    }
}

impl From<DbError> for ExportError {
    fn from(error: DbError) -> Self {
        match error {
            DbError::Closed => Self::Locked,
            _ => Self::Storage,
        }
    }
}
