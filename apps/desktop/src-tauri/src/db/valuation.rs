//! The value of the portfolio (D01, ADR 0039): each balance is valued as amount × price exactly (digits and a
//! scale, no rounding) when its network and asset are priced; totals by wallet, profile, network and overall add
//! the valued rows only; a snapshot (D6) keeps those totals and is not written when nothing is valued.

use std::collections::{BTreeMap, HashSet};

use super::decimal::{DecimalSum, multiply};
use super::error::DbError;
use super::handle::Database;
use super::ids::new_id;

/// An exact USD amount: `raw` digits with `decimals` of them after the point.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Usd {
    pub raw: String,
    pub decimals: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct PortfolioTotals {
    pub total: Option<Usd>,
    pub by_network: Vec<(String, Usd)>,
    pub by_wallet: Vec<(String, Usd)>,
    pub by_profile: Vec<(String, Usd)>,
}

/// A stored value of the portfolio; `chain_key` `None` is every network together.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    pub chain_key: Option<String>,
    pub usd: Usd,
    pub ts: String,
}

#[derive(Debug, Clone)]
pub struct Portfolio(Database);

/// Past a day before `?1`, each series keeps only the last snapshot of each hour (D03, ADR 0049, Q62): the chart's
/// finest bucket there is six hours, so nothing it draws is lost; the history itself is never cut off.
const COMPACT: &str = "DELETE FROM portfolio_snapshots \
    WHERE ts < strftime('%Y-%m-%dT%H:%M:%SZ', ?1, '-1 day') AND rowid NOT IN ( \
    SELECT rowid FROM (SELECT rowid, row_number() OVER ( \
    PARTITION BY chain_key, substr(ts, 1, 13) ORDER BY ts DESC, rowid DESC) AS n \
    FROM portfolio_snapshots) WHERE n = 1)";

type Sums = BTreeMap<String, DecimalSum>;

fn usd_of(sum: &DecimalSum) -> Option<Usd> {
    sum.raw().map(|(raw, decimals)| Usd { raw, decimals })
}

fn listed(sums: &Sums) -> Vec<(String, Usd)> {
    sums.iter()
        .filter_map(|(key, sum)| Some((key.clone(), usd_of(sum)?)))
        .collect()
}

