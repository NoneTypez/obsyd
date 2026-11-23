//! The window commands of the deposit addresses tab (E05, ADR 0063).

use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_specta::Event;

use super::ExchangeError;
use super::address_csv::{CsvReport, import_csv_with};
use super::address_file::{AddressFileInfo, PickedAddressFile, pick_with, read_picked};
use super::address_pull::{PullGate, PullReport, pull_with};
use super::addresses::{
    AddressRefusal, DepositAddressList, SetAddressRequest, clear_addresses_with,
    list_addresses_with, set_address_with,
};
use super::commands::with_node;
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;

/// The rows of the tab and the choices of the address dialog.
#[tauri::command]
#[specta::specta]
pub async fn list_deposit_addresses(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
) -> Result<DepositAddressList, ExchangeError> {
    let (result, events) = list_addresses_with(&vault, &exchange);
    emit_events(&app, events);
    result
}

/// «Save» of the address dialog: an address of the binding's network, never one of another wallet.
#[tauri::command]
#[specta::specta]
pub async fn set_deposit_address(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
    request: SetAddressRequest,
) -> Result<String, AddressRefusal> {
    let (result, events) = set_address_with(&vault, &exchange, request);
    emit_events(&app, events);
    result
}

/// «Clear addresses»: the rows keep their binding and wait for a new address.
#[tauri::command]
#[specta::specta]
pub async fn clear_deposit_addresses(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    exchange: String,
    ids: Vec<String>,
) -> Result<u32, ExchangeError> {
    let (result, events) = clear_addresses_with(&vault, &exchange, ids);
    emit_events(&app, events);
    result
}

/// The label of the file type in the system dialog: a name for the operating system, not interface text.
const DIALOG_FILTER: &str = "CSV";
const CSV_EXTENSION: &str = "csv";

/// The flag of «Cancel» of a CSV import, read between two rows.
#[derive(Debug, Default)]
pub struct AddressImportCancel(pub AtomicBool);

/// How far a CSV import has got, in rows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct AddressImportProgress {
    pub done: u32,
    pub total: u32,
}

/// «Choose file…»: the system "Open" dialog for a CSV file; the window gets its name and rows, never the path.
#[tauri::command]
#[specta::specta]
pub async fn pick_address_file(
    app: AppHandle,
    picked: State<'_, PickedAddressFile>,
) -> Result<Option<AddressFileInfo>, ExchangeError> {
    let chosen = app
        .dialog()
        .file()
        .add_filter(DIALOG_FILTER, &[CSV_EXTENSION])
        .blocking_pick_file()
        .and_then(|file| file.into_path().ok());
    pick_with(&picked, chosen)
}

/// «Import»: reads the chosen file into the bindings of the exchange; `AddressImportProgress` meanwhile.
#[tauri::command]
#[specta::specta]
pub async fn import_address_file(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    picked: State<'_, PickedAddressFile>,
    cancel: State<'_, AddressImportCancel>,
    exchange: String,
) -> Result<CsvReport, ExchangeError> {
    cancel.0.store(false, Ordering::SeqCst);
    let text = read_picked(&picked)?;
    let (result, events) =
        import_csv_with(&vault, &exchange, &text, &cancel.0, &mut |done, total| {
            let _ = AddressImportProgress { done, total }.emit(&app);
        });
    emit_events(&app, events);
    if result.is_ok() {
        picked.forget();
    }
    result
}

/// «Cancel» while the core reads: the import stops before its next row and writes nothing.
#[tauri::command]
#[specta::specta]
pub fn cancel_address_import(cancel: State<'_, AddressImportCancel>) {
    cancel.0.store(true, Ordering::SeqCst);
}

/// A closed dialog: the core forgets the chosen file.
#[tauri::command]
#[specta::specta]
pub fn forget_address_file(picked: State<'_, PickedAddressFile>) {
    picked.forget();
}

/// How far «Pull via API» has got, in accounts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type, Event)]
#[serde(rename_all = "camelCase")]
pub struct PullProgress {
    pub done: u32,
    pub total: u32,
}

/// «Pull via API»: each account with wallets waiting asks the exchange for its deposit address; `PullProgress`
/// meanwhile. A shared address is never used.
#[tauri::command]
#[specta::specta]
pub async fn pull_deposit_addresses(
    app: AppHandle,
    exchange: String,
) -> Result<PullReport, ExchangeError> {
    let events = app.clone();
    with_node(app, move |vault, node| {
        let gate = events.state::<PullGate>();
        pull_with(vault, node, &gate, &exchange, &mut |done, total| {
            let _ = PullProgress { done, total }.emit(&events);
        })
    })
    .await
}
