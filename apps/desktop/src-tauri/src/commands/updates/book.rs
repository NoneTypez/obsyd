//! What the core knows about updates in this run: the found package (kept to install exactly what was shown), the
//! answer of the last question and whether an installation is under way.

use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri_plugin_updater::Update;

use super::{UpdateInfo, UpdateStatus, clean_notes};

#[derive(Default)]
struct Inner {
    found: Option<Update>,
    failed: bool,
    checked: bool,
    installing: bool,
}

/// Managed state of the updates (one per application).
#[derive(Default)]
pub struct UpdateBook {
    inner: Mutex<Inner>,
}

impl UpdateBook {
    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Keeps the answer of a question: a newer package, none, or a failure (which keeps what was found before).
    pub fn record(&self, answer: Result<Option<Update>, ()>) {
        let mut inner = self.lock();
        inner.checked = true;
        match answer {
            Ok(found) => {
                inner.found = found;
                inner.failed = false;
            }
            Err(()) => inner.failed = true,
        }
    }

    /// The package to install, and the mark that an installation began; `None` when another one is under way.
    pub fn begin(&self) -> Option<Option<Update>> {
        let mut inner = self.lock();
        if inner.installing {
            return None;
        }
        inner.installing = true;
        Some(inner.found.clone())
    }

    /// An installation ended without a restart (refused or failed).
    pub fn end(&self) {
        self.lock().installing = false;
    }

    pub fn status(&self, current: &str) -> UpdateStatus {
        let inner = self.lock();
        UpdateStatus {
            current: current.to_owned(),
            available: inner.found.as_ref().map(|update| UpdateInfo {
                version: update.version.clone(),
                notes: clean_notes(update.body.as_deref()),
            }),
            failed: inner.failed,
            checked: inner.checked,
            installing: inner.installing,
        }
    }
}
