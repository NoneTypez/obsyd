//! The data source whose API key was shown (S02's `settings/reveal_*`, S06): named by what its network key stands
//! for today — the network's name and the service of its own address, if it still has one. A network gone from the
//! core (an own network removed) has no name.

use super::LogError;
use super::audit::{AuditObject, AuditSource};
use crate::commands::net::resolve_sources;
use crate::commands::net::services::service_of;
use crate::db::{ChainSources, Database};

pub(super) fn source_of(database: &Database, network: &str) -> Result<AuditObject, LogError> {
    let Some(name) = resolve_sources(Some(database))
        .into_iter()
        .find(|source| source.network_key() == network)
        .map(|source| source.name)
    else {
        return Ok(AuditObject::SourceKey { source: None });
    };
    let service = ChainSources::new(database.clone())
        .for_chain(network)?
        .as_deref()
        .and_then(service_of)
        .map(|service| service.name.to_owned());
    Ok(AuditObject::SourceKey {
        source: Some(AuditSource {
            network: name,
            service,
        }),
    })
}
