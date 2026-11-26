//! Typed database errors. None of them carries SQL text, a value, a path or a key: they are safe to log and to show.

use std::fmt;

/// A rule of the data model that the schema refused to break ([[0009]]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Violation {
    /// The profile already has a wallet of this network.
    ProfileChainTaken,
    /// A wallet with this address already exists in this network.
    AddressTaken,
    /// The deposit address already belongs to another wallet on the exchange side.
    ExchangeAddressShared,
    /// An own EVM network with this chain id already exists.
    ChainIdTaken,
    /// A profile group with this name already exists.
    GroupNameTaken,
    /// The profile already has an account of this service with this login (P04).
    AccountTaken,
    /// A row points to a row that does not exist (or is still pointed to).
    ForeignKey,
    /// Any other constraint: a CHECK, a trigger, another unique index.
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DbError {
    /// The database is closed: the vault is locked.
    Closed,
    /// The database is already open.
    AlreadyOpen,
    /// The file is not a database for this key (wrong key, damaged file or a plain file).
    NotADatabase,
    /// The database file is missing and the caller did not ask to create it.
    Missing,
    /// The database is newer than this program knows.
    FutureSchema {
        found: u32,
        known: u32,
    },
    /// A migration failed; the database stays at the version before it.
    Migration {
        version: u32,
    },
    /// The list of migrations is not numbered 1, 2, 3…
    BadMigrationList,
    Violation(Violation),
    NotFound,
    /// A stored file is malformed (wrong magic, length or version).
    Corrupt,
    /// A file operation failed.
    Io,
    /// The file is not an OBSYD backup (wrong magic).
    NotABackup,
    /// A vault already lives here and the caller did not ask to replace it.
    VaultExists,
    /// Any other SQLite failure; the number is the extended result code, nothing else.
    Sqlite(i32),
}

impl fmt::Display for DbError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Closed => f.write_str("the database is closed"),
            Self::AlreadyOpen => f.write_str("the database is already open"),
            Self::NotADatabase => f.write_str("the file is not a database for this key"),
            Self::Missing => f.write_str("the database file is missing"),
            Self::FutureSchema { found, known } => write!(
                f,
                "the database has schema version {found}, this program knows up to {known}"
            ),
            Self::Migration { version } => write!(f, "migration {version} failed"),
            Self::BadMigrationList => f.write_str("the migrations are not numbered 1, 2, 3"),
            Self::Violation(kind) => write!(f, "a data rule was broken: {kind:?}"),
            Self::NotFound => f.write_str("the row does not exist"),
            Self::Corrupt => f.write_str("a stored file is damaged"),
            Self::Io => f.write_str("a file operation failed"),
            Self::NotABackup => f.write_str("the file is not an OBSYD backup"),
            Self::VaultExists => f.write_str("a vault already exists here"),
            Self::Sqlite(code) => write!(f, "the database failed (code {code})"),
        }
    }
}

impl std::error::Error for DbError {}

impl From<rusqlite::Error> for DbError {
    fn from(error: rusqlite::Error) -> Self {
        match error.sqlite_error() {
            Some(inner) => match inner.code {
                rusqlite::ErrorCode::NotADatabase => Self::NotADatabase,
                rusqlite::ErrorCode::ConstraintViolation => classify(&error),
                _ => Self::Sqlite(inner.extended_code),
            },
            None if matches!(error, rusqlite::Error::QueryReturnedNoRows) => Self::NotFound,
            None => Self::Sqlite(-1),
        }
    }
}

/// Which rule a failed constraint belongs to. The message is read to choose a variant and is never kept.
fn classify(error: &rusqlite::Error) -> DbError {
    let text = error.to_string();
    let kind = if text.contains("FOREIGN KEY") {
        Violation::ForeignKey
    } else if text.contains("wallets.profile_id") {
        Violation::ProfileChainTaken
    } else if text.contains("profile_accounts.login") {
        Violation::AccountTaken
    } else if text.contains("profile_groups.name") {
        Violation::GroupNameTaken
    } else if text.contains("custom_evm_chains.chain_id") {
        Violation::ChainIdTaken
    } else if text.contains("wallets.chain_key") {
        Violation::AddressTaken
    } else if text.contains("wallet_exchange_addresses.network, wallet_exchange_addresses.address")
    {
        Violation::ExchangeAddressShared
    } else {
        Violation::Other
    };
    DbError::Violation(kind)
}
