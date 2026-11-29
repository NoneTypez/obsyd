//! `account_token` (PL07): the token of the target profile's account of a service, as the `Authorization` header of
//! one request the sidecar sends for the plugin to one of the service's own hosts (a class 2 secret, ADR 0011). The
//! host is judged first: a host outside the core's table reads neither the target nor the vault.

use serde::Deserialize;
use serde_json::{Value, json};
use zeroize::Zeroizing;

use super::services::{ServiceAuth, auth_of};
use super::{CallError, CallScope, from_db, parse, target};
use crate::commands::AppVault;
use crate::db::{ProfileAccounts, RunItem, Wallets};
use crate::vault::{SecretId, VaultError};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TokenRequest {
    run_id: String,
    item_id: String,
    service: String,
    login: Option<String>,
    host: String,
}

pub(super) fn account_token(scope: &CallScope<'_>, params: Value) -> Result<Value, CallError> {
    let request: TokenRequest = parse(params)?;
    let auth = auth_of(&request.service, &request.host).ok_or(CallError::HostNotAllowed)?;
    let item = target(scope, &request.run_id, &request.item_id)?;
    let (header, _) = scope
        .vault
        .call(|vault| Ok(header_of(vault, &item, &request, auth)));
    let header = header.map_err(|_| CallError::Locked)??;
    Ok(json!({ "header": header.as_str() }))
}

fn header_of(
    vault: &mut AppVault,
    item: &RunItem,
    request: &TokenRequest,
    auth: &ServiceAuth,
) -> Result<Zeroizing<String>, CallError> {
    let secret = secret_of(vault, item, &request.service, request.login.as_deref())?;
    let token = vault.account_token(secret).map_err(from_vault)?;
    Ok(auth.header(&token))
}

/// The record of the target profile's account of `service`: chosen by `login` when given, the only one otherwise
/// (several without a login are `Invalid`); none, or one without a secret, is `NotFound`.
pub(super) fn secret_of(
    vault: &mut AppVault,
    item: &RunItem,
    service: &str,
    login: Option<&str>,
) -> Result<SecretId, CallError> {
    let database = vault.store_mut().database();
    let wallet_id = item.wallet_id.as_deref().ok_or(CallError::NotFound)?;
    let wallet = Wallets::new(database.clone())
        .get(wallet_id)
        .map_err(from_db)?;
    let profile = wallet.profile_id.ok_or(CallError::NotFound)?;
    let accounts = ProfileAccounts::new(database)
        .of_service(&profile, service)
        .map_err(from_db)?;
    let account = match login {
        Some(login) => accounts.iter().find(|it| it.login == login),
        None if accounts.len() > 1 => return Err(CallError::Invalid),
        None => accounts.first(),
    };
    account
        .and_then(|it| it.secret_id)
        .ok_or(CallError::NotFound)
}

/// A record of another kind than asked is nothing to give.
pub(super) fn from_vault(error: VaultError) -> CallError {
    match error {
        VaultError::Locked => CallError::Locked,
        _ => CallError::NotFound,
    }
}
