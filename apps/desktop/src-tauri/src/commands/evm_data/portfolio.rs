//! A balance refresh that values the portfolio (D01, ADR 0039): balances first; when any source answered, the
//! prices, then every balance valued with the stored prices and a snapshot (D6). A silent price source is named in
//! the report and the last prices keep valuing.

use super::{
    DataError, DataNode, Outcome, RefreshReport, from_db, open_database, refresh_balances_with,
};
use crate::commands::net::Source;
use crate::commands::prices::{
    PRICE_SOURCE, PriceNode, found_priced, refresh_prices_with, value_portfolio,
};
use crate::commands::tokens::clean_symbol;
use crate::commands::{
    ExchangeError, ExchangeNode, ExchangeReport, VaultHandle, Venue, exchange_name,
    refresh_exchanges_with,
};
use crate::db::{Database, FoundTokens, Prices};

/// A node that reads balances and prices (the sidecar does both), from several threads at once.
pub trait PortfolioNode: DataNode + PriceNode {}

impl<T: DataNode + PriceNode> PortfolioNode for T {}

fn value(
    database: &Database,
    node: &dyn PriceNode,
    mut report: RefreshReport,
    now: &str,
) -> Result<RefreshReport, DataError> {
    let found = found_priced(database).map_err(from_db)?;
    let prices = Prices::new(database.clone());
    let answered = refresh_prices_with(&prices, &found, node, now).map_err(from_db)?;
    if !answered.ok {
        report.failed.push(PRICE_SOURCE.to_owned());
    }
    // A found token the chain did not name takes the symbol of its price source (N09).
    let tokens = FoundTokens::new(database.clone());
    for (network, token, symbol) in &answered.symbols {
        if let Some(symbol) = clean_symbol(Some(symbol)) {
            tokens
                .fill_symbol(network, token, &symbol)
                .map_err(from_db)?;
        }
    }
    value_portfolio(database, now).map_err(from_db)?;
    Ok(report)
}

/// Refreshes the balances of the wallets (every wallet when `wallet_ids` is `None`), then the prices and the
/// value of the whole portfolio.
pub fn refresh_portfolio_with(
    vault: &VaultHandle,
    node: &dyn PortfolioNode,
    sources: &[Source],
    wallet_ids: Option<&[String]>,
    now: &str,
) -> Outcome<RefreshReport> {
    let (report, mut events) = refresh_balances_with(vault, node, sources, wallet_ids, now);
    let report = match report {
        Ok(report) if report.written > 0 => report,
        other => return (other, events),
    };
    let (database, more) = open_database(vault);
    events.extend(more);
    (
        database.and_then(|db| value(&db, node, report, now)),
        events,
    )
}

fn from_exchange(error: ExchangeError) -> DataError {
    match error {
        ExchangeError::Locked => DataError::Locked,
        _ => DataError::Storage,
    }
}

/// Some exchange answered whole, or some account wrote assets.
fn exchanges_answered(report: &ExchangeReport) -> bool {
    report.written > 0
        || report.read.iter().any(|e| !report.failed.contains(e))
        || report.adapters.iter().any(|own| own.whole)
}

/// Reads the exchanges, then values everything when the wallets or the exchanges answered (E04, ADR 0062). The
/// exchanges whose accounts did not all answer are named in `failed` after the networks.
fn with_exchanges(
    vault: &VaultHandle,
    node: &dyn PriceNode,
    exchanges: &(dyn ExchangeNode + Sync),
    only: Option<Venue>,
    wallets: RefreshReport,
    now: &str,
) -> Outcome<(RefreshReport, ExchangeReport)> {
    let (read, mut events) = refresh_exchanges_with(vault, exchanges, only, now);
    let read = match read {
        Ok(read) => read,
        Err(error) => return (Err(from_exchange(error)), events),
    };
    let mut report = wallets;
    let answered = report.written > 0 || exchanges_answered(&read);
    report
        .failed
        .extend(read.failed.iter().map(|e| exchange_name(*e).to_owned()));
    report.failed.extend(
        read.adapters
            .iter()
            .filter(|own| !own.whole)
            .map(|own| own.name.clone()),
    );
    if !answered {
        return (Ok((report, read)), events);
    }
    let (database, more) = open_database(vault);
    events.extend(more);
    let valued = database.and_then(|db| value(&db, node, report, now));
    (valued.map(|report| (report, read)), events)
}

/// The balance refresh of the button and of the timer: every wallet and every exchange account, then the prices
/// and the value of both.
pub fn refresh_all_with(
    vault: &VaultHandle,
    node: &dyn PortfolioNode,
    exchanges: &(dyn ExchangeNode + Sync),
    sources: &[Source],
    now: &str,
) -> Outcome<(RefreshReport, ExchangeReport)> {
    let (wallets, mut events) = refresh_balances_with(vault, node, sources, None, now);
    let wallets = match wallets {
        Ok(wallets) => wallets,
        Err(error) => return (Err(error), events),
    };
    let (result, more) = with_exchanges(vault, node, exchanges, None, wallets, now);
    events.extend(more);
    (result, events)
}

/// «Refresh balances» of the exchanges screen: the accounts of one exchange (every exchange without `only`), then
/// the prices and the value.
pub fn refresh_exchange_values_with(
    vault: &VaultHandle,
    node: &dyn PriceNode,
    exchanges: &(dyn ExchangeNode + Sync),
    only: Option<Venue>,
    now: &str,
) -> Outcome<(RefreshReport, ExchangeReport)> {
    let none = RefreshReport {
        written: 0,
        failed: Vec::new(),
    };
    with_exchanges(vault, node, exchanges, only, none, now)
}
