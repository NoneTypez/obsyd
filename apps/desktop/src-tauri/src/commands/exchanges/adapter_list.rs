//! The own exchanges the screens name (E09b, ADR 0092): every installed adapter with the exchange name of its
//! manifest. An account of an adapter that is gone keeps its exchange, named by the adapter's key.

use serde::Serialize;
use serde_json::Value;
use specta::Type;

use crate::db::{Database, DbError, Plugins};

const PREFIX: &str = "adapter:";

/// An installed exchange adapter: its exchange as accounts name it, the name of its manifest and its switch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub struct AdapterExchange {
    /// `adapter:<key>`.
    pub exchange: String,
    pub name: String,
    pub enabled: bool,
}

fn exchange_name(manifest: &str) -> Option<String> {
    let manifest: Value = serde_json::from_str(manifest).ok()?;
    if manifest["kind"] != "adapter" {
        return None;
    }
    manifest["exchange"]["name"].as_str().map(str::to_owned)
}

/// Every installed adapter, by the order of the plugins.
pub(super) fn installed_adapters(database: &Database) -> Result<Vec<AdapterExchange>, DbError> {
    let plugins = Plugins::new(database.clone()).list()?;
    Ok(plugins
        .into_iter()
        .filter_map(|plugin| {
            let name = exchange_name(&plugin.manifest)?;
            Some(AdapterExchange {
                exchange: format!("{PREFIX}{}", plugin.key),
                name,
                enabled: plugin.enabled,
            })
        })
        .collect())
}

/// The name of an own exchange: its adapter's, or the key when the adapter is gone.
pub(super) fn adapter_name(adapters: &[AdapterExchange], exchange: &str) -> String {
    adapters
        .iter()
        .find(|adapter| adapter.exchange == exchange)
        .map(|adapter| adapter.name.clone())
        .unwrap_or_else(|| exchange.strip_prefix(PREFIX).unwrap_or(exchange).to_owned())
}
