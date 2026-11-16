//! Where encrypted records live. K01 has the in-memory store; K02 puts SQLCipher behind the same trait.
//! The store only ever sees ciphertext and the key envelope: it cannot decrypt anything.

use std::collections::BTreeMap;

use super::cipher::Sealed;
use super::dbkey::DbKey;
use super::envelope::KeyEnvelope;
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

    fn load_envelope(&self) -> Result<Option<KeyEnvelope>, VaultError>;
    fn save_envelope(&mut self, envelope: KeyEnvelope) -> Result<(), VaultError>;
    /// The next free identifier. It is needed before sealing, because the id is part of the authenticated data.
    fn allocate_id(&mut self) -> Result<SecretId, VaultError>;
    fn put(&mut self, record: EncryptedRecord) -> Result<(), VaultError>;
    fn get(&self, id: SecretId) -> Result<Option<EncryptedRecord>, VaultError>;
}

/// The store of K01 and of the tests: nothing survives the process.
#[derive(Debug, Default)]
pub struct MemoryStore {
    envelope: Option<KeyEnvelope>,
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

    pub fn envelope_mut(&mut self) -> &mut Option<KeyEnvelope> {
        &mut self.envelope
    }
}

impl SecretStore for MemoryStore {
    fn load_envelope(&self) -> Result<Option<KeyEnvelope>, VaultError> {
        Ok(self.envelope.clone())
    }

    fn save_envelope(&mut self, envelope: KeyEnvelope) -> Result<(), VaultError> {
        self.envelope = Some(envelope);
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
        assert_eq!(MemoryStore::new().load_envelope().expect("load"), None);
    }
}
