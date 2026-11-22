//! Data sources and the connection indicator (X02, ADR 0037): which RPC each network is read from, a round of
//! questions through the sidecar, and the state the window shows.

mod app;
mod monitor;
mod sources;
mod status;

pub use app::{
    NetStatusChanged, ROUND_PERIOD, check_sources, net_status, spawn_net_monitor, wake_net_monitor,
};
pub use monitor::NetMonitor;
pub use sources::{DEFAULT_SOURCES, DefaultSource, Source, SourceKind, resolve_sources};
pub use status::{Connection, NetStatus, SourceStatus, iso_utc};

#[cfg(test)]
mod sources_tests;
#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_bitcoin;
#[cfg(test)]
mod tests_exchanges;
#[cfg(test)]
mod tests_solana;
