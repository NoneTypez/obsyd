//! Exchange reads of a plugin (PL07). `plugin_exchange_account`: the id of the exchange's **main** account, which the
//! sidecar's balance read signs its requests with (the core signs reads only, E01); the plugin never gets the id.
//! `plugin_deposit_address`: the target wallet's own stored deposit address (E05, the main account's first), or none.
//! The exchange is never asked for an address here: the one an account gives is shared by every wallet on it.

use serde::Deserialize;
use serde_json::{Value, json};

use super::{CallError, CallScope, database, from_db, parse, target};
use crate::commands::exchange_transfer::own_deposit;
use crate::db::{Exchanges, RunItem, Wallets};
use crate::signer::deposit::family_of;
use crate::signer::exchange::ExchangeId;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AccountRequest {
    run_id: String,
    item_id: String,
    exchange: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AddressRequest {
    run_id: String,
    item_id: String,
    exchange: String,
    network: String,
}

pub(super) fn exchange_account(scope: &CallScope<'_>, params: Value) -> Result<Value, CallError> {
    let request: AccountRequest = parse(params)?;
    let exchange = ExchangeId::parse(&request.exchange).ok_or(CallError::Invalid)?;
    target(scope, &request.run_id, &request.item_id)?;
    let main = Exchanges::new(database(scope)?)
        .main_of(exchange.as_str())
        .map_err(from_db)?
        .ok_or(CallError::NotFound)?;
    Ok(match scope.exchange_url {
        Some(origin) => json!({ "account": main, "baseUrl": origin }),
        None => json!({ "account": main }),
    })
}

pub(super) fn deposit_address(scope: &CallScope<'_>, params: Value) -> Result<Value, CallError> {
    let request: AddressRequest = parse(params)?;
    let exchange = ExchangeId::parse(&request.exchange).ok_or(CallError::Invalid)?;
    let family = family_of(&request.network).ok_or(CallError::Invalid)?;
    let item = target(scope, &request.run_id, &request.item_id)?;
    let database = database(scope)?;
    let Some(wallet) = wallet_of(&database, &item, family)? else {
        return Ok(json!({ "address": null }));
    };
    let own = own_deposit(&database, exchange, &wallet, &request.network).map_err(from_db)?;
    let address = own
        .filter(|row| row.memo.is_none())
        .and_then(|row| row.address);
    Ok(json!({ "address": address }))
}

/// The target's wallet of the family: the item's own, or its profile's.
fn wallet_of(
    database: &crate::db::Database,
    item: &RunItem,
    family: &str,
) -> Result<Option<String>, CallError> {
    let wallets = Wallets::new(database.clone());
    let wallet_id = item.wallet_id.as_deref().ok_or(CallError::NotFound)?;
    let wallet = wallets.get(wallet_id).map_err(from_db)?;
    let candidates = match &wallet.profile_id {
        Some(profile) => wallets.of_profile(profile).map_err(from_db)?,
        None => vec![wallet],
    };
    Ok(candidates
        .into_iter()
        .find(|it| it.chain_key == family)
        .map(|it| it.id))
}
