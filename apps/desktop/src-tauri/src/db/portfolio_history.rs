//! Reading the value of the portfolio for the dashboard (D03, ADR 0049): the snapshots of a series thinned to the
//! chart's grid (the last snapshot of each bucket, an empty bucket skipped), the latest snapshot whatever its age
//! (offline the screen shows it with its time), and the assets held in wallets with their cached prices.

use std::collections::BTreeMap;

use super::decimal::{DecimalSum, compare_decimals};
use super::error::DbError;
use super::handle::Database;
use super::valuation::Usd;

/// Which series: every network together, or a network key (`evm:1`) or a family of them (`evm` = every `evm:*`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SnapshotScope<'a> {
    Total,
    Network(&'a str),
}

impl<'a> SnapshotScope<'a> {
    fn key(self) -> Option<&'a str> {
        match self {
            Self::Total => None,
            Self::Network(key) => Some(key),
        }
    }
}

/// The chart's period: `buckets` of `step_secs` each, counted back from now.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ChartGrid {
    pub buckets: u32,
    pub step_secs: u32,
}

/// The value of a series at a snapshot.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HistoryPoint {
    pub ts: String,
    pub usd: Usd,
}

/// An asset held in wallets: its value across every wallet and network and its cached price.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssetQuote {
    pub asset: String,
    pub value: Usd,
    pub price: Usd,
    pub change_24h_bp: Option<i64>,
    pub fetched_at: String,
}

#[derive(Debug, Clone)]
pub struct PortfolioHistory(Database);

/// `?1` is the scope key: NULL is the total series, otherwise the key itself or any `<key>:…`.
const IN_SCOPE: &str = "((?1 IS NULL AND chain_key IS NULL) OR chain_key = ?1 \
    OR substr(chain_key, 1, length(?1) + 1) = ?1 || ':')";

/// Adds the rows of each key (a snapshot time: a family has a row per network; an asset: a row per balance); `extra` rides along per key.
fn sum_by_key<E>(
    rows: Vec<(String, String, u32, E)>,
) -> Result<BTreeMap<String, (DecimalSum, E)>, DbError> {
    let mut sums: BTreeMap<String, (DecimalSum, E)> = BTreeMap::new();
    for (ts, raw, decimals, extra) in rows {
        sums.entry(ts)
            .or_insert_with(|| (DecimalSum::default(), extra))
            .0
            .add(&raw, decimals)
            .ok_or(DbError::Corrupt)?;
    }
    Ok(sums)
}

fn point(ts: String, sum: &DecimalSum) -> Result<HistoryPoint, DbError> {
    let (raw, decimals) = sum.raw().ok_or(DbError::Corrupt)?;
    Ok(HistoryPoint {
        ts,
        usd: Usd { raw, decimals },
    })
}

impl PortfolioHistory {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// The series over the grid ending at `now`, oldest first: per bucket the last snapshot in it.
    pub fn series(
        &self,
        scope: SnapshotScope<'_>,
        now: &str,
        grid: ChartGrid,
    ) -> Result<Vec<HistoryPoint>, DbError> {
        let sql = format!(
            "SELECT ts, usd_raw, usd_decimals, \
             (CAST(strftime('%s', ?2) AS INTEGER) - CAST(strftime('%s', ts) AS INTEGER)) / ?3 AS bucket \
             FROM portfolio_snapshots WHERE {IN_SCOPE} AND ts <= ?2 AND bucket >= 0 AND bucket < ?4"
        );
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let params = (scope.key(), now, grid.step_secs, grid.buckets);
            let rows = query.query_map(params, |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get::<_, i64>(3)?))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        let mut last_of_bucket: BTreeMap<i64, (String, DecimalSum)> = BTreeMap::new();
        for (ts, (sum, bucket)) in sum_by_key(rows)? {
            last_of_bucket.insert(bucket, (ts, sum));
        }
        last_of_bucket
            .into_values()
            .rev()
            .map(|(ts, sum)| point(ts, &sum))
            .collect()
    }

    /// The newest snapshot of the series, however old.
    pub fn latest(&self, scope: SnapshotScope<'_>) -> Result<Option<HistoryPoint>, DbError> {
        let sql = format!(
            "SELECT ts, usd_raw, usd_decimals FROM portfolio_snapshots WHERE {IN_SCOPE} \
             AND ts = (SELECT max(ts) FROM portfolio_snapshots WHERE {IN_SCOPE})"
        );
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(&sql)?;
            let rows = query.query_map([scope.key()], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, ()))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        sum_by_key(rows)?
            .into_iter()
            .next()
            .map(|(ts, (sum, ()))| point(ts, &sum))
            .transpose()
    }

    /// The valued assets by their value in wallets, most valuable first (a tie by name), at most `limit`.
    pub fn quote_assets(&self, limit: usize) -> Result<Vec<AssetQuote>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT b.asset, b.usd_raw, b.usd_decimals, p.usd_raw, p.usd_decimals, p.change_24h_bp, \
                 p.fetched_at FROM balances b JOIN prices p ON p.asset = b.asset \
                 WHERE b.usd_raw IS NOT NULL",
            )?;
            let rows = query.query_map([], |row| {
                let price = Usd {
                    raw: row.get(3)?,
                    decimals: row.get(4)?,
                };
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, (price, row.get(5)?, row.get(6)?)))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        let mut quotes = sum_by_key(rows)?
            .into_iter()
            .map(|(asset, (sum, (price, change_24h_bp, fetched_at)))| {
                Ok(AssetQuote {
                    value: point(String::new(), &sum)?.usd,
                    asset,
                    price,
                    change_24h_bp,
                    fetched_at,
                })
            })
            .collect::<Result<Vec<_>, DbError>>()?;
        quotes.sort_by(|a, b| {
            compare_decimals(
                (&b.value.raw, b.value.decimals),
                (&a.value.raw, a.value.decimals),
            )
            .then_with(|| a.asset.cmp(&b.asset))
        });
        quotes.truncate(limit);
        Ok(quotes)
    }
}
