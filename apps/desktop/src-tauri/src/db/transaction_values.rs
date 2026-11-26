//! The USD value of each transaction (J03, migration 0012): amount × price of its (network, asset) pair and fee ×
//! the price of the network's coin, exact. A row is valued once, by the first valuation that finds a price of the
//! last day; it is never revalued, so the volume of a project keeps the value at the time of the deal.

use std::collections::{HashMap, HashSet};

use super::decimal::multiply;
use super::error::DbError;
use super::transactions::Transactions;

const FRESH_PRICES: &str = "SELECT asset, usd_raw, usd_decimals FROM prices \
    WHERE fetched_at >= strftime('%Y-%m-%dT%H:%M:%SZ', ?1, '-1 day')";

const WAITING: &str = "SELECT id, chain_key, asset, amount_raw, amount_decimals, fee_raw, fee_decimals, \
    usd_raw IS NULL, fee_raw IS NOT NULL AND fee_usd_raw IS NULL FROM transactions \
    WHERE usd_raw IS NULL OR (fee_raw IS NOT NULL AND fee_usd_raw IS NULL)";

const WRITE: &str = "UPDATE transactions SET usd_raw = coalesce(?2, usd_raw), \
    usd_decimals = coalesce(?3, usd_decimals), fee_usd_raw = coalesce(?4, fee_usd_raw), \
    fee_usd_decimals = coalesce(?5, fee_usd_decimals) WHERE id = ?1";

type Price = (String, u32);

struct Waiting {
    id: String,
    chain: String,
    asset: String,
    amount: (String, u32),
    fee: Option<(String, u32)>,
    amount_open: bool,
    fee_open: bool,
}

fn waiting(row: &rusqlite::Row<'_>) -> rusqlite::Result<Waiting> {
    Ok(Waiting {
        id: row.get(0)?,
        chain: row.get(1)?,
        asset: row.get(2)?,
        amount: (row.get(3)?, row.get(4)?),
        fee: row.get::<_, Option<String>>(5)?.zip(row.get(6)?),
        amount_open: row.get(7)?,
        fee_open: row.get(8)?,
    })
}

struct Pricing<'a> {
    priced: HashSet<(&'a str, &'a str)>,
    natives: HashMap<&'a str, &'a str>,
    prices: HashMap<String, Price>,
}

impl Pricing<'_> {
    fn of(&self, chain: &str, asset: &str) -> Option<&Price> {
        self.priced
            .contains(&(chain, asset))
            .then(|| self.prices.get(asset))
            .flatten()
    }

    fn value(&self, row: &Waiting) -> (Option<Price>, Option<Price>) {
        let times = |(raw, scale): &(String, u32), (usd, usd_scale): &Price| {
            multiply(raw, *scale, usd, *usd_scale)
        };
        let amount = row
            .amount_open
            .then(|| self.of(&row.chain, &row.asset))
            .flatten()
            .and_then(|price| times(&row.amount, price));
        let native = self.natives.get(row.chain.as_str());
        let fee = row
            .fee
            .as_ref()
            .filter(|_| row.fee_open)
            .zip(native.and_then(|coin| self.of(&row.chain, coin)))
            .and_then(|(fee, price)| times(fee, price));
        (amount, fee)
    }
}

impl Transactions {
    /// Values every row still without a value: `priced` are the (network, asset) pairs that have a price, `natives`
    /// the coin of each network (its fees). Returns how many rows got a value now.
    pub fn value_new(
        &self,
        priced: &[(String, String)],
        natives: &[(String, String)],
        now: &str,
    ) -> Result<usize, DbError> {
        self.database().with(|conn| {
            let batch = conn.transaction()?;
            let prices = {
                let mut query = batch.prepare(FRESH_PRICES)?;
                let rows = query.query_map([now], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?;
                rows.collect::<Result<HashMap<String, Price>, _>>()?
            };
            let pricing = Pricing {
                priced: priced
                    .iter()
                    .map(|(c, a)| (c.as_str(), a.as_str()))
                    .collect(),
                natives: natives
                    .iter()
                    .map(|(c, a)| (c.as_str(), a.as_str()))
                    .collect(),
                prices,
            };
            let rows = {
                let mut query = batch.prepare(WAITING)?;
                let rows = query.query_map([], waiting)?;
                rows.collect::<Result<Vec<_>, _>>()?
            };
            let mut valued = 0;
            for row in &rows {
                let (amount, fee) = pricing.value(row);
                if amount.is_none() && fee.is_none() {
                    continue;
                }
                valued += 1;
                let (raw, decimals) = amount.unzip();
                let (fee_raw, fee_decimals) = fee.unzip();
                batch.execute(WRITE, (&row.id, raw, decimals, fee_raw, fee_decimals))?;
            }
            batch.commit()?;
            Ok(valued)
        })
    }
}

#[cfg(test)]
impl Transactions {
    /// How many rows of a wallet have a value, and how many it has.
    pub fn valued_count(&self, wallet_id: &str) -> Result<(u32, u32), DbError> {
        self.database().with(|conn| {
            Ok(conn.query_row(
                "SELECT count(usd_raw), count(*) FROM transactions WHERE wallet_id = ?1",
                [wallet_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?)
        })
    }
}
