//! The Tauri commands of the transfer dialog (E06) and of the row menu (W09): all read the stored data only.

use tauri::{AppHandle, State};

use super::{
    ExchangeTransferError, TransferOptions, TransferPlan, TransferPlanRequest, TransferScope,
    TransferTargets, options_with, plan_with, targets_with,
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

/// What the exchange submenus of a row menu show for these wallets: which exchanges can take their deposit or
/// pay them, and why not.
#[tauri::command]
#[specta::specta]
pub async fn transfer_targets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    wallet_ids: Vec<String>,
) -> Result<TransferTargets, ExchangeTransferError> {
    let (result, events) = targets_with(&vault, &wallet_ids);
    emit_events(&app, events);
    result
}
