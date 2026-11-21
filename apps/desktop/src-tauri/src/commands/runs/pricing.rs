//! Fee prices for runs (RN01a, ADR 0051): the native coin of a priced network (`prices/networks.json`) at its
//! cached USD price, if that price is at most a day old. Own networks and stale prices give none, so a run cannot
//! check its spend limit there and refuses to sign.

use crate::commands::prices::priced_assets;
use crate::db::{Database, Prices, iso_utc};
use crate::limits::Usd;
use crate::runs::Pricing;

/// The oldest price a run still values a fee with.
const FRESH_FOR_MS: u64 = 24 * 3_600_000;

pub struct CachedPricing {
    database: Database,
    now_ms: u64,
}

impl CachedPricing {
    pub fn new(database: Database, now_ms: u64) -> Self {
        Self { database, now_ms }
    }
}

impl Pricing for CachedPricing {
    fn native_usd(&self, network: &str) -> Option<Usd> {
        // The native coin comes first among the priced assets of its network.
        let native = priced_assets()
            .iter()
            .find(|priced| priced.chain_key == network)?;
        let oldest = iso_utc(self.now_ms.saturating_sub(FRESH_FOR_MS));
        let price = Prices::new(self.database.clone())
            .all()
            .ok()?
            .into_iter()
            .find(|price| price.asset == native.asset)?;
        if price.fetched_at < oldest {
            return None;
        }
        Usd::from_raw(&price.usd_raw, price.usd_decimals)
    }
}
