//! A consistent copy of the open database, for the backup (K03, ADR 0027). The file is never copied while it is open:
//! SQLite writes a snapshot of one read transaction, encrypted with the same key.

use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

use crate::vault::{DbKey, OpenMode, RestoreReport};

use super::connection;
use super::error::DbError;
use super::handle::Database;
use super::keyfile::{sync_folder, write_whole};
use super::store::Paths;

/// A file next to `path` with a suffix on its full name (`obsyd.db` and `.restore` give `obsyd.db.restore`).
pub(super) fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name: OsString = path.as_os_str().to_owned();
    name.push(suffix);
    PathBuf::from(name)
}

/// Puts a restored database in the place of the vault database (ADR 0027). The bytes are staged in a file next to
/// the database, opened with the key (that proves the key, applies the migrations of newer program versions and
/// refuses a database from a future one), counted, closed, and only then moved into place.
/// Without `replace` an existing vault is refused before anything is written.
pub(super) fn install(
    paths: &Paths,
    database: &[u8],
    key: &DbKey,
    replace: bool,
) -> Result<RestoreReport, DbError> {
    if !replace && paths.keys.exists() {
        return Err(DbError::VaultExists);
    }
    // An empty or tiny file would open as a brand-new empty database; no database is that small.
    if database.len() < MIN_DATABASE_BYTES {
        return Err(DbError::NotADatabase);
    }
    let staging = sibling(&paths.database, ".restore");
    connection::remove_with_siblings(&staging)?;
    let report = match stage(&staging, database, key) {
        Ok(report) => report,
        Err(error) => {
            let _ = connection::remove_with_siblings(&staging);
            return Err(error);
        }
    };
    // Every connection is closed by now: Windows would refuse to remove or rename an open file.
    connection::remove_with_siblings(&paths.database)?;
    fs::rename(&staging, &paths.database).map_err(|_| DbError::Io)?;
    sync_folder(&paths.database)?;
    Ok(report)
}

const MIN_DATABASE_BYTES: usize = 1024;

/// Writes the bytes, opens them with the key (this applies the migrations), counts, and closes.
fn stage(staging: &Path, database: &[u8], key: &DbKey) -> Result<RestoreReport, DbError> {
    write_whole(staging, database).map_err(|_| DbError::Io)?;
    let conn = connection::open(staging, key, OpenMode::Existing)?;
    let count = |table: &str| -> Result<u32, DbError> {
        let total: i64 = conn.query_row(&format!("SELECT count(*) FROM {table}"), [], |row| {
            row.get(0)
        })?;
        u32::try_from(total).map_err(|_| DbError::Corrupt)
    };
    let report = RestoreReport {
        profiles: count("profiles")?,
        wallets: count("wallets")?,
        exchange_accounts: count("exchange_accounts")?,
    };
    conn.close().map_err(|_| DbError::Io)?;
    Ok(report)
}

/// Takes the snapshot through a work file next to the database, reads it and removes it again.
/// The work file holds only ciphertext (the same database key), and it is removed on every path out.
pub(super) fn take(database: &Database, work_file: &Path) -> Result<Vec<u8>, DbError> {
    let target = work_file.to_str().ok_or(DbError::Io)?;
    remove(work_file)?;
    let written = database.with(|conn| {
        conn.execute("VACUUM INTO ?1", [target])?;
        Ok(())
    });
    let read = written.and_then(|()| fs::read(work_file).map_err(|_| DbError::Io));
    let removed = remove(work_file);
    let bytes = read?;
    removed?;
    Ok(bytes)
}

