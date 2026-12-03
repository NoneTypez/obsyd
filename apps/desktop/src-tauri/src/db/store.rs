//! The `secrets` table and the key file behind the vault's `SecretStore` (the K01 abstraction).
//! The database only ever sees ciphertext: nonce and sealed bytes. It cannot decrypt anything.

use std::path::{Path, PathBuf};

use crate::vault::{
    BackupFile, DbKey, EncryptedRecord, KeySet, OpenMode, RestoreMode, RestoreReport, Sealed,
    SecretId, SecretKind, SecretStore, VaultError,
};

use super::browser_profiles::{BROWSER_FOLDER, remove_browser_profile, remove_browser_profiles};
use super::error::DbError;
use super::handle::Database;
use super::{backup_file, connection, keyfile, snapshot};

/// Where the two files of the vault live, and the folder of the profiles' browsers (PL03), which goes with them.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Paths {
    pub database: PathBuf,
    pub keys: PathBuf,
    pub browsers: PathBuf,
}

impl Paths {
    pub fn in_dir(dir: &Path) -> Self {
        Self {
            database: dir.join("obsyd.db"),
            keys: dir.join("vault.keys"),
            browsers: dir.join(BROWSER_FOLDER),
        }
    }
}

#[derive(Debug)]
pub struct SqliteStore {
    paths: Paths,
    database: Database,
}

impl SqliteStore {
    pub fn new(paths: Paths) -> Self {
        Self {
            paths,
            database: Database::new(),
        }
    }

    /// The shared handle of the open connection, for the repositories.
    pub fn database(&self) -> Database {
        self.database.clone()
    }

    /// Removes the browser folder of a deleted profile (PL03); one that cannot be removed is reported.
    pub fn remove_browser_profile(&self, profile_id: &str) -> Result<(), DbError> {
        remove_browser_profile(&self.paths.browsers, profile_id).map_err(|_| DbError::Io)
    }
}

/// What the vault is told. Details stay out: a wrong key and a damaged file look the same on purpose.
fn vault_error(error: DbError) -> VaultError {
    match error {
        DbError::NotADatabase | DbError::Corrupt => VaultError::Corrupt,
        _ => VaultError::Storage,
    }
}

/// What the vault is told about a backup. A database that does not open after the MAC passed is a damaged backup.
fn backup_error(error: DbError) -> VaultError {
    match error {
        DbError::NotABackup => VaultError::NotABackup,
        DbError::Corrupt | DbError::NotADatabase | DbError::Migration { .. } => {
            VaultError::BackupDamaged
        }
        DbError::FutureSchema { .. } => VaultError::BackupFromNewerVersion,
        DbError::VaultExists => VaultError::AlreadyInitialized,
        _ => VaultError::Storage,
    }
}

impl SecretStore for SqliteStore {
    fn open(&mut self, key: &DbKey, mode: OpenMode) -> Result<(), VaultError> {
        self.database.close();
        if mode == OpenMode::Create && self.paths.keys.exists() {
            // A key file means a vault lives here: its database is never replaced.
            return Err(VaultError::Storage);
        }
        let connection = connection::open(&self.paths.database, key, mode).map_err(vault_error)?;
        self.database.install(connection);
        Ok(())
    }

    fn close(&mut self) {
        self.database.close();
    }

    /// The connection is closed first (Windows cannot delete an open file); the key file goes last, so a failure in
    /// between leaves a locked vault without a database, and the reset can be repeated.
    fn wipe(&mut self) -> Result<(), VaultError> {
        self.database.close();
        connection::remove_with_siblings(&self.paths.database).map_err(vault_error)?;
        keyfile::remove(&self.paths.keys).map_err(vault_error)?;
        remove_browser_profiles(&self.paths.browsers).map_err(|_| VaultError::Storage)
    }

    fn load_keys(&self) -> Result<Option<KeySet>, VaultError> {
        keyfile::read(&self.paths.keys).map_err(vault_error)
    }

    fn save_keys(&mut self, keys: KeySet) -> Result<(), VaultError> {
        keyfile::write(&self.paths.keys, &keys).map_err(vault_error)
    }

