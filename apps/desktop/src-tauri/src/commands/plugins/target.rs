//! The target of one item of a plugin's run as the sidecar gets it (PL02, ADR 0080 p. 8): the wallet of the item — or
//! its profile with the profile's wallets, by public address — the profile's accounts by service and login (never a
//! secret), the EVM wallet that signs, the profile's proxy with its password (a class 2 secret, ADR 0011: the
//! sidecar uses it for this target's requests; the plugin never sees it) and the EVM sources the core asks. A profile's
//! target also names the folder of the profile's browser (PL03, ADR 0093): `<app data>/browser/<profile id>`.

use std::path::Path;

use serde_json::{Value, json};
use zeroize::Zeroizing;

use super::PluginError;
use crate::commands::AppVault;
use crate::commands::net::{SourceKind, resolve_sources};
use crate::db::{Database, ProfileDetail, Profiles, Proxies, RunItem, Wallets};
use crate::signer::evm::CHAIN_KEY as EVM;

/// The services of accounts the SDK names; any other stored kind is `other`.
const SERVICES: [&str; 7] = [
    "twitter", "discord", "telegram", "github", "email", "phone", "other",
];

fn database(vault: &mut AppVault) -> Database {
    vault.store_mut().database()
}

fn wallets_json(wallets: &[crate::db::Wallet]) -> Vec<Value> {
    wallets
        .iter()
        .map(|wallet| json!({ "network": wallet.chain_key, "address": wallet.address }))
        .collect()
}

fn accounts_json(database: &Database, profile: &str) -> Result<Vec<Value>, PluginError> {
    let detail = ProfileDetail::new(database.clone()).read(profile)?;
    Ok(detail
        .accounts
        .iter()
        .map(|account| {
            let service = SERVICES
                .into_iter()
                .find(|known| *known == account.kind)
                .unwrap_or("other");
            json!({ "service": service, "login": account.login })
        })
        .collect())
}

/// The proxy of a profile with its password, or null; a proxy whose password cannot be read is a refusal.
fn proxy_json(vault: &mut AppVault, proxy_id: Option<&str>) -> Result<Value, PluginError> {
    let Some(id) = proxy_id else {
        return Ok(Value::Null);
    };
    let proxy = Proxies::new(database(vault)).get(id)?;
    let password: Option<Zeroizing<String>> = match proxy.secret_id {
        Some(secret) => Some(
            vault
                .proxy_password(secret)
                .map_err(|_| PluginError::Locked)?,
        ),
        None => None,
    };
    Ok(json!({
        "scheme": proxy.scheme,
        "host": proxy.host,
        "port": proxy.port,
        "login": proxy.login,
        "password": password.as_ref().map(|text| text.as_str()),
    }))
}

fn rpc_json(database: &Database) -> Value {
    let sources = resolve_sources(Some(database));
    let rpc: serde_json::Map<String, Value> = sources
        .iter()
        .filter(|source| source.kind == SourceKind::Evm)
        .map(|source| (source.network_key(), json!(source.rpc_url)))
        .collect();
    Value::Object(rpc)
}

/// `target`, `accounts`, `wallet`, `proxy`, `rpc` and `browser` of `plugin.run` for one item; `browsers` is the
/// application's folder of profile browsers.
pub fn target_of(
    vault: &mut AppVault,
    item: &RunItem,
    browsers: &Path,
) -> Result<Value, PluginError> {
    let database = database(vault);
    let wallet_id = item.wallet_id.as_deref().ok_or(PluginError::Storage)?;
    let wallet = Wallets::new(database.clone()).get(wallet_id)?;
    let signer =
        (wallet.chain_key == EVM).then(|| json!({ "id": wallet.id, "address": wallet.address }));
    let Some(profile_id) = wallet.profile_id.clone() else {
        return Ok(json!({
            "target": { "kind": "wallet", "profile": null, "wallets": wallets_json(&[wallet]) },
            "accounts": [],
            "wallet": signer,
            "proxy": null,
            "rpc": rpc_json(&database),
            "browser": null,
        }));
    };
    let profile = Profiles::new(database.clone()).get(&profile_id)?;
    let wallets = Wallets::new(database.clone()).of_profile(&profile_id)?;
    Ok(json!({
        "target": {
            "kind": "profile",
            "profile": { "id": profile.id, "name": profile.label },
            "wallets": wallets_json(&wallets),
        },
        "accounts": accounts_json(&database, &profile_id)?,
        "wallet": signer,
        "proxy": proxy_json(vault, profile.proxy_id.as_deref())?,
        "rpc": rpc_json(&database),
        "browser": { "dir": browsers.join(&profile.id).to_str().ok_or(PluginError::Storage)? },
    }))
}
