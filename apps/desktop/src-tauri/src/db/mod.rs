//! The encrypted SQLCipher database and its migrations (K02). SQL and `rusqlite` live here and nowhere else.

mod backup_file;
mod balances;
mod browser_profiles;
mod chain_sources;
mod connection;
mod dashboard_overview;
mod dashboard_tiles;
pub mod decimal;
mod deposit_addresses;
mod error;
mod evm_chains;
mod exchange_accounts_view;
mod exchange_balances;
mod exchange_overview;
mod exchanges;
mod export;
mod found_tokens;
mod handle;
mod ids;
mod journal;
mod journal_audit;
mod keyfile;
mod migrate;
mod plugin_page;
mod plugins;
mod portfolio_history;
mod prefs;
mod prices;
mod profile_accounts;
mod profile_detail;
mod profile_overview;
mod profiles;
mod project_marks;
mod project_tasks;
mod project_volume;
mod projects;
mod proxies;
mod run_candidates;
mod run_detail;
mod run_items;
mod runs;
mod runs_overview;
mod settings;
mod snapshot;
mod spot;
mod store;
mod time;
mod transaction_values;
mod transactions;
mod valuation;
mod wallet_detail;
mod wallet_overview;
mod wallets;

pub use balances::{Balance, BalanceUpdate, Balances};
pub use browser_profiles::{BROWSER_FOLDER, remove_browser_profile, remove_browser_profiles};
pub use chain_sources::{ChainSources, OwnSource};
pub use dashboard_overview::{DashboardOverview, DashboardSummary, SetupSteps, TOP_WALLETS};
pub use dashboard_tiles::{
    DashboardCounts, DashboardTiles, DashboardTilesSummary, TODO_TASKS, TodoTask,
};
pub use deposit_addresses::{
    AddressSource, Binding, DepositAddresses, DepositRow, NewAddress, Waiting,
};
pub use error::{DbError, Violation};
pub use evm_chains::{EvmChain, EvmChains, NewEvmChain};
pub use exchange_accounts_view::{AccountView, ExchangeAccountsView};
pub use exchange_balances::{
    AccountHoldings, ExchangeAsset, ExchangeBalances, ExchangeHolding, ExchangeWallet,
};
pub use exchange_overview::{ExchangeCounts, ExchangeOverview, ExchangeSummary};
pub use exchanges::{
    DepositAddress, ExchangeKind, Exchanges, NewDepositAddress, NewExchangeAccount, StoredAccount,
};
pub use export::{
    ALL_SETS, ColumnDef, ExportRow, ExportSet, Exports, Format, Gate, RawCell, Reading, SetDef,
    set_def,
};
pub use found_tokens::{
    FoundToken, FoundTokens, MAX_FOUND_PER_WALLET, TokenCandidate, TokenMeta, TrackReport,
};
pub use handle::{Batch, Database};
pub use ids::new_id;
pub use journal::{Journal, JournalFilter, JournalPage, JournalRow, JournalRun};
pub use journal_audit::{AccountName, AuditEntry, WalletName};
pub use migrate::{
    MIGRATIONS, Migration, apply as apply_migrations, current_version, latest_version,
};
pub use plugin_page::{PluginDetail, PluginRunSummary, PluginUse};
pub use plugins::{InstallKind, Installed, InstalledPlugin, PluginInstall, PluginSummary, Plugins};
pub use portfolio_history::{AssetQuote, ChartGrid, HistoryPoint, PortfolioHistory, SnapshotScope};
pub use prefs::{Language, PREFS_FILE, read_language, write_language};
pub use prices::{Price, PriceUpdate, Prices};
pub use profile_accounts::{Account, NewAccount, ProfileAccounts};
pub use profile_detail::{
    ProfileAccount, ProfileDetail, ProfilePageData, ProfileProject, ProfileProxy, ProfileWallet,
};
pub use profile_overview::{GroupCounts, GroupSummary, ProfileOverview, ProfileSummary};
pub use profiles::{DeletionCounts, NewProfile, Profile, ProfileGroup, Profiles};
pub use project_marks::{MatrixRow, MatrixTask, MatrixWallet, ProjectMarks, ProjectMatrix};
pub use project_tasks::{ProjectTask, ProjectTasks, TaskMove, TaskPlugin};
pub use project_volume::{ProfileVolume, ProjectVolume, ProjectVolumes};
pub use projects::{NewProject, ProjectSummary, Projects};
pub use proxies::{DeletedProxy, NewProxy, Proxies, Proxy, ProxyCheck, ProxySummary};
pub use run_candidates::{Candidate, RunCandidates};
pub use run_detail::{LogPage, LogRow, RunLabel, RunTarget};
pub use run_items::{EventRow, ItemStatus, RunItem};
pub use runs::{
    AllowKind, Allowed, NewRun, RunEnd, RunEvent, RunPlugin, RunRecord, RunStatus, RunStop, Runs,
};
pub use runs_overview::{RunSummary, RunTargets};
pub use settings::{ActivityEntry, ActivityLog, Settings};
pub use spot::{SpotAsset, SpotHoldings, SpotLot};
pub use store::{Paths, SqliteStore};
pub use time::{iso_utc, ms_from_iso};
pub use transactions::{Fee, NewTransaction, Transaction, Transactions, TxDirection, TxStatus};
pub use valuation::{Portfolio, PortfolioTotals, Snapshot, Usd};
pub use wallet_detail::{HeldAsset, WalletDetail};
pub use wallet_overview::{WalletOverview, WalletSummary};
pub use wallets::{NewWallet, Wallet, WalletOrigin, Wallets};

