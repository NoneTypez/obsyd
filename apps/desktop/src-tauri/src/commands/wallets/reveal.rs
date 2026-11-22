//! «Show key» of a wallet (W05, ADR 0046). The vault asks for the password again, shows the key in the form of its
//! network and hides it with `RevealExpired` after 30 seconds or on lock. Both a refusal and a reveal are logged by
//! wallet id and network; the key and the address never are.

use tauri::{AppHandle, State};

use super::flow::{audit, from_db, open_database};
use super::{RevealedKey, WalletError};
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, VaultHandle};
use crate::db::{DbError, Wallets};
use crate::signer::{bitcoin, cosmos, evm, solana, sui, ton};
use crate::vault::{PasswordInput, VaultError};

pub fn reveal_key_with(
    vault: &mut AppVault,
    wallet_id: &str,
    password: String,
) -> Result<RevealedKey, WalletError> {
    let database = open_database(vault)?;
    let wallet = match Wallets::new(database.clone()).get(wallet_id) {
        Err(DbError::NotFound) => return Err(WalletError::UnknownWallet),
        other => other.map_err(from_db)?,
    };
    let password = PasswordInput::new(password);
    let shown = match wallet.chain_key.as_str() {
        evm::CHAIN_KEY => vault.reveal_evm_key(wallet.secret_id, &password),
        bitcoin::CHAIN_KEY => vault.reveal_bitcoin_key(wallet.secret_id, &password),
        solana::CHAIN_KEY => vault.reveal_solana_key(wallet.secret_id, &password),
        ton::CHAIN_KEY => vault.reveal_ton_key(wallet.secret_id, &password),
        cosmos::CHAIN_KEY => vault.reveal_cosmos_key(wallet.secret_id, &password),
        sui::CHAIN_KEY => vault.reveal_sui_key(wallet.secret_id, &password),
        _ => return Err(WalletError::Storage),
    };
    let details = format!("wallet={wallet_id}; chain={}", wallet.chain_key);
    match shown {
        Err(VaultError::WrongPassword) => {
            audit(&database, "reveal_denied", &details)?;
            Err(WalletError::WrongPassword)
        }
        Err(other) => Err(WalletError::from(other)),
        Ok(shown) => {
            audit(&database, "reveal_key", &details)?;
            Ok(RevealedKey {
                id: wallet.secret_id.0,
                value: shown.value.as_str().to_owned(),
                hide_after_ms: shown.hide_after_ms,
            })
        }
    }
}

/// Shows the key of a wallet after the password is entered again; `RevealExpired` with the same `id` hides it.
#[tauri::command]
#[specta::specta]
pub async fn reveal_wallet_key(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    wallet_id: String,
    password: String,
) -> Result<RevealedKey, WalletError> {
    let (outer, events) = vault.call(|v| Ok(reveal_key_with(v, &wallet_id, password)));
    emit_events(&app, events);
    outer.map_err(WalletError::from).and_then(|inner| inner)
}
