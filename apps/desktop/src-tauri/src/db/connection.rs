//! Opening the encrypted file: the key, the pragmas of every connection and the migrations.

use std::ffi::OsString;
use std::fs;
use std::path::Path;

use rusqlite::Connection;

use crate::vault::{DbKey, OpenMode};

use super::error::DbError;
use super::migrate::{self, MIGRATIONS};

/// Opens (or creates) the database. A wrong key shows up as `NotADatabase` before anything else runs.
pub(super) fn open(path: &Path, key: &DbKey, mode: OpenMode) -> Result<Connection, DbError> {
    match mode {
        OpenMode::Create => remove_with_siblings(path)?,
        OpenMode::Existing if !path.is_file() => return Err(DbError::Missing),
        OpenMode::Existing => {}
    }
    let mut conn = Connection::open(path)?;
    // The key goes in first and as a raw key (`x'..'`): SQLCipher then skips its own password stretching.
    conn.pragma_update(None, "key", &**key.pragma_value())?;
    // Reading the catalog is what proves the key: a wrong key or a plain file fails right here.
    conn.query_row("SELECT count(*) FROM sqlite_master", [], |row| {
        row.get::<_, i64>(0)
    })?;
    set_pragmas(&conn)?;
    migrate::apply(&mut conn, MIGRATIONS)?;
    Ok(conn)
}

/// What every connection needs. Foreign keys are off by default in SQLite and are read back, not assumed.
fn set_pragmas(conn: &Connection) -> Result<(), DbError> {
    conn.pragma_update(None, "foreign_keys", true)?;
    conn.pragma_update(None, "secure_delete", true)?;
    let on: i64 = conn.query_row("PRAGMA foreign_keys", [], |row| row.get(0))?;
    if on == 1 {
        Ok(())
    } else {
        Err(DbError::Sqlite(-2))
    }
}

/// Removes a database file and the files SQLite may keep beside it.
pub(super) fn remove_with_siblings(path: &Path) -> Result<(), DbError> {
    for suffix in ["", "-journal", "-wal", "-shm"] {
        let mut name: OsString = path.as_os_str().to_owned();
        name.push(suffix);
        match fs::remove_file(Path::new(&name)) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err(DbError::Io),
        }
    }
    Ok(())
}
