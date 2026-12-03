//! What the dashboard reads besides the portfolio series (B03, ADR 0105): the number of wallets, how many hold a
//! shown balance without a price, the most valuable wallets (public data only, as the wallet list) and the steps
//! of «Get started». A read: no audit.

use serde::Serialize;
use specta::Type;

use super::{DashboardError, database, storage};
use crate::commands::AppVault;
use crate::commands::wallets::WalletRow;
use crate::db::{DashboardOverview as Overview, SetupSteps};

/// Which steps of «Get started» are done.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct SetupProgress {
    pub profile: bool,
    pub keys: bool,
    /// An own data source was saved in the settings.
    pub sources: bool,
    /// A backup was written at least once.
    pub backup: bool,
}

impl From<SetupSteps> for SetupProgress {
    fn from(steps: SetupSteps) -> Self {
        Self {
            profile: steps.profile,
            keys: steps.keys,
            sources: steps.sources,
            backup: steps.backup,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct DashboardOverview {
    pub wallets: u32,
    /// Wallets holding a shown balance the core has no price for; it is not in the totals.
    pub unpriced: u32,
    /// Up to 50 valued wallets by their exact value, largest first.
    pub top: Vec<WalletRow>,
    pub setup: SetupProgress,
}

pub fn overview_with(vault: &mut AppVault) -> Result<DashboardOverview, DashboardError> {
    let database = database(vault)?;
    let summary = storage(Overview::new(database).read())?;
    Ok(DashboardOverview {
        wallets: summary.wallets,
        unpriced: summary.unpriced,
        top: summary.top.into_iter().map(WalletRow::from).collect(),
        setup: summary.setup.into(),
    })
}
