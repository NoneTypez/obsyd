//! Volume and fees of a project (J03): read from `transactions` of each profile's wallets whose network is one of
//! the project's (every network when it has none); pending rows are left out. «Transactions» are distinct hashes of
//! a wallet; «volume» adds the value of every movement of the confirmed ones (a swap counts both sides); «fees»
//! add the value of the fees of the confirmed and failed ones. Values are the stored ones (migration 0012): a row
//! without a value is counted and adds no dollars. Every profile is a row (Q91), by name.

use std::collections::HashMap;

use super::decimal::DecimalSum;
use super::error::DbError;
use super::handle::Database;
use super::valuation::Usd;

/// The counted rows of the project `?1`, with the profile of their wallet.
pub(super) const COUNTED: &str = "WITH nets AS (SELECT chain_key FROM project_networks WHERE project_id = ?1), \
    counted AS (SELECT w.profile_id AS profile_id, t.wallet_id, t.chain_key, t.hash, t.status, t.ts, \
    t.usd_raw, t.usd_decimals, t.fee_usd_raw, t.fee_usd_decimals \
    FROM transactions t JOIN wallets w ON w.id = t.wallet_id \
    WHERE w.profile_id IS NOT NULL AND t.status <> 'pending' \
    AND (NOT EXISTS (SELECT 1 FROM nets) OR w.chain_key IN (SELECT chain_key FROM nets))) ";

const PROFILES: &str = "SELECT p.id, p.label, \
    (SELECT count(*) FROM (SELECT DISTINCT c.wallet_id, c.chain_key, c.hash FROM counted c WHERE c.profile_id = p.id)), \
    (SELECT max(c.ts) FROM counted c WHERE c.profile_id = p.id) \
    FROM profiles p ORDER BY p.label COLLATE NOCASE, p.created_at, p.rowid";

const VALUES: &str = "SELECT profile_id, status = 'confirmed', usd_raw, usd_decimals, fee_usd_raw, fee_usd_decimals \
    FROM counted WHERE usd_raw IS NOT NULL OR fee_usd_raw IS NOT NULL";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileVolume {
    pub profile_id: String,
    pub name: String,
    pub transactions: u32,
    /// `None` when none of its movements has a value.
    pub volume: Option<Usd>,
    pub fees: Option<Usd>,
    /// The time of its latest counted transaction.
    pub last: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ProjectVolume {
    pub rows: Vec<ProfileVolume>,
    pub transactions: u32,
    pub volume: Option<Usd>,
    pub fees: Option<Usd>,
}

type Valued = (String, bool, Option<(String, u32)>, Option<(String, u32)>);

#[derive(Default)]
struct Sums {
    volume: DecimalSum,
    fees: DecimalSum,
}

impl Sums {
    fn add(
        &mut self,
        confirmed: bool,
        amount: Option<&(String, u32)>,
        fee: Option<&(String, u32)>,
    ) {
        if let Some((raw, scale)) = amount.filter(|_| confirmed) {
            self.volume.add(raw, *scale);
        }
        if let Some((raw, scale)) = fee {
            self.fees.add(raw, *scale);
        }
    }
}

fn usd(sum: &DecimalSum) -> Option<Usd> {
    sum.raw().map(|(raw, decimals)| Usd { raw, decimals })
}

#[derive(Debug, Clone)]
pub struct ProjectVolumes(Database);

impl ProjectVolumes {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every profile with its counted transactions, volume, fees and last activity, and the totals.
    pub fn of(&self, project: &str) -> Result<ProjectVolume, DbError> {
        let (profiles, valued) = self.0.with(|conn| {
            let mut query = conn.prepare(&format!("{COUNTED}{PROFILES}"))?;
            let rows = query.query_map([project], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get(1)?,
                    r.get::<_, u32>(2)?,
                    r.get(3)?,
                ))
            })?;
            let profiles =
                rows.collect::<Result<Vec<(String, String, u32, Option<String>)>, _>>()?;
            let mut query = conn.prepare(&format!("{COUNTED}{VALUES}"))?;
            let rows = query.query_map([project], |r| {
                let pair = |raw: usize, scale: usize| -> rusqlite::Result<Option<(String, u32)>> {
                    Ok(r.get::<_, Option<String>>(raw)?.zip(r.get(scale)?))
                };
                Ok((r.get(0)?, r.get(1)?, pair(2, 3)?, pair(4, 5)?))
            })?;
            Ok((profiles, rows.collect::<Result<Vec<Valued>, _>>()?))
        })?;
        let (mut by_profile, mut total) = (HashMap::<String, Sums>::new(), Sums::default());
        for (profile, confirmed, amount, fee) in &valued {
            let sums = by_profile.entry(profile.clone()).or_default();
            sums.add(*confirmed, amount.as_ref(), fee.as_ref());
            total.add(*confirmed, amount.as_ref(), fee.as_ref());
        }
        let rows: Vec<ProfileVolume> = profiles
            .into_iter()
            .map(|(profile_id, name, transactions, last)| {
                let sums = by_profile.get(&profile_id);
                ProfileVolume {
                    volume: sums.and_then(|s| usd(&s.volume)),
                    fees: sums.and_then(|s| usd(&s.fees)),
                    profile_id,
                    name,
                    transactions,
                    last,
                }
            })
            .collect();
        Ok(ProjectVolume {
            transactions: rows.iter().map(|r| r.transactions).sum(),
            volume: usd(&total.volume),
            fees: usd(&total.fees),
            rows,
        })
    }
}
