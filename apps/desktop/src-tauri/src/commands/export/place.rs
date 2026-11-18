//! Where the export goes (ADR 0033 item 8, as ADR 0032 for the backup): the core shows the system dialog and keeps
//! the path; the window gets the name only. One set is one file; several sets go into a new dated folder.

use std::fs::{self, OpenOptions};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use zeroize::Zeroizing;

use crate::db::{ExportSet, set_def};

use super::types::{ExportError, ExportPlace};

/// How many `-N` suffixes are tried when today's folder already exists.
const MAX_FOLDERS: u32 = 999;

/// One file of the export, in memory until it is written.
pub struct ExportFile {
    pub name: String,
    pub bytes: Zeroizing<Vec<u8>>,
    pub rows: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    pub path: PathBuf,
    /// A folder to make the dated folder in, or the file itself.
    pub folder: bool,
}

/// The chosen place. Lives in the core only: the window never learns the path.
#[derive(Default)]
pub struct PickedExport(Mutex<Option<Place>>);

impl PickedExport {
    pub fn get(&self) -> Option<Place> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }

    fn set(&self, place: Place) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(place);
    }

    pub fn clear(&self) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = None;
    }
}

/// `obsyd-<set>-<date>.csv`, the set with dashes (`obsyd-exchange-balances-2026-11-18.csv`).
pub fn file_name(set: ExportSet, date: &str) -> String {
    format!("obsyd-{}-{date}.csv", set_def(set).id.replace('_', "-"))
}

pub fn folder_name(date: &str) -> String {
    format!("obsyd-export-{date}")
}

fn name_of(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// Holds the place the dialog returned. `None` is a closed dialog: nothing changes.
pub fn pick_with(
    picked: &PickedExport,
    chosen: Option<PathBuf>,
    folder: bool,
    date: &str,
) -> Option<ExportPlace> {
    let path = chosen?;
    let name = if folder {
        folder_name(date)
    } else {
        name_of(&path)
    };
    picked.set(Place { path, folder });
    Some(ExportPlace { name, folder })
}

/// Writes a file only its owner can read: it may hold secrets in plain text.
fn write_private(path: &Path, bytes: &[u8]) -> Result<(), ExportError> {
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let file = options.open(path).map_err(|_| ExportError::Storage)?;
    // An existing file keeps its mode on open: set it again.
    #[cfg(unix)]
    file.set_permissions(std::os::unix::fs::PermissionsExt::from_mode(0o600))
        .map_err(|_| ExportError::Storage)?;
    finish(file, bytes)
}

fn finish(mut file: fs::File, bytes: &[u8]) -> Result<(), ExportError> {
    file.write_all(bytes).map_err(|_| ExportError::Storage)?;
    file.sync_all().map_err(|_| ExportError::Storage)
}

/// `obsyd-export-<date>` in `parent`, or `-2`, `-3`… when it exists. An existing folder is never written into.
fn new_folder(parent: &Path, date: &str) -> Result<PathBuf, ExportError> {
    let base = folder_name(date);
    for n in 1..=MAX_FOLDERS {
        let name = if n == 1 {
            base.clone()
        } else {
            format!("{base}-{n}")
        };
        let path = parent.join(name);
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(_) => return Err(ExportError::Storage),
        }
    }
    Err(ExportError::Storage)
}

/// Writes the files; returns the name of the file or of the new folder.
pub fn write_files(place: &Place, date: &str, files: &[ExportFile]) -> Result<String, ExportError> {
    if place.folder {
        let folder = new_folder(&place.path, date)?;
        for file in files {
            write_private(&folder.join(&file.name), &file.bytes)?;
        }
        return Ok(name_of(&folder));
    }
    let file = files.first().ok_or(ExportError::NothingChosen)?;
    write_private(&place.path, &file.bytes)?;
    Ok(name_of(&place.path))
}
