//! The spot assets of one exchange (E07, ADR 0064): the stored balances of its accounts (E04) by asset, without
//! the quote asset the tab sells into. Each asset keeps its lots (an account and what it holds, the main account
//! first) so that a sale can take from each account; the price is the stored one, the value the exact sum.

use super::decimal::DecimalSum;
use super::{Database, DbError, Usd};

/// What one account holds of an asset.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpotLot {
    pub account_id: String,
    pub free: (String, u32),
    pub locked: (String, u32),
}

/// One asset of the exchange over its accounts.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpotAsset {
    pub asset: String,
    pub lots: Vec<SpotLot>,
    pub price: Option<Usd>,
    pub usd: Option<Usd>,
}

#[derive(Debug, Clone)]
pub struct SpotHoldings(Database);

struct Row {
    asset: String,
    lot: SpotLot,
    usd: Option<Usd>,
    price: Option<Usd>,
}

fn usd_of(raw: Option<String>, decimals: Option<u32>) -> Option<Usd> {
    raw.zip(decimals)
        .map(|(raw, decimals)| Usd { raw, decimals })
}

impl SpotHoldings {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every asset of `exchange` but `quote`, by symbol.
    pub fn of_exchange(&self, exchange: &str, quote: &str) -> Result<Vec<SpotAsset>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT b.asset, b.account_id, b.free_raw, b.free_decimals, b.locked_raw, b.locked_decimals, \
                 b.usd_raw, b.usd_decimals, p.usd_raw, p.usd_decimals \
                 FROM exchange_balances b JOIN exchange_accounts a ON a.id = b.account_id \
                 LEFT JOIN prices p ON p.asset = b.asset AND b.usd_raw IS NOT NULL \
                 WHERE a.exchange = ?1 AND b.asset <> ?2 AND b.wallet = 'trading' \
                 ORDER BY b.asset, a.kind <> 'main', a.created_at, a.rowid",
            )?;
            let rows = query.query_map([exchange, quote], |row| {
                Ok(Row {
                    asset: row.get(0)?,
                    lot: SpotLot {
                        account_id: row.get(1)?,
                        free: (row.get(2)?, row.get(3)?),
                        locked: (row.get(4)?, row.get(5)?),
                    },
                    usd: usd_of(row.get(6)?, row.get(7)?),
                    price: usd_of(row.get(8)?, row.get(9)?),
                })
            })?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })?;
        Ok(group(rows))
    }
}

fn group(rows: Vec<Row>) -> Vec<SpotAsset> {
    let mut assets: Vec<(SpotAsset, DecimalSum, bool)> = Vec::new();
    for row in rows {
        if assets
            .last()
            .is_none_or(|(last, _, _)| last.asset != row.asset)
        {
            let asset = SpotAsset {
                asset: row.asset.clone(),
                lots: Vec::new(),
                price: None,
                usd: None,
            };
            assets.push((asset, DecimalSum::default(), false));
        }
        let Some((asset, sum, valued)) = assets.last_mut() else {
            continue;
        };
        if let Some(usd) = &row.usd {
            sum.add(&usd.raw, usd.decimals);
            *valued = true;
        }
        if asset.price.is_none() {
            asset.price = row.price;
        }
        asset.lots.push(row.lot);
    }
    assets
        .into_iter()
        .map(|(mut asset, sum, valued)| {
            asset.usd = valued
                .then(|| sum.raw())
                .flatten()
                .map(|(raw, decimals)| Usd { raw, decimals });
            asset
        })
        .collect()
}
