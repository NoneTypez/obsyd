//! «Add token by contract» (W11, ADR 0103): a token the core cannot find by itself — no keyless explorer on BSC,
//! Arbitrum and Base — is kept on the wallet by its contract. The core describes it once through the sidecar
//! (`evm.tokenMeta`) and keeps it like a found token, shown, so the spam rule never hides it; every refresh then
//! reads its balance and price as for any found token (N09). The log names the network only.

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, Manager};

use super::WalletError;
use super::flow::{audit, from_db, open_database};
use crate::commands::evm_data::tokens_of;
use crate::commands::net::{SourceKind, iso_utc, resolve_sources};
use crate::commands::tokens::{ChainMeta, FoundNode, clean_symbol, display_name};
use crate::commands::vault::emit_events;
use crate::commands::{NODE_CALL_TIMEOUT, NodeError, SidecarNode, SidecarSlot, VaultHandle};
use crate::db::{
    Database, DbError, FoundToken, FoundTokens, MAX_FOUND_PER_WALLET, TokenMeta, Wallets,
};
use crate::sidecar::SidecarError;
use crate::signer::evm::{CHAIN_KEY, EvmAddress};
use crate::vault::{Clock, SystemClock, VaultEvent};

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct TokenByContract {
    pub wallet_id: String,
    /// The network key, `evm:<chain id>`.
    pub network: String,
    pub contract: String,
}

/// The token as the panel will name it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct AddedToken {
    pub name: String,
}

/// Asks a node what tokens are: the sidecar's `evm.tokenMeta`, or a stand-in in tests.
pub type MetaAsk<'a> = dyn Fn(&str, &[String]) -> Result<Vec<ChainMeta>, NodeError> + 'a;

type Outcome<T> = (Result<T, WalletError>, Vec<VaultEvent>);

pub fn add_token_with(
    vault: &VaultHandle,
    ask: &MetaAsk,
    request: &TokenByContract,
    now: &str,
) -> Outcome<AddedToken> {
    let Ok(contract) = EvmAddress::parse(&request.contract) else {
        return (Err(WalletError::NotAContract), Vec::new());
    };
    let (database, events) = vault.call(|v| Ok(open_database(v)));
    let database = database.unwrap_or(Err(WalletError::Storage));
    let token = contract.to_string();
    (
        database.and_then(|db| add(&db, ask, request, &token, now)),
        events,
    )
}

fn add(
    database: &Database,
    ask: &MetaAsk,
    request: &TokenByContract,
    token: &str,
    now: &str,
) -> Result<AddedToken, WalletError> {
    match Wallets::new(database.clone()).get(&request.wallet_id) {
        Ok(wallet) if wallet.chain_key == CHAIN_KEY => {}
        Ok(_) | Err(DbError::NotFound) => return Err(WalletError::UnknownWallet),
        Err(error) => return Err(from_db(error)),
    }
    let network = request.network.as_str();
    let rpc_url = resolve_sources(Some(database))
        .into_iter()
        .find(|s| s.kind == SourceKind::Evm && s.network_key() == network)
        .map(|s| s.rpc_url)
        .ok_or(WalletError::UnknownNetwork)?;
    if tokens_of(network)
        .iter()
        .any(|listed| listed.address.eq_ignore_ascii_case(token))
    {
        return Err(WalletError::TokenListed);
    }
    let found = FoundToken {
        wallet_id: request.wallet_id.clone(),
        chain_key: network.to_owned(),
        token: token.to_owned(),
    };
    let store = FoundTokens::new(database.clone());
    let (kept, count) = store.kept_by(&found).map_err(from_db)?;
    if !kept && count >= MAX_FOUND_PER_WALLET {
        return Err(WalletError::TokenLimit);
    }
    let name = describe(&store, ask, &rpc_url, &found, now)?;
    store.track(&[found], now).map_err(from_db)?;
    store
        .set_hidden(network, token, Some(false))
        .map_err(from_db)?;
    audit(database, "token_add", &format!("network={network}"))?;
    Ok(AddedToken { name })
}

/// The name of the token: from its description, asked of the node once.
fn describe(
    store: &FoundTokens,
    ask: &MetaAsk,
    rpc_url: &str,
    found: &FoundToken,
    now: &str,
) -> Result<String, WalletError> {
    let token = found.token.as_str();
    if let Some(meta) = store.meta(&found.chain_key).map_err(from_db)?.get(token) {
        return Ok(display_name(token, meta.symbol.as_deref()));
    }
    let answer = ask(rpc_url, &[token.to_owned()]).map_err(|_| WalletError::NetworkUnavailable)?;
    let told = answer
        .into_iter()
        .next()
        .ok_or(WalletError::NetworkUnavailable)?;
    let decimals = told
        .decimals
        .filter(|d| *d <= 255)
        .ok_or(WalletError::NotAToken)?;
    let symbol = clean_symbol(told.symbol.as_deref());
    let meta = TokenMeta {
        chain_key: found.chain_key.clone(),
        token: token.to_owned(),
        symbol: symbol.clone(),
        decimals,
        program: None,
    };
    store.put_meta(&[meta], now).map_err(from_db)?;
    Ok(display_name(token, symbol.as_deref()))
}

/// Keeps a token on a wallet by its contract (W11): the window refreshes the wallet afterwards.
#[tauri::command]
#[specta::specta]
pub async fn add_wallet_token(
    app: AppHandle,
    request: TokenByContract,
) -> Result<AddedToken, WalletError> {
    let task = tauri::async_runtime::spawn_blocking(move || {
        let supervisor = app.state::<SidecarSlot>().current();
        let node = SidecarNode(|method: &str, params| match &supervisor {
            Some(supervisor) => supervisor.call(method, params, NODE_CALL_TIMEOUT),
            None => Err(SidecarError::NotRunning),
        });
        let ask = |url: &str, tokens: &[String]| node.evm_token_meta(url, tokens);
        let now = iso_utc(SystemClock.now_ms());
        let (result, events) = add_token_with(&app.state::<VaultHandle>(), &ask, &request, &now);
        emit_events(&app, events);
        result
    });
    task.await.unwrap_or(Err(WalletError::Storage))
}