#[cfg(test)]
mod asset_quotes_tests;
#[cfg(test)]
mod balances_tests;
#[cfg(test)]
mod chain_sources_tests;
#[cfg(test)]
mod dashboard_overview_tests;
#[cfg(test)]
mod dashboard_tiles_tests;
#[cfg(test)]
mod decimal_tests;
#[cfg(test)]
mod deposit_addresses_tests;
#[cfg(test)]
mod evm_chains_tests;
#[cfg(test)]
mod exchange_balances_tests;
#[cfg(test)]
mod exchange_funding_tests;
#[cfg(test)]
mod exchanges_tests;
#[cfg(test)]
mod found_tokens_tests;
#[cfg(test)]
mod journal_audit_tests;
#[cfg(test)]
mod journal_tests;
#[cfg(test)]
mod migrate_deposit_tests;
#[cfg(test)]
mod migrate_fee_tests;
#[cfg(test)]
mod migrate_funding_tests;
#[cfg(test)]
mod migrate_plugins_tests;
#[cfg(test)]
mod migrate_rebuild_tests;
#[cfg(test)]
mod migrate_run_items_tests;
#[cfg(test)]
mod plugin_page_tests;
#[cfg(test)]
mod plugins_manage_tests;
#[cfg(test)]
mod plugins_tests;
#[cfg(test)]
mod portfolio_history_tests;
#[cfg(test)]
mod profile_accounts_tests;
#[cfg(test)]
mod profile_detail_tests;
#[cfg(test)]
mod profile_overview_tests;
#[cfg(test)]
mod profiles_tests;
#[cfg(test)]
mod project_marks_tests;
#[cfg(test)]
mod project_tasks_tests;
#[cfg(test)]
mod project_volume_tests;
#[cfg(test)]
mod projects_tests;
#[cfg(test)]
mod proxies_tests;
#[cfg(test)]
mod repo_tests;
#[cfg(test)]
mod run_candidates_tests;
#[cfg(test)]
mod run_detail_tests;
#[cfg(test)]
mod run_items_tests;
#[cfg(test)]
mod runs_overview_tests;
#[cfg(test)]
mod runs_tests;
#[cfg(test)]
mod schema_rules_tests;
#[cfg(test)]
mod schema_tests;
#[cfg(test)]
mod snapshot_compaction_tests;
#[cfg(test)]
mod spot_tests;
#[cfg(test)]
mod token_spam_tests;
#[cfg(test)]
mod transaction_values_tests;
#[cfg(test)]
mod transactions_tests;
#[cfg(test)]
mod valuation_tests;
#[cfg(test)]
mod wallet_detail_tests;
#[cfg(test)]
mod wallet_overview_tests;
#[cfg(test)]
pub(crate) use export::fixture as export_fixture;
#[cfg(test)]
pub(crate) use export::journal_fixture;
#[cfg(test)]
pub(crate) mod test_support;
