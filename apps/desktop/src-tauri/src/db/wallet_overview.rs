//! The wallet list of the screen (W01, ADR 0041): each wallet with the name of its profile, the exact sum of its
//! valued balances over every network (no rounding; the screen rounds) and the time of its oldest data, so a
//! network that stopped answering shows its age instead of a fresh time.

use std::collections::BTreeMap;

use super::decimal::DecimalSum;
use super::error::DbError;
use super::handle::Database;
use super::valuation::Usd;

/// One wallet as the list shows it: public data only.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WalletSummary {
    pub id: String,
    pub chain_key: String,
    pub address: String,
    pub label: String,
    /// The name of the profile; `None` is the pool.
    pub profile: Option<String>,
    /// The id of the profile (names may repeat; W05 checks «one wallet per network» by id).
    pub profile_id: Option<String>,
    /// `None` when no balance of the wallet is valued yet.
    pub usd: Option<Usd>,
    /// The oldest `fetched_at` of its balances; `None` when it was never read.
    pub updated_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct WalletOverview(Database);

type Row = (WalletSummary, Option<(String, u32)>);

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<Row> {
    let summary = WalletSummary {
        id: row.get(0)?,
        chain_key: row.get(1)?,
        address: row.get(2)?,
        label: row.get(3)?,
        profile: row.get(4)?,
        profile_id: row.get(8)?,
        usd: None,
        updated_at: row.get(5)?,
    };
    let usd = row
        .get::<_, Option<String>>(6)?
        .zip(row.get::<_, Option<u32>>(7)?);
    Ok((summary, usd))
}

impl WalletOverview {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every wallet in the order it was made.
    pub fn list(&self) -> Result<Vec<WalletSummary>, DbError> {
        let rows = self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT w.id, w.chain_key, w.address, w.label, p.label, \
                 (SELECT MIN(fetched_at) FROM balances WHERE wallet_id = w.id), b.usd_raw, b.usd_decimals, \
                 w.profile_id \
                 FROM wallets w LEFT JOIN profiles p ON p.id = w.profile_id \
                 LEFT JOIN balances b ON b.wallet_id = w.id AND b.usd_raw IS NOT NULL \
                 ORDER BY w.created_at, w.rowid",
            )?;
            Ok(query.query_map([], read)?.collect::<Result<Vec<_>, _>>()?)
        })?;
        let mut order: Vec<WalletSummary> = Vec::new();
        let mut sums: BTreeMap<String, DecimalSum> = BTreeMap::new();
        for (summary, usd) in rows {
            if let Some((raw, decimals)) = usd {
                sums.entry(summary.id.clone())
                    .or_default()
                    .add(&raw, decimals)
                    .ok_or(DbError::Corrupt)?;
            }
            if order.last().is_none_or(|last| last.id != summary.id) {
                order.push(summary);
            }
        }
        for wallet in &mut order {
            wallet.usd = sums
                .get(&wallet.id)
                .and_then(DecimalSum::raw)
                .map(|(raw, decimals)| Usd { raw, decimals });
        }
        Ok(order)
    }
}