    fn allocate_id(&mut self) -> Result<SecretId, VaultError> {
        let next = self
            .database
            .with(|conn| {
                // The larger of the autoincrement counter and the highest id: an id is never handed out twice.
                Ok(conn.query_row(
                    "SELECT max(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'secrets'), 0), \
                                COALESCE((SELECT max(id) FROM secrets), 0)) + 1",
                    [],
                    |row| row.get::<_, i64>(0),
                )?)
            })
            .map_err(vault_error)?;
        u32::try_from(next)
            .map(SecretId)
            .map_err(|_| VaultError::Storage)
    }

    fn put(&mut self, record: EncryptedRecord) -> Result<(), VaultError> {
        self.database
            .with(|conn| {
                conn.execute(
                    "INSERT INTO secrets (id, kind, nonce, ciphertext) VALUES (?1, ?2, ?3, ?4) \
                     ON CONFLICT (id) DO UPDATE SET \
                         kind = excluded.kind, nonce = excluded.nonce, ciphertext = excluded.ciphertext",
                    (
                        record.id.0,
                        record.kind.code(),
                        record.sealed.nonce.as_slice(),
                        record.sealed.ciphertext.as_slice(),
                    ),
                )?;
                Ok(())
            })
            .map_err(vault_error)
    }

    fn delete(&mut self, id: SecretId) -> Result<bool, VaultError> {
        let changed = self
            .database
            .with(|conn| Ok(conn.execute("DELETE FROM secrets WHERE id = ?1", [id.0])?))
            .map_err(vault_error)?;
        Ok(changed > 0)
    }

    fn get(&self, id: SecretId) -> Result<Option<EncryptedRecord>, VaultError> {
        let row = self
            .database
            .with(|conn| {
                let found = conn.query_row(
                    "SELECT kind, nonce, ciphertext FROM secrets WHERE id = ?1",
                    [id.0],
                    |row| Ok((row.get::<_, u8>(0)?, row.get::<_, Vec<u8>>(1)?, row.get(2)?)),
                );
                match found {
                    Ok(row) => Ok(Some(row)),
                    Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
                    Err(error) => Err(error.into()),
                }
            })
            .map_err(vault_error)?;
        row.map(|(kind, nonce, ciphertext)| {
            Ok(EncryptedRecord {
                id,
                kind: SecretKind::from_code(kind).ok_or(VaultError::Corrupt)?,
                sealed: Sealed {
                    nonce: nonce.try_into().map_err(|_| VaultError::Corrupt)?,
                    ciphertext,
                },
            })
        })
        .transpose()
    }

    fn snapshot(&self) -> Result<Vec<u8>, VaultError> {
        let work = snapshot::sibling(&self.paths.database, ".snapshot");
        snapshot::take(&self.database, &work).map_err(vault_error)
    }

    fn write_backup(&self, path: &Path, file: &BackupFile) -> Result<(), VaultError> {
        backup_file::write(path, file).map_err(backup_error)
    }

    fn read_backup(&self, path: &Path) -> Result<BackupFile, VaultError> {
        backup_file::read(path).map_err(backup_error)
    }

