//! The CSV file of deposit addresses (E05, ADR 0063): its path stays in the core (`PickedAddressFile`), the window
//! learns the name and the number of rows. Addresses are public data, so the text needs no wiped memory.

use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use serde::Serialize;
use specta::Type;

use super::ExchangeError;
use super::address_csv::row_count;

/// The largest file the core reads: thousands of rows.
const MAX_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct AddressFileInfo {
    /// The file name with its extension.
    pub name: String,
    /// The rows to import: lines that are not blank, without a header.
    pub lines: u32,
}

/// The CSV file the person chose. Lives in the core only.
#[derive(Default)]
pub struct PickedAddressFile(Mutex<Option<PathBuf>>);

impl PickedAddressFile {
    fn slot(&self) -> MutexGuard<'_, Option<PathBuf>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// A closed dialog or a finished import: the core no longer holds the path.
    pub fn forget(&self) {
        *self.slot() = None;
    }
}

fn read_text(path: &Path) -> Result<String, ExchangeError> {
    let file = std::fs::File::open(path).map_err(|_| ExchangeError::FileUnreadable)?;
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| ExchangeError::FileUnreadable)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(ExchangeError::FileUnreadable);
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Holds the chosen file and tells its name and rows. `None` is a closed dialog: nothing changes.
pub fn pick_with(
    picked: &PickedAddressFile,
    chosen: Option<PathBuf>,
) -> Result<Option<AddressFileInfo>, ExchangeError> {
    let Some(path) = chosen else {
        return Ok(None);
    };
    let lines = row_count(&read_text(&path)?);
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    *picked.slot() = Some(path);
    Ok(Some(AddressFileInfo { name, lines }))
}

/// The text of the chosen file, read again for the import.
pub fn read_picked(picked: &PickedAddressFile) -> Result<String, ExchangeError> {
    let path = picked.slot().clone().ok_or(ExchangeError::FileUnreadable)?;
    read_text(&path)
}
