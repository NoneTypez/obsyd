//! The balances of one wallet for its panel (W02, ADR 0043): every stored row of every network with its exact
//! value and, when the row is valued, the price of its asset; a hidden found token (N09) is not read. Which other
//! rows the panel shows is the command's choice.

use super::error::DbError;
use super::found_tokens::HIDDEN_ROW;
use super::handle::Database;
use super::valuation::Usd;

/// One asset of a wallet in one network.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HeldAsset {
    pub chain_key: String,
    pub asset: String,
    pub amount_raw: String,
    pub decimals: u32,
    pub usd: Option<Usd>,
    pub price: Option<Usd>,
}

// The price stands beside a valued row only: an unpriced network may name its coin like a priced one.
// A hidden found token (spam or the person's choice, N09) is left out, or read alone (`hidden`, W11).
fn read_sql(hidden: bool) -> String {
    let not = if hidden { "" } else { "NOT " };
    format!(
        "SELECT b.chain_key, b.asset, b.amount_raw, b.amount_decimals, b.usd_raw, b.usd_decimals, \
         p.usd_raw, p.usd_decimals FROM balances b \
         LEFT JOIN prices p ON p.asset = b.asset AND b.usd_raw IS NOT NULL \
         WHERE b.wallet_id = ?1 AND {not}{HIDDEN_ROW} ORDER BY b.chain_key, b.asset"
    )
}

fn usd_at(row: &rusqlite::Row<'_>, at: usize) -> rusqlite::Result<Option<Usd>> {
    let raw: Option<String> = row.get(at)?;
    let decimals: Option<u32> = row.get(at + 1)?;
    Ok(raw
        .zip(decimals)
        .map(|(raw, decimals)| Usd { raw, decimals }))
}

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<HeldAsset> {
    Ok(HeldAsset {
        chain_key: row.get(0)?,
        asset: row.get(1)?,
        amount_raw: row.get(2)?,
        decimals: row.get(3)?,
        usd: usd_at(row, 4)?,
        price: usd_at(row, 6)?,
    })
}

#[derive(Debug, Clone)]
pub struct WalletDetail(Database);

impl WalletDetail {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every shown balance of the wallet, by network and asset.
    pub fn assets(&self, wallet_id: &str) -> Result<Vec<HeldAsset>, DbError> {
        self.read(wallet_id, false)
    }

    /// The balances of the wallet's hidden found tokens (W11), by network and asset.
    pub fn hidden_assets(&self, wallet_id: &str) -> Result<Vec<HeldAsset>, DbError> {
        self.read(wallet_id, true)
    }

    fn read(&self, wallet_id: &str, hidden: bool) -> Result<Vec<HeldAsset>, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(&read_sql(hidden))?;
            let rows = query.query_map([wallet_id], read)?;
            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
    }
}
