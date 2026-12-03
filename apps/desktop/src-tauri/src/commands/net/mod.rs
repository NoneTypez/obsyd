//! Data sources and the connection indicator (X02, ADR 0037): which RPC each network is read from, a round of
//! questions through the sidecar, and the state the window shows.

mod app;
pub(crate) mod keys;
mod monitor;
pub(crate) mod services;
pub(crate) mod sources;
mod status;

pub use app::{
    NetStatusChanged, ROUND_PERIOD, check_sources, net_status, spawn_net_monitor, wake_net_monitor,
};
pub use keys::{SOURCE_KEYS, SourceKeys};
pub use monitor::{NetMonitor, source_answers};
pub use sources::{
    DEFAULT_SOURCES, DefaultSource, Source, SourceKind, network_key, resolve_sources,
    resolve_sources_with,
};
pub use status::{Connection, NetStatus, SourceStatus, iso_utc};

#[cfg(test)]
mod services_tests;
#[cfg(test)]
mod sources_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_bitcoin;
#[cfg(test)]
mod tests_exchanges;
#[cfg(test)]
mod tests_replies;
#[cfg(test)]
mod tests_solana;