impl Portfolio {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Values every balance in one transaction: a priced (network, asset) pair with a stored price gets
    /// amount × price, any other row (and a found token the person hid, N09) loses its value. Returns how many rows have a value.
    pub fn revalue(&self, priced: &[(String, String)]) -> Result<usize, DbError> {
        let priced: HashSet<(&str, &str)> = priced
            .iter()
            .map(|(c, a)| (c.as_str(), a.as_str()))
            .collect();
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            let rows = {
                let mut query = batch.prepare(
                    "SELECT b.id, b.chain_key, b.asset, b.amount_raw, b.amount_decimals, p.usd_raw, \
                     p.usd_decimals FROM balances b LEFT JOIN prices p ON p.asset = b.asset \
                     AND NOT EXISTS (SELECT 1 FROM token_meta m WHERE m.chain_key = b.chain_key \
                     AND m.token = b.asset AND m.hidden = 1)",
                )?;
                let rows = query.query_map([], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        (row.get::<_, String>(1)?, row.get::<_, String>(2)?),
                        (row.get::<_, String>(3)?, row.get::<_, u32>(4)?),
                        row.get::<_, Option<String>>(5)?.zip(row.get::<_, Option<u32>>(6)?),
                    ))
                })?;
                rows.collect::<Result<Vec<_>, _>>()?
            };
            let mut valued = 0;
            for (id, (chain, asset), (amount, scale), price) in rows {
                let value = price
                    .filter(|_| priced.contains(&(chain.as_str(), asset.as_str())))
                    .and_then(|(usd, usd_scale)| multiply(&amount, scale, &usd, usd_scale));
                valued += usize::from(value.is_some());
                let (raw, decimals) = value.unzip();
                batch.execute(
                    "UPDATE balances SET usd_raw = ?2, usd_decimals = ?3 WHERE id = ?1",
                    (&id, raw, decimals),
                )?;
            }
            batch.commit()?;
            Ok(valued)
        })
    }

    /// The valued rows added up: overall, by network, by wallet and by profile (each ordered by its key).
    pub fn totals(&self) -> Result<PortfolioTotals, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT b.wallet_id, w.profile_id, b.chain_key, b.usd_raw, b.usd_decimals FROM balances b \
                 JOIN wallets w ON w.id = b.wallet_id WHERE b.usd_raw IS NOT NULL",
            )?;
            let rows = query.query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, String>(2)?,
                    (row.get::<_, String>(3)?, row.get::<_, u32>(4)?),
                ))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        let (mut total, mut networks, mut wallets, mut profiles) =
            (DecimalSum::default(), Sums::new(), Sums::new(), Sums::new());
        for (wallet, profile, chain, (raw, scale)) in rows {
            networks.entry(chain).or_default().add(&raw, scale);
            wallets.entry(wallet).or_default().add(&raw, scale);
            if let Some(profile) = profile {
                profiles.entry(profile).or_default().add(&raw, scale);
            }
            total.add(&raw, scale);
        }
        Ok(PortfolioTotals {
            total: usd_of(&total),
            by_network: listed(&networks),
            by_wallet: listed(&wallets),
            by_profile: listed(&profiles),
        })
    }

    /// The value of each balance of a wallet, by network and asset; `None` where it is not valued.
    pub fn values_of(
        &self,
        wallet_id: &str,
    ) -> Result<Vec<(String, String, Option<Usd>)>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT chain_key, asset, usd_raw, usd_decimals FROM balances WHERE wallet_id = ?1 \
                 ORDER BY chain_key, asset",
            )?;
            let rows = query.query_map([wallet_id], |row| {
                let usd = row
                    .get::<_, Option<String>>(2)?
                    .zip(row.get::<_, Option<u32>>(3)?);
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    usd.map(|(raw, decimals)| Usd { raw, decimals }),
                ))
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }

    /// Writes the totals as of `ts`: one row per valued network and the overall one. Nothing valued, nothing
    /// written (the chart shows its empty state instead of an invented zero). Older snapshots are thinned to hourly
    /// in the same transaction (`COMPACT`). Returns the rows written.
    pub fn write_snapshot(&self, ts: &str) -> Result<usize, DbError> {
        let totals = self.totals()?;
        let Some(total) = totals.total else {
            return Ok(0);
        };
        let rows: Vec<(Option<String>, Usd)> = totals
            .by_network
            .into_iter()
            .map(|(chain, usd)| (Some(chain), usd))
            .chain([(None, total)])
            .collect();
        self.0.with(|conn| {
            let batch = conn.transaction()?;
            for (chain, usd) in &rows {
                batch.execute(
                    "INSERT INTO portfolio_snapshots (id, chain_key, usd_raw, usd_decimals, ts) \
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    (new_id(), chain, &usd.raw, usd.decimals, ts),
                )?;
            }
            batch.execute(COMPACT, [ts])?;
            batch.commit()?;
            Ok(rows.len())
        })
    }

    /// The latest snapshots of a network (`None`: every network together), newest first.
    pub fn snapshots(&self, chain_key: Option<&str>, limit: u32) -> Result<Vec<Snapshot>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT chain_key, usd_raw, usd_decimals, ts FROM portfolio_snapshots \
                 WHERE chain_key IS ?1 ORDER BY ts DESC LIMIT ?2",
            )?;
            let rows = query.query_map((chain_key, limit), |row| {
                Ok(Snapshot {
                    chain_key: row.get(0)?,
                    usd: Usd {
                        raw: row.get(1)?,
                        decimals: row.get(2)?,
                    },
                    ts: row.get(3)?,
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }
}
