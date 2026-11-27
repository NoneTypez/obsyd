//! The candidates of a new run (RN03, ADR 0087): every profile of the scope by name with its wallet of a network and
//! whether its proxy's last check failed, or the pool's wallets of a network in the order they were made. The
//! runs window decides who is a target and who is skipped; no secret is read.

use rusqlite::Row;

use super::{Database, DbError};

/// A profile or a pool wallet: its name, its wallet of the network (id, address) and the proxy mark.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    pub name: String,
    pub wallet: Option<(String, String)>,
    pub proxy_failed: bool,
}

#[derive(Debug, Clone)]
pub struct RunCandidates(Database);

const PROFILES: &str = "SELECT p.label, w.id, w.address, coalesce(x.check_state = 'fail', 0) \
     FROM profiles p \
     LEFT JOIN wallets w ON w.profile_id = p.id AND w.chain_key = ?1 \
     LEFT JOIN proxies x ON x.id = p.proxy_id \
     WHERE ?2 IS NULL OR p.group_id = ?2 \
     ORDER BY p.label COLLATE NOCASE, p.label, p.id";

const PROJECT_PLUGINS: &str = "SELECT plugin_id FROM project_tasks \
     WHERE project_id = ?1 AND plugin_id IS NOT NULL GROUP BY plugin_id ORDER BY min(order_index)";

const POOL: &str = "SELECT label, id, address, 0 FROM wallets \
     WHERE profile_id IS NULL AND chain_key = ?1 ORDER BY created_at, rowid";

fn candidate(row: &Row<'_>) -> rusqlite::Result<Candidate> {
    let id: Option<String> = row.get(1)?;
    let address: Option<String> = row.get(2)?;
    Ok(Candidate {
        name: row.get(0)?,
        wallet: id.zip(address),
        proxy_failed: row.get(3)?,
    })
}

impl RunCandidates {
    pub fn new(database: Database) -> Self {
        Self(database)
    }

    /// Every profile (of the group, when one is named) by name.
    pub fn profiles(&self, group: Option<&str>, chain: &str) -> Result<Vec<Candidate>, DbError> {
        self.0.with(|conn| {
            let mut statement = conn.prepare(PROFILES)?;
            let rows = statement.query_map((chain, group), candidate)?;
            rows.collect::<rusqlite::Result<Vec<_>>>()
                .map_err(Into::into)
        })
    }

    /// The pool's wallets of the network, oldest first.
    pub fn pool(&self, chain: &str) -> Result<Vec<Candidate>, DbError> {
        self.0.with(|conn| {
            let mut statement = conn.prepare(POOL)?;
            let rows = statement.query_map([chain], candidate)?;
            rows.collect::<rusqlite::Result<Vec<_>>>()
                .map_err(Into::into)
        })
    }

    /// The plugins the tasks of a project use, each once, in the order of the tasks.
    pub fn project_plugins(&self, project: &str) -> Result<Vec<String>, DbError> {
        self.0.with(|conn| {
            let mut statement = conn.prepare(PROJECT_PLUGINS)?;
            let rows = statement.query_map([project], |row| row.get(0))?;
            rows.collect::<rusqlite::Result<Vec<String>>>()
                .map_err(Into::into)
        })
    }
}
