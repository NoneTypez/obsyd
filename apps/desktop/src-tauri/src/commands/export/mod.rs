//! The export of data to open CSV files (O01, ADR 0022 and 0033). Four commands: the list of sets, the place (the
//! core shows the system dialog and keeps the path), the preview (gated cells withheld) and the export, which takes
//! the master password and the word when a gated column is chosen. None of them returns a secret.

mod build;
mod csv;
mod place;
mod plan;
mod run;
mod shape;
mod shape_log;
mod types;

pub use place::{PickedExport, pick_with as pick_export_with};
pub use run::export_with;
pub use types::{
    ExportError, ExportPlace, ExportReport, ExportRequest, FileContext, PreviewSet, SetChoice,
    SetInfo,
};

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use super::VaultHandle;
use super::notices::NoticeLang;
use super::vault::{AppVault, emit_events};
use crate::db::ExportSet;

/// The label of the file type in the system dialog: a name for the operating system, not interface text.
const DIALOG_FILTER: &str = "CSV";
const CSV_EXTENSION: &str = "csv";

/// Runs one export flow on the vault and sends the events it caused.
fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, ExportError>,
) -> Result<T, ExportError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(ExportError::from).and_then(|inner| inner)
}

/// Every data set with its row count and columns; `gated` columns need the password and the word.
#[tauri::command]
#[specta::specta]
pub async fn export_sets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<SetInfo>, ExportError> {
    run(&app, &vault, run::sets_with)
}

/// Shows "Save as" for one set (named `obsyd-<set>-<date>.csv`) or "Choose folder" for several, and keeps the place.
/// The window learns the file name or the name of the folder the core will make. A closed dialog changes nothing.
#[tauri::command]
#[specta::specta]
pub async fn pick_export_place(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedExport>,
    sets: Vec<ExportSet>,
) -> Result<Option<ExportPlace>, ExportError> {
    let first = *sets.first().ok_or(ExportError::NothingChosen)?;
    let date = run(&app, &vault, run::today_with)?;
    let folder = sets.len() > 1;
    let dialog = app.dialog().file();
    let chosen = if folder {
        dialog.blocking_pick_folder()
    } else {
        dialog
            .set_file_name(place::file_name(first, &date))
            .add_filter(DIALOG_FILTER, &[CSV_EXTENSION])
            .blocking_save_file()
    };
    let path = chosen.and_then(|file| file.into_path().ok());
    Ok(place::pick_with(&picked, path, folder, &date))
}

/// A few rows of each chosen set for the dialog; a gated cell is `null`. The journal's sets are in the words of the
/// window's language (`set_notice_language`).
#[tauri::command]
#[specta::specta]
pub async fn export_preview(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    lang: State<'_, NoticeLang>,
    request: ExportRequest,
) -> Result<Vec<PreviewSet>, ExportError> {
    let context = FileContext::now(lang.get());
    run(&app, &vault, |v| run::preview_in(v, &request, context))
}

/// Writes the chosen sets to the chosen place. The fifth command that takes the master password (ADR 0033); it
/// returns names and counts only.
#[tauri::command]
#[specta::specta]
pub async fn export_data(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedExport>,
    lang: State<'_, NoticeLang>,
    request: ExportRequest,
    password: Option<String>,
    word: Option<String>,
) -> Result<ExportReport, ExportError> {
    let context = FileContext::now(lang.get());
    run(&app, &vault, |v| {
        run::export_in(v, &picked, &request, (password, word), context)
    })
}

#[cfg(test)]
mod csv_tests;
#[cfg(test)]
mod shape_tests;
#[cfg(test)]
mod test_seed;
#[cfg(test)]
mod tests_build;
#[cfg(test)]
mod tests_entries_file;
#[cfg(test)]
mod tests_flow;
#[cfg(test)]
mod tests_flow_more;
#[cfg(test)]
mod tests_log_file;
#[cfg(test)]
mod tests_place;
#[cfg(test)]
mod tests_profiles_file;
#[cfg(test)]
mod tests_wallets_file;
