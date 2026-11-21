//! A balance refresh that values the portfolio (D01, ADR 0039): balances first; when any source answered, the
//! prices, then every balance valued with the stored prices and a snapshot (D6). A silent price source is named in
//! the report and the last prices keep valuing.

use super::{
    DataError, EvmDataNode, Outcome, RefreshReport, from_db, open_database, refresh_balances_with,
};
use crate::commands::VaultHandle;
use crate::commands::net::Source;
use crate::commands::prices::{PRICE_SOURCE, PriceNode, refresh_prices, value_portfolio};
use crate::db::{Database, Prices};

/// A node that reads balances and prices (the sidecar does both), from several threads at once.
pub trait PortfolioNode: EvmDataNode + PriceNode + Sync {}

impl<T: EvmDataNode + PriceNode + Sync> PortfolioNode for T {}

fn value(
    database: &Database,
    node: &dyn PortfolioNode,
    mut report: RefreshReport,
    now: &str,
) -> Result<RefreshReport, DataError> {
    let answered = refresh_prices(&Prices::new(database.clone()), node, now).map_err(from_db)?;
    if !answered {
        report.failed.push(PRICE_SOURCE.to_owned());
    }
    value_portfolio(database, now).map_err(from_db)?;
    Ok(report)
}

/// Refreshes the balances of the wallets (all EVM wallets when `wallet_ids` is `None`), then the prices and the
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
