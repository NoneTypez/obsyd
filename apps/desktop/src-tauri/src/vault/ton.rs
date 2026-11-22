//! TON keys (N05, ADR 0056). A TON key is an Ed25519 secret of 32 bytes; scripts and `@ton/crypto` write it as the
//! 64-byte secret key (secret ‖ public) in hex, 128 digits. Only the public key and the account hash of its W5R1
//! wallet leave the vault (`ton_cell`); `ed25519-dalek` and `sha2` stay here.

use std::fmt;

use ed25519_dalek::SigningKey;
use zeroize::Zeroizing;

use super::secret::{Key, KeyBytes};
use super::{
    Clock, PasswordInput, RevealedText, SecretBytes, SecretId, SecretKind, SecretStore, Vault,
    VaultError, cipher, ct_eq, ton_cell,
};

/// Secret ‖ public, in hex.
const LINE_DIGITS: usize = 128;

/// An Ed25519 public key of a TON wallet. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct TonPublicKey([u8; 32]);

impl TonPublicKey {
    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }

    /// The account hash of the key's W5R1 wallet (mainnet, workchain 0, subwallet 0): the 32 bytes of its address.
    pub fn account_hash(&self) -> [u8; 32] {
        ton_cell::w5r1_account_hash(&self.0)
    }
}

/// Why a line is not a TON private key. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TonKeyRefusal {
    /// Not 128 hex digits, or a public half that is not the key of the secret half.
    Format,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct TonKey(Key);

impl fmt::Debug for TonKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("TonKey(<redacted>)")
    }
}

fn hex_bytes(line: &str) -> Option<Zeroizing<Vec<u8>>> {
    if line.len() != LINE_DIGITS || !line.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut bytes = Zeroizing::new(Vec::with_capacity(LINE_DIGITS / 2));
    for at in (0..LINE_DIGITS).step_by(2) {
        bytes.push(u8::from_str_radix(&line[at..at + 2], 16).ok()?);
    }
    Some(bytes)
}

impl TonKey {
    /// A fresh key from the system generator: any 32 bytes are an Ed25519 secret.
    pub fn generate() -> Result<Self, VaultError> {
        Ok(Self(cipher::random_key()))
    }

    /// One line of an import: 128 hex digits of either case, spaces around ignored. The public half must be the key
    /// of the secret half (compared in constant time).
    pub fn parse(line: &str) -> Result<Self, TonKeyRefusal> {
        let bytes = hex_bytes(line.trim()).ok_or(TonKeyRefusal::Format)?;
        let mut secret = Zeroizing::new(KeyBytes([0; 32]));
        secret.0.copy_from_slice(&bytes[..32]);
        let key = Self(secret);
        if !ct_eq(key.public_key().as_bytes(), &bytes[32..]) {
            return Err(TonKeyRefusal::Format);
        }
        Ok(key)
    }

    pub fn public_key(&self) -> TonPublicKey {
        TonPublicKey(SigningKey::from_bytes(&self.0.0).verifying_key().to_bytes())
    }

    /// Secret ‖ public in lower-case hex: the form «Show key» gives and `@ton/crypto` scripts take.
    pub fn to_secret_key(&self) -> Zeroizing<String> {
        let mut line = Zeroizing::new(String::with_capacity(LINE_DIGITS));
        for byte in self.0.0.iter().chain(self.public_key().as_bytes()) {
            line.push(char::from_digit(u32::from(byte >> 4), 16).unwrap_or('0'));
            line.push(char::from_digit(u32::from(byte & 0x0f), 16).unwrap_or('0'));
        }
        line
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
    /// Stores the secret as a private-key record (kind 1), like the other wallet keys; wiped when this returns.
    pub fn put_ton_key(&mut self, key: TonKey) -> Result<SecretId, VaultError> {
        self.put(SecretKind::PrivateKey, SecretBytes::new(key.0.0.to_vec()))
    }

    /// The public key of a stored TON key; the secret is decrypted, used and wiped inside the vault.
    pub fn ton_public_key(&mut self, id: SecretId) -> Result<TonPublicKey, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(TonKey::from_record(&plain)?.public_key())
    }

    /// «Show key» of a TON wallet (N05): the password again, then the 128 hex digits, visible for the time of a
    /// private key.
    pub fn reveal_ton_key(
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
        let key = TonKey::from_record(&revealed.value)?;
        Ok(RevealedText {
            value: key.to_secret_key(),
            hide_after_ms: revealed.hide_after_ms,
        })
    }
}
