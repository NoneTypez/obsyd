//! The dashboard reads (D03, ADR 0049): the value of the portfolio over a period for the chart («Value change», by
//! every network, a family or one network) and the quotes of the assets held in wallets. Exact amounts, ISO UTC
//! times; no history is an empty answer, never a zero, and offline the last values come with their time.

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};

use crate::commands::net::iso_utc;
use crate::commands::vault::emit_events;
use crate::commands::{AppVault, UsdAmount, VaultHandle};
use crate::db::{ChartGrid, Database, DbError, HistoryPoint, PortfolioHistory, SnapshotScope, Usd};
use crate::vault::{Clock, SystemClock, VaultError, VaultState};

/// The quotes tile lists at most this many assets (D7).
pub const MAX_QUOTES: usize = 8;

/// The periods of the chart, named as the reference names them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Type)]
pub enum ChartPeriod {
    #[serde(rename = "24h")]
    Day,
    #[serde(rename = "7d")]
    Week,
    #[serde(rename = "30d")]
    Month,
    #[serde(rename = "90d")]
    Quarter,
}

impl ChartPeriod {
    /// The reference grid (`prototype/data.js`): 24 × 1 h, 28 × 6 h, 30 × 1 day, 45 × 2 days.
    pub fn grid(self) -> ChartGrid {
        let (buckets, step_secs) = match self {
            Self::Day => (24, 3600),
            Self::Week => (28, 6 * 3600),
            Self::Month => (30, 86_400),
            Self::Quarter => (45, 2 * 86_400),
        };
        ChartGrid { buckets, step_secs }
    }
}

/// Which series over which period: `network` `null` is every network together, `evm` every EVM network,
/// `evm:42161` one network.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChartRequest {
    pub network: Option<String>,
    pub period: ChartPeriod,
}

/// The value of the series at a snapshot; `ts` is ISO 8601 UTC.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ChartPoint {
    pub ts: String,
    pub usd: UsdAmount,
}

/// `points`: one per bucket of the period that has a snapshot, oldest first (empty: nothing to draw).
/// `latest`: the newest snapshot of the series whatever its age, `null` before the first one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PortfolioChart {
    pub points: Vec<ChartPoint>,
    pub latest: Option<ChartPoint>,
}

/// An asset held in wallets with its cached price, the 24-hour change in basis points and when it was fetched.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct AssetQuote {
    pub asset: String,
    pub price: UsdAmount,
    /// `null` when the source gave none (or one beyond ±2^31 basis points).
    pub change_24h_bp: Option<i32>,
    pub fetched_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum PortfolioError {
    Locked,
    Storage,
}

impl From<VaultError> for PortfolioError {
    fn from(error: VaultError) -> Self {
        match error {
            VaultError::Locked => Self::Locked,
            _ => Self::Storage,
        }
    }
}

fn from_db(error: DbError) -> PortfolioError {
    match error {
        DbError::Closed => PortfolioError::Locked,
        _ => PortfolioError::Storage,
    }
}

fn amount(usd: Usd) -> UsdAmount {
    UsdAmount {
        raw: usd.raw,
        decimals: usd.decimals,
    }
}

fn chart_point(point: HistoryPoint) -> ChartPoint {
    ChartPoint {
        ts: point.ts,
        usd: amount(point.usd),
    }
}

fn open_database(vault: &mut AppVault) -> Result<Database, PortfolioError> {
    match vault.status().map_err(PortfolioError::from)? {
        VaultState::Unlocked => Ok(vault.store_mut().database()),
        _ => Err(PortfolioError::Locked),
    }
}

pub fn chart_with(
    vault: &mut AppVault,
    request: &ChartRequest,
    now: &str,
) -> Result<PortfolioChart, PortfolioError> {
    let history = PortfolioHistory::new(open_database(vault)?);
    let scope = match request.network.as_deref() {
        None => SnapshotScope::Total,
        Some(key) => SnapshotScope::Network(key),
    };
    let points = history
        .series(scope, now, request.period.grid())
        .map_err(from_db)?;
    let latest = history.latest(scope).map_err(from_db)?;
    Ok(PortfolioChart {
        points: points.into_iter().map(chart_point).collect(),
        latest: latest.map(chart_point),
    })
}

pub fn quotes_with(vault: &mut AppVault) -> Result<Vec<AssetQuote>, PortfolioError> {
    let history = PortfolioHistory::new(open_database(vault)?);
    let quotes = history.quote_assets(MAX_QUOTES).map_err(from_db)?;
    Ok(quotes
        .into_iter()
        .map(|quote| AssetQuote {
            asset: quote.asset,
            price: amount(quote.price),
            change_24h_bp: quote.change_24h_bp.and_then(|bp| i32::try_from(bp).ok()),
            fetched_at: quote.fetched_at,
        })
        .collect())
}

fn run<T>(
    app: &AppHandle,
    vault: &VaultHandle,
    flow: impl FnOnce(&mut AppVault) -> Result<T, PortfolioError>,
) -> Result<T, PortfolioError> {
    let (outer, events) = vault.call(|v| Ok(flow(v)));
    emit_events(app, events);
    outer.map_err(PortfolioError::from).and_then(|inner| inner)
}

/// The value of the portfolio over a period for the chart, and its latest value for the total.
#[tauri::command]
#[specta::specta]
pub async fn portfolio_chart(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
    request: ChartRequest,
) -> Result<PortfolioChart, PortfolioError> {
    let now = iso_utc(SystemClock.now_ms());
    run(&app, &vault, |v| chart_with(v, &request, &now))
}

/// Up to eight assets held in wallets by their value, with their cached price and 24-hour change.
#[tauri::command]
#[specta::specta]
pub async fn portfolio_quotes(
    app: AppHandle,
    vault: State<'_, VaultHandle>,
) -> Result<Vec<AssetQuote>, PortfolioError> {
    run(&app, &vault, quotes_with)
}
