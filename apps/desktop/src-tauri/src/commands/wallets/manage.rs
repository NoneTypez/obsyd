//! Assigning wallets to a profile and deleting wallets (W05, ADR 0046). Each request is one transaction: a broken
//! rule or an unknown id stores nothing. The log names counts and networks, never an address.

use std::collections::BTreeSet;

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::WalletError;
use super::flow::{audit, from_db, open_database};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{Database, DbError, Profiles, Runs, Violation, Wallets};

/// Wallets for one profile, or for the pool when `profile_id` is `null`.
#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AssignWallets {
    pub wallet_ids: Vec<String>,
    pub profile_id: Option<String>,
}

fn wallet_error(error: DbError) -> WalletError {
    match error {
        DbError::NotFound => WalletError::UnknownWallet,
        DbError::Violation(Violation::ProfileChainTaken) => WalletError::ProfileChainTaken,
        other => from_db(other),
    }
}

fn require_profile(database: &Database, id: &str) -> Result<(), WalletError> {
    match Profiles::new(database.clone()).get(id) {
        Err(DbError::NotFound) => Err(WalletError::UnknownProfile),
        other => other.map(|_| ()).map_err(from_db),
    }
}

/// Gives the wallets to the profile (or the pool). A profile holds one wallet per network: a second one is
/// `ProfileChainTaken` and the request leaves every wallet where it was.
pub fn assign_with(vault: &mut AppVault, request: &AssignWallets) -> Result<(), WalletError> {
    let database = open_database(vault)?;
    if let Some(profile) = &request.profile_id {
        require_profile(&database, profile)?;
    }
    let batch = database.begin_batch().map_err(from_db)?;
    let wallets = Wallets::new(database.clone());
    for id in &request.wallet_ids {
        wallets
            .assign(id, request.profile_id.as_deref())
            .map_err(wallet_error)?;
    }
    let to = if request.profile_id.is_some() {
        "profile"
    } else {
        "pool"
    };
    let details = format!("count={}; to={to}", request.wallet_ids.len());
    audit(&database, "assign", &details)?;
    batch.commit().map_err(from_db)
}

/// Deletes the wallets and their key records; balances, history and exchange addresses go with each wallet. A
/// wallet of a running run stays, and with it the whole request (Q59).
pub fn delete_with(vault: &mut AppVault, wallet_ids: &[String]) -> Result<(), WalletError> {
    let database = open_database(vault)?;
    let busy = Runs::new(database.clone())
        .busy_wallets(wallet_ids)
        .map_err(from_db)?;
    if !busy.is_empty() {
        return Err(WalletError::InActiveRun);
    }
    let batch = database.begin_batch().map_err(from_db)?;
    let wallets = Wallets::new(database.clone());
    let mut chains = BTreeSet::new();
    for id in wallet_ids {
        let wallet = wallets.get(id).map_err(wallet_error)?;
        wallets.delete(id).map_err(wallet_error)?;
        vault.delete_secret(wallet.secret_id)?;
        chains.insert(wallet.chain_key);
    }
    let chains: Vec<String> = chains.into_iter().collect();
    let details = format!("count={}; chains={}", wallet_ids.len(), chains.join(","));
    audit(&database, "delete", &details)?;
    batch.commit().map_err(from_db)
}

/// «Assign to profile»: the wallets go to one profile or back to the pool, all or none.
#[tauri::command]
#[specta::specta]
pub async fn assign_wallets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: AssignWallets,
) -> Result<(), WalletError> {
    let (outer, events) = vault.call(|v| Ok(assign_with(v, &request)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}

/// «Delete»: the wallets and their keys, all or none. This cannot be undone.
#[tauri::command]
#[specta::specta]
pub async fn delete_wallets(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    wallet_ids: Vec<String>,
) -> Result<(), WalletError> {
    let (outer, events) = vault.call(|v| Ok(delete_with(v, &wallet_ids)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}
