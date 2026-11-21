//! The connection state the window shows (X02, ADR 0037) and the time written in it.

use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "lowercase")]
pub enum Connection {
    Ok,
    Partial,
    Off,
}

/// One source as the popover lists it: no address, no secret.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SourceStatus {
    pub name: String,
    pub up: bool,
    /// When it last answered (ISO 8601 UTC), if it ever did in this run.
    pub last_ok: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct NetStatus {
    pub connection: Connection,
    pub networks: Vec<SourceStatus>,
    pub exchanges: Vec<SourceStatus>,
    /// The price source after the last balance refresh that asked it (D02, Q51); empty before.
    pub rates: Vec<SourceStatus>,
    /// The latest answer of any source: the time of the last data.
    pub last_ok: Option<String>,
}

impl Default for NetStatus {
    fn default() -> Self {
        Self {
            connection: Connection::Off,
            networks: Vec::new(),
            exchanges: Vec::new(),
            rates: Vec::new(),
            last_ok: None,
        }
    }
}

pub use crate::db::iso_utc;
