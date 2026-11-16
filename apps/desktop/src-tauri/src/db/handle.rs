//! The one open connection, shared by the secret store and the repositories. It exists only while the vault is
//! unlocked: locking closes it, and every call after that fails with `DbError::Closed`.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use rusqlite::Connection;

use super::error::DbError;

#[derive(Clone, Default)]
pub struct Database {
    connection: Arc<Mutex<Option<Connection>>>,
}

impl Database {
    pub fn new() -> Self {
        Self::default()
    }

    fn slot(&self) -> MutexGuard<'_, Option<Connection>> {
        // A panic in another thread must not turn a locked vault into a stuck one.
        self.connection
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    pub fn is_open(&self) -> bool {
        self.slot().is_some()
    }

    pub(super) fn install(&self, connection: Connection) {
        *self.slot() = Some(connection);
    }

    /// Drops the connection; SQLCipher wipes its key when the connection closes.
    pub(super) fn close(&self) {
        if let Some(connection) = self.slot().take() {
            let _ = connection.close();
        }
    }

    /// Runs `work` on the open connection, or fails with `Closed`.
    pub fn with<T>(
        &self,
        work: impl FnOnce(&mut Connection) -> Result<T, DbError>,
    ) -> Result<T, DbError> {
        match self.slot().as_mut() {
            Some(connection) => work(connection),
            None => Err(DbError::Closed),
        }
    }
}

impl std::fmt::Debug for Database {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Database")
            .field("open", &self.is_open())
            .finish()
    }
}
