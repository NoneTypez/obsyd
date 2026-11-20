//! Where encrypted records live. K01 has the in-memory store; K02 puts SQLCipher behind the same trait.
//! The store only ever sees ciphertext and the key envelope: it cannot decrypt anything.

use std::collections::BTreeMap;
use std::path::Path;

use super::backup::{BackupFile, RestoreMode, RestoreReport};

use super::cipher::Sealed;
use super::dbkey::DbKey;
use super::envelope::KeySet;
use super::error::VaultError;
use super::secret::{SecretId, SecretKind};

/// One row of the `secrets` table: kind, nonce and ciphertext ([[0009]]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EncryptedRecord {
    pub id: SecretId,
    pub kind: SecretKind,
    pub sealed: Sealed,
}

/// Whether opening may make a new database (only `Vault::create` does).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenMode {
    Create,
    Existing,
}

pub trait SecretStore {
    /// Opens the storage with the database key. The vault calls it on create and unlock; a store that keeps
    /// everything in memory has nothing to open.
    fn open(&mut self, key: &DbKey, mode: OpenMode) -> Result<(), VaultError> {
        let _ = (key, mode);
        Ok(())
    }

    /// Closes the storage and forgets the key. The vault calls it on every lock.
    fn close(&mut self) {}

    /// Deletes everything the store keeps: the database and the key envelopes (ADR 0031). Nothing is left to open,
    /// and a missing file is no error. Stores that cannot say `Storage`.
    fn wipe(&mut self) -> Result<(), VaultError> {
        Err(VaultError::Storage)
    }

    /// The key envelopes of the vault. `None` means no vault has been created here.
    fn load_keys(&self) -> Result<Option<KeySet>, VaultError>;
    /// Replaces every envelope in one step: a crash leaves the old set or the new one, never a mix.
    fn save_keys(&mut self, keys: KeySet) -> Result<(), VaultError>;
    /// The next free identifier. It is needed before sealing, because the id is part of the authenticated data.
    fn allocate_id(&mut self) -> Result<SecretId, VaultError>;
    fn put(&mut self, record: EncryptedRecord) -> Result<(), VaultError>;
    fn get(&self, id: SecretId) -> Result<Option<EncryptedRecord>, VaultError>;
    /// Deletes one record; `false` when there was none. Stores that cannot say `Storage`.
    fn delete(&mut self, id: SecretId) -> Result<bool, VaultError> {
        let _ = id;
        Err(VaultError::Storage)
    }

    /// A consistent copy of the open database, still encrypted (ADR 0027). Stores without a database cannot.
    fn snapshot(&self) -> Result<Vec<u8>, VaultError> {
        Err(VaultError::Storage)
    }

    /// Writes a backup file, whole or not at all.
    fn write_backup(&self, path: &Path, file: &BackupFile) -> Result<(), VaultError> {
        let _ = (path, file);
        Err(VaultError::Storage)
    }

    /// Reads a backup file. A file of another kind is `NotABackup`, a cut or inconsistent one `BackupDamaged`.
    fn read_backup(&self, path: &Path) -> Result<BackupFile, VaultError> {
        let _ = path;
        Err(VaultError::Storage)
    }

    /// Puts a restored database in place of the vault database. The envelopes are not touched: the vault saves
    /// them afterwards. Refuses an existing vault unless the mode says `ReplaceExisting`.
    fn install_database(
        &mut self,
        database: &[u8],
        key: &DbKey,
        mode: RestoreMode,
    ) -> Result<RestoreReport, VaultError> {
        let _ = (database, key, mode);
        Err(VaultError::Storage)
    }
}

/// The store of K01 and of the tests: nothing survives the process.
#[derive(Debug, Default)]
pub struct MemoryStore {
    keys: Option<KeySet>,
    records: BTreeMap<SecretId, EncryptedRecord>,
    last_id: u32,
}

impl MemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    /// For tests that damage stored data on purpose.
    pub fn records_mut(&mut self) -> &mut BTreeMap<SecretId, EncryptedRecord> {
        &mut self.records
    }

    pub fn keys_mut(&mut self) -> &mut Option<KeySet> {
        &mut self.keys
    }
}

impl SecretStore for MemoryStore {
    fn wipe(&mut self) -> Result<(), VaultError> {
        *self = Self {
            last_id: self.last_id,
            ..Self::default()
        };
        Ok(())
    }

    fn load_keys(&self) -> Result<Option<KeySet>, VaultError> {
        Ok(self.keys.clone())
    }

    fn save_keys(&mut self, keys: KeySet) -> Result<(), VaultError> {
        self.keys = Some(keys);
        Ok(())
    }

    fn allocate_id(&mut self) -> Result<SecretId, VaultError> {
        self.last_id = self.last_id.checked_add(1).ok_or(VaultError::Storage)?;
        Ok(SecretId(self.last_id))
    }

    fn put(&mut self, record: EncryptedRecord) -> Result<(), VaultError> {
        self.records.insert(record.id, record);
        Ok(())
    }

    fn get(&self, id: SecretId) -> Result<Option<EncryptedRecord>, VaultError> {
        Ok(self.records.get(&id).cloned())
    }

    fn delete(&mut self, id: SecretId) -> Result<bool, VaultError> {
        Ok(self.records.remove(&id).is_some())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(id: SecretId) -> EncryptedRecord {
        EncryptedRecord {
            id,
            kind: SecretKind::PrivateKey,
            sealed: Sealed {
                nonce: [1; 12],
                ciphertext: vec![2; 20],
            },
        }
    }

    #[test]
    fn ids_are_allocated_in_order_and_records_come_back() {
        let mut store = MemoryStore::new();
        let first = store.allocate_id().expect("id");
        let second = store.allocate_id().expect("id");
        assert_eq!((first, second), (SecretId(1), SecretId(2)));
        store.put(record(first)).expect("put");
        assert_eq!(store.get(first).expect("get"), Some(record(first)));
        assert_eq!(store.get(second).expect("get"), None);
    }

    #[test]
    fn a_new_store_has_no_envelope() {
        assert_eq!(MemoryStore::new().load_keys().expect("load"), None);
    }
}
