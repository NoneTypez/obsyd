//! Updates of the application (U01, ADR 0113). The core alone asks for and installs a new version: the window has no
//! `updater:*` permission. The release list is `latest.json` of the public releases repository (the endpoint of
//! `tauri.conf.json`); a package is installed only under a minisign signature of our key that also binds its version
//! (`requireSignedVersion`). The person is asked first: a found version is shown, and «Update» installs it and
//! restarts the application, never while a run goes on or balances are being refreshed.

mod app;
mod book;
#[cfg(test)]
mod tests;

use serde::Serialize;
use specta::Type;

pub use app::{check_update, install_update, spawn_update_watch, update_status};
pub use book::UpdateBook;

/// The most characters of the release notes the window gets; the rest is cut.
pub const NOTES_LIMIT: usize = 2000;

/// A newer version the releases list offers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    /// The release notes as plain text, cut at `NOTES_LIMIT`; `null` when the list has none.
    pub notes: Option<String>,
}

/// What the window shows about updates: the running version, a newer one when found, whether the last question
/// failed, and whether an installation is under way.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    pub current: String,
    pub available: Option<UpdateInfo>,
    /// The last question of the releases list did not get an answer (no network, or the list could not be read).
    pub failed: bool,
    /// The releases list was asked at least once in this run.
    pub checked: bool,
    pub installing: bool,
}

/// Why an update was not installed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum UpdateError {
    /// The releases list or the package could not be fetched.
    Offline,
    /// The package is not signed by our key, or the signature binds another version.
    BadSignature,
    /// A run goes on, is paused or holds keys: the restart would cut it.
    RunsActive,
    /// Balances are being refreshed, or another installation is under way.
    Busy,
    /// No newer version is known: check again first.
    NoUpdate,
    Failed,
}

/// The progress of a download as whole percents.
#[derive(Debug, Clone, Serialize, Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub percent: u8,
}

/// The update status changed: a newer version was found, a question failed or an installation began or ended.
#[derive(Debug, Clone, Serialize, Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatusChanged {
    pub status: UpdateStatus,
}

/// Plain text of the release notes: control characters but line breaks and tabs dropped, cut at `NOTES_LIMIT`.
/// Empty notes are none.
pub fn clean_notes(notes: Option<&str>) -> Option<String> {
    let text: String = notes?
        .chars()
        .filter(|c| !c.is_control() || matches!(c, '\n' | '\t'))
        .take(NOTES_LIMIT)
        .collect();
    let text = text.trim().to_owned();
    (!text.is_empty()).then_some(text)
}

/// Whether an installation may start: something to install, no run holding keys, no refresh under way.
pub fn admit_install(
    found: bool,
    going_runs: usize,
    refresh_free: bool,
) -> Result<(), UpdateError> {
    if !found {
        return Err(UpdateError::NoUpdate);
    }
    if going_runs > 0 {
        return Err(UpdateError::RunsActive);
    }
    if !refresh_free {
        return Err(UpdateError::Busy);
    }
    Ok(())
}

/// The refusal the window gets for an error of the updater.
pub fn error_of(error: &tauri_plugin_updater::Error) -> UpdateError {
    use tauri_plugin_updater::Error as E;
    match error {
        E::Reqwest(_) | E::Network(_) | E::ReleaseNotFound | E::Http(_) => UpdateError::Offline,
        E::Minisign(_)
        | E::Base64(_)
        | E::SignatureUtf8(_)
        | E::SignedVersionMismatch { .. }
        | E::MissingSignedVersion => UpdateError::BadSignature,
        _ => UpdateError::Failed,
    }
}

/// Counts the bytes of a download and tells each new whole percent once.
#[derive(Debug, Default)]
pub struct DownloadCount {
    got: u64,
    last: Option<u8>,
}

impl DownloadCount {
    /// Adds a chunk; `Some(percent)` when the whole percent moved. Without a known length nothing is told.
    pub fn add(&mut self, chunk: usize, total: Option<u64>) -> Option<u8> {
        self.got = self.got.saturating_add(chunk as u64);
        let total = total.filter(|t| *t > 0)?;
        let percent = u8::try_from((self.got.min(total) * 100) / total).unwrap_or(100);
        if self.last == Some(percent) {
            return None;
        }
        self.last = Some(percent);
        Some(percent)
    }
}
