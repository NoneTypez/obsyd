//! A scratch folder for unit tests. The name is unique: a counter, the process id and the clock
//! (tests run in parallel and a clock can be coarse, microseconds on macOS).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static NEXT_FOLDER: AtomicUsize = AtomicUsize::new(0);

pub struct TempDir(PathBuf);

impl TempDir {
    pub fn new() -> Self {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("the clock is after 1970")
            .as_nanos();
        let number = NEXT_FOLDER.fetch_add(1, Ordering::Relaxed);
        let name = format!("obsyd-unit-{}-{nanos}-{number}", std::process::id());
        let dir = std::env::temp_dir().join(name);
        fs::create_dir_all(&dir).expect("creates the scratch folder");
        Self(dir)
    }

    pub fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A migrated in-memory database with foreign keys on, installed in a fresh handle.
pub fn memory_database() -> super::Database {
    let mut conn = rusqlite::Connection::open_in_memory().expect("opens in memory");
    conn.pragma_update(None, "foreign_keys", true)
        .expect("turns foreign keys on");
    super::apply_migrations(&mut conn, super::MIGRATIONS).expect("migrations apply");
    let database = super::Database::new();
    database.install(conn);
    database
}

/// A fictional sealed record, so rows that point to a secret have one to point to.
pub fn add_secret(database: &super::Database) -> crate::vault::SecretId {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO secrets (kind, nonce, ciphertext) VALUES (1, zeroblob(12), zeroblob(48))",
                [],
            )?;
            Ok(crate::vault::SecretId(
                u32::try_from(conn.last_insert_rowid()).expect("small id"),
            ))
        })
        .expect("adds a secret")
}

/// A fictional project, so runs have one to belong to (RN01a).
pub fn add_project(database: &super::Database) -> String {
    let id = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO projects (id, name, status) VALUES (?1, 'Fictional project', 'active')",
                [&id],
            )?;
            Ok(())
        })
        .expect("adds a project");
    id
}

/// A finished run of the project (J01): its history keeps the project from deletion.
pub fn add_project_run(database: &super::Database, project_id: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, project_id, status) VALUES (?1, ?2, 'done')",
                (super::new_id(), project_id),
            )?;
            Ok(())
        })
        .expect("adds a run");
}

/// The number of rows of `table`, for tests outside `db` that must not hold SQL.
pub fn count_rows(database: &super::Database, table: &str) -> i64 {
    database
        .with(|conn| {
            Ok(
                conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
                    row.get(0)
                })?,
            )
        })
        .expect("counts")
}

/// One column of one row by id, as text, for the same tests.
pub fn text_of(database: &super::Database, table: &str, column: &str, id: &str) -> String {
    let name = |text: &str| text.chars().all(|c| c.is_ascii_lowercase() || c == '_');
    assert!(name(table) && name(column), "plain names");
    database
        .with(|conn| {
            let sql = format!("SELECT {column} FROM {table} WHERE id = ?1");
            Ok(conn.query_row(&sql, [id], |row| row.get(0))?)
        })
        .expect("reads")
}

/// A fictional sealed record of a kind (its code, 1 to 6), for rows that count by kind (P02).
pub fn add_secret_of(database: &super::Database, kind: u8) -> crate::vault::SecretId {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO secrets (kind, nonce, ciphertext) VALUES (?1, zeroblob(12), zeroblob(48))",
                [kind],
            )?;
            Ok(crate::vault::SecretId(
                u32::try_from(conn.last_insert_rowid()).expect("small id"),
            ))
        })
        .expect("adds a secret")
}

/// A fictional account of a profile with its secret, until accounts have their repository (P04).
pub fn add_account(
    database: &super::Database,
    profile_id: &str,
    login: &str,
    secret: Option<crate::vault::SecretId>,
) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO profile_accounts (id, profile_id, kind, login, secret_id) VALUES (?1, ?2, 'discord', ?3, ?4)",
                (super::new_id(), profile_id, login, secret.map(|s| s.0)),
            )?;
            Ok(())
        })
        .expect("adds an account");
}

/// A running run of no project with one item for the profile (RN), so its deletion can be refused.
pub fn add_running_profile_item(database: &super::Database, profile_id: &str) {
    let run = super::new_id();
    database
        .with(|conn| {
            conn.execute("INSERT INTO runs (id, status) VALUES (?1, 'running')", [&run])?;
            conn.execute(
                "INSERT INTO run_items (id, run_id, profile_id, status) VALUES (?1, ?2, ?3, 'queued')",
                (super::new_id(), &run, profile_id),
            )?;
            Ok(())
        })
        .expect("adds a running item");
}

/// A fictional proxy (socks5, login `user14`, no password) set on the profile, until proxies have their repository (P05).
pub fn add_proxy_for(database: &super::Database, profile_id: &str) {
    let proxy = super::new_id();
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO proxies (id, scheme, host, port, login) VALUES (?1, 'socks5', '198.51.100.24', 1080, 'user14')",
                [&proxy],
            )?;
            conn.execute("UPDATE profiles SET proxy_id = ?1 WHERE id = ?2", (&proxy, profile_id))?;
            Ok(())
        })
        .expect("sets a proxy");
}

/// A run of a plugin in `status` (`running`, `paused`, `done`…), for tests outside `db` (PL04).
pub fn add_plugin_run(database: &super::Database, plugin_id: &str, status: &str) {
    database
        .with(|conn| {
            conn.execute(
                "INSERT INTO runs (id, plugin_id, status) VALUES (?1, ?2, ?3)",
                (super::new_id(), plugin_id, status),
            )?;
            Ok(())
        })
        .expect("adds a run of a plugin");
}
