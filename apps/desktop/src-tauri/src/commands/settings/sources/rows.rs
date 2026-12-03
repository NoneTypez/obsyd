//! The networks as the settings screen lists them (S02): the order of the indicator, the stored address without its
//! key, the service it belongs to and whether a key is kept.

use std::collections::HashMap;

use super::{NetworkSourceRow, SourceError, SourceMode};
use crate::commands::AppVault;
use crate::commands::net::services::service_of;
use crate::commands::net::{DEFAULT_SOURCES, Source, SourceKeys, resolve_sources_with};
use crate::db::{ChainSources, Database, DbError, EvmChain, EvmChains, OwnSource};
use crate::vault::VaultState;

pub(super) fn from_db(error: DbError) -> SourceError {
    match error {
        DbError::Closed => SourceError::Locked,
        _ => SourceError::Storage,
    }
}

pub(super) fn open_database(vault: &mut AppVault) -> Result<Database, SourceError> {
    match vault.status()? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(SourceError::Locked),
    }
}

fn is_default(chain_id: u64) -> bool {
    DEFAULT_SOURCES.iter().any(|d| d.chain_id == chain_id)
}

/// The sources of the moment without any key: the addresses as stored.
pub(super) fn bare_sources(database: &Database) -> Vec<Source> {
    resolve_sources_with(Some(database), &SourceKeys::default())
}

/// The source of a network key, as the core reads it now (with the keys given).
pub(super) fn source_of(
    database: &Database,
    keys: &SourceKeys,
    network: &str,
) -> Result<Source, SourceError> {
    resolve_sources_with(Some(database), keys)
        .into_iter()
        .find(|source| source.network_key() == network)
        .ok_or(SourceError::UnknownNetwork)
}

/// The address «Default» means: the public node of a network the core knows, else the address an own network was
/// added with.
pub(super) fn default_url(database: &Database, network: &str) -> Result<String, SourceError> {
    let own = EvmChains::new(database.clone()).list().map_err(from_db)?;
    if let Some(chain) = own.iter().find(|c| {
        !is_default(c.chain_id) && crate::commands::net::network_key(c.chain_id) == network
    }) {
        return Ok(chain.rpc_url.clone());
    }
    public_url(network).ok_or(SourceError::UnknownNetwork)
}

/// The public address of a network the core knows.
fn public_url(network: &str) -> Option<String> {
    use crate::commands::net::sources::{
        BITCOIN_API, COSMOS_REST, SOLANA_RPC, SUI_GRAPHQL, TON_API,
    };
    let keyed = [
        ("bitcoin", BITCOIN_API),
        ("solana", SOLANA_RPC),
        ("cosmos", COSMOS_REST),
        ("ton", TON_API),
        ("sui", SUI_GRAPHQL),
    ];
    if let Some((_, url)) = keyed.iter().find(|(key, _)| *key == network) {
        return Some((*url).to_owned());
    }
    DEFAULT_SOURCES
        .iter()
        .find(|d| crate::commands::net::network_key(d.chain_id) == network)
        .map(|d| d.rpc_url.to_owned())
}

fn row(source: &Source, stored: Option<&OwnSource>, own: Option<&EvmChain>) -> NetworkSourceRow {
    let network = source.network_key();
    let own_network = own.filter(|chain| !is_default(chain.chain_id));
    let rpc_url = stored
        .map(|s| s.rpc_url.clone())
        .or_else(|| own.map(|chain| chain.rpc_url.clone()));
    NetworkSourceRow {
        network,
        name: source.name.clone(),
        own_chain_id: own_network.map(|chain| chain.chain_id),
        mode: if rpc_url.is_some() {
            SourceMode::Custom
        } else {
            SourceMode::Default
        },
        service: rpc_url
            .as_deref()
            .and_then(service_of)
            .map(|s| s.name.to_owned()),
        rpc_url,
        key_set: stored.is_some_and(|s| s.secret_id.is_some()),
    }
}

/// Every network the core reads, in the order of the indicator.
pub fn list_with(vault: &mut AppVault) -> Result<Vec<NetworkSourceRow>, SourceError> {
    let database = open_database(vault)?;
    let stored: HashMap<String, OwnSource> = ChainSources::new(database.clone())
        .list()
        .map_err(from_db)?
        .into_iter()
        .map(|s| (s.chain_key.clone(), s))
        .collect();
    let own = EvmChains::new(database.clone()).list().map_err(from_db)?;
    Ok(bare_sources(&database)
        .iter()
        .map(|source| {
            let network = source.network_key();
            let chain = own.iter().find(|c| {
                source.kind == crate::commands::net::SourceKind::Evm
                    && crate::commands::net::network_key(c.chain_id) == network
            });
            row(source, stored.get(&network), chain)
        })
        .collect())
}
