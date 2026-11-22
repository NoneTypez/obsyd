//! Cosmos keys (N06, ADR 0057). The private key is the same secp256k1 number as an EVM key (`evm.rs` holds the
//! curve) and its account is the HASH160 of the compressed public key, as a Bitcoin P2WPKH program is (`bitcoin.rs`).
//! A raw Cosmos key is 64 hex digits like an EVM key, so an import line names its network: `cosmos:<64 hex>` (Q58).
//! «Show key» gives the 64 hex digits Keplr and other wallets take.

use std::fmt;

use super::bitcoin::hash160;
use super::evm::{EvmKey, EvmKeyRefusal};
use super::{
    Clock, PasswordInput, RevealedText, SecretId, SecretKind, SecretStore, Vault, VaultError,
};

/// What an import line of a Cosmos key starts with (Q58): without it, 64 hex digits are an EVM key (Q01).
pub const COSMOS_LINE_PREFIX: &str = "cosmos:";

/// A compressed secp256k1 public key, `02|03 ‖ x`. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CosmosPublicKey([u8; 33]);

impl CosmosPublicKey {
    pub fn as_bytes(&self) -> &[u8; 33] {
        &self.0
    }
}

/// `RIPEMD-160(SHA-256(compressed public key))`: the 20 bytes of an account address. Public data.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CosmosKeyHash([u8; 20]);

impl CosmosKeyHash {
    pub fn as_bytes(&self) -> &[u8; 20] {
        &self.0
    }
}

/// Why a line is not a Cosmos private key. Never carries the line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CosmosKeyRefusal {
    /// Not `cosmos:` and 64 hexadecimal digits (an optional `0x` after the prefix, spaces around the line).
    Format,
    /// Zero or not below the order of the curve.
    OutOfRange,
}

/// A private key that has not been stored yet. No `Clone`, no content in `Debug`, wiped on drop.
pub struct CosmosKey(EvmKey);

impl fmt::Debug for CosmosKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("CosmosKey(<redacted>)")
    }
}

impl CosmosKey {
    /// A fresh key from the system generator.
    pub fn generate() -> Result<Self, VaultError> {
        EvmKey::generate().map(Self)
    }

    /// One line of an import: `cosmos:` and 64 hex digits, optionally `0x` between them, spaces around ignored.
    pub fn parse(line: &str) -> Result<Self, CosmosKeyRefusal> {
        let digits = line
            .trim()
            .strip_prefix(COSMOS_LINE_PREFIX)
            .filter(|rest| !rest.starts_with(char::is_whitespace))
            .ok_or(CosmosKeyRefusal::Format)?;
        EvmKey::parse(digits)
            .map(Self)
            .map_err(|refusal| match refusal {
                EvmKeyRefusal::Format => CosmosKeyRefusal::Format,
                EvmKeyRefusal::OutOfRange => CosmosKeyRefusal::OutOfRange,
            })
    }

    pub fn public_key(&self) -> CosmosPublicKey {
        CosmosPublicKey(self.0.compressed_public_key())
    }

    pub fn key_hash(&self) -> CosmosKeyHash {
        CosmosKeyHash(hash160(self.public_key().as_bytes()))
    }
}

impl<S: SecretStore, C: Clock> Vault<S, C> {
    /// Stores the key as a private-key record (kind 1), like an EVM key; the key is wiped when this returns.
    pub fn put_cosmos_key(&mut self, key: CosmosKey) -> Result<SecretId, VaultError> {
        self.put_evm_key(key.0)
    }

    /// The key hash of a stored Cosmos key; the private key is decrypted, used and wiped inside the vault.
    pub fn cosmos_key_hash(&mut self, id: SecretId) -> Result<CosmosKeyHash, VaultError> {
        let plain = self.open_record(id, SecretKind::PrivateKey)?;
        Ok(CosmosKey(EvmKey::from_record(&plain)?).key_hash())
    }

    /// «Show key» of a Cosmos wallet (N06): the password again, then the key as 64 lower-case hex digits without a
    /// prefix (the form Keplr takes), visible for the time of a private key. The record is the one of an EVM key.
    pub fn reveal_cosmos_key(
        &mut self,
        id: SecretId,
        password: &PasswordInput,
    ) -> Result<RevealedText, VaultError> {
        self.reveal_evm_key(id, password)
    }
}