    fn install_database(
        &mut self,
        database: &[u8],
        key: &DbKey,
        mode: RestoreMode,
    ) -> Result<RestoreReport, VaultError> {
        // Nothing may hold the old file open while it is replaced.
        self.database.close();
        let replace = mode == RestoreMode::ReplaceExisting;
        let report =
            snapshot::install(&self.paths, database, key, replace).map_err(backup_error)?;
        // The folders are named by profile ids of the database that is gone; one of them may name another profile
        // of the backup, whose browser must not open with those cookies (S05).
        remove_browser_profiles(&self.paths.browsers).map_err(|_| VaultError::Storage)?;
        Ok(report)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::TempDir;
    use crate::vault::{KdfParams, KeyEnvelope, MemoryStore};

    fn record(id: SecretId, byte: u8) -> EncryptedRecord {
        EncryptedRecord {
            id,
            kind: SecretKind::PrivateKey,
            sealed: Sealed {
                nonce: [byte; 12],
                ciphertext: vec![byte; 48],
            },
        }
    }

    fn keys() -> KeySet {
        KeySet {
            password: envelope(),
            recovery: None,
        }
    }

    fn envelope() -> KeyEnvelope {
        KeyEnvelope {
            version: 1,
            params: KdfParams {
                memory_kib: 64,
                iterations: 1,
                lanes: 1,
            },
            salt: [3; 16],
            wrapped: Sealed {
                nonce: [4; 12],
                ciphertext: vec![5; 48],
            },
        }
    }

    /// What every `SecretStore` must do, whatever is behind it.
    fn the_contract(store: &mut impl SecretStore) {
        assert_eq!(store.load_keys(), Ok(None));
        store.save_keys(keys()).expect("saves the envelopes");
        assert_eq!(store.load_keys(), Ok(Some(keys())));
        let first = store.allocate_id().expect("id");
        store.put(record(first, 1)).expect("puts");
        let second = store.allocate_id().expect("id");
        assert!(second > first);
        assert_eq!(store.get(first), Ok(Some(record(first, 1))));
        assert_eq!(store.get(second), Ok(None));
        store.put(record(first, 2)).expect("replaces");
        assert_eq!(store.get(first), Ok(Some(record(first, 2))));
    }

    fn opened(dir: &TempDir) -> SqliteStore {
        let mut store = SqliteStore::new(Paths::in_dir(dir.path()));
        store
            .open(&DbKey::for_tests(7), OpenMode::Create)
            .expect("creates the database");
        store
    }

    #[test]
    fn the_memory_store_and_the_database_store_obey_the_same_contract() {
        the_contract(&mut MemoryStore::new());
        let dir = TempDir::new();
        the_contract(&mut opened(&dir));
    }

    #[test]
    fn records_and_the_envelope_survive_closing_and_reopening() {
        let dir = TempDir::new();
        let mut store = opened(&dir);
        store.save_keys(keys()).expect("saves");
        let id = store.allocate_id().expect("id");
        store.put(record(id, 9)).expect("puts");
        store.close();
        assert!(!store.database().is_open());

        let mut again = SqliteStore::new(Paths::in_dir(dir.path()));
        assert_eq!(again.load_keys(), Ok(Some(keys())));
        again
            .open(&DbKey::for_tests(7), OpenMode::Existing)
            .expect("reopens");
        assert_eq!(again.get(id), Ok(Some(record(id, 9))));
        // ids go on after the highest used one, also after a restart
        assert!(again.allocate_id().expect("id") > id);
    }

    #[test]
    fn a_closed_store_refuses_records_and_a_wrong_key_refuses_to_open() {
        let dir = TempDir::new();
        let mut store = opened(&dir);
        store.close();
        assert_eq!(store.get(SecretId(1)), Err(VaultError::Storage));
        assert_eq!(store.allocate_id(), Err(VaultError::Storage));
        assert_eq!(
            store.open(&DbKey::for_tests(8), OpenMode::Existing),
            Err(VaultError::Corrupt)
        );
        assert!(!store.database().is_open());
    }

    #[test]
    fn opening_an_existing_database_that_is_not_there_fails_and_creating_never_overwrites_a_vault()
    {
        let dir = TempDir::new();
        let mut store = SqliteStore::new(Paths::in_dir(dir.path()));
        assert_eq!(
            store.open(&DbKey::for_tests(7), OpenMode::Existing),
            Err(VaultError::Storage)
        );
        store.save_keys(keys()).expect("saves");
        assert_eq!(
            store.open(&DbKey::for_tests(7), OpenMode::Create),
            Err(VaultError::Storage),
            "a key file exists: this is a vault, not an orphan"
        );
    }

    #[test]
    fn creating_replaces_an_orphan_database_that_has_no_key_file() {
        let dir = TempDir::new();
        let paths = Paths::in_dir(dir.path());
        std::fs::write(&paths.database, b"left over from a crashed create").expect("writes");
        let mut store = SqliteStore::new(paths);
        store
            .open(&DbKey::for_tests(7), OpenMode::Create)
            .expect("creates over the orphan");
        let id = store.allocate_id().expect("id");
        store.put(record(id, 1)).expect("puts");
    }
}
