//! Why the journal could not be read: the vault is locked, or the database refused.

use serde::Serialize;
use specta::Type;

use crate::db::DbError;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum LogError {
    Locked,
    Storage,
}

impl From<DbError> for LogError {
    fn from(error: DbError) -> Self {
        match error {
            DbError::Closed => Self::Locked,
            _ => Self::Storage,
        }
    }
}
