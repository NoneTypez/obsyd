//! EVM keys (N01, ADR 0036). The private key lives only here; the public key is all that leaves.

use std::fmt;

use k256::SecretKey;
use k256::elliptic_curve::sec1::ToSec1Point;
use zeroize::Zeroizing;

use super::secret::{Key, KeyBytes};
use super::{
    Clock, PasswordInput, RevealedText, SecretBytes, SecretId, SecretKind, SecretStore, Vault,
    VaultError, cipher,
};

/// How many draws `generate` makes before it gives up (a draw outside `[1, n-1]` has odds of about 2^-128).
const MAX_DRAWS: usize = 8;

/// An uncompressed secp256k1 public key, `04 ‖ x ‖ y`. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EvmPublicKey([u8; 65]);

impl EvmPublicKey {
    pub fn as_bytes(&self) -> &[u8; 65] {
        &self.0
    }

    /// `0x04…`, lower case: the form viem takes.
    pub fn to_hex(&self) -> String {
        let digits: String = self.0.iter().map(|byte| format!("{byte:02x}")).collect();
        format!("0x{digits}")
    }
}

/// A recoverable secp256k1 signature of a 32-byte hash, low `s` (EIP-2). Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EvmSignature {
    pub r: [u8; 32],
    pub s: [u8; 32],
    pub y_parity: u8,
}

/// Why a line is not an EVM private key. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EvmKeyRefusal {
    /// Not 64 hexadecimal digits (an optional `0x` and spaces around are allowed).
    Format,
    /// Zero or not below the order of the curve.
    OutOfRange,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct EvmKey(Key);

impl fmt::Debug for EvmKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("EvmKey(<redacted>)")
    }
}

fn hex_digit(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

impl EvmKey {
    /// A fresh key from the system generator.
    pub fn generate() -> Result<Self, VaultError> {
        for _ in 0..MAX_DRAWS {
            let key = Self(cipher::random_key());
            if key.secret().is_ok() {
                return Ok(key);
            }
        }
        Err(VaultError::Crypto)
    }

    /// One line of an import: 64 hex digits, optionally `0x`, spaces around ignored.
    pub fn parse(line: &str) -> Result<Self, EvmKeyRefusal> {
        let text = line.trim();
        let digits = text
            .strip_prefix("0x")
            .or_else(|| text.strip_prefix("0X"))
            .unwrap_or(text)
            .as_bytes();
        if digits.len() != 64 {
            return Err(EvmKeyRefusal::Format);
        }
        let mut key = Zeroizing::new(KeyBytes([0; 32]));
        for (at, pair) in digits.chunks(2).enumerate() {
            let (high, low) = (hex_digit(pair[0]), hex_digit(pair[1]));
            let (Some(high), Some(low)) = (high, low) else {
                return Err(EvmKeyRefusal::Format);
            };
            key.0[at] = high << 4 | low;
        }
        let key = Self(key);
        key.secret().map_err(|_| EvmKeyRefusal::OutOfRange)?;
        Ok(key)
    }

    pub fn public_key(&self) -> EvmPublicKey {
        let mut bytes = [0u8; 65];
        if let Ok(secret) = self.secret() {
            let point = secret.public_key().as_affine().to_sec1_point(false);
            bytes.copy_from_slice(point.as_bytes());
        }
        EvmPublicKey(bytes)
    }

    /// A key from 32 bytes in a wiped buffer (a WIF of N03); `None` for zero and numbers from `n` up.
    pub(super) fn from_key(key: Key) -> Option<Self> {
        let key = Self(key);
        key.secret().is_ok().then_some(key)
    }

    /// `02|03 ‖ x`: the compressed public key, the form Bitcoin hashes (N03).
    pub(super) fn compressed_public_key(&self) -> [u8; 33] {
        let mut bytes = [0u8; 33];
        if let Ok(secret) = self.secret() {
            let point = secret.public_key().as_affine().to_sec1_point(true);
            bytes.copy_from_slice(point.as_bytes());
        }
        bytes
    }

    /// The curve's own key type; it wipes itself on drop. Fails for zero and numbers from `n` up.
    fn secret(&self) -> Result<SecretKey, k256::elliptic_curve::Error> {
        SecretKey::from_slice(&self.0.0)
    }

    pub(super) fn bytes(&self) -> &[u8] {
        &self.0.0
    }

    pub(super) fn from_record(plain: &SecretBytes) -> Result<Self, VaultError> {
        let mut key = Zeroizing::new(KeyBytes([0; 32]));
        if plain.len() != key.0.len() {
            return Err(VaultError::Corrupt);
        }
        key.0.copy_from_slice(plain.expose());
        let key = Self(key);
        key.secret().map_err(|_| VaultError::Corrupt)?;
        Ok(key)
    }
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the key as a private-key record (kind 1); the key is wiped when this returns.
    pub fn put_evm_key(&mut self, key: EvmKey) -> Result<SecretId, VaultError> {
        self.put(SecretKind::PrivateKey, SecretBytes::new(key.0.0.to_vec()))
    }

    /// The public key of a stored EVM key; the private key is decrypted, used and wiped inside the vault.
    pub fn evm_public_key(&mut self, id: SecretId) -> Result<EvmPublicKey, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(EvmKey::from_record(&plain)?.public_key())
    }

    /// «Show key» of an EVM wallet (W05, ADR 0046): the password again, then the key as 64 lower-case hex
    /// digits without `0x` (the form wallets take), visible for the time of a private key.
    pub fn reveal_evm_key(
        &mut self,
        id: SecretId,
        password: &PasswordInput,
    ) -> Result<RevealedText, VaultError> {
        self.require_unlocked()?;
        let record = self.store.get(id)?.ok_or(VaultError::UnknownSecret)?;
        if record.kind != SecretKind::PrivateKey {
            return Err(VaultError::WrongSecretKind);
        }
        let revealed = self.reveal(id, password)?;
        let key = EvmKey::from_record(&revealed.value)?;
        let mut value = Zeroizing::new(String::with_capacity(64));
        for byte in key.0.0.iter() {
            value.push(char::from(HEX[usize::from(byte >> 4)]));
            value.push(char::from(HEX[usize::from(byte & 0x0f)]));
        }
        Ok(RevealedText {
            value,
            hide_after_ms: revealed.hide_after_ms,
        })
    }
}

const HEX: &[u8; 16] = b"0123456789abcdef";
