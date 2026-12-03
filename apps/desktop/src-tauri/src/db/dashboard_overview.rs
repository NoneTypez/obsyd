//! What the dashboard shows besides the portfolio series (B03, ADR 0105): how many wallets there are, how many hold
//! a shown balance without a price (the «How the total is counted» popover), the most valuable wallets, and the
//! steps of «Get started» the person has already taken.

use std::cmp::Ordering;

use super::decimal::compare_decimals;
use super::error::DbError;
use super::found_tokens::HIDDEN_ROW;
use super::handle::Database;
use super::wallet_overview::{WalletOverview, WalletSummary};

/// The most valuable wallets the dashboard lists; the tile shows a few, the rest scroll.
pub const TOP_WALLETS: usize = 50;

/// The steps of «Get started»: whether each one is done.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct SetupSteps {
    pub profile: bool,
    pub keys: bool,
    /// An own data source was saved (settings, S02).
    pub sources: bool,
    /// A backup was written at least once (S05).
    pub backup: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DashboardSummary {
    pub wallets: u32,
    pub unpriced: u32,
    /// Valued wallets by their exact sum, largest first; at most `TOP_WALLETS`.
    pub top: Vec<WalletSummary>,
    pub setup: SetupSteps,
}

#[derive(Debug, Clone)]
pub struct DashboardOverview(Database);

fn unpriced_sql() -> String {
    format!(
        "SELECT count(DISTINCT b.wallet_id) FROM balances b WHERE b.usd_raw IS NULL \
         AND b.amount_raw GLOB '*[1-9]*' AND NOT {HIDDEN_ROW}"
    )
}

const SETUP: &str = "SELECT EXISTS (SELECT 1 FROM profiles), EXISTS (SELECT 1 FROM chain_sources), \
    EXISTS (SELECT 1 FROM activity_log WHERE category = 'vault' AND action = 'backup_export')";

fn by_value(a: &WalletSummary, b: &WalletSummary) -> Ordering {
    match (&a.usd, &b.usd) {
        (Some(x), Some(y)) => compare_decimals((&y.raw, y.decimals), (&x.raw, x.decimals)),
        _ => Ordering::Equal,
    }
}

impl DashboardOverview {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    pub fn read(&self) -> Result<DashboardSummary, DbError> {
        let list = WalletOverview::new(self.0.clone()).list()?;
        let wallets = u32::try_from(list.len()).map_err(|_| DbError::Corrupt)?;
        let mut top: Vec<WalletSummary> = list.into_iter().filter(|w| w.usd.is_some()).collect();
        // A stable sort keeps wallets of the same value in the order they were made.
        top.sort_by(by_value);
        top.truncate(TOP_WALLETS);
        let (unpriced, profile, sources, backup) = self.0.with(|conn| {
            let unpriced: u32 = conn.query_row(&unpriced_sql(), [], |row| row.get(0))?;
            let (profile, sources, backup) =
                conn.query_row(SETUP, [], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
            Ok((unpriced, profile, sources, backup))
        })?;
        let setup = SetupSteps {
            profile,
            keys: wallets > 0,
            sources,
            backup,
        };
        Ok(DashboardSummary {
            wallets,
            unpriced,
            top,
            setup,
        })
    }
}
