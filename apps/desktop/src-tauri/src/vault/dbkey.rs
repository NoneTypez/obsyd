//! The key of the SQLCipher database, derived from the data key (ADR 0026). It is not the data key itself:
//! the data key seals the records, this one opens the file, so no key serves two protocols.

use std::fmt;

use blake2::Blake2bMac;
use blake2::digest::consts::U32;
use blake2::digest::{KeyInit, Mac};
use zeroize::Zeroizing;

use super::error::VaultError;
use super::secret::Key;

const LABEL: &[u8] = b"obsyd/db-key/v1";

/// What the database module receives: it can only turn it into the `PRAGMA key` text.
/// No `Clone`, no `PartialEq`, no `Serialize`, no content in `Debug`; the bytes are wiped on drop.
pub struct DbKey(Zeroizing<[u8; 32]>);

impl fmt::Debug for DbKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("DbKey(<redacted>)")
    }
}

impl DbKey {
    /// The raw-key form SQLCipher takes (`x'<64 hex digits>'`): no password stretching is applied to it.
    pub fn pragma_value(&self) -> Zeroizing<String> {
        let mut text = Zeroizing::new(String::with_capacity(67));
        text.push_str("x'");
        for byte in self.0.iter() {
            text.push_str(&format!("{byte:02x}"));
        }
        text.push('\'');
        text
    }
}

impl DbKey {
    /// A fixed key for the unit tests of the database module.
    #[cfg(test)]
    pub fn for_tests(byte: u8) -> Self {
        Self(Zeroizing::new([byte; 32]))
    }
}

/// Keyed BLAKE2b-256: the data key is the key, the label is the message.
pub(super) fn derive(data_key: &Key) -> Result<DbKey, VaultError> {
    let mut mac = Blake2bMac::<U32>::new_from_slice(&data_key.0).map_err(|_| VaultError::Crypto)?;
    mac.update(LABEL);
    let output = mac.finalize().into_bytes();
    let mut bytes = Zeroizing::new([0u8; 32]);
    bytes.copy_from_slice(&output);
    Ok(DbKey(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::secret::KeyBytes;

    fn key(byte: u8) -> Key {
        Zeroizing::new(KeyBytes([byte; 32]))
    }

    #[test]
    fn the_derived_key_matches_an_independent_blake2b_vector() {
        // hashlib.blake2b(b"obsyd/db-key/v1", digest_size=32, key=bytes([0x42] * 32)).hexdigest()
        let expected = "ecaaa7b0b97722725b8c3f4515942b861f33a6aca6c0e555ed37bade03db857f";
        let derived = derive(&key(0x42)).expect("derives");
        assert_eq!(&**derived.pragma_value(), &format!("x'{expected}'"));
    }

    #[test]
    fn different_data_keys_give_different_database_keys_and_the_same_key_the_same() {
        let first = derive(&key(1)).expect("derives").pragma_value();
        let again = derive(&key(1)).expect("derives").pragma_value();
        let other = derive(&key(2)).expect("derives").pragma_value();
        assert_eq!(*first, *again);
        assert_ne!(*first, *other);
    }

    #[test]
    fn the_database_key_is_not_the_data_key_and_does_not_print() {
        let derived = derive(&key(0x42)).expect("derives");
        assert!(!derived.pragma_value().contains(&"42".repeat(32)));
        assert_eq!(format!("{derived:?}"), "DbKey(<redacted>)");
    }
}
