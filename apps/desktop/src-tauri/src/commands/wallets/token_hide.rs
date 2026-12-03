//! Showing or hiding a found token (N09, ADR 0098): the person's choice (`hidden` true or false) overrides the spam
//! rule of `db::found_tokens`; `null` gives the token back to the rule. The log names the network only, never the
//! token or a wallet. The window has no place for it yet (Q110).

use serde::Deserialize;
use specta::Type;
use tauri::{AppHandle, State};

use super::WalletError;
use super::flow::{audit, from_db, open_database};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::FoundTokens;

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TokenVisibility {
    /// The network key: `evm:<chain id>`, `solana`, `ton` or `sui`.
    pub network: String,
    /// The token as the core names it: contract, mint, master or coin type.
    pub token: String,
    /// `true` hides, `false` shows, `null` leaves it to the spam rule.
    pub hidden: Option<bool>,
}

pub fn set_token_hidden_with(
    vault: &mut AppVault,
    request: &TokenVisibility,
) -> Result<(), WalletError> {
    let database = open_database(vault)?;
    let known = FoundTokens::new(database.clone())
        .set_hidden(&request.network, &request.token, request.hidden)
        .map_err(from_db)?;
    if !known {
        return Err(WalletError::UnknownToken);
    }
    let action = match request.hidden {
        Some(true) => "token_hide",
        Some(false) => "token_show",
        None => "token_auto",
    };
    audit(&database, action, &format!("network={}", request.network))
}

/// Shows or hides a found token in the wallet panel and the sums.
#[tauri::command]
#[specta::specta]
pub async fn set_token_hidden(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: TokenVisibility,
) -> Result<(), WalletError> {
    let (outer, events) = vault.call(|v| Ok(set_token_hidden_with(v, &request)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}
