//! The Tauri commands of the transfer dialog (E06): both read the stored data only.

use tauri::{AppHandle, State};

use super::{
    ExchangeTransferError, TransferOptions, TransferPlan, TransferPlanRequest, TransferScope,
    options_with, plan_with,
};
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;

/// What the transfer dialog offers: the wallets, the accounts and the right of the paying key, the tokens.
#[tauri::command]
#[specta::specta]
pub async fn transfer_options(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: TransferScope,
) -> Result<TransferOptions, ExchangeTransferError> {
    let (result, events) = options_with(&vault, &request);
    emit_events(&app, events);
    result
}

/// How the typed amount is understood and what it comes to; a key without the withdrawal right is an error.
#[tauri::command]
#[specta::specta]
pub async fn plan_transfer(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: TransferPlanRequest,
) -> Result<TransferPlan, ExchangeTransferError> {
    let (result, events) = plan_with(&vault, &request);
    emit_events(&app, events);
    result
}
