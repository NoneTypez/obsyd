//! The registry of the export (ADR 0033): data, not code per set. A data set has an id (`ex2.ds.<id>`), columns
//! (`ex2.col.<key>`) and one query. A column is open or gated; a gated column reads only the id of a secret, and the
//! vault decrypts it after the password and the word. `covers` names the fields of the database a column exports.

use serde::{Deserialize, Serialize};
use specta::Type;

/// The data sets of the reference, in its order.
#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, Type,
)]
#[serde(rename_all = "snake_case")]
pub enum ExportSet {
    Wallets,
    Profiles,
    Balances,
    Transactions,
    Exchanges,
    ExchangeBalances,
    ExchangeAddresses,
    Projects,
    ProjectTasks,
    ProjectVolume,
    Runs,
    RunEvents,
    Audit,
    Plugins,
    Settings,
    Prices,
    Snapshots,
}

pub const ALL_SETS: [ExportSet; 17] = [
    ExportSet::Wallets,
    ExportSet::Profiles,
    ExportSet::Balances,
    ExportSet::Transactions,
    ExportSet::Exchanges,
    ExportSet::ExchangeBalances,
    ExportSet::ExchangeAddresses,
    ExportSet::Projects,
    ExportSet::ProjectTasks,
    ExportSet::ProjectVolume,
    ExportSet::Runs,
    ExportSet::RunEvents,
    ExportSet::Audit,
    ExportSet::Plugins,
    ExportSet::Settings,
    ExportSet::Prices,
    ExportSet::Snapshots,
];

/// How a cell is written: `Text` is guarded against spreadsheet formulas, `Number` comes from the core's formatter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Text,
    Number,
}

/// Which secret a gated column holds; the commands ask the vault for it by the id the query returns.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reading {
    WalletKey,
    AccountSecret,
    ProxyPassword,
    /// The API key of an exchange account: public, but kept in the account's vault record (E01, ADR 0059).
    ExchangeApiKey,
    ExchangeApiSecret,
    ExchangePassphrase,
    ServiceApiKey,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gate {
    Open,
    Secret(Reading),
}

#[derive(Debug)]
pub struct ColumnDef {
    pub key: &'static str,
    pub format: Format,
    pub gate: Gate,
    /// `table.column` fields this column exports (directly, folded into a name, or summed).
    pub covers: &'static [&'static str],
}

#[derive(Debug)]
pub struct SetDef {
    pub id: &'static str,
    pub columns: &'static [ColumnDef],
    /// The rows have a time and can be narrowed to a period (L02): the query takes `?3`, the oldest time (ISO UTC)
    /// or NULL for all time.
    pub period: bool,
    /// Returns `row_id` and then one value per column, in order. `?1` is a JSON array of row ids or NULL for all
    /// rows, `?2` the row limit (-1 for none). A gated column returns secret ids, one per line.
    pub(super) query: &'static str,
}

impl SetDef {
    /// The query, for the checks of the lists it names (L02).
    #[cfg(test)]
    pub fn query_text(&self) -> &'static str {
        self.query
    }
}

pub const fn text(key: &'static str, covers: &'static [&'static str]) -> ColumnDef {
    ColumnDef {
        key,
        format: Format::Text,
        gate: Gate::Open,
        covers,
    }
}

pub const fn number(key: &'static str, covers: &'static [&'static str]) -> ColumnDef {
    ColumnDef {
        key,
        format: Format::Number,
        gate: Gate::Open,
        covers,
    }
}

pub const fn secret(
    key: &'static str,
    reading: Reading,
    covers: &'static [&'static str],
) -> ColumnDef {
    ColumnDef {
        key,
        format: Format::Text,
        gate: Gate::Secret(reading),
        covers,
    }
}

/// Columns of the reference that have no source in the database yet: `(set, column, task that brings it)`.
/// Their cells are empty; a gated one never reaches the vault.
#[cfg(test)]
pub const PENDING_COLUMNS: [(&str, &str, &str); 0] = [];

/// Data sets whose table does not exist yet: `(set, task)`. They export the header only.
#[cfg(test)]
pub const PENDING_SETS: [(&str, &str); 0] = [];

pub fn set_def(set: ExportSet) -> &'static SetDef {
    use super::{
        sets_exchanges as ex, sets_other as other, sets_people as people, sets_projects as pj,
    };
    match set {
        ExportSet::Wallets => &people::WALLETS,
        ExportSet::Profiles => &people::PROFILES,
        ExportSet::Balances => &people::BALANCES,
        ExportSet::Transactions => &people::TRANSACTIONS,
        ExportSet::Exchanges => &ex::EXCHANGES,
        ExportSet::ExchangeBalances => &ex::EXCHANGE_BALANCES,
        ExportSet::ExchangeAddresses => &ex::EXCHANGE_ADDRESSES,
        ExportSet::Projects => &pj::PROJECTS,
        ExportSet::ProjectTasks => &pj::PROJECT_TASKS,
        ExportSet::ProjectVolume => &pj::PROJECT_VOLUME,
        ExportSet::Runs => &pj::RUNS,
        ExportSet::RunEvents => &pj::RUN_EVENTS,
        ExportSet::Audit => &other::AUDIT,
        ExportSet::Plugins => &other::PLUGINS,
        ExportSet::Settings => &other::SETTINGS,
        ExportSet::Prices => &other::PRICES,
        ExportSet::Snapshots => &other::SNAPSHOTS,
    }
}
