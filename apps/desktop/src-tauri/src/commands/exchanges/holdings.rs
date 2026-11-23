//! The balances tab of an exchange card (E04, ADR 0062): the stored assets of one account as of its last read, with
//! the price and the value where the asset is priced. Nothing here asks the exchange; «Refresh balances» does.

use serde::Serialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::ExchangeError;
use super::flow::from_db;
use super::manage::with_database;
use crate::commands::VaultHandle;
use crate::commands::vault::emit_events;
use crate::commands::wallets::{TokenAmount, UsdAmount};
use crate::db::{ExchangeBalances, Exchanges, Usd};
use crate::vault::VaultEvent;

/// One asset of the account: exact amounts, the price and the value only when the asset is priced.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct BalanceRow {
    pub asset: String,
    pub free: TokenAmount,
    pub locked: TokenAmount,
    pub price: Option<UsdAmount>,
    pub usd: Option<UsdAmount>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AccountBalances {
    pub rows: Vec<BalanceRow>,
    /// ISO 8601 UTC of the last read; `null` before one.
    pub updated_at: Option<String>,
}

fn usd(value: Usd) -> UsdAmount {
    UsdAmount {
        raw: value.raw,
        decimals: value.decimals,
    }
}

fn amount((raw, decimals): (String, u32)) -> TokenAmount {
    TokenAmount { raw, decimals }
}

/// The stored balances of one account; `UnknownAccount` for an id that is not an exchange account.
pub fn balances_with(
    vault: &VaultHandle,
    account_id: &str,
) -> (Result<AccountBalances, ExchangeError>, Vec<VaultEvent>) {
    with_database(vault, |_, database| {
        Exchanges::new(database.clone())
            .signing_account(account_id)
            .map_err(from_db)?
            .ok_or(ExchangeError::UnknownAccount)?;
        let read = ExchangeBalances::new(database.clone())
            .of_account(account_id)
            .map_err(from_db)?;
        let rows = read
            .holdings
            .into_iter()
            .map(|h| BalanceRow {
                asset: h.asset,
                free: amount(h.free),
                locked: amount(h.locked),
                price: h.price.map(usd),
                usd: h.usd.map(usd),
            })
            .collect();
        Ok(AccountBalances {
            rows,
            updated_at: read.read_at,
        })
    })
}

/// The balances tab of one account (E04).
#[tauri::command]
#[specta::specta]
pub async fn exchange_balances(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    account_id: String,
) -> Result<AccountBalances, ExchangeError> {
    let (result, events) = balances_with(&vault, &account_id);
    emit_events(&app, events);
    result
}
