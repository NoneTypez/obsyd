//! The profile list of the screen (P01, ADR 0042): each profile with its group, the networks of its wallets, whether
//! it has a proxy, the exact sum of the valued balances of its wallets (no rounding; the screen rounds) and its task
//! progress; the groups with the number of their profiles.

use std::collections::BTreeMap;

use rusqlite::Connection;

use super::decimal::DecimalSum;
use super::error::DbError;
use super::handle::Database;
use super::proxies::{ProxyCheck, check_at};
use super::valuation::Usd;

/// One profile as the list shows it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProfileSummary {
    pub id: String,
    pub label: String,
    pub group_id: Option<String>,
    /// Each stored network of its wallets once, in the order its first wallet was made.
    pub chains: Vec<String>,
    /// The ids of its wallets in the order they were made (P06: the wallets a transfer of the profile acts on).
    pub wallet_ids: Vec<String>,
    pub has_proxy: bool,
    /// The last check of its proxy; `None` without a proxy or before the first check (P05).
    pub proxy_check: Option<ProxyCheck>,
    /// `None` when no balance of its wallets is valued yet.
    pub usd: Option<Usd>,
    /// Tasks the profile finished (each task once, whatever the wallet).
    pub tasks_done: u32,
    /// Tasks of every project: there is no table of the projects a profile takes part in yet (ADR 0009).
    pub tasks_total: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GroupSummary {
    pub id: String,
    pub name: String,
    pub count: u32,
}

/// The groups in the order they were made, the profiles without a group and all profiles.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GroupCounts {
    pub groups: Vec<GroupSummary>,
    pub ungrouped: u32,
    pub total: u32,
}

#[derive(Debug, Clone)]
pub struct ProfileOverview(Database);

fn read_profile(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProfileSummary> {
    Ok(ProfileSummary {
        id: row.get(0)?,
        label: row.get(1)?,
        group_id: row.get(2)?,
        chains: Vec::new(),
        wallet_ids: Vec::new(),
        has_proxy: row.get(3)?,
        proxy_check: check_at(row, 6)?,
        usd: None,
        tasks_done: row.get(4)?,
        tasks_total: row.get(5)?,
    })
}

fn profiles(conn: &Connection) -> Result<Vec<ProfileSummary>, DbError> {
    let mut query = conn.prepare(
        "SELECT p.id, p.label, p.group_id, p.proxy_id IS NOT NULL, \
         (SELECT COUNT(DISTINCT task_id) FROM task_completions WHERE profile_id = p.id), \
         (SELECT COUNT(*) FROM project_tasks), x.check_state, x.reply_ms \
         FROM profiles p LEFT JOIN proxies x ON x.id = p.proxy_id ORDER BY p.created_at, p.rowid",
    )?;
    Ok(query
        .query_map([], read_profile)?
        .collect::<Result<_, _>>()?)
}

fn chains(conn: &Connection) -> Result<BTreeMap<String, Vec<String>>, DbError> {
    by_profile(
        conn,
        "SELECT profile_id, chain_key FROM wallets WHERE profile_id IS NOT NULL \
         GROUP BY profile_id, chain_key ORDER BY MIN(created_at), MIN(rowid)",
    )
}

fn wallet_ids(conn: &Connection) -> Result<BTreeMap<String, Vec<String>>, DbError> {
    by_profile(
        conn,
        "SELECT profile_id, id FROM wallets WHERE profile_id IS NOT NULL ORDER BY created_at, rowid",
    )
}

/// A query of `(profile id, value)` pairs, the values of each profile in the order of the query.
fn by_profile(conn: &Connection, sql: &str) -> Result<BTreeMap<String, Vec<String>>, DbError> {
    let mut query = conn.prepare(sql)?;
    let rows = query.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let mut map: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for row in rows {
        let (profile, value) = row?;
        map.entry(profile).or_default().push(value);
    }
    Ok(map)
}

fn sums(conn: &Connection) -> Result<BTreeMap<String, DecimalSum>, DbError> {
    let mut query = conn.prepare(
        "SELECT w.profile_id, b.usd_raw, b.usd_decimals FROM balances b \
         JOIN wallets w ON w.id = b.wallet_id \
         WHERE w.profile_id IS NOT NULL AND b.usd_raw IS NOT NULL",
    )?;
    let rows = query.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, u32>(2)?,
        ))
    })?;
    let mut map: BTreeMap<String, DecimalSum> = BTreeMap::new();
    for row in rows {
        let (profile, raw, decimals) = row?;
        map.entry(profile)
            .or_default()
            .add(&raw, decimals)
            .ok_or(DbError::Corrupt)?;
    }
    Ok(map)
}

fn count(conn: &Connection, sql: &str) -> Result<u32, DbError> {
    Ok(conn.query_row(sql, [], |row| row.get(0))?)
}

impl ProfileOverview {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every profile in the order it was made.
    pub fn list(&self) -> Result<Vec<ProfileSummary>, DbError> {
        let (mut list, mut chains, mut wallets, sums) = self.0.with(|conn| {
            Ok((
                profiles(conn)?,
                chains(conn)?,
                wallet_ids(conn)?,
                sums(conn)?,
            ))
        })?;
        for profile in &mut list {
            profile.chains = chains.remove(&profile.id).unwrap_or_default();
            profile.wallet_ids = wallets.remove(&profile.id).unwrap_or_default();
            profile.usd = sums
                .get(&profile.id)
                .and_then(DecimalSum::raw)
                .map(|(raw, decimals)| Usd { raw, decimals });
        }
        Ok(list)
    }

    pub fn groups(&self) -> Result<GroupCounts, DbError> {
        self.0.with(|conn| {
            let mut query = conn.prepare(
                "SELECT g.id, g.name, (SELECT COUNT(*) FROM profiles WHERE group_id = g.id) \
                 FROM profile_groups g ORDER BY g.created_at, g.rowid",
            )?;
            let groups = query
                .query_map([], |row| {
                    Ok(GroupSummary {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        count: row.get(2)?,
                    })
                })?
                .collect::<Result<_, _>>()?;
            Ok(GroupCounts {
                groups,
                ungrouped: count(conn, "SELECT COUNT(*) FROM profiles WHERE group_id IS NULL")?,
                total: count(conn, "SELECT COUNT(*) FROM profiles")?,
            })
        })
    }
}
