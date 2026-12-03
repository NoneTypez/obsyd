//! The data sources tab (S02, ST-03): the indicator's sources with how long a network took to answer, when each last
//! answered, and how many requests its host used of its budget in the last minute — the gate of the sidecar counts
//! them by host (ADR 0097). A host backed off after a refusal reads «rate limit reached»; an exchange whose last read
//! was refused for its key reads «signature rejected» (S06).

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::commands::exchange_name;
use crate::commands::net::services::authority_of;
use crate::commands::net::{Connection, NetStatus, Source, SourceStatus};
use crate::commands::prices::PRICE_API;
use crate::signer::exchange::{ExchangeId, SigningPolicy};

/// One host as the gate tells it (`net.usage`).
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostUse {
    pub host: String,
    pub used: u32,
    pub limit: Option<u32>,
    pub limited_until: Option<f64>,
}

/// Why a source does not answer, when the core knows: its host is waited out after a 429 (`rate`), or an exchange
/// refused the signature of its key in its last balance read (`sign`, S06; built-in exchanges only).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum SourceReason {
    Rate,
    Sign,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceDetail {
    pub name: String,
    /// The network key of a network's source; `null` for an exchange or the rates.
    pub network: Option<String>,
    pub up: bool,
    pub reply_ms: Option<u32>,
    pub last_ok: Option<String>,
    pub reason: Option<SourceReason>,
    /// Requests of the last minute; `null` before any.
    pub used: Option<u32>,
    /// The host's budget a minute; `null` for a host without one.
    pub limit: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceDetails {
    pub connection: Connection,
    pub networks: Vec<SourceDetail>,
    pub exchanges: Vec<SourceDetail>,
    pub rates: Vec<SourceDetail>,
    pub last_ok: Option<String>,
}

fn exchange_host(name: &str) -> Option<String> {
    let exchange = ExchangeId::ALL
        .into_iter()
        .find(|id| exchange_name(*id) == name)?;
    let policy = SigningPolicy::production();
    let origin = policy.origins(exchange).first().map(|o| (*o).to_owned())?;
    authority_of(&origin)
}

fn detail(
    status: &SourceStatus,
    network: Option<String>,
    host: Option<String>,
    reply_ms: Option<u32>,
    usage: &[HostUse],
) -> SourceDetail {
    let used = host.and_then(|host| usage.iter().find(|u| u.host == host));
    SourceDetail {
        name: status.name.clone(),
        network,
        up: status.up,
        reply_ms: reply_ms.filter(|_| status.up),
        last_ok: status.last_ok.clone(),
        reason: used
            .is_some_and(|u| u.limited_until.is_some())
            .then_some(SourceReason::Rate),
        used: used.map(|u| u.used),
        limit: used.and_then(|u| u.limit),
    }
}

/// The sources of the indicator with their replies, the gate's counts and the exchanges that refused a key.
pub fn details_of(
    status: &NetStatus,
    sources: &[Source],
    reply_ms: &dyn Fn(&str) -> Option<u32>,
    key_refused: &dyn Fn(&str) -> bool,
    usage: &[HostUse],
) -> SourceDetails {
    let networks = status
        .networks
        .iter()
        .map(|s| {
            let source = sources.iter().find(|source| source.name == s.name);
            let host = source.and_then(|source| authority_of(&source.rpc_url));
            detail(
                s,
                source.map(Source::network_key),
                host,
                reply_ms(&s.name),
                usage,
            )
        })
        .collect();
    let exchanges = status
        .exchanges
        .iter()
        .map(|s| {
            let mut detail = detail(s, None, exchange_host(&s.name), None, usage);
            if !s.up && key_refused(&s.name) {
                detail.reason = Some(SourceReason::Sign);
            }
            detail
        })
        .collect();
    let rates = status
        .rates
        .iter()
        .map(|s| detail(s, None, authority_of(PRICE_API), None, usage))
        .collect();
    SourceDetails {
        connection: status.connection,
        networks,
        exchanges,
        rates,
        last_ok: status.last_ok.clone(),
    }
}

/// The gate's answer (`net.usage`) as hosts; a malformed answer counts nothing.
pub fn usage_of(answer: &serde_json::Value) -> Vec<HostUse> {
    answer
        .get("hosts")
        .and_then(|hosts| serde_json::from_value(hosts.clone()).ok())
        .unwrap_or_default()
}
