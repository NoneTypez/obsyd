//! The cells of the wallets file as the reference writes them (W08, ADR 0050): the network as its family label
//! (`EVM`), the balances under the name of each network the core knows (the defaults in the reference order, then
//! own networks), the native coin first and the others by symbol; a key the core does not know stays under the key
//! itself, after the known ones. Applied to the preview and to the file alike; `db` keeps the stored keys.

use std::collections::BTreeMap;

use crate::commands::net::{Source, resolve_sources};
use crate::db::{Database, ExportRow, ExportSet, RawCell, set_def};

/// The networks the core knows, in their order: key, name, native coin.
pub struct Networks(Vec<(String, String, String)>);

impl Networks {
    #[cfg(test)]
    pub fn new(list: Vec<(String, String, String)>) -> Self {
        Self(list)
    }

    /// The networks of `resolve_sources`: the defaults and the own networks of the open vault.
    pub fn of(database: &Database) -> Self {
        let sources: Vec<Source> = resolve_sources(Some(database));
        Self(
            sources
                .into_iter()
                .map(|source| (source.network_key(), source.name, source.symbol))
                .collect(),
        )
    }

    fn find(&self, key: &str) -> Option<(usize, &str, &str)> {
        self.0
            .iter()
            .enumerate()
            .find(|(_, (k, ..))| k == key)
            .map(|(i, (_, name, symbol))| (i, name.as_str(), symbol.as_str()))
    }
}

/// The label the reference gives a family of networks (`prototype/data.js`, `CHAIN_LABEL`).
pub fn family_label(chain: &str) -> String {
    let label = match chain {
        "evm" => "EVM",
        "bitcoin" => "BTC",
        "solana" => "SOL",
        "cosmos" => "ATOM",
        "ton" => "TON",
        "sui" => "SUI",
        other => other,
    };
    label.to_owned()
}

/// `<key> <asset> <amount>` lines regrouped as a network name line followed by `<asset> <amount>` lines.
pub fn balances_cell(raw: &str, networks: &Networks) -> String {
    // (known order or after them, key) → (native coin first, asset) → line
    let mut groups: BTreeMap<(usize, String), BTreeMap<(bool, String), String>> = BTreeMap::new();
    for line in raw.lines().filter(|line| !line.is_empty()) {
        let (key, rest) = line.split_once(' ').unwrap_or((line, ""));
        let asset = rest.split(' ').next().unwrap_or_default();
        let (order, native) = match networks.find(key) {
            Some((i, _, symbol)) => (i, asset == symbol),
            None => (usize::MAX, false),
        };
        groups
            .entry((order, key.to_owned()))
            .or_default()
            .insert((!native, asset.to_owned()), rest.to_owned());
    }
    let mut out: Vec<String> = Vec::new();
    for ((_, key), lines) in groups {
        let name = networks
            .find(&key)
            .map_or(key.as_str(), |(_, name, _)| name);
        out.push(name.to_owned());
        out.extend(lines.into_values());
    }
    out.join("\n")
}

fn column(set: ExportSet, key: &str) -> Option<usize> {
    set_def(set).columns.iter().position(|c| c.key == key)
}

/// Reshapes the open cells of the wallets set; other sets are left as they are.
pub fn shape_rows(set: ExportSet, rows: &mut [ExportRow], networks: &Networks) {
    if set != ExportSet::Wallets {
        return;
    }
    let (network, balances) = (column(set, "network"), column(set, "balances"));
    for row in rows {
        for (index, cell) in row.cells.iter_mut().enumerate() {
            let RawCell::Value(Some(text)) = cell else {
                continue;
            };
            if Some(index) == network {
                *text = family_label(text);
            } else if Some(index) == balances {
                *text = balances_cell(text, networks);
            }
        }
    }
}
