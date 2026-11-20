//! The chosen key file: its path stays in the core (`PickedKeyFile`); the window learns the name and the number of
//! lines. The file is read whole into wiped memory and deleted only after an import, by the remembered path.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::Serialize;
use specta::Type;
use zeroize::Zeroizing;

use super::super::WalletError;
use super::super::flow::{audit, open_database};
use crate::commands::AppVault;

/// The largest key file the core reads: about 15 000 EVM keys.
const MAX_BYTES: u64 = 1024 * 1024;

/// What the import dialog shows about the chosen file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct KeyFileInfo {
    /// The file name with its extension, as the reference shows it.
    pub name: String,
    /// The lines that are not blank: one key each.
    pub lines: u32,
}

#[derive(Default)]
struct Chosen {
    path: Option<PathBuf>,
    imported: bool,
}

/// The key file the person chose. Lives in the core only: the window never learns the path.
#[derive(Default)]
pub struct PickedKeyFile(Mutex<Chosen>);

impl PickedKeyFile {
    fn chosen(&self) -> MutexGuard<'_, Chosen> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn path(&self) -> Option<PathBuf> {
        self.chosen().path.clone()
    }

    /// An import of this file ran: from now on it may be deleted.
    pub fn mark_imported(&self) {
        self.chosen().imported = true;
    }

    /// «Keep file» or a closed dialog: the core no longer holds the path.
    pub fn forget(&self) {
        *self.chosen() = Chosen::default();
    }
}

/// The whole file as text in wiped memory; over 1 MiB or unreadable is refused. Bytes that are not UTF-8 become
/// replacement characters, so such a line is refused as a format.
fn read_text(path: &Path) -> Result<Zeroizing<String>, WalletError> {
    let file = std::fs::File::open(path).map_err(|_| WalletError::FileUnreadable)?;
    let mut bytes = Zeroizing::new(Vec::new());
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| WalletError::FileUnreadable)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(WalletError::FileUnreadable);
    }
    Ok(Zeroizing::new(String::from_utf8_lossy(&bytes).into_owned()))
}

fn non_blank_lines(text: &str) -> u32 {
    let count = text
        .trim_start_matches('\u{feff}')
        .lines()
        .filter(|l| !l.trim().is_empty())
        .count();
    u32::try_from(count).unwrap_or(u32::MAX)
}

/// Holds the chosen file and tells its name and lines. `None` is a closed dialog: nothing changes. A file that
/// cannot be read is not held.
pub fn pick_with(
    picked: &PickedKeyFile,
    chosen: Option<PathBuf>,
) -> Result<Option<KeyFileInfo>, WalletError> {
    let Some(path) = chosen else {
        return Ok(None);
    };
    let lines = non_blank_lines(&read_text(&path)?);
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    *picked.chosen() = Chosen {
        path: Some(path),
        imported: false,
    };
    Ok(Some(KeyFileInfo { name, lines }))
}

/// The text of the chosen file, read again for the import.
pub fn read_picked(picked: &PickedKeyFile) -> Result<Zeroizing<String>, WalletError> {
    read_text(&picked.path().ok_or(WalletError::FileUnreadable)?)
}

/// Deletes the chosen file once an import of it ran, forgets it and logs the deletion without the path.
pub fn delete_with(vault: &mut AppVault, picked: &PickedKeyFile) -> Result<(), WalletError> {
    let path = {
        let chosen = picked.chosen();
        match (&chosen.path, chosen.imported) {
            (Some(path), true) => path.clone(),
            _ => return Err(WalletError::FileUnreadable),
        }
    };
    std::fs::remove_file(&path).map_err(|_| WalletError::FileUnreadable)?;
    picked.forget();
    audit(&open_database(vault)?, "delete_file", "")
}
