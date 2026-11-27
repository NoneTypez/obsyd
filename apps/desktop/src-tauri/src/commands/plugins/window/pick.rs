//! The folder the person chose for an install (PL04): its path and the hash that passed the check live here only.
//! The count of files is what the dialog shows before the check: regular files, hidden ones left out and links not
//! followed, as the check of PL06 reads a package; the check gives the exact count afterwards.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::PluginFolderInfo;

/// More files than the check allows (2000, ADR 0080 p. 5): counting stops here.
const COUNT_LIMIT: u32 = 2001;

#[derive(Default)]
struct Chosen {
    path: Option<PathBuf>,
    checked: Option<String>,
}

/// The chosen folder and, once it passed the check, its hash. The window never learns the path.
#[derive(Default)]
pub struct PickedPlugin(Mutex<Chosen>);

impl PickedPlugin {
    pub fn path(&self) -> Option<PathBuf> {
        self.lock().path.clone()
    }

    /// The folder and the hash that passed the check, if both.
    pub(super) fn checked(&self) -> Option<(PathBuf, String)> {
        let chosen = self.lock();
        Some((chosen.path.clone()?, chosen.checked.clone()?))
    }

    pub(super) fn set_checked(&self, hash: Option<String>) {
        self.lock().checked = hash;
    }

    pub fn forget(&self) {
        *self.lock() = Chosen::default();
    }

    fn choose(&self, path: PathBuf) {
        *self.lock() = Chosen {
            path: Some(path),
            checked: None,
        };
    }

    fn lock(&self) -> MutexGuard<'_, Chosen> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

fn count_files(dir: &Path, count: &mut u32) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if *count >= COUNT_LIMIT {
            return;
        }
        if entry.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            count_files(&entry.path(), count);
        } else if kind.is_file() {
            *count += 1;
        }
    }
}

/// Keeps the folder of the system dialog; `None` (a closed dialog) changes nothing. A new folder drops a check.
pub fn pick_with(picked: &PickedPlugin, chosen: Option<PathBuf>) -> Option<PluginFolderInfo> {
    let path = chosen?;
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    let mut files = 0;
    count_files(&path, &mut files);
    picked.choose(path);
    Some(PluginFolderInfo { name, files })
}
