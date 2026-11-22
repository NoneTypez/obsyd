//! Sui keys (N07, ADR 0058). A Sui key of the Ed25519 scheme is a secret of 32 bytes; wallets export it as
//! `suiprivkey1…` (bech32 of the scheme flag 0x00 and the secret), the older `sui keytool` as base64 of the same 33
//! bytes. Only the public key and the account (BLAKE2b-256 of the flag and the public key) leave the vault;
//! `ed25519-dalek` and `blake2` stay here.

use std::fmt;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use blake2::Blake2b;
use blake2::digest::Digest;
use blake2::digest::consts::U32;
use ed25519_dalek::SigningKey;
use zeroize::Zeroizing;

use super::secret::{Key, KeyBytes};
use super::{
    Clock, PasswordInput, RevealedText, SecretBytes, SecretId, SecretKind, SecretStore, Vault,
    VaultError, bech32_codec, cipher,
};

/// The human-readable part of a Sui private key line.
const HRP: &str = "suiprivkey";
/// The scheme flag of Ed25519 keys and addresses; 0x01 is secp256k1, 0x02 secp256r1.
const ED25519_FLAG: u8 = 0x00;
const OTHER_FLAGS: [u8; 2] = [0x01, 0x02];
/// Flag ‖ secret.
const FLAGGED_LENGTH: usize = 33;
/// Base64 of 33 bytes, with no padding needed.
const BASE64_LENGTH: usize = 44;

/// BLAKE2b with a 32-byte digest over the parts, one after another.
pub(super) fn blake2b_256(parts: &[&[u8]]) -> [u8; 32] {
    let mut hasher = Blake2b::<U32>::new();
    for part in parts {
        hasher.update(part);
    }
    hasher.finalize().into()
}

/// An Ed25519 public key of a Sui wallet. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SuiPublicKey([u8; 32]);

impl SuiPublicKey {
    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }

    /// The 32 bytes of the key's address: BLAKE2b-256 of the Ed25519 flag and the public key.
    pub fn account(&self) -> SuiAccount {
        SuiAccount(blake2b_256(&[&[ED25519_FLAG], &self.0]))
    }
}

/// The 32 bytes of a Sui address. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SuiAccount([u8; 32]);

impl SuiAccount {
    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

/// Why a line is not a Sui private key the core takes. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SuiKeyRefusal {
    /// Not `suiprivkey1…` with a valid checksum or base64 of 33 bytes, or an unknown flag.
    Format,
    /// A valid Sui key of another signature scheme (secp256k1, secp256r1): Ed25519 only (Q71).
    Scheme,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct SuiKey(Key);

impl fmt::Debug for SuiKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("SuiKey(<redacted>)")
    }
}

fn flagged_bytes(line: &str) -> Option<Zeroizing<Vec<u8>>> {
    if line.len() == BASE64_LENGTH {
        let mut bytes = Zeroizing::new(vec![0u8; FLAGGED_LENGTH + 3]);
        let length = STANDARD.decode_slice(line, &mut bytes[..]).ok()?;
        bytes.truncate(length);
        return (length == FLAGGED_LENGTH).then_some(bytes);
    }
    let bytes = bech32_codec::decode(line, HRP)?;
    (bytes.len() == FLAGGED_LENGTH).then_some(bytes)
}

impl SuiKey {
    /// A fresh key from the system generator: any 32 bytes are an Ed25519 secret.
    pub fn generate() -> Result<Self, VaultError> {
        Ok(Self(cipher::random_key()))
    }

    /// One line of an import: `suiprivkey1…` in either single case or base64 of the flag and the secret, spaces
    /// around ignored. Only the Ed25519 flag is taken.
    pub fn parse(line: &str) -> Result<Self, SuiKeyRefusal> {
        let bytes = flagged_bytes(line.trim()).ok_or(SuiKeyRefusal::Format)?;
        match bytes[0] {
            ED25519_FLAG => {}
            flag if OTHER_FLAGS.contains(&flag) => return Err(SuiKeyRefusal::Scheme),
            _ => return Err(SuiKeyRefusal::Format),
        }
        let mut secret = Zeroizing::new(KeyBytes([0; 32]));
        secret.0.copy_from_slice(&bytes[1..]);
        Ok(Self(secret))
    }

    pub fn public_key(&self) -> SuiPublicKey {
        SuiPublicKey(SigningKey::from_bytes(&self.0.0).verifying_key().to_bytes())
    }

    /// `suiprivkey1…` in lower case: the form «Show key» gives and Sui wallets import.
    pub fn to_private_key(&self) -> Zeroizing<String> {
        let mut flagged = Zeroizing::new(Vec::with_capacity(FLAGGED_LENGTH));
        flagged.push(ED25519_FLAG);
        flagged.extend_from_slice(&self.0.0);
        bech32_codec::encode(HRP, &flagged)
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
    pub fn put_sui_key(&mut self, key: SuiKey) -> Result<SecretId, VaultError> {
        self.put(SecretKind::PrivateKey, SecretBytes::new(key.0.0.to_vec()))
    }

    /// The public key of a stored Sui key; the secret is decrypted, used and wiped inside the vault.
    pub fn sui_public_key(&mut self, id: SecretId) -> Result<SuiPublicKey, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(SuiKey::from_record(&plain)?.public_key())
    }

    /// «Show key» of a Sui wallet (N07): the password again, then `suiprivkey1…`, visible for the time of a
    /// private key.
    pub fn reveal_sui_key(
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
        let key = SuiKey::from_record(&revealed.value)?;
        Ok(RevealedText {
            value: key.to_private_key(),
            hide_after_ms: revealed.hide_after_ms,
        })
    }
}
