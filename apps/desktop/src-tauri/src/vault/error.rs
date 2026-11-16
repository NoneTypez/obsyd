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
        };
        f.write_str(text)
    }
}

impl std::error::Error for VaultError {}
