//! Solana keys (N04, ADR 0055). A Solana key is an Ed25519 secret of 32 bytes; wallets write it as the 64-byte
//! keypair (secret ‖ public) in base58 or as a `solana-keygen` JSON array. Only the public key leaves the vault.
//! `ed25519-dalek` stays here (`tests/architecture_n04.rs`).

use std::fmt;

use ed25519_dalek::SigningKey;
use zeroize::Zeroizing;

use super::secret::{Key, KeyBytes};
use super::{
    Clock, PasswordInput, RevealedText, SecretBytes, SecretId, SecretKind, SecretStore, Vault,
    VaultError, base58, cipher, ct_eq,
};

/// Secret ‖ public.
const KEYPAIR_LENGTH: usize = 64;
/// Base58 of 64 bytes is at most 88 characters; a longer word is not decoded.
const BASE58_LONGEST: usize = 88;

/// An Ed25519 public key: the 32 bytes of a Solana address. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SolanaPublicKey([u8; 32]);

impl SolanaPublicKey {
    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

/// Why a line is not a Solana private key. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SolanaKeyRefusal {
    /// Not 64 bytes in base58 or in an array, or a public half that is not the key of the secret half.
    Format,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct SolanaKey(Key);

impl fmt::Debug for SolanaKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SolanaKey(<redacted>)")
    }
}

/// The 64 bytes of a `solana-keygen` array line, `[n, n, …]` with numbers from 0 to 255.
fn array_bytes(line: &str) -> Option<Zeroizing<Vec<u8>>> {
    let inner = line.strip_prefix('[')?.strip_suffix(']')?;
    let mut bytes = Zeroizing::new(Vec::with_capacity(KEYPAIR_LENGTH));
    for number in inner.split(',') {
        bytes.push(number.trim().parse::<u8>().ok()?);
    }
    Some(bytes)
}

fn keypair_bytes(line: &str) -> Option<Zeroizing<Vec<u8>>> {
    let bytes = if line.starts_with('[') {
        array_bytes(line)?
    } else if line.len() <= BASE58_LONGEST {
        base58::decode(line)?
    } else {
        return None;
    };
    (bytes.len() == KEYPAIR_LENGTH).then_some(bytes)
}

impl SolanaKey {
    /// A fresh key from the system generator: any 32 bytes are an Ed25519 secret.
    pub fn generate() -> Result<Self, VaultError> {
        Ok(Self(cipher::random_key()))
    }

    /// One line of an import: the keypair in base58 or as a `solana-keygen` array, spaces around ignored. The
    /// public half must be the key of the secret half (compared in constant time).
    pub fn parse(line: &str) -> Result<Self, SolanaKeyRefusal> {
        let bytes = keypair_bytes(line.trim()).ok_or(SolanaKeyRefusal::Format)?;
        let mut secret = Zeroizing::new(KeyBytes([0; 32]));
        secret.0.copy_from_slice(&bytes[..32]);
        let key = Self(secret);
        if !ct_eq(key.public_key().as_bytes(), &bytes[32..]) {
            return Err(SolanaKeyRefusal::Format);
        }
        Ok(key)
    }

    pub fn public_key(&self) -> SolanaPublicKey {
        SolanaPublicKey(SigningKey::from_bytes(&self.0.0).verifying_key().to_bytes())
    }

    /// The keypair in base58: the form «Show key» gives and Phantom or Solflare take.
    pub fn to_keypair(&self) -> Zeroizing<String> {
        let mut keypair = Zeroizing::new(Vec::with_capacity(KEYPAIR_LENGTH));
        keypair.extend_from_slice(&self.0.0);
        keypair.extend_from_slice(self.public_key().as_bytes());
        base58::encode(&keypair)
    }

    fn from_record(plain: &SecretBytes) -> Result<Self, VaultError> {
        let mut key = Zeroizing::new(KeyBytes([0; 32]));
        if plain.len() != key.0.len() {
            return Err(VaultError::Corrupt);
        }
        key.0.copy_from_slice(plain.expose());
        Ok(Self(key))
    }
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the secret as a private-key record (kind 1), like EVM and Bitcoin keys; wiped when this returns.
    pub fn put_solana_key(&mut self, key: SolanaKey) -> Result<SecretId, VaultError> {
        self.put(SecretKind::PrivateKey, SecretBytes::new(key.0.0.to_vec()))
    }

    /// The public key of a stored Solana key; the secret is decrypted, used and wiped inside the vault.
    pub fn solana_public_key(&mut self, id: SecretId) -> Result<SolanaPublicKey, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(SolanaKey::from_record(&plain)?.public_key())
    }

    /// «Show key» of a Solana wallet (N04): the password again, then the base58 keypair, visible for the time of
    /// a private key.
    pub fn reveal_solana_key(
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
        let key = SolanaKey::from_record(&revealed.value)?;
        Ok(RevealedText {
            value: key.to_keypair(),
            hide_after_ms: revealed.hide_after_ms,
        })
    }
}
