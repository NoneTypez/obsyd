//! The API keys of the own sources in memory (S02, ADR 0097). Class 3: the core keeps them in the vault and holds
//! them while the vault is open, so every read of a source — monitor, refresh, transfer, plugin — gets the address
//! with its key without asking the vault. Filled on unlock and on «Save», emptied on lock.

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex, MutexGuard, PoisonError};

use zeroize::Zeroizing;

use super::services::with_key;

#[derive(Default)]
pub struct SourceKeys(Mutex<HashMap<String, Zeroizing<String>>>);

impl SourceKeys {
    fn map(&self) -> MutexGuard<'_, HashMap<String, Zeroizing<String>>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn set(&self, network: &str, key: Zeroizing<String>) {
        self.map().insert(network.to_owned(), key);
    }

    pub fn remove(&self, network: &str) {
        self.map().remove(network);
    }

    pub fn clear(&self) {
        self.map().clear();
    }

    /// The own address of a network with its key in it; without a key (or one it cannot take), as stored.
    pub fn address(&self, network: &str, url: String) -> String {
        match self.map().get(network) {
            Some(key) => with_key(&url, key).unwrap_or(url),
            None => url,
        }
    }
}

/// The keys of this process.
pub static SOURCE_KEYS: LazyLock<SourceKeys> = LazyLock::new(SourceKeys::default);
