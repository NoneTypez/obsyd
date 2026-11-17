//! The key envelope: the random data key wrapped by a key derived from a secret ([[0004]] item 3): the master
//! password, the recovery key (K03) or the password of a backup. All three have the same shape, and each has
//! its own label in the authenticated data, so an envelope cannot be moved into another slot.

use zeroize::Zeroizing;

use super::cipher::{self, Sealed};
use super::error::VaultError;
use super::kdf::{self, KdfParams};
use super::secret::{Key, KeyBytes};

const VERSION: u8 = 1;

/// What the envelope is for. The password label is the one of K01: files of K02 must stay readable.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Slot {
    Password,
    Recovery,
    Backup,
}

impl Slot {
    fn label(self) -> &'static [u8] {
        match self {
            Self::Password => b"obsyd/envelope/v1",
            Self::Recovery => b"obsyd/envelope/recovery/v1",
            Self::Backup => b"obsyd/envelope/backup/v1",
        }
    }
}

/// What storage keeps about the key: parameters, salt, nonce and the wrapped data key. Nothing secret in the clear.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyEnvelope {
    pub version: u8,
    pub params: KdfParams,
    pub salt: [u8; 16],
    pub wrapped: Sealed,
}

/// Every envelope of one vault: the password one always, the recovery-key one once a key was issued.
/// Both wrap the same data key; storage keeps them together so they are written in one step.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeySet {
    pub password: KeyEnvelope,
    pub recovery: Option<KeyEnvelope>,
}

/// The authenticated data binds version, cost and salt: changing any of them breaks the tag.
fn aad(slot: Slot, version: u8, params: &KdfParams, salt: &[u8; 16]) -> Vec<u8> {
    let mut data = slot.label().to_vec();
    data.push(version);
    for number in [params.memory_kib, params.iterations, params.lanes] {
        data.extend_from_slice(&number.to_be_bytes());
    }
    data.extend_from_slice(salt);
    data
}

impl KeyEnvelope {
    /// Wraps the data key with a key derived from the secret (a password or a recovery key).
    pub(super) fn wrap(
        slot: Slot,
        secret: &[u8],
        data_key: &Key,
        params: &KdfParams,
    ) -> Result<Self, VaultError> {
        let salt = cipher::random_salt();
        let wrapping = kdf::derive_key(params, secret, &salt)?;
        let wrapped = cipher::seal(&wrapping, &aad(slot, VERSION, params, &salt), &data_key.0)?;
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
        slot: Slot,
        secret: &[u8],
        floor: &KdfParams,
    ) -> Result<Key, VaultError> {
        if self.version != VERSION {
            return Err(VaultError::Corrupt);
        }
        if !self.params.at_least(floor) {
            return Err(VaultError::WeakKeyDerivation);
        }
        let wrapping = kdf::derive_key(&self.params, secret, &self.salt)?;
        let aad = aad(slot, self.version, &self.params, &self.salt);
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

    fn wrap_pw(text: &str, key: &Key, params: &KdfParams) -> Result<KeyEnvelope, VaultError> {
        KeyEnvelope::wrap(Slot::Password, text.as_bytes(), key, params)
    }

    fn from_hex(text: &str) -> Vec<u8> {
        (0..text.len())
            .step_by(2)
            .map(|at| u8::from_str_radix(&text[at..at + 2], 16).expect("hex"))
            .collect()
    }

    fn data_key() -> Key {
        Zeroizing::new(KeyBytes([0x42; 32]))
    }

    #[test]
    fn the_right_password_returns_the_wrapped_data_key() {
        let envelope = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
        let opened = envelope
            .unwrap(Slot::Password, PASSWORD.as_bytes(), &CHEAP)
            .expect("unwraps");
        assert!(ct_eq(&opened.0, &data_key().0));
    }

    #[test]
    fn a_wrong_password_is_refused_with_wrong_password() {
        let envelope = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
        let result = envelope.unwrap(Slot::Password, "fictional-pass-9999".as_bytes(), &CHEAP);
        assert_eq!(result.map(|_| ()), Err(VaultError::WrongPassword));
    }

    #[test]
    fn the_envelope_does_not_contain_the_data_key_or_the_password() {
        let envelope = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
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
        let first = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
        let second = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
        assert_ne!(first.salt, second.salt);
        assert_ne!(first.wrapped.nonce, second.wrapped.nonce);
    }

    #[test]
    fn weaker_parameters_than_the_floor_are_refused_before_any_work() {
        let envelope = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
        let result = envelope.unwrap(Slot::Password, PASSWORD.as_bytes(), &KdfParams::FLOOR);
        assert_eq!(result.map(|_| ()), Err(VaultError::WeakKeyDerivation));
    }

    #[test]
    fn changed_parameters_salt_or_version_break_the_envelope() {
        let envelope = wrap_pw(PASSWORD, &data_key(), &CHEAP).expect("wraps");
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
            let result = tampered.unwrap(Slot::Password, PASSWORD.as_bytes(), &CHEAP);
            assert_eq!(result.map(|_| ()), Err(VaultError::WrongPassword));
        }
        let future = KeyEnvelope {
            version: 2,
            ..envelope
        };
        let result = future.unwrap(Slot::Password, PASSWORD.as_bytes(), &CHEAP);
        assert_eq!(result.map(|_| ()), Err(VaultError::Corrupt));
    }

