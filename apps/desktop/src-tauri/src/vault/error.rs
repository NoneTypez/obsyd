//! Typed vault errors. None of them carries a secret, a password or a key: they are safe to log,
//! to send to the interface and to print.

use std::fmt;

use serde::Serialize;
use specta::Type;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
pub enum VaultError {
    /// The vault has not been created yet.
    NotInitialized,
    AlreadyInitialized,
    /// The vault is locked: unlock it first.
    Locked,
    AlreadyUnlocked,
    /// The password does not open the vault. A damaged key envelope looks the same (AEAD cannot tell them apart).
    WrongPassword,
    PasswordTooShort,
    PasswordNeedsLettersAndDigits,
    /// The auto-lock time is outside 5 minutes .. 2 hours.
    AutoLockOutOfRange,
    UnknownSecret,
    /// A stored record or envelope is malformed or fails its authentication tag.
    Corrupt,
    /// The key envelope asks for weaker key derivation than the minimum.
    WeakKeyDerivation,
    /// The secret is not valid text and cannot be shown.
    NotDisplayable,
    /// The storage behind the vault failed.
    Storage,
    /// The system random generator or the key derivation failed.
    Crypto,
    /// The recovery key does not open the vault. A typo, a foreign key, a wrong length and a damaged
    /// envelope look the same on purpose.
    WrongRecoveryKey,
    /// No recovery key was ever issued for this vault.
    NoRecoveryKey,
    /// The backup password does not open the backup (a damaged envelope looks the same).
    WrongBackupPassword,
    /// The backup password must differ from the master password.
    BackupPasswordSameAsMaster,
    /// The file is not an OBSYD backup.
    NotABackup,
    /// The backup is cut short, changed or its database does not open.
    BackupDamaged,
    /// The backup was made by a newer version of OBSYD than this one.
    BackupFromNewerVersion,
    /// The stored secret is of another kind than the operation needs (a wallet key cannot sign an exchange request).
    WrongSecretKind,
}

impl fmt::Display for VaultError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let text = match self {
            Self::NotInitialized => "the vault has not been created",
            Self::AlreadyInitialized => "the vault already exists",
            Self::Locked => "the vault is locked",
            Self::AlreadyUnlocked => "the vault is already unlocked",
            Self::WrongPassword => "the password is wrong",
            Self::PasswordTooShort => "the password is too short",
            Self::PasswordNeedsLettersAndDigits => "the password needs letters and digits",
            Self::AutoLockOutOfRange => "the auto-lock time is out of range",
            Self::UnknownSecret => "there is no such secret",
            Self::Corrupt => "a stored record is damaged",
            Self::WeakKeyDerivation => "the key derivation parameters are too weak",
            Self::NotDisplayable => "the secret cannot be shown as text",
            Self::Storage => "the storage failed",
            Self::Crypto => "a cryptographic operation failed",
            Self::WrongRecoveryKey => "the recovery key does not match the vault",
            Self::NoRecoveryKey => "no recovery key was issued for the vault",
            Self::WrongBackupPassword => "the backup password is wrong",
            Self::BackupPasswordSameAsMaster => {
                "the backup password must differ from the master password"
            }
            Self::NotABackup => "the file is not an OBSYD backup",
            Self::BackupDamaged => "the backup is damaged",
            Self::BackupFromNewerVersion => "the backup was made by a newer version of OBSYD",
            Self::WrongSecretKind => "the secret is of the wrong kind for this operation",
        };
        f.write_str(text)
    }
}

impl std::error::Error for VaultError {}
