//! The `secrets` table and the key file behind the vault's `SecretStore` (the K01 abstraction).
//! The database only ever sees ciphertext: nonce and sealed bytes. It cannot decrypt anything.

use std::path::{Path, PathBuf};

use crate::vault::{
    DbKey, EncryptedRecord, KeyEnvelope, OpenMode, Sealed, SecretId, SecretKind, SecretStore,
    VaultError,
};

use super::error::DbError;
use super::handle::Database;
use super::{connection, keyfile};

/// Where the two files of the vault live.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Paths {
    pub database: PathBuf,
    pub keys: PathBuf,
}

impl Paths {
    pub fn in_dir(dir: &Path) -> Self {
        Self {
            database: dir.join("obsyd.db"),
            keys: dir.join("vault.keys"),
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
}

/// What the vault is told. Details stay out: a wrong key and a damaged file look the same on purpose.
fn vault_error(error: DbError) -> VaultError {
    match error {
        DbError::NotADatabase | DbError::Corrupt => VaultError::Corrupt,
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

    fn load_envelope(&self) -> Result<Option<KeyEnvelope>, VaultError> {
        keyfile::read(&self.paths.keys).map_err(vault_error)
    }

    fn save_envelope(&mut self, envelope: KeyEnvelope) -> Result<(), VaultError> {
        keyfile::write(&self.paths.keys, &envelope).map_err(vault_error)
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
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::test_support::TempDir;
    use crate::vault::{KdfParams, MemoryStore};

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
        assert_eq!(store.load_envelope(), Ok(None));
        store.save_envelope(envelope()).expect("saves the envelope");
        assert_eq!(store.load_envelope(), Ok(Some(envelope())));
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
        store.save_envelope(envelope()).expect("saves");
        let id = store.allocate_id().expect("id");
        store.put(record(id, 9)).expect("puts");
        store.close();
        assert!(!store.database().is_open());

        let mut again = SqliteStore::new(Paths::in_dir(dir.path()));
        assert_eq!(again.load_envelope(), Ok(Some(envelope())));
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
        store.save_envelope(envelope()).expect("saves");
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