fn remove(path: &Path) -> Result<(), DbError> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(_) => Err(DbError::Io),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::TempDir;
    use crate::db::test_support::add_secret;
    use crate::db::{
        ExchangeKind, Exchanges, MIGRATIONS, NewExchangeAccount, NewProfile, NewWallet, Profiles,
        WalletOrigin, Wallets, latest_version,
    };

    const PLAIN_HEADER: &[u8] = b"SQLite format 3\0";

    fn filled_database(dir: &TempDir) -> Database {
        let database = Database::new();
        let conn = connection::open(
            &dir.path().join("obsyd.db"),
            &DbKey::for_tests(7),
            OpenMode::Create,
        )
        .expect("creates");
        database.install(conn);
        Profiles::new(database.clone())
            .create(NewProfile {
                label: "fictional-profile-0001".to_owned(),
                group_id: None,
                proxy_id: None,
                notes: String::new(),
            })
            .expect("adds a profile");
        database
    }

    #[test]
    fn a_snapshot_opens_with_the_same_key_and_holds_the_data_and_the_schema_version() {
        let dir = TempDir::new();
        let database = filled_database(&dir);
        let bytes = take(&database, &dir.path().join("obsyd.db.snapshot")).expect("snapshot");

        let copy = dir.path().join("copy.db");
        std::fs::write(&copy, &bytes).expect("writes the copy");
        let conn = connection::open(&copy, &DbKey::for_tests(7), OpenMode::Existing)
            .expect("opens with the same key");
        let labels: i64 = conn
            .query_row(
                "SELECT count(*) FROM profiles WHERE label = 'fictional-profile-0001'",
                [],
                |row| row.get(0),
            )
            .expect("reads");
        assert_eq!(labels, 1);
        assert_eq!(
            crate::db::current_version(&conn).expect("version"),
            latest_version(crate::db::MIGRATIONS)
        );
    }

    #[test]
    fn a_snapshot_is_encrypted_and_leaves_no_work_file_behind() {
        let dir = TempDir::new();
        let database = filled_database(&dir);
        let work = dir.path().join("obsyd.db.snapshot");
        let bytes = take(&database, &work).expect("snapshot");

        assert!(
            !bytes.starts_with(PLAIN_HEADER),
            "the header is in the clear"
        );
        assert!(
            !bytes
                .windows(22)
                .any(|window| window == b"fictional-profile-0001"),
            "a value is in the clear"
        );
        assert!(!work.exists(), "the work file was left behind");

        let copy = dir.path().join("copy.db");
        std::fs::write(&copy, &bytes).expect("writes the copy");
        let wrong = connection::open(&copy, &DbKey::for_tests(8), OpenMode::Existing);
        assert_eq!(wrong.err(), Some(DbError::NotADatabase));
    }

    #[test]
    fn a_closed_database_has_no_snapshot() {
        let dir = TempDir::new();
        let database = Database::new();
        let result = take(&database, &dir.path().join("obsyd.db.snapshot"));
        assert_eq!(result, Err(DbError::Closed));
    }

    /// A snapshot of a database with one profile, one wallet and one exchange account, made with the key 7.
    fn rich_snapshot() -> Vec<u8> {
        let dir = TempDir::new();
        let database = filled_database(&dir);
        Wallets::new(database.clone())
            .insert(NewWallet {
                profile_id: None,
                chain_key: "alpha".to_owned(),
                address: "fictional-address-0001".to_owned(),
                secret_id: add_secret(&database),
                origin: WalletOrigin::Generated,
                label: String::new(),
            })
            .expect("adds a wallet");
        Exchanges::new(database.clone())
            .add_account(NewExchangeAccount {
                exchange: "alpha".to_owned(),
                kind: ExchangeKind::Main,
                parent_id: None,
                label: "fictional-label".to_owned(),
                external_id: None,
                secret_id: Some(add_secret(&database)),
                permissions: String::new(),
            })
            .expect("adds an account");
        take(&database, &dir.path().join("work.snapshot")).expect("snapshot")
    }

    fn keys_file(paths: &Paths) {
        std::fs::write(&paths.keys, b"a key file stands here").expect("writes");
    }

    fn names(dir: &TempDir) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(dir.path())
            .expect("lists")
            .map(|e| e.expect("entry").file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn a_snapshot_is_installed_on_a_clean_folder_and_counted() {
        let target = TempDir::new();
        let paths = Paths::in_dir(target.path());
        let report =
            install(&paths, &rich_snapshot(), &DbKey::for_tests(7), false).expect("installs");
        assert_eq!(
            report,
            RestoreReport {
                profiles: 1,
                wallets: 1,
                exchange_accounts: 1
            }
        );
        assert_eq!(names(&target), ["obsyd.db"], "the staging file is gone");
        connection::open(&paths.database, &DbKey::for_tests(7), OpenMode::Existing)
            .expect("the installed database opens");
    }

    #[test]
    fn an_existing_vault_is_refused_unless_the_caller_asks_to_replace_it() {
        let target = TempDir::new();
        let paths = Paths::in_dir(target.path());
        keys_file(&paths);
        std::fs::write(&paths.database, b"the old database").expect("writes");
        let snapshot = rich_snapshot();

        let refused = install(&paths, &snapshot, &DbKey::for_tests(7), false);
        assert_eq!(refused, Err(DbError::VaultExists));
        assert_eq!(
            std::fs::read(&paths.database).expect("reads"),
            b"the old database"
        );
        assert_eq!(names(&target), ["obsyd.db", "vault.keys"]);

        install(&paths, &snapshot, &DbKey::for_tests(7), true).expect("replaces");
        connection::open(&paths.database, &DbKey::for_tests(7), OpenMode::Existing)
            .expect("the new database is in place");
    }

    #[test]
    fn an_orphan_database_without_a_key_file_is_replaced_without_asking() {
        let target = TempDir::new();
        let paths = Paths::in_dir(target.path());
        std::fs::write(&paths.database, b"left over from a crash").expect("writes");
        install(&paths, &rich_snapshot(), &DbKey::for_tests(7), false).expect("installs");
    }

    #[test]
    fn a_wrong_key_or_a_file_that_is_no_database_installs_nothing() {
        let target = TempDir::new();
        let paths = Paths::in_dir(target.path());
        std::fs::write(&paths.database, b"the old database").expect("writes");
        keys_file(&paths);
        for bytes in [
            rich_snapshot(),
            b"not a database at all".to_vec(),
            Vec::new(),
        ] {
            let result = install(&paths, &bytes, &DbKey::for_tests(8), true);
            assert_eq!(result, Err(DbError::NotADatabase));
            assert_eq!(
                std::fs::read(&paths.database).expect("reads"),
                b"the old database"
            );
            assert_eq!(
                names(&target),
                ["obsyd.db", "vault.keys"],
                "no staging file"
            );
        }
    }

    /// A database made with the first migrations only, or with a version number from the future.
    fn snapshot_at(version_offset: i64, migrations: usize) -> Vec<u8> {
        let dir = TempDir::new();
        let path = dir.path().join("old.db");
        let mut conn = rusqlite::Connection::open(&path).expect("creates");
        conn.pragma_update(None, "key", &**DbKey::for_tests(7).pragma_value())
            .expect("keys");
        crate::db::apply_migrations(&mut conn, &MIGRATIONS[..migrations]).expect("migrates");
        if version_offset != 0 {
            let version = i64::from(latest_version(MIGRATIONS)) + version_offset;
            conn.pragma_update(None, "user_version", version)
                .expect("sets");
        }
        conn.close().expect("closes");
        std::fs::read(&path).expect("reads")
    }

    #[test]
    fn an_older_database_is_migrated_and_a_newer_one_is_refused() {
        let target = TempDir::new();
        let paths = Paths::in_dir(target.path());
        let older = snapshot_at(0, MIGRATIONS.len() - 1);
        install(&paths, &older, &DbKey::for_tests(7), false).expect("installs");
        let conn = connection::open(&paths.database, &DbKey::for_tests(7), OpenMode::Existing)
            .expect("opens");
        assert_eq!(
            crate::db::current_version(&conn).expect("version"),
            latest_version(MIGRATIONS)
        );
        drop(conn);

        let other = TempDir::new();
        let newer = snapshot_at(1, MIGRATIONS.len());
        let result = install(
            &Paths::in_dir(other.path()),
            &newer,
            &DbKey::for_tests(7),
            false,
        );
        let known = latest_version(MIGRATIONS);
        assert_eq!(
            result,
            Err(DbError::FutureSchema {
                found: known + 1,
                known
            })
        );
        assert!(names(&other).is_empty());
    }
}
