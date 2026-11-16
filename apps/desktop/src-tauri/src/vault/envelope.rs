//! The key envelope: the random data key wrapped by a key derived from the master password ([[0004]] item 3).
//! The recovery key (K03) will add a second envelope of the same shape.

use zeroize::Zeroizing;

use super::cipher::{self, Sealed};
use super::error::VaultError;
use super::kdf::{self, KdfParams};
use super::secret::{Key, KeyBytes, PasswordInput};

const VERSION: u8 = 1;
const LABEL: &[u8] = b"obsyd/envelope/v1";

/// What storage keeps about the key: parameters, salt, nonce and the wrapped data key. Nothing secret in the clear.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyEnvelope {
    pub version: u8,
    pub params: KdfParams,
    pub salt: [u8; 16],
    pub wrapped: Sealed,
}

/// The authenticated data binds version, cost and salt: changing any of them breaks the tag.
fn aad(version: u8, params: &KdfParams, salt: &[u8; 16]) -> Vec<u8> {
    let mut data = LABEL.to_vec();
    data.push(version);
    for number in [params.memory_kib, params.iterations, params.lanes] {
        data.extend_from_slice(&number.to_be_bytes());
    }
    data.extend_from_slice(salt);
    data
}

impl KeyEnvelope {
    /// Wraps the data key with a key derived from the password.
    pub(super) fn wrap(
        password: &PasswordInput,
        data_key: &Key,
        params: &KdfParams,
    ) -> Result<Self, VaultError> {
        let salt = cipher::random_salt();
        let wrapping = kdf::derive_key(params, password.expose().as_bytes(), &salt)?;
        let wrapped = cipher::seal(&wrapping, &aad(VERSION, params, &salt), &data_key.0)?;
        Ok(Self {
            version: VERSION,
            params: *params,
            salt,
            wrapped,
        })
    }

    /// Unwraps the data key. The floor is checked first, so a weakened envelope is refused before any work is done.
    pub(super) fn unwrap(
        &self,
        password: &PasswordInput,
        floor: &KdfParams,
    ) -> Result<Key, VaultError> {
        if self.version != VERSION {
            return Err(VaultError::Corrupt);
        }
        if !self.params.at_least(floor) {
            return Err(VaultError::WeakKeyDerivation);
        }
        let wrapping = kdf::derive_key(&self.params, password.expose().as_bytes(), &self.salt)?;
        let aad = aad(self.version, &self.params, &self.salt);
        let plain = cipher::decrypt(&wrapping, &aad, &self.wrapped)
            .map_err(|_| VaultError::WrongPassword)?;
        let bytes: [u8; 32] = plain.expose().try_into().map_err(|_| VaultError::Corrupt)?;
        Ok(Zeroizing::new(KeyBytes(bytes)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::vault::secret::{ct_eq, probe};

    const CHEAP: KdfParams = KdfParams {
        memory_kib: 64,
        iterations: 1,
        lanes: 1,
    };
    const PASSWORD: &str = "fictional-pass-1234";

    fn password(text: &str) -> PasswordInput {
        PasswordInput::new(text.to_owned())
    }

    fn data_key() -> Key {
        Zeroizing::new(KeyBytes([0x42; 32]))
    }

    #[test]
    fn the_right_password_returns_the_wrapped_data_key() {
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let opened = envelope
            .unwrap(&password(PASSWORD), &CHEAP)
            .expect("unwraps");
        assert!(ct_eq(&opened.0, &data_key().0));
    }

    #[test]
    fn a_wrong_password_is_refused_with_wrong_password() {
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let result = envelope.unwrap(&password("fictional-pass-9999"), &CHEAP);
        assert_eq!(result.map(|_| ()), Err(VaultError::WrongPassword));
    }

    #[test]
    fn the_envelope_does_not_contain_the_data_key_or_the_password() {
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let shown = format!("{envelope:?}");
        assert!(!shown.contains(PASSWORD));
        assert!(
            !envelope
                .wrapped
                .ciphertext
                .windows(32)
                .any(|w| w == [0x42; 32])
        );
        assert_eq!(envelope.wrapped.ciphertext.len(), 32 + 16);
    }

    #[test]
    fn two_envelopes_of_the_same_key_differ_by_salt_and_nonce() {
        let first = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let second = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        assert_ne!(first.salt, second.salt);
        assert_ne!(first.wrapped.nonce, second.wrapped.nonce);
    }

    #[test]
    fn weaker_parameters_than_the_floor_are_refused_before_any_work() {
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let result = envelope.unwrap(&password(PASSWORD), &KdfParams::FLOOR);
        assert_eq!(result.map(|_| ()), Err(VaultError::WeakKeyDerivation));
    }

    #[test]
    fn changed_parameters_salt_or_version_break_the_envelope() {
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &data_key(), &CHEAP).expect("wraps");
        let attempts = [
            KeyEnvelope {
                params: KdfParams {
                    iterations: 2,
                    ..CHEAP
                },
                ..envelope.clone()
            },
            KeyEnvelope {
                salt: [0; 16],
                ..envelope.clone()
            },
        ];
        for tampered in attempts {
            let result = tampered.unwrap(&password(PASSWORD), &CHEAP);
            assert_eq!(result.map(|_| ()), Err(VaultError::WrongPassword));
        }
        let future = KeyEnvelope {
            version: 2,
            ..envelope
        };
        let result = future.unwrap(&password(PASSWORD), &CHEAP);
        assert_eq!(result.map(|_| ()), Err(VaultError::Corrupt));
    }

    #[test]
    fn the_key_derived_from_the_password_is_wiped_after_wrapping_and_unwrapping() {
        let key = data_key();
        let before = probe::wipes();
        let envelope = KeyEnvelope::wrap(&password(PASSWORD), &key, &CHEAP).expect("wraps");
        assert!(
            probe::wipes() > before,
            "the derived key of `wrap` was not wiped"
        );
        let before = probe::wipes();
        let opened = envelope
            .unwrap(&password(PASSWORD), &CHEAP)
            .expect("unwraps");
        // exactly the derived key of `unwrap` is wiped; the returned key is alive
        assert_eq!(probe::wipes(), before + 1);
        drop(opened);
        assert_eq!(probe::wipes(), before + 2);
    }
}
