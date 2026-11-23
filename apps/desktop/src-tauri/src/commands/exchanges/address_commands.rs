//! The window commands of the deposit addresses tab (E05, ADR 0063).

use tauri::{AppHandle, State};

use super::ExchangeError;
use super::addresses::{
    AddressRefusal, DepositAddressList, SetAddressRequest, clear_addresses_with,
    list_addresses_with, set_address_with,
};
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