    #[test]
    fn the_key_derived_from_the_password_is_wiped_after_wrapping_and_unwrapping() {
        let key = data_key();
        let before = probe::wipes();
        let envelope = wrap_pw(PASSWORD, &key, &CHEAP).expect("wraps");
        assert!(
            probe::wipes() > before,
            "the derived key of `wrap` was not wiped"
        );
        let before = probe::wipes();
        let opened = envelope
            .unwrap(Slot::Password, PASSWORD.as_bytes(), &CHEAP)
            .expect("unwraps");
        // exactly the derived key of `unwrap` is wiped; the returned key is alive
        assert_eq!(probe::wipes(), before + 1);
        drop(opened);
        assert_eq!(probe::wipes(), before + 2);
    }

    /// The `vault.keys` made by K02 (fictional password `fictional-pass-1234`, 64 KiB / 1 / 1): header of 11 bytes,
    /// then the envelope. The password slot must keep reading it, so the label of K01 never changes.
    const K02_FILE: &str = "4f425359444b4559010101010000004000000001000000013b7d2c628b57f45052fc0f76691a6618549fec897a4eca2bc904e35e4a16a2fe3a0f3f63f30ffd5834368d3d0526a7e10bd4a0b15c06389079770c42e90be959cafaa9458dfbdb1133f65d5e";

    #[test]
    fn the_password_envelope_of_k02_still_opens_with_its_password() {
        let bytes = from_hex(K02_FILE);
        let envelope = KeyEnvelope {
            version: bytes[11],
            params: KdfParams {
                memory_kib: u32::from_be_bytes(bytes[12..16].try_into().expect("four bytes")),
                iterations: u32::from_be_bytes(bytes[16..20].try_into().expect("four bytes")),
                lanes: u32::from_be_bytes(bytes[20..24].try_into().expect("four bytes")),
            },
            salt: bytes[24..40].try_into().expect("sixteen bytes"),
            wrapped: Sealed {
                nonce: bytes[40..52].try_into().expect("twelve bytes"),
                ciphertext: bytes[52..].to_vec(),
            },
        };
        let key = envelope
            .unwrap(Slot::Password, b"fictional-pass-1234", &CHEAP)
            .expect("the K02 envelope opens");
        assert_eq!(key.0.len(), 32);
        let wrong = envelope.unwrap(Slot::Password, b"fictional-pass-9999", &CHEAP);
        assert_eq!(wrong.map(|_| ()), Err(VaultError::WrongPassword));
    }

    #[test]
    fn an_envelope_opens_only_in_the_slot_it_was_made_for() {
        let slots = [Slot::Password, Slot::Recovery, Slot::Backup];
        for made_for in slots {
            let envelope = KeyEnvelope::wrap(made_for, b"fictional-secret", &data_key(), &CHEAP)
                .expect("wraps");
            for tried in slots {
                let result = envelope.unwrap(tried, b"fictional-secret", &CHEAP);
                if tried == made_for {
                    let key = result.expect("opens in its own slot");
                    assert!(ct_eq(&key.0, &data_key().0));
                } else {
                    assert_eq!(
                        result.map(|_| ()),
                        Err(VaultError::WrongPassword),
                        "{made_for:?} opened as {tried:?}"
                    );
                }
            }
        }
    }
}
